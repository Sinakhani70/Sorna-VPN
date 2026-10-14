import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch
from urllib.parse import urlsplit,parse_qs
spec=importlib.util.spec_from_file_location('ws_plane',pathlib.Path(__file__).parents[1]/'remote'/'control_plane.py')
plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)
class WebSocketSettings(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory();self.root=patch.object(plane,'ROOT',pathlib.Path(self.folder.name));self.root.start()
        self.settings={'host':'server.example','domain':'server.example','ports':{'vless-ws-tls':2053},'disabledProtocolIds':['wireguard','ssh-direct']}
        plane.save('settings.json',self.settings)
        plane.save('xray.json',{'inbounds':[{'tag':'vless-ws-tls','protocol':'vless','port':2053,'streamSettings':{'network':'ws','wsSettings':{'path':'/old'}}}]})
        plane.save('disabled-inbounds.json',[])
    def tearDown(self):self.root.stop();self.folder.cleanup()
    def test_path_change_updates_profile_and_retains_other_protocol_states(self):
        with patch.object(plane,'command'),patch.object(plane,'audit'):
            plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'sniffing':{'enabled':False},'wsPath':'/new-path'}],self.settings)
        self.assertEqual(plane.load('settings.json')['disabledProtocolIds'],['ssh-direct','wireguard'])
        link=plane.generated_xray_links(self.settings,{'protocolIds':['vless-ws-tls'],'uuid':'id','name':'Test'})[0]
        self.assertEqual(parse_qs(urlsplit(link['uri']).query)['path'],['/new-path'])
    def test_rejected_core_candidate_preserves_previous_configuration(self):
        original=plane.load('xray.json')
        with patch.object(plane,'command',side_effect=ValueError('invalid candidate')):
            with self.assertRaises(ValueError):plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'wsPath':'/new'}],self.settings)
        self.assertEqual(plane.load('xray.json'),original)
    def test_invalid_path_does_not_invoke_engine(self):
        with patch.object(plane,'command') as command:
            with self.assertRaisesRegex(ValueError,'Invalid WebSocket path'):plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'wsPath':'//bad'}],self.settings)
        command.assert_not_called()

    def test_listener_restart_records_unobserved_usage_before_counter_reset(self):
        client={'id':'cli-0123456789abcdef','protocolIds':['vless-ws-tls']}
        plane.save('clients.json',[client])
        restarted=False
        def command(args,*rest,**kwargs):
            nonlocal restarted
            if args==['systemctl','restart','sorna-xray']:
                self.assertEqual(plane.load('client-usage.json')[client['id']]['totalBytes'],175)
                restarted=True
        def counters(settings):
            return ({(client['id'],'xray-uplink'):('new' if restarted else 'old',25 if restarted else 175)}, {'vless-ws-tls'})
        with patch.object(plane,'command',side_effect=command),patch.object(plane,'traffic_counters',side_effect=counters),patch.object(plane,'audit'):
            plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'wsPath':'/changed'}],self.settings)
            plane.collect_client_usage([client])
        self.assertTrue(restarted)
        self.assertEqual(plane.load('client-usage.json')[client['id']]['totalBytes'],200)

    def test_invalid_candidate_does_not_sample_usage(self):
        with patch.object(plane,'command',side_effect=ValueError('invalid candidate')),patch.object(plane,'collect_client_usage') as sample:
            with self.assertRaises(ValueError):
                plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'wsPath':'/changed'}],self.settings)
        sample.assert_not_called()

    def test_usage_write_failure_prevents_listener_restart(self):
        old=plane.load('xray.json')
        with patch.object(plane,'command') as command,patch.object(plane,'collect_client_usage',side_effect=OSError('storage unavailable')):
            with self.assertRaises(OSError):
                plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'wsPath':'/changed'}],self.settings)
        self.assertEqual(plane.load('xray.json'),old)
        self.assertFalse((plane.ROOT/'xray-inbound-change.json').exists())
        self.assertNotIn(['systemctl','restart','sorna-xray'],[call.args[0] for call in command.call_args_list])

    def journal(self,phase):
        old={name:plane.load(name) for name in ['xray.json','disabled-inbounds.json','settings.json']}
        import copy
        new=copy.deepcopy(old);new['xray.json']['inbounds'][0]['streamSettings']['wsSettings']['path']='/changed'
        new['settings.json']['disabledProtocolIds']=['wireguard']
        plane.save('xray-inbound-change.json',{'phase':phase,'old':old,'new':new})
        return old,new
    def test_prepared_recovery_restores_all_files_after_partial_write(self):
        old,new=self.journal('prepared');plane.save('xray.json',new['xray.json'])
        with patch.object(plane,'command'):plane.recover_xray_inbound_change()
        for name,value in old.items():self.assertEqual(plane.load(name),value)
        self.assertFalse((plane.ROOT/'xray-inbound-change.json').exists())
    def test_committed_recovery_keeps_new_configuration_without_starting_services_at_boot(self):
        old,new=self.journal('committed')
        with patch.object(plane,'command') as command:plane.recover_xray_inbound_change(False)
        command.assert_not_called()
        for name,value in new.items():self.assertEqual(plane.load(name),value)
    def test_newer_configuration_is_not_overwritten(self):
        self.journal('prepared');newer=dict(self.settings,host='new-server.example');plane.save('settings.json',newer)
        with patch.object(plane,'command') as command:
            with self.assertRaisesRegex(ValueError,'newer configuration'):plane.recover_xray_inbound_change()
        command.assert_not_called();self.assertEqual(plane.load('settings.json'),newer)
        self.assertTrue((plane.ROOT/'xray-inbound-change.json').exists())
    def test_failed_service_recovery_retains_journal(self):
        self.journal('prepared')
        with patch.object(plane,'command',side_effect=RuntimeError('service down')):
            with self.assertRaises(RuntimeError):plane.recover_xray_inbound_change()
        self.assertTrue((plane.ROOT/'xray-inbound-change.json').exists())

    def test_stale_revision_rejects_before_candidate_or_runtime_changes(self):
        revision=plane.xray_inbound_revision()
        changed=dict(self.settings,host='other.example');plane.save('settings.json',changed)
        original=plane.load('xray.json')
        with patch.object(plane,'command') as command:
            with self.assertRaisesRegex(ValueError,'configuration changed'):
                plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'wsPath':'/stale'}],changed,revision)
        command.assert_not_called()
        self.assertEqual(plane.load('xray.json'),original)
        self.assertFalse((plane.ROOT/'xray-inbound-change.json').exists())
        self.assertFalse((plane.ROOT/'xray-candidate.json').exists())
    def test_matching_revision_allows_change(self):
        revision=plane.xray_inbound_revision()
        with patch.object(plane,'command'),patch.object(plane,'audit'):
            plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'wsPath':'/current'}],self.settings,revision)
        self.assertNotEqual(plane.xray_inbound_revision(),revision)
        self.assertEqual(plane.load('xray.json')['inbounds'][0]['streamSettings']['wsSettings']['path'],'/current')
    def test_rpc_requires_revision_for_listener_changes(self):
        with patch.object(plane,'recover_wireguard_state'),patch.object(plane,'recover_standalone_creations'),patch.object(plane,'apply_xray_sniffing') as apply:
            with self.assertRaisesRegex(ValueError,'configuration revision'):plane.rpc('applyXraySniffing',[[]])
        apply.assert_not_called()

    def test_host_and_early_data_are_reflected_in_generated_profile(self):
        with patch.object(plane,'command'),patch.object(plane,'audit'):
            plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'wsPath':'/entry?token=ok&ed=8192','wsHost':'cdn.example','wsEarlyData':True}],self.settings)
        options=plane.load('xray.json')['inbounds'][0]['streamSettings']['wsSettings']
        self.assertEqual(options['host'],'cdn.example')
        self.assertEqual(parse_qs(urlsplit(options['path']).query),{'token':['ok'],'ed':['2560']})
        link=plane.generated_xray_links(self.settings,{'protocolIds':['vless-ws-tls'],'uuid':'id','name':'Test'})[0]
        query=parse_qs(urlsplit(link['uri']).query)
        self.assertEqual(query['host'],['cdn.example']);self.assertEqual(query['path'],[options['path']])
    def test_disabling_early_data_removes_only_ed_parameter(self):
        with patch.object(plane,'command'),patch.object(plane,'audit'):
            plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'wsPath':'/entry?token=ok&ed=2560','wsEarlyData':False}],self.settings)
        path=plane.load('xray.json')['inbounds'][0]['streamSettings']['wsSettings']['path']
        self.assertEqual(parse_qs(urlsplit(path).query),{'token':['ok']})

    def tls_listener(self):
        cfg=plane.load('xray.json');stream=cfg['inbounds'][0]['streamSettings'];stream['security']='tls';stream['tlsSettings']={'certificates':[{'certificateFile':'managed.pem','keyFile':'managed.key'}]};plane.save('xray.json',cfg)
    def test_tls_edit_preserves_certificate_paths_and_updates_profile_alpn(self):
        self.tls_listener()
        with patch.object(plane,'command'),patch.object(plane,'audit'):
            plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'tlsOptions':{'minVersion':'1.3','maxVersion':'1.3','alpn':['http/1.1'],'rejectUnknownSni':True}}],self.settings)
        tls=plane.load('xray.json')['inbounds'][0]['streamSettings']['tlsSettings']
        self.assertEqual(tls['minVersion'],'1.3');self.assertTrue(tls['rejectUnknownSni'])
        self.assertEqual(tls['certificates'],[{'certificateFile':'managed.pem','keyFile':'managed.key'}])
        link=plane.generated_xray_links(self.settings,{'protocolIds':['vless-ws-tls'],'uuid':'id','name':'Test'})[0]
        self.assertEqual(parse_qs(urlsplit(link['uri']).query)['alpn'],['http/1.1'])
    def test_ws_incompatible_alpn_is_rejected_without_engine_change(self):
        self.tls_listener()
        with patch.object(plane,'command') as command:
            with self.assertRaisesRegex(ValueError,'HTTP/1.1'):plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'tlsOptions':{'alpn':['h2']}}],self.settings)
        command.assert_not_called()
    def test_tls_editor_cannot_replace_managed_certificate_paths(self):
        self.tls_listener()
        with patch.object(plane,'command') as command:
            with self.assertRaisesRegex(ValueError,'Unsupported TLS'):plane.apply_xray_sniffing([{'id':'vless-ws-tls','enable':True,'tlsOptions':{'certificates':[]}}],self.settings)
        command.assert_not_called()

    def reality_listener(self):
        cfg=plane.load('xray.json');listener=cfg['inbounds'][0];listener['tag']='vless-reality'
        listener['streamSettings']={'network':'tcp','security':'reality','realitySettings':{'target':'old.example:443','serverNames':['old.example'],'privateKey':'managed-key','shortIds':['abcd']}}
        plane.save('xray.json',cfg);self.settings['ports']['vless-reality']=443;plane.save('settings.json',self.settings)
        (plane.ROOT/'reality-private.key').write_text('managed-key',encoding='utf-8')
        (plane.ROOT/'reality-short-id').write_text('abcd',encoding='utf-8')
    def test_reality_target_and_sni_apply_without_replacing_keys(self):
        self.reality_listener()
        with patch.object(plane,'command',return_value='Public key: public-key'),patch.object(plane,'audit'):
            plane.apply_xray_sniffing([{'id':'vless-reality','enable':True,'realityOptions':{'target':'new.example:443','serverNames':['new.example','alternate.example']}}],self.settings)
            link=plane.generated_xray_links(self.settings,{'protocolIds':['vless-reality'],'uuid':'id','name':'Test'})[0]
        reality=plane.load('xray.json')['inbounds'][0]['streamSettings']['realitySettings']
        self.assertEqual(reality['target'],'new.example:443');self.assertEqual(reality['privateKey'],'managed-key');self.assertEqual(reality['shortIds'],['abcd'])
        self.assertEqual(parse_qs(urlsplit(link['uri']).query)['sni'],['new.example'])
    def test_reality_options_cannot_replace_private_key(self):
        self.reality_listener()
        with patch.object(plane,'command') as command:
            with self.assertRaisesRegex(ValueError,'Unsupported REALITY'):plane.apply_xray_sniffing([{'id':'vless-reality','enable':True,'realityOptions':{'target':'new.example:443','serverNames':['new.example'],'privateKey':'foreign'}}],self.settings)
        command.assert_not_called()
    def test_reality_target_must_include_port(self):
        self.reality_listener()
        with patch.object(plane,'command') as command:
            with self.assertRaisesRegex(ValueError,'hostname and port'):plane.apply_xray_sniffing([{'id':'vless-reality','enable':True,'realityOptions':{'target':'new.example','serverNames':['new.example']}}],self.settings)
        command.assert_not_called()
