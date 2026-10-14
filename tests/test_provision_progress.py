import contextlib
import importlib.util
import io
import json
import pathlib
import tempfile
import unittest
from unittest.mock import patch

source=pathlib.Path(__file__).parents[1]/'remote/provision.py'
spec=importlib.util.spec_from_file_location('progress_under_test',source)
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class ProgressTests(unittest.TestCase):
    def test_supervisor_identity_and_ordered_history_are_preserved(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(p,'WORKSPACE',pathlib.Path(folder)),patch.dict(p.os.environ,{'SORNA_PROVISION_RUN_ID':'d'*32,'SORNA_PROVISION_INPUT_SHA256':'e'*64}),contextlib.redirect_stdout(io.StringIO()):
            with p.provisioning_progress():
                p.emit('ssh','Private title','running','private-message')
                p.emit('ssh','Private title','completed')
            state=json.loads((p.WORKSPACE/'provision-status.json').read_text())
            self.assertEqual(state['runId'],'d'*32);self.assertEqual(state['inputSha256'],'e'*64)
            self.assertEqual([(row['stage'],row['status']) for row in state['events']],[('provisioning','running'),('ssh','running'),('ssh','completed'),('provisioning','completed')])
            self.assertEqual([row['sequence'] for row in state['events']],[1,2,3,4])
            self.assertNotIn('private-message',json.dumps(state))
    def test_success_records_overall_completion_without_request_secrets(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(p,'WORKSPACE',pathlib.Path(folder)),contextlib.redirect_stdout(io.StringIO()):
            with p.provisioning_progress():
                p.emit('ssh','private-title','completed','private-message')
            state=json.loads((p.WORKSPACE/'provision-status.json').read_text())
            self.assertEqual(state['overallStatus'],'completed')
            self.assertEqual(state['status'],'completed')
            self.assertEqual(len(state['sourceSha256']),64)
            self.assertNotIn('private',json.dumps(state))
            self.assertIsNone(p._progress)
    def test_failure_retains_actual_stage_without_exception_contents(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(p,'WORKSPACE',pathlib.Path(folder)),patch.object(p,'current','ssh'),contextlib.redirect_stdout(io.StringIO()):
            with self.assertRaisesRegex(RuntimeError,'private-error'):
                with p.provisioning_progress():raise RuntimeError('private-error')
            state=json.loads((p.WORKSPACE/'provision-status.json').read_text())
            self.assertEqual(state['overallStatus'],'failed')
            self.assertEqual(state['failedStage'],'ssh')
            self.assertNotIn('private-error',json.dumps(state))
            self.assertIsNone(p._progress)
    def test_broken_output_does_not_discard_progress(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(p,'WORKSPACE',pathlib.Path(folder)),patch.object(p,'_progress',{'overallStatus':'running'}),patch('builtins.print',side_effect=BrokenPipeError()),patch.object(p.sys,'stdout'):
            p.emit('wireguard','WireGuard','completed')
            p.sys.stdout.close()
            state=json.loads((p.WORKSPACE/'provision-status.json').read_text())
            self.assertEqual(state['stage'],'wireguard')
            self.assertEqual(state['status'],'completed')

if __name__=='__main__':unittest.main()
