"""One-shot detached provisioning jobs. SSH target credentials are rejected before staging."""
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import time

WORKSPACE=pathlib.Path('/root/sorna vpn')
LIMIT=128*1024*1024
RUNNER='''import hashlib,io,json,os,pathlib,runpy,sys
job=pathlib.Path(sys.argv[1])
for name in ['request.json','payload.json','provision.py']:
 if (job/name).is_symlink():raise ValueError('Unsafe provisioning job file')
receipt=json.loads((job/'request.json').read_text(encoding='utf-8'))
payload=job/'payload.json'
if payload.stat().st_size>128*1024*1024:raise ValueError('Oversized provisioning input')
data=payload.read_bytes()
if hashlib.sha256(data).hexdigest()!=receipt['inputSha256']:raise ValueError('Provisioning input identity differs')
if hashlib.sha256((job/'provision.py').read_bytes()).hexdigest()!=receipt['sourceSha256']:raise ValueError('Provisioning source identity differs')
payload.unlink()
os.environ['SORNA_PROVISION_INPUT']='json-line-v1'
os.environ['SORNA_PROVISION_RUN_ID']=receipt['runId']
os.environ['SORNA_PROVISION_INPUT_SHA256']=receipt['inputSha256']
os.environ['SORNA_PROVISION_JOB_DIR']=str(job)
sys.stdin=io.TextIOWrapper(io.BytesIO(data),encoding='utf-8')
runpy.run_path(str(job/'provision.py'),run_name='__main__')
'''

def checked(path):
    if path.is_symlink():raise ValueError('Unsafe provisioning job path')
    return path

def atomic(path,content):
    checked(path);temporary=checked(path.with_name(path.name+'.next'))
    with temporary.open('w',encoding='utf-8',newline='') as handle:
        os.chmod(handle.name,0o600);handle.write(content);handle.flush();os.fsync(handle.fileno())
    temporary.replace(path)

def read_json(path):
    checked(path)
    if not path.exists():return None
    if not path.is_file() or path.stat().st_size>16384:raise ValueError('Invalid provisioning job state')
    value=json.loads(path.read_text(encoding='utf-8'))
    if not isinstance(value,dict):raise ValueError('Invalid provisioning job state')
    return value

def identity(value):
    if not isinstance(value,dict):raise ValueError('Invalid provisioning request')
    for key,size in [('runId',32),('sourceSha256',64),('inputSha256',64)]:
        if not isinstance(value.get(key),str) or not re.fullmatch('[0-9a-f]{'+str(size)+'}',value[key]):raise ValueError('Invalid provisioning job identity')
    return {key:value[key] for key in ['runId','sourceSha256','inputSha256']}

def unique_object(pairs):
    value={}
    for key,item in pairs:
        if key in value:raise ValueError('Duplicate provisioning input key')
        value[key]=item
    return value

def status(expected,job):
    receipt=read_json(job/'request.json')
    if receipt is None:return {**expected,'phase':'absent','events':[],'unitActive':False}
    if identity(receipt)!=expected:raise ValueError('Provisioning job identity differs')
    source=checked(job/'provision.py')
    if not source.is_file() or hashlib.sha256(source.read_bytes()).hexdigest()!=expected['sourceSha256']:raise ValueError('Provisioning source differs')
    result=subprocess.run(['systemctl','show','sorna-provision-'+expected['runId'],*['--property='+key for key in ['LoadState','ActiveState','Result','MainPID']]],capture_output=True,text=True,timeout=15)
    values=dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line)
    if receipt.get('checkpointVersion') not in [None,1]:raise ValueError('Unsupported provisioning checkpoint version')
    journal=read_json(job/'status.json')
    if journal is None and receipt.get('checkpointVersion') is None:journal=read_json(WORKSPACE/'provision-status.json')
    matches=bool(journal and all(journal.get(key)==value for key,value in expected.items()))
    if result.returncode and values.get('LoadState') not in ['not-found', None] and not matches:raise RuntimeError('Cannot inspect the existing provisioning unit')
    pid=journal.get('pid') if matches else None
    pid_alive=isinstance(pid,int) and pid>1 and os.path.exists(f'/proc/{pid}')
    active=(values.get('ActiveState') in ['active','activating','reloading','deactivating']) or pid_alive
    phase='pending' if active else 'unknown';events=[]
    if matches:
        history=journal.get('events')
        if not isinstance(history,list) or not 1<=len(history)<=64:raise ValueError('Invalid provisioning history')
        previous=0
        for item in history:
            if not isinstance(item,dict) or type(item.get('sequence')) is not int or item['sequence']<=previous or not isinstance(item.get('stage'),str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,79}',item['stage']) or item.get('status') not in ['running','completed','failed','warning']:raise ValueError('Invalid provisioning history')
            previous=item['sequence'];events.append({key:item[key] for key in ['sequence','stage','status']})
        if previous!=journal.get('sequence') or any(events[-1][key]!=journal.get(key) for key in ['stage','status']):raise ValueError('Provisioning history does not match current state')
        overall=journal.get('overallStatus')
        if overall not in ['running','completed','failed']:raise ValueError('Invalid provisioning outcome')
        if overall=='completed' and (journal.get('stage'),journal.get('status'))!=('provisioning','completed'):raise ValueError('Incomplete provisioning completion record')
        phase=overall if overall!='running' or active else 'unknown'
    if values.get('ActiveState')=='failed':phase='failed'
    return {**expected,'phase':phase,'events':events,'unitActive':active}

def handle(request):
    if os.geteuid()!=0:raise ValueError('Root or passwordless sudo required')
    expected=identity(request)
    if request.get('action') not in ['start','status']:raise ValueError('Invalid provisioning action')
    checked(WORKSPACE);jobs=checked(WORKSPACE/'provisioning-jobs');job=checked(jobs/expected['runId'])
    if request['action']=='status':return status(expected,job)
    frame=request.get('payloadJson')
    if not isinstance(frame,str) or not frame.endswith('\n') or len(frame.encode())>LIMIT or hashlib.sha256(frame.encode()).hexdigest()!=expected['inputSha256']:raise ValueError('Provisioning input identity differs')
    payload=json.loads(frame,object_pairs_hook=unique_object)
    allowed={'mainServer','multiLocationEnabled','additionalServers','tunnelEnabled','selectedProtocolIds','webPanel','dns','preferredRealityPort','ubuntuPrepared','ports','provisionSource','controlPlaneSource','webAssets','hysteriaArtifacts','certificateMaterial','remoteModules','nodeId','nodeMetadata'}
    if not isinstance(payload,dict) or set(payload)-allowed or not isinstance(payload.get('mainServer'),dict) or set(payload['mainServer'])-{'ip','sshPort','name'} or payload.get('additionalServers')!=[] or payload.get('multiLocationEnabled') is not False or payload.get('tunnelEnabled') is not False:raise ValueError('SSH connection data must not be staged')
    source=payload.get('provisionSource')
    if not isinstance(source,str) or len(source.encode())>2*1024*1024 or hashlib.sha256(source.encode()).hexdigest()!=expected['sourceSha256']:raise ValueError('Provisioning source identity differs')
    import fcntl
    WORKSPACE.mkdir(mode=0o700,parents=True,exist_ok=True);WORKSPACE.chmod(0o700)
    jobs.mkdir(mode=0o700,exist_ok=True);jobs.chmod(0o700)
    with checked(WORKSPACE/'provision-launch.lock').open('a') as lock:
        os.chmod(lock.name,0o600);fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        if (job/'request.json').exists():return status(expected,job)
        pointer=checked(WORKSPACE/'active-provision-job.json');previous=read_json(pointer)
        if previous:
            old=identity(previous);old_status=status(old,checked(jobs/old['runId']))
            if old_status['unitActive'] or old_status['phase'] not in ['completed','failed']:raise ValueError('An existing provisioning job must be inspected before starting another')
        job.mkdir(mode=0o700);job.chmod(0o700)
        atomic(job/'provision.py',source);atomic(job/'runner.py',RUNNER)
        atomic(job/'payload.json',frame);atomic(job/'request.json',json.dumps({**expected,'startedAt':time.time(),'checkpointVersion':1}))
        atomic(pointer,json.dumps(expected))
        subprocess.run(['systemd-run','--unit=sorna-provision-'+expected['runId'],'--property=Type=exec','--property=RuntimeMaxSec=7200','--property=KillMode=control-group','--working-directory='+str(WORKSPACE),'--setenv=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin','/usr/bin/python3',str(job/'runner.py'),str(job)],capture_output=True,text=True,check=True,timeout=30)
        return status(expected,job)

if __name__=='__main__':
    raw=sys.stdin.buffer.readline(LIMIT+1)
    if len(raw)>LIMIT or not raw.endswith(b'\n'):raise ValueError('Invalid provisioning job frame')
    print(json.dumps(handle(json.loads(raw,object_pairs_hook=unique_object))),flush=True)
