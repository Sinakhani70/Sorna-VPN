import importlib.util,pathlib,sys,tempfile,unittest
from contextlib import nullcontext
from unittest.mock import patch,MagicMock
try:import fcntl
except ImportError:sys.modules['fcntl']=MagicMock()
spec=importlib.util.spec_from_file_location('removal_plane',pathlib.Path(__file__).parents[1]/'remote/control_plane.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class RemovalCoordinatorTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.patch=patch.object(p,'ROOT',pathlib.Path(self.tmp.name));self.patch.start()
        self.definition={'id':'t','type':'reverse','entryServerId':'de','exitServerId':'main','entryGeneration':'generation-'+'a'*24,'exitGeneration':'generation-'+'b'*24}
        p.save('settings.json',{'nodeId':'main'});p.save('inventory-tunnels.json',[self.definition])
        self.calls=[]
        def peer(node,identifier,payload):
            op=payload['operation'];self.calls.append((node,op));side='entry' if node=='de' else 'exit'
            if op=='dependencies':return {'nodeId':node,'dependencies':[]}
            if op in ['inspect','health']:return {'success':True,'mode':'reverse','side':side,'generation':self.definition[side+'Generation'],'serviceActive':True,'listenersVerified':True,'peerTlsVerified':node=='main'}
            return {'success':True,'removed':True}
        self.peer=peer
    def tearDown(self):self.patch.stop();self.tmp.cleanup()
    def test_success_stops_client_first_then_removes_both_registries(self):
        with patch.object(p,'tunnel_peer_call',side_effect=self.peer):self.assertTrue(p.remove_installed_tunnel('t'))
        self.assertEqual([node for node,op in self.calls if op=='remove'],['main','de'])
        self.assertEqual([node for node,op in self.calls if op=='deregister'],['de','main'])
        self.assertEqual(p.load('tunnel-remove-pending.json'),{})
    def test_failed_second_stop_restores_server_before_client(self):
        def peer(node,identifier,payload):
            result=self.peer(node,identifier,payload)
            if node=='de' and payload['operation']=='remove':raise ValueError('network failed')
            return result
        with patch.object(p,'tunnel_peer_call',side_effect=peer),self.assertRaisesRegex(ValueError,'network failed'):p.remove_installed_tunnel('t')
        self.assertEqual([node for node,op in self.calls if op=='restore-removed'],['de','main'])
        self.assertFalse(any(op=='deregister' for _,op in self.calls));self.assertEqual(p.load('tunnel-remove-pending.json'),{})
    def test_dependencies_block_before_any_removal_journal(self):
        with patch.object(p,'cluster_tunnel_dependencies',return_value={'hasDependencies':True}),patch.object(p,'tunnel_peer_call') as call,self.assertRaisesRegex(ValueError,'dependencies'):p.remove_installed_tunnel('t')
        call.assert_not_called();self.assertEqual(p.load('tunnel-remove-pending.json',{}),{})
    def test_committed_cleanup_is_resumed_without_stopping_again(self):
        p.save('tunnel-remove-pending.json',{'definition':self.definition,'phase':'committed','attempted':['main','de']})
        with patch.object(p,'tunnel_peer_call',side_effect=self.peer):self.assertTrue(p.remove_installed_tunnel('t'))
        self.assertEqual(self.calls,[('de','deregister'),('main','deregister')]);self.assertEqual(p.load('tunnel-remove-pending.json'),{})
    def test_recovery_attempts_every_node_and_retains_journal_on_failure(self):
        record={'definition':self.definition,'phase':'prepared','attempted':['main','de']};p.save('tunnel-remove-pending.json',record)
        def peer(node,identifier,payload):
            result=self.peer(node,identifier,payload)
            if node=='de':raise ValueError('unavailable')
            return result
        with patch.object(p,'tunnel_peer_call',side_effect=peer),self.assertRaisesRegex(ValueError,'incomplete'):p.recover_pending_tunnel_removal()
        self.assertEqual(self.calls,[('de','restore-removed'),('main','restore-removed')]);self.assertEqual(p.load('tunnel-remove-pending.json'),record)
    def test_worker_rejects_stale_generation_and_local_dependencies(self):
        module=MagicMock();module.operation_lock=nullcontext
        with patch.dict(sys.modules,{'tunnel_deploy':module}):
            with self.assertRaisesRegex(ValueError,'generation'):p.tunnel_worker_request({'id':'t','payload':{'operation':'remove','generation':'wrong'}})
            p.save('clients.json',[{'id':'c','wgTunnelId':'t'}])
            with self.assertRaisesRegex(ValueError,'dependencies'):p.tunnel_worker_request({'id':'t','payload':{'operation':'remove','generation':self.definition['exitGeneration']}})
            module.dispatch.assert_not_called()
    def test_registry_cleanup_requires_removed_service_and_is_idempotent(self):
        module=MagicMock();module.operation_lock=nullcontext
        payload={'id':'t','payload':{'operation':'deregister','definition':self.definition}}
        with patch.dict(sys.modules,{'tunnel_deploy':module}):
            module.dispatch.side_effect=ValueError('still active')
            with self.assertRaises(ValueError):p.tunnel_worker_request(payload)
            self.assertEqual(p.load('inventory-tunnels.json'),[self.definition])
            module.dispatch.side_effect=None;module.dispatch.return_value={'success':True,'removed':True}
            self.assertTrue(p.tunnel_worker_request(payload)['success']);self.assertTrue(p.tunnel_worker_request(payload)['success'])
            self.assertEqual(p.load('inventory-tunnels.json'),[])
            self.assertEqual(p.load('deleted-tunnels.json')['t'],self.definition)
            with self.assertRaises(ValueError):p.tunnel_worker_request({'id':'t','payload':{'operation':'stage'}})

if __name__=='__main__':unittest.main()
