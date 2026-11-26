import hashlib
import contextlib
import io
import importlib.util
import json
import pathlib
import subprocess
import sys
import tempfile
import types
import unittest
from unittest.mock import patch

spec=importlib.util.spec_from_file_location('provisioning_job_test',pathlib.Path(__file__).parents[1]/'remote/provisioning_job.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)

class ProvisioningJobTests(unittest.TestCase):
    def test_a_draining_unit_blocks_another_launch_even_after_completion_checkpoint(self):
        with tempfile.TemporaryDirectory() as folder:
            def run(args,**kwargs):return types.SimpleNamespace(stdout='LoadState=loaded\nActiveState=deactivating\n',returncode=0)
            patches=self.patches(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request();p.handle(request)
                journal={**p.identity(request),'overallStatus':'completed','stage':'provisioning','status':'completed','sequence':1,'events':[{'sequence':1,'stage':'provisioning','status':'completed'}]}
                (p.WORKSPACE/'provisioning-jobs'/request['runId']/'status.json').write_text(json.dumps(journal))
                self.assertTrue(p.handle({**request,'action':'status'})['unitActive'])
                with self.assertRaisesRegex(ValueError,'existing provisioning job'):p.handle(self.request(run_id='b'*32))
    def test_real_checkpoint_writer_preserves_completion_after_a_later_global_status(self):
        source_path=pathlib.Path(__file__).parents[1]/'remote/provision.py'
        writer_spec=importlib.util.spec_from_file_location('provision_checkpoint_writer',source_path)
        writer=importlib.util.module_from_spec(writer_spec);writer_spec.loader.exec_module(writer)
        with tempfile.TemporaryDirectory() as folder:
            def run(args,**kwargs):return types.SimpleNamespace(stdout='LoadState=not-found\nActiveState=inactive\n',returncode=4)
            patches=self.patches(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request(source_path.read_bytes().decode('utf-8'));p.handle(request)
                job=p.WORKSPACE/'provisioning-jobs'/request['runId']
                with patch.object(writer,'WORKSPACE',p.WORKSPACE),patch.dict(writer.os.environ,{'SORNA_PROVISION_RUN_ID':request['runId'],'SORNA_PROVISION_INPUT_SHA256':request['inputSha256'],'SORNA_PROVISION_JOB_DIR':str(job)}),contextlib.redirect_stdout(io.StringIO()):
                    with writer.provisioning_progress():writer.emit('ssh','Test SSH stage','completed')
                (p.WORKSPACE/'provision-status.json').write_text('{"runId":"later-job"}')
                self.assertEqual(p.handle({**request,'action':'status'})['phase'],'completed')
    def request(self,source='pass\n',run_id='a'*32,**changes):
        payload={'mainServer':{'ip':'10.0.0.1','sshPort':22},'additionalServers':[],'multiLocationEnabled':False,'tunnelEnabled':False,'webPanel':{'password':'fixture-admin-password'},'provisionSource':source,**changes}
        frame=json.dumps(payload,ensure_ascii=False)+'\n'
        return {'action':'start','runId':run_id,'sourceSha256':hashlib.sha256(source.encode()).hexdigest(),'inputSha256':hashlib.sha256(frame.encode()).hexdigest(),'payloadJson':frame}
    def patches(self,folder,run):
        lock=types.SimpleNamespace(LOCK_EX=2,LOCK_NB=4,flock=lambda *args:None)
        return [patch.object(p,'WORKSPACE',pathlib.Path(folder)),patch.object(p.os,'geteuid',return_value=0,create=True),patch.dict('sys.modules',{'fcntl':lock}),patch.object(p.subprocess,'run',side_effect=run)]
    def test_repeated_start_never_launches_twice_and_receipt_contains_no_password(self):
        with tempfile.TemporaryDirectory() as folder:
            calls=[]
            def run(args,**kwargs):calls.append(args);return types.SimpleNamespace(stdout='LoadState=loaded\nActiveState=active\n',returncode=0)
            patches=self.patches(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request();self.assertEqual(p.handle(request)['phase'],'pending');p.handle(request)
                self.assertEqual(sum(args[0]=='systemd-run' for args in calls),1)
                self.assertIn('--setenv=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin',next(args for args in calls if args[0]=='systemd-run'))
                receipt=(p.WORKSPACE/'provisioning-jobs'/request['runId']/'request.json').read_text()
                self.assertNotIn('fixture-admin-password',receipt)
                with self.assertRaisesRegex(ValueError,'existing provisioning job'):p.handle(self.request(run_id='b'*32))
    def test_runner_consumes_large_unicode_frame_and_removes_input_before_executing(self):
        source="import json,pathlib,sys;d=json.load(sys.stdin);assert not (pathlib.Path(__file__).parent/'payload.json').exists();print(json.dumps({'size':len(d['webAssets']['index.html']),'name':d['mainServer']['name']}))\n"
        with tempfile.TemporaryDirectory() as folder:
            def run(args,**kwargs):return types.SimpleNamespace(stdout='LoadState=loaded\nActiveState=active\n',returncode=0)
            patches=self.patches(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request(source,webAssets={'index.html':'x'*(2*1024*1024)},mainServer={'ip':'10.0.0.1','sshPort':22,'name':'سورنا'});p.handle(request)
            job=pathlib.Path(folder)/'provisioning-jobs'/request['runId']
            child=subprocess.run([sys.executable,str(job/'runner.py'),str(job)],capture_output=True,text=True,timeout=15)
            self.assertEqual(child.returncode,0,child.stderr)
            self.assertEqual(json.loads(child.stdout),{'size':2*1024*1024,'name':'سورنا'})
            self.assertFalse((job/'payload.json').exists())
    def test_ssh_credentials_are_rejected_before_staging_or_launch(self):
        for changes in [{'mainServer':{'ip':'10.0.0.1','sshPort':22,'sshPassword':'fixture-ssh-password'}},{'tunnelServer':{'privateKey':'fixture-ssh-key'}}]:
            with self.subTest(changes=changes),tempfile.TemporaryDirectory() as folder:
                patches=self.patches(folder,lambda *args,**kwargs:None)
                with patches[0],patches[1],patches[2],patches[3] as run:
                    with self.assertRaisesRegex(ValueError,'SSH connection data'):p.handle(self.request(**changes))
                    run.assert_not_called();self.assertEqual(list(pathlib.Path(folder).iterdir()),[])
    def test_unknown_launch_and_unrelated_checkpoint_cannot_become_success(self):
        with tempfile.TemporaryDirectory() as folder:
            calls=[]
            def run(args,**kwargs):
                calls.append(args)
                if args[0]=='systemd-run':raise subprocess.CalledProcessError(1,args)
                return types.SimpleNamespace(stdout='LoadState=not-found\nActiveState=inactive\n',returncode=4)
            patches=self.patches(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request()
                with self.assertRaises(subprocess.CalledProcessError):p.handle(request)
                self.assertEqual(p.handle(request)['phase'],'unknown')
                self.assertEqual(sum(args[0]=='systemd-run' for args in calls),1)
                journal={**p.identity(request),'runId':'c'*32,'overallStatus':'completed'}
                (p.WORKSPACE/'provisioning-jobs'/request['runId']/'status.json').write_text(json.dumps(journal))
                self.assertEqual(p.handle({**request,'action':'status'})['phase'],'unknown')
    def test_matching_completion_is_sanitized_and_input_change_cannot_reuse_receipt(self):
        with tempfile.TemporaryDirectory() as folder:
            def run(args,**kwargs):return types.SimpleNamespace(stdout='LoadState=loaded\nActiveState=active\n',returncode=0)
            patches=self.patches(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request();p.handle(request)
                journal={**p.identity(request),'overallStatus':'completed','stage':'provisioning','status':'completed','sequence':2,'events':[{'sequence':1,'stage':'provisioning','status':'running','message':'private-message'},{'sequence':2,'stage':'provisioning','status':'completed'}]}
                (p.WORKSPACE/'provisioning-jobs'/request['runId']/'status.json').write_text(json.dumps(journal))
                result=p.handle({**request,'action':'status'})
                self.assertEqual(result['phase'],'completed');self.assertNotIn('private-message',json.dumps(result))
                changed=self.request(mainServer={'ip':'10.0.0.1','sshPort':22,'name':'different request'})
                with self.assertRaisesRegex(ValueError,'identity differs'):p.handle(changed)
    def test_duplicate_target_cannot_hide_ssh_credentials_in_raw_input(self):
        with tempfile.TemporaryDirectory() as folder:
            patches=self.patches(folder,lambda *args,**kwargs:None)
            with patches[0],patches[1],patches[2],patches[3] as run:
                request=self.request();frame='{"mainServer":{"sshPassword":"fixture-hidden-password"},'+request['payloadJson'][1:]
                request.update(payloadJson=frame,inputSha256=hashlib.sha256(frame.encode()).hexdigest())
                with self.assertRaisesRegex(ValueError,'Duplicate provisioning'):p.handle(request)
                run.assert_not_called();self.assertEqual(list(pathlib.Path(folder).iterdir()),[])
    def test_status_survives_systemctl_failure_when_journal_matches(self):
        with tempfile.TemporaryDirectory() as folder:
            def run(args,**kwargs):return types.SimpleNamespace(stdout='',returncode=1)
            patches=self.patches(folder,run)
            with patches[0],patches[1],patches[2],patches[3]:
                request=self.request();p.handle(request)
                journal={**p.identity(request),'overallStatus':'completed','stage':'provisioning','status':'completed','sequence':2,'events':[{'sequence':1,'stage':'provisioning','status':'running'},{'sequence':2,'stage':'provisioning','status':'completed'}]}
                (p.WORKSPACE/'provisioning-jobs'/request['runId']/'status.json').write_text(json.dumps(journal))
                result=p.handle({**request,'action':'status'})
                self.assertEqual(result['phase'],'completed')

if __name__=='__main__':unittest.main()
