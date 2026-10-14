import importlib.util,json,pathlib,sys,tempfile,types,unittest,hashlib
from contextlib import nullcontext,contextmanager
from unittest.mock import MagicMock,patch

sys.path.insert(0,str(pathlib.Path(__file__).parents[1]/'remote'))
spec=importlib.util.spec_from_file_location('creation_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class TunnelCreationReservations(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name)
        self.addCleanup(self.tmp.cleanup)
        self.root_patch=patch.object(p,'ROOT',self.root);self.root_patch.start();self.addCleanup(self.root_patch.stop)
        self.definition={'id':'bridge-new','managedInstanceId':'bridge-new','name':'New bridge','type':'reverse','entryServerId':'entry','exitServerId':'main','ports':{'wireguard':51821},'targetPorts':{'wireguard':51820},'protocolTypes':{},'relayPort':24444,'entryGeneration':'generation-'+'a'*24,'exitGeneration':'generation-'+'b'*24}
        p.save('settings.json',{'nodeId':'main','host':'192.0.2.2','ports':{'wireguard':51820},'selectedProtocolIds':['wireguard']})
        p.save('inventory-peers.json',[{'nodeId':'entry','host':'192.0.2.1'}])
        self.worker=types.SimpleNamespace(ROOT=self.root/'tunnels'/'bridge-new',UNIT=self.root/'units'/'bridge-new.service',prepare_root=MagicMock(),operation_lock=nullcontext,dispatch=MagicMock(return_value={'success':True}))
        self.factory=MagicMock(return_value=self.worker)
        self.module_patch=patch.dict(sys.modules,{'tunnel_deploy':types.SimpleNamespace(instance_worker=self.factory)})
        self.module_patch.start();self.addCleanup(self.module_patch.stop)

    def request(self,payload,identifier='bridge-new'):
        return p._tunnel_worker_request({'id':identifier,'payload':payload})

    def reserve(self,definition=None):
        return self.request({'operation':'reserve-creation','definition':definition or self.definition})

    def stage(self):
        return {'operation':'stage','mode':'reverse','side':'exit','entryHost':'192.0.2.1','exitHost':'192.0.2.2','relayPort':24444,'ports':{'wireguard':51821},'targetPorts':{'wireguard':51820},'protocolTypes':{},'generation':self.definition['exitGeneration'],'credentials':{'certificate':'test','privateKey':'test','ca':'test'}}

    def test_reservation_is_private_repeatable_and_not_published_or_activated(self):
        self.assertTrue(self.reserve()['reserved']);before=(self.root/'tunnel-creation-reservations.json').read_bytes()
        self.assertEqual(self.reserve()['generation'],self.definition['exitGeneration'])
        self.assertEqual((self.root/'tunnel-creation-reservations.json').read_bytes(),before)
        self.assertFalse((self.root/'inventory-tunnels.json').exists())
        self.worker.prepare_root.assert_not_called();self.worker.dispatch.assert_not_called()
        if sys.platform!='win32':self.assertEqual((self.root/'tunnel-creation-reservations.json').stat().st_mode&0o777,0o600)

    def test_changed_claim_and_registered_or_deleted_instance_rejected(self):
        self.reserve()
        with self.assertRaisesRegex(ValueError,'another request'):self.reserve({**self.definition,'name':'Different request'})
        for filename,value in [('inventory-tunnels.json',[self.definition]),('deleted-tunnels.json',{'old':{**self.definition,'id':'old'}})]:
            p.save(filename,value)
            with self.assertRaisesRegex(ValueError,'registered or recoverable'):self.reserve()
            (self.root/filename).unlink()

    def test_unpinned_same_node_wrong_target_and_scope_rejected_before_worker(self):
        for changed in [{'entryServerId':'unknown'},{'entryServerId':'main'},{'targetPorts':{'wireguard':12345}},{'managedInstanceId':'other'},{'exitGeneration':'../bad'},{'ports':{'wireguard':True}}]:
            with self.assertRaises(ValueError):self.reserve({**self.definition,**changed})
        self.factory.assert_not_called()

    def test_unowned_folder_or_unit_prevents_reservation(self):
        for path in [self.worker.ROOT,self.worker.UNIT]:
            path.parent.mkdir(parents=True,exist_ok=True);path.touch()
            with self.assertRaisesRegex(ValueError,'without this reservation'):self.reserve()
            path.unlink()
        self.assertFalse((self.root/'tunnel-creation-reservations.json').exists())

    def test_reserved_stage_is_exact_and_dispatches_only_named_scope(self):
        self.reserve();self.request(self.stage())
        self.factory.assert_called_with('bridge-new');self.worker.dispatch.assert_called_once_with(self.stage())
        self.worker.dispatch.reset_mock()
        for key,value in [('side','entry'),('entryHost','192.0.2.99'),('generation','generation-'+'c'*24),('targetPorts',{'wireguard':12345}),('instanceId','another')]:
            with self.assertRaisesRegex(ValueError,'differs'):self.request({**self.stage(),key:value})
        self.worker.dispatch.assert_not_called()

    def test_pinned_host_changes_rejected_before_dispatch(self):
        self.reserve();p.save('inventory-peers.json',[{'nodeId':'entry','host':'192.0.2.99'}])
        with self.assertRaisesRegex(ValueError,'topology changed'):self.request(self.stage())
        self.worker.dispatch.assert_not_called()

    def test_activation_recovery_and_health_are_generation_scoped(self):
        self.reserve()
        for payload in [{'operation':'activate','generation':self.definition['exitGeneration'],'expectedPrevious':None},{'operation':'restore','generation':self.definition['exitGeneration']},{'operation':'health'}]:self.request(payload)
        self.assertEqual(self.worker.dispatch.call_count,3);self.worker.dispatch.reset_mock()
        for payload in [{'operation':'activate','generation':self.definition['entryGeneration'],'expectedPrevious':None},{'operation':'activate','generation':self.definition['exitGeneration']},{'operation':'restore','generation':self.definition['entryGeneration']},{'operation':'health','instanceId':'other'},{'operation':'remove','generation':self.definition['exitGeneration']}]:
            with self.assertRaises(ValueError):self.request(payload)
        self.worker.dispatch.assert_not_called()

    def test_claim_changed_while_waiting_for_worker_lock_never_dispatches(self):
        self.reserve()
        @contextmanager
        def changed():
            p.save('tunnel-creation-reservations.json',{})
            yield
        self.worker.operation_lock=changed
        with self.assertRaisesRegex(ValueError,'changed before operation'):self.request(self.stage())
        self.worker.dispatch.assert_not_called()

    def test_unowned_current_and_ambiguous_unit_never_activate(self):
        self.reserve();current=self.worker.ROOT/'current';current.mkdir(parents=True)
        with self.assertRaisesRegex(ValueError,'unowned generation'):self.request({'operation':'activate','generation':self.definition['exitGeneration'],'expectedPrevious':None})
        current.rmdir();self.worker.UNIT.parent.mkdir(parents=True);self.worker.UNIT.touch()
        with self.assertRaisesRegex(ValueError,'requires recovery'):self.request({'operation':'activate','generation':self.definition['exitGeneration'],'expectedPrevious':None})
        self.worker.dispatch.assert_not_called()
        self.request({'operation':'restore','generation':self.definition['exitGeneration']})
        self.worker.dispatch.assert_called_once()

    def test_entry_port_conflict_with_other_reservation_is_rejected(self):
        settings=p.load('settings.json');settings.update(nodeId='entry',host='192.0.2.1');p.save('settings.json',settings)
        p.save('inventory-peers.json',[{'nodeId':'main','host':'192.0.2.2'}]);self.reserve()
        other={**self.definition,'id':'another','managedInstanceId':'another'}
        with self.assertRaisesRegex(ValueError,'ports are reserved'):self.request({'operation':'reserve-creation','definition':other},'another')
        self.assertEqual(list(p.load('tunnel-creation-reservations.json')),['bridge-new'])

    def cancellation_fixture(self):
        self.reserve();self.worker.ROOT.mkdir(parents=True)
        self.worker.generation_folder=lambda generation:self.worker.ROOT/generation
        self.worker.restore=MagicMock()
        self.worker.removal_service_state=MagicMock(return_value=False)
        return {'operation':'cancel-creation','generation':self.definition['exitGeneration']}

    def test_unstaged_cancel_is_durable_idempotent_and_never_reuses_identifier(self):
        payload=self.cancellation_fixture()
        self.assertTrue(self.request(payload)['cancelled'])
        self.assertEqual(p.load('tunnel-creation-reservations.json')['bridge-new']['cancellation'],'cancelled')
        self.assertTrue(self.request(payload)['cancelled']);self.worker.restore.assert_not_called()
        with self.assertRaisesRegex(ValueError,'new identifier'):self.reserve()
        with self.assertRaisesRegex(ValueError,'cancellation must finish'):self.request(self.stage())

    def test_failed_cancellation_retains_claim_and_can_resume(self):
        payload=self.cancellation_fixture();self.worker.removal_service_state.return_value=True
        with self.assertRaisesRegex(ValueError,'active or enabled'):self.request(payload)
        self.assertEqual(p.load('tunnel-creation-reservations.json')['bridge-new']['cancellation'],'cancelling')
        self.worker.removal_service_state.return_value=False
        self.assertTrue(self.request(payload)['cancelled'])

    def test_cancel_after_inventory_drift_uses_local_identity_but_rejects_wrong_generation(self):
        payload=self.cancellation_fixture();p.save('inventory-peers.json',[])
        with self.assertRaisesRegex(ValueError,'differs'):self.request({**payload,'generation':self.definition['entryGeneration']})
        self.assertTrue(self.request(payload)['cancelled'])

    def test_cancel_rejects_unowned_service_and_earlier_activation_snapshot(self):
        payload=self.cancellation_fixture();self.worker.UNIT.parent.mkdir(parents=True);self.worker.UNIT.touch()
        with self.assertRaisesRegex(ValueError,'no recovery snapshot'):self.request(payload)
        self.worker.UNIT.unlink()
        folder=self.worker.generation_folder(self.definition['exitGeneration']);folder.mkdir()
        snapshot={'previous':'generation-'+'c'*24,'unit':None,'active':False,'enabled':False,'firewallRules':[]}
        (folder/'activation.json').write_text(json.dumps(snapshot))
        with self.assertRaisesRegex(ValueError,'earlier service'):self.request(payload)
        self.worker.restore.assert_not_called()

    def test_cancel_restores_only_own_first_activation_and_checks_firewall(self):
        payload=self.cancellation_fixture();folder=self.worker.generation_folder(self.definition['exitGeneration']);folder.mkdir()
        (folder/'activation.json').write_text(json.dumps({'previous':None,'unit':None,'active':False,'enabled':False,'firewallRules':[]}))
        (self.worker.ROOT/'firewall-state.json').write_text('[{"port":24444}]')
        with self.assertRaisesRegex(ValueError,'firewall rules'):self.request(payload)
        self.worker.restore.assert_called_once_with(self.definition['exitGeneration'])
        (self.worker.ROOT/'firewall-state.json').write_text('[]')
        self.assertTrue(self.request(payload)['cancelled'])

    def test_cancel_never_removes_a_changed_unit_or_ambiguous_activation(self):
        payload=self.cancellation_fixture();folder=self.worker.generation_folder(self.definition['exitGeneration']);folder.mkdir()
        (folder/'activation.json').write_text(json.dumps({'previous':None,'unit':None,'active':False,'enabled':False,'firewallRules':[]}))
        self.worker.UNIT.parent.mkdir(parents=True);self.worker.UNIT.write_text('newer unit')
        with self.assertRaisesRegex(ValueError,'ownership is ambiguous'):self.request(payload)
        (folder/'activation-ready.json').write_text(json.dumps({'generation':self.definition['exitGeneration'],'previous':None,'unitHash':'old-unit-hash'}))
        with self.assertRaisesRegex(ValueError,'unit changed'):self.request(payload)
        self.assertEqual(self.worker.UNIT.read_text(),'newer unit');self.worker.restore.assert_not_called()

    def commit_fixture(self):
        self.reserve();self.worker.inspect_generation=MagicMock(return_value={'success':True})
        self.worker.health=MagicMock(return_value={'success':True,'serviceActive':True,'listenersVerified':True,'peerTlsVerified':True,'generation':self.definition['exitGeneration'],'mode':'reverse','side':'exit'})
        self.worker.removal_service_state=MagicMock(return_value=True)
        current=self.worker.ROOT/'current';current.mkdir(parents=True)
        (current/'metadata.json').write_text(json.dumps({'mode':'reverse','side':'exit','ports':self.definition['ports'],'targetPorts':self.definition['targetPorts'],'protocolTypes':{},'relayPort':24444}))
        folder=self.worker.ROOT/self.definition['exitGeneration'];folder.mkdir()
        self.worker.UNIT.parent.mkdir(parents=True);self.worker.UNIT.write_text('owned unit')
        (folder/'activation-ready.json').write_text(json.dumps({'generation':folder.name,'previous':None,'unitHash':hashlib.sha256(self.worker.UNIT.read_bytes()).hexdigest()}))
        return {'operation':'commit-creation','generation':self.definition['exitGeneration']}

    def test_commit_publishes_once_preserves_other_rows_and_is_repeatable(self):
        payload=self.commit_fixture();other={'id':'other','managedInstanceId':'other'};p.save('inventory-tunnels.json',[other])
        self.assertTrue(self.request(payload)['committed']);self.assertTrue(self.request(payload)['committed'])
        rows=p.load('inventory-tunnels.json');self.assertEqual(len(rows),2);self.assertEqual(rows[0],other)
        self.assertEqual(rows[1]['managedInstanceId'],'bridge-new')
        self.assertTrue(p.load('tunnel-creation-reservations.json')['bridge-new']['committed'])

    def test_commit_can_finish_after_registry_save_but_before_claim_acknowledgement(self):
        payload=self.commit_fixture();original=p.save
        def interrupted(name,value):
            if name=='tunnel-creation-reservations.json':raise OSError('interrupted')
            original(name,value)
        with patch.object(p,'save',side_effect=interrupted):
            with self.assertRaises(OSError):self.request(payload)
        self.assertEqual(len(p.load('inventory-tunnels.json')),1)
        self.assertTrue(self.request(payload)['committed']);self.assertEqual(len(p.load('inventory-tunnels.json')),1)

    def test_commit_requires_health_tls_generation_and_enabled_service(self):
        payload=self.commit_fixture()
        original=self.worker.health.return_value.copy()
        for field,value in [('success',False),('listenersVerified',False),('peerTlsVerified',False),('generation',self.definition['entryGeneration']),('mode','standard')]:
            self.worker.health.return_value={**original,field:value}
            with self.assertRaisesRegex(ValueError,'live service health'):self.request(payload)
            self.assertFalse((self.root/'inventory-tunnels.json').exists())
        self.worker.health.return_value=original;self.worker.removal_service_state.return_value=False
        with self.assertRaisesRegex(ValueError,'live service health'):self.request(payload)

    def test_commit_rejects_changed_metadata_unit_and_conflicting_registry(self):
        payload=self.commit_fixture();metadata=self.worker.ROOT/'current'/'metadata.json';old=metadata.read_text();metadata.write_text('{}')
        with self.assertRaisesRegex(ValueError,'metadata differs'):self.request(payload)
        metadata.write_text(old);self.worker.UNIT.write_text('changed unit')
        with self.assertRaisesRegex(ValueError,'receipt differs'):self.request(payload)
        self.worker.UNIT.write_text('owned unit');p.save('inventory-tunnels.json',[{**self.definition,'name':'Newer registry'}])
        with self.assertRaisesRegex(ValueError,'different tunnel registry'):self.request(payload)
        self.assertEqual(p.load('inventory-tunnels.json')[0]['name'],'Newer registry')

    def rollback_fixture(self):
        self.cancellation_fixture()
        registry={**self.definition,'exitServerIds':['main'],'multiExitStrategy':'round-robin'}
        p.save('inventory-tunnels.json',[{'id':'other','managedInstanceId':'other'},registry])
        return {'operation':'rollback-creation','generation':self.definition['exitGeneration']}

    def test_rollback_partial_registration_preserves_other_tunnel_and_is_repeatable(self):
        payload=self.rollback_fixture()
        self.assertTrue(self.request(payload)['cancelled']);self.assertTrue(self.request(payload)['cancelled'])
        self.assertEqual(p.load('inventory-tunnels.json'),[{'id':'other','managedInstanceId':'other'}])

    def test_rollback_resumes_after_claim_save_before_registry_removal(self):
        payload=self.rollback_fixture();original=p.save
        def interrupted(name,value):
            if name=='inventory-tunnels.json':raise OSError('interrupted registry write')
            original(name,value)
        with patch.object(p,'save',side_effect=interrupted):
            with self.assertRaises(OSError):self.request(payload)
        self.assertEqual(p.load('tunnel-creation-reservations.json')['bridge-new']['cancellation'],'cancelling')
        self.assertEqual(len(p.load('inventory-tunnels.json')),2)
        self.assertTrue(self.request(payload)['cancelled']);self.assertEqual(len(p.load('inventory-tunnels.json')),1)

    def test_rollback_does_not_remove_newer_registry_or_tunnel_with_client_dependency(self):
        payload=self.rollback_fixture();rows=p.load('inventory-tunnels.json');rows[1]['name']='Newer name';p.save('inventory-tunnels.json',rows)
        with self.assertRaisesRegex(ValueError,'newer tunnel registry'):self.request(payload)
        self.assertEqual(p.load('inventory-tunnels.json'),rows)
        rows[1]['name']=self.definition['name'];p.save('inventory-tunnels.json',rows)
        p.save('clients.json',[{'id':'client','name':'Existing client','wgTunnelId':'bridge-new'}])
        with self.assertRaisesRegex(ValueError,'dependencies'):self.request(payload)
        self.assertEqual(p.load('inventory-tunnels.json'),rows)
        self.assertNotIn('cancellation',p.load('tunnel-creation-reservations.json')['bridge-new'])

    def test_rollback_cannot_commit_again_while_cancellation_is_incomplete(self):
        payload=self.rollback_fixture();self.worker.removal_service_state.return_value=True
        with self.assertRaisesRegex(ValueError,'active or enabled'):self.request(payload)
        self.assertEqual(len(p.load('inventory-tunnels.json')),1)
        with self.assertRaisesRegex(ValueError,'Active creation reservation'):self.request({'operation':'commit-creation','generation':self.definition['exitGeneration']})
        self.worker.removal_service_state.return_value=False
        self.assertTrue(self.request(payload)['cancelled'])

    def test_creation_status_is_scoped_and_does_not_create_worker_or_service(self):
        payload={'operation':'creation-status','generation':self.definition['exitGeneration']}
        self.assertEqual(self.request(payload)['state'],'absent');self.factory.assert_not_called()
        self.reserve();self.assertEqual(self.request(payload)['state'],'reserved')
        with self.assertRaisesRegex(ValueError,'generation or participant'):self.request({**payload,'generation':self.definition['entryGeneration']})
        self.worker.prepare_root.assert_not_called()

    def test_status_without_claim_rejects_existing_or_recoverable_tunnel(self):
        payload={'operation':'creation-status','generation':self.definition['exitGeneration']}
        p.save('inventory-tunnels.json',[self.definition])
        with self.assertRaisesRegex(ValueError,'conflicts'):self.request(payload)
        self.factory.assert_not_called()

if __name__=='__main__':unittest.main()
