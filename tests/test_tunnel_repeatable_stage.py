import json,pathlib,tempfile,unittest,hashlib
from unittest.mock import patch
from test_tunnel_instance_deploy_candidate import candidate

class RepeatableTunnelStage(unittest.TestCase):
    def replay_fixture(self):
        with patch.object(self.worker,'command',return_value='key'),patch.object(self.worker,'install'):
            self.worker.stage(self.payload)
        folder=self.worker.ROOT/self.payload['generation']
        self.worker.UNIT.write_text('managed-unit')
        snapshot={'previous':None,'unit':None,'active':False,'enabled':False,'firewallRules':[]}
        (folder/'activation.json').write_text(json.dumps(snapshot))
        (folder/'activation-ready.json').write_text(json.dumps({'generation':folder.name,'previous':None,'unitHash':hashlib.sha256(self.worker.UNIT.read_bytes()).hexdigest()}))
        return folder

    def test_successful_activation_retry_preserves_original_recovery_snapshot(self):
        folder=self.replay_fixture();before=(folder/'activation.json').read_bytes()
        with patch.object(pathlib.Path,'is_symlink',autospec=True,side_effect=lambda path:path.name=='current'),patch.object(self.worker.os,'readlink',return_value=folder.name),patch.object(self.worker,'removal_service_state',return_value=True),patch.object(self.worker,'health',return_value={'success':True}) as health,patch.object(self.worker,'command') as command,patch.object(self.worker,'apply_firewall') as firewall:
            result=self.worker.activate(folder.name)
        self.assertEqual(result,{'success':True,'previousGeneration':None,'generation':folder.name})
        self.assertEqual((folder/'activation.json').read_bytes(),before)
        command.assert_not_called();firewall.assert_not_called();health.assert_called_once()

    def test_activation_retry_rejects_missing_completion_and_changed_unit(self):
        folder=self.replay_fixture();completion=folder/'activation-ready.json';saved=completion.read_text()
        for missing in [True,False]:
            if missing:completion.unlink()
            else:completion.write_text(saved);self.worker.UNIT.write_text('changed-unit')
            with self.subTest(missing=missing),patch.object(pathlib.Path,'is_symlink',autospec=True,side_effect=lambda path:path.name=='current'),patch.object(self.worker.os,'readlink',return_value=folder.name),patch.object(self.worker,'health') as health,patch.object(self.worker,'command') as command:
                with self.assertRaises(ValueError):self.worker.activate(folder.name)
                health.assert_not_called();command.assert_not_called()

    def setUp(self):
        temporary=tempfile.TemporaryDirectory();self.addCleanup(temporary.cleanup)
        self.base=pathlib.Path(temporary.name);self.worker=candidate()
        self.worker.ROOT=self.base/'tunnel';self.worker.UNIT=self.base/'sorna-tunnel.service'
        self.worker.configure_instance('bridge')
        self.payload={'operation':'stage','generation':'generation-'+'a'*24,'mode':'standard','side':'exit','entryHost':'192.0.2.1','exitHost':'192.0.2.2','relayPort':28443,'ports':{'wireguard':51821},'targetPorts':{'wireguard':51820},'credentials':{'certificate':'certificate','privateKey':'private','ca':'ca'}}

    def test_lost_stage_response_reuses_generation_without_rewriting(self):
        with patch.object(self.worker,'command',return_value='public-key'),patch.object(self.worker,'install') as install:
            first=self.worker.stage(self.payload)
            folder=self.worker.ROOT/first['generation']
            before={path.name:path.read_bytes() for path in folder.iterdir()}
            self.assertEqual(self.worker.stage(self.payload),first)
            self.assertEqual(before,{path.name:path.read_bytes() for path in folder.iterdir()})
            install.assert_called_once()
        self.assertEqual(len(list(self.worker.ROOT.glob('generation-*'))),1)

    def test_incomplete_owned_stage_resumes_and_cannot_activate_early(self):
        with patch.object(self.worker,'command',side_effect=RuntimeError('interrupted')):
            with self.assertRaises(RuntimeError):self.worker.stage(self.payload)
        folder=self.worker.ROOT/self.payload['generation']
        self.assertEqual(json.loads((folder/'stage-request.json').read_text())['phase'],'preparing')
        with patch.object(self.worker,'command') as command:
            with self.assertRaisesRegex(ValueError,'incomplete'):self.worker.activate(folder.name)
            command.assert_not_called()
        with patch.object(self.worker,'command',return_value='key'),patch.object(self.worker,'install'):
            self.assertEqual(self.worker.stage(self.payload)['generation'],folder.name)
        self.assertEqual(json.loads((folder/'stage-request.json').read_text())['phase'],'ready')

    def test_generation_cannot_be_reused_by_different_request(self):
        with patch.object(self.worker,'command',return_value='key'),patch.object(self.worker,'install'):
            self.worker.stage(self.payload)
            changed={**self.payload,'ports':{'wireguard':51822}}
            with self.assertRaisesRegex(ValueError,'different staging request'):self.worker.stage(changed)

    def test_tampered_ready_files_are_rejected_without_overwrite(self):
        with patch.object(self.worker,'command',return_value='key'),patch.object(self.worker,'install'):
            self.worker.stage(self.payload)
            path=self.worker.ROOT/self.payload['generation']/'gost.json';path.write_text('changed')
            with self.assertRaisesRegex(ValueError,'files changed'):self.worker.stage(self.payload)
            with self.assertRaisesRegex(ValueError,'files changed'):self.worker.activate(self.payload['generation'])
            self.assertEqual(path.read_text(),'changed')

    def test_invalid_or_legacy_scope_rejected_before_creating_state(self):
        for value in ['../escape','generation-bad',False]:
            with self.assertRaises(ValueError):self.worker.begin_stage({**self.payload,'generation':value},'server')
        self.assertFalse(self.worker.ROOT.exists())
        legacy=candidate();legacy.ROOT=self.base/'legacy'
        with self.assertRaisesRegex(ValueError,'named tunnel'):legacy.begin_stage(self.payload,'server')
        self.assertFalse(legacy.ROOT.exists())

    def test_existing_unowned_directory_is_never_adopted(self):
        folder=self.worker.ROOT/self.payload['generation'];folder.mkdir(parents=True)
        (folder/'keep').write_text('administrator-owned')
        with self.assertRaisesRegex(ValueError,'ownership is unavailable'):self.worker.begin_stage(self.payload,'server')
        self.assertEqual((folder/'keep').read_text(),'administrator-owned')

if __name__=='__main__':unittest.main()
