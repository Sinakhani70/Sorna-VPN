import importlib.util
import pathlib
import tempfile
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('standalone_plane',pathlib.Path(__file__).parents[1]/'remote'/'control_plane.py')
plane=importlib.util.module_from_spec(spec)
spec.loader.exec_module(plane)

class StandaloneCreationRecovery(unittest.TestCase):
    def setUp(self):
        self.folder=tempfile.TemporaryDirectory()
        self.root=patch.object(plane,'ROOT',pathlib.Path(self.folder.name));self.root.start()
        self.identifier='cli-'+'a'*16;self.operation='b'*32
        self.client={'id':self.identifier,'lastOperationId':self.operation,'status':'ACTIVE','protocolIds':['vless-reality']}
        plane.save('client-creations.json',{self.identifier:{'client':self.client,'operationId':self.operation,'coordinator':'standalone'}})
    def tearDown(self):
        self.root.stop();self.folder.cleanup()
    def test_persisted_account_is_committed_without_runtime_rollback(self):
        plane.save('clients.json',[self.client])
        with patch.object(plane,'audit'),patch.object(plane,'apply_clients') as apply:
            plane.recover_standalone_creations()
        apply.assert_not_called()
        self.assertEqual(plane.load('clients.json'),[self.client])
        self.assertEqual(plane.load('client-creations.json'),{})
    def test_incomplete_account_reconciles_runtime_before_clearing_intent(self):
        plane.save('clients.json',[])
        with patch.object(plane,'audit'),patch.object(plane,'apply_clients') as apply:
            plane.recover_standalone_creations()
        apply.assert_called_once_with([])
        self.assertEqual(plane.load('client-creations.json'),{})
    def test_native_intent_is_left_for_windows(self):
        records=plane.load('client-creations.json');records[self.identifier]['coordinator']='native';plane.save('client-creations.json',records)
        with patch.object(plane,'created_client_operation') as recover:plane.recover_standalone_creations()
        recover.assert_not_called()
        self.assertEqual(plane.load('client-creations.json'),records)
    def test_newer_account_prevents_destructive_recovery(self):
        newer=dict(self.client,lastOperationId='c'*32);plane.save('clients.json',[newer])
        with patch.object(plane,'created_client_operation') as recover:
            with self.assertRaises(ValueError):plane.recover_standalone_creations()
        recover.assert_not_called()
        self.assertEqual(plane.load('clients.json'),[newer])
    def test_failed_runtime_cleanup_retains_intent(self):
        plane.save('clients.json',[])
        with patch.object(plane,'apply_clients',side_effect=RuntimeError('service unavailable')):
            with self.assertRaises(RuntimeError):plane.recover_standalone_creations()
        self.assertIn(self.identifier,plane.load('client-creations.json'))

    def test_repeated_web_operation_returns_existing_account_without_creation(self):
        request={'name':'Test account','protocols':['vless-reality'],'webCreationOperation':'d'*32}
        import hashlib,json
        digest=hashlib.sha256(json.dumps(request,sort_keys=True,separators=(',',':'),ensure_ascii=True,allow_nan=False).encode()).hexdigest()
        client=dict(self.client,webCreationOperation=request['webCreationOperation'],webCreationDigest=digest)
        plane.save('clients.json',[client]);plane.save('client-creations.json',{})
        with patch.object(plane,'recover_wireguard_state'),patch.object(plane,'client_model') as model,patch.object(plane,'current_client_profiles',return_value=[{'id':self.identifier}]):
            self.assertEqual(plane.rpc('createClient',[request]),{'id':self.identifier})
        model.assert_not_called()
    def test_reused_web_operation_cannot_change_request_fields(self):
        request={'name':'Changed account','webCreationOperation':'d'*32}
        plane.save('clients.json',[dict(self.client,webCreationOperation=request['webCreationOperation'],webCreationDigest='e'*64)])
        plane.save('client-creations.json',{})
        with patch.object(plane,'recover_wireguard_state'),patch.object(plane,'client_model') as model:
            with self.assertRaisesRegex(ValueError,'different request'):plane.rpc('createClient',[request])
        model.assert_not_called()

    def test_unready_wireguard_rejects_creation_before_any_account_mutation(self):
        for failing_command in ['systemctl','wg']:
            with self.subTest(failing_command=failing_command):
                plane.save('client-creations.json',{})
                plane.save('clients.json',[self.client])
                plane.save('settings.json',{'selectedProtocolIds':['wireguard']})
                def unavailable(args,*unused,**kwargs):
                    if args[0]==failing_command:raise ValueError('Service unavailable')
                    return ''
                with patch.object(plane,'recover_wireguard_state'),patch.object(plane,'command',side_effect=unavailable),patch.object(plane,'client_model') as model,patch.object(plane,'apply_clients') as apply:
                    with self.assertRaisesRegex(ValueError,'WireGuard is not ready; no account was created'):
                        plane.rpc('createClient',[{'protocols':['ssh-direct']}])
                model.assert_not_called();apply.assert_not_called()
                self.assertEqual(plane.load('clients.json'),[self.client])
                self.assertEqual(plane.load('client-creations.json'),{})

    def test_disabled_wireguard_does_not_block_creation_readiness(self):
        plane.save('client-creations.json',{})
        plane.save('settings.json',{'selectedProtocolIds':['wireguard'],'disabledProtocolIds':['wireguard']})
        with patch.object(plane,'recover_wireguard_state'),patch.object(plane,'command') as command,patch.object(plane,'client_model',side_effect=ValueError('Reached model validation')):
            with self.assertRaisesRegex(ValueError,'Reached model validation'):plane.rpc('createClient',[{}])
        command.assert_not_called()
