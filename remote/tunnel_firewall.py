"""Manage only explicitly owned tunnel INPUT rules, without flushing policy."""
import ipaddress
import json
import pathlib
import subprocess
import sys
import os
import re
import secrets
import time
import threading
import stat
from contextlib import contextmanager

ROOT=pathlib.Path('/etc/sorna/tunnel')
THREAD_LOCKS={}
THREAD_LOCKS_GUARD=threading.Lock()

@contextmanager
def firewall_lock(root,timeout=30):
    deadline=time.monotonic()+timeout
    with THREAD_LOCKS_GUARD:thread_lock=THREAD_LOCKS.setdefault(str(root.resolve()),threading.Lock())
    if not thread_lock.acquire(timeout=max(0,deadline-time.monotonic())):raise ValueError('Another firewall operation is active for this tunnel')
    try:
        path=root/'firewall.lock'
        if path.is_symlink():raise ValueError('Unsafe tunnel firewall lock')
        descriptor=os.open(path,os.O_RDWR|os.O_CREAT|getattr(os,'O_NOFOLLOW',0),0o600)
        with os.fdopen(descriptor,'a+b') as handle:
            os.fchmod(handle.fileno(),0o600) if hasattr(os,'fchmod') else os.chmod(path,0o600)
            if os.name!='nt':
                import fcntl
                while True:
                    try:fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB);break
                    except BlockingIOError:
                        if time.monotonic()>=deadline:raise ValueError('Another firewall operation is active for this tunnel')
                        time.sleep(min(.1,max(0,deadline-time.monotonic())))
            yield
    finally:thread_lock.release()

def scope(identifier=None):
    if identifier is None:return ROOT,'sorna-tunnel'
    if not isinstance(identifier,str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,47}',identifier):raise ValueError('Invalid tunnel instance identifier')
    return ROOT.parent/'tunnels'/identifier,'sorna-tunnel:'+identifier

def arguments(rule,action,identifier=None):
    _,owner=scope(identifier)
    if set(rule)!= {'family','protocol','port','source'}:raise ValueError('Invalid tunnel firewall rule')
    if rule['family'] not in [4,6] or rule['protocol'] not in ['tcp','udp'] or type(rule['port']) is not int or not 1<=rule['port']<=65535:raise ValueError('Invalid tunnel firewall rule')
    args=['iptables' if rule['family']==4 else 'ip6tables','-w','10',action,'INPUT','-p',rule['protocol'],'--dport',str(rule['port'])]
    if rule['source']:
        address=ipaddress.ip_address(rule['source'])
        if address.version!=rule['family']:raise ValueError('Firewall source family differs')
        args+=['-s',str(address)]
    return args+['-m','comment','--comment',owner,'-j','ACCEPT']

def execute(args):
    return subprocess.run(args,capture_output=True,timeout=30).returncode

def exists(rule,identifier=None):
    code=execute(arguments(rule,'-C',identifier))
    if code not in [0,1]:raise ValueError('Tunnel firewall rule check failed')
    return code==0

def change(rule,present,identifier=None):
    if exists(rule,identifier)!=present:
        if execute(arguments(rule,'-I' if present else '-D',identifier)):raise ValueError('Tunnel firewall update failed')
    if exists(rule,identifier)!=present:raise ValueError('Tunnel firewall update could not be verified')

def apply(desired,identifier=None):
    root,_=scope(identifier)
    if not isinstance(desired,list) or len(desired)>64:raise ValueError('Invalid tunnel firewall policy')
    for rule in desired:arguments(rule,'-C',identifier)
    if ROOT.parent.is_symlink() or root.parent.is_symlink() or root.is_symlink():raise ValueError('Unsafe tunnel firewall state directory')
    if identifier is not None:
        root.parent.mkdir(mode=0o700,parents=True,exist_ok=True)
        # The boot hook can write only its own instance directory.  The shared
        # parent was secured during staging and is read-only inside systemd.
        if stat.S_IMODE(root.parent.stat().st_mode)!=0o700:root.parent.chmod(0o700)
    root.mkdir(mode=0o700,parents=True,exist_ok=True)
    root.chmod(0o700)
    with firewall_lock(root):return apply_locked(desired,identifier,root)

def apply_locked(desired,identifier,root):
    state=root/'firewall-state.json'
    if state.is_symlink():raise ValueError('Unsafe tunnel firewall state file')
    previous=json.loads(state.read_text()) if state.exists() else []
    if not isinstance(previous,list) or len(previous)>64:raise ValueError('Invalid previous tunnel firewall policy')
    for rule in previous:arguments(rule,'-C',identifier)
    owned=[];attempted=[]
    try:
        for rule in desired:
            if rule in owned:continue
            present=exists(rule,identifier)
            if not present:attempted.append((rule,False));change(rule,True,identifier)
            if not present or rule in previous:owned.append(rule)
        for rule in previous:
            if rule not in desired:
                present=exists(rule,identifier);attempted.append((rule,present));change(rule,False,identifier)
        temporary=root/('firewall-state-'+secrets.token_hex(12)+'.tmp')
        try:
            descriptor=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
            with os.fdopen(descriptor,'w') as handle:
                json.dump(owned,handle);handle.flush();os.fsync(handle.fileno())
            os.replace(temporary,state)
            if os.name!='nt':
                descriptor=os.open(root,os.O_RDONLY|os.O_DIRECTORY)
                try:os.fsync(descriptor)
                finally:os.close(descriptor)
        finally:temporary.unlink(missing_ok=True)
        return owned
    except Exception as error:
        failures=[]
        for rule,present in reversed(attempted):
            try:change(rule,present,identifier)
            except Exception:failures.append(rule)
        if failures:raise ValueError('Tunnel firewall update failed; recovery incomplete') from error
        raise

if __name__=='__main__':
    if len(sys.argv)>2:raise ValueError('At most one tunnel identifier is permitted')
    identifier=sys.argv[1] if len(sys.argv)==2 else None
    root,_=scope(identifier)
    metadata=json.loads((root/'current'/'metadata.json').read_text())
    apply(metadata['firewallRules'],identifier)
