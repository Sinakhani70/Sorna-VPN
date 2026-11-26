"""Launch or inspect one Ubuntu preparation job; requests contain source, never credentials."""
import hashlib
import json
import os
import pathlib
import re
import subprocess
import sys
import time

WORKSPACE=pathlib.Path('/root/sorna vpn')

def checked(path):
    if path.is_symlink():raise ValueError('Unsafe preparation job path')
    return path

def atomic(path,content):
    checked(path);temporary=checked(path.with_name(path.name+'.next'))
    with temporary.open('w',encoding='utf-8',newline='') as handle:
        os.chmod(handle.name,0o600);handle.write(content);handle.flush();os.fsync(handle.fileno())
    temporary.replace(path)

def read_json(path):
    checked(path)
    if not path.exists():return None
    if not path.is_file() or path.stat().st_size>8192:raise ValueError('Invalid preparation job state')
    return json.loads(path.read_text(encoding='utf-8'))

def status(run_id,digest,job):
    receipt=read_json(job/'request.json')
    if receipt is None:return {'runId':run_id,'sourceSha256':digest,'phase':'absent'}
    if receipt.get('runId')!=run_id or receipt.get('sourceSha256')!=digest:raise ValueError('Preparation job identity differs')
    script=checked(job/'prepare_installation.py')
    if not script.is_file() or hashlib.sha256(script.read_bytes()).hexdigest()!=digest:raise ValueError('Preparation job source differs')
    unit='sorna-prepare-'+run_id
    result=subprocess.run(['systemctl','show',unit,*['--property='+name for name in ['LoadState','ActiveState','SubState','MainPID','Result','ExecMainStatus']]],capture_output=True,text=True,timeout=15)
    values=dict(line.split('=',1) for line in result.stdout.splitlines() if '=' in line)
    if receipt.get('checkpointVersion') not in [None,1]:raise ValueError('Unsupported preparation checkpoint version')
    journal=read_json(job/'status.json')
    if journal is None and receipt.get('checkpointVersion') is None:journal=read_json(WORKSPACE/'prepare-status.json')
    matches=journal is not None and journal.get('runId')==run_id and journal.get('sourceSha256')==digest
    if result.returncode and values.get('LoadState') not in ['not-found', None] and not matches:raise RuntimeError('Cannot inspect the existing preparation unit')
    pid=journal.get('pid') if matches else None
    pid_alive=isinstance(pid,int) and pid>1 and os.path.exists(f'/proc/{pid}')
    active=(values.get('ActiveState') in ['active','activating','reloading','deactivating']) or pid_alive
    phase='pending' if active else 'unknown'
    event=None
    events=[]
    if matches:
        event={key:journal[key] for key in ['stage','status','failedStage'] if key in journal}
        history=journal.get('events')
        if receipt.get('checkpointVersion')==1 and history is None:raise ValueError('Missing preparation event history')
        if history is not None:
            if not isinstance(history,list) or not 1<=len(history)<=32:raise ValueError('Invalid preparation event history')
            previous=0
            for item in history:
                if not isinstance(item,dict) or type(item.get('sequence')) is not int or item['sequence']<=previous or item.get('stage') not in ['preparation','update','upgrade','clock'] or item.get('status') not in ['running','completed','failed']:raise ValueError('Invalid preparation event history')
                previous=item['sequence']
                events.append({key:item[key] for key in ['sequence','stage','status']})
            if previous!=journal.get('sequence') or any(events[-1][key]!=journal.get(key) for key in ['stage','status']):raise ValueError('Preparation event history does not match current state')
        phase='completed' if journal.get('stage')=='preparation' and journal.get('status')=='completed' else 'failed' if journal.get('status')=='failed' else 'running'
        if phase=='running' and not active:phase='unknown'
    if values.get('ActiveState')=='failed':phase='failed'
    return {'runId':run_id,'sourceSha256':digest,'phase':phase,'event':event,'events':events,'unitActive':active}

def handle(request):
    if os.geteuid()!=0:raise ValueError('Root or passwordless sudo required')
    run_id=request.get('runId','');digest=request.get('sourceSha256','')
    if not isinstance(run_id,str) or not re.fullmatch(r'[0-9a-f]{32}',run_id):raise ValueError('Invalid preparation run identity')
    if not isinstance(digest,str) or not re.fullmatch(r'[0-9a-f]{64}',digest):raise ValueError('Invalid preparation source digest')
    if request.get('action') not in ['start','status']:raise ValueError('Invalid preparation action')
    checked(WORKSPACE);jobs=checked(WORKSPACE/'preparation-jobs');job=checked(jobs/run_id)
    if request['action']=='status':return status(run_id,digest,job)
    import fcntl
    source=request.get('source')
    if not isinstance(source,str) or len(source.encode())>128*1024 or hashlib.sha256(source.encode()).hexdigest()!=digest:raise ValueError('Preparation source identity differs')
    WORKSPACE.mkdir(mode=0o700,parents=True,exist_ok=True);WORKSPACE.chmod(0o700)
    jobs.mkdir(mode=0o700,exist_ok=True);jobs.chmod(0o700)
    with checked(WORKSPACE/'prepare-launch.lock').open('a') as lock:
        os.chmod(lock.name,0o600);fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        # A repeated start inspects the existing identity. It never launches twice.
        if (job/'request.json').exists():return status(run_id,digest,job)
        with checked(WORKSPACE/'prepare.lock').open('a') as active:
            os.chmod(active.name,0o600)
            try:fcntl.flock(active,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:raise ValueError('Another Ubuntu preparation is active; inspect its journal')
            job.mkdir(mode=0o700);job.chmod(0o700)
            atomic(job/'prepare_installation.py',source)
            atomic(WORKSPACE/'prepare_installation.py',source)
            atomic(job/'request.json',json.dumps({'runId':run_id,'sourceSha256':digest,'startedAt':time.time(),'checkpointVersion':1}))
        subprocess.run(['systemd-run','--unit=sorna-prepare-'+run_id,'--property=Type=exec','--property=RuntimeMaxSec=5400','--working-directory='+str(WORKSPACE),'--setenv=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin','--setenv=SORNA_PREPARATION_RUN_ID='+run_id,'--setenv=SORNA_PREPARATION_JOB_DIR='+str(job),'/usr/bin/python3',str(job/'prepare_installation.py')],capture_output=True,text=True,check=True,timeout=30)
        return status(run_id,digest,job)

if __name__=='__main__':
    raw=sys.stdin.buffer.readline(256*1024+1)
    if len(raw)>256*1024 or not raw.endswith(b'\n'):raise ValueError('Invalid preparation request frame')
    print(json.dumps(handle(json.loads(raw))),flush=True)
