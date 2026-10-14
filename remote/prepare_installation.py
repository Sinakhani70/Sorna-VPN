"""Prepare every verified Ubuntu node before deploying VPN services. No credentials saved."""
import json
import os
import pathlib
import subprocess
import tempfile
import time
import uuid
import hashlib
import sys
import re

WORKSPACE = pathlib.Path('/root/sorna vpn')
_journal = None
_job_status = None

def emit(event):
    if _journal is not None:
        _journal.update(stage=event['id'],status=event['status'],updatedAt=time.time())
        sequence=_journal.get('sequence',0)+1
        _journal['sequence']=sequence
        _journal['events']=(_journal.get('events',[])+[{'sequence':sequence,'stage':event['id'],'status':event['status']}])[-32:]
        for destination in [WORKSPACE/'prepare-status.json']+([_job_status] if _job_status else []):
            temporary=destination.with_name(destination.name+'.next')
            if destination.is_symlink() or temporary.is_symlink():raise RuntimeError('Unsafe preparation status path')
            with temporary.open('w') as handle:
                os.chmod(handle.name,0o600)
                json.dump(_journal,handle);handle.flush();os.fsync(handle.fileno())
            temporary.replace(destination)
    try:print(json.dumps(event),flush=True)
    except BrokenPipeError:
        sys.stdout=open(os.devnull,'w')

def run_preparation():
    import fcntl
    global _journal,_job_status
    if os.geteuid()!=0:raise RuntimeError('Root or passwordless sudo is required')
    if WORKSPACE.is_symlink():raise RuntimeError('Unsafe preparation workspace')
    WORKSPACE.mkdir(mode=0o700,parents=True,exist_ok=True);WORKSPACE.chmod(0o700)
    lock_path=WORKSPACE/'prepare.lock'
    if lock_path.is_symlink() or (WORKSPACE/'prepare-status.json').is_symlink():raise RuntimeError('Unsafe preparation state path')
    with lock_path.open('a') as lock:
        os.chmod(lock.name,0o600)
        try:fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:raise RuntimeError('Ubuntu preparation is already running; inspect prepare-status.json before retrying')
        run_id=os.environ.get('SORNA_PREPARATION_RUN_ID') or uuid.uuid4().hex
        if not re.fullmatch(r'[0-9a-f]{32}',run_id):raise RuntimeError('Invalid preparation run identity')
        job_dir=os.environ.get('SORNA_PREPARATION_JOB_DIR')
        if job_dir:
            expected=WORKSPACE/'preparation-jobs'/run_id
            if pathlib.Path(job_dir)!=expected or expected.is_symlink() or expected.parent.is_symlink() or not expected.is_dir():raise RuntimeError('Invalid preparation job directory')
            _job_status=expected/'status.json'
        _journal={'runId':run_id,'pid':os.getpid(),'startedAt':time.time(),'sourceSha256':hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest()}
        try:
            emit({'id':'preparation','status':'running'})
            main()
            emit({'id':'preparation','status':'completed'})
        except BaseException:
            _journal['failedStage']=_journal.get('stage','preparation')
            emit({'id':'preparation','status':'failed'})
            raise
        finally:_journal=None;_job_status=None

def prepare_clock(timeout=120):
    def property_value(name):
        return subprocess.run(['timedatectl','show','--property='+name,'--value'],capture_output=True,text=True,check=True,timeout=15).stdout.strip()
    emit({'id':'clock','title':'Ubuntu time synchronization','status':'running'})
    try:
        if property_value('NTPSynchronized')!='yes':
            if property_value('CanNTP')!='yes':
                with (WORKSPACE/'clock.log').open('a') as log:
                    os.chmod(log.name,0o600)
                    subprocess.run(['apt-get','-y','--no-remove','install','systemd-timesyncd'],stdout=log,stderr=subprocess.STDOUT,check=True,timeout=600,
                                   env={**os.environ,'DEBIAN_FRONTEND':'noninteractive','NEEDRESTART_MODE':'l'})
            subprocess.run(['timedatectl','set-ntp','true'],capture_output=True,text=True,check=True,timeout=30)
            deadline=time.monotonic()+timeout
            while property_value('NTPSynchronized')!='yes':
                if time.monotonic()>=deadline:raise RuntimeError('Ubuntu clock is not synchronized; check NTP connectivity before installing VPN services')
                time.sleep(min(2,max(0,deadline-time.monotonic())))
        emit({'id':'clock','title':'Ubuntu time synchronization','status':'completed'})
    except Exception:
        emit({'id':'clock','title':'Ubuntu time synchronization failed; inspect NTP connectivity and clock.log','status':'failed'})
        raise

def main():
    if os.geteuid() != 0:
        raise RuntimeError('Root or passwordless sudo is required')
    release = dict(line.split('=', 1) for line in pathlib.Path('/etc/os-release').read_text().splitlines() if '=' in line)
    if release.get('ID', '').strip('"') != 'ubuntu' or release.get('VERSION_ID', '').strip('"') not in ['22.04', '24.04']:
        raise RuntimeError('Only Ubuntu 22.04 and 24.04 are supported')
    if WORKSPACE.is_symlink():
        raise RuntimeError('Installation workspace must not be a symlink')
    WORKSPACE.mkdir(mode=0o700, parents=True, exist_ok=True)
    WORKSPACE.chmod(0o700)
    os.chdir(WORKSPACE)
    (WORKSPACE/'tmp').mkdir(mode=0o700, exist_ok=True)
    tempfile.tempdir = str(WORKSPACE/'tmp')
    for task, args in [('update', ['apt-get', '--error-on=any', 'update']), ('upgrade', ['apt-get', '-y', '-o', 'Dpkg::Options::=--force-confold', 'upgrade'])]:
        emit({'id': task, 'title': 'Ubuntu '+task, 'status': 'running'})
        try:
            log_path = WORKSPACE/(task+'.log')
            if log_path.is_symlink():
                raise RuntimeError('Installation log must not be a symlink')
            with log_path.open('a') as log:
                os.chmod(log.name, 0o600)
                subprocess.run(args, stdout=log, stderr=subprocess.STDOUT, check=True, timeout=1800,
                               env={**os.environ, 'DEBIAN_FRONTEND': 'noninteractive', 'NEEDRESTART_MODE': 'l'})
        except Exception:
            emit({'id': task, 'title': 'Ubuntu '+task+' failed; inspect '+task+'.log', 'status': 'failed'})
            raise
        emit({'id': task, 'title': 'Ubuntu '+task, 'status': 'completed'})
    prepare_clock()

if __name__ == '__main__':
    run_preparation()
