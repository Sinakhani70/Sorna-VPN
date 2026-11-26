import hashlib
import contextlib
import io
import importlib.util
import json
import pathlib
import subprocess
import tempfile
import types
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('preparation_job_test',pathlib.Path(__file__).parents[1]/'remote/preparation_job.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class PreparationJobTests(unittest.TestCase):
    def test_real_checkpoint_writer_survives_overwrite_of_global_status(self):
        source_path=pathlib.Path(__file__).parents[1]/'remote/prepare_installation.py'
        writer_spec=importlib.util.spec_from_file_location('prepare_checkpoint_writer',source_path)
        writer=importlib.util.module_from_spec(writer_spec);writer_spec.loader.exec_module(writer)
        with tempfile.TemporaryDirectory() as folder:
            def run(args,**kwargs):return types.SimpleNamespace(stdout='LoadState=not-found\nActiveState=inactive\n',returncode=4)
            patches=self.setup_context(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request();request['source']=source_path.read_bytes().decode('utf-8');request['sourceSha256']=hashlib.sha256(request['source'].encode()).hexdigest()
                p.handle(request);job=p.WORKSPACE/'preparation-jobs'/request['runId']
                with patch.object(writer,'WORKSPACE',p.WORKSPACE),patch.dict(writer.os.environ,{'SORNA_PREPARATION_RUN_ID':request['runId'],'SORNA_PREPARATION_JOB_DIR':str(job)}),patch.object(writer,'main'),contextlib.redirect_stdout(io.StringIO()):writer.run_preparation()
                (p.WORKSPACE/'prepare-status.json').write_text('{"runId":"later-job"}')
                self.assertEqual(p.handle({**request,'action':'status'})['phase'],'completed')
    def setup_context(self,folder,run):
        lock=types.SimpleNamespace(LOCK_EX=2,LOCK_NB=4,flock=lambda *args:None)
        return [patch.object(p,'WORKSPACE',pathlib.Path(folder)),patch.object(p.os,'geteuid',return_value=0,create=True),patch.dict('sys.modules',{'fcntl':lock}),patch.object(p.subprocess,'run',side_effect=run)]
    def request(self):
        source='# bounded test source\n'
        return {'action':'start','runId':'a'*32,'sourceSha256':hashlib.sha256(source.encode()).hexdigest(),'source':source}
    def test_repeated_start_observes_same_receipt_and_launches_once(self):
        with tempfile.TemporaryDirectory() as folder:
            calls=[]
            def run(args,**kwargs):
                calls.append(args)
                return types.SimpleNamespace(stdout='LoadState=loaded\nActiveState=active\nMainPID=17\n',returncode=0)
            patches=self.setup_context(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request()
                self.assertEqual(p.handle(request)['phase'],'pending')
                self.assertEqual(p.handle(request)['phase'],'pending')
                self.assertEqual(sum(args[0]=='systemd-run' for args in calls),1)
                self.assertIn('--setenv=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',next(args for args in calls if args[0]=='systemd-run'))
                self.assertNotIn('--property=UMask=0077',next(args for args in calls if args[0]=='systemd-run'))
                journal={'runId':request['runId'],'sourceSha256':request['sourceSha256'],'stage':'preparation','status':'completed','sequence':2,'events':[{'sequence':1,'stage':'preparation','status':'running'},{'sequence':2,'stage':'preparation','status':'completed'}]}
                (p.WORKSPACE/'preparation-jobs'/request['runId']/'status.json').write_text(json.dumps(journal))
                self.assertEqual(p.handle({**request,'action':'status'})['phase'],'completed')
    def test_uncertain_launch_preserves_receipt_and_never_launches_replacement(self):
        with tempfile.TemporaryDirectory() as folder:
            calls=[]
            def run(args,**kwargs):
                calls.append(args)
                if args[0]=='systemd-run':raise subprocess.CalledProcessError(1,args)
                return types.SimpleNamespace(stdout='LoadState=not-found\nActiveState=inactive\n',returncode=4)
            patches=self.setup_context(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request()
                with self.assertRaises(subprocess.CalledProcessError):p.handle(request)
                self.assertEqual(p.handle(request)['phase'],'unknown')
                self.assertEqual(sum(args[0]=='systemd-run' for args in calls),1)
    def test_changed_source_or_unrelated_journal_cannot_report_success(self):
        with tempfile.TemporaryDirectory() as folder:
            def run(args,**kwargs):return types.SimpleNamespace(stdout='LoadState=not-found\nActiveState=inactive\n',returncode=0)
            patches=self.setup_context(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request();p.handle(request)
                (p.WORKSPACE/'preparation-jobs'/request['runId']/'status.json').write_text(json.dumps({'runId':'b'*32,'sourceSha256':request['sourceSha256'],'stage':'preparation','status':'completed'}))
                self.assertEqual(p.handle({**request,'action':'status'})['phase'],'unknown')
                (p.WORKSPACE/'preparation-jobs'/request['runId']/'prepare_installation.py').write_text('changed')
                with self.assertRaisesRegex(ValueError,'source differs'):p.handle({**request,'action':'status'})
    def test_invalid_identity_cannot_launch_or_write_job(self):
        with tempfile.TemporaryDirectory() as folder,patch.object(p,'WORKSPACE',pathlib.Path(folder)),patch.object(p.os,'geteuid',return_value=0,create=True),patch.object(p.subprocess,'run') as run:
            with self.assertRaisesRegex(ValueError,'run identity'):p.handle({**self.request(),'runId':'../outside'})
            run.assert_not_called();self.assertEqual(list(pathlib.Path(folder).iterdir()),[])
    def test_status_sanitizes_history_and_rejects_inconsistent_latest_event(self):
        with tempfile.TemporaryDirectory() as folder:
            def run(args,**kwargs):return types.SimpleNamespace(stdout='LoadState=loaded\nActiveState=active\n',returncode=0)
            patches=self.setup_context(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request();p.handle(request)
                journal={'runId':request['runId'],'sourceSha256':request['sourceSha256'],'stage':'preparation','status':'completed','sequence':2,'events':[{'sequence':1,'stage':'preparation','status':'running','message':'private-message'},{'sequence':2,'stage':'preparation','status':'completed'}]}
                status_file=p.WORKSPACE/'preparation-jobs'/request['runId']/'status.json';status_file.write_text(json.dumps(journal))
                result=p.handle({**request,'action':'status'})
                self.assertEqual(result['phase'],'completed');self.assertEqual(len(result['events']),2)
                self.assertNotIn('private-message',json.dumps(result))
                journal['events'][-1]['status']='running';status_file.write_text(json.dumps(journal))
                with self.assertRaisesRegex(ValueError,'history does not match'):p.handle({**request,'action':'status'})
    def test_status_survives_systemctl_failure_when_journal_matches(self):
        with tempfile.TemporaryDirectory() as folder:
            def run(args,**kwargs):return types.SimpleNamespace(stdout='',returncode=1)
            patches=self.setup_context(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request();p.handle(request)
                journal={'runId':request['runId'],'sourceSha256':request['sourceSha256'],'stage':'preparation','status':'completed','sequence':2,'events':[{'sequence':1,'stage':'preparation','status':'running'},{'sequence':2,'stage':'preparation','status':'completed'}]}
                (p.WORKSPACE/'preparation-jobs'/request['runId']/'status.json').write_text(json.dumps(journal))
                result=p.handle({**request,'action':'status'})
                self.assertEqual(result['phase'],'completed')

if __name__=='__main__':unittest.main()
