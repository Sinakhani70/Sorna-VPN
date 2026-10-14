"""SIGKILL and flock checks using only a private temporary Linux directory."""
import hashlib,json,os,pathlib,signal,subprocess,sys,tempfile,types

source=json.load(sys.stdin)['source']
with tempfile.TemporaryDirectory(prefix='sorna-agent-deployment-') as directory:
    root=pathlib.Path(directory);root.chmod(0o700)
    code=root/'code';state=root/'state';code.mkdir();state.mkdir();(state/'settings.json').write_text('{}')
    helper=root/'deployment.py';helper.write_text(source);helper.chmod(0o600)
    worker=types.ModuleType('isolated_deployment');exec(compile(source,str(helper),'exec'),worker.__dict__)
    worker.CODE=code;worker.STATE=state
    old={name:b"VERSION='old'\n" for name in worker.MODULES};new={name:b"VERSION='new'\n" for name in worker.MODULES}
    for name,data in old.items():(code/name).write_bytes(data)
    child="""import importlib.util,pathlib,sys,os,signal
root=pathlib.Path(sys.argv[1]);spec=importlib.util.spec_from_file_location('isolated_deployment',root/'deployment.py');p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);p.CODE=root/'code';p.STATE=root/'state'
original=p.atomic_write;written=[]
def interrupted(path,data,mode):
 original(path,data,mode)
 if path.parent==p.CODE:
  written.append(path.name)
  if len(written)==2:os.kill(os.getpid(),signal.SIGKILL)
p.atomic_write=interrupted
p.deploy({name:b"VERSION='new'\\n" for name in p.MODULES},lambda:None)
"""
    process=subprocess.run(['python3','-c',child,str(root)],capture_output=True,text=True,timeout=30)
    if process.returncode!=-signal.SIGKILL:raise ValueError('Expected real process kill')
    journal=state/'control-plane-deploy-pending.json'
    if not journal.is_file() or journal.stat().st_mode&0o777!=0o600:raise ValueError('Private durable recovery journal missing')
    if worker.read_current()==old:raise ValueError('Partial deployment was not exercised')
    observed=[]
    if not worker.recover(lambda:observed.append(worker.read_current())) or observed!=[old] or journal.exists():raise ValueError('Recovery did not restore all old modules before health')
    probe="""import importlib.util,pathlib,sys
root=pathlib.Path(sys.argv[1]);spec=importlib.util.spec_from_file_location('isolated_deployment',root/'deployment.py');p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);p.STATE=root/'state'
try:
 with p.exclusive_access():print('ACQUIRED')
except ValueError:print('BLOCKED')
"""
    with worker.exclusive_access():
        result=subprocess.run(['python3','-c',probe,str(root)],capture_output=True,text=True,timeout=30)
        if result.returncode or result.stdout.strip()!='BLOCKED':raise ValueError('Cross-process deployment exclusion failed')
    result=subprocess.run(['python3','-c',probe,str(root)],capture_output=True,text=True,timeout=30)
    if result.returncode or result.stdout.strip()!='ACQUIRED':raise ValueError('Deployment lock was not released')
    (state/'protocol-additions.json').write_text('{}')
    result=subprocess.run(['python3','-c',probe,str(root)],capture_output=True,text=True,timeout=30)
    if result.returncode or result.stdout.strip()!='BLOCKED':raise ValueError('Pending installation was not protected')
print(json.dumps({'result':'PASS','sourceSha256':hashlib.sha256(source.encode()).hexdigest(),'sigkillPartialUpdateRecovered':True,'privateJournal':True,'crossProcessExclusion':True,'lockReleased':True,'pendingInstallationBlocked':True,'scope':'Temporary files and processes only; no live agent or VPN service modified'}))
