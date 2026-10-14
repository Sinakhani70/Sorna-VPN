"""Stage and activate a managed Ubuntu GOST service; input arrives over SSH stdin."""
import json
import datetime
import os
import pathlib
import secrets
import subprocess
import sys
import socket
import ssl
import time
import hashlib
from contextlib import contextmanager
from tunnel_config import configurations, protocol_transports
from tunnel_binary import install
from tunnel_firewall import apply as _apply_firewall

ROOT=pathlib.Path('/etc/sorna/tunnel')
UNIT=pathlib.Path('/etc/systemd/system/sorna-tunnel.service')
FIREWALL_HELPER=pathlib.Path('/usr/local/lib/sorna/tunnel_firewall.py')
SERVICE='sorna-tunnel'
INSTANCE=None
CONFIGURED=False

def instance_worker(identifier=None):
    """Fresh module globals per request; never reconfigure the shared agent import."""
    if CONFIGURED:raise ValueError('Create instance workers from the unconfigured module')
    import importlib.util
    spec=importlib.util.spec_from_file_location('sorna_private_tunnel_worker',__file__)
    worker=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(worker)
    worker.ROOT=ROOT;worker.UNIT=UNIT;worker.FIREWALL_HELPER=FIREWALL_HELPER
    worker.configure_instance(identifier)
    return worker

def configure_instance(identifier=None):
    global ROOT,UNIT,SERVICE,INSTANCE,CONFIGURED
    import re
    if CONFIGURED:raise ValueError('Tunnel worker scope is already configured')
    if identifier is not None and (not isinstance(identifier,str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,47}',identifier)):raise ValueError('Invalid tunnel instance identifier')
    root=ROOT if identifier is None else ROOT.parent/'tunnels'/identifier
    if any(path.is_symlink() for path in [ROOT.parent,root.parent,root]):raise ValueError('Unsafe tunnel instance directory')
    unit=UNIT if identifier is None else UNIT.parent/('sorna-tunnel-'+identifier+'.service')
    if unit.is_symlink():raise ValueError('Unsafe tunnel service unit')
    ROOT=root;UNIT=unit;SERVICE=unit.stem;INSTANCE=identifier;CONFIGURED=True

def apply_firewall(rules):
    return _apply_firewall(rules,INSTANCE)

def prepare_root():
    if any(path.is_symlink() for path in [ROOT.parent,ROOT]):raise ValueError('Unsafe tunnel instance directory')
    if INSTANCE is not None:
        ROOT.parent.mkdir(parents=True,exist_ok=True,mode=0o700)
        ROOT.parent.chmod(0o700)
    ROOT.mkdir(parents=True,exist_ok=True,mode=0o700)
    ROOT.chmod(0o700)

def command(args):
    result=subprocess.run(args,capture_output=True,text=True,timeout=60)
    if result.returncode:raise ValueError(f'Tunnel command failed: {args[0]}')
    return result.stdout.strip()

def write(path,text):
    if path.is_symlink():raise ValueError('Unsafe tunnel state file')
    temporary=path.parent/(path.name+'-'+secrets.token_hex(12)+'.tmp')
    try:
        descriptor=os.open(temporary,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
        with os.fdopen(descriptor,'w',encoding='utf-8') as file:
            file.write(text);file.flush();os.fsync(file.fileno())
        os.replace(temporary,path)
        if os.name!='nt':
            descriptor=os.open(path.parent,os.O_RDONLY|os.O_DIRECTORY)
            try:os.fsync(descriptor)
            finally:os.close(descriptor)
    finally:temporary.unlink(missing_ok=True)

STAGED_FILES=('cert.pem','key.pem','ca.pem','gost.json','metadata.json')

def staged_claim(folder):
    receipt=folder/'stage-request.json'
    if receipt.is_symlink() or not receipt.is_file():raise ValueError('Tunnel staging ownership is unavailable')
    record=json.loads(receipt.read_text())
    if not isinstance(record,dict) or record.get('phase') not in ['preparing','ready']:
        raise ValueError('Invalid tunnel staging receipt')
    return record

def verify_staged_files(folder,record):
    if record.get('phase')!='ready' or not isinstance(record.get('files'),dict) or set(record['files'])!=set(STAGED_FILES):
        raise ValueError('Tunnel generation staging is incomplete')
    for name,digest in record['files'].items():
        path=folder/name
        if path.is_symlink() or not path.is_file() or hashlib.sha256(path.read_bytes()).hexdigest()!=digest:
            raise ValueError('Staged tunnel files changed')

def begin_stage(payload,role):
    requested=payload.get('generation')
    if requested is not None:
        if INSTANCE is None:raise ValueError('Repeatable staging requires a named tunnel instance')
        folder=generation_folder(requested)
        digest=hashlib.sha256(json.dumps(payload,sort_keys=True,separators=(',',':')).encode()).hexdigest()
    else:
        folder=ROOT/('generation-'+secrets.token_hex(12));digest=None
    prepare_root()
    if folder.is_symlink():raise ValueError('Unsafe tunnel generation directory')
    if folder.exists():
        if requested is None:raise ValueError('Tunnel generation already exists')
        record=staged_claim(folder)
        if record.get('requestHash')!=digest or record.get('role')!=role:
            raise ValueError('Tunnel generation belongs to a different staging request')
        if record['phase']=='ready':
            verify_staged_files(folder,record)
            return folder,True
        current=ROOT/'current'
        if current.is_symlink() and current.resolve()==folder.resolve():
            raise ValueError('Incomplete tunnel generation is active; inspect recovery')
    else:
        folder.mkdir(mode=0o700)
        if requested is not None:
            write(folder/'stage-request.json',json.dumps({'phase':'preparing','requestHash':digest,'role':role}))
            if os.name!='nt':
                descriptor=os.open(ROOT,os.O_RDONLY|os.O_DIRECTORY)
                try:os.fsync(descriptor)
                finally:os.close(descriptor)
    return folder,False

def stage(payload):
    mode=payload['mode'];side=payload['side']
    if side not in ['entry','exit']:raise ValueError('Invalid tunnel side')
    configs=configurations(mode,payload['entryHost'],payload['exitHost'],payload['relayPort'],payload['ports'],payload.get('targetPorts'),payload.get('protocolTypes'))
    if side=='exit' and payload.get('protocolTypes'):
        installed=json.loads(((ROOT.parent if INSTANCE is None else ROOT.parent.parent)/'xray.json').read_text()).get('inbounds',[])
        targets=payload.get('targetPorts',payload['ports'])
        for tag,protocol in payload['protocolTypes'].items():
            matches=[row for row in installed if row.get('tag')==tag]
            if len(matches)!=1 or matches[0].get('protocol')!=protocol or type(matches[0].get('port')) is not int or matches[0]['port']!=targets[tag]:raise ValueError('Installed tunnel target changed before staging')
            if protocol=='shadowsocks':
                options=matches[0].get('settings',{})
                if options.get('method') not in ['2022-blake3-aes-128-gcm','2022-blake3-aes-256-gcm'] or options.get('network','tcp,udp')!='tcp,udp':raise ValueError('Installed Shadowsocks target does not provide managed TCP/UDP')
    role='server' if side==('exit' if mode=='standard' else 'entry') else 'client'
    credentials=payload['credentials']
    if set(credentials)!= {'certificate','privateKey','ca'} or any(not isinstance(value,str) or len(value)>65536 for value in credentials.values()):raise ValueError('Invalid tunnel credentials')
    folder,ready=begin_stage(payload,role);generation=folder.name
    if ready:return {'generation':generation,'role':role}
    try:
        for field,name in [('certificate','cert.pem'),('privateKey','key.pem'),('ca','ca.pem')]:write(folder/name,credentials[field])
        args=['openssl','verify','-CAfile',str(folder/'ca.pem'),'-purpose','sslserver' if role=='server' else 'sslclient']
        if role=='server':args+=['-verify_hostname','sorna-relay']
        command([*args,str(folder/'cert.pem')]);command(['openssl','x509','-in',str(folder/'cert.pem'),'-checkend','3600','-noout'])
        certificate_key=command(['openssl','x509','-in',str(folder/'cert.pem'),'-pubkey','-noout'])
        private_key=command(['openssl','pkey','-in',str(folder/'key.pem'),'-pubout'])
        if certificate_key!=private_key:raise ValueError('Tunnel certificate and key differ')
        selected=configs[side]
        def paths(value):
            if isinstance(value,dict):
                for key,item in value.items():
                    if key in ['certFile','keyFile','caFile']:value[key]=str(folder/pathlib.PurePosixPath(item).name)
                    else:paths(item)
            elif isinstance(value,list):
                for item in value:paths(item)
        paths(selected);write(folder/'gost.json',json.dumps(selected))
        rules=[]
        if role=='server':
            peer=payload['entryHost'] if side=='exit' else payload['exitHost']
            addresses={row[4][0] for row in socket.getaddrinfo(peer,None,type=socket.SOCK_STREAM)}
            import ipaddress
            for address in sorted(addresses):rules.append({'family':ipaddress.ip_address(address).version,'protocol':'tcp','port':payload['relayPort'],'source':address})
        if side=='entry':
            for protocol,port in payload['ports'].items():
                for transport in protocol_transports(protocol,payload.get('protocolTypes')):
                    rules.append({'family':4,'protocol':transport,'port':port,'source':''})
        write(folder/'metadata.json',json.dumps({'mode':mode,'side':side,'role':role,'relayPort':payload['relayPort'],'ports':payload['ports'],'targetPorts':payload.get('targetPorts',payload['ports']),'protocolTypes':payload.get('protocolTypes',{}),'firewallRules':rules,'relayHost':payload['exitHost'] if mode=='standard' else payload['entryHost']}))
        install()
        if payload.get('generation') is not None:
            record=staged_claim(folder)
            record.update(phase='ready',files={name:hashlib.sha256((folder/name).read_bytes()).hexdigest() for name in STAGED_FILES})
            write(folder/'stage-request.json',json.dumps(record))
        return {'generation':generation,'role':role}
    except Exception:
        if payload.get('generation') is not None:raise
        for file in folder.iterdir():file.unlink()
        folder.rmdir();raise

def point_generation(target):
    pending=ROOT/'current.tmp';pending.unlink(missing_ok=True);pending.symlink_to(target,target_is_directory=True);pending.replace(ROOT/'current')

def health():
    folder=ROOT/'current';metadata=json.loads((folder/'metadata.json').read_text())
    command(['systemctl','is-active','--quiet',SERVICE])
    required=[]
    if metadata['role']=='server':required.append(('tcp',metadata['relayPort']))
    if metadata['side']=='entry':required.extend((transport,port) for protocol,port in metadata['ports'].items() for transport in protocol_transports(protocol,metadata.get('protocolTypes')))
    deadline=time.monotonic()+10
    while True:
        listening={}
        for transport in {'tcp','udp'}:
            listening[transport]={line.split()[3].rsplit(':',1)[-1] for line in command(['ss','-H','-ltn' if transport=='tcp' else '-lun']).splitlines() if len(line.split())>3}
        if all(str(port) in listening[transport] for transport,port in required):break
        if time.monotonic()>=deadline:raise ValueError('Tunnel listening ports are not ready')
        time.sleep(.2)
    if metadata['role']=='client':
        context=ssl.create_default_context(cafile=str(folder/'ca.pem'))
        context.load_cert_chain(str(folder/'cert.pem'),str(folder/'key.pem'))
        # TLS 1.2 completes mutual certificate verification within the handshake.
        context.minimum_version=ssl.TLSVersion.TLSv1_2;context.maximum_version=ssl.TLSVersion.TLSv1_2
        with socket.create_connection((metadata['relayHost'],metadata['relayPort']),timeout=5) as connection:
            with context.wrap_socket(connection,server_hostname='sorna-relay') as secured:
                if not secured.getpeercert():raise ValueError('Relay TLS identity was not verified')
    return {'success':True,'serviceActive':True,'listenersVerified':True,'peerTlsVerified':metadata['role']=='client','mode':metadata['mode'],'side':metadata['side'],'generation':folder.resolve().name}

def generation_folder(generation):
    if not isinstance(generation,str) or not generation.startswith('generation-') or len(generation)!=35 or any(c not in '0123456789abcdef' for c in generation[11:]):raise ValueError('Invalid tunnel generation')
    return ROOT/generation

def inspect_generation(generation):
    folder=generation_folder(generation)
    current=ROOT/'current'
    if not current.is_symlink() or os.readlink(current)!=generation:raise ValueError('The installed tunnel generation has changed')
    if not (folder/'gost.json').is_file() or not UNIT.is_file() or 'Description=Sorna encrypted TCP/UDP tunnel' not in UNIT.read_text():raise ValueError('The managed tunnel configuration or service is missing')
    metadata=json.loads((folder/'metadata.json').read_text())
    return {'success':True,'generation':generation,'mode':metadata['mode'],'side':metadata['side']}

def restart(generation):
    inspect_generation(generation)
    command(['systemctl','restart',SERVICE])
    return health()

def removal_service_state(action):
    result=subprocess.run(['systemctl',action,'--quiet',SERVICE],capture_output=True,timeout=30)
    if result.returncode not in [0,1,3,4]:raise ValueError('Tunnel service state could not be checked')
    return result.returncode==0

def save_removal_snapshot(folder,snapshot):
    target=folder/'removal.json';temporary=folder/'removal.json.next'
    with temporary.open('w',encoding='utf-8') as handle:
        os.chmod(temporary,0o600);json.dump(snapshot,handle);handle.flush();os.fsync(handle.fileno())
    os.replace(temporary,target)
    if os.name!='nt':
        descriptor=os.open(str(folder),os.O_RDONLY)
        try:os.fsync(descriptor)
        finally:os.close(descriptor)

def restore_removed(generation):
    folder=generation_folder(generation);snapshot_path=folder/'removal.json'
    if not snapshot_path.is_file():
        identity=inspect_generation(generation)
        return dict(identity,restored=True)
    snapshot=json.loads(snapshot_path.read_text())
    if set(snapshot)!={'generation','unit','active','enabled','firewallRules','phase'} or snapshot['phase'] not in ['prepared','removed','restored'] or snapshot['generation']!=generation or not isinstance(snapshot['unit'],str) or 'Description=Sorna encrypted TCP/UDP tunnel' not in snapshot['unit'] or type(snapshot['active']) is not bool or type(snapshot['enabled']) is not bool or not isinstance(snapshot['firewallRules'],list):raise ValueError('Invalid tunnel removal recovery snapshot')
    current=ROOT/'current'
    if current.is_symlink():
        if os.readlink(current)!=generation:raise ValueError('A newer tunnel generation is active; removal recovery rejected')
    elif current.exists():raise ValueError('Tunnel current path is unmanaged')
    if UNIT.exists() and UNIT.read_text()!=snapshot['unit']:raise ValueError('Tunnel service changed; removal recovery rejected')
    write(UNIT,snapshot['unit']);point_generation(generation)
    apply_firewall(snapshot['firewallRules'])
    command(['systemctl','daemon-reload'])
    command(['systemctl','enable' if snapshot['enabled'] else 'disable',SERVICE])
    command(['systemctl','restart' if snapshot['active'] else 'stop',SERVICE])
    if removal_service_state('is-active')!=snapshot['active'] or removal_service_state('is-enabled')!=snapshot['enabled']:raise ValueError('Tunnel removal recovery could not be verified')
    if snapshot['active']:health()
    save_removal_snapshot(folder,dict(snapshot,phase='restored'))
    return {'success':True,'generation':generation,'restored':True}

def remove_generation(generation):
    # Retain the root-only generation and its keys for coordinated recovery.
    folder=generation_folder(generation);current=ROOT/'current'
    if not current.is_symlink() and not current.exists() and not UNIT.exists() and (folder/'removal.json').is_file():
        if removal_service_state('is-active') or removal_service_state('is-enabled'):raise ValueError('Removed tunnel still active or enabled')
        apply_firewall([])
        return {'success':True,'generation':generation,'removed':True}
    if (folder/'removal.json').is_file():
        pending=json.loads((folder/'removal.json').read_text())
        if pending.get('phase')!='restored':restore_removed(generation)
    inspect_generation(generation)
    snapshot={'generation':generation,'unit':UNIT.read_text(),'active':removal_service_state('is-active'),'enabled':removal_service_state('is-enabled'),'firewallRules':json.loads((folder/'metadata.json').read_text()).get('firewallRules',[]),'phase':'prepared'}
    save_removal_snapshot(folder,snapshot)
    try:
        command(['systemctl','stop',SERVICE]);command(['systemctl','disable',SERVICE])
        if removal_service_state('is-active') or removal_service_state('is-enabled'):raise ValueError('Tunnel stop could not be verified')
        apply_firewall([])
        current.unlink();UNIT.unlink();command(['systemctl','daemon-reload'])
        if removal_service_state('is-active') or removal_service_state('is-enabled'):raise ValueError('Tunnel removal could not be verified')
        save_removal_snapshot(folder,dict(snapshot,phase='removed'))
        return {'success':True,'generation':generation,'removed':True}
    except Exception as failure:
        try:restore_removed(generation)
        except Exception as recovery:raise ValueError('Tunnel removal failed; local recovery is incomplete') from recovery
        raise failure

def removed_status(generation):
    folder=generation_folder(generation);current=ROOT/'current'
    if current.exists() or current.is_symlink() or UNIT.exists() or not (folder/'removal.json').is_file():raise ValueError('Tunnel has not been removed')
    if removal_service_state('is-active') or removal_service_state('is-enabled'):raise ValueError('Tunnel service is still active or enabled')
    state=ROOT/'firewall-state.json'
    if state.exists() and json.loads(state.read_text()):raise ValueError('Tunnel firewall rules are still registered')
    return {'success':True,'removed':True,'generation':generation}

def renewal_info(generation):
    identity=inspect_generation(generation)
    folder=generation_folder(generation)
    metadata=json.loads((folder/'metadata.json').read_text())
    expires=command(['openssl','x509','-in',str(folder/'cert.pem'),'-enddate','-noout'])
    if not expires.startswith('notAfter='):raise ValueError('Tunnel certificate expiry could not be read')
    expiry=datetime.datetime.strptime(expires[len('notAfter='):],'%b %d %H:%M:%S %Y GMT').replace(tzinfo=datetime.timezone.utc)
    return {**identity,'relayPort':metadata['relayPort'],'ports':metadata['ports'],'targetPorts':metadata.get('targetPorts',metadata['ports']),'protocolTypes':metadata.get('protocolTypes',{}),'expiresAt':expiry.isoformat(),'expiresInSeconds':(expiry-datetime.datetime.now(datetime.timezone.utc)).total_seconds()}

def restore(generation):
    folder=generation_folder(generation)
    snapshot_path=folder/'activation.json'
    if not snapshot_path.is_file():
        current=ROOT/'current'
        if current.is_symlink() and os.readlink(current)==generation:raise ValueError('Active tunnel generation has no recovery snapshot')
        return {'success':True}
    snapshot=json.loads(snapshot_path.read_text())
    current=ROOT/'current'
    if current.exists() and not current.is_symlink():raise ValueError('Tunnel current path is unmanaged')
    active_generation=os.readlink(current) if current.is_symlink() else None
    if active_generation not in [generation,snapshot['previous']]:raise ValueError('A newer tunnel generation is active; stale recovery was rejected')
    apply_firewall(snapshot.get('firewallRules',[]))
    if snapshot['unit'] is None and not UNIT.exists() and not (ROOT/'current').exists() and not (ROOT/'current').is_symlink():return {'success':True}
    command(['systemctl','stop',SERVICE])
    if not snapshot['enabled']:command(['systemctl','disable',SERVICE])
    if snapshot['previous'] is None:(ROOT/'current').unlink(missing_ok=True)
    else:point_generation(snapshot['previous'])
    if snapshot['unit'] is None:UNIT.unlink(missing_ok=True)
    else:write(UNIT,snapshot['unit'])
    command(['systemctl','daemon-reload'])
    if snapshot['active']:
        command(['systemctl','restart',SERVICE]);command(['systemctl','is-active','--quiet',SERVICE])
    if snapshot['enabled']:command(['systemctl','enable',SERVICE])
    return {'success':True}

def activate(generation,expected_previous=None):
    folder=generation_folder(generation)
    repeatable=(folder/'stage-request.json').exists() or (folder/'stage-request.json').is_symlink()
    if repeatable:verify_staged_files(folder,staged_claim(folder))
    if not (folder/'gost.json').is_file():raise ValueError('Tunnel generation was not staged')
    current=ROOT/'current';previous=os.readlink(current) if current.is_symlink() else None
    completion=folder/'activation-ready.json'
    if repeatable and previous==generation:
        if completion.is_symlink() or not completion.is_file():raise ValueError('Tunnel activation requires recovery before retry')
        record=json.loads(completion.read_text());snapshot=folder/'activation.json'
        if snapshot.is_symlink() or not snapshot.is_file():raise ValueError('Tunnel activation recovery snapshot is unavailable')
        saved=json.loads(snapshot.read_text())
        if record.get('generation')!=generation or record.get('previous')!=saved.get('previous') or expected_previous is not None and expected_previous!=record.get('previous'):
            raise ValueError('Tunnel activation request changed')
        if UNIT.is_symlink() or not UNIT.is_file() or hashlib.sha256(UNIT.read_bytes()).hexdigest()!=record.get('unitHash'):
            raise ValueError('Activated tunnel unit changed')
        if not removal_service_state('is-enabled'):raise ValueError('Activated tunnel is not enabled')
        health()
        return {'success':True,'previousGeneration':record['previous'],'generation':generation}
    if expected_previous is not None and previous!=expected_previous:raise ValueError('Tunnel generation changed before activation; renewal was rejected')
    if current.exists() and not current.is_symlink():raise ValueError('Tunnel current path is unmanaged')
    previous_unit=UNIT.read_text() if UNIT.exists() else None
    if previous_unit is not None and 'Description=Sorna encrypted TCP/UDP tunnel' not in previous_unit:raise ValueError('Tunnel service unit is unmanaged')
    def state(action):
        result=subprocess.run(['systemctl',action,'--quiet',SERVICE],capture_output=True,timeout=30)
        if result.returncode not in [0,1,3,4]:raise ValueError('Previous tunnel service state could not be checked')
        return result.returncode==0
    was_active=state('is-active');was_enabled=state('is-enabled');enable_attempted=False
    if previous==generation:raise ValueError('Tunnel generation is already current')
    firewall_state=ROOT/'firewall-state.json';previous_rules=json.loads(firewall_state.read_text()) if firewall_state.exists() else []
    if repeatable:
        if completion.is_symlink():raise ValueError('Unsafe tunnel activation receipt')
        completion.unlink(missing_ok=True)
    write(folder/'activation.json',json.dumps({'previous':previous,'unit':previous_unit,'active':was_active,'enabled':was_enabled,'firewallRules':previous_rules}))
    unit='[Unit]\nDescription=Sorna encrypted TCP/UDP tunnel\nAfter=network-online.target\nWants=network-online.target\nStartLimitIntervalSec=0\n[Service]\nExecStart=/usr/local/bin/sorna-gost -C /etc/sorna/tunnel/current/gost.json\nRestart=always\nRestartSec=3\nNoNewPrivileges=true\nPrivateTmp=true\nProtectSystem=strict\nProtectHome=true\nRestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX AF_NETLINK\nReadWritePaths=/etc/sorna/tunnel\n[Install]\nWantedBy=multi-user.target\n'
    unit=unit.replace('/etc/sorna/tunnel',str(ROOT))
    firewall_argument='' if INSTANCE is None else ' '+INSTANCE
    try:
        metadata=json.loads((folder/'metadata.json').read_text());apply_firewall(metadata['firewallRules'])
        point_generation(generation);write(UNIT,unit.replace('ExecStart=','ExecStartPre=/usr/bin/python3 '+str(FIREWALL_HELPER)+firewall_argument+'\nExecStart='));command(['systemctl','daemon-reload']);command(['systemctl','restart',SERVICE]);command(['systemctl','is-active','--quiet',SERVICE])
        enable_attempted=True;command(['systemctl','enable',SERVICE])
        if repeatable:write(completion,json.dumps({'generation':generation,'previous':previous,'unitHash':hashlib.sha256(UNIT.read_bytes()).hexdigest()}))
    except Exception as error:
        try:
            apply_firewall(previous_rules)
            if enable_attempted and not was_enabled:command(['systemctl','disable',SERVICE])
            if previous is not None:point_generation(previous)
            else:current.unlink(missing_ok=True)
            if previous_unit is not None:write(UNIT,previous_unit)
            else:UNIT.unlink(missing_ok=True)
            command(['systemctl','daemon-reload'])
            command(['systemctl','restart' if previous is not None and was_active else 'stop',SERVICE])
            if previous is not None and was_active:command(['systemctl','is-active','--quiet',SERVICE])
        except Exception as recovery:raise ValueError('Tunnel activation failed; recovery incomplete') from recovery
        raise error
    return {'success':True,'previousGeneration':previous,'generation':generation}

@contextmanager
def operation_lock():
    import fcntl
    path=ROOT/'operation.lock'
    if ROOT.parent.is_symlink() or ROOT.is_symlink() or path.is_symlink():raise ValueError('Unsafe tunnel operation lock')
    descriptor=os.open(path,os.O_RDWR|os.O_CREAT|getattr(os,'O_NOFOLLOW',0),0o600)
    with os.fdopen(descriptor,'a+b') as handle:
        os.fchmod(handle.fileno(),0o600)
        deadline=time.monotonic()+30
        while True:
            try:fcntl.flock(handle.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB);break
            except BlockingIOError:
                if time.monotonic()>=deadline:raise ValueError('Another tunnel operation is still running')
                time.sleep(.1)
        try:yield
        finally:fcntl.flock(handle.fileno(),fcntl.LOCK_UN)

def dispatch(payload):
    if payload['operation']=='removal-status':return removed_status(payload['generation'])
    if payload['operation']=='remove':return remove_generation(payload['generation'])
    if payload['operation']=='restore-removed':return restore_removed(payload['generation'])
    if payload['operation']=='stage':return stage(payload)
    if payload['operation']=='activate':return activate(payload['generation'],payload.get('expectedPrevious'))
    if payload['operation']=='restore':return restore(payload['generation'])
    if payload['operation']=='health':return health()
    if payload['operation']=='inspect':return inspect_generation(payload['generation'])
    if payload['operation']=='restart':return restart(payload['generation'])
    if payload['operation']=='renewal-info':return renewal_info(payload['generation'])
    raise ValueError('Unsupported tunnel deployment operation')

if __name__=='__main__':
    try:
        if os.geteuid()!=0:raise ValueError('Root or passwordless sudo is required')
        payload=json.load(sys.stdin)
        configure_instance(payload.get('instanceId'))
        if payload['operation']=='stage':prepare_root()
        with operation_lock():result=dispatch(payload)
        print(json.dumps({'result':result}))
    except Exception as error:print(json.dumps({'error':str(error)}));sys.exit(1)

