"""Current worker source tests; package and deployment are separate evidence."""
import importlib.util,json,pathlib,sys,tempfile,types,unittest
from concurrent.futures import ThreadPoolExecutor
from unittest.mock import patch

BASE=pathlib.Path(__file__).parents[1]
def load(name,path):
    spec=importlib.util.spec_from_file_location(name,path)
    module=importlib.util.module_from_spec(spec);spec.loader.exec_module(module);return module

def candidate():
    dependencies={name:load('candidate_'+name,BASE/'remote'/(name+'.py')) for name in ['tunnel_config','tunnel_binary','tunnel_firewall']}
    with patch.dict(sys.modules,dependencies):
        module=load('candidate_instance_worker',BASE/'remote/tunnel_deploy.py')
        module.test_dependencies=dependencies
        return module

class InstanceWorkerTests(unittest.TestCase):
    def test_concurrent_request_workers_do_not_change_shared_scope(self):
        parent=candidate()
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory);parent.ROOT=root/'tunnel';parent.UNIT=root/'sorna-tunnel.service'
            with patch.dict(sys.modules,parent.test_dependencies),ThreadPoolExecutor(max_workers=3) as pool:
                workers=list(pool.map(parent.instance_worker,[None,'first','second']))
            self.assertFalse(parent.CONFIGURED)
            self.assertEqual(parent.ROOT,root/'tunnel')
            self.assertEqual([worker.SERVICE for worker in workers],['sorna-tunnel','sorna-tunnel-first','sorna-tunnel-second'])
            self.assertEqual(len({id(worker.health.__globals__) for worker in workers}),3)
            for worker in workers:
                self.assertIs(worker.health.__globals__,worker.__dict__)
                with patch.object(worker,'_apply_firewall') as firewall:
                    worker.apply_firewall([]);firewall.assert_called_once_with([],worker.INSTANCE)
            self.assertEqual(list(root.iterdir()),[])

    def test_failed_atomic_write_preserves_previous_unit_and_removes_temporary(self):
        worker=candidate()
        with tempfile.TemporaryDirectory() as directory:
            unit=pathlib.Path(directory)/'unit.service';unit.write_text('previous')
            with patch.object(worker.os,'replace',side_effect=OSError('simulated commit failure')):
                with self.assertRaises(OSError):worker.write(unit,'candidate')
            self.assertEqual(unit.read_text(),'previous')
            self.assertEqual(list(unit.parent.iterdir()),[unit])
            worker.write(unit,'candidate');self.assertEqual(unit.read_text(),'candidate')

    def test_scope_is_validated_before_filesystem_and_cannot_be_reused(self):
        for identifier in ['../other','a/b','UPPER','',4]:
            worker=candidate()
            with tempfile.TemporaryDirectory() as directory:
                worker.ROOT=pathlib.Path(directory)/'state'/'tunnel'
                with self.assertRaises(ValueError):worker.configure_instance(identifier)
                self.assertFalse(worker.ROOT.parent.exists())
        worker=candidate();worker.configure_instance('first')
        self.assertEqual(worker.SERVICE,'sorna-tunnel-first')
        with self.assertRaises(ValueError):worker.configure_instance('second')

    def test_activation_owns_only_selected_root_unit_and_firewall(self):
        for identifier in [None,'first','second']:
            with self.subTest(identifier=identifier),tempfile.TemporaryDirectory() as directory:
                worker=candidate();base=pathlib.Path(directory)
                worker.ROOT=base/'state'/'tunnel';worker.UNIT=base/'sorna-tunnel.service'
                worker.configure_instance(identifier)
                folder=worker.ROOT/('generation-'+'a'*24);folder.mkdir(parents=True)
                (folder/'gost.json').write_text('{}')
                (folder/'metadata.json').write_text(json.dumps({'firewallRules':[]}))
                with patch.object(worker,'_apply_firewall') as firewall,patch.object(worker,'point_generation') as point,patch.object(worker,'command') as command,patch.object(worker.subprocess,'run',return_value=types.SimpleNamespace(returncode=3)):
                    self.assertTrue(worker.activate(folder.name)['success'])
                point.assert_called_once_with(folder.name)
                firewall.assert_called_once_with([],identifier)
                command.assert_any_call(['systemctl','restart',worker.SERVICE])
                unit=worker.UNIT.read_text()
                self.assertIn('ExecStart=/usr/local/bin/sorna-gost -C '+str(worker.ROOT)+'/current/gost.json',unit)
                self.assertIn('ReadWritePaths='+str(worker.ROOT),unit)
                suffix='' if identifier is None else ' '+identifier
                self.assertIn('tunnel_firewall.py'+suffix+'\n',unit)
                if identifier:self.assertFalse((base/'sorna-tunnel.service').exists())

    def test_named_exit_uses_shared_xray_inventory_not_instance_parent(self):
        worker=candidate()
        with tempfile.TemporaryDirectory() as directory:
            base=pathlib.Path(directory);worker.ROOT=base/'tunnel';worker.configure_instance('first')
            (base/'xray.json').write_text(json.dumps({'inbounds':[]}))
            with patch.object(worker,'install') as install,patch.object(worker,'command') as command:
                with self.assertRaisesRegex(ValueError,'target changed'):
                    worker.stage({'mode':'standard','side':'exit','entryHost':'192.0.2.1','exitHost':'192.0.2.2','relayPort':24443,'ports':{'custom':28080},'targetPorts':{'custom':18080},'protocolTypes':{'custom':'vmess'}})
                install.assert_not_called();command.assert_not_called()

if __name__=='__main__':unittest.main()
