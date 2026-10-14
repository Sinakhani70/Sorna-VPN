import importlib.util,json,pathlib,sys,tempfile,types,unittest
from contextlib import nullcontext,contextmanager
from unittest.mock import MagicMock,patch

spec=importlib.util.spec_from_file_location('instance_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class InstanceWorkerRequests(unittest.TestCase):
    def test_registry_update_holds_shared_state_lock_and_preserves_other_bridges(self):
        other={**self.definition,'id':'other','managedInstanceId':'second'}
        p.save('inventory-tunnels.json',[self.definition,other])
        updated={**self.definition,'name':'Updated bridge'}
        with patch.object(p,'locked_state',wraps=p.locked_state) as lock:
            self.assertTrue(self.request({'operation':'registry','definition':updated}))
        lock.assert_called_once()
        self.assertEqual(p.load('inventory-tunnels.json'),[updated,other])

    def test_registry_update_rejects_changes_made_while_waiting_for_instance_lock(self):
        newer={**self.definition,'name':'Newer update'}
        @contextmanager
        def delayed_lock():
            p.save('inventory-tunnels.json',[newer])
            yield
        self.worker.operation_lock=delayed_lock
        with self.assertRaisesRegex(ValueError,'registry changed before update'):
            self.request({'operation':'registry','definition':{**self.definition,'name':'Stale update'}})
        self.assertEqual(p.load('inventory-tunnels.json'),[newer])

    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name)
        self.patch=patch.object(p,'ROOT',self.root);self.patch.start();self.addCleanup(self.patch.stop);self.addCleanup(self.tmp.cleanup)
        self.definition={'id':'bridge','managedInstanceId':'first','entryServerId':'second','exitServerId':'main','ports':{'wireguard':51821},'type':'standard','entryGeneration':'entry','exitGeneration':'exit'}
        p.save('settings.json',{'nodeId':'main'});p.save('inventory-tunnels.json',[self.definition])
        root=self.root/'tunnels'/'first';(root/'current').mkdir(parents=True)
        (root/'current'/'metadata.json').write_text(json.dumps({'targetPorts':{'wireguard':51820}}))
        self.worker=types.SimpleNamespace(ROOT=root,operation_lock=nullcontext,dispatch=MagicMock(return_value={'success':True}))
        self.factory=MagicMock(return_value=self.worker)
        self.module=types.SimpleNamespace(instance_worker=self.factory)

    def request(self,payload):
        with patch.dict(sys.modules,{'tunnel_deploy':self.module}):return p._tunnel_worker_request({'id':'bridge','payload':payload})

    def test_registered_scope_controls_metadata_and_dispatch(self):
        self.assertEqual(self.request({'operation':'metadata'}),{'targetPorts':{'wireguard':51820}})
        self.factory.assert_called_once_with('first');self.worker.dispatch.assert_not_called()
        self.assertTrue(self.request({'operation':'health'})['success'])
        self.worker.dispatch.assert_called_once_with({'operation':'health'})

    def test_payload_cannot_override_scope_and_other_nodes_are_rejected(self):
        for field in ['instanceId','managedInstanceId']:
            with self.assertRaisesRegex(ValueError,'registered definition'):self.request({'operation':'health',field:'second'})
        self.factory.assert_not_called()
        p.save('settings.json',{'nodeId':'unrelated'})
        with self.assertRaisesRegex(ValueError,'another node'):self.request({'operation':'health'})
        self.factory.assert_not_called()

    def test_registry_update_cannot_move_existing_instance(self):
        for instance in [None,'second']:
            updated={**self.definition,'managedInstanceId':instance}
            with self.assertRaisesRegex(ValueError,'migration'):self.request({'operation':'registry','definition':updated})
        self.assertEqual(p.load('inventory-tunnels.json'),[self.definition])

    def test_duplicate_active_or_recoverable_instance_is_rejected_before_worker(self):
        other={**self.definition,'id':'another'}
        for deleted in [False,True]:
            p.save('inventory-tunnels.json',[self.definition] if deleted else [self.definition,other])
            p.save('deleted-tunnels.json',{'another':other} if deleted else {})
            with self.assertRaisesRegex(ValueError,'owned by another'):self.request({'operation':'health'})
        self.factory.assert_not_called()

    def test_invalid_registered_scope_never_creates_worker(self):
        for instance in ['../other','A',{},False]:
            p.save('inventory-tunnels.json',[{**self.definition,'managedInstanceId':instance}])
            with self.assertRaisesRegex(ValueError,'Invalid registered'):self.request({'operation':'health'})
        self.factory.assert_not_called()

    def test_inventory_does_not_mark_duplicate_scopes_healthy(self):
        p.save('inventory-tunnels.json',[self.definition,{**self.definition,'id':'another'}])
        with patch.dict(sys.modules,{'tunnel_deploy':self.module}):rows=p.local_tunnel_healths()
        self.assertEqual(set(rows),{'bridge','another'})
        self.assertTrue(all(row['success'] is False for row in rows.values()))
        self.factory.assert_not_called()

if __name__=='__main__':unittest.main()
