import importlib.util,json,pathlib,sys,tempfile,unittest
from unittest.mock import patch

remote=pathlib.Path(__file__).parents[1]/'remote';sys.path.insert(0,str(remote))
spec=importlib.util.spec_from_file_location('removal_deploy',remote/'tunnel_deploy.py')
d=importlib.util.module_from_spec(spec);spec.loader.exec_module(d);sys.path.pop(0)

class RemovalTests(unittest.TestCase):
    def setUp(self):
        self.tmp=tempfile.TemporaryDirectory();self.root=pathlib.Path(self.tmp.name)
        self.generation='generation-'+'a'*24;self.folder=self.root/self.generation;self.folder.mkdir()
        (self.folder/'gost.json').write_text('{}');(self.folder/'key.pem').write_text('private-key-preserved')
        (self.folder/'metadata.json').write_text(json.dumps({'mode':'reverse','side':'entry','firewallRules':[]}))
        self.current=self.root/'current';self.current.write_text(self.generation)
        self.unit=self.root/'unit.service';self.unit.write_text('Description=Sorna encrypted TCP/UDP tunnel')
        self.state={'is-active':True,'is-enabled':True};self.commands=[]
        def command(args):
            self.commands.append(args)
            if args[1] in ['stop','restart']:self.state['is-active']=args[1]=='restart'
            if args[1] in ['disable','enable']:self.state['is-enabled']=args[1]=='enable'
        self.patches=[patch.object(d,'ROOT',self.root),patch.object(d,'UNIT',self.unit),patch.object(d,'command',side_effect=command),patch.object(d,'removal_service_state',side_effect=lambda action:self.state[action]),patch.object(d,'point_generation',side_effect=lambda generation:self.current.write_text(generation)),patch.object(d,'health',return_value={'success':True}),patch.object(d,'apply_firewall'),patch.object(pathlib.Path,'is_symlink',lambda path:path==self.current and path.exists()),patch.object(d.os,'readlink',side_effect=lambda path:self.current.read_text())]
        for item in self.patches:item.start()
    def tearDown(self):
        for item in reversed(self.patches):item.stop()
        self.tmp.cleanup()
    def test_remove_and_restore_preserve_keys_and_service_policy(self):
        self.assertTrue(d.remove_generation(self.generation)['removed'])
        self.assertFalse(self.current.exists());self.assertFalse(self.unit.exists());self.assertFalse(any(self.state.values()))
        self.assertEqual((self.folder/'key.pem').read_text(),'private-key-preserved')
        self.assertEqual(json.loads((self.folder/'removal.json').read_text())['phase'],'removed')
        self.assertTrue(d.restore_removed(self.generation)['restored'])
        self.assertEqual(self.current.read_text(),self.generation);self.assertTrue(all(self.state.values()))
    def test_repeat_remove_is_idempotent(self):
        d.remove_generation(self.generation);before=list(self.commands)
        self.assertTrue(d.remove_generation(self.generation)['removed'])
        self.assertEqual(self.commands,before)
    def test_firewall_failure_restores_original_service(self):
        with patch.object(d,'apply_firewall',side_effect=[ValueError('firewall failed'),None]):
            with self.assertRaisesRegex(ValueError,'firewall failed'):d.remove_generation(self.generation)
        self.assertTrue(self.current.exists());self.assertTrue(self.unit.exists());self.assertTrue(all(self.state.values()))
    def test_stale_restore_rejects_newer_generation_before_mutation(self):
        d.remove_generation(self.generation)
        self.current.write_text('generation-'+'b'*24);self.commands.clear()
        with self.assertRaisesRegex(ValueError,'newer tunnel'):d.restore_removed(self.generation)
        self.assertEqual(self.commands,[]);self.assertFalse(self.unit.exists())
    def test_prepared_crash_snapshot_keeps_original_active_state_on_retry(self):
        snapshot={'generation':self.generation,'unit':self.unit.read_text(),'active':True,'enabled':True,'firewallRules':[],'phase':'prepared'}
        d.save_removal_snapshot(self.folder,snapshot);self.state={'is-active':False,'is-enabled':False}
        d.remove_generation(self.generation)
        saved=json.loads((self.folder/'removal.json').read_text())
        self.assertTrue(saved['active']);self.assertTrue(saved['enabled']);self.assertEqual(saved['phase'],'removed')
    def test_changed_unit_is_not_overwritten_by_recovery(self):
        d.remove_generation(self.generation);self.unit.write_text('Unrelated service');self.commands.clear()
        with self.assertRaisesRegex(ValueError,'service changed'):d.restore_removed(self.generation)
        self.assertEqual(self.unit.read_text(),'Unrelated service');self.assertEqual(self.commands,[])

if __name__=='__main__':unittest.main()
