"""Exercise real POSIX lock and lost stdout in an isolated /run directory; no apt calls."""
import json
import pathlib
import subprocess
import sys
import tempfile
import time

request=json.loads(sys.stdin.readline())
kind=request.get('kind','preparation')
if kind not in ['preparation','provision']:raise ValueError('Unsupported lifecycle test')
with tempfile.TemporaryDirectory(prefix='sorna-prepare-journal-',dir='/run') as folder:
    root=pathlib.Path(folder)
    source=root/'prepare.py';source.write_text(request['source']);source.chmod(0o600)
    workspace=root/'workspace'
    child="""import importlib.util,pathlib,sys,time
spec=importlib.util.spec_from_file_location('prepare_test',sys.argv[1]);p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
p.WORKSPACE=pathlib.Path(sys.argv[2])
p.ROOT=pathlib.Path(sys.argv[2]).parent/'state';p.ROOT.mkdir(exist_ok=True)
def task():
 if sys.argv[3]=='provision':p.emit('upgrade','Test task','running')
 else:p.emit({'id':'upgrade','status':'running'})
 deadline=time.monotonic()+20
 while not (p.WORKSPACE/'release').exists():
  if time.monotonic()>deadline:raise RuntimeError('Test release timed out')
  time.sleep(.05)
 if sys.argv[3]=='provision':p.emit('clock','Test task','completed')
 else:p.emit({'id':'clock','status':'completed'})
if sys.argv[3]=='provision':
 with p.installation_exclusive(timeout=0),p.provisioning_progress():task()
else:
 p.main=task
 p.run_preparation()
"""
    args=[sys.executable,'-c',child,str(source),str(workspace),kind]
    first=subprocess.Popen(args,stdout=subprocess.PIPE,stderr=subprocess.PIPE)
    first.stdout.close()
    try:
        deadline=time.monotonic()+10
        while True:
            state=workspace/('provision-status.json' if kind=='provision' else 'prepare-status.json')
            if state.exists() and json.loads(state.read_text()).get('stage')=='upgrade':break
            if first.poll() is not None or time.monotonic()>deadline:raise RuntimeError('First preparation did not reach running state')
            time.sleep(.05)
        before=state.read_bytes()
        second=subprocess.run(args,capture_output=True,timeout=10)
        assert second.returncode!=0 and (b'Another installation' if kind=='provision' else b'already running') in second.stderr
        assert state.read_bytes()==before,'Concurrent attempt changed journal'
        (workspace/'release').touch()
        assert first.wait(timeout=10)==0,'Preparation did not survive disconnected stdout'
        completed=json.loads(state.read_text())
        assert completed['status']=='completed' and completed['stage']==('provisioning' if kind=='provision' else 'preparation')
        if kind=='provision':assert completed['overallStatus']=='completed'
        assert state.stat().st_mode&0o777==0o600
        assert workspace.stat().st_mode&0o777==0o700
        print(json.dumps({'result':'PASS','kind':kind,'realPosixLock':True,'concurrentAttemptRejected':True,'journalUnchangedByRejectedAttempt':True,'disconnectedStdoutSurvived':True,'privateJournal':True,'scope':'Isolated lifecycle test; Ubuntu package operations replaced with a bounded test task'}))
    finally:
        if first.poll() is None:first.terminate();first.wait(timeout=10)
        first.stderr.close()
