import copy,importlib.util,pathlib,unittest,json,tempfile
from unittest.mock import patch
spec=importlib.util.spec_from_file_location('protocol_addition_provision',pathlib.Path(__file__).parents[1]/'remote/provision.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class ProtocolAdditionTests(unittest.TestCase):
    def test_changed_assignments_are_rechecked_before_stopping_agent(self):
        old,_=self.fixtures()
        draft={'selectedProtocolIds':old['selectedProtocolIds'],'ports':old['ports'],'webPanel':{'domain':old['domain'],'port':old['panelPort'],'enableTls':old['panelTls']}}
        with tempfile.TemporaryDirectory() as folder,patch.object(p,'ROOT',pathlib.Path(folder)),patch.object(p,'run') as run:
            changed=copy.deepcopy(old);changed['panelTls']=False
            (p.ROOT/'settings.json').write_text(json.dumps(changed))
            with self.assertRaisesRegex(ValueError,'requires a migration'):p.provision_server(draft)
            run.assert_not_called()

    def test_reservation_checks_new_ports_once_and_resumes_only_recorded_upgrade(self):
        old,draft=self.fixtures()
        with tempfile.TemporaryDirectory() as folder,patch.object(p,'ROOT',pathlib.Path(folder)),patch.object(p,'check_installation_ports') as check:
            (p.ROOT/'settings.json').write_text(json.dumps(old))
            first=p.reserve_protocol_addition(draft)
            check.assert_called_once_with({'hysteria2':8444,'shadowsocks-2022':8388})
            self.assertEqual(json.loads((p.ROOT/'protocol-additions.json').read_text()),first)
            self.assertEqual(p.reserve_protocol_addition(draft),first)
            self.assertEqual(check.call_count,1)
            changed=copy.deepcopy(draft);changed['ports']['hysteria2']=8445
            with self.assertRaisesRegex(ValueError,'recorded protocol addition'):p.reserve_protocol_addition(changed)

    def test_port_or_tag_collision_does_not_leave_maintenance_marker(self):
        for collision in ['port','custom','disabled','active']:
            old,draft=self.fixtures()
            with self.subTest(collision=collision),tempfile.TemporaryDirectory() as folder,patch.object(p,'ROOT',pathlib.Path(folder)):
                if collision=='custom':old['customXrayInbounds']={'shadowsocks-2022':{}}
                (p.ROOT/'settings.json').write_text(json.dumps(old))
                if collision=='active':(p.ROOT/'xray.json').write_text(json.dumps({'inbounds':[{'tag':'shadowsocks-2022'}]}))
                if collision=='disabled':(p.ROOT/'disabled-inbounds.json').write_text(json.dumps([{'tag':'shadowsocks-2022'}]))
                with patch.object(p,'check_installation_ports',side_effect=RuntimeError('Port already used')):
                    with self.assertRaises((RuntimeError,ValueError)):p.reserve_protocol_addition(draft)
                self.assertFalse((p.ROOT/'protocol-additions.json').exists())

    def test_resume_keeps_clients_applied_before_interruption(self):
        inbound={'tag':'shadowsocks-2022','port':8388,'settings':{'password':'server-key','clients':[]}}
        existing=copy.deepcopy(inbound);existing['settings']['clients']=[{'password':'existing-user-key'}]
        result=p.merge_added_xray_inbounds({'inbounds':[existing]},{'inbounds':[inbound]},['shadowsocks-2022'],resuming=True)
        self.assertEqual(result['inbounds'],[existing])
        existing['port']=9000
        with self.assertRaises(ValueError):p.merge_added_xray_inbounds({'inbounds':[existing]},{'inbounds':[inbound]},['shadowsocks-2022'],resuming=True)

    def test_configure_xray_merges_reserved_addition_and_preserves_existing_accounts(self):
        old,draft=self.fixtures();draft['mainServer']={'sshPort':22}
        existing={'inbounds':[{'tag':'vless-reality','port':18443,'settings':{'clients':[{'id':'existing-account'}]}}],
                  'outbounds':[{'tag':'direct','protocol':'freedom'}],
                  'routing':{'rules':[{'ruleTag':'custom-existing','outboundTag':'direct'}]}}
        generated={'inbounds':[{'tag':'shadowsocks-2022','port':8388,'settings':{'password':'fixture-key','clients':[]}}]}
        with tempfile.TemporaryDirectory() as folder,patch.object(p,'ROOT',pathlib.Path(folder)),patch.object(p,'write'),patch.object(p,'unit'),patch.object(p,'xray_config',return_value=generated):
            (p.ROOT/'settings.json').write_text(json.dumps(old));(p.ROOT/'xray.json').write_text(json.dumps(existing))
            (p.ROOT/'protocol-additions.json').write_text(json.dumps(p.protocol_addition_state(old,draft)))
            def run(args):
                if '-test' in args:
                    candidate=json.loads(pathlib.Path(args[-1]).read_text())
                    self.assertEqual(candidate['inbounds'][0],existing['inbounds'][0])
                    self.assertEqual(candidate['inbounds'][1],generated['inbounds'][0])
                    self.assertEqual(candidate['routing']['rules'][0],existing['routing']['rules'][0])
                return ''
            with patch.object(p,'run',side_effect=run):
                p.configure_xray(draft)
                p.configure_xray(draft)
            saved=json.loads((p.ROOT/'xray.json').read_text())
            self.assertEqual(len(saved['inbounds']),2)
            self.assertEqual(saved['inbounds'][0]['settings']['clients'],[{'id':'existing-account'}])

    def fixtures(self):
        old={'selectedProtocolIds':['vless-reality','ssh-tls'],'ports':{'vless-reality':18443,'ssh-direct':2222,'ssh-tls':4443},'domain':'existing.example','panelPort':18445,'panelTls':True}
        draft={'selectedProtocolIds':old['selectedProtocolIds']+['shadowsocks-2022','hysteria2'],'ports':{**old['ports'],'shadowsocks-2022':8388,'hysteria2':8444},'webPanel':{'domain':old['domain'],'port':old['panelPort'],'enableTls':True}}
        return old,draft
    def test_addition_keeps_implicit_ssh_backend_and_existing_assignments(self):
        old,draft=self.fixtures();before=copy.deepcopy((old,draft))
        plan=p.protocol_addition_plan(old,draft)
        self.assertEqual(plan['addedProtocols'],['hysteria2','shadowsocks-2022'])
        self.assertEqual(plan['newAssignments']['ports']['ssh-direct'],2222)
        self.assertEqual((old,draft),before)
    def test_removal_port_change_and_panel_migration_are_rejected(self):
        for field,value in [('domain','different.example'),('port',19445),('enableTls',False)]:
            old,draft=self.fixtures();draft['webPanel'][field]=value
            with self.assertRaises(ValueError):p.protocol_addition_plan(old,draft)
        old,draft=self.fixtures();draft['ports']['vless-reality']=443
        with self.assertRaises(ValueError):p.protocol_addition_plan(old,draft)
        old,draft=self.fixtures();draft['selectedProtocolIds'].remove('vless-reality');draft['ports'].pop('vless-reality')
        with self.assertRaises(ValueError):p.protocol_addition_plan(old,draft)
    def test_duplicate_ports_unknown_protocols_and_boolean_ports_are_rejected(self):
        old,draft=self.fixtures()
        for value in [True,4443,8091,18445,0,65536]:
            candidate=copy.deepcopy(draft);candidate['ports']['hysteria2']=value
            with self.assertRaises(ValueError):p.protocol_addition_plan(old,candidate)
        for selected in [[],['vless-reality','unknown'],['vless-reality','vless-reality']]:
            candidate=copy.deepcopy(draft);candidate['selectedProtocolIds']=selected
            with self.assertRaises(ValueError):p.protocol_addition_plan(old,candidate)
    def test_same_assignment_has_no_additions_and_order_is_irrelevant(self):
        old,_=self.fixtures();draft={'selectedProtocolIds':list(reversed(old['selectedProtocolIds'])),'ports':old['ports'],'webPanel':{'domain':old['domain'],'port':old['panelPort'],'enableTls':old['panelTls']}}
        plan=p.protocol_addition_plan(old,draft)
        self.assertEqual(plan['addedProtocols'],[]);self.assertEqual(plan['oldAssignments'],plan['newAssignments'])
        self.assertIsNone(p.protocol_addition_state(old,draft))
    def test_pending_upgrade_resumes_on_either_side_of_the_settings_commit(self):
        old,draft=self.fixtures();pending=p.protocol_addition_state(old,draft)
        self.assertEqual(p.protocol_addition_state(old,draft,pending),pending)
        self.assertEqual(p.protocol_addition_state(pending['newAssignments'],draft,pending),pending)
        changed=copy.deepcopy(draft);changed['ports']['hysteria2']=9444
        with self.assertRaises(ValueError):p.protocol_addition_state(old,changed,pending)
        newer=copy.deepcopy(pending['newAssignments']);newer['ports']['hysteria2']=9444
        with self.assertRaises(ValueError):p.protocol_addition_state(newer,draft,pending)
    def test_pending_marker_cannot_claim_unrecorded_protocol_ownership(self):
        old,draft=self.fixtures();pending=p.protocol_addition_state(old,draft)
        for mutation in [{'version':True},{'addedProtocols':['vless-reality']},{'oldAssignments':None},{'newAssignments':None},{'unknown':'field'}]:
            with self.assertRaises(ValueError):p.protocol_addition_state(old,draft,{**pending,**mutation})
    def test_merging_new_inbound_preserves_clients_routing_and_custom_options(self):
        existing={'inbounds':[{'tag':'vless-reality','settings':{'clients':[{'id':'existing-user'}]},'streamSettings':{'network':'grpc'}}],'routing':{'rules':[{'ruleTag':'customer-rule'}]},'outbounds':[{'tag':'custom-egress'}]}
        addition={'tag':'shadowsocks-2022','protocol':'shadowsocks','port':8388,'settings':{'clients':[],'password':'fixture-key'}}
        generated={'inbounds':[addition]};before=copy.deepcopy(existing)
        merged=p.merge_added_xray_inbounds(existing,generated,['shadowsocks-2022'])
        self.assertEqual(merged,{**existing,'inbounds':existing['inbounds']+[addition]});self.assertEqual(existing,before)
        self.assertEqual(p.merge_added_xray_inbounds(merged,generated,['shadowsocks-2022'],resuming=True),merged)
        with self.assertRaises(ValueError):p.merge_added_xray_inbounds(merged,generated,['shadowsocks-2022'])
    def test_custom_or_disabled_inbound_cannot_be_taken_over(self):
        addition={'tag':'shadowsocks-2022','protocol':'shadowsocks','port':8388}
        generated={'inbounds':[addition]}
        with self.assertRaises(ValueError):p.merge_added_xray_inbounds({'inbounds':[]},generated,['shadowsocks-2022'],custom_registry={'shadowsocks-2022':{}},resuming=True)
        with self.assertRaises(ValueError):p.merge_added_xray_inbounds({'inbounds':[]},generated,['shadowsocks-2022'],disabled=[addition],resuming=True)
        altered={**addition,'port':8389}
        with self.assertRaises(ValueError):p.merge_added_xray_inbounds({'inbounds':[altered]},generated,['shadowsocks-2022'],resuming=True)
