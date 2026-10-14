import importlib.util,json,pathlib,tempfile,unittest
from types import SimpleNamespace
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('registry_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class InstalledProtocolRegistry(unittest.TestCase):
    def test_account_rpc_moves_inbound_membership_and_restores_on_runtime_failure(self):
        for fail in [False,True]:
            with self.subTest(fail=fail):
                cfg={'inbounds':[{'tag':tag,'protocol':'vless','settings':{'clients':[]}} for tag in ['first','second']]}
                settings={'selectedProtocolIds':['first','second'],'ports':{'first':18443,'second':18444}}
                client={'id':'cli-0123456789abcdef','name':'Membership test','status':'ACTIVE','protocols':['first'],'protocolIds':['first'],'uuid':'11111111-1111-4111-8111-111111111111','trafficLimitGb':0}
                cfg['inbounds'][0]['settings']['clients']=[{'id':client['uuid'],'email':client['id']}]
                p.save('settings.json',settings);p.save('clients.json',[client]);p.save('xray.json',cfg);p.save('disabled-inbounds.json',[])
                restarts=[]
                def command(args,*unused,**kwargs):
                    if args==['systemctl','restart','sorna-xray']:
                        restarts.append(args)
                        if fail and len(restarts)==1:raise ValueError('Injected restart failure')
                    return ''
                with patch.object(p,'command',side_effect=command),patch.object(p,'apply_wireguard_clients'),patch.object(p,'apply_ssh_membership'),patch.object(p,'apply_hysteria_clients'),patch.object(p,'audit'),patch.object(p,'validated_traffic_limit',return_value=0),patch.object(p,'current_client_profiles',side_effect=lambda settings,clients:clients),patch.object(p,'selected_wireguard_profiles',side_effect=lambda settings,clients:clients):
                    if fail:
                        with self.assertRaisesRegex(ValueError,'Injected restart failure'):p.rpc('updateClient',[client['id'],{'protocols':['second']}])
                    else:p.rpc('updateClient',[client['id'],{'protocols':['second']}])
                expected='first' if fail else 'second'
                self.assertEqual(p.load('clients.json')[0]['protocolIds'],[expected])
                inbounds=p.load('xray.json')['inbounds']
                self.assertEqual([row['tag'] for row in inbounds if row['settings']['clients']],[expected])

    def test_explicit_inbound_selection_replaces_xray_membership_and_keeps_other_protocols(self):
        self.assertEqual(p.selected_client_inbounds(['ssh-custom','second','wireguard'],['second'],self.settings),['wireguard','second'])
        self.assertEqual(p.selected_client_inbounds(['ssh-custom','wireguard'],[],self.settings),['wireguard'])
        for tags in [['missing'],['second','second'],None,'second']:
            with self.subTest(tags=tags),self.assertRaises(ValueError):p.selected_client_inbounds(['wireguard'],tags,self.settings)
        with self.assertRaises(ValueError):p.selected_client_inbounds(['ssh-custom'],[],self.settings)
        p.save('settings.json',dict(self.settings,host='192.0.2.1',panelPort=18445))
        with patch.object(p,'generated_xray_links',return_value=[]),patch.object(p,'validated_traffic_limit',return_value=0):
            account=p.client_model({'name':'Selected listener','protocols':['ssh-custom','second'],'inboundTags':['second']})
        self.assertEqual(account['protocolIds'],['second'])

    def test_installed_shadowsocks_is_available_for_runtime_accounting(self):
        p.save('xray.json',{'inbounds':[{'tag':'shadowsocks-2022','protocol':'shadowsocks','port':8388}]})
        settings={'selectedProtocolIds':['shadowsocks-2022']}
        self.assertEqual(p.xray_protocol_ids(settings,accounting=True),{'shadowsocks-2022'})
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=patch.object(p,'ROOT',pathlib.Path(self.tmp.name));self.root.start()
        self.settings={'selectedProtocolIds':['ssh-custom','second','wireguard','vless-fake'],'ports':{'ssh-custom':12345,'second':12346,'wireguard':51820,'vless-fake':12347}}
        self.cfg={'inbounds':[{'tag':'ssh-custom','protocol':'vless','port':12345}], 'api':{'listen':'127.0.0.1:10085','services':['StatsService']},'policy':{'levels':{'0':{'statsUserUplink':True,'statsUserDownlink':True}}}}
        p.save('xray.json',self.cfg);p.save('disabled-inbounds.json',[{'tag':'second','protocol':'trojan','port':12346}]);p.save('settings.json',self.settings)
    def tearDown(self):self.root.stop();self.tmp.cleanup()
    def test_selected_custom_tags_and_disabled_core_config_are_recognized(self):
        self.assertEqual(p.xray_protocol_ids(self.settings),{'ssh-custom','second'})
        self.assertEqual(p.xray_protocol_ids(self.settings,accounting=True),{'ssh-custom','second'})
    def test_account_model_accepts_more_than_six_installed_listeners(self):
        tags=['listener-'+str(index) for index in range(8)]
        p.save('settings.json',{'host':'127.0.0.1','panelPort':18445,'selectedProtocolIds':tags,'ports':{tag:20000+index for index,tag in enumerate(tags)}})
        with patch.object(p,'generated_xray_links',return_value=[]),patch.object(p,'validated_traffic_limit',return_value=0):
            account=p.client_model({'name':'Multi listener','protocols':tags})
        self.assertEqual(account['protocolIds'],tags)
        with patch.object(p,'generated_xray_links'),patch.object(p,'validated_traffic_limit',return_value=0):
            with self.assertRaisesRegex(ValueError,'uninstalled'):p.client_model({'protocols':tags+['missing']})
    def test_protocol_selection_is_bounded_and_rejects_invalid_types(self):
        p.validate_client_protocol_selection(['listener-'+str(index) for index in range(68)])
        for value in [[],['listener']*69,'listener',[None],None]:
            with self.assertRaises(ValueError):p.validate_client_protocol_selection(value)
    def test_core_protocol_wins_over_a_misleading_builtin_tag(self):
        p.save('xray.json',{'inbounds':[{'tag':'vless-reality','protocol':'socks'}]})
        settings={'selectedProtocolIds':['vless-reality']}
        self.assertEqual(p.xray_protocol_ids(settings),{'vless-reality'})
        self.assertEqual(p.xray_protocol_ids(settings,accounting=True),set())
    def test_uninstalled_and_unselected_listeners_do_not_become_available(self):
        self.assertEqual(p.xray_protocol_ids({'selectedProtocolIds':['vless-fake']}),set())
        self.assertEqual(p.xray_protocol_ids({'selectedProtocolIds':[]}),set())
    def test_custom_xray_tag_starting_with_ssh_does_not_add_ssh_service(self):
        settings={'selectedProtocolIds':['ssh-custom']}
        with patch.object(p.subprocess,'run',return_value=SimpleNamespace(returncode=0)):
            health=p.service_health(settings)
        self.assertIn('sorna-xray',health);self.assertNotIn('sorna-sshd',health)
        with patch.object(p,'command') as command,patch.object(p,'audit'):
            p.restart_vpn_services(settings,'xray')
        self.assertIn(['systemctl','restart','sorna-xray'],[call.args[0] for call in command.call_args_list])
    def test_actual_user_counters_are_available_for_custom_tags(self):
        identifier='cli-'+'a'*16
        response=json.dumps({'stat':[{'name':'user>>>'+identifier+'>>>traffic>>>uplink','value':123}]})
        settings={'selectedProtocolIds':['ssh-custom','second']}
        with patch.object(p,'service_counter_epoch',return_value='epoch'),patch.object(p,'command',return_value=response):
            counters,available=p.traffic_counters(settings)
        self.assertEqual(available,{'ssh-custom','second'})
        self.assertEqual(counters[(identifier,'xray-uplink')],('epoch',123))
    def test_api_failure_does_not_claim_custom_accounting_availability(self):
        with patch.object(p,'service_counter_epoch',return_value='epoch'),patch.object(p,'command',side_effect=ValueError('API offline')):
            counters,available=p.traffic_counters({'selectedProtocolIds':['ssh-custom']})
        self.assertEqual(counters,{});self.assertEqual(available,set())
    def test_protocol_inventory_uses_core_category_for_custom_tag(self):
        with patch.object(p,'recover_wireguard_state'),patch.object(p,'recover_standalone_creations'):
            rows=p.rpc('getProtocols',[])
        self.assertEqual(next(row for row in rows if row['id']=='ssh-custom')['category'],'xray')
        self.assertEqual(next(row for row in rows if row['id']=='vless-fake')['category'],'other')
