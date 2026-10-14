import contextlib
import importlib.util
import io
import json
import pathlib
import subprocess
import tempfile
import unittest
import types
from unittest import mock

spec=importlib.util.spec_from_file_location('prepare_under_test',pathlib.Path(__file__).parents[1]/'remote/prepare_installation.py')
p=importlib.util.module_from_spec(spec)
spec.loader.exec_module(p)

class PreparationTests(unittest.TestCase):
    def test_checkpoint_retains_intermediate_completions_without_private_messages(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory);lock=types.SimpleNamespace(LOCK_EX=2,LOCK_NB=4,flock=mock.Mock())
            def task():
                for stage in ['update','upgrade','clock']:
                    for status in ['running','completed']:p.emit({'id':stage,'status':status,'title':'private-title','message':'private-message'})
            with mock.patch.dict('sys.modules',{'fcntl':lock}),mock.patch.object(p,'WORKSPACE',root),mock.patch.object(p.os,'geteuid',return_value=0,create=True),mock.patch.object(p,'main',side_effect=task),contextlib.redirect_stdout(io.StringIO()):p.run_preparation()
            state=json.loads((root/'prepare-status.json').read_text())
            expected=[('preparation','running')]+[(stage,status) for stage in ['update','upgrade','clock'] for status in ['running','completed']]+[('preparation','completed')]
            self.assertEqual([(row['stage'],row['status']) for row in state['events']],expected)
            self.assertEqual([row['sequence'] for row in state['events']],list(range(1,9)))
            self.assertNotIn('private',json.dumps(state))
    def test_supervisor_identity_is_preserved_and_invalid_identity_never_runs(self):
        for identity in ['c'*32,'../untrusted']:
            with self.subTest(identity=identity),tempfile.TemporaryDirectory() as directory:
                root=pathlib.Path(directory);lock=types.SimpleNamespace(LOCK_EX=2,LOCK_NB=4,flock=mock.Mock())
                with mock.patch.dict('sys.modules',{'fcntl':lock}),mock.patch.dict(p.os.environ,{'SORNA_PREPARATION_RUN_ID':identity}),mock.patch.object(p,'WORKSPACE',root),mock.patch.object(p.os,'geteuid',return_value=0,create=True),mock.patch.object(p,'main') as task,contextlib.redirect_stdout(io.StringIO()):
                    if identity.startswith('.'):
                        with self.assertRaisesRegex(RuntimeError,'run identity'):p.run_preparation()
                        task.assert_not_called();self.assertFalse((root/'prepare-status.json').exists())
                    else:
                        p.run_preparation();task.assert_called_once()
                        self.assertEqual(json.loads((root/'prepare-status.json').read_text())['runId'],identity)
    def test_journal_records_completion_and_failure_under_exclusive_lock(self):
        for failed in [False,True]:
            with self.subTest(failed=failed),tempfile.TemporaryDirectory() as directory:
                root=pathlib.Path(directory)
                fake_lock=types.SimpleNamespace(LOCK_EX=2,LOCK_NB=4,flock=mock.Mock())
                def task():
                    p.emit({'id':'upgrade','status':'running'})
                    if failed:raise RuntimeError('private internal failure')
                with mock.patch.dict('sys.modules',{'fcntl':fake_lock}),mock.patch.object(p,'WORKSPACE',root),mock.patch.object(p.os,'geteuid',return_value=0,create=True),mock.patch.object(p,'main',side_effect=task),contextlib.redirect_stdout(io.StringIO()):
                    if failed:
                        with self.assertRaisesRegex(RuntimeError,'private internal'):p.run_preparation()
                    else:p.run_preparation()
                status=json.loads((root/'prepare-status.json').read_text())
                self.assertEqual(status['status'],'failed' if failed else 'completed')
                self.assertEqual(len(status['sourceSha256']),64)
                self.assertNotIn('private internal',json.dumps(status))
                if failed:self.assertEqual(status['failedStage'],'upgrade')
                fake_lock.flock.assert_called_once()
                self.assertIsNone(p._journal)

    def test_busy_lock_preserves_existing_journal_and_does_not_run_apt(self):
        with tempfile.TemporaryDirectory() as directory:
            root=pathlib.Path(directory);state=root/'prepare-status.json';state.write_text('{"status":"running"}')
            fake_lock=types.SimpleNamespace(LOCK_EX=2,LOCK_NB=4,flock=mock.Mock(side_effect=BlockingIOError()))
            with mock.patch.dict('sys.modules',{'fcntl':fake_lock}),mock.patch.object(p,'WORKSPACE',root),mock.patch.object(p.os,'geteuid',return_value=0,create=True),mock.patch.object(p,'main') as task:
                with self.assertRaisesRegex(RuntimeError,'already running'):p.run_preparation()
                task.assert_not_called()
            self.assertEqual(state.read_text(),'{"status":"running"}')

    def test_disconnected_output_does_not_discard_stage_journal(self):
        with tempfile.TemporaryDirectory() as directory:
            with mock.patch.object(p,'WORKSPACE',pathlib.Path(directory)),mock.patch.object(p,'_journal',{'runId':'test'}),mock.patch('builtins.print',side_effect=BrokenPipeError()),mock.patch.object(p.sys,'stdout'),mock.patch('builtins.open',wraps=open) as opened:
                p.emit({'id':'upgrade','status':'completed'})
                self.assertEqual(json.loads((p.WORKSPACE/'prepare-status.json').read_text())['status'],'completed')
                p.sys.stdout.close()

    def execute(self, fail=None):
        output=io.StringIO()
        calls=[]
        def run(args,**kwargs):
            calls.append(args)
            if fail and fail in args:
                raise subprocess.CalledProcessError(100,args)
        with tempfile.TemporaryDirectory() as directory:
            with mock.patch.object(p,'WORKSPACE',pathlib.Path(directory)), mock.patch.object(p.os,'geteuid',return_value=0,create=True), mock.patch.object(p.os,'chdir'), mock.patch.object(p.pathlib.Path,'read_text',return_value='ID=ubuntu\nVERSION_ID="24.04"'), mock.patch.object(p.subprocess,'run',side_effect=run), mock.patch.object(p,'prepare_clock') as clock, mock.patch.object(p.tempfile,'tempdir',None), contextlib.redirect_stdout(output):
                if fail:
                    with self.assertRaises(subprocess.CalledProcessError):p.main()
                    clock.assert_not_called()
                else:
                    p.main()
                    clock.assert_called_once()
        return calls,[json.loads(line) for line in output.getvalue().splitlines()]

    def test_order_and_success(self):
        calls,events=self.execute()
        self.assertEqual([args[-1] for args in calls],['update','upgrade'])
        self.assertEqual([(e['id'],e['status']) for e in events],[('update','running'),('update','completed'),('upgrade','running'),('upgrade','completed')])

    def test_failure_stops_and_reports_failed_stage(self):
        for stage,count in [('update',1),('upgrade',2)]:
            with self.subTest(stage=stage):
                calls,events=self.execute(stage)
                self.assertEqual(len(calls),count)
                self.assertEqual(events[-1]['id'],stage)
                self.assertEqual(events[-1]['status'],'failed')

if __name__=='__main__':unittest.main()
