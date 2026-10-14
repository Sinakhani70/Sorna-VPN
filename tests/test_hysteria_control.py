import pathlib,sys,tempfile,unittest
from unittest.mock import patch,MagicMock
sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
import control_plane as p

class HysteriaControlHealth(unittest.TestCase):
    def test_hysteria_runtime_errors_are_available_in_panel_logs(self):
        import json
        event={'_SYSTEMD_UNIT':'sorna-hysteria.service','MESSAGE':'listener startup failed','PRIORITY':'3','__REALTIME_TIMESTAMP':'1791712800000000','__CURSOR':'health-fixture'}
        with patch.object(p,'command',return_value=json.dumps(event)) as command:
            rows=p.journal_logs({'selectedProtocolIds':['hysteria2']})
        self.assertIn('sorna-hysteria.service',command.call_args.args[0])
        self.assertEqual(rows[0]['message'],'listener startup failed');self.assertEqual(rows[0]['severity'],'error')

    def test_shared_certificate_restarts_hysteria_on_additional_node(self):
        with tempfile.TemporaryDirectory() as tmp:
            original_path=pathlib.Path;root=original_path(tmp);folder=root/'vpn.example.org';folder.mkdir()
            (folder/'fullchain.pem').write_text('old-cert');(folder/'privkey.pem').write_text('old-key')
            def path_for(value):return root if str(value)=='/etc/letsencrypt/live' else original_path(value)
            state={'required':True,'domain':'vpn.example.org','nodeId':'exit-de','fingerprint':'new-cert-hash'}
            settings={'nodeId':'exit-de','certificateManagedBy':'main','selectedProtocolIds':['hysteria2']}
            with patch.object(p.pathlib,'Path',side_effect=path_for),patch.object(p,'shared_certificate_state',return_value=state),patch.object(p,'command',return_value='matching-public-key') as command,patch.object(p,'audit'):
                result=p.apply_shared_certificate({'nodeId':'exit-de','material':{'domain':'vpn.example.org','fullchain':'new-cert','privateKey':'new-key'}},settings)
            self.assertTrue(result['success']);self.assertEqual((folder/'fullchain.pem').read_text(),'new-cert')
            self.assertIn(['systemctl','restart','sorna-hysteria'],[call.args[0] for call in command.call_args_list])

    def test_certificate_issuance_reloads_active_hysteria_only(self):
        for disabled in [False,True]:
            with self.subTest(disabled=disabled),tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'RENEWAL_ROOT',pathlib.Path(tmp)),patch.object(p,'certificates',return_value=[{'status':'Healthy','keyType':'ECC-P256'}]),patch.object(p,'command') as command,patch.object(p,'audit'):
                (pathlib.Path(tmp)/'vpn.example.org.conf').write_text('[renewalparams]\nauthenticator = webroot\n')
                settings={'selectedProtocolIds':['hysteria2'],'disabledProtocolIds':['hysteria2'] if disabled else []}
                p.finish_certificate_issuance('vpn.example.org',True,'ECC-P256','',settings)
                restarted=any(call.args[0]==['systemctl','reload-or-restart','sorna-hysteria'] for call in command.call_args_list)
                self.assertEqual(restarted,not disabled)

    def test_shared_password_accepts_hysteria_and_rejects_invalid_values(self):
        secret='valid-hysteria-secret'
        p.validate_shared_protocol_password(secret,['hysteria2'])
        p.validate_shared_protocol_password(secret,['trojan-tls'])
        for value in ['short','x'*257,'valid-secret\n',None]:
            with self.subTest(value=value),self.assertRaises(ValueError):p.validate_shared_protocol_password(value,['hysteria2'])
        with self.assertRaisesRegex(ValueError,'no installed'):p.validate_shared_protocol_password(secret,['wireguard'])
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)):
            p.save('settings.json',{'selectedProtocolIds':['hysteria2'],'ports':{'hysteria2':8444},'host':'192.0.2.1','domain':'vpn.example.org','panelPort':18445,'panelTls':False})
            client=p.client_model({'name':'Hy account','protocols':['hysteria2'],'trojanPassword':secret})
            self.assertEqual(client['trojanPassword'],secret)
            self.assertEqual(p.hysteria_auth([client])['userpass'][client['id']],secret)

    def test_account_recovery_uses_committed_accounts_and_preserves_tls(self):
        for committed in [False,True]:
            with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command') as command:
                client={'id':'cli-0123456789abcdef','status':'ACTIVE','protocolIds':['hysteria2'],'trojanPassword':'secret'}
                old={'auth':p.hysteria_auth([]),'tls':{'cert':'managed-cert'}}
                new=dict(old,auth=p.hysteria_auth([client]))
                p.save('settings.json',{'selectedProtocolIds':['hysteria2']})
                p.save('clients.json',[client] if committed else [])
                p.save('hysteria.json',new)
                p.save('hysteria-account-change.json',{'oldConfig':old,'newConfig':new})
                self.assertTrue(p.recover_hysteria_account_change())
                self.assertEqual(p.load('hysteria.json'),new if committed else old)
                self.assertFalse((p.ROOT/'hysteria-account-change.json').exists())
                self.assertEqual(command.call_args_list[0].args[0],['systemctl','restart','sorna-hysteria'])

    def test_interrupted_service_change_recovers_phase_and_rejects_newer_settings(self):
        for phase in ['prepared','committed']:
            with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command') as command:
                old={'selectedProtocolIds':['hysteria2'],'disabledProtocolIds':['hysteria2'],'ports':{'hysteria2':18447}}
                new=dict(old,disabledProtocolIds=[])
                command.side_effect=lambda args: '123' if '--property=MainPID' in args else 'UNCONN 0 0 0.0.0.0:18447 0.0.0.0:* users:(("hysteria",pid=123,fd=7))'
                record={'phase':phase,'oldSettings':old,'newSettings':new}
                p.save('settings.json',new);p.save('hysteria-service-change.json',record)
                self.assertTrue(p.recover_hysteria_service_change())
                self.assertEqual(p.load('settings.json'),old if phase=='prepared' else new)
                self.assertFalse((p.ROOT/'hysteria-service-change.json').exists())
                expected='disable' if phase=='prepared' else 'enable'
                self.assertEqual(command.call_args_list[0].args[0],['systemctl',expected,'--now','sorna-hysteria'])
                command.reset_mock()
                p.save('settings.json',dict(new,domain='new.example'))
                p.save('hysteria-service-change.json',record)
                with self.assertRaisesRegex(ValueError,'Newer settings'):p.recover_hysteria_service_change()
                command.assert_not_called()
                self.assertTrue((p.ROOT/'hysteria-service-change.json').exists())

    def test_failed_udp_recovery_keeps_journal_for_retry(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command',return_value=''):
            old={'disabledProtocolIds':['hysteria2'],'ports':{'hysteria2':18447}}
            new=dict(old,disabledProtocolIds=[])
            p.save('settings.json',new)
            p.save('hysteria-service-change.json',{'phase':'committed','oldSettings':old,'newSettings':new})
            with self.assertRaisesRegex(ValueError,'UDP listener'):p.recover_hysteria_service_change()
            self.assertTrue((p.ROOT/'hysteria-service-change.json').exists())
            with patch.object(p,'command',side_effect=lambda args: '123' if '--property=MainPID' in args else 'UNCONN 0 0 0.0.0.0:18447 0.0.0.0:* users:(("hysteria",pid=123,fd=7))'):
                self.assertTrue(p.recover_hysteria_service_change())
            self.assertFalse((p.ROOT/'hysteria-service-change.json').exists())

    def test_default_tunnel_rewrites_endpoint_and_fails_closed_when_disconnected(self):
        from urllib.parse import urlsplit,parse_qs
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'cluster_tunnel_inventory') as inventory:
            settings={'nodeId':'main','host':'192.0.2.1','domain':'vpn.example.org','ports':{'hysteria2':8444},'hysteriaTunnelId':'bridge'}
            client={'id':'cli-0123456789abcdef','name':'Test','protocolIds':['hysteria2'],'trojanPassword':'secret'}
            p.save('inventory-peers.json',[{'nodeId':'entry','host':'198.51.100.9'}])
            inventory.return_value=[{'id':'bridge','exitServerId':'main','entryServerId':'entry','status':'healthy','reconnectState':'connected','serviceHealth':{'entry':True,'exit':True},'ports':{'hysteria2':28444},'targetPorts':{'hysteria2':8444}}]
            link=p.generated_xray_links(settings,client)[0];uri=urlsplit(link['uri'])
            self.assertEqual((uri.hostname,uri.port),('198.51.100.9',28444))
            self.assertEqual(parse_qs(uri.query)['sni'],['vpn.example.org'])
            direct=urlsplit(p.generated_xray_links(settings,client,False)[0]['uri'])
            self.assertEqual((direct.hostname,direct.port),('192.0.2.1',8444))
            inventory.return_value=[]
            failed=p.generated_xray_links(settings,client)[0]
            self.assertEqual(failed['uri'],'')
            self.assertIn('not connected',failed['routeError'])

    def test_certificate_inventory_reports_hysteria_dependency(self):
        with patch.object(pathlib.Path,'exists',return_value=False),patch.object(pathlib.Path,'read_text',side_effect=FileNotFoundError):
            rows=p.certificates({'domain':'vpn.example.org','selectedProtocolIds':['hysteria2','wireguard']})
            self.assertEqual(rows[0]['usedByProtocols'],['hysteria2'])
            self.assertEqual(rows[0]['status'],'Missing')

    def test_unchanged_accounts_do_not_restart_service(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command') as command:
            p.save('settings.json',{'selectedProtocolIds':['hysteria2']})
            p.save('hysteria.json',{'auth':{'type':'command','command':'/usr/bin/false'}})
            p.apply_hysteria_clients([])
            command.assert_not_called()

    def test_account_change_captures_usage_before_restart(self):
        events=[]
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'collect_client_usage',side_effect=lambda clients:events.append('usage')),patch.object(p,'command',side_effect=lambda args:events.append(args[1])):
            p.save('settings.json',{'selectedProtocolIds':['hysteria2']})
            p.save('hysteria.json',{'auth':{'type':'command','command':'/usr/bin/false'}})
            p.apply_hysteria_clients([{'id':'cli-0123456789abcdef','status':'ACTIVE','protocolIds':['hysteria2'],'trojanPassword':'secret'}])
            self.assertEqual(events,['usage','restart','is-active'])

    def test_disable_captures_usage_before_stopping_service(self):
        events=[]
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'audit'),patch.object(p,'collect_client_usage',side_effect=lambda clients:events.append('usage')),patch.object(p,'command',side_effect=lambda args:events.append(args[1])):
            settings={'selectedProtocolIds':['hysteria2'],'ports':{'hysteria2':18447}}
            p.save('settings.json',settings)
            p.set_hysteria_enabled(settings,False)
            self.assertEqual(events,['usage','disable'])

    def test_first_and_last_account_switch_between_userpass_and_deny_all(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command'):
            p.save('settings.json',{'selectedProtocolIds':['hysteria2']})
            p.save('hysteria.json',{'auth':{'type':'command','command':'/usr/bin/false'}})
            p.apply_hysteria_clients([{'id':'cli-0123456789abcdef','status':'ACTIVE','protocolIds':['hysteria2'],'trojanPassword':'secret'}])
            self.assertEqual(p.load('hysteria.json')['auth'],{'type':'userpass','userpass':{'cli-0123456789abcdef':'secret'}})
            p.apply_hysteria_clients([])
            self.assertEqual(p.load('hysteria.json')['auth'],{'type':'command','command':'/usr/bin/false'})
    def test_statistics_use_authenticated_loopback_and_account_identity(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'service_counter_epoch',return_value='boot:pid:start'),patch.object(p.http.client,'HTTPConnection') as factory:
            p.save('hysteria.json',{'trafficStats':{'listen':'127.0.0.1:8093','secret':'s'*32}})
            response=MagicMock();response.status=200;response.read.return_value=b'{"cli-0123456789abcdef":{"tx":125,"rx":250}}'
            factory.return_value.getresponse.return_value=response
            counters,available=p.traffic_counters({'selectedProtocolIds':['hysteria2']})
            self.assertEqual(available,{'hysteria2'})
            self.assertEqual(counters[('cli-0123456789abcdef','hysteria-uplink')],('boot:pid:start',125))
            self.assertEqual(counters[('cli-0123456789abcdef','hysteria-downlink')][1],250)
            factory.return_value.request.assert_called_once_with('GET','/traffic',headers={'Authorization':'s'*32})
            factory.return_value.close.assert_called_once()
            response.read.return_value=b'{"cli-0123456789abcdef":{"tx":true,"rx":250}}'
            self.assertEqual(p.traffic_counters({'selectedProtocolIds':['hysteria2']}),({},set()))
    def test_enable_requires_udp_listener_and_preserves_disabled_state_on_failure(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'command',return_value='') as command:
            settings={'selectedProtocolIds':['hysteria2'],'disabledProtocolIds':['hysteria2'],'ports':{'hysteria2':18447}}
            p.save('settings.json',settings)
            with self.assertRaisesRegex(ValueError,'UDP listener'):p.set_hysteria_enabled(settings,True)
            self.assertEqual(p.load('settings.json'),settings)
            self.assertEqual(command.call_args.args[0],['systemctl','disable','--now','sorna-hysteria'])
    def test_udp_socket_owned_by_another_process_is_not_healthy(self):
        for pid,socket_pid,socket_port in [('123','456',18447),('0','123',18447),('123','123',18448)]:
            with self.subTest(pid=pid,socket_pid=socket_pid,port=socket_port),patch.object(p,'command',side_effect=lambda args: pid if '--property=MainPID' in args else f'UNCONN 0 0 0.0.0.0:{socket_port} 0.0.0.0:* users:(("other",pid={socket_pid},fd=7))'):
                with self.assertRaisesRegex(ValueError,'UDP listener'):
                    p.check_hysteria_listener({'ports':{'hysteria2':18447}},timeout=0)

    def test_listener_readiness_retries_until_owned_udp_socket_appears(self):
        attempts=[]
        def run(args):
            if '--property=MainPID' in args:return '123'
            if args[0]=='ss':
                attempts.append(True)
                return '' if len(attempts)==1 else 'UNCONN 0 0 0.0.0.0:18447 0.0.0.0:* users:(("hysteria",pid=123,fd=7))'
            return ''
        with patch.object(p,'command',side_effect=run),patch.object(p.time,'sleep') as sleep:
            p.check_hysteria_listener({'ports':{'hysteria2':18447}})
        self.assertEqual(len(attempts),2)
        sleep.assert_called_once()

    def test_enable_with_realistic_socket_output_saves_enabled_state(self):
        with tempfile.TemporaryDirectory() as tmp,patch.object(p,'ROOT',pathlib.Path(tmp)),patch.object(p,'audit'),patch.object(p,'command',side_effect=['','','123','UNCONN 0 0 0.0.0.0:18447 0.0.0.0:* users:(("hysteria",pid=123,fd=7))']):
            settings={'disabledProtocolIds':['hysteria2'],'ports':{'hysteria2':18447}}
            p.save('settings.json',settings)
            self.assertTrue(p.set_hysteria_enabled(settings,True))
            self.assertEqual(p.load('settings.json')['disabledProtocolIds'],[])
