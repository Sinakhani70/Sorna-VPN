"""Ubuntu provisioning entry point. Receives JSON through SSH stdin; emits JSON task events."""
import base64
import time
import hashlib
import gzip
import io
import ipaddress
import json
import os
import pathlib
import platform
import re
import secrets
import shutil
import socket
import tarfile
import subprocess
import sys
import tempfile
import urllib.request
import zipfile
from urllib.parse import urlsplit
from contextlib import contextmanager

ROOT = pathlib.Path('/etc/sorna')
WORKSPACE = pathlib.Path('/root/sorna vpn')
VERSION = 'v26.3.27'
HYSTERIA_VERSION='app/v2.13.0'
HYSTERIA_SHA256={'x86_64':'907ba8c9693edb104b20582681fb7dc15639d5b64a9cbb616a7b539190a86691','aarch64':'a68a61a84452ca250ce0368202521965ca9cc9d801a404f1dc9008ac6cf677a7'}
XRAY_SHA256 = {'x86_64':'23cd9af937744d97776ee35ecad4972cf4b2109d1e0fe6be9930467608f7c8ae', 'aarch64':'4d30283ae614e3057f730f67cd088a42be6fdf91f8639d82cb69e48cde80413c'}
DNSPROXY_SHA256={'x86_64':'17ac43f76ebfcedf547c663f6f31aa70e68b8eb6fc41d2fc37d3bfe21a2ced66','aarch64':'eda840d39da0c2777ea2431d3d73407e813e3fc0e411bfe256a9fb4b97d08247'}
current = 'preflight'
_progress_enabled=False
_progress=None
_job_status=None

SUPPORTED_PROTOCOLS=frozenset({'vless-reality','vless-ws-tls','trojan-tls','wireguard','ssh-direct','ssh-tls','shadowsocks-2022','hysteria2'})

def protocol_assignment(value,draft=False):
    selected=value.get('selectedProtocolIds')
    ports=value.get('ports')
    panel=value.get('webPanel',{}) if draft else value
    if not isinstance(selected,list) or not selected or any(not isinstance(item,str) or item not in SUPPORTED_PROTOCOLS for item in selected) or len(set(selected))!=len(selected):raise ValueError('Invalid protocol selection')
    expected=set(selected)|({'ssh-direct'} if 'ssh-tls' in selected else set())
    if not isinstance(ports,dict) or set(ports)!=expected or any(type(port) is not int or not 1<=port<=65535 for port in ports.values()):raise ValueError('Invalid protocol port assignments')
    panel_port=panel.get('port' if draft else 'panelPort')
    panel_tls=panel.get('enableTls' if draft else 'panelTls')
    domain=panel.get('domain')
    if not isinstance(domain,str) or len(domain)>253 or type(panel_port) is not int or not 1024<=panel_port<=65535 or type(panel_tls) is not bool:raise ValueError('Invalid installed panel assignment')
    if len(set(ports.values())|{panel_port})!=len(ports)+1 or any(port in [8091,8093] for port in [panel_port,*ports.values()]):raise ValueError('Conflicting or reserved protocol ports')
    return {'selectedProtocolIds':sorted(selected),'ports':dict(sorted(ports.items())),'domain':domain,'panelPort':panel_port,'panelTls':panel_tls}

def protocol_addition_plan(previous,draft):
    old=protocol_assignment(previous);new=protocol_assignment(draft,True)
    if not set(old['selectedProtocolIds'])<=set(new['selectedProtocolIds']):raise ValueError('Removing installed protocols requires a migration')
    if any(new['ports'].get(name)!=port for name,port in old['ports'].items()):raise ValueError('Changing installed protocol ports requires a migration')
    if any(old[field]!=new[field] for field in ['domain','panelPort','panelTls']):raise ValueError('Changing panel domain, port or TLS requires a migration')
    return {'oldAssignments':old,'newAssignments':new,'addedProtocols':sorted(set(new['selectedProtocolIds'])-set(old['selectedProtocolIds']))}

def protocol_addition_state(previous,draft,pending=None):
    """Resume only the recorded upgrade, before or after its settings commit."""
    if pending is None:
        plan=protocol_addition_plan(previous,draft)
        return {'version':1,**plan} if plan['addedProtocols'] else None
    if not isinstance(pending,dict) or set(pending)!={'version','oldAssignments','newAssignments','addedProtocols'} or type(pending.get('version')) is not int or pending['version']!=1:raise ValueError('Invalid pending protocol addition')
    old=pending['oldAssignments'];new=pending['newAssignments']
    if not isinstance(new,dict):raise ValueError('Invalid pending protocol assignments')
    requested={'selectedProtocolIds':new.get('selectedProtocolIds'),'ports':new.get('ports'),'webPanel':{'domain':new.get('domain'),'port':new.get('panelPort'),'enableTls':new.get('panelTls')}}
    if not isinstance(old,dict):raise ValueError('Invalid prior protocol assignments')
    plan=protocol_addition_plan(old,requested)
    if not plan['addedProtocols'] or pending!={'version':1,**plan}:raise ValueError('Pending protocol addition does not match its assignments')
    if protocol_assignment(previous) not in [plan['oldAssignments'],plan['newAssignments']]:raise ValueError('Newer installed assignments prevent protocol addition recovery')
    if protocol_assignment(draft,True)!=plan['newAssignments']:raise ValueError('Resume the recorded protocol addition before starting another installation')
    return json.loads(json.dumps(pending))

@contextmanager
def installation_exclusive(timeout=30):
    if type(timeout) not in (int,float) or not 0<=timeout<=300:raise ValueError('Invalid installation lock timeout')
    if ROOT.is_symlink():raise RuntimeError('Installation state directory must not be a symlink')
    path=ROOT/'installation-access.lock'
    if path.is_symlink():raise RuntimeError('Installation lock must not be a symlink')
    descriptor=os.open(path,os.O_RDWR|os.O_CREAT|getattr(os,'O_NOFOLLOW',0),0o600)
    with os.fdopen(descriptor,'a+b') as handle:
        os.fchmod(handle.fileno(),0o600) if hasattr(os,'fchmod') else os.chmod(path,0o600)
        if os.name!='nt':
            import fcntl
            deadline=time.monotonic()+timeout
            while True:
                try:
                    fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
                    break
                except BlockingIOError as error:
                    remaining=deadline-time.monotonic()
                    if remaining<=0:raise RuntimeError('Another installation or panel operation is active; retry before changing server state') from error
                    time.sleep(min(0.1,remaining))
        yield

def validate_installed_assignments(d):
    if (ROOT/'settings.json').exists():
        previous=json.loads((ROOT/'settings.json').read_text())
        pending=ROOT/'protocol-additions.json'
        return protocol_addition_state(previous,d,json.loads(pending.read_text()) if pending.exists() else None)
    if (ROOT/'protocol-additions.json').exists():raise ValueError('Pending protocol addition has no installed settings')
    return None

def reserve_protocol_addition(d):
    record=validate_installed_assignments(d)
    if record is None:return
    marker=ROOT/'protocol-additions.json'
    if marker.exists():return record
    added=set(record['addedProtocols'])
    config=json.loads((ROOT/'xray.json').read_text()) if (ROOT/'xray.json').exists() else {'inbounds':[]}
    disabled=json.loads((ROOT/'disabled-inbounds.json').read_text()) if (ROOT/'disabled-inbounds.json').exists() else []
    settings=json.loads((ROOT/'settings.json').read_text())
    registry=settings.get('customXrayInbounds',{})
    if not isinstance(config.get('inbounds'),list) or not isinstance(disabled,list) or not isinstance(registry,dict):raise ValueError('Invalid installed inbound ownership')
    if any(not isinstance(row,dict) for row in config['inbounds']+disabled):raise ValueError('Invalid installed inbound inventory')
    occupied={row.get('tag') for row in config['inbounds']+disabled}|set(registry)
    if occupied&added:raise ValueError('A new protocol tag is already owned by an installed inbound')
    new_ports={name:port for name,port in record['newAssignments']['ports'].items() if name not in record['oldAssignments']['ports']}
    if new_ports:check_installation_ports(new_ports)
    # The marker is durable before services or package state are changed.
    temporary=ROOT/'protocol-additions.json.sorna-tmp'
    with temporary.open('w') as handle:
        os.chmod(temporary,0o600);json.dump(record,handle);handle.flush();os.fsync(handle.fileno())
    os.replace(temporary,marker)
    if os.name!='nt':
        descriptor=os.open(ROOT,os.O_RDONLY|os.O_DIRECTORY)
        try:os.fsync(descriptor)
        finally:os.close(descriptor)
    return record

def merge_added_xray_inbounds(existing,generated,added,disabled=None,custom_registry=None,resuming=False):
    """Preserve the installed engine; add only explicitly reserved built-in tags."""
    if not isinstance(existing,dict) or not isinstance(existing.get('inbounds'),list) or not isinstance(generated,dict) or not isinstance(generated.get('inbounds'),list):raise ValueError('Invalid Xray configuration')
    if disabled is None:disabled=[]
    if custom_registry is None:custom_registry={}
    if not isinstance(disabled,list) or not isinstance(custom_registry,dict):raise ValueError('Invalid installed inbound ownership')
    inventory=existing['inbounds']+disabled
    if any(not isinstance(row,dict) or not isinstance(row.get('tag'),str) for row in inventory):raise ValueError('Invalid installed inbound inventory')
    tags=[row['tag'] for row in inventory]
    if len(tags)!=len(set(tags)):raise ValueError('Duplicate installed inbound tags')
    additions=set(added)&{name for name in SUPPORTED_PROTOCOLS if name.startswith(('vless','trojan','shadowsocks'))}
    definitions={row['tag']:row for row in generated['inbounds']}
    if not additions<=set(definitions):raise ValueError('Missing generated inbound definition')
    result=json.loads(json.dumps(existing))
    for tag in sorted(additions):
        if tag in custom_registry:raise ValueError('A custom inbound owns the new protocol tag')
        current_inbound=next((row for row in inventory if row['tag']==tag),None)
        if current_inbound is not None:
            comparable=json.loads(json.dumps(current_inbound));expected=json.loads(json.dumps(definitions[tag]))
            # apply_clients may have completed before interruption. Keep those
            # managed users while still checking every listener/security field.
            comparable.get('settings',{}).pop('clients',None);expected.get('settings',{}).pop('clients',None)
            if not resuming or tag in {row['tag'] for row in disabled} or comparable!=expected:raise ValueError('Existing inbound conflicts with the protocol addition')
            continue
        result['inbounds'].append(json.loads(json.dumps(definitions[tag])))
    return result

def recover_pending_installation_state(control_plane_source):
    markers=['wireguard-rotation.json','wireguard-peer-change.json','wireguard-service-change.json','routing-change.json','country-routing-change.json','dns-change.json','ssh-daemon-change.json','xray-inbound-change.json','hysteria-account-change.json','hysteria-service-change.json']
    if not any((ROOT/name).exists() for name in markers):return
    write('/usr/local/lib/sorna/control_plane.py',control_plane_source,0o700)
    run(['python3','/usr/local/lib/sorna/control_plane.py','recover-wireguard'])

def emit(task, title, status, message=None):
    event = {'id': task, 'title': title, 'status': status}
    if message:
        event['message'] = message
    if _progress is not None:
        _progress.update(stage=task,status=status,updatedAt=time.time())
        sequence=_progress.get('sequence',0)+1
        _progress['sequence']=sequence
        _progress['events']=(_progress.get('events',[])+[{'sequence':sequence,'stage':task,'status':status}])[-64:]
        for destination in [WORKSPACE/'provision-status.json']+([_job_status] if _job_status else []):
            temporary=destination.with_name(destination.name+'.next')
            if destination.is_symlink() or temporary.is_symlink():raise RuntimeError('Unsafe provisioning status path')
            with temporary.open('w') as handle:
                os.chmod(handle.name,0o600)
                json.dump(_progress,handle);handle.flush();os.fsync(handle.fileno())
            temporary.replace(destination)
    try:print(json.dumps(event), flush=True)
    except BrokenPipeError:sys.stdout=open(os.devnull,'w')

@contextmanager
def provisioning_progress():
    global _progress,_job_status
    if WORKSPACE.is_symlink():raise RuntimeError('Unsafe provisioning workspace')
    WORKSPACE.mkdir(mode=0o700,parents=True,exist_ok=True);WORKSPACE.chmod(0o700)
    run_id=os.environ.get('SORNA_PROVISION_RUN_ID') or secrets.token_hex(16)
    input_digest=os.environ.get('SORNA_PROVISION_INPUT_SHA256')
    if not re.fullmatch(r'[0-9a-f]{32}',run_id) or input_digest is not None and not re.fullmatch(r'[0-9a-f]{64}',input_digest):raise ValueError('Invalid provisioning job identity')
    job_dir=os.environ.get('SORNA_PROVISION_JOB_DIR')
    if job_dir:
        if not input_digest:raise ValueError('Missing provisioning input identity')
        expected=WORKSPACE/'provisioning-jobs'/run_id
        if pathlib.Path(job_dir)!=expected or expected.is_symlink() or expected.parent.is_symlink() or not expected.is_dir():raise ValueError('Invalid provisioning job directory')
        _job_status=expected/'status.json'
    _progress={'runId':run_id,'pid':os.getpid(),'startedAt':time.time(),'sourceSha256':hashlib.sha256(pathlib.Path(__file__).read_bytes()).hexdigest(),'overallStatus':'running'}
    if input_digest:_progress['inputSha256']=input_digest
    try:
        emit('provisioning','Server provisioning','running')
        yield
        _progress['overallStatus']='completed'
        emit('provisioning','Server provisioning','completed')
    except BaseException:
        _progress['overallStatus']='failed'
        _progress['failedStage']=current
        emit(current,'Provisioning stopped','failed')
        raise
    finally:_progress=None;_job_status=None

def run(args, timeout=900, input=None):
    result = subprocess.run(args, input=input, text=True, capture_output=True, timeout=timeout,
                            env={**os.environ, 'DEBIAN_FRONTEND': 'noninteractive', 'NEEDRESTART_MODE': 'l', 'XRAY_LOCATION_ASSET': str(ROOT)})
    if result.returncode:
        # Never send subprocess output containing configuration, keys or passwords to the UI.
        raise RuntimeError(f'{args[0]} failed with exit code {result.returncode}; inspect server journal')
    return result.stdout.strip()

def write(path, content, mode=0o600):
    p = pathlib.Path(path)
    p.parent.mkdir(parents=True, exist_ok=True)
    if p.exists():
        backup = ROOT / 'backups' / hashlib.sha256(str(p).encode()).hexdigest() / p.name
        backup.parent.mkdir(parents=True, exist_ok=True)
        if not backup.exists():
            shutil.copy2(p, backup)
    tmp = p.with_suffix(p.suffix + '.sorna-tmp')
    tmp.write_text(content)
    tmp.chmod(mode)
    tmp.replace(p)

def step(task, title, action):
    global current
    current = task
    emit(task, title, 'running')
    action()
    emit(task, title, 'completed')

def download(url):
    if not any(url.startswith(prefix) for prefix in ['https://github.com/XTLS/Xray-core/','https://github.com/AdguardTeam/dnsproxy/','https://github.com/HyNetworks/hysteria/']):
        raise ValueError('Untrusted artifact URL')
    with urllib.request.urlopen(urllib.request.Request(url, headers={'User-Agent':'Sorna-Installer'}), timeout=120) as r:
        data = r.read(100 * 1024 * 1024 + 1)
    if len(data) > 100 * 1024 * 1024:
        raise ValueError('Artifact too large')
    return data

def hysteria_artifact(artifacts=None):
    machine=platform.machine()
    arch={'x86_64':'amd64','aarch64':'arm64'}.get(machine)
    if not arch:raise RuntimeError('Unsupported Hysteria architecture')
    encoded=(artifacts or {}).get(machine)
    if encoded is not None:
        compressed=False
        if isinstance(encoded,dict):
            if set(encoded)!={'encoding','data'} or encoded['encoding']!='gzip-base64':raise ValueError('Invalid bundled Hysteria encoding')
            encoded=encoded['data'];compressed=True
        if not isinstance(encoded,str) or len(encoded)>140*1024*1024:raise ValueError('Invalid bundled Hysteria artifact')
        try:binary=base64.b64decode(encoded,validate=True)
        except ValueError as failure:raise ValueError('Invalid bundled Hysteria encoding') from failure
        if compressed:
            with gzip.GzipFile(fileobj=io.BytesIO(binary)) as stream:binary=stream.read(100*1024*1024+1)
            if len(binary)>100*1024*1024:raise ValueError('Oversized bundled Hysteria artifact')
    else:binary=download(f'https://github.com/HyNetworks/hysteria/releases/download/{HYSTERIA_VERSION}/hysteria-linux-{arch}')
    if hashlib.sha256(binary).hexdigest()!=HYSTERIA_SHA256[machine]:raise RuntimeError('Hysteria SHA256 verification failed')
    return binary

def fetch_hysteria(artifacts=None):
    binary=hysteria_artifact(artifacts)
    destination=pathlib.Path('/usr/local/bin/sorna-hysteria')
    temporary=destination.with_suffix('.sorna-tmp')
    try:
        temporary.write_bytes(binary);temporary.chmod(0o755)
        run([str(temporary),'version'])
        temporary.replace(destination)
    finally:temporary.unlink(missing_ok=True)

def configure_hysteria(d):
    domain=d['webPanel']['domain']
    if not re.fullmatch(r'(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}',domain):raise ValueError('Hysteria requires a managed TLS domain')
    secret_file=ROOT/'hysteria-stats.key'
    if not secret_file.exists():write(secret_file,secrets.token_urlsafe(32))
    secret=secret_file.read_text().strip()
    if len(secret)<24:raise ValueError('Invalid Hysteria statistics secret')
    clients=json.loads((ROOT/'clients.json').read_text()) if (ROOT/'clients.json').exists() else []
    users={row['id']:row['trojanPassword'] for row in clients if row.get('status')=='ACTIVE' and 'hysteria2' in row.get('protocolIds',[])}
    config={'listen':':'+str(d['ports']['hysteria2']),'tls':{'cert':f'/etc/letsencrypt/live/{domain}/fullchain.pem','key':f'/etc/letsencrypt/live/{domain}/privkey.pem'},'auth':({'type':'userpass','userpass':users} if users else {'type':'command','command':'/usr/bin/false'}),'trafficStats':{'listen':'127.0.0.1:8093','secret':secret}}
    target=ROOT/'hysteria.json'
    previous=target.read_bytes() if target.exists() else None
    write(target,json.dumps(config))
    disabled=json.loads((ROOT/'settings.json').read_text()).get('disabledProtocolIds',[]) if (ROOT/'settings.json').exists() else []
    try:unit('sorna-hysteria','/usr/local/bin/sorna-hysteria server --config /etc/sorna/hysteria.json','Sorna Hysteria2',enabled='hysteria2' not in disabled)
    except Exception:
        if previous is None:
            run(['systemctl','disable','--now','sorna-hysteria']);target.unlink(missing_ok=True)
        else:
            candidate=ROOT/('hysteria-restore-'+secrets.token_hex(8)+'.json')
            try:
                with candidate.open('xb') as handle:
                    os.fchmod(handle.fileno(),0o600);handle.write(previous);handle.flush();os.fsync(handle.fileno())
                os.replace(candidate,target)
            finally:candidate.unlink(missing_ok=True)
            if 'hysteria2' in disabled:run(['systemctl','disable','--now','sorna-hysteria'])
            else:
                run(['systemctl','restart','sorna-hysteria']);run(['systemctl','is-active','--quiet','sorna-hysteria'])
        raise

def fetch_xray():
    arch = {'x86_64':'64', 'aarch64':'arm64-v8a'}[platform.machine()]
    name = f'Xray-linux-{arch}.zip'
    url = f'https://github.com/XTLS/Xray-core/releases/download/{VERSION}/{name}'
    binary = download(url)
    if hashlib.sha256(binary).hexdigest() != XRAY_SHA256[platform.machine()]:
        raise RuntimeError('Xray SHA256 verification failed')
    staged={};previous={};activated=[]
    def stage(destination,data,mode):
        candidate=destination.with_name('.'+destination.name+'.sorna-'+secrets.token_hex(8))
        try:
            with candidate.open('xb') as handle:
                os.fchmod(handle.fileno(),mode);handle.write(data);handle.flush();os.fsync(handle.fileno())
        except Exception:
            candidate.unlink(missing_ok=True);raise
        return candidate
    try:
        with zipfile.ZipFile(io.BytesIO(binary)) as archive:
            names=['xray','geoip.dat','geosite.dat']
            if any(archive.namelist().count(name)!=1 for name in names):raise RuntimeError('Incomplete or ambiguous Xray release')
            for name in names:
                destination=pathlib.Path('/usr/local/bin/xray') if name=='xray' else ROOT/name
                if destination.is_symlink():raise RuntimeError('Xray release target must not be a symlink')
                previous[destination]=(destination.read_bytes(),destination.stat().st_mode&0o777) if destination.exists() else None
                staged[destination]=stage(destination,archive.read(name),0o755 if name=='xray' else 0o644)
        executable=pathlib.Path('/usr/local/bin/xray')
        run([str(staged[executable]),'version'])
        for destination,candidate in staged.items():
            os.replace(candidate,destination);activated.append(destination)
    except Exception:
        for destination in reversed(activated):
            old=previous[destination]
            if old is None:destination.unlink(missing_ok=True)
            else:
                restored=stage(destination,*old)
                try:os.replace(restored,destination)
                finally:restored.unlink(missing_ok=True)
        raise
    finally:
        for candidate in staged.values():candidate.unlink(missing_ok=True)

def xray_config(d):
    inbounds = []
    tls = {'certificates':[{'certificateFile':f'/etc/letsencrypt/live/{d["webPanel"]["domain"]}/fullchain.pem',
                            'keyFile':f'/etc/letsencrypt/live/{d["webPanel"]["domain"]}/privkey.pem'}]}
    for p in d['selectedProtocolIds']:
        if p=='shadowsocks-2022':
            keyfile=ROOT/'shadowsocks-server.key'
            if not keyfile.exists():write(keyfile,base64.b64encode(secrets.token_bytes(16)).decode())
            key=keyfile.read_text().strip()
            if len(base64.b64decode(key,validate=True))!=16:raise RuntimeError('Invalid Shadowsocks server key')
            inbounds.append({'tag':p,'listen':'0.0.0.0','port':d['ports'][p],'protocol':'shadowsocks','settings':{'method':'2022-blake3-aes-128-gcm','password':key,'network':'tcp,udp','clients':[]},'streamSettings':{'network':'tcp','security':'none'}})
            continue
        if not p.startswith(('vless','trojan','shadowsocks')):
            continue
        cfg = {'tag':p, 'listen':'0.0.0.0', 'port':d['ports'][p], 'protocol':'trojan' if p=='trojan-tls' else 'vless',
               'settings':{'clients':[]}, 'streamSettings':{'network':'tcp'}}
        if cfg['protocol'] == 'vless':
            cfg['settings']['decryption'] = 'none'
        if p == 'vless-reality':
            keyfile = ROOT / 'reality-private.key'
            if not keyfile.exists():
                output = run(['/usr/local/bin/xray','x25519'])
                line = next((s for s in output.splitlines() if s.lower().startswith('private')), None)
                if not line:
                    raise RuntimeError('Cannot parse Xray X25519 private key')
                write(keyfile, line.split(':',1)[1].strip())
            sid = ROOT / 'reality-short-id'
            if not sid.exists():
                write(sid, secrets.token_hex(8))
            cfg['streamSettings'].update({'security':'reality','realitySettings':{
                'show':False,'target':'www.cloudflare.com:443','serverNames':['www.cloudflare.com'],
                'privateKey':keyfile.read_text().strip(),'shortIds':[sid.read_text().strip()]}})
        else:
            cfg['streamSettings'].update({'security':'tls','tlsSettings':tls})
            if p == 'vless-ws-tls':
                # TLS terminates in Xray; the distinct port avoids the panel listener.
                cfg['streamSettings'].update({'network':'ws','wsSettings':{'path':'/vpn-entry'}})
            if p == 'trojan-tls':cfg['settings']['fallbacks']=[{'dest':80}]
        inbounds.append(cfg)
    return {'log':{'loglevel':'warning'},'inbounds':inbounds,'outbounds':[{'tag':'direct','protocol':'freedom'}, {'tag':'block','protocol':'blackhole'}],
            'routing':{'domainStrategy':'AsIs','rules':[{'type':'field','ip':['geoip:private'],'outboundTag':'block'}]}}

def configure_xray(d):
    # Existing assignments are checked before provisioning; keep managed edits on reinstall.
    target=ROOT/'xray.json'
    previous=target.read_bytes() if target.exists() else None
    cfg=json.loads(previous) if (ROOT/'settings.json').exists() and previous is not None else xray_config(d)
    pending=ROOT/'protocol-additions.json'
    if pending.exists():
        record=validate_installed_assignments(d)
        settings=json.loads((ROOT/'settings.json').read_text())
        disabled=json.loads((ROOT/'disabled-inbounds.json').read_text()) if (ROOT/'disabled-inbounds.json').exists() else []
        cfg=merge_added_xray_inbounds(cfg,xray_config(d),record['addedProtocols'],disabled,settings.get('customXrayInbounds',{}),resuming=True)
    if not cfg.get('api'):
        used={d['mainServer']['sshPort'],d['webPanel']['port'],*d['ports'].values(),*(inbound.get('port') for inbound in cfg.get('inbounds',[]))}
        api_port=29085
        while api_port in used:api_port+=1
        cfg['api']={'tag':'sorna-api','listen':f'127.0.0.1:{api_port}','services':['RoutingService']}
    services=cfg['api'].setdefault('services',[])
    if 'StatsService' not in services:services.append('StatsService')
    cfg.setdefault('stats',{})
    cfg.setdefault('policy',{}).setdefault('levels',{}).setdefault('0',{}).update({'statsUserUplink':True,'statsUserDownlink':True,'statsUserOnline':True})
    rules=cfg.setdefault('routing',{}).setdefault('rules',[])
    if not any(rule.get('ruleTag')=='sorna-default' for rule in rules):
        rules.append({'type':'field','network':'tcp,udp','outboundTag':cfg['outbounds'][0]['tag'],'ruleTag':'sorna-default'})
    api_address=cfg.get('api',{}).get('listen','')
    if not re.fullmatch(r'127\.0\.0\.1:[0-9]{1,5}',api_address):raise ValueError('The managed Xray API must listen on IPv4 loopback')
    api_port=int(api_address.rsplit(':',1)[1])
    if not 1<=api_port<=65535:raise ValueError('Invalid Xray API port')
    guard="import subprocess,sys\nport=int(sys.argv[1])\nif not 1<=port<=65535:raise ValueError('Invalid API port')\nrule=['OUTPUT','-p','tcp','-d','127.0.0.1','--dport',str(port),'-m','owner','!','--uid-owner','0','-m','comment','--comment','sorna-xray-api','-j','REJECT']\nchecked=subprocess.run(['/usr/sbin/iptables','-w','10','-C',*rule],capture_output=True)\nif checked.returncode==1:subprocess.run(['/usr/sbin/iptables','-w','10','-I',*rule],check=True)\nelif checked.returncode!=0:raise ValueError('Xray API firewall ownership check failed')\n"
    candidate=ROOT/('xray-install-'+secrets.token_hex(8)+'.json')
    try:
        with candidate.open('xb') as handle:
            os.fchmod(handle.fileno(),0o600);handle.write(json.dumps(cfg,indent=2).encode('utf-8'));handle.flush();os.fsync(handle.fileno())
        run(['/usr/local/bin/xray','run','-test','-config',str(candidate)])
        write('/usr/local/lib/sorna/xray_api_guard.py',guard,0o700)
        run(['/usr/bin/python3','/usr/local/lib/sorna/xray_api_guard.py',str(api_port)])
        os.replace(candidate,target)
        try:
            unit('sorna-xray', f'/usr/local/bin/xray run -config {ROOT}/xray.json', 'Xray VPN engine', extra=f'Environment=XRAY_LOCATION_ASSET=/etc/sorna\nExecStartPre=/usr/bin/python3 /usr/local/lib/sorna/xray_api_guard.py {api_port}\n')
        except Exception:
            if previous is not None:
                candidate.write_bytes(previous);candidate.chmod(0o600);os.replace(candidate,target)
                run(['systemctl','restart','sorna-xray']);run(['systemctl','is-active','--quiet','sorna-xray'])
            else:
                run(['systemctl','disable','--now','sorna-xray']);target.unlink(missing_ok=True)
            raise
    finally:candidate.unlink(missing_ok=True)

def unit(name, command, description, extra='',enabled=True):
    write(f'/etc/systemd/system/{name}.service', f'[Unit]\nDescription={description}\nAfter=network-online.target\nWants=network-online.target\n[Service]\nType=simple\nExecStart={command}\nRestart=on-failure\nRestartSec=3\nUMask=0077\n{extra}[Install]\nWantedBy=multi-user.target\n', 0o644)
    run(['systemctl','daemon-reload'])
    if not enabled:
        run(['systemctl','disable','--now',name]);return
    run(['systemctl','enable',name])
    run(['systemctl','restart',name])
    run(['systemctl','is-active','--quiet',name])

def wireguard(d):
    import re
    previous_config=pathlib.Path('/etc/wireguard/sorna0.conf')
    mtu_line='MTU = 1280\n'
    if previous_config.exists():
        configured_mtu=re.findall(r'^MTU[ \t]*=[ \t]*(\d+)[ \t]*$',previous_config.read_text(),re.MULTILINE)
        if len(configured_mtu)>1:raise RuntimeError('Ambiguous existing WireGuard MTU')
        if configured_mtu:mtu_line=f'MTU = {int(configured_mtu[0])}\n'
    disabled=(ROOT/'settings.json').exists() and 'wireguard' in json.loads((ROOT/'settings.json').read_text()).get('disabledProtocolIds',[])
    keyfile = ROOT / 'wireguard-private.key'
    if not keyfile.exists():
        write(keyfile, run(['wg','genkey']) + '\n')
    route = json.loads(run(['ip','-j','route','get','1.1.1.1']))[0]
    iface = route['dev']
    import re
    if not re.fullmatch(r'[a-zA-Z0-9_.:-]+', iface):
        raise RuntimeError('Invalid network interface')
    write('/etc/sysctl.d/90-sorna-forward.conf','net.ipv4.ip_forward=1\n',0o644)
    run(['sysctl','-p','/etc/sysctl.d/90-sorna-forward.conf'])
    subnet='10.77.0.0/24'
    up = f'iptables -A FORWARD -i %i -s {subnet} -j ACCEPT; iptables -A FORWARD -o %i -d {subnet} -m conntrack --ctstate ESTABLISHED,RELATED -j ACCEPT; iptables -t nat -A POSTROUTING -s {subnet} -o {iface} -j MASQUERADE'
    down = up.replace(' -A ',' -D ')
    if pathlib.Path('/etc/wireguard/sorna0.conf').exists():
        previous=previous_config.read_text()
        configured_ports=re.findall(r'^ListenPort[ \t]*=[ \t]*(\d+)[ \t]*$',previous,re.MULTILINE)
        configured_keys=re.findall(r'^PrivateKey[ \t]*=[ \t]*(\S+)[ \t]*$',previous,re.MULTILINE)
        if configured_ports!=[str(d['ports']['wireguard'])] or configured_keys!=[keyfile.read_text().strip()]:raise RuntimeError('Existing WireGuard listener/key state requires recovery or migration')
        run(['wg-quick','strip',str(previous_config)])
        run(['systemctl','stop','wg-quick@sorna0'])
    else:
        write('/etc/wireguard/sorna0.conf',f'[Interface]\n{mtu_line}Address = 10.77.0.1/24\nListenPort = {d["ports"]["wireguard"]}\nPrivateKey = {keyfile.read_text().strip()}\nPostUp = {up}\nPostDown = {down}\n')
    if disabled:
        run(['systemctl','disable','--now','wg-quick@sorna0'])
    else:
        run(['systemctl','enable','--now','wg-quick@sorna0'])
        run(['wg','show','sorna0','public-key'])

def ssh_service(d):
    port=d['ports'].get('ssh-direct',2222)
    disabled=json.loads((ROOT/'settings.json').read_text()).get('disabledProtocolIds',[]) if (ROOT/'settings.json').exists() else []
    listen='0.0.0.0' if 'ssh-direct' in d['selectedProtocolIds'] and 'ssh-direct' not in disabled else '127.0.0.1'
    write(ROOT / 'sshd_config',f'Port {port}\nListenAddress {listen}\nHostKey /etc/ssh/ssh_host_ed25519_key\nPidFile /run/sorna-sshd.pid\nPermitRootLogin no\nPasswordAuthentication yes\nPubkeyAuthentication yes\nUsePAM yes\nAllowGroups sorna-ssh-direct\nAllowTcpForwarding yes\nGatewayPorts no\nX11Forwarding no\nPermitTunnel no\nSubsystem sftp internal-sftp\n')
    for group in ['sorna-vpn','sorna-ssh-direct','sorna-ssh-tls']:run(['groupadd','-f',group])
    run(['ssh-keygen','-A'])
    pathlib.Path('/run/sshd').mkdir(exist_ok=True)
    if (ROOT/'ssh-banner.txt').exists():
        banner=(ROOT/'ssh-banner.txt').read_text(encoding='utf-8')
        write(ROOT/'sshd_config','Banner '+(str(ROOT/'ssh-banner.txt') if banner else 'none')+'\n'+(ROOT/'sshd_config').read_text())
    run(['/usr/sbin/sshd','-t','-f',str(ROOT / 'sshd_config')])
    unit('sorna-sshd',f'/usr/sbin/sshd -D -f {ROOT}/sshd_config','Dedicated VPN SSH listener')
    if 'ssh-tls' in d['selectedProtocolIds']:
        domain=d['webPanel']['domain']
        previous=ROOT/'sshd_tls_config'
        backend_port=None
        if previous.exists():
            backend_port=next((int(line.split()[1]) for line in previous.read_text().splitlines() if line.startswith('Port ')),None)
        reserved=set(d['ports'].values())|{d['webPanel']['port'],d['mainServer'].get('sshPort',22),8091}
        if backend_port in reserved:backend_port=None
        if backend_port is None:
            for attempt in range(100):
                with socket.socket() as listener:
                    listener.bind(('127.0.0.1',0));candidate=listener.getsockname()[1]
                if candidate not in reserved:
                    backend_port=candidate;break
            if backend_port is None:raise RuntimeError('No private TLS SSH backend port available')
        tls_config=(ROOT/'sshd_config').read_text().replace(f'Port {port}\n',f'Port {backend_port}\n').replace(f'ListenAddress {listen}\n','ListenAddress 127.0.0.1\n').replace('sorna-sshd.pid','sorna-sshd-tls.pid').replace('AllowGroups sorna-ssh-direct','AllowGroups sorna-ssh-tls')
        write(previous,tls_config)
        run(['/usr/sbin/sshd','-t','-f',str(previous)])
        unit('sorna-sshd-tls',f'/usr/sbin/sshd -D -f {previous}','Dedicated TLS VPN SSH listener')
        write(ROOT / 'stunnel.conf',f'foreground = yes\n[ssh-tls]\naccept = {d["ports"]["ssh-tls"]}\nconnect = 127.0.0.1:{backend_port}\ncert = /etc/letsencrypt/live/{domain}/fullchain.pem\nkey = /etc/letsencrypt/live/{domain}/privkey.pem\n')
        disabled=(ROOT/'settings.json').exists() and 'ssh-tls' in json.loads((ROOT/'settings.json').read_text()).get('disabledProtocolIds',[])
        unit('sorna-stunnel',f'/usr/bin/stunnel4 {ROOT}/stunnel.conf','SSH TLS wrapper',enabled=not disabled)

def validated_dns_config(value):
    if value is None:return {'preset':'system','enableDoh':False,'enableDot':False,'primaryDns':'','secondaryDns':'','customServers':[]}
    if not isinstance(value,dict) or value.get('preset') not in ['system','google','cloudflare','nextdns','adguard','custom']:raise ValueError('Invalid DNS preset')
    cfg={key:item for key,item in value.items() if key in ['preset','primaryDns','secondaryDns','customServers','enableDoh','enableDot','dohUrl','dotServer']}
    for key in ['enableDoh','enableDot']:
        if type(cfg.get(key,False)) is not bool:raise ValueError('Invalid encrypted DNS flag')
        cfg.setdefault(key,False)
    servers=cfg.get('customServers',[])
    if not isinstance(servers,list) or len(servers)>16 or any(not isinstance(server,str) for server in servers):raise ValueError('Invalid custom DNS server list')
    cfg['customServers']=[str(ipaddress.ip_address(server)) for server in servers]
    for key in ['primaryDns','secondaryDns']:
        server=cfg.get(key,'')
        if not isinstance(server,str):raise ValueError('Invalid DNS server address')
        cfg[key]=str(ipaddress.ip_address(server)) if server else ''
    encrypted=cfg['enableDoh'] or cfg['enableDot']
    if encrypted and cfg['preset'] in ['system','nextdns']:raise ValueError('Encrypted DNS requires a named supported provider or an explicit custom endpoint')
    if cfg['preset']!='system' and not (cfg['customServers'] or cfg['primaryDns'] or cfg['secondaryDns']):raise ValueError('DNS servers cannot be empty')
    if cfg['preset']=='custom':
        for flag,key,scheme in [('enableDoh','dohUrl','https'),('enableDot','dotServer','tls')]:
            if not cfg[flag]:continue
            endpoint=cfg.get(key)
            if not isinstance(endpoint,str) or not endpoint or len(endpoint)>2048 or any(ord(c)<=32 or ord(c)==127 or c in '\"\\' for c in endpoint):raise ValueError('Invalid encrypted DNS endpoint')
            if "'" in endpoint:raise ValueError('Invalid encrypted DNS endpoint')
            parsed=urlsplit(endpoint if scheme=='https' else 'tls://'+endpoint)
            if parsed.scheme!=scheme or not parsed.hostname or parsed.username or parsed.password or parsed.fragment or (parsed.port is not None and not 1<=parsed.port<=65535):raise ValueError('Invalid encrypted DNS endpoint')
            if scheme=='tls' and (parsed.path or parsed.query):raise ValueError('DoT endpoint requires a hostname and optional port')
    return cfg

def binary_digest(path):
    if path.is_symlink() or not path.is_file() or path.stat().st_size>128*1024*1024:raise ValueError('Unexpected DNS proxy binary')
    digest=hashlib.sha256()
    with path.open('rb') as handle:
        for chunk in iter(lambda:handle.read(1024*1024),b''):digest.update(chunk)
    return digest.hexdigest()

def atomic_binary_copy(source,target,mode):
    target.parent.mkdir(parents=True,exist_ok=True)
    temporary=target.parent/(target.name+'.'+secrets.token_hex(8)+'.tmp')
    try:
        with temporary.open('xb') as handle:
            os.chmod(temporary,mode);shutil.copyfileobj(source,handle);handle.flush();os.fsync(handle.fileno())
        temporary.replace(target)
        if os.name!='nt':
            descriptor=os.open(target.parent,os.O_RDONLY)
            try:os.fsync(descriptor)
            finally:os.close(descriptor)
    finally:temporary.unlink(missing_ok=True)

def dns_binary_backup(record):
    metadata=record.get('binary')
    if metadata is None:return None
    if not isinstance(metadata,dict) or not isinstance(metadata.get('backup'),str) or not re.fullmatch(r'dns-binary-[0-9a-f]{32}\.bak',metadata['backup']):raise ValueError('Invalid DNS binary recovery record')
    return ROOT/metadata['backup']

def cleanup_dns_transaction(record):
    backup=dns_binary_backup(record)
    if backup:backup.unlink(missing_ok=True)
    (ROOT/'dns-change.json').unlink()

def dns_impl(d):
    cfg=validated_dns_config(d.get('dns'))
    if not cfg or cfg['preset']=='system':
        managed=pathlib.Path('/etc/systemd/resolved.conf.d/90-sorna.conf')
        if managed.exists():
            managed.unlink();run(['systemctl','restart','systemd-resolved'])
        if pathlib.Path('/etc/systemd/system/sorna-dnsproxy.service').exists():run(['systemctl','disable','--now','sorna-dnsproxy'])
        run(['getent','hosts','github.com'])
        return
    servers=cfg['customServers'] or [cfg['primaryDns'],cfg['secondaryDns']]
    servers=[str(ipaddress.ip_address(v)) for v in servers if v]
    if not servers:
        raise ValueError('DNS servers cannot be empty')
    if cfg.get('enableDoh') or cfg.get('enableDot'):
        arch={'x86_64':'amd64','aarch64':'arm64'}[platform.machine()]
        data=download(f'https://github.com/AdguardTeam/dnsproxy/releases/download/v0.86.0/dnsproxy-linux-{arch}-v0.86.0.tar.gz')
        if hashlib.sha256(data).hexdigest()!=DNSPROXY_SHA256[platform.machine()]:raise RuntimeError('DNS proxy SHA256 verification failed')
        import io
        with tarfile.open(fileobj=io.BytesIO(data),mode='r:gz') as archive:
            members=[m for m in archive.getmembers() if m.isfile() and pathlib.PurePosixPath(m.name).name=='dnsproxy']
            if len(members)!=1:raise RuntimeError('Invalid DNS proxy archive')
            if not 0<members[0].size<=128*1024*1024:raise RuntimeError('DNS proxy binary is oversized')
            journal=ROOT/'dns-change.json';record=json.loads(journal.read_text(encoding='utf-8'))
            if record.get('phase')!='prepared' or not record.get('binary'):raise ValueError('DNS binary replacement requires a prepared transaction')
            data=archive.extractfile(members[0]).read()
            record['binary']['newSha256']=hashlib.sha256(data).hexdigest();save_dns_transaction(record)
            binary=pathlib.Path('/usr/local/bin/sorna-dnsproxy')
            with io.BytesIO(data) as source:atomic_binary_copy(source,binary,0o755)
        doh={'google':'https://dns.google/dns-query','cloudflare':'https://cloudflare-dns.com/dns-query','adguard':'https://dns.adguard-dns.com/dns-query'}
        dot={'google':'dns.google','cloudflare':'one.one.one.one','adguard':'dns.adguard-dns.com'}
        upstream=[]
        if cfg.get('enableDoh'):upstream.append(cfg.get('dohUrl') if cfg['preset']=='custom' else doh[cfg['preset']])
        if cfg.get('enableDot'):upstream.append('tls://'+(cfg.get('dotServer') if cfg['preset']=='custom' else dot[cfg['preset']]))
        # No unencrypted fallback: bootstrap only resolves the encrypted resolver hostname.
        args='/usr/local/bin/sorna-dnsproxy --listen=127.0.0.1 --port=5353 --cache'
        for value in upstream:
            if not value or any(c in value for c in '\n\r\t "\\'):raise ValueError('Invalid encrypted DNS endpoint')
            args+=' --upstream='+value.replace('%','%%').replace('$','$$')
        for ip in servers:args+=' --bootstrap='+('['+ip+']:53' if ':' in ip else ip+':53')
        unit('sorna-dnsproxy',args,'Encrypted DNS resolver',extra='DynamicUser=yes\nNoNewPrivileges=yes\nProtectSystem=strict\nProtectHome=yes\n')
        servers=['127.0.0.1:5353']
    write('/etc/systemd/resolved.conf.d/90-sorna.conf','[Resolve]\nDNS='+' '.join(servers)+'\nDomains=~.\nDNSOverTLS=no\n',0o644)
    run(['systemctl','restart','systemd-resolved'])
    run(['resolvectl','query','github.com'])
    if not (cfg.get('enableDoh') or cfg.get('enableDot')) and pathlib.Path('/etc/systemd/system/sorna-dnsproxy.service').exists():
        run(['systemctl','disable','--now','sorna-dnsproxy'])

def save_dns_transaction(record):
    ROOT.mkdir(parents=True,exist_ok=True)
    target=ROOT/'dns-change.json';temporary=ROOT/('dns-change-'+secrets.token_hex(8)+'.tmp')
    try:
        with temporary.open('x',encoding='utf-8') as handle:
            os.chmod(temporary,0o600);json.dump(record,handle);handle.flush();os.fsync(handle.fileno())
        temporary.replace(target)
        if os.name!='nt':
            descriptor=os.open(ROOT,os.O_RDONLY)
            try:os.fsync(descriptor)
            finally:os.close(descriptor)
    finally:temporary.unlink(missing_ok=True)

def recover_dns_transaction():
    journal=ROOT/'dns-change.json'
    if not journal.exists():return False
    if journal.stat().st_size>4*1024*1024:raise ValueError('DNS recovery record is oversized')
    record=json.loads(journal.read_text(encoding='utf-8'))
    if record.get('phase') not in ['prepared','committed','rolled-back']:raise ValueError('Invalid DNS recovery phase')
    if record['phase'] in ['committed','rolled-back']:cleanup_dns_transaction(record);return True
    files=[pathlib.Path('/etc/systemd/resolved.conf.d/90-sorna.conf'),pathlib.Path('/etc/systemd/system/sorna-dnsproxy.service')]
    if not isinstance(record.get('files'),list) or len(record['files'])!=2 or any(value is not None and not isinstance(value,str) for value in record['files']):raise ValueError('Invalid DNS recovery files')
    prior=dict(zip(files,record['files']));proxy_exists=prior[files[1]] is not None
    enabled=record.get('enabled');was_active=record.get('active')
    if enabled not in ['enabled','disabled'] or type(was_active) is not bool:raise ValueError('Invalid DNS recovery service state')
    if record.get('settingsTracked'):
        target=ROOT/'settings.json';current=json.loads(target.read_text(encoding='utf-8')) if target.exists() else None
        if current not in [record.get('oldSettings'),record.get('newSettings')]:raise ValueError('Newer settings prevent DNS recovery')
    backup=dns_binary_backup(record);binary=pathlib.Path('/usr/local/bin/sorna-dnsproxy')
    if backup:
        metadata=record['binary'];old_digest=metadata.get('oldSha256');new_digest=metadata.get('newSha256')
        if old_digest is not None and (not isinstance(old_digest,str) or not re.fullmatch(r'[0-9a-f]{64}',old_digest) or binary_digest(backup)!=old_digest):raise ValueError('DNS binary backup identity changed')
        current=binary_digest(binary) if binary.exists() else None
        if current not in [old_digest,new_digest]:raise ValueError('Newer DNS binary prevents recovery')
    errors=[]
    def restore(label,action):
        try:action()
        except Exception:errors.append(label)
    # Remove enablement links while the newly installed unit still exists.
    if not proxy_exists and files[1].exists():restore('new proxy shutdown',lambda:run(['systemctl','disable','--now','sorna-dnsproxy']))
    for file,value in prior.items():
        def restore_file(file=file,value=value):
            if value is None:file.unlink(missing_ok=True)
            else:write(file,value,0o644)
        restore(str(file),restore_file)
    if backup:
        def restore_binary():
            if record['binary'].get('oldSha256') is None:binary.unlink(missing_ok=True)
            else:
                with backup.open('rb') as source:atomic_binary_copy(source,binary,record['binary'].get('mode',0o755))
        restore('DNS proxy binary',restore_binary)
    restore('systemd configuration',lambda:run(['systemctl','daemon-reload']))
    if proxy_exists:
        restore('proxy enablement',lambda:run(['systemctl','enable' if enabled=='enabled' else 'disable','sorna-dnsproxy']))
        restore('proxy runtime',lambda:run(['systemctl','restart' if was_active else 'stop','sorna-dnsproxy']))
        def verify_proxy():
            active=subprocess.run(['systemctl','is-active','--quiet','sorna-dnsproxy'],capture_output=True,timeout=15).returncode==0
            if active!=was_active or subprocess.run(['systemctl','is-enabled','sorna-dnsproxy'],capture_output=True,text=True,timeout=15).stdout.strip()!=enabled:raise ValueError('DNS proxy rollback state mismatch')
        restore('proxy state verification',verify_proxy)
    restore('system resolver restart',lambda:run(['systemctl','restart','systemd-resolved']))
    restore('system resolver health',lambda:run(['systemctl','is-active','--quiet','systemd-resolved']))
    if record.get('settingsTracked'):
        def restore_settings():
            target=ROOT/'settings.json';current=json.loads(target.read_text(encoding='utf-8')) if target.exists() else None
            if current not in [record.get('oldSettings'),record.get('newSettings')]:raise ValueError('Newer settings prevent DNS recovery')
            if record.get('oldSettings') is None:target.unlink(missing_ok=True)
            else:write(target,json.dumps(record['oldSettings']),0o600)
        restore('panel settings',restore_settings)
    if errors:raise RuntimeError('DNS rollback incomplete: '+', '.join(errors))
    save_dns_transaction(dict(record,phase='rolled-back'))
    cleanup_dns_transaction(record);return True

def dns(d,commit=None):
    d=dict(d,dns=validated_dns_config(d.get('dns')))
    recover_dns_transaction()
    files=[pathlib.Path('/etc/systemd/resolved.conf.d/90-sorna.conf'),pathlib.Path('/etc/systemd/system/sorna-dnsproxy.service')]
    prior=[file.read_text() if file.exists() else None for file in files]
    proxy_exists=prior[1] is not None
    enabled=subprocess.run(['systemctl','is-enabled','sorna-dnsproxy'],capture_output=True,text=True,timeout=15).stdout.strip() if proxy_exists else 'disabled'
    if enabled not in ['enabled','disabled']:raise ValueError('Unexpected DNS proxy enablement; inspect systemd before changing DNS')
    was_active=bool(proxy_exists and subprocess.run(['systemctl','is-active','--quiet','sorna-dnsproxy'],capture_output=True,timeout=15).returncode==0)
    tracked=commit is not None
    old_settings=json.loads((ROOT/'settings.json').read_text(encoding='utf-8')) if tracked and (ROOT/'settings.json').exists() else None
    new_settings=dict(old_settings or {},dns=d['dns']) if tracked else None
    record={'phase':'prepared','files':prior,'enabled':enabled,'active':was_active,'settingsTracked':tracked,'oldSettings':old_settings,'newSettings':new_settings}
    if d['dns']['enableDoh'] or d['dns']['enableDot']:
        binary=pathlib.Path('/usr/local/bin/sorna-dnsproxy');backup=ROOT/('dns-binary-'+secrets.token_hex(16)+'.bak')
        ROOT.mkdir(parents=True,exist_ok=True)
        digest=binary_digest(binary) if binary.exists() else None
        if digest:
            with binary.open('rb') as source:atomic_binary_copy(source,backup,0o600)
        record['binary']={'backup':backup.name,'oldSha256':digest,'mode':binary.stat().st_mode&0o777 if digest else 0o755}
    save_dns_transaction(record)
    try:
        dns_impl(d)
        run(['systemctl','is-active','--quiet','systemd-resolved'])
        if commit is not None:commit()
        record=json.loads((ROOT/'dns-change.json').read_text(encoding='utf-8'))
        save_dns_transaction(dict(record,phase='committed'))
    except Exception as failure:
        try:recover_dns_transaction()
        except Exception:raise RuntimeError('DNS change failed; rollback incomplete; recovery record retained') from failure
        raise
    cleanup_dns_transaction(record)


def network_tuning():
    # Use BBR only when the running kernel supplies it; never install a replacement kernel.
    subprocess.run(['modprobe','tcp_bbr'],capture_output=True)
    available=run(['sysctl','-n','net.ipv4.tcp_available_congestion_control'])
    if 'bbr' in available.split():
        write('/etc/sysctl.d/91-sorna-tcp.conf','net.core.default_qdisc=fq\nnet.ipv4.tcp_congestion_control=bbr\n',0o644)
        run(['sysctl','-p','/etc/sysctl.d/91-sorna-tcp.conf'])
    else:emit('bbr-note','BBR unavailable in current kernel; existing congestion control retained','warning')

def automatic_updates():
    write('/etc/apt/apt.conf.d/90sorna-auto-upgrades','APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\nUnattended-Upgrade::Automatic-Reboot "false";\n',0o644)

def validate_shared_certificate(d):
    material=d.get('certificateMaterial')
    if material is None:return
    if not isinstance(material,dict) or set(material)!= {'domain','fullchain','privateKey'} or material['domain']!=d['webPanel']['domain']:raise ValueError('Invalid shared TLS certificate')
    if not isinstance(material['domain'],str) or not re.fullmatch(r'(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}',material['domain']):raise ValueError('Invalid shared TLS domain')
    if any(not isinstance(material[key],str) or len(material[key])>65536 for key in ['fullchain','privateKey']):raise ValueError('Invalid shared TLS material')
    with tempfile.TemporaryDirectory(prefix='sorna-shared-tls-') as temp:
        folder=pathlib.Path(temp);certificate=folder/'fullchain.pem';key=folder/'privkey.pem'
        certificate.write_text(material['fullchain']);certificate.chmod(0o600);key.write_text(material['privateKey']);key.chmod(0o600)
        run(['openssl','verify','-untrusted',str(certificate),str(certificate)])
        run(['openssl','x509','-in',str(certificate),'-checkhost',material['domain'],'-noout'])
        run(['openssl','x509','-in',str(certificate),'-checkend','86400','-noout'])
        if run(['openssl','x509','-in',str(certificate),'-pubkey','-noout'])!=run(['openssl','pkey','-in',str(key),'-pubout']):raise ValueError('Shared TLS certificate and key differ')

def certificates(d):
    domain=d['webPanel']['domain']
    if d.get('certificateMaterial'):
        validate_shared_certificate(d)
        write(f'/etc/letsencrypt/live/{domain}/fullchain.pem',d['certificateMaterial']['fullchain'])
        write(f'/etc/letsencrypt/live/{domain}/privkey.pem',d['certificateMaterial']['privateKey'])
        return
    if domain.endswith(('.sslip.io','.nip.io','.traefik.me','.a-i.sh','.a-i.st','.duckdns.org','.dynu.net','.freeddns.org','.dynu.com','.mywire.org')):
        expected=ipaddress.ip_address(d['mainServer']['ip'])
        if not expected.is_global:raise ValueError('Free TLS hostname requires a public IP')
        addresses={ipaddress.ip_address(row[4][0]) for row in socket.getaddrinfo(domain,None,type=socket.SOCK_STREAM)}
        if addresses!={expected}:raise ValueError('Free hostname DNS does not match the server IP')
    # A fresh Ubuntu nginx package supplies the default port-80 webroot.
    run(['systemctl','start','nginx'])
    run(['certbot','certonly','--webroot','-w','/var/www/html','--non-interactive','--agree-tos','--register-unsafely-without-email','-d',domain],timeout=300)
    run(['openssl','x509','-in',f'/etc/letsencrypt/live/{domain}/fullchain.pem','-checkhost',domain,'-noout'])
    run(['openssl','x509','-in',f'/etc/letsencrypt/live/{domain}/fullchain.pem','-checkend','86400','-noout'])
    write('/etc/letsencrypt/renewal-hooks/deploy/sorna-reload', '#!/bin/sh\nif [ -f /etc/sorna/clients.json ] && [ -f /usr/local/lib/sorna/control_plane.py ]; then\n /usr/bin/python3 /usr/local/lib/sorna/control_plane.py capture-usage || exit 1\nfi\nfailed=0\nfor unit in sorna-xray sorna-hysteria sorna-stunnel nginx; do\n if systemctl is-active --quiet "$unit"; then\n  systemctl reload-or-restart "$unit" || failed=1\n fi\ndone\nexit "$failed"\n',0o700)

RUNTIME_MODULES=frozenset({'tunnel_config.py','tunnel_binary.py','tunnel_pki.py','tunnel_deploy.py','tunnel_firewall.py'})

def runtime_atomic_write(path,data,mode=0o600):
    candidate=path.with_name(path.name+'.atomic-'+secrets.token_hex(12))
    descriptor=os.open(candidate,os.O_WRONLY|os.O_CREAT|os.O_EXCL,mode)
    try:
        with os.fdopen(descriptor,'wb') as handle:
            handle.write(data);handle.flush();os.fsync(handle.fileno())
        candidate.chmod(mode);candidate.replace(path)
        runtime_sync_directory(path.parent)
    finally:candidate.unlink(missing_ok=True)

def runtime_sync_directory(directory):
    if os.name=='posix':
        descriptor=os.open(directory,os.O_RDONLY|os.O_DIRECTORY)
        try:os.fsync(descriptor)
        finally:os.close(descriptor)

def recover_runtime_modules(destination):
    if destination.is_symlink():raise ValueError('Unsafe runtime directory')
    journal=destination/'.runtime-bundle-pending.json'
    if journal.is_symlink():raise ValueError('Unsafe runtime journal')
    if not journal.exists():return
    record=json.loads(journal.read_text())
    if not isinstance(record,dict) or set(record)!=RUNTIME_MODULES:raise ValueError('Invalid runtime recovery bundle')
    restored={}
    for name,item in record.items():
        if (destination/name).is_symlink():raise ValueError('Unsafe runtime recovery target')
        if item is None:restored[name]=None;continue
        if not isinstance(item,dict) or set(item)!={'data','mode'} or type(item['mode']) is not int or not 0<=item['mode']<=0o777:raise ValueError('Invalid runtime recovery entry')
        restored[name]=(base64.b64decode(item['data'],validate=True),item['mode'])
    for name,item in restored.items():
        target=destination/name
        if item is None:target.unlink(missing_ok=True)
        else:runtime_atomic_write(target,item[0],item[1])
        (destination/(name+'.next')).unlink(missing_ok=True)
    runtime_sync_directory(destination)
    journal.unlink();runtime_sync_directory(destination)

def install_runtime_modules(sources, destination=pathlib.Path('/usr/local/lib/sorna')):
    expected=RUNTIME_MODULES
    if not isinstance(sources,dict) or set(sources)!=expected:raise ValueError('Complete runtime module bundle required')
    for name,source in sources.items():
        if not isinstance(source,str) or len(source)>1048576:raise ValueError('Invalid runtime module source')
        compile(source,name,'exec')
        if (destination/name).is_symlink():raise ValueError('Unsafe runtime module path')
        if (destination/(name+'.next')).is_symlink():raise ValueError('Unsafe runtime candidate path')
    if destination.is_symlink():raise ValueError('Unsafe runtime directory')
    destination.mkdir(parents=True,exist_ok=True)
    recover_runtime_modules(destination)
    previous={name:{'data':base64.b64encode((destination/name).read_bytes()).decode(),'mode':(destination/name).stat().st_mode & 0o777} if (destination/name).exists() else None for name in sources}
    journal=destination/'.runtime-bundle-pending.json'
    runtime_atomic_write(journal,json.dumps(previous).encode())
    try:
        for name,source in sources.items():runtime_atomic_write(destination/(name+'.next'),source.encode(),0o700)
        for name in sources:
            (destination/(name+'.next')).replace(destination/name)
        runtime_sync_directory(destination)
        run([sys.executable or 'python3','-B','-c','import sys;sys.path.insert(0,sys.argv[1]);import tunnel_deploy,tunnel_pki',str(destination)],timeout=15)
    except Exception:
        recover_runtime_modules(destination)
        raise
    journal.unlink();runtime_sync_directory(destination)

def panel(d):
    if 'remoteModules' in d:install_runtime_modules(d['remoteModules'])
    write('/usr/local/lib/sorna/control_plane.py', d['controlPlaneSource'],0o700)
    write('/usr/local/lib/sorna/provision.py', d['provisionSource'],0o700)
    salt=secrets.token_hex(16)
    auth={'username':d['webPanel']['username'],'salt':salt,'hash':hashlib.pbkdf2_hmac('sha256',d['webPanel']['password'].encode(),bytes.fromhex(salt),600000).hex()}
    auth['sessionTimeoutMinutes']=30
    if (ROOT/'auth.json').exists():
        previous_timeout=json.loads((ROOT/'auth.json').read_text()).get('sessionTimeoutMinutes',30)
        if type(previous_timeout) is int and 1<=previous_timeout<=1440:auth['sessionTimeoutMinutes']=previous_timeout
    write(ROOT / 'auth.json',json.dumps(auth))
    settings={k:v for k,v in d.items() if k in ['ports','selectedProtocolIds','dns']}
    settings.update({'host':d['mainServer']['ip'],'name':d['mainServer'].get('name','Main server'),'panelPort':d['webPanel']['port'],'domain':d['webPanel']['domain']})
    settings['panelTls']=d['webPanel']['enableTls']
    node_id=d.get('nodeId','main')
    if not isinstance(node_id,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',node_id):raise ValueError('Invalid location identifier')
    settings['nodeId']=node_id;settings['nodeRole']='MAIN' if node_id=='main' else 'MULTI-LOCATION'
    metadata=d.get('nodeMetadata') or {}
    settings['location']=str(metadata.get('location',''))[:120];settings['countryCode']=str(metadata.get('countryCode','UN'))[:3]
    settings['managementSshPort']=d['mainServer'].get('sshPort',22)
    if d.get('certificateMaterial'):settings['certificateManagedBy']='main'
    if (ROOT/'settings.json').exists():
        previous_settings=json.loads((ROOT/'settings.json').read_text())
        settings['disabledProtocolIds']=previous_settings.get('disabledProtocolIds',[])
        if previous_settings.get('wireguardEndpoint'):settings['wireguardEndpoint']=previous_settings['wireguardEndpoint']
        if 'wireguardDns' in previous_settings:settings['wireguardDns']=previous_settings['wireguardDns']
        if previous_settings.get('clientIngressHost'):settings['clientIngressHost']=previous_settings['clientIngressHost']
        if 'sshMaxSessionsPerUser' in previous_settings:settings['sshMaxSessionsPerUser']=previous_settings['sshMaxSessionsPerUser']
        if 'hysteria2' in settings['selectedProtocolIds'] and previous_settings.get('hysteriaTunnelId'):
            settings['hysteriaTunnelId']=previous_settings['hysteriaTunnelId']
        custom_tags=set()
        if 'customXrayInbounds' in previous_settings:
            registry=previous_settings['customXrayInbounds']
            if not isinstance(registry,dict):raise ValueError('Invalid existing custom inbound registry')
            settings['customXrayInbounds']=registry
            if registry:
                active=json.loads((ROOT/'xray.json').read_text()).get('inbounds',[]) if (ROOT/'xray.json').exists() else []
                disabled=json.loads((ROOT/'disabled-inbounds.json').read_text()) if (ROOT/'disabled-inbounds.json').exists() else []
                if not isinstance(active,list) or not isinstance(disabled,list):raise ValueError('Invalid installed inbound inventory')
                custom_tags={row.get('tag') for row in active+disabled if isinstance(row,dict) and row.get('tag') in registry}
        if isinstance(previous_settings.get('xrayInboundTunnels'),dict):
            settings['xrayInboundTunnels']={tag:route for tag,route in previous_settings['xrayInboundTunnels'].items() if tag in set(settings['selectedProtocolIds'])|custom_tags}
    write(ROOT / 'settings.json',json.dumps(settings))
    if 'wireguard' in settings.get('disabledProtocolIds',[]):run(['systemctl','disable','--now','wg-quick@sorna0'])
    if not (ROOT / 'clients.json').exists():
        write(ROOT / 'clients.json','[]')
    write('/etc/systemd/system/sorna-state-recovery.service','[Unit]\nDescription=Recover interrupted Sorna state changes\nBefore=wg-quick@sorna0.service sorna-xray.service sorna-sshd.service sorna-sshd-tls.service sorna-agent.service\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=/usr/bin/python3 /usr/local/lib/sorna/control_plane.py recover-wireguard\nUMask=0077\n[Install]\nWantedBy=multi-user.target\n',0o644)
    if any(protocol.startswith(('vless','trojan','shadowsocks')) for protocol in settings.get('selectedProtocolIds',[])):
        write('/etc/systemd/system/sorna-xray.service.d/sorna-recovery.conf','[Unit]\nRequires=sorna-state-recovery.service\nAfter=sorna-state-recovery.service\n',0o644)
    if 'wireguard' in settings.get('selectedProtocolIds',[]):
        write('/etc/systemd/system/wg-quick@sorna0.service.d/sorna-recovery.conf','[Unit]\nRequires=sorna-state-recovery.service\nAfter=sorna-state-recovery.service\n[Service]\nExecCondition=/usr/bin/python3 /usr/local/lib/sorna/control_plane.py wireguard-enabled\n',0o644)
    if 'hysteria2' in settings.get('selectedProtocolIds',[]):
        write('/etc/systemd/system/sorna-hysteria.service.d/sorna-recovery.conf','[Unit]\nRequires=sorna-state-recovery.service\nAfter=sorna-state-recovery.service\n',0o644)
    run(['systemctl','daemon-reload'])
    for ssh_unit in ['sorna-sshd','sorna-sshd-tls']:
        if pathlib.Path('/etc/systemd/system/'+ssh_unit+'.service').exists():
            write('/etc/systemd/system/'+ssh_unit+'.service.d/sorna-recovery.conf','[Unit]\nRequires=sorna-state-recovery.service\nAfter=sorna-state-recovery.service\n',0o644)
    run(['systemctl','enable','--now','sorna-state-recovery.service'])
    write('/etc/systemd/system/sorna-agent.service.d/sorna-recovery.conf','[Unit]\nRequires=sorna-state-recovery.service\nAfter=sorna-state-recovery.service\n',0o644)
    unit('sorna-agent','/usr/bin/python3 /usr/local/lib/sorna/control_plane.py serve','Sorna control plane')
    domain=d['webPanel']['domain']
    if domain and not re.fullmatch(r'(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}',domain):raise ValueError('Invalid panel domain')
    redirect=' error_page 497 =301 https://$host:$server_port$request_uri;' if d['webPanel']['enableTls'] else ''
    tls=(f' ssl;\n ssl_certificate /etc/letsencrypt/live/{domain}/fullchain.pem;\n ssl_certificate_key /etc/letsencrypt/live/{domain}/privkey.pem;' if d['webPanel']['enableTls'] else ';')
    write('/etc/nginx/conf.d/sorna.conf', f'server {{\n listen {d["webPanel"]["port"]}{tls}\n server_name {domain or "_"};\n root /var/www/sorna;{redirect}\n location /.well-known/acme-challenge/ {{ root /var/www/html; }}\n location /api/ {{ proxy_pass http://127.0.0.1:8091; proxy_read_timeout 420s; proxy_set_header X-Forwarded-Proto $scheme; proxy_set_header X-Real-IP $remote_addr; }}\n location /cluster-sub/ {{ proxy_pass http://127.0.0.1:8091; proxy_read_timeout 150s; }}\n location /cluster-profile/ {{ proxy_pass http://127.0.0.1:8091; proxy_read_timeout 150s; }}\n location /profile/ {{ proxy_pass http://127.0.0.1:8091; }}\n location /sub/ {{ proxy_pass http://127.0.0.1:8091; }}\n location / {{ try_files $uri $uri/ /index.html; }}\n}}\n',0o644)
    web=pathlib.Path('/var/www/sorna');web.mkdir(parents=True,exist_ok=True)
    for name,value in d.get('webAssets',{}).items():
        rel=pathlib.PurePosixPath(name)
        if rel.is_absolute() or '..' in rel.parts:
            raise ValueError('Invalid web asset path')
        file=web / str(rel);file.parent.mkdir(parents=True,exist_ok=True);file.write_bytes(base64.b64decode(value));file.chmod(0o644)
    run(['nginx','-t'])
    run(['systemctl','enable','nginx'])
    run(['systemctl','reload-or-restart','nginx'])

def firewall(d):
    # Add scoped accept rules only. Never enable/flush a firewall or change SSH policy.
    script=['#!/bin/sh','set -eu']
    for p,port in {**d['ports'],'panel':d['webPanel']['port']}.items():
        for proto in (['tcp','udp'] if p=='shadowsocks-2022' else ['udp' if p in ['wireguard','hysteria2'] else 'tcp']):
            args=['INPUT','-p',proto,'--dport',str(port),'-m','comment','--comment','sorna','-j','ACCEPT']
            import shlex
            tail=shlex.join(args)
            script.append(f'iptables -C {tail} 2>/dev/null || iptables -I {tail}')
            if shutil.which('ufw') and 'Status: active' in run(['ufw','status']):
                run(['ufw','allow',f'{port}/{proto}'])
    write('/usr/local/lib/sorna/firewall.sh','\n'.join(script)+'\n',0o700)
    write('/etc/systemd/system/sorna-firewall.service','[Unit]\nDescription=Sorna scoped firewall rules\nAfter=network-pre.target ufw.service\nBefore=sorna-xray.service sorna-sshd.service\n[Service]\nType=oneshot\nRemainAfterExit=yes\nExecStart=/usr/local/lib/sorna/firewall.sh\n[Install]\nWantedBy=multi-user.target\n',0o644)
    run(['systemctl','daemon-reload']);run(['systemctl','enable','sorna-firewall']);run(['systemctl','restart','sorna-firewall'])
    emit('firewall-note','Cloud firewall reachability must be verified separately','warning')

def check_installation_ports(ports):
    for protocol,port in ports.items():
        transports=[socket.SOCK_STREAM,socket.SOCK_DGRAM] if protocol=='shadowsocks-2022' else [socket.SOCK_DGRAM if protocol in ['wireguard','hysteria2'] else socket.SOCK_STREAM]
        for transport in transports:
            with socket.socket(socket.AF_INET,transport) as sock:
                try:sock.bind(('0.0.0.0',port))
                except OSError:raise RuntimeError(f'Port {port} is already used; no changes made')

def check_udp_service_listener(unit_name,port,timeout=5):
    deadline=time.monotonic()+timeout
    while True:
        run(['systemctl','is-active','--quiet',unit_name])
        pid=run(['systemctl','show',unit_name,'--property=MainPID','--value']).strip()
        if pid.isdigit() and int(pid)>0:
            for line in run(['ss','-H','-lunp']).splitlines():
                fields=line.split()
                if len(fields)>3 and fields[3].rsplit(':',1)[-1]==str(port) and re.search(r'\bpid='+re.escape(pid)+r',',line):
                    return
        if time.monotonic()>=deadline:raise RuntimeError(f'{unit_name} UDP listener is unavailable or belongs to another process')
        time.sleep(min(0.1,max(0,deadline-time.monotonic())))


def health(d):
    disabled=json.loads((ROOT/'settings.json').read_text()).get('disabledProtocolIds',[]) if (ROOT/'settings.json').exists() else []
    units=['sorna-agent','nginx']
    if any(p.startswith(('vless','trojan','shadowsocks')) for p in d['selectedProtocolIds']):units+=['sorna-xray']
    if 'wireguard' in d['selectedProtocolIds'] and 'wireguard' not in disabled:units+=['wg-quick@sorna0']
    if any(p.startswith('ssh') for p in d['selectedProtocolIds']):units+=['sorna-sshd']
    if 'ssh-tls' in d['selectedProtocolIds'] and 'ssh-tls' not in disabled:units+=['sorna-sshd-tls','sorna-stunnel']
    if 'hysteria2' in d['selectedProtocolIds'] and 'hysteria2' not in disabled:units+=['sorna-hysteria']
    for name in units:run(['systemctl','is-active','--quiet',name])
    udp_protocols=[p for p in ['hysteria2','shadowsocks-2022'] if p in d['selectedProtocolIds'] and p not in disabled]
    for protocol in udp_protocols:
        check_udp_service_listener('sorna-hysteria' if protocol=='hysteria2' else 'sorna-xray',d['ports'][protocol])
    for p,port in {**d['ports'],'panel':d['webPanel']['port']}.items():
        if p in ['wireguard','hysteria2'] or p in disabled:continue
        with socket.create_connection(('127.0.0.1',port),timeout=5):pass
    with urllib.request.urlopen('http://127.0.0.1:8091/api/health',timeout=5) as response:
        if response.status!=200:raise RuntimeError('Control-plane health check failed')

def main(d):
    if os.geteuid()!=0:
        raise RuntimeError('Root or passwordless sudo is required')
    os_release=dict(line.split('=',1) for line in pathlib.Path('/etc/os-release').read_text().splitlines() if '=' in line)
    if os_release.get('ID','').strip('"')!='ubuntu' or os_release.get('VERSION_ID','').strip('"') not in ['22.04','24.04']:
        raise RuntimeError('Only Ubuntu 22.04 and 24.04 are supported')
    if platform.machine() not in ['x86_64','aarch64']:
        raise RuntimeError('Unsupported CPU architecture')
    if not pathlib.Path('/run/systemd/system').exists():
        raise RuntimeError('A systemd Ubuntu server is required')
    protocols=d['selectedProtocolIds']
    if not protocols or any(p not in ['vless-reality','vless-ws-tls','trojan-tls','wireguard','ssh-direct','ssh-tls','shadowsocks-2022','hysteria2'] for p in protocols):
        raise ValueError('Unknown protocol')
    if d['webPanel']['port'] in [8091,8093] or any(port in [8091,8093] for port in d['ports'].values()):
        raise ValueError('Port is reserved for an internal Sorna service')
    owned=(ROOT/'installation.json').exists() or (ROOT/'settings.json').exists()
    validate_installed_assignments(d)
    if ROOT.exists() and not owned:
        raise RuntimeError('Incomplete prior installation: inspect /etc/sorna before retrying')
    for file in ['/etc/wireguard/sorna0.conf','/etc/nginx/conf.d/sorna.conf']:
        if pathlib.Path(file).exists() and not owned:
            raise RuntimeError('Existing unowned service configuration detected')
    if not owned and (pathlib.Path('/usr/local/bin/xray').exists() or any(pathlib.Path('/etc/systemd/system').glob('sorna-*.service'))):
        raise RuntimeError('Existing Xray or Sorna service must be reviewed before replacing it')
    if not owned:
        check_installation_ports({**d['ports'],'panel':d['webPanel']['port']})
    needs_tls=d['webPanel']['enableTls'] or any(p in protocols for p in ['vless-ws-tls','trojan-tls','ssh-tls','hysteria2'])
    if needs_tls:
        domain=d['webPanel']['domain']
        if domain in ['vpn.mydomain.com','example.com']:
            raise RuntimeError('Enter a real domain')
        if d.get('certificateMaterial'):validate_shared_certificate(d)
        else:
            addresses={a[4][0] for a in socket.getaddrinfo(domain,None)}
            targets={a[4][0] for a in socket.getaddrinfo(d['mainServer']['ip'],None)}
            if not addresses.intersection(targets):raise RuntimeError('TLS domain does not resolve to target server IP')
        if pathlib.Path('/etc/nginx').exists() and not owned:
            raise RuntimeError('Existing nginx must be reviewed before automatic ACME configuration')
    ROOT.mkdir(mode=0o700,parents=True,exist_ok=True)
    ROOT.chmod(0o700)
    with installation_exclusive():
        if _progress_enabled:
            with provisioning_progress():return provision_server(d)
        return provision_server(d)

def provision_server(d):
    # The installed assignments may have changed after the initial preflight.
    # Recheck while holding exclusive access, before stopping any service.
    reserve_protocol_addition(d)
    protocols=d['selectedProtocolIds']
    needs_tls=d['webPanel']['enableTls'] or any(p in protocols for p in ['vless-ws-tls','trojan-tls','ssh-tls','hysteria2'])
    # The previous agent may predate the installation gate. Stop it before
    # recovery or configuration writes, then start the candidate behind the gate.
    agent_installed=(ROOT/'settings.json').exists() and pathlib.Path('/etc/systemd/system/sorna-agent.service').is_file()
    if agent_installed:run(['systemctl','stop','sorna-agent'])
    recover_runtime_modules(pathlib.Path('/usr/local/lib/sorna'))
    recover_pending_installation_state(d['controlPlaneSource'])
    if (ROOT/'clients.json').exists() or agent_installed:
        write('/usr/local/lib/sorna/control_plane.py',d['controlPlaneSource'],0o700)
        if agent_installed:run(['systemctl','restart','sorna-agent'])
    if (ROOT/'clients.json').exists():
        run(['python3','/usr/local/lib/sorna/control_plane.py','capture-usage'],timeout=120)
    write(ROOT/'installation.json',json.dumps({'target':d['mainServer']['ip'],'version':'0.1','state':'running'}))
    step('os','Ubuntu and architecture verified',lambda:None)
    workspace=WORKSPACE
    if workspace.is_symlink():raise RuntimeError('Installation workspace must not be a symlink')
    workspace.mkdir(mode=0o700,parents=True,exist_ok=True)
    workspace.chmod(0o700)
    os.chdir(workspace)
    (workspace/'tmp').mkdir(mode=0o700,exist_ok=True)
    tempfile.tempdir=str(workspace/'tmp')
    (workspace/'provision.py').write_text(d['provisionSource'])
    (workspace/'provision.py').chmod(0o700)
    (workspace/'control_plane.py').write_text(d['controlPlaneSource'])
    (workspace/'control_plane.py').chmod(0o700)
    if not d.get('ubuntuPrepared'):
        step('update','Update Ubuntu package index',lambda:run(['apt-get','--error-on=any','update']))
        step('upgrade','Upgrade Ubuntu packages without distribution upgrade or automatic reboot',lambda:run(['apt-get','-y','-o','Dpkg::Options::=--force-confold','upgrade'],timeout=1800))
    packages=['ca-certificates','openssl','curl','unzip','iproute2','iptables','openssh-server','openssh-client','nginx','certbot','unattended-upgrades','python3','python3-venv','python3-protobuf','python3-paramiko']
    if 'wireguard' in protocols:packages+=['wireguard-tools']
    if 'ssh-tls' in protocols:packages+=['stunnel4']
    step('packages','Install Ubuntu service dependencies',lambda:run(['apt-get','install','-y',*packages],timeout=1800))
    if any(p.startswith(('vless','trojan','shadowsocks')) for p in protocols):
        def routing_runtime():
            runtime='/usr/local/lib/sorna/rpc-runtime'
            run(['python3','-m','venv','--system-site-packages',runtime])
            run([runtime+'/bin/python3','-m','pip','install','--disable-pip-version-check','--only-binary=:all:','grpcio==1.78.0'],timeout=300)
        step('routing-runtime','Install isolated Xray routing API runtime',routing_runtime)
    step('security-updates','Enable Ubuntu automatic security updates without reboot',automatic_updates)
    step('network','Configure BBR when supported by the current kernel',network_tuning)
    step('dns','Configure and verify DNS resolver',lambda:dns(d))
    if needs_tls:step('certificate','Issue trusted TLS certificate (HTTP port 80 must be reachable)',lambda:certificates(d))
    if any(p.startswith(('vless','trojan','shadowsocks')) for p in protocols):
        step('xray-download','Download official Xray release and verify SHA256',fetch_xray)
        step('xray-config','Validate and start selected Xray listeners',lambda:configure_xray(d))
    if 'hysteria2' in protocols:
        step('hysteria-download','Load verified Hysteria2 release',lambda:fetch_hysteria(d.get('hysteriaArtifacts')))
        step('hysteria-config','Configure and start Hysteria2 TLS listener',lambda:configure_hysteria(d))
    if 'wireguard' in protocols:step('wireguard','Configure kernel WireGuard and NAT',lambda:wireguard(d))
    if any(p.startswith('ssh') for p in protocols):step('ssh','Start dedicated OpenSSH and optional TLS wrapper',lambda:ssh_service(d))
    step('firewall','Allow selected protocol ports without replacing existing firewall',lambda:firewall(d))
    step('panel','Deploy authenticated control plane and web panel',lambda:panel(d))
    step('health','Verify services, local listeners and control-plane health',lambda:health(d))
    if (ROOT/'clients.json').exists():
        sys.path.insert(0,'/usr/local/lib/sorna')
        import control_plane
        control_plane.apply_clients(control_plane.load('clients.json',[]))
    write(ROOT/'installation.json',json.dumps({'target':d['mainServer']['ip'],'version':'0.1','state':'completed'}))
    (ROOT/'protocol-additions.json').unlink(missing_ok=True)
    if pathlib.Path('/var/run/reboot-required').exists():emit('reboot','Ubuntu reports a reboot is required; no reboot was performed','warning')

def read_provision_request():
    if os.environ.get('SORNA_PROVISION_INPUT')=='json-line-v1':
        limit=128*1024*1024
        raw=sys.stdin.buffer.readline(limit+1)
        if len(raw)>limit:raise ValueError('Provisioning input exceeds 128 MiB limit')
        if not raw.endswith(b'\n'):raise ValueError('Incomplete line-framed provisioning input')
        return json.loads(raw)
    return json.load(sys.stdin)

if __name__=='__main__':
    _progress_enabled=True
    try:
        main(read_provision_request())
    except Exception as e:
        emit(current,'Provisioning stopped','failed',str(e))
        sys.exit(1)


