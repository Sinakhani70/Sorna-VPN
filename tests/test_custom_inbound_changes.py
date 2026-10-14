import importlib.util,json,pathlib,secrets,socket,tempfile,unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('custom_change_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class ListenerReadiness(unittest.TestCase):
    def test_shadowsocks_requires_udp_owned_by_xray_process(self):
        with socket.socket() as listener:
            listener.bind(('127.0.0.1',0));listener.listen();port=listener.getsockname()[1]
            inbound={'listen':'127.0.0.1','port':port,'protocol':'shadowsocks'}
            def output(args):
                if '--property=MainPID' in args:return '123'
                if args[0]=='ss':return f'UNCONN 0 0 127.0.0.1:{port} 0.0.0.0:* users:(("xray",pid=123,fd=9))'
                return ''
            with patch.object(p,'command',side_effect=output):p.wait_xray_listener_ready(inbound,timeout=0.05)
            for sockets in ['',f'UNCONN 0 0 127.0.0.1:{port} 0.0.0.0:* users:(("other",pid=456,fd=9))',f'UNCONN 0 0 127.0.0.2:{port} 0.0.0.0:* users:(("xray",pid=123,fd=9))']:
                with patch.object(p,'command',side_effect=lambda args: sockets if args[0]=='ss' else '123' if '--property=MainPID' in args else ''):
                    with self.assertRaisesRegex(ValueError,'did not become ready'):p.wait_xray_listener_ready(inbound,timeout=0.01)

    def test_real_tcp_listener_and_service_are_checked(self):
        with socket.socket() as listener:
            listener.bind(('127.0.0.1',0));listener.listen()
            with patch.object(p,'command') as command:
                p.wait_xray_listener_ready({'listen':'0.0.0.0','port':listener.getsockname()[1]},timeout=0.2)
            command.assert_called_once_with(['systemctl','is-active','--quiet','sorna-xray'])
    def test_closed_port_times_out(self):
        with socket.socket() as listener:
            listener.bind(('127.0.0.1',0));port=listener.getsockname()[1]
        with self.assertRaisesRegex(ValueError,'did not become ready'):
            p.wait_xray_listener_ready({'listen':'127.0.0.1','port':port},timeout=0.05)

class CustomInboundChanges(unittest.TestCase):
    def setUp(self):
        self.readiness=patch.object(p,'wait_xray_listener_ready');self.readiness.start();self.addCleanup(self.readiness.stop)
        self.tmp=tempfile.TemporaryDirectory();root=pathlib.Path(self.tmp.name)
        self.root=patch.object(p,'ROOT',root);self.root.start()
        self.firewall=patch.object(p,'FIREWALL_SCRIPT',root/'firewall.sh');self.firewall.start()
        p.FIREWALL_SCRIPT.write_text('#!/bin/sh\nset -eu\n')
        self.settings={'selectedProtocolIds':['vless-reality'],'ports':{'vless-reality':18443},'disabledProtocolIds':[]}
        self.cfg={'inbounds':[{'tag':'vless-reality','protocol':'vless','port':18443,'settings':{'clients':[]}}]}
        p.save('settings.json',self.settings);p.save('xray.json',self.cfg);p.save('disabled-inbounds.json',[])
        # Windows may reserve different TCP and UDP ranges. Test both transports
        # while allocating a real ephemeral port, rather than assuming parity.
        for _ in range(200):
            with socket.socket(type=socket.SOCK_DGRAM) as udp,socket.socket() as tcp:
                port=secrets.randbelow(64512)+1024
                try:
                    udp.bind(('127.0.0.1',port))
                    tcp.bind(('127.0.0.1',port))
                except OSError:continue
                break
        else:raise RuntimeError('No free shared TCP/UDP test port')
        self.item={'config':{'tag':'custom-test','port':port,'listen':'127.0.0.1','protocol':'vless','settings':{'clients':[],'decryption':'none'},'streamSettings':{'network':'tcp','security':'none'}},'remark':'Custom test','enable':True}
    def tearDown(self):self.firewall.stop();self.root.stop();self.tmp.cleanup()
    def apply(self,create=None,delete=None):
        return p.apply_custom_xray_inbounds({'create':create or [],'delete':delete or []},p.load('settings.json'),p.xray_inbound_revision())
    def shadowsocks_item(self):
        import base64
        self.item['config']['protocol']='shadowsocks'
        self.item['config']['settings']={'clients':[],'method':'2022-blake3-aes-128-gcm','password':base64.b64encode(b's'*16).decode(),'network':'tcp,udp'}
        return self.item
    def test_proxy_protocols_persist_accounts_and_udp_firewall(self):
        for protocol,options,udp in [
            ('socks',{'auth':'password','accounts':[{'user':'alice','pass':'secret'}],'udp':True},True),
            ('http',{'accounts':[{'user':'alice','pass':'secret'}]},False),
            ('dokodemo-door',{'address':'1.1.1.1','port':53,'network':'tcp,udp','followRedirect':False},True)]:
            with self.subTest(protocol=protocol):
                self.item['config']['protocol']=protocol;self.item['config']['settings']=options
                with patch.object(p,'command'),patch.object(p,'audit'),patch.object(p,'custom_xray_firewall_rule') as rule:
                    self.assertTrue(self.apply([self.item])['success'])
                    self.assertEqual(p.load('xray.json')['inbounds'][-1]['settings'],options)
                    self.assertEqual(p.load('settings.json')['customXrayInbounds']['custom-test'].get('udp',False),udp)
                    if udp:rule.assert_any_call('custom-test',self.item['config']['port'],True,'udp')
                    self.apply(delete=['custom-test'])
    def test_invalid_proxy_options_do_not_mutate_server(self):
        for protocol,options in [
            ('socks',{'auth':'password','accounts':[]}),
            ('socks',{'auth':'noauth','accounts':[{'user':'a','pass':'b'}]}),
            ('http',{'accounts':[{'user':'a','pass':''}]}),
            ('dokodemo-door',{'address':'host','port':65536}),
            ('dokodemo-door',{'address':'host','port':80,'followRedirect':True})]:
            with self.subTest(protocol=protocol,options=options):
                self.item['config']['protocol']=protocol;self.item['config']['settings']=options
                with patch.object(p,'command') as command,patch.object(p,'custom_xray_firewall_rule') as rule:
                    with self.assertRaises(ValueError):self.apply([self.item])
                    command.assert_not_called();rule.assert_not_called()
                self.assertEqual(p.load('settings.json'),self.settings)
    def test_shadowsocks_creation_and_deletion_manage_both_firewall_transports(self):
        item=self.shadowsocks_item();port=item['config']['port']
        with patch.object(p,'command'),patch.object(p,'audit'),patch.object(p,'custom_xray_firewall_rule') as rule:
            self.assertTrue(self.apply([item])['success'])
            self.assertTrue(p.load('settings.json')['customXrayInbounds']['custom-test']['udp'])
            rule.assert_any_call('custom-test',port,True)
            rule.assert_any_call('custom-test',port,True,'udp')
            rule.reset_mock()
            self.apply(delete=['custom-test'])
            rule.assert_any_call('custom-test',port,False)
            rule.assert_any_call('custom-test',port,False,'udp')
    def test_shadowsocks_rejects_invalid_key_before_firewall_changes(self):
        self.shadowsocks_item()['config']['settings']['password']='invalid'
        with patch.object(p,'command') as command,patch.object(p,'custom_xray_firewall_rule') as rule:
            with self.assertRaises(ValueError):self.apply([self.item])
            command.assert_not_called();rule.assert_not_called()
        self.assertEqual(p.load('settings.json'),self.settings)
    def test_create_persists_registry_configuration_and_boot_firewall_hook(self):
        with patch.object(p,'command'),patch.object(p,'audit'),patch.object(p,'custom_xray_firewall_rule') as rule:
            self.assertTrue(self.apply([self.item])['success'])
        settings=p.load('settings.json');self.assertIn('custom-test',settings['selectedProtocolIds'])
        self.assertEqual(settings['customXrayInbounds']['custom-test']['remark'],'Custom test')
        self.assertEqual(p.load('xray.json')['inbounds'][-1],self.item['config'])
        self.assertTrue(p.FIREWALL_SCRIPT.read_text().endswith(p.CUSTOM_FIREWALL_HOOK))
        rule.assert_called_once_with('custom-test',self.item['config']['port'],True)
        self.assertFalse((p.ROOT/'xray-inbound-change.json').exists())
    def test_disabled_creation_keeps_configuration_out_of_running_core(self):
        self.item['enable']=False
        with patch.object(p,'command'),patch.object(p,'audit'),patch.object(p,'custom_xray_firewall_rule'):
            self.apply([self.item])
        self.assertEqual(p.load('xray.json'),self.cfg)
        self.assertEqual(p.load('disabled-inbounds.json'),[self.item['config']])
        self.assertIn('custom-test',p.load('settings.json')['disabledProtocolIds'])
    def test_vmess_listener_uses_same_managed_creation_transaction(self):
        self.item['config']['protocol']='vmess';self.item['config']['settings']={'clients':[]}
        with patch.object(p,'command'),patch.object(p,'audit'),patch.object(p,'custom_xray_firewall_rule'):
            self.assertTrue(self.apply([self.item])['success'])
        self.assertEqual(p.load('xray.json')['inbounds'][-1]['protocol'],'vmess')
        self.assertIn('custom-test',p.xray_protocol_ids(p.load('settings.json'),accounting=True))
    def test_core_rejection_does_not_change_firewall_or_state(self):
        before=p.FIREWALL_SCRIPT.read_text()
        with patch.object(p,'command',side_effect=ValueError('Core rejected candidate')),patch.object(p,'custom_xray_firewall_rule') as rule:
            with self.assertRaisesRegex(ValueError,'Core rejected'):self.apply([self.item])
        rule.assert_not_called();self.assertEqual(p.load('settings.json'),self.settings)
        self.assertEqual(p.FIREWALL_SCRIPT.read_text(),before);self.assertFalse((p.ROOT/'xray-inbound-change.json').exists())
    def test_restart_failure_restores_owned_firewall_and_configuration(self):
        restarts=0;before=p.FIREWALL_SCRIPT.read_text()
        def command(args,*unused,**kwargs):
            nonlocal restarts
            if args==['systemctl','restart','sorna-xray']:
                restarts+=1
                if restarts==1:raise ValueError('Restart failed')
            return ''
        with patch.object(p,'command',side_effect=command),patch.object(p,'custom_xray_firewall_rule') as rule:
            with self.assertRaisesRegex(ValueError,'Restart failed'):self.apply([self.item])
        self.assertEqual(p.load('settings.json'),self.settings);self.assertEqual(p.load('xray.json'),self.cfg)
        self.assertEqual(p.FIREWALL_SCRIPT.read_text(),before)
        self.assertEqual(rule.call_args_list[-1].args,('custom-test',self.item['config']['port'],False))
        self.assertFalse((p.ROOT/'xray-inbound-change.json').exists())
    def test_deletion_refuses_assigned_accounts_before_service_changes(self):
        with patch.object(p,'command'),patch.object(p,'audit'),patch.object(p,'custom_xray_firewall_rule'):self.apply([self.item])
        p.save('clients.json',[{'id':'existing','protocolIds':['custom-test']}])
        with patch.object(p,'command') as command:
            with self.assertRaisesRegex(ValueError,'account assignments'):self.apply(delete=['custom-test'])
        command.assert_not_called();self.assertIn('custom-test',p.load('settings.json')['customXrayInbounds'])
    def test_delete_removes_only_owned_listener_and_hook(self):
        original=p.FIREWALL_SCRIPT.read_text()
        with patch.object(p,'command'),patch.object(p,'audit'),patch.object(p,'custom_xray_firewall_rule') as rule:
            self.apply([self.item]);self.apply(delete=['custom-test'])
        self.assertEqual(p.load('xray.json'),self.cfg);self.assertEqual(p.FIREWALL_SCRIPT.read_text(),original)
        self.assertEqual(rule.call_args_list[-1].args,('custom-test',self.item['config']['port'],False))
        self.assertNotIn('custom-test',p.load('settings.json')['selectedProtocolIds'])
    def test_builtin_deletion_and_occupied_ports_are_rejected(self):
        with patch.object(p,'command') as command:
            with self.assertRaisesRegex(ValueError,'registered custom'):self.apply(delete=['vless-reality'])
            with socket.socket() as occupied:
                occupied.bind(('127.0.0.1',0));self.item['config']['port']=occupied.getsockname()[1]
                with self.assertRaisesRegex(ValueError,'already in use'):self.apply([self.item])
        command.assert_not_called()
    def test_revision_conflict_rejects_before_mutation(self):
        with patch.object(p,'command') as command:
            with self.assertRaisesRegex(ValueError,'configuration changed'):p.apply_custom_xray_inbounds({'create':[self.item],'delete':[]},self.settings,'0'*64)
        command.assert_not_called()
    def test_readiness_failure_rolls_back_configuration_and_firewall(self):
        before=p.FIREWALL_SCRIPT.read_text()
        with patch.object(p,'command'),patch.object(p,'custom_xray_firewall_rule'),patch.object(p,'wait_xray_listener_ready',side_effect=ValueError('Listener not ready')):
            with self.assertRaisesRegex(ValueError,'Listener not ready'):self.apply([self.item])
        self.assertEqual(p.load('settings.json'),self.settings)
        self.assertEqual(p.load('xray.json'),self.cfg)
        self.assertEqual(p.FIREWALL_SCRIPT.read_text(),before)
        self.assertFalse((p.ROOT/'xray-inbound-change.json').exists())
    def test_unexportable_vless_encryption_is_rejected_before_mutation(self):
        self.item['config']['settings']['decryption']='unsupported-encryption'
        with patch.object(p,'command') as command:
            with self.assertRaisesRegex(ValueError,'decryption must be none'):self.apply([self.item])
        command.assert_not_called();self.assertEqual(p.load('settings.json'),self.settings)
    def test_prepared_change_recovers_boot_configuration_without_runtime_commands(self):
        before=p.FIREWALL_SCRIPT.read_text()
        def interrupted(args,*unused,**kwargs):
            if args==['systemctl','restart','sorna-xray']:raise SystemExit('Simulated process interruption')
            return ''
        with patch.object(p,'command',side_effect=interrupted),patch.object(p,'custom_xray_firewall_rule'):
            with self.assertRaises(SystemExit):self.apply([self.item])
        self.assertTrue((p.ROOT/'xray-inbound-change.json').exists())
        with patch.object(p,'command') as command,patch.object(p,'custom_xray_firewall_rule') as rule:
            p.recover_xray_inbound_change(False)
        command.assert_not_called();rule.assert_not_called()
        self.assertEqual(p.load('settings.json'),self.settings);self.assertEqual(p.load('xray.json'),self.cfg)
        self.assertEqual(p.FIREWALL_SCRIPT.read_text(),before)
    def test_newer_firewall_script_prevents_recovery_and_retains_journal(self):
        def interrupted(args,*unused,**kwargs):
            if args==['systemctl','restart','sorna-xray']:raise SystemExit('Simulated interruption')
            return ''
        with patch.object(p,'command',side_effect=interrupted),patch.object(p,'custom_xray_firewall_rule'):
            with self.assertRaises(SystemExit):self.apply([self.item])
        p.FIREWALL_SCRIPT.write_text('# independently changed firewall\n')
        with patch.object(p,'custom_xray_firewall_rule') as rule:
            with self.assertRaisesRegex(ValueError,'Newer firewall'):p.recover_xray_inbound_change()
        rule.assert_not_called();self.assertTrue((p.ROOT/'xray-inbound-change.json').exists())
        self.assertEqual(p.FIREWALL_SCRIPT.read_text(),'# independently changed firewall\n')
    def test_firewall_changes_only_the_owned_tag_and_checks_readback(self):
        from types import SimpleNamespace
        with patch.object(p.subprocess,'run',side_effect=[SimpleNamespace(returncode=1),SimpleNamespace(returncode=0)]) as run,patch.object(p,'command') as command:
            p.custom_xray_firewall_rule('custom-test',23456,True)
        args=command.call_args.args[0]
        self.assertEqual(args[:4],['iptables','-w','10','-I'])
        self.assertIn('sorna-xray:custom-test',args);self.assertEqual(args[-2:],['-j','ACCEPT'])
        self.assertEqual(run.call_count,2)
        with patch.object(p.subprocess,'run',return_value=SimpleNamespace(returncode=2)),patch.object(p,'command') as command:
            with self.assertRaisesRegex(ValueError,'firewall check failed'):p.custom_xray_firewall_rule('custom-test',23456,True)
        command.assert_not_called()
