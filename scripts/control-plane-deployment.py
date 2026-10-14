"""Recoverable, fixed-module update of an already installed Sorna agent."""
import base64,contextlib,json,os,pathlib,secrets,subprocess,sys,time,urllib.request

MODULES=frozenset({'control_plane.py','tunnel_deploy.py','tunnel_config.py','tunnel_binary.py','tunnel_firewall.py'})
CODE=pathlib.Path('/usr/local/lib/sorna')
STATE=pathlib.Path('/etc/sorna')

def sync_directory(path):
    if os.name=='posix':
        descriptor=os.open(path,os.O_RDONLY|os.O_DIRECTORY)
        try:os.fsync(descriptor)
        finally:os.close(descriptor)

def atomic_write(path,data,mode):
    if path.is_symlink():raise ValueError('Symlinked deployment target is not managed')
    temporary=path.parent/(path.name+'.deploy-'+secrets.token_hex(12))
    previous_mtime=int(path.stat().st_mtime) if path.exists() else None
    try:
        descriptor=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL,mode)
        with os.fdopen(descriptor,'wb') as handle:
            handle.write(data);handle.flush();os.fsync(handle.fileno())
        # Timestamp-based bytecode caches must not survive a same-second update.
        if previous_mtime is not None and int(temporary.stat().st_mtime)==previous_mtime:
            os.utime(temporary,(time.time(),previous_mtime+1))
        os.replace(temporary,path);sync_directory(path.parent)
    finally:temporary.unlink(missing_ok=True)

def validate_sources(values):
    if not isinstance(values,dict) or set(values)!=MODULES:raise ValueError('Invalid deployment module set')
    for name,data in values.items():
        if not isinstance(data,bytes) or len(data)>4*1024*1024:raise ValueError('Invalid deployment source')
        compile(data,name,'exec')

def read_current():
    if CODE.is_symlink() or CODE.parent.is_symlink() or STATE.is_symlink():raise ValueError('Unsafe deployment directory')
    if not (STATE/'settings.json').is_file():raise ValueError('Installed Sorna settings required')
    result={}
    for name in MODULES:
        path=CODE/name
        if path.is_symlink() or not path.is_file():raise ValueError('Installed managed module required')
        result[name]=path.read_bytes()
    validate_sources(result)
    return result

def write_modules(values):
    for name in sorted(MODULES):atomic_write(CODE/name,values[name],0o644)

def activate_agent():
    subprocess.run(['python3','-c','import control_plane,tunnel_deploy'],cwd=str(CODE),check=True,timeout=30,capture_output=True)
    subprocess.run(['systemctl','restart','sorna-agent'],check=True,timeout=60,capture_output=True)
    subprocess.run(['systemctl','is-active','--quiet','sorna-agent'],check=True,timeout=15,capture_output=True)
    deadline=time.monotonic()+60;last_error='HTTP listener not ready'
    while time.monotonic()<deadline:
        try:
            with urllib.request.urlopen('http://127.0.0.1:8091/api/health',timeout=2) as response:
                if response.status==200:return
        except Exception as error:last_error=type(error).__name__
        time.sleep(.5)
    raise RuntimeError('Control-plane HTTP health failed: '+last_error)

def encode(values):return {name:base64.b64encode(value).decode() for name,value in values.items()}
def decode(values):
    if not isinstance(values,dict) or set(values)!=MODULES:raise ValueError('Invalid deployment recovery sources')
    result={name:base64.b64decode(value,validate=True) for name,value in values.items()}
    validate_sources(result);return result

def clear_journal(path):path.unlink();sync_directory(path.parent)

def recover(activate=activate_agent):
    journal=STATE/'control-plane-deploy-pending.json'
    if journal.is_symlink():raise ValueError('Unsafe deployment recovery journal')
    if not journal.exists():return False
    if journal.stat().st_size>64*1024*1024:raise ValueError('Deployment recovery journal exceeds limit')
    record=json.loads(journal.read_text())
    if not isinstance(record,dict) or set(record)!={'version','old','new'} or record['version']!=1:raise ValueError('Invalid deployment recovery journal')
    old,new=decode(record['old']),decode(record['new']);current=read_current()
    if any(current[name] not in [old[name],new[name]] for name in MODULES):raise ValueError('Newer source prevents automatic deployment recovery')
    write_modules(old);activate();clear_journal(journal)
    return True

def deploy(values,activate=activate_agent):
    validate_sources(values)
    recover(activate)
    previous=read_current()
    if previous==values:
        activate();return {'updated':False,'healthy':True}
    journal=STATE/'control-plane-deploy-pending.json'
    atomic_write(journal,json.dumps({'version':1,'old':encode(previous),'new':encode(values)}).encode(),0o600)
    try:
        write_modules(values);activate()
    except Exception as error:
        try:recover(activate)
        except Exception as recovery:raise RuntimeError('Agent deployment failed; recovery journal retained') from recovery
        raise RuntimeError('Agent deployment failed; previous version restored') from error
    clear_journal(journal)
    return {'updated':True,'healthy':True}

@contextlib.contextmanager
def exclusive_access():
    if STATE.is_symlink() or not STATE.is_dir():raise ValueError('Installed Sorna state required')
    path=STATE/'installation-access.lock'
    if path.is_symlink():raise ValueError('Unsafe installation access lock')
    descriptor=os.open(path,os.O_RDWR|os.O_CREAT|getattr(os,'O_NOFOLLOW',0),0o600)
    with os.fdopen(descriptor,'a+b') as handle:
        os.fchmod(handle.fileno(),0o600)
        import fcntl
        try:fcntl.flock(handle.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:raise ValueError('Another installation or panel operation is active; retry later')
        marker=STATE/'installation.json'
        if (STATE/'protocol-additions.json').exists() or marker.exists() and json.loads(marker.read_text()).get('state') in ['running','staged']:
            raise ValueError('Pending server installation must be recovered before agent deployment')
        yield

def main():
    source=sys.stdin.buffer.readline(4194305)
    if len(source)>4194304:raise ValueError('Deployment input exceeds limit')
    values=json.loads(source)
    if not isinstance(values,dict) or any(not isinstance(value,str) for value in values.values()):raise ValueError('Invalid deployment input')
    with exclusive_access():result=deploy({name:value.encode() for name,value in values.items()})
    print(json.dumps(result))

if __name__=='__main__':main()
