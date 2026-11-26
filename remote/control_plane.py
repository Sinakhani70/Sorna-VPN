"""Local authenticated control plane. State lives in root-only /etc/sorna."""
import datetime
import hashlib
import hmac
import http.cookies
import http.server
import ipaddress
import json
import os
import pathlib
import secrets
import subprocess
import sys
import threading
import tempfile
import time
import uuid
from contextlib import contextmanager
from concurrent.futures import ThreadPoolExecutor
import base64
import ssl
import re
import signal
import socket
import http.client
from urllib.parse import urlencode,quote,urlsplit,urlunsplit,parse_qsl

ROOT=pathlib.Path('/etc/sorna')
WG_CONFIG=pathlib.Path('/etc/wireguard/sorna0.conf')
PROC_ROOT=pathlib.Path('/proc')
SYS_ROOT=pathlib.Path('/sys')
RENEWAL_ROOT=pathlib.Path('/etc/letsencrypt/renewal')
FIREWALL_SCRIPT=pathlib.Path('/usr/local/lib/sorna/firewall.sh')
LOCK=threading.RLock()
SESSIONS={}
ATTEMPTS={}
LOGIN_LOCK=threading.Lock()
MAX_LOGIN_SOURCES=4096

class InstallationInProgress(ValueError):
    pass

@contextmanager
def installation_access():
    """Hold shared access across the complete operation, including remote work."""
    if ROOT.is_symlink():raise ValueError('Invalid control-plane state directory')
    if not ROOT.is_dir():
        yield
        return
    path=ROOT/'installation-access.lock'
    if path.is_symlink():raise ValueError('Invalid installation lock')
    descriptor=os.open(path,os.O_RDWR|os.O_CREAT|getattr(os,'O_NOFOLLOW',0),0o600)
    with os.fdopen(descriptor,'a+b') as handle:
        os.fchmod(handle.fileno(),0o600) if hasattr(os,'fchmod') else os.chmod(path,0o600)
        if os.name!='nt':
            import fcntl
            try:fcntl.flock(handle,fcntl.LOCK_SH|fcntl.LOCK_NB)
            except BlockingIOError as error:raise InstallationInProgress('Server installation is in progress; retry after it completes') from error
        marker=ROOT/'installation.json'
        if (ROOT/'protocol-additions.json').exists() or marker.exists() and json.loads(marker.read_text()).get('state') in ['running','staged']:
            raise InstallationInProgress('Server installation requires completion or recovery; retry after it completes')
        yield

def login_client_address(peer,forwarded=None):
    address=ipaddress.ip_address(peer)
    if address.is_loopback and isinstance(forwarded,str) and len(forwarded)<=64 and '%' not in forwarded:
        try:address=ipaddress.ip_address(forwarded)
        except ValueError:pass
    return str(address.ipv4_mapped or address) if isinstance(address,ipaddress.IPv6Address) else str(address)

def reserve_login_attempt(identifier):
    now=time.monotonic()
    with LOGIN_LOCK:
        if identifier not in ATTEMPTS and len(ATTEMPTS)>=MAX_LOGIN_SOURCES:
            for source in [source for source,values in ATTEMPTS.items() if not values or values[-1]<=now-60]:ATTEMPTS.pop(source,None)
            if len(ATTEMPTS)>=MAX_LOGIN_SOURCES:return False
        recent=[value for value in ATTEMPTS.get(identifier,[]) if value>now-60]
        if len(recent)>=5:return False
        ATTEMPTS[identifier]=recent+[now]
        return True

API_METHODS=frozenset('getServers getClients getProtocols getXrayInbounds getWireguardConfig getSshConfig getTunnels getRoutes getRoutingState getCertificates getLogs getCountryProfiles getManagedDomains getTrafficAnalytics getClientProfileBundle createClient updateClient deleteClient updateClientStatus resetClientTraffic testDns getGlobalDns simulateInstalledRoute testTunnel runDiagnostics'.split())

def api_token_status():
    record=load('api-token.json',{})
    _,revision=session_policy(load('auth.json'))
    active=bool(record.get('digest') and record.get('expiresAt',0)>time.time() and hmac.compare_digest(record.get('authRevision',''),revision))
    return {'enabled':active,'createdAt':record.get('createdAt'),'expiresAt':record.get('expiresAt'),'methods':sorted(API_METHODS)}

def api_token_matches(token):
    if not isinstance(token,str) or not re.fullmatch(r'sorna_api_[A-Za-z0-9_-]{43}',token):return False
    with locked_state():
        record=load('api-token.json',{})
        return api_token_status()['enabled'] and hmac.compare_digest(record.get('digest',''),hashlib.sha256(token.encode()).hexdigest())

def session_policy(auth):
    minutes=auth.get('sessionTimeoutMinutes',30)
    if type(minutes) is not int or not 1<=minutes<=1440:
        raise ValueError('Session timeout must be an integer between 1 and 1440 minutes')
    revision=hashlib.sha256(json.dumps(auth,sort_keys=True).encode()).hexdigest()
    return minutes*60,revision

@contextmanager
def locked_state():
    with LOCK:
        if os.name=='nt':
            yield
        else:
            import fcntl
            with open(ROOT/'state.lock','a+b') as handle:
                os.chmod(ROOT/'state.lock',0o600)
                fcntl.flock(handle,fcntl.LOCK_EX)
                try:yield
                finally:fcntl.flock(handle,fcntl.LOCK_UN)

def load(name,default=None):
    p=ROOT/name
    return json.loads(p.read_text()) if p.exists() else default

def save(name,value):
    p=ROOT/name;tmp=p.with_suffix('.tmp')
    with open(tmp,'w') as stream:
        os.chmod(tmp,0o600);json.dump(value,stream);stream.flush();os.fsync(stream.fileno())
    tmp.replace(p)
    if os.name!='nt':
        descriptor=os.open(str(p.parent),os.O_RDONLY)
        try:os.fsync(descriptor)
        finally:os.close(descriptor)

def recover_wireguard_rotation():
    record=load('wireguard-rotation.json')
    if not record:return False
    if record.get('phase') not in ['prepared','committed']:raise ValueError('Invalid WireGuard rotation journal')
    key_file=ROOT/'wireguard-private.key'
    if key_file.read_text() not in [record['oldKey'],record['newKey']] or WG_CONFIG.read_text() not in [record['oldConfig'],record['newConfig']]:raise ValueError('Newer WireGuard configuration prevents rotation recovery')
    new=record['phase']=='committed';key=record['newKey'] if new else record['oldKey'];config=record['newConfig'] if new else record['oldConfig']
    for path,text in [(key_file,key),(WG_CONFIG,config)]:
        temporary=path.with_suffix('.recovery.tmp')
        try:
            with open(temporary,'w') as stream:
                os.chmod(temporary,0o600);stream.write(text);stream.flush();os.fsync(stream.fileno())
            temporary.replace(path)
            if os.name!='nt':
                directory=os.open(str(path.parent),os.O_RDONLY)
                try:os.fsync(directory)
                finally:os.close(directory)
        finally:temporary.unlink(missing_ok=True)
    active=subprocess.run(['wg','show','sorna0','public-key'],text=True,capture_output=True,timeout=10)
    if active.returncode==0:
        command(['wg','set','sorna0','private-key',str(key_file)])
        expected=command(['wg','pubkey'],key.strip()+'\n')
        if command(['wg','show','sorna0','public-key'])!=expected:raise ValueError('WireGuard recovery key readback mismatch')
    (ROOT/'wireguard-rotation.json').unlink()
    audit('Interrupted WireGuard key rotation '+('committed' if new else 'rolled back'))
    return True

def command(args,input=None,timeout=120):
    if args and args[0]=='systemctl' and any(action in args[1:] for action in ['restart','reload-or-restart','stop','disable']) and any(unit in args[1:] for unit in ['sorna-xray','sorna-xray.service','wg-quick@sorna0','wg-quick@sorna0.service']):
        collect_client_usage(load('clients.json',[]))
    result=subprocess.run(args,input=input,text=True,capture_output=True,timeout=timeout,env={**os.environ,'XRAY_LOCATION_ASSET':str(ROOT)})
    if result.returncode and args==['systemctl','restart','sorna-xray']:
        status=subprocess.run(['systemctl','show','sorna-xray','--property=Result','--value'],text=True,capture_output=True,timeout=10)
        if status.returncode==0 and status.stdout.strip()=='start-limit-hit':
            reset=subprocess.run(['systemctl','reset-failed','sorna-xray'],text=True,capture_output=True,timeout=10)
            if reset.returncode==0:result=subprocess.run(args,input=input,text=True,capture_output=True,timeout=timeout,env={**os.environ,'XRAY_LOCATION_ASSET':str(ROOT)})
    if result.returncode:raise ValueError(f'{args[0]} returned {result.returncode}')
    return result.stdout.strip()

def xray_protocol_ids(settings,accounting=False):
    """Selected listener IDs classified by installed core protocol, not tag text."""
    selected=set(settings.get('selectedProtocolIds',[]))-{'wireguard','ssh-direct','ssh-tls'}
    if not selected:return set()
    installed={row.get('tag'):row for row in load('xray.json',{}).get('inbounds',[])+load('disabled-inbounds.json',[])}
    supported={'vless','trojan','vmess','shadowsocks'} if accounting else {'vless','trojan','vmess','shadowsocks','socks','http','dokodemo-door'}
    legacy={'vless-reality':'vless','vless-ws-tls':'vless','trojan-tls':'trojan'}
    result=set()
    for identifier in selected:
        row=installed.get(identifier)
        protocol=row.get('protocol') if row is not None else legacy.get(identifier)
        if protocol in supported:result.add(identifier)
    return result

def journal_logs(settings):
    units={'sorna-agent.service','nginx.service'}
    if (ROOT/'certificate-coordinator.json').exists():units.add('sorna-certificate-coordinator.service')
    selected=settings.get('selectedProtocolIds',[])
    if xray_protocol_ids(settings):units.add('sorna-xray.service')
    if 'wireguard' in selected:units.add('wg-quick@sorna0.service')
    if 'hysteria2' in selected:units.add('sorna-hysteria.service')
    if any(p in ('ssh-direct','ssh-tls') for p in selected):units.add('sorna-sshd.service')
    if 'ssh-tls' in selected:units.update(['sorna-sshd-tls.service','sorna-stunnel.service'])
    if (settings.get('dns') or {}).get('enableDoh') or (settings.get('dns') or {}).get('enableDot'):units.add('sorna-dnsproxy.service')
    args=['journalctl','--no-pager','--output=json','--lines=200','--since=-24h','--output-fields=MESSAGE,PRIORITY,UNIT,_SYSTEMD_UNIT,__REALTIME_TIMESTAMP,__CURSOR']
    for unit in sorted(units):args+=['--unit',unit]
    try:
        text=command(args);result=[]
        for line in text.splitlines():
            row=json.loads(line)
            if not isinstance(row,dict):continue
            unit=row.get('UNIT') or row.get('_SYSTEMD_UNIT');message=row.get('MESSAGE')
            if unit not in units or not isinstance(message,str):continue
            try:
                priority=int(row.get('PRIORITY','6'))
                timestamp=datetime.datetime.fromtimestamp(int(row['__REALTIME_TIMESTAMP'])/1000000,datetime.timezone.utc).isoformat()
            except (ValueError,TypeError,KeyError,OverflowError,OSError):continue
            severity='error' if priority<=3 else 'warn' if priority==4 else 'debug' if priority==7 else 'info'
            result.append({'id':'journal-'+hashlib.sha256(str(row.get('__CURSOR',line)).encode()).hexdigest()[:24],'timestamp':timestamp,'severity':severity,'category':'system' if unit in ['nginx.service','sorna-agent.service'] else 'protocol','source':unit,'message':message[:4096],'result':'failed' if severity=='error' else 'warning' if severity=='warn' else 'success'})
        return result
    except (ValueError,OSError,subprocess.TimeoutExpired):
        return [{'id':'journal-unavailable','timestamp':datetime.datetime.now(datetime.timezone.utc).isoformat(),'severity':'warn','category':'system','source':'SornaControlPlane','message':'Service journal could not be read; panel audit records remain available','result':'warning'}]

def audit(message):
    logs=load('logs.json',[])
    logs.insert(0,{'id':secrets.token_hex(8),'timestamp':datetime.datetime.now(datetime.timezone.utc).isoformat(),'severity':'audit','category':'audit','source':'SornaControlPlane','message':message,'result':'success'})
    save('logs.json',logs[:1000])

def dns_fingerprint(settings):
    return hashlib.sha256(json.dumps(settings.get('dns') or {},sort_keys=True).encode()).hexdigest()

def wireguard_client_dns(settings):
    if 'wireguardDns' in settings:return settings['wireguardDns']
    dns=settings.get('dns') or {}
    candidates=dns.get('customServers') or [dns.get('primaryDns',''),dns.get('secondaryDns','')]
    result=[]
    for value in candidates:
        if not value:continue
        address=ipaddress.ip_address(value)
        if not address.is_loopback and not address.is_unspecified and not address.is_multicast:result.append(str(address))
    return list(dict.fromkeys(result))

def set_wireguard_dns(value,settings):
    if 'wireguard' not in settings.get('selectedProtocolIds',[]):raise ValueError('WireGuard is not installed')
    if not isinstance(value,str) or len(value)>512:raise ValueError('Invalid WireGuard client DNS')
    servers=[]
    for item in re.split(r'[,\s]+',value.strip()):
        if not item:continue
        try:address=ipaddress.ip_address(item)
        except ValueError:raise ValueError('WireGuard client DNS requires IP addresses')
        if address.is_loopback or address.is_unspecified or address.is_multicast:raise ValueError('Unusable WireGuard client DNS address')
        servers.append(str(address))
    servers=list(dict.fromkeys(servers))
    if len(servers)>8:raise ValueError('At most eight WireGuard client DNS servers are supported')
    previous=dict(settings)
    try:save('settings.json',dict(settings,wireguardDns=servers));audit('WireGuard client DNS updated')
    except Exception:save('settings.json',previous);raise
    return True

def wireguard_profile(settings,client,server_public=None):
    if server_public is None:
        server_private=(ROOT/'wireguard-private.key').read_text().strip()
        server_public=command(['wg','pubkey'],server_private+'\n')
    usable=wireguard_client_dns(settings)
    dns_line='DNS = '+', '.join(usable)+'\n' if usable else ''
    host=settings.get('clientIngressHost') or settings.get('wireguardEndpoint') or settings['host']
    endpoint=f'[{host}]' if ':' in host else host
    psk_line=f'PresharedKey = {client["wgPresharedKey"]}\n' if client.get('wgPresharedKey') else ''
    mtu_line=f'MTU = {client.get("wgClientMtu",1280)}\n'
    return f'[Interface]\nPrivateKey = {client["wgPrivateKey"]}\nAddress = {client["wgAllowedIps"]}\n{dns_line}{mtu_line}\n[Peer]\nPublicKey = {server_public}\n{psk_line}Endpoint = {endpoint}:{settings["ports"]["wireguard"]}\nAllowedIPs = 0.0.0.0/0\nPersistentKeepalive = {client.get("wgPersistentKeepalive",25)}\n'

def client_revision(client):
    return hashlib.sha256(json.dumps(client,sort_keys=True,separators=(',',':')).encode()).hexdigest()

def current_client_profiles(settings,clients):
    result=[];server_public=None;shared=load('cluster-subscriptions.json',{});usage=load('client-usage.json',{})
    for client in clients:
        row=dict(client)
        row.pop('webCreationDigest',None);row.pop('webCreationOperation',None)
        measured=usage.get(client['id'])
        row['trafficMetricsAvailable']=bool(measured and measured.get('available'))
        if measured:
            row['trafficUsedGb']=round(measured.get('totalBytes',0)/1000000000,3)
            row['trafficUsedBytes']=str(measured.get('totalBytes',0))
            row['trafficMeasuredAt']=measured.get('measuredAt')
            row['trafficTrackingStartedAt']=measured.get('trackingStartedAt')
        row['clientRevision']=client_revision(client)
        if row.get('wgPublicKey'):row['wgInboundTag']='wireguard'
        if client['id'] in shared:row['clusterSubscriptionUrl']=panel_url(settings)+'/cluster-sub/'+shared[client['id']]['token']
        if client['id'] in shared:row['profileBundleUrl']=panel_url(settings)+'/cluster-profile/'+shared[client['id']]['token']
        host=settings.get('clientIngressHost') or settings['host']
        endpoint=f'[{host}]' if ':' in host else host
        row['serverIp']=host
        row['inboundLinks']=generated_xray_links(settings,row)
        if 'shadowsocks-2022' in client.get('protocolIds',[]):
            installed=load('xray.json',{}).get('inbounds',[])+load('disabled-inbounds.json',[])
            inbound=next((item for item in installed if item.get('tag')=='shadowsocks-2022'),None)
            if inbound:row['ssPassword']=shadowsocks_account(inbound,client)['password']
        if row.get('sshUsername'):
            row['sshInboundTag']='ssh-tls' if row.get('sshTransport')=='tls' else 'ssh-direct'
            row['sshPort']=settings['ports'].get('ssh-tls' if row.get('sshTransport')=='tls' else 'ssh-direct',row.get('sshPort',2222))
        if row.get('wgPrivateKey'):
            if server_public is None:
                server_private=(ROOT/'wireguard-private.key').read_text().strip()
                server_public=command(['wg','pubkey'],server_private+'\n')
            row['wireguardConfig']=wireguard_profile(settings,row,server_public)
        result.append(row)
    return result

def set_wireguard_endpoint(host,settings):
    if 'wireguard' not in settings.get('selectedProtocolIds',[]):raise ValueError('WireGuard is not installed')
    if not isinstance(host,str) or not host or host!=host.strip() or len(host)>253:raise ValueError('Invalid WireGuard endpoint host')
    try:
        address=ipaddress.ip_address(host)
        if address.is_unspecified or address.is_loopback or address.is_multicast:raise ValueError('Unusable WireGuard endpoint IP')
        host=str(address)
    except ValueError as error:
        if ':' in host or re.fullmatch(r'[0-9.]+',host):raise ValueError('Invalid WireGuard endpoint IP') from error
        if not all(re.fullmatch(r'[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?',label) for label in host.split('.')):raise ValueError('Invalid WireGuard endpoint hostname') from error
        host=host.lower()
    previous=dict(settings)
    settings=dict(settings,wireguardEndpoint=host)
    try:save('settings.json',settings);audit('WireGuard client endpoint updated')
    except Exception:
        save('settings.json',previous);raise
    return True

def change_wireguard_port(port,settings):
    if type(port) is not int or not 1<=port<=65535:raise ValueError('Invalid WireGuard port')
    if 'wireguard' not in settings.get('selectedProtocolIds',[]):raise ValueError('WireGuard is not installed')
    old=settings['ports']['wireguard']
    if port==old:return True
    if port==settings.get('panelPort') or port in [value for key,value in settings['ports'].items() if key!='wireguard']:raise ValueError('Port conflicts with an installed listener')
    metadata=load('tunnel/current/metadata.json',{})
    inventory=load('inventory-tunnels.json',[])
    local_tunnel=metadata.get('side')=='exit' and 'wireguard' in metadata.get('targetPorts',metadata.get('ports',{}))
    assigned_tunnel=any(row.get('exitServerId')==settings.get('nodeId','main') and 'wireguard' in row.get('ports',{}) for row in inventory)
    if local_tunnel or assigned_tunnel:
        raise ValueError('WireGuard port is used by a tunnel; migrate the tunnel target before changing the listener port')
    original=WG_CONFIG.read_text();firewall=FIREWALL_SCRIPT.read_text()
    pattern=r'^ListenPort[ \t]*=[ \t]*'+str(old)+r'[ \t]*$'
    if len(re.findall(pattern,original,re.MULTILINE))!=1:raise ValueError('WireGuard configuration and stored port differ')
    def rule(value):return ['INPUT','-p','udp','--dport',str(value),'-m','comment','--comment','sorna','-j','ACCEPT']
    old_tail=' '.join(rule(old));new_tail=' '.join(rule(port))
    if 'iptables -C '+old_tail not in firewall or 'iptables -I '+old_tail not in firewall:raise ValueError('Owned WireGuard firewall rule is unavailable')
    for line in command(['ss','-H','-lun']).splitlines():
        fields=line.split()
        if len(fields)>3 and fields[3].rsplit(':',1)[-1]==str(port):raise ValueError('UDP port is already in use')
    enabled='wireguard' not in settings.get('disabledProtocolIds',[])
    if enabled:
        command(['systemctl','is-active','--quiet','wg-quick@sorna0'])
        if int(command(['wg','show','sorna0','listen-port']))!=old:raise ValueError('Runtime WireGuard port differs from stored configuration')
    def exists(value):
        status=subprocess.run(['iptables','-C',*rule(value)],capture_output=True,timeout=10).returncode
        if status not in [0,1]:raise ValueError('Firewall rule could not be checked')
        return status==0
    def write(path,text,mode):
        temporary=path.with_suffix('.sorna.tmp')
        try:temporary.write_text(text);temporary.chmod(mode);temporary.replace(path)
        finally:temporary.unlink(missing_ok=True)
    def restore_rule(value,present):
        if exists(value)!=present:command(['iptables','-I' if present else '-D',*rule(value)])
        if exists(value)!=present:raise ValueError('Firewall recovery could not be verified')
    def restore_runtime():
        command(['wg','set','sorna0','listen-port',str(old)])
        if int(command(['wg','show','sorna0','listen-port']))!=old:raise ValueError('WireGuard runtime recovery could not be verified')
    previous=json.loads(json.dumps(settings));added=False;removed=False;runtime=False
    try:
        if not exists(port):
            added=True;command(['iptables','-I',*rule(port)])
        if enabled:
            runtime=True;command(['wg','set','sorna0','listen-port',str(port)])
            if int(command(['wg','show','sorna0','listen-port']))!=port:raise ValueError('New WireGuard port could not be verified')
        write(WG_CONFIG,re.sub(pattern,f'ListenPort = {port}',original,flags=re.MULTILINE),0o600)
        write(FIREWALL_SCRIPT,firewall.replace(old_tail,new_tail),0o700)
        settings['ports']['wireguard']=port;save('settings.json',settings)
        if exists(old):
            removed=True;command(['iptables','-D',*rule(old)])
        audit(f'WireGuard port changed from {old} to {port}');return True
    except Exception as error:
        failures=[]
        actions=[lambda:write(WG_CONFIG,original,0o600),lambda:write(FIREWALL_SCRIPT,firewall,0o700),lambda:save('settings.json',previous)]
        if runtime:actions.append(restore_runtime)
        if removed:actions.append(lambda:restore_rule(old,True))
        if added:actions.append(lambda:restore_rule(port,False))
        for action in actions:
            try:action()
            except Exception as recovery:failures.append(str(recovery))
        if failures:raise ValueError('WireGuard port migration failed; recovery incomplete: '+'; '.join(failures)) from error
        raise

def cpu_metrics():
    unavailable={'cpuUsage':0,'cpuMetricsAvailable':False}
    try:
        lines=(PROC_ROOT/'stat').read_text().splitlines();fields=lines[0].split()
        if fields[0]!='cpu' or len(fields)<9:return unavailable
        counters=[int(value) for value in fields[1:9]]
        count=sum(bool(re.match(r'^cpu\d+\s',line)) for line in lines)
        boot=(PROC_ROOT/'sys/kernel/random/boot_id').read_text().strip();now=time.monotonic()
        previous=load('cpu-sample.json',{})
        save('cpu-sample.json',{'boot':boot,'at':now,'count':count,'counters':counters})
        if previous.get('boot')!=boot or previous.get('count')!=count or not .1<=now-previous.get('at',now)<=300:return unavailable
        old=previous['counters']
        if len(old)!=8 or any(new<before for new,before in zip(counters,old)):return unavailable
        delta=[new-before for new,before in zip(counters,old)];total=sum(delta)
        if total<=0:return unavailable
        busy=total-delta[3]-delta[4]
        return {'cpuUsage':round(busy/total*100,1),'cpuMetricsAvailable':True}
    except (OSError,ValueError,KeyError,IndexError,TypeError):return unavailable

def network_rates():
    unavailable={'networkRxMbps':0,'networkTxMbps':0,'networkMetricsAvailable':False}
    try:
        interfaces=set()
        for line in (PROC_ROOT/'net/route').read_text().splitlines()[1:]:
            fields=line.split()
            if len(fields)>3 and fields[1]=='00000000' and int(fields[3],16)&1:interfaces.add(fields[0])
        ipv6=PROC_ROOT/'net/ipv6_route'
        if ipv6.exists():
            for line in ipv6.read_text().splitlines():
                fields=line.split()
                if len(fields)>=10 and fields[0]=='0'*32 and fields[1]=='00':interfaces.add(fields[-1])
        interfaces-={'lo','sorna0'}
        counters={}
        for line in (PROC_ROOT/'net/dev').read_text().splitlines()[2:]:
            name,values=line.split(':',1);name=name.strip();fields=values.split()
            if name in interfaces:counters[name]=[int(fields[0]),int(fields[8])]
        if not counters:return unavailable
        boot=(PROC_ROOT/'sys/kernel/random/boot_id').read_text().strip();now=time.monotonic()
        previous=load('network-sample.json',{})
        save('network-sample.json',{'boot':boot,'at':now,'counters':counters})
        elapsed=now-previous.get('at',now)
        if previous.get('boot')!=boot or set(previous.get('counters',{}))!=set(counters) or not .1<=elapsed<=300:return unavailable
        old=previous['counters']
        if any(counters[name][i]<old[name][i] for name in counters for i in [0,1]):return unavailable
        return {'networkRxMbps':round(sum(counters[name][0]-old[name][0] for name in counters)*8/elapsed/1000000,3),'networkTxMbps':round(sum(counters[name][1]-old[name][1] for name in counters)*8/elapsed/1000000,3),'networkMetricsAvailable':True}
    except (OSError,ValueError,KeyError,IndexError,TypeError):return unavailable

def service_counter_epoch(unit):
    pid=command(['systemctl','show','--property=MainPID','--value',unit],timeout=10)
    if not pid.isdigit() or int(pid)<1:raise ValueError('Traffic service is not running')
    stat=(PROC_ROOT/pid/'stat').read_text();tail=stat[stat.rfind(')')+2:].split()
    if len(tail)<20:raise ValueError('Traffic process identity unavailable')
    return (PROC_ROOT/'sys/kernel/random/boot_id').read_text().strip()+':'+pid+':'+tail[19]

def traffic_counters(settings):
    counters={};available=set();selected=settings.get('selectedProtocolIds',[])
    xray_protocols=xray_protocol_ids(settings,accounting=True)
    if xray_protocols:
        try:
            cfg=load('xray.json',{});api=cfg.get('api',{});address=api.get('listen','')
            policy=cfg.get('policy',{}).get('levels',{}).get('0',{})
            if 'StatsService' not in api.get('services',[]) or not re.fullmatch(r'127\.0\.0\.1:[0-9]{1,5}',address) or not all(policy.get(field) is True for field in ['statsUserUplink','statsUserDownlink']):raise ValueError('Xray user statistics are not enabled')
            epoch=service_counter_epoch('sorna-xray')
            output=command(['/usr/local/bin/xray','api','statsquery','--server='+address,'-pattern','user>>>','-timeout','10'],timeout=15)
            if len(output)>4*1024*1024:raise ValueError('Xray statistics response exceeds limit')
            rows=json.loads(output).get('stat',[])
            if not isinstance(rows,list):raise ValueError('Invalid Xray statistics response')
            seen=set()
            for row in rows:
                match=re.fullmatch(r'user>>>(cli-[0-9a-f]{16})>>>traffic>>>(uplink|downlink)',row.get('name',''))
                if not match:continue
                value=row.get('value',0)
                if type(value) is int:pass
                elif isinstance(value,str) and value.isdigit():value=int(value)
                else:raise ValueError('Invalid Xray traffic counter')
                if not 0<=value<2**63 or row['name'] in seen:raise ValueError('Invalid or duplicate Xray traffic counter')
                seen.add(row['name']);counters[(match[1],'xray-'+match[2])]=(epoch,value)
            available.update(xray_protocols)
        except Exception:
            counters={key:value for key,value in counters.items() if not key[1].startswith('xray-')}
    if 'wireguard' in selected:
        try:
            if 'wireguard' in settings.get('disabledProtocolIds',[]):available.add('wireguard')
            else:
                epoch=(PROC_ROOT/'sys/kernel/random/boot_id').read_text().strip()+':'+(SYS_ROOT/'class/net/sorna0/ifindex').read_text().strip()
                rows=command(['wg','show','sorna0','transfer'],timeout=10).splitlines()
                peers={}
                for row in rows:
                    fields=row.split()
                    if len(fields)!=3 or fields[0] in peers or any(not value.isdigit() or int(value)>=2**64 for value in fields[1:]):raise ValueError('Invalid WireGuard transfer response')
                    peers[fields[0]]=int(fields[1])+int(fields[2])
                for client in load('clients.json',[]):
                    key=client.get('wgPublicKey')
                    if key in peers:counters[(client['id'],'wireguard-'+key)]=(epoch,peers[key])
                available.add('wireguard')
        except Exception:
            counters={key:value for key,value in counters.items() if not key[1].startswith('wireguard-')}
    if 'hysteria2' in selected:
        try:
            if 'hysteria2' in settings.get('disabledProtocolIds',[]):available.add('hysteria2')
            else:
                config=load('hysteria.json',{}).get('trafficStats',{})
                if config.get('listen')!='127.0.0.1:8093' or not isinstance(config.get('secret'),str) or len(config['secret'])<24:raise ValueError('Hysteria statistics endpoint unavailable')
                epoch=service_counter_epoch('sorna-hysteria')
                connection=http.client.HTTPConnection('127.0.0.1',8093,timeout=5)
                try:
                    connection.request('GET','/traffic',headers={'Authorization':config['secret']})
                    response=connection.getresponse();raw=response.read(4*1024*1024+1)
                    if response.status!=200 or len(raw)>4*1024*1024:raise ValueError('Hysteria statistics unavailable')
                    rows=json.loads(raw)
                finally:connection.close()
                if not isinstance(rows,dict):raise ValueError('Invalid Hysteria statistics')
                for identifier,row in rows.items():
                    if not re.fullmatch(r'cli-[0-9a-f]{16}',identifier):continue
                    if not isinstance(row,dict) or any(type(row.get(key)) is not int or not 0<=row[key]<2**63 for key in ['tx','rx']):raise ValueError('Invalid Hysteria traffic counter')
                    counters[(identifier,'hysteria-uplink')]=(epoch,row['tx'])
                    counters[(identifier,'hysteria-downlink')]=(epoch,row['rx'])
                available.add('hysteria2')
        except Exception:
            counters={key:value for key,value in counters.items() if not key[1].startswith('hysteria-')}
    return counters,available

def record_traffic_history(state,observed,unattributed,available,settings,now,peak):
    hour=int(now.timestamp())//3600*3600
    history=state.setdefault('_analytics',{'version':1,'startedAt':now.isoformat(),'hours':{},'unattributedBytes':0})
    if history.get('version')!=1:raise ValueError('Unsupported traffic history version')
    history['hours']={key:row for key,row in history['hours'].items() if hour-30*86400<int(key)<=hour}
    row=history['hours'].setdefault(str(hour),{'uploadBytes':0,'downloadBytes':0,'wireguardBytes':0,'peakObservedMbps':0,'samples':0})
    for key,value in observed.items():row[key]+=value
    row['peakObservedMbps']=max(row['peakObservedMbps'],peak)
    row['samples']+=1;row['lastSampleAt']=now.isoformat()
    row['unattributedBytes']=row.get('unattributedBytes',0)+unattributed
    row['availableProtocols']=sorted(available)
    row['missingProtocols']=sorted(set(row.get('missingProtocols',[])) | (set(settings.get('selectedProtocolIds',[]))-available))
    history['unattributedBytes']+=unattributed

def traffic_analytics(period,settings):
    periods={'1h':1,'24h':24,'7d':168,'30d':720}
    if period not in periods:raise ValueError('Invalid traffic period')
    now=datetime.datetime.now(datetime.timezone.utc);hour=int(now.timestamp())//3600*3600
    history=load('client-usage.json',{}).get('_analytics',{})
    rows=[dict(row,at=int(key)) for key,row in history.get('hours',{}).items() if hour-(periods[period]-1)*3600<=int(key)<=hour]
    rows.sort(key=lambda row:row['at'])
    def sums(values):return {key:sum(row.get(key,0) for row in values) for key in ['uploadBytes','downloadBytes','wireguardBytes']}
    daily={}
    for key,row in history.get('hours',{}).items():
        if not hour-7*86400<int(key)<=hour:continue
        day=datetime.datetime.fromtimestamp(int(key),datetime.timezone.utc).date().isoformat()
        target=daily.setdefault(day,{'day':day,'uploadBytes':0,'downloadBytes':0,'wireguardBytes':0})
        for field in ['uploadBytes','downloadBytes','wireguardBytes']:target[field]+=row.get(field,0)
    totals=sums(rows)
    return {'period':period,'bucketSeconds':3600,'startedAt':history.get('startedAt'),'measuredAt':now.isoformat(),
            'historyAvailable':bool(rows),'complete':bool(rows) and all(not row.get('missingProtocols') and not row.get('unattributedBytes') for row in rows),
            'totals':totals,'peakObservedMbps':max((row.get('peakObservedMbps',0) for row in rows),default=None),
            'hours':rows,'daily':[daily[key] for key in sorted(daily)],'unattributedBytes':history.get('unattributedBytes',0),
            'directionalScope':'Xray only; WireGuard counters are combined; SSH accounting unavailable',
            'scope':'This node; hourly observed counter deltas, not a shared cluster quota or a packet-accurate rolling window'}

def collect_client_usage(clients):
    if not clients:return
    settings=load('settings.json',{});counters,available=traffic_counters(settings)
    state=load('client-usage.json',{});instant=datetime.datetime.now(datetime.timezone.utc);now=instant.isoformat()
    histogram={'uploadBytes':0,'downloadBytes':0,'wireguardBytes':0};unattributed=0;peak=0
    grouped={}
    for (identifier,source),measurement in counters.items():grouped.setdefault(identifier,{})[source]=measurement
    if len(state)>50000:raise ValueError('Client usage archive requires maintenance')
    for client in clients:
        record=state.setdefault(client['id'],{'totalBytes':0,'sources':{},'trackingStartedAt':now})
        try:elapsed=(instant-datetime.datetime.fromisoformat(record.get('measuredAt',''))).total_seconds()
        except (ValueError,TypeError):elapsed=0
        protocols=client.get('protocolIds',[])
        record['available']=bool(protocols) and all(protocol in available for protocol in protocols)
        observed=False
        for source,(epoch,value) in grouped.get(client['id'],{}).items():
            previous=record['sources'].get(source)
            delta=value-previous['value'] if previous and previous['epoch']==epoch and value>=previous['value'] else value
            if previous and 0<elapsed<=300:
                field='uploadBytes' if source in ['xray-uplink','hysteria-uplink'] else 'downloadBytes' if source in ['xray-downlink','hysteria-downlink'] else 'wireguardBytes'
                histogram[field]+=delta;peak+=delta*8/elapsed/1000000
            else:unattributed+=delta
            record['totalBytes']+=delta;record['sources'][source]={'epoch':epoch,'value':value};observed=True
        # Key rotations keep cumulative totals but do not keep every retired peer key forever.
        expected={'xray-uplink','xray-downlink','hysteria-uplink','hysteria-downlink','wireguard-'+client.get('wgPublicKey','')}
        record['sources']={key:value for key,value in record['sources'].items() if key in expected}
        if record['available'] or observed:record['measuredAt']=now
    record_traffic_history(state,histogram,unattributed,available,settings,instant,peak)
    save('client-usage.json',state)

def shadowsocks_account(inbound,client):
    method=inbound.get('settings',{}).get('method')
    lengths={'2022-blake3-aes-128-gcm':16,'2022-blake3-aes-256-gcm':32}
    if method not in lengths:raise ValueError('Unsupported managed Shadowsocks method')
    server=inbound['settings'].get('password','')
    try:decoded=base64.b64decode(server,validate=True)
    except (ValueError,TypeError):raise ValueError('Invalid installed Shadowsocks server key')
    if len(decoded)!=lengths[method]:raise ValueError('Invalid installed Shadowsocks server key length')
    if inbound['tag']=='shadowsocks-2022' and client.get('ssPassword') is not None:
        password=client['ssPassword']
        try:user_key=base64.b64decode(password,validate=True)
        except (ValueError,TypeError):raise ValueError('Invalid Shadowsocks account key')
        if len(user_key)!=lengths[method] or base64.b64encode(user_key).decode()!=password:raise ValueError('Invalid Shadowsocks account key length or encoding')
        return {'password':password,'email':client['id']}
    # Stable per-account and per-listener key derived from the existing random secret.
    secret=client['trojanPassword']
    key=hmac.new(secret.encode(),('sorna-shadowsocks:'+inbound['tag']).encode(),hashlib.sha256).digest()[:lengths[method]]
    return {'password':base64.b64encode(key).decode(),'email':client['id']}

def apply_clients(clients):
    # Capture the old engine's cumulative counters before a restart resets them.
    collect_client_usage(load('clients.json',[]))
    cfg=load('xray.json')
    if cfg:
        disabled=load('settings.json',{}).get('disabledProtocolIds',[])
        # Retain disabled listeners in separate state so re-enabling preserves their settings.
        inactive=load('disabled-inbounds.json',[])
        all_inbounds=list({i['tag']:i for i in inactive+cfg['inbounds']}.values())
        cfg['inbounds']=[i for i in all_inbounds if i['tag'] not in disabled]
        inactive=[i for i in all_inbounds if i['tag'] in disabled]
        for inbound in cfg['inbounds']:
            if inbound.get('protocol') not in ['vless','vmess','trojan','shadowsocks']:continue
            inbound['settings']['clients']=[]
            for c in clients:
                if c['status']!='ACTIVE' or inbound['tag'] not in c.get('protocolIds',[]):continue
                user=shadowsocks_account(inbound,c) if inbound['protocol']=='shadowsocks' else {'password':c['trojanPassword']} if inbound['protocol']=='trojan' else {'id':c['uuid']}
                user['email']=c['id']
                stream=inbound.get('streamSettings',{})
                if inbound['protocol']=='vless' and stream.get('security')=='reality' and stream.get('network','tcp') in ['tcp','raw']:user['flow']='xtls-rprx-vision'
                inbound['settings']['clients'].append(user)
        candidate=ROOT/'xray-candidate.json';candidate.write_text(json.dumps(cfg));candidate.chmod(0o600)
        command(['/usr/local/bin/xray','run','-test','-config',str(candidate)])
        previous=(ROOT/'xray.json').read_bytes() if (ROOT/'xray.json').exists() else None
        candidate.replace(ROOT/'xray.json')
        try:command(['systemctl','restart','sorna-xray'])
        except Exception:
            if previous is not None:
                (ROOT/'xray.json').write_bytes(previous)
                command(['systemctl','restart','sorna-xray'])
            raise
        save('disabled-inbounds.json',inactive)
    apply_wireguard_clients(clients)
    apply_ssh_membership(clients)
    apply_hysteria_clients(clients)

def hysteria_auth(clients):
    users={row['id']:row['trojanPassword'] for row in clients if row.get('status')=='ACTIVE' and 'hysteria2' in row.get('protocolIds',[])}
    return {'type':'userpass','userpass':users} if users else {'type':'command','command':'/usr/bin/false'}

def recover_hysteria_account_change(apply_runtime=True):
    record=load('hysteria-account-change.json')
    if not record:return False
    if not isinstance(record,dict) or any(not isinstance(record.get(key),dict) for key in ['oldConfig','newConfig']):raise ValueError('Invalid Hysteria account recovery record')
    config=load('hysteria.json',{})
    if config not in [record['oldConfig'],record['newConfig']]:raise ValueError('Newer Hysteria configuration prevents account recovery')
    previous=json.loads(json.dumps(config))
    config['auth']=hysteria_auth(load('clients.json',[]))
    settings=load('settings.json',{})
    if apply_runtime and 'hysteria2' not in settings.get('disabledProtocolIds',[]):
        collect_client_usage(load('clients.json',[]))
    save('hysteria-account-change.json',{'oldConfig':previous,'newConfig':config})
    save('hysteria.json',config)
    if apply_runtime and 'hysteria2' not in settings.get('disabledProtocolIds',[]):
        command(['systemctl','restart','sorna-hysteria'])
        command(['systemctl','is-active','--quiet','sorna-hysteria'])
    (ROOT/'hysteria-account-change.json').unlink()
    return True

def apply_hysteria_clients(clients):
    settings=load('settings.json',{})
    if 'hysteria2' not in settings.get('selectedProtocolIds',[]):return
    config=load('hysteria.json',{})
    if config.get('auth',{}).get('type')!='userpass' and config.get('auth')!={'type':'command','command':'/usr/bin/false'}:raise ValueError('Installed Hysteria user authentication is unavailable')
    previous=json.loads(json.dumps(config))
    config['auth']=hysteria_auth(clients)
    if config==previous:return
    if 'hysteria2' not in settings.get('disabledProtocolIds',[]):
        collect_client_usage(load('clients.json',[]))
    # The caller commits clients.json afterwards. Keep this marker until the next
    # recovery can derive authentication from that authoritative account list.
    save('hysteria-account-change.json',{'oldConfig':previous,'newConfig':config})
    save('hysteria.json',config)
    if 'hysteria2' in settings.get('disabledProtocolIds',[]):return
    try:
        command(['systemctl','restart','sorna-hysteria'])
        command(['systemctl','is-active','--quiet','sorna-hysteria'])
    except Exception:
        save('hysteria.json',previous)
        command(['systemctl','restart','sorna-hysteria'])
        command(['systemctl','is-active','--quiet','sorna-hysteria'])
        (ROOT/'hysteria-account-change.json').unlink()
        raise

def check_hysteria_listener(settings,timeout=5):
    port=settings.get('ports',{}).get('hysteria2')
    if type(port) is not int or not 1<=port<=65535:raise ValueError('Hysteria UDP port is unavailable')
    deadline=time.monotonic()+timeout
    while True:
        command(['systemctl','is-active','--quiet','sorna-hysteria'])
        pid=command(['systemctl','show','sorna-hysteria','--property=MainPID','--value']).strip()
        if pid.isdigit() and int(pid)>0:
            for line in command(['ss','-H','-lunp']).splitlines():
                fields=line.split()
                if len(fields)>3 and fields[3].rsplit(':',1)[-1]==str(port) and re.search(r'\bpid='+re.escape(pid)+r',',line):
                    return
        if time.monotonic()>=deadline:
            raise ValueError('Hysteria UDP listener is unavailable or belongs to another process')
        time.sleep(min(0.1,max(0,deadline-time.monotonic())))

def recover_hysteria_service_change(apply_runtime=True):
    record=load('hysteria-service-change.json')
    if not record:return False
    if not isinstance(record,dict) or record.get('phase') not in ['prepared','committed'] or any(not isinstance(record.get(key),dict) for key in ['oldSettings','newSettings']):raise ValueError('Invalid Hysteria recovery record')
    current=load('settings.json',{})
    if current not in [record['oldSettings'],record['newSettings']]:raise ValueError('Newer settings prevent Hysteria service recovery')
    settings=record['newSettings'] if record['phase']=='committed' else record['oldSettings']
    enabled='hysteria2' not in settings.get('disabledProtocolIds',[])
    save('settings.json',settings)
    if apply_runtime:
        command(['systemctl','enable' if enabled else 'disable','--now','sorna-hysteria'])
        if enabled:check_hysteria_listener(settings)
    else:command(['systemctl','enable' if enabled else 'disable','sorna-hysteria'])
    (ROOT/'hysteria-service-change.json').unlink()
    return True

def set_hysteria_enabled(settings,desired):
    disabled=set(settings.get('disabledProtocolIds',[]))
    previous=json.loads(json.dumps(settings))
    if desired:disabled.discard('hysteria2')
    else:disabled.add('hysteria2')
    updated=dict(settings,disabledProtocolIds=sorted(disabled))
    if not desired and 'hysteria2' not in settings.get('disabledProtocolIds',[]):
        collect_client_usage(load('clients.json',[]))
    record={'phase':'prepared','oldSettings':previous,'newSettings':updated}
    save('hysteria-service-change.json',record)
    try:
        command(['systemctl','enable' if desired else 'disable','--now','sorna-hysteria'])
        if desired:
            check_hysteria_listener(settings)
        save('settings.json',updated)
        save('hysteria-service-change.json',dict(record,phase='committed'))
        (ROOT/'hysteria-service-change.json').unlink()
    except Exception:
        recover_hysteria_service_change()
        raise
    try:audit('Hysteria protocol state changed')
    except Exception:print('Hysteria state changed; audit persistence failed.',file=sys.stderr,flush=True)
    return True

def apply_ssh_membership(clients):
    settings=load('settings.json',{})
    selected=settings.get('selectedProtocolIds',[])
    # Verify identity before granting access through either transport.
    for client in clients:
        if client.get('sshUsername') and client.get('status')=='ACTIVE':verify_managed_ssh_identity(client)
    for protocol in ['ssh-direct','ssh-tls']:
        if protocol not in selected:continue
        group='sorna-'+protocol
        command(['groupadd','-f',group])
        output=command(['getent','group',group]).strip().split(':')
        existing=set(filter(None,output[-1].split(',')))
        if any(not re.fullmatch(r'sv[a-z0-9_]{1,28}',username) for username in existing):raise ValueError('Unmanaged member found in a dedicated SSH access group')
        wanted={c['sshUsername'] for c in clients if c.get('sshUsername') and c.get('status')=='ACTIVE' and protocol in c.get('protocolIds',[]) and protocol not in settings.get('disabledProtocolIds',[])}
        if any(not re.fullmatch(r'sv[a-z0-9_]{1,28}',username) for username in wanted):raise ValueError('Invalid managed SSH username')
        for username in existing-wanted:command(['gpasswd','-d',username,group])
        for username in wanted-existing:command(['usermod','-aG',group,username])
        # End sessions when a transport grant is revoked; shared Unix users retain other grants.
        for username in existing-wanted:subprocess.run(['pkill','-TERM','-u',username],capture_output=True)

def apply_wireguard_clients(clients,apply_runtime=True):
    if apply_runtime:collect_client_usage(load('clients.json',[]))
    settings=load('settings.json',{})
    if 'wireguard' in settings.get('selectedProtocolIds',[]):
        config=pathlib.Path('/etc/wireguard/sorna0.conf')
        base=config.read_text().split('[Peer]')[0].rstrip()+'\n'
        for c in clients:
            if c['status']=='ACTIVE' and c.get('wgPublicKey') and c.get('wgEnabled',True):
                psk_line=f'PresharedKey = {c["wgPresharedKey"]}\n' if c.get('wgPresharedKey') else ''
                base+=f'\n[Peer]\nPublicKey = {c["wgPublicKey"]}\n{psk_line}AllowedIPs = {c["wgAllowedIps"]}\n'
        temporary=config.with_suffix('.peers.tmp')
        try:
            with open(temporary,'w') as stream:
                os.chmod(temporary,0o600);stream.write(base);stream.flush();os.fsync(stream.fileno())
            temporary.replace(config)
            if os.name!='nt':
                directory=os.open(str(config.parent),os.O_RDONLY)
                try:os.fsync(directory)
                finally:os.close(directory)
        finally:temporary.unlink(missing_ok=True)
        # syncconf avoids dropping established peers on changes.
        if not apply_runtime or 'wireguard' in settings.get('disabledProtocolIds',[]):return
        stripped=command(['wg-quick','strip','sorna0'])
        sync=ROOT/'wg-sync.conf';sync.write_text(stripped);sync.chmod(0o600)
        try:
            command(['wg','syncconf','sorna0',str(sync)])
            expected={client['wgPublicKey'] for client in clients if client['status']=='ACTIVE' and client.get('wgPublicKey') and client.get('wgEnabled',True)}
            actual=set(command(['wg','show','sorna0','peers']).splitlines())
            if actual!=expected:raise ValueError('Running WireGuard peer readback did not match the requested account configuration')
            allowed={}
            for line in command(['wg','show','sorna0','allowed-ips']).splitlines():
                fields=line.split()
                if len(fields)<2:raise ValueError('WireGuard returned invalid peer address data')
                allowed[fields[0]]=fields[1:]
            expected_addresses={client['wgPublicKey']:[client['wgAllowedIps']] for client in clients if client.get('wgPublicKey') in expected} if expected else {}
            if allowed!=expected_addresses:raise ValueError('Running WireGuard peer addresses did not match the requested account configuration')
        finally:sync.unlink(missing_ok=True)

def recover_wireguard_peer_change():
    record=load('wireguard-peer-change.json')
    if not record:return False
    if record.get('phase') not in ['prepared','committed']:raise ValueError('Invalid WireGuard peer recovery record')
    clients=load('clients.json',[]);current=next((row for row in clients if row['id']==record['clientId']),None)
    if not current or client_revision(current) not in [client_revision(record['oldClient']),client_revision(record['newClient'])]:raise ValueError('Newer client change prevents WireGuard peer recovery')
    restored=record['newClient'] if record['phase']=='committed' else record['oldClient']
    clients=[restored if row['id']==record['clientId'] else row for row in clients]
    active=subprocess.run(['wg','show','sorna0','public-key'],capture_output=True,timeout=10).returncode==0
    apply_wireguard_clients(clients,active);save('clients.json',clients)
    (ROOT/'wireguard-peer-change.json').unlink()
    audit('Interrupted WireGuard peer change recovered '+record['clientId']);return True

def recover_wireguard_service_change(apply_runtime=True):
    record=load('wireguard-service-change.json')
    if not record:return False
    if record.get('phase') not in ['prepared','committed']:raise ValueError('Invalid WireGuard service recovery record')
    current=load('settings.json',{})
    if current not in [record['oldSettings'],record['newSettings']]:raise ValueError('Newer settings prevent WireGuard service recovery')
    committed=record['phase']=='committed'
    settings=record['newSettings'] if committed else record['oldSettings']
    enabled=record['desired'] if committed else record['oldEnabled']
    active=record['desired'] if committed else record['oldActive']
    save('settings.json',settings)
    command(['systemctl','enable' if enabled else 'disable','wg-quick@sorna0'])
    if apply_runtime:
        command(['systemctl','start' if active else 'stop','wg-quick@sorna0'])
        actual=subprocess.run(['systemctl','is-active','--quiet','wg-quick@sorna0'],capture_output=True,timeout=15).returncode==0
        if actual!=active:raise ValueError('WireGuard service recovery state mismatch')
    (ROOT/'wireguard-service-change.json').unlink()
    try:audit('Interrupted WireGuard service state recovered')
    except Exception:print('WireGuard state recovered; audit persistence failed.',file=sys.stderr,flush=True)
    return True

def recover_wireguard_state(apply_service_runtime=True):
    if (ROOT/'dns-change.json').exists():
        import provision
        provision.recover_dns_transaction()
    recover_ssh_daemon_change(apply_service_runtime)
    recover_xray_inbound_change(apply_service_runtime)
    recover_routing_change(apply_service_runtime)
    recover_country_routing(apply_service_runtime)
    recover_wireguard_rotation()
    recover_wireguard_peer_change()
    recover_wireguard_service_change(apply_service_runtime)
    recover_hysteria_service_change(apply_service_runtime)
    recover_hysteria_account_change(apply_service_runtime)

def panel_url(settings):
    host=settings.get('domain') or settings['host']
    if ':' in host:host=f'[{host}]'
    return f'{"https" if settings.get("panelTls",True) else "http"}://{host}:{settings["panelPort"]}'

def cluster_subscription_links(record,profiles=False):
    links=[]
    for source in record['sources']:
        url=urlsplit(source['url']);connection=http.client.HTTPConnection(source['host'],url.port or 443,timeout=10)
        try:
            raw=socket.create_connection((source['host'],url.port or 443),timeout=10)
            try:connection.sock=ssl.create_default_context().wrap_socket(raw,server_hostname=url.hostname)
            except Exception:raw.close();raise
            request_path=url.path.replace('/sub/','/profile/',1) if profiles else url.path
            connection.request('GET',request_path,headers={'Host':url.netloc,'Accept':'application/json' if profiles else 'text/plain'})
            response=connection.getresponse()
            if response.status==404:continue
            if response.status!=200:raise ValueError('Subscription node is unavailable')
            body=response.read(262145)
            if len(body)>262144:raise ValueError('Subscription response is oversized')
            if profiles:
                profile=json.loads(body)
                if not isinstance(profile,dict) or profile.get('clientId')!=record['clientId']:raise ValueError('Remote profile identity mismatch')
                links.append(profile);continue
            decoded=base64.b64decode(body,validate=True).decode('utf-8')
            for uri in decoded.splitlines():
                if urlsplit(uri).scheme not in ['vless','trojan','vmess','ss','hysteria2']:raise ValueError('Invalid remote subscription profile')
                if uri not in links:links.append(uri)
        finally:connection.close()
    return links

def downloadable_client_profile(settings,client):
    profile={'clientId':client['id'],'serverId':settings.get('nodeId','main'),'serverHost':client['serverIp'],'name':client['name'],'links':generated_xray_links(settings,client,False) if settings.get('xrayInboundTunnels') or settings.get('hysteriaTunnelId') else client['inboundLinks']}
    if client.get('wireguardConfig'):profile['wireguardConfig']=client['wireguardConfig']
    if client.get('sshUsername'):profile['ssh']={key:client.get(key,'') for key in ['sshUsername','sshPassword','sshPort','sshTransport','sshSni']}
    return profile

def rewrite_xray_share_endpoint(value,host,port,expected_port):
    if value.startswith('vmess://'):
        try:
            if len(value)>65536:raise ValueError('Oversized VMess profile')
            payload=json.loads(base64.b64decode(value[8:],validate=True).decode('utf-8'))
            if not isinstance(payload,dict) or type(payload.get('port')) not in [str,int] or not re.fullmatch(r'[0-9]{1,5}',str(payload['port'])) or int(payload['port'])!=expected_port:raise ValueError('VMess target port mismatch')
        except (ValueError,KeyError,TypeError,UnicodeError) as error:raise ValueError('Invalid VMess tunnel profile or target port') from error
        payload.update(add=host,port=str(port))
        return 'vmess://'+base64.b64encode(json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode()).decode()
    uri=urlsplit(value)
    if uri.scheme not in ['vless','trojan','ss','hysteria2'] or '@' not in uri.netloc:raise ValueError('Invalid source tunnel profile')
    if uri.port!=expected_port:raise ValueError('Tunnel target no longer matches the installed protocol port')
    endpoint=f'[{host}]' if ':' in host else host
    return urlunsplit((uri.scheme,uri.netloc.rsplit('@',1)[0]+'@'+endpoint+':'+str(port),uri.path,uri.query,uri.fragment))

def tunnel_client_profiles(profiles):
    definitions=load('inventory-tunnels.json',[])
    if not definitions:return []
    health={row['id']:row for row in cluster_tunnel_inventory()}
    if definitions!=load('inventory-tunnels.json',[]):raise ValueError('Tunnel configuration changed during profile export; retry')
    peers={peer['nodeId']:peer['host'] for peer in load('inventory-peers.json',[])}
    settings=load('settings.json',{})
    peers[settings.get('nodeId','main')]=settings.get('host','')
    result=[]
    for tunnel in definitions:
        if health.get(tunnel['id'],{}).get('status')!='healthy':continue
        host=peers.get(tunnel['entryServerId'])
        if not host or not re.fullmatch(r'[A-Za-z0-9.:-]{1,253}',host):raise ValueError('Tunnel entry identity is unavailable')
        endpoint=f'[{host}]' if ':' in host else host
        ports=tunnel.get('ports',{})
        if any(type(port) is not int or not 1<=port<=65535 for port in ports.values()):raise ValueError('Invalid tunnel profile ports')
        for source in profiles:
            if source['serverId']!=tunnel['exitServerId']:continue
            targets=tunnel.get('targetPorts')
            if targets is None and source['serverId']==settings.get('nodeId','main'):
                targets=load('tunnel/current/metadata.json',{}).get('targetPorts')
            if not isinstance(targets,dict):raise ValueError('Tunnel target port metadata is unavailable')
            profile={'clientId':source['clientId'],'serverId':source['serverId'],'serverHost':host,'name':source['name'],'tunnelId':tunnel['id'],'links':[]}
            for link in source['links']:
                protocol=link.get('tag') or link.get('id')
                if protocol not in ports:continue
                rewritten=rewrite_xray_share_endpoint(link['uri'],host,ports[protocol],targets.get(protocol))
                profile['links'].append({**link,'uri':rewritten,'port':ports[protocol]})
            if source.get('wireguardConfig') and 'wireguard' in ports:
                original=re.search(r'^Endpoint\s*=\s*.*:(\d+)\s*$',source['wireguardConfig'],flags=re.MULTILINE)
                if not original or int(original[1])!=targets.get('wireguard'):raise ValueError('Tunnel target no longer matches WireGuard')
                config,count=re.subn(r'^Endpoint\s*=.*$', 'Endpoint = '+endpoint+':'+str(ports['wireguard']),source['wireguardConfig'],flags=re.MULTILINE)
                if count!=1:raise ValueError('WireGuard profile must have one endpoint')
                profile['wireguardConfig']=config
            if source.get('ssh'):
                protocol='ssh-tls' if source['ssh'].get('sshTransport')=='tls' else 'ssh-direct'
                if protocol in ports and source['ssh'].get('sshPort')!=targets.get(protocol):raise ValueError('Tunnel target no longer matches SSH')
                if protocol in ports:profile['ssh']={**source['ssh'],'sshPort':ports[protocol]}
            if profile['links'] or profile.get('wireguardConfig') or profile.get('ssh'):result.append(profile)
    return result


def ssh_inventory(settings,clients):
    result={'enabled':False,'dropbearPort':0,'opensshPort':0,'badvpnPort':0,'badvpnEnabled':False,'badvpnMaxConnections':0,'wsProxyPort':0,'wsProxyEnabled':False,'tlsProxyPort':0,'tlsProxyEnabled':False,'tlsSni':'','passwordAuth':False,'pubkeyAuth':False,'banner':'','maxSessionsPerUser':0,'inboundListeners':[],'users':[],'activeSessions':[]}
    protocols=settings.get('selectedProtocolIds',[])
    if not any(p in ('ssh-direct','ssh-tls') for p in protocols):return result
    directives={}
    for line in (ROOT/'sshd_config').read_text().splitlines():
        parts=line.split(None,1)
        if len(parts)==2 and not line.lstrip().startswith('#'):directives[parts[0].lower()]=parts[1]
    active=subprocess.run(['systemctl','is-active','--quiet','sorna-sshd'],capture_output=True).returncode==0 and 'ssh-direct' not in settings.get('disabledProtocolIds',[])
    port=int(directives['port'])
    result['banner']=(ROOT/'ssh-banner.txt').read_text(encoding='utf-8') if (ROOT/'ssh-banner.txt').exists() else ''
    result.update({'enabled':active,'maxSessionsPerUser':settings.get('sshMaxSessionsPerUser',0),'opensshPort':port,'passwordAuth':directives.get('passwordauthentication')=='yes','pubkeyAuth':directives.get('pubkeyauthentication')=='yes'})
    if 'ssh-direct' in protocols:
        result['inboundListeners'].append({'id':'ssh-direct','tag':'ssh-direct','protocol':'ssh-direct','name':'Dedicated OpenSSH','listen':directives.get('listenaddress',''),'port':port,'enable':active,'transport':'tcp','description':'Installed dedicated OpenSSH listener; admin SSH remains separate.'})
    if 'ssh-tls' in protocols:
        tls_active=all(subprocess.run(['systemctl','is-active','--quiet',unit],capture_output=True).returncode==0 for unit in ['sorna-stunnel','sorna-sshd-tls']) and 'ssh-tls' not in settings.get('disabledProtocolIds',[])
        result['enabled']=result['enabled'] or tls_active
        result.update({'tlsProxyPort':settings['ports']['ssh-tls'],'tlsProxyEnabled':tls_active,'tlsSni':settings['domain']})
        result['inboundListeners'].append({'id':'ssh-tls','tag':'ssh-tls','protocol':'ssh-tls','name':'OpenSSH through TLS','listen':'0.0.0.0','port':settings['ports']['ssh-tls'],'enable':tls_active,'transport':'tls','sni':settings['domain'],'description':'Installed stunnel TLS wrapper around dedicated OpenSSH.'})
    for client in clients:
        if client.get('sshUsername'):
            result['users'].append({'id':client['id'],'clientId':client['id'],'username':client['sshUsername'],'password':client['sshPassword'],'inboundTag':'ssh-tls' if client.get('sshTransport')=='tls' else 'ssh-direct','expiresAt':client.get('expiresAt',''),'maxLogins':settings.get('sshMaxSessionsPerUser',0),'enabled':client['status']=='ACTIVE','trafficUsedGb':0,'trafficLimitGb':0,'createdAt':client.get('createdAt','')})
    if result['enabled']:
        users={user['username'] for user in result['users']}
        sockets=command(['ss','-Hntp']).splitlines()
        endpoints={}
        for line in sockets:
            columns=line.split()
            if len(columns)<6 or columns[0]!='ESTAB':continue
            for pid in re.findall(r'pid=(\d+)',line):endpoints[int(pid)]=columns[4].rsplit(':',1)[0].strip('[]')
        for line in command(['ps','-eo','pid=,etimes=,args=']).splitlines():
            match=re.match(r'\s*(\d+)\s+(\d+)\s+sshd: ([a-zA-Z0-9_-]+)@',line)
            if not match or match[3] not in users:continue
            pid=int(match[1]);connected=datetime.datetime.now(datetime.timezone.utc)-datetime.timedelta(seconds=int(match[2]))
            result['activeSessions'].append({'id':str(pid),'username':match[3],'clientIp':endpoints.get(pid,''),'connectedAt':connected.isoformat(),'pid':pid,'port':port,'protocol':'OpenSSH; transport attribution unavailable'})
    return result

def wireguard_inventory(settings,clients):
    empty={'interfaceName':'','enabled':False,'listenPort':0,'privateKey':'','publicKey':'','addressIpv4':'','addressIpv6':'','mtu':0,'dns':'','postUp':'','postDown':'','endpointHost':settings.get('wireguardEndpoint') or settings.get('host',''),'kernelModuleLoaded':False,'inboundListeners':[],'peers':[],'activeSessions':[]}
    if 'wireguard' not in settings.get('selectedProtocolIds',[]):return empty
    path=WG_CONFIG
    empty['serverConfig']=path.read_text()
    values={}
    for line in path.read_text().split('[Peer]')[0].splitlines():
        if '=' in line:
            key,value=line.split('=',1);values[key.strip()]=value.strip()
    active=subprocess.run(['systemctl','is-active','--quiet','wg-quick@sorna0'],capture_output=True).returncode==0
    dump=command(['wg','show','sorna0','dump']).splitlines() if active else []
    public=dump[0].split('\t')[1] if dump else command(['wg','pubkey'],values['PrivateKey']+'\n')
    runtime={row.split('\t')[0]:row.split('\t') for row in dump[1:]}
    peers=[];sessions=[]
    selected={row['id']:row for row in selected_wireguard_profiles(settings,[{**client,'serverIp':settings.get('host',''),'inboundLinks':[],'wireguardConfig':wireguard_profile(settings,client,public)} for client in clients if client.get('wgPublicKey') and client.get('wgTunnelId')])}
    for client in clients:
        if not client.get('wgPublicKey'):continue
        row=runtime.get(client['wgPublicKey'])
        handshake=int(row[4]) if row else 0
        date=datetime.datetime.fromtimestamp(handshake,datetime.timezone.utc).isoformat() if handshake else ''
        peer={'id':client['id'],'clientId':client['id'],'name':client['name'],'inboundTag':'wireguard','allowedIps':client['wgAllowedIps'],'publicKey':client['wgPublicKey'],'privateKey':client['wgPrivateKey'],'presharedKey':client['wgPresharedKey'],'persistentKeepalive':client.get('wgPersistentKeepalive',25),'enabled':client['status']=='ACTIVE' and client.get('wgEnabled',True),'clientRevision':client_revision(client),'createdAt':client.get('createdAt',''),'lastHandshake':date,'transferRx':str(int(row[5]))+' B' if row else 'unavailable','transferTx':str(int(row[6]))+' B' if row else 'unavailable','trafficLimitGb':0,'expiresAt':client.get('expiresAt',''),'clientConfig':selected[client['id']]['wireguardConfig'] if client['id'] in selected else client.get('wireguardConfig','')}
        peers.append(peer)
        if row and handshake:
            sessions.append({'id':client['id'],'peerId':client['id'],'peerName':client['name'],'allowedIp':row[3],'endpoint':row[2],'latestHandshake':date,'transferRx':peer['transferRx'],'transferTx':peer['transferTx'],'pingMs':0,'inboundTag':'wireguard','status':'active' if time.time()-handshake<180 else 'idle'})
    empty.update({'interfaceName':'sorna0','enabled':active,'listenPort':int(values.get('ListenPort',settings['ports']['wireguard'])),'privateKey':values['PrivateKey'],'publicKey':public,'addressIpv4':values.get('Address',''),'mtu':int(values.get('MTU','1420')),'dns':', '.join(wireguard_client_dns(settings)),'postUp':values.get('PostUp',''),'postDown':values.get('PostDown',''),'kernelModuleLoaded':pathlib.Path('/sys/module/wireguard').exists(),'peers':peers,'activeSessions':sessions})
    empty['inboundListeners']=[{'id':'wireguard','tag':'wireguard','protocol':'wireguard-kernel','name':'Installed WireGuard','listenIp':'0.0.0.0','enable':active,'description':'Installed interface; session status derives from recent handshakes, latency unavailable.',**{k:empty[k] for k in ['interfaceName','listenPort','addressIpv4','addressIpv6','mtu','dns','privateKey','publicKey','endpointHost','postUp','postDown']}}]
    mtu_path=SYS_ROOT/'class/net/sorna0/mtu'
    if active:
        try:empty['mtu']=int(mtu_path.read_text().strip())
        except (OSError,ValueError):raise ValueError('Current WireGuard MTU could not be read')
    else:empty['mtu']=int(values.get('MTU','0'))
    empty['inboundListeners'][0]['mtu']=empty['mtu']
    return empty

def validated_inbound_tunnel(identifier,settings,inbound):
    if identifier=='':return None
    if not isinstance(identifier,str) or not re.fullmatch(r'[A-Za-z0-9_.-]{1,100}',identifier):raise ValueError('Invalid inbound tunnel ID')
    tunnel=next((row for row in cluster_tunnel_inventory() if row['id']==identifier),None)
    if not tunnel or tunnel.get('status')!='healthy' or tunnel.get('reconnectState')!='connected' or tunnel.get('serviceHealth')!={'entry':True,'exit':True}:raise ValueError('Selected inbound tunnel is not connected')
    tag=inbound.get('tag')
    if tunnel.get('exitServerId')!=settings.get('nodeId','main'):raise ValueError('Tunnel exit must be the inbound host server')
    if (inbound.get('protocol') not in ['vless','trojan','vmess'] and not (inbound.get('protocol')=='shadowsocks' and (tag=='shadowsocks-2022' or tunnel.get('protocolTypes',{}).get(tag)=='shadowsocks')) and not (inbound.get('protocol')=='hysteria2' and tag=='hysteria2')) or tag not in tunnel.get('ports',{}) or tunnel.get('targetPorts',{}).get(tag)!=inbound.get('port'):raise ValueError('Tunnel does not forward this inbound port')
    return tunnel

def hysteria_tunnel(settings,identifier):
    return validated_inbound_tunnel(identifier,settings,{'tag':'hysteria2','protocol':'hysteria2','port':settings['ports']['hysteria2']})

def generated_xray_links(settings,client,selected_routes=True):
    links=[]
    installed={row.get('tag'):row for row in load('xray.json',{}).get('inbounds',[])+load('disabled-inbounds.json',[])}
    host=settings.get('clientIngressHost') or settings['host'];domain=settings.get('domain','')
    for protocol in client.get('protocolIds',[]):
        if protocol=='hysteria2':
            port=settings['ports'][protocol];endpoint=f'[{host}]' if ':' in host else host
            if not domain:raise ValueError('Hysteria TLS domain is unavailable')
            uri=f'hysteria2://{quote(client["id"]+":"+client["trojanPassword"],safe="")}@{endpoint}:{port}?{urlencode({"sni":domain})}#{quote(client["name"],safe="")}'
            link={'id':protocol,'tag':protocol,'name':protocol,'remark':client['name'],'protocol':'hysteria2','uri':uri,'port':port,'network':'udp','security':'tls'}
            route=settings.get('hysteriaTunnelId') if selected_routes else None
            if route:
                try:
                    tunnel=hysteria_tunnel(settings,route)
                    peers={row['nodeId']:row['host'] for row in load('inventory-peers.json',[])}
                    peers[settings.get('nodeId','main')]=settings['host']
                    entry=peers.get(tunnel['entryServerId'],'')
                    if not re.fullmatch(r'[A-Za-z0-9.:-]{1,253}',entry):raise ValueError('Tunnel entry host is unavailable')
                    link.update(uri=rewrite_xray_share_endpoint(uri,entry,tunnel['ports'][protocol],port),port=tunnel['ports'][protocol],tunnelId=route)
                except ValueError as error:link.update(uri='',tunnelId=route,routeError=str(error))
            links.append(link)
            continue
        inbound=installed.get(protocol,{})
        scheme=inbound.get('protocol') or ('trojan' if protocol=='trojan-tls' else 'vless' if protocol in ['vless-reality','vless-ws-tls'] else '')
        if scheme=='shadowsocks':
            user=shadowsocks_account(inbound,client)
            port=inbound['port'];endpoint=f'[{host}]' if ':' in host else host
            method=inbound['settings']['method'];password=inbound['settings']['password']+':'+user['password']
            uri=f'ss://{quote(method,safe="")}:{quote(password,safe="")}@{endpoint}:{port}#{quote(client["name"],safe="")}'
            link={'id':protocol,'tag':protocol,'name':protocol,'remark':client['name'],'protocol':'shadowsocks','uri':uri,'port':port,'network':inbound['settings'].get('network','tcp,udp'),'security':'none'}
            route=settings.get('xrayInboundTunnels',{}).get(protocol) if selected_routes else None
            if route:
                try:
                    tunnel=validated_inbound_tunnel(route,settings,inbound)
                    peers={row['nodeId']:row['host'] for row in load('inventory-peers.json',[])}
                    peers[settings.get('nodeId','main')]=settings['host']
                    entry=peers.get(tunnel['entryServerId'],'')
                    if not re.fullmatch(r'[A-Za-z0-9.:-]{1,253}',entry):raise ValueError('Tunnel entry host is unavailable')
                    link.update(uri=rewrite_xray_share_endpoint(uri,entry,tunnel['ports'][protocol],port),port=tunnel['ports'][protocol],tunnelId=route)
                except ValueError as error:link.update(uri='',tunnelId=route,routeError=str(error))
            links.append(link)
            continue
        if scheme not in ['vless','trojan','vmess']:continue
        stream=inbound.get('streamSettings',{})
        network=stream.get('network') or ('ws' if protocol=='vless-ws-tls' else 'tcp')
        security=stream.get('security') or ('reality' if protocol=='vless-reality' else 'tls' if protocol in ['vless-ws-tls','trojan-tls'] else 'none')
        if network not in ['tcp','raw','ws','grpc'] or security not in ['none','tls','reality']:raise ValueError('Installed inbound transport cannot be exported yet')
        if scheme=='vmess' and security=='reality':raise ValueError('VMess REALITY export is not supported')
        query={'security':security,'type':'tcp' if network=='raw' else network}
        if scheme=='vless':query['encryption']='none'
        if security=='tls':query['sni']=stream.get('tlsSettings',{}).get('serverName') or domain
        if security=='reality':
            reality=stream.get('realitySettings',{})
            private=reality.get('privateKey')
            if not private and protocol=='vless-reality':private=(ROOT/'reality-private.key').read_text().strip()
            if not private:raise ValueError('Installed REALITY private key is missing')
            output=command(['/usr/local/bin/xray','x25519','-i',private])
            key=next((line.split(':',1)[1].strip() for line in output.splitlines() if line.lower().startswith(('public','password'))),None)
            if not key:raise ValueError('Cannot read REALITY public key')
            names=reality.get('serverNames') or ['www.microsoft.com']
            short_ids=reality.get('shortIds')
            short_id=short_ids[0] if short_ids else (ROOT/'reality-short-id').read_text().strip() if protocol=='vless-reality' else None
            if short_id is None:raise ValueError('Installed REALITY short ID is missing')
            query.update({'sni':names[0],'fp':'chrome','pbk':key,'sid':short_id})
            if scheme=='vless' and network in ['tcp','raw']:query['flow']='xtls-rprx-vision'
        if network=='ws':
            websocket=stream.get('wsSettings',{})
            query.update({'type':'ws','path':websocket.get('path','/vpn-entry')})
            ws_host=websocket.get('host') or next((value for key,value in websocket.get('headers',{}).items() if key.lower()=='host'),'')
            if ws_host:query['host']=ws_host
        if network=='grpc':
            grpc=stream.get('grpcSettings',{})
            query['serviceName']=grpc.get('serviceName','')
            query['mode']='multi' if grpc.get('multiMode',False) else 'gun'
        tls=stream.get('tlsSettings',{})
        if query['security']=='tls' and tls.get('alpn'):query['alpn']=','.join(tls['alpn'])
        identity=quote(client['trojanPassword'] if scheme=='trojan' else client['uuid'],safe='')
        endpoint=f'[{host}]' if ':' in host else host
        port=inbound.get('port') or settings['ports'][protocol]
        if scheme=='vmess':
            payload={'v':'2','ps':client['name'],'add':host,'port':str(port),'id':client['uuid'],'aid':'0','scy':'auto','net':query['type'],'type':'none','host':query.get('host',''),'path':query.get('serviceName','') if network=='grpc' else query.get('path',''),'tls':'tls' if security=='tls' else '','sni':query.get('sni',''),'alpn':query.get('alpn',''),'insecure':'0'}
            if network=='grpc':payload['type']=query['mode']
            uri='vmess://'+base64.b64encode(json.dumps(payload,ensure_ascii=False,separators=(',',':')).encode()).decode()
        else:uri=f'{scheme}://{identity}@{endpoint}:{port}?{urlencode(query)}#{quote(client["name"])}'
        link={'id':protocol,'tag':protocol,'name':protocol,'remark':client['name'],'protocol':scheme,'uri':uri,'port':port,'network':query['type'],'security':query['security']}
        route=settings.get('xrayInboundTunnels',{}).get(protocol) if selected_routes else None
        if route:
            try:
                tunnel=validated_inbound_tunnel(route,settings,installed.get(protocol,{}))
                peers={row['nodeId']:row['host'] for row in load('inventory-peers.json',[])}
                peers[settings.get('nodeId','main')]=settings['host']
                entry=peers.get(tunnel['entryServerId'],'')
                if not re.fullmatch(r'[A-Za-z0-9.:-]{1,253}',entry):raise ValueError('Tunnel entry host is unavailable')
                endpoint=f'[{entry}]' if ':' in entry else entry
                link.update(uri=rewrite_xray_share_endpoint(link['uri'],entry,tunnel['ports'][protocol],port),port=tunnel['ports'][protocol],tunnelId=route)
            except ValueError as error:link.update(uri='',tunnelId=route,routeError=str(error))
        links.append(link)
    return links

def validated_traffic_limit(request,protocols):
    limit=request.get('trafficLimitGb',0)
    if type(limit) not in [int,float] or not 0<=limit<=100000:raise ValueError('Invalid traffic quota')
    max_devices=request.get('maxDevices',0)
    max_sessions=request.get('maxSessions',0)
    if type(max_devices) is not int or not 0<=max_devices<=100:raise ValueError('Invalid maxDevices limit')
    if type(max_sessions) is not int or not 0<=max_sessions<=1000:raise ValueError('Invalid maxSessions limit')
    if max_sessions>0 and not any(p in ('ssh-direct','ssh-tls') for p in protocols):
        raise ValueError('Session limits apply to SSH accounts; Xray protocols use independent streams')
    if max_devices>0 and not ('wireguard' in protocols or any(p in ('ssh-direct','ssh-tls') for p in protocols)):
        raise ValueError('Hardware device limits cannot be enforced for Xray UUID protocols; device limits are supported for WireGuard peers and SSH sessions')
    if limit:
        if any(protocol in ('ssh-direct','ssh-tls') for protocol in protocols):raise ValueError('SSH quota accounting is incomplete; use unlimited traffic')
        if len(request.get('assignedServerIds') or ['main'])>1:raise ValueError('Shared multi-node quota enforcement is incomplete; use unlimited traffic')
        _,available=traffic_counters(load('settings.json',{}))
        if not protocols or not all(protocol in available for protocol in protocols):raise ValueError('Traffic accounting is unavailable; quota account was not changed')
    return limit

def apply_traffic_quota_state(clients):
    usage=load('client-usage.json',{});changed=False
    for client in clients:
        if client.get('status')!='ACTIVE' or not client.get('trafficLimitGb'):continue
        measured=usage.get(client['id'],{})
        if not measured.get('available') or measured.get('totalBytes',0)>=int(client['trafficLimitGb']*1000000000):
            client['status']='SUSPENDED'
            client['quotaSuspensionReason']='accounting-unavailable' if not measured.get('available') else 'quota-exhausted'
            changed=True
    return changed

def validated_wireguard_tunnel(identifier,settings,allow_foreign=False):
    if identifier=='':return None
    if not isinstance(identifier,str) or not re.fullmatch(r'[A-Za-z0-9_.-]{1,100}',identifier):raise ValueError('Invalid WireGuard tunnel selection')
    tunnel=next((row for row in cluster_tunnel_inventory() if row['id']==identifier),None)
    if not tunnel or tunnel.get('status')!='healthy' or tunnel.get('reconnectState')!='connected' or not all((tunnel.get('serviceHealth') or {}).get(side) is True for side in ['entry','exit']):raise ValueError('Selected WireGuard tunnel is not connected')
    if type((tunnel.get('ports') or {}).get('wireguard')) is not int:raise ValueError('Selected tunnel does not forward WireGuard')
    if not allow_foreign and tunnel['exitServerId']!=settings.get('nodeId','main'):raise ValueError('Select a WireGuard tunnel ending on this account server')
    return tunnel


def selected_wireguard_profiles(settings,rows):
    selected=[row for row in rows if row.get('wgTunnelId') and row.get('wgPublicKey')]
    if not selected:return rows
    try:
        profiles=tunnel_client_profiles([downloadable_client_profile(settings,row) for row in selected])
        error='Selected WireGuard tunnel is unavailable or does not terminate on this account server'
    except (ValueError,KeyError):
        profiles=[];error='Selected WireGuard tunnel profile is unavailable; refresh tunnel health'
    for row in selected:
        profile=next((item for item in profiles if item.get('clientId')==row['id'] and item.get('tunnelId')==row['wgTunnelId'] and item.get('wireguardConfig')),None)
        row['wireguardConfig']=profile['wireguardConfig'] if profile else ''
        row['wgRouteActive']=bool(profile)
        row['wgTunnelHost']=profile['serverHost'] if profile else ''
        row['wireguardRouteError']='' if profile else error
    return rows


def validate_client_protocol_selection(wanted):
    # Up to 64 Xray listeners plus WireGuard, Hysteria and two SSH transports.
    if not isinstance(wanted,list) or not 1<=len(wanted)<=68 or any(not isinstance(protocol,str) for protocol in wanted):
        raise ValueError('Select at least one installed client protocol (maximum 68)')

def validate_shared_protocol_password(password,protocols):
    if not set(protocols).intersection(['trojan-tls','hysteria2']):raise ValueError('Account has no installed Trojan or Hysteria protocol')
    if not isinstance(password,str) or not 12<=len(password)<=256 or any(ord(character)<32 or ord(character)==127 for character in password):raise ValueError('Trojan / Hysteria password must contain 12–256 characters without control characters')

def selected_client_inbounds(protocols,tags,settings):
    available=xray_protocol_ids(settings,accounting=True)
    if not isinstance(tags,list) or len(tags)>64 or any(not isinstance(tag,str) or tag not in available for tag in tags) or len(set(tags))!=len(tags):raise ValueError('Select installed Xray inbound tags')
    wanted=[protocol for protocol in protocols if protocol not in available]+tags
    validate_client_protocol_selection(wanted)
    return list(dict.fromkeys(wanted))

def client_model(request):
    if not isinstance(request,dict):raise ValueError('Client request must be an object')
    settings=load('settings.json',{})
    wanted=request.get('protocols',settings.get('selectedProtocolIds',[]))
    validate_client_protocol_selection(wanted)
    aliases={'VLESS-REALITY':'vless-reality','VLESS-WS-TLS':'vless-ws-tls','TROJAN-TLS':'trojan-tls','SHADOWSOCKS-2022':'shadowsocks-2022','HYSTERIA2':'hysteria2','WIREGUARD':'wireguard','SSH':'ssh-direct','SSH-TLS':'ssh-tls'}
    protocols=list(dict.fromkeys(aliases.get(p.upper(),p) for p in wanted))
    if any(p not in settings['selectedProtocolIds'] for p in protocols):raise ValueError('Client requests an uninstalled protocol')
    if 'inboundTags' in request and request['inboundTags'] is not None:
        protocols=selected_client_inbounds(protocols,request['inboundTags'],settings)
    if 'wgTunnelId' in request:
        if request['wgTunnelId'] and 'wireguard' not in protocols:raise ValueError('A tunnel route requires WireGuard')
        validated_wireguard_tunnel(request['wgTunnelId'],settings,bool(request.get('clusterOperationId')))
    traffic_limit=validated_traffic_limit(request,protocols)
    name=request.get('name','Client');notes=request.get('notes','')
    if not isinstance(name,str) or not name.strip() or len(name)>80 or any(ord(character)<32 or ord(character)==127 for character in name):raise ValueError('Client name must contain 1–80 characters without control characters')
    if not isinstance(notes,str) or len(notes)>2000:raise ValueError('Invalid client notes')
    identifier=request.get('clusterClientId') or 'cli-'+secrets.token_hex(8)
    if not isinstance(identifier,str) or not re.fullmatch(r'cli-[0-9a-f]{16}',identifier):raise ValueError('Invalid shared client identity')
    if any(client.get('id')==identifier for client in load('clients.json',[])):raise ValueError('Client identity already exists')
    expiry=request.get('expiresAt','')
    if not isinstance(expiry,str):raise ValueError('Invalid account expiration')
    if expiry:
        parsed=datetime.datetime.fromisoformat(expiry.replace('Z','+00:00'))
        if parsed.tzinfo is None or parsed.utcoffset()!=datetime.timedelta(0) or parsed<=datetime.datetime.now(datetime.timezone.utc):raise ValueError('Expiration must be a future UTC timestamp')
        expiry=parsed.isoformat().replace('+00:00','Z')
    result={'id':identifier,'name':name.strip(),'status':'ACTIVE','uuid':str(uuid.uuid4()),'protocols':protocols,'protocolIds':protocols,
            'trafficUsedGb':0,'trafficLimitGb':traffic_limit,'expiresAt':expiry,'createdAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),
            'onlineNow':False,'activeDevicesCount':0,'maxDevices':0,'maxSessions':0,'currentSessions':[],'devices':[],'assignedServerIds':[settings.get('nodeId','main')],
            'subscriptionToken':secrets.token_urlsafe(32),'subscriptionUrl':'','notes':notes,'trojanPassword':secrets.token_urlsafe(24)}
    if set(protocols).intersection(['trojan-tls','hysteria2']) and request.get('trojanPassword'):
        password=request['trojanPassword']
        validate_shared_protocol_password(password,protocols)
        result['trojanPassword']=password
    if 'shadowsocks-2022' in protocols and request.get('ssPassword'):
        result['ssPassword']=request['ssPassword']
        installed=load('xray.json',{}).get('inbounds',[])+load('disabled-inbounds.json',[])
        inbound=next((row for row in installed if row.get('tag')=='shadowsocks-2022'),None)
        if not inbound:raise ValueError('Installed Shadowsocks listener is unavailable')
        shadowsocks_account(inbound,result)
    if 'wireguard' in protocols:
        result['wgTunnelId']=request.get('wgTunnelId','')
        clients=load('clients.json',[])
        used={c.get('wgAllowedIps') for c in clients}
        address=next((f'10.77.0.{i}/32' for i in range(2,255) if f'10.77.0.{i}/32' not in used),None)
        requested=request.get('wgAllowedIps')
        if requested:
            try:network=ipaddress.ip_network(requested,strict=True)
            except ValueError:raise ValueError('Peer address must be a single IPv4 /32')
            if network.version!=4 or network.prefixlen!=32 or not network.subnet_of(ipaddress.ip_network('10.77.0.0/24')) or int(str(network.network_address).split('.')[-1]) not in range(2,255):raise ValueError('Peer address is outside the managed client subnet')
            address=str(network)
            if address in used:raise ValueError('Peer address is already assigned')
        if not address:raise ValueError('WireGuard subnet is full')
        keepalive=request.get('wgPersistentKeepalive',25);mtu=request.get('wgClientMtu',1280);use_psk=request.get('wgUsePresharedKey',True)
        if type(keepalive) is not int or not 0<=keepalive<=65535 or type(mtu) is not int or not 1280<=mtu<=9000 or type(use_psk) is not bool:raise ValueError('Invalid WireGuard peer settings')
        private=command(['wg','genkey'])
        result.update({'wgPrivateKey':private,'wgPublicKey':command(['wg','pubkey'],private+'\n'),'wgPresharedKey':command(['wg','genpsk']) if use_psk else '', 'wgAllowedIps':address,'wgPersistentKeepalive':keepalive,'wgClientMtu':mtu})
    if any(p in ('ssh-direct','ssh-tls') for p in protocols):
        username=request.get('sshUsername') or 'sv'+secrets.token_hex(6)
        if not isinstance(username,str) or not re.fullmatch(r'sv[a-z0-9_]{1,28}',username):raise ValueError('Managed SSH username must start with sv and contain lowercase letters, digits or underscores; maximum 30 characters')
        if request.get('sshUsername'):
            existing=subprocess.run(['getent','passwd',username],capture_output=True,timeout=10)
            if existing.returncode==0:raise ValueError('SSH username is already assigned on this node')
            if existing.returncode!=2:raise ValueError('SSH username availability could not be verified')
        password=request.get('sshPassword') or secrets.token_urlsafe(24)
        if not isinstance(password,str) or not 12<=len(password)<=256 or any(ord(character)<32 or ord(character)==127 for character in password):raise ValueError('SSH password must contain 12–256 characters without control characters')
        result.update({'sshUsername':username,'sshPassword':password})
    result['subscriptionUrl']=f'{panel_url(settings)}/sub/{result["subscriptionToken"]}'
    result['inboundLinks']=generated_xray_links(settings,result)
    if result.get('wgPrivateKey'):
        result['wireguardConfig']=wireguard_profile(settings,result)
    result['sshTransport']='tls' if 'ssh-tls' in protocols and 'ssh-direct' not in protocols else 'tcp'
    result['sshSni']=settings['domain'] if result['sshTransport']=='tls' else ''
    result['sshPort']=settings['ports'].get('ssh-tls' if result['sshTransport']=='tls' else 'ssh-direct',2222)
    return result

def set_ssh_account_enabled(username,enabled,client=None):
    if client is not None:
        if client.get('sshUsername')!=username:raise ValueError('SSH status target differs from managed identity')
        verify_managed_ssh_identity(client)
    if not re.fullmatch(r'sv[a-z0-9_]{1,28}',username):raise ValueError('Not a managed SSH account')
    if enabled:
        command(['usermod','--unlock','--expiredate','',username])
        return
    # Account expiry also denies public-key authentication through PAM.
    command(['usermod','--lock','--expiredate','1',username])
    result=subprocess.run(['pkill','-TERM','-u',username],capture_output=True,timeout=10)
    if result.returncode not in [0,1]:raise ValueError('Could not terminate managed SSH sessions')

def set_managed_ssh_password(client):
    username=client.get('sshUsername');password=client.get('sshPassword')
    if not isinstance(username,str) or not re.fullmatch(r'sv[a-z0-9_]{1,28}',username):raise ValueError('Not a managed SSH account')
    if not isinstance(password,str) or not 12<=len(password)<=256 or any(ord(character)<32 or ord(character)==127 for character in password):raise ValueError('SSH password must contain 12–256 characters without control characters')
    verify_managed_ssh_identity(client)
    if client['status']!='ACTIVE':set_ssh_account_enabled(username,False,client)
    command(['chpasswd'],username+':'+password+'\n')
    set_ssh_account_enabled(username,client['status']=='ACTIVE',client)

def verify_managed_ssh_identity(client):
    if client.get('sshCreationOperation'):
        if not verify_created_ssh_user(client):raise ValueError('Managed SSH account is absent')
        return True
    username=client.get('sshUsername')
    if not isinstance(username,str) or not re.fullmatch(r'sv[0-9a-f]{12}',username):raise ValueError('Legacy SSH account ownership cannot be verified')
    account=subprocess.run(['getent','passwd',username],capture_output=True,text=True,timeout=10)
    fields=account.stdout.strip().split(':')
    if account.returncode or len(fields)!=7 or fields[0]!=username or not fields[2].isdigit() or int(fields[2])<1000 or 'sorna-vpn' not in command(['id','-nG',username]).split():raise ValueError('Legacy SSH account identity does not match')
    return True

def verify_created_ssh_user(client):
    username=client.get('sshUsername');operation=client.get('sshCreationOperation')
    if not isinstance(username,str) or not re.fullmatch(r'sv[a-z0-9_]{1,28}',username) or not isinstance(operation,str) or not re.fullmatch(r'[0-9a-f]{32}',operation):raise ValueError('Invalid SSH creation ownership')
    account=subprocess.run(['getent','passwd',username],capture_output=True,text=True,timeout=10)
    if account.returncode==2:return False
    if account.returncode!=0:raise ValueError('Managed SSH account lookup failed')
    fields=account.stdout.strip().split(':')
    if len(fields)!=7 or fields[0]!=username or fields[4]!='sorna-operation-'+operation or not fields[2].isdigit() or int(fields[2])<1000:raise ValueError('SSH account creation ownership does not match')
    return True

def remove_created_ssh_user(client):
    if not verify_created_ssh_user(client):return
    username=client['sshUsername']
    set_ssh_account_enabled(username,False);command(['userdel',username])

def remove_retired_ssh_user(client):
    if client.get('sshCreationOperation'):return remove_created_ssh_user(client)
    username=client.get('sshUsername')
    if not isinstance(username,str) or not re.fullmatch(r'sv[0-9a-f]{12}',username):raise ValueError('Invalid retired SSH account')
    account=subprocess.run(['getent','passwd',username],capture_output=True,text=True,timeout=10)
    if account.returncode==2:return
    fields=account.stdout.strip().split(':')
    if account.returncode or len(fields)!=7 or not fields[2].isdigit() or int(fields[2])<1000 or 'sorna-vpn' not in command(['id','-nG',username]).split():raise ValueError('Retired SSH account ownership could not be verified')
    set_ssh_account_enabled(username,False);command(['userdel',username])

def service_health(settings):
    if settings.get('relayOnly') is True:
        return {'sorna-tunnel':subprocess.run(['systemctl','is-active','--quiet','sorna-tunnel'],capture_output=True,timeout=10).returncode==0}
    selected=settings.get('selectedProtocolIds',[])
    units=['nginx','sorna-agent','systemd-resolved']
    if (ROOT/'certificate-coordinator.json').exists():units.append('sorna-certificate-coordinator.timer')
    if xray_protocol_ids(settings):units.append('sorna-xray')
    if 'hysteria2' in selected and 'hysteria2' not in settings.get('disabledProtocolIds',[]):units.append('sorna-hysteria')
    if 'wireguard' in selected and 'wireguard' not in settings.get('disabledProtocolIds',[]):units.append('wg-quick@sorna0')
    if any(p in ('ssh-direct','ssh-tls') for p in selected):units.append('sorna-sshd')
    if 'ssh-tls' in selected and 'ssh-tls' not in settings.get('disabledProtocolIds',[]):units.extend(['sorna-sshd-tls','sorna-stunnel'])
    dns=settings.get('dns') or {}
    if dns.get('preset')!='system' and (dns.get('enableDoh') or dns.get('enableDot')):units.append('sorna-dnsproxy')
    return {unit:subprocess.run(['systemctl','is-active','--quiet',unit],capture_output=True,timeout=10).returncode==0 for unit in units}

def restart_vpn_services(settings,scope='all'):
    selected=settings.get('selectedProtocolIds',[])
    units=[]
    if scope in ['all','xray'] and xray_protocol_ids(settings):
        command(['/usr/local/bin/xray','run','-test','-config',str(ROOT/'xray.json')]);units.append('sorna-xray')
    if scope=='all' and 'wireguard' in selected and 'wireguard' not in settings.get('disabledProtocolIds',[]):units.append('wg-quick@sorna0')
    if scope=='all' and 'hysteria2' in selected and 'hysteria2' not in settings.get('disabledProtocolIds',[]):units.append('sorna-hysteria')
    if scope in ['all','ssh'] and any(p in ('ssh-direct','ssh-tls') for p in selected):
        command(['/usr/sbin/sshd','-t','-f',str(ROOT/'sshd_config')]);units.append('sorna-sshd')
        if 'ssh-tls' in selected and 'ssh-tls' not in settings.get('disabledProtocolIds',[]):units.extend(['sorna-sshd-tls','sorna-stunnel'])
    if not units:raise ValueError('No installed services for this operation')
    for unit in units:
        command(['systemctl','restart',unit]);command(['systemctl','is-active','--quiet',unit])
    audit('VPN services restarted: '+', '.join(units));return True

def terminate_ssh_session(identifier,settings,clients):
    if not isinstance(identifier,str) or not re.fullmatch(r'[1-9][0-9]{0,9}',identifier):raise ValueError('Invalid session identifier')
    current=ssh_inventory(settings,clients)
    session=next((s for s in current['activeSessions'] if s['id']==identifier),None)
    if not session or not re.fullmatch(r'sv[a-z0-9_]{1,28}',session['username']):raise ValueError('Managed SSH session not found')
    client=next((row for row in clients if row.get('sshUsername')==session['username']),None)
    if not client:raise ValueError('Managed SSH account is absent')
    verify_managed_ssh_identity(client)
    uid=int(command(['id','-u',session['username']]))
    if uid<1000:raise ValueError('Administrative/system accounts cannot be targeted')
    handle=os.pidfd_open(int(identifier),0)
    try:
        process=PROC_ROOT/identifier
        status=process.joinpath('status').read_text()
        ids=next((line.split()[1:] for line in status.splitlines() if line.startswith('Uid:')),[])
        if not ids or any(int(value)!=uid for value in ids):raise ValueError('Session ownership changed')
        title=process.joinpath('cmdline').read_bytes().split(b'\0',1)[0].decode(errors='replace')
        if not title.startswith('sshd: '+session['username']+'@'):raise ValueError('Process is not the managed SSH session')
        signal.pidfd_send_signal(handle,signal.SIGTERM)
    finally:os.close(handle)
    audit('SSH session termination requested: '+identifier);return True

def recover_ssh_daemon_change(apply_runtime=True):
    record=load('ssh-daemon-change.json')
    if not record:return False
    allowed={'sshd_config','sshd_tls_config','ssh-banner.txt'}
    if record.get('phase') not in ['prepared','committed'] or not isinstance(record.get('oldFiles'),dict) or not isinstance(record.get('newFiles'),dict) or set(record['oldFiles'])!=set(record['newFiles']) or not set(record['oldFiles'])<=allowed:raise ValueError('Invalid SSH daemon recovery record')
    for name in record['oldFiles']:
        path=ROOT/name;current=path.read_text(encoding='utf-8') if path.exists() else None
        if current not in [record['oldFiles'][name],record['newFiles'][name]]:raise ValueError('Newer SSH configuration prevents recovery')
    if load('settings.json') not in [record['oldSettings'],record['newSettings']]:raise ValueError('Newer settings prevent SSH recovery')
    use_new=record['phase']=='committed';files=record['newFiles'] if use_new else record['oldFiles']
    for name,value in files.items():
        if value is None:(ROOT/name).unlink(missing_ok=True)
        else:atomic_private_text(ROOT/name,value)
    save('settings.json',record['newSettings'] if use_new else record['oldSettings'])
    if apply_runtime:
        for unit in record['activeUnits']:
            if unit not in ['sorna-sshd','sorna-sshd-tls']:raise ValueError('Invalid SSH recovery unit')
            name='sshd_config' if unit=='sorna-sshd' else 'sshd_tls_config'
            command(['/usr/sbin/sshd','-t','-f',str(ROOT/name)])
            command(['systemctl','restart',unit]);command(['systemctl','is-active','--quiet',unit])
    (ROOT/'ssh-daemon-change.json').unlink();return True

def apply_ssh_daemon_options(options,settings,clients):
    if not isinstance(options,dict) or set(options)!={'banner','maxSessionsPerUser'}:raise ValueError('Unsupported SSH daemon options')
    banner=options['banner'];limit=options['maxSessionsPerUser']
    if not isinstance(banner,str) or len(banner.encode('utf-8'))>16384 or any(ord(c)<32 and c not in '\n\t' or ord(c)==127 for c in banner):raise ValueError('Invalid SSH banner text')
    if type(limit) is not int or not 0<=limit<=1000:raise ValueError('Invalid SSH connection limit')
    if limit and (not hasattr(os,'pidfd_open') or not hasattr(signal,'pidfd_send_signal')):raise ValueError('Safe SSH session termination is unavailable')
    if not any(protocol in ('ssh-direct','ssh-tls') for protocol in settings.get('selectedProtocolIds',[])):raise ValueError('SSH is not installed')
    names=['sshd_config']+(['sshd_tls_config'] if 'ssh-tls' in settings.get('selectedProtocolIds',[]) else [])
    old={name:(ROOT/name).read_text(encoding='utf-8') for name in names}
    old['ssh-banner.txt']=(ROOT/'ssh-banner.txt').read_text(encoding='utf-8') if (ROOT/'ssh-banner.txt').exists() else None
    new={'ssh-banner.txt':banner}
    for name in names:
        if re.search(r'^\s*(?:Match|Include)\s',old[name],re.MULTILINE|re.IGNORECASE):raise ValueError('Unexpected SSH configuration requires manual review')
        clean=re.sub(r'^\s*Banner\s+[^\n]*\n?', '',old[name],flags=re.MULTILINE|re.IGNORECASE)
        new[name]='Banner '+(str(ROOT/'ssh-banner.txt') if banner else 'none')+'\n'+clean
    active=[unit for unit in ['sorna-sshd']+(['sorna-sshd-tls'] if len(names)==2 else []) if subprocess.run(['systemctl','is-active','--quiet',unit],capture_output=True,timeout=15).returncode==0]
    updated=dict(settings,sshMaxSessionsPerUser=limit)
    record={'phase':'prepared','oldFiles':old,'newFiles':new,'oldSettings':settings,'newSettings':updated,'activeUnits':active}
    save('ssh-daemon-change.json',record)
    try:
        for name,value in new.items():atomic_private_text(ROOT/name,value)
        for name in names:command(['/usr/sbin/sshd','-t','-f',str(ROOT/name)])
        save('settings.json',updated)
        for unit in active:command(['systemctl','restart',unit]);command(['systemctl','is-active','--quiet',unit])
        save('ssh-daemon-change.json',dict(record,phase='committed'))
    except Exception as failure:
        try:recover_ssh_daemon_change()
        except Exception:raise ValueError('SSH daemon change failed; recovery remains incomplete') from failure
        raise
    (ROOT/'ssh-daemon-change.json').unlink()
    enforce_ssh_session_limit(updated,clients)
    audit('Dedicated SSH banner and connection limit applied');return True

def enforce_ssh_session_limit(settings,clients):
    default_limit=settings.get('sshMaxSessionsPerUser',0)
    client_limits={c.get('sshUsername'):c.get('maxSessions') for c in clients if c.get('sshUsername') and c.get('maxSessions')}
    if not default_limit and not client_limits:return 0
    if default_limit and (type(default_limit) is not int or not 1<=default_limit<=1000):raise ValueError('Invalid installed SSH session limit')
    inventory=ssh_inventory(settings,clients)
    grouped={}
    for session in inventory['activeSessions']:grouped.setdefault(session['username'],[]).append(session)
    terminated=0
    for username,sessions in grouped.items():
        limit=client_limits.get(username,default_limit)
        if not limit:continue
        # Preserve the oldest authenticated connections; reclaim excess new connections.
        ordered=sorted(sessions,key=lambda row:(row['connectedAt'],int(row['id'])))
        for session in ordered[limit:]:
            terminate_ssh_session(session['id'],settings,clients);terminated+=1
    return terminated

def expire_clients():
    last_failure=None
    while True:
        time.sleep(30)
        try:
            with installation_access(),locked_state():
                recover_wireguard_state()
                recover_standalone_creations()
                deletion_records()
                client_change_records()
                clients=load('clients.json',[]);changed=False
                collect_client_usage(clients)
                changed=apply_traffic_quota_state(clients)
                now=datetime.datetime.now(datetime.timezone.utc)
                for c in clients:
                    if c['status']=='ACTIVE' and c.get('expiresAt') and datetime.datetime.fromisoformat(c['expiresAt'].replace('Z','+00:00'))<=now:
                        c['status']='EXPIRED';changed=True
                        if c.get('sshUsername'):set_ssh_account_enabled(c['sshUsername'],False,c)
                if changed:apply_clients(clients);save('clients.json',clients);audit('Expired or quota-restricted clients disabled')
                enforce_ssh_session_limit(load('settings.json',{}),clients)
        except InstallationInProgress:
            continue
        except Exception:
            # Do not put exception text or command output containing credentials into logs.
            current=time.monotonic()
            if last_failure is None or current-last_failure>=300:
                last_failure=current
                message='Automatic account maintenance failed; quota or expiration enforcement may be incomplete. Inspect service state before restoring access.'
                print(message,file=sys.stderr,flush=True)
                try:
                    with locked_state():
                        logs=load('logs.json',[])
                        logs.insert(0,{'id':secrets.token_hex(8),'timestamp':datetime.datetime.now(datetime.timezone.utc).isoformat(),'severity':'error','category':'system','source':'SornaControlPlane','message':message,'result':'failed'})
                        save('logs.json',logs[:1000])
                except Exception:pass

def certificate_dns(domain,settings):
    if not isinstance(domain,str):raise ValueError('Invalid certificate domain')
    domain=domain.strip().lower().rstrip('.')
    if len(domain)>253 or '.' not in domain or any(not re.fullmatch(r'[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?',label) for label in domain.split('.')):
        raise ValueError('Invalid certificate domain')
    host=settings.get('host','')
    if not host:raise ValueError('Installed server address is unavailable')
    def resolve(value):
        try:return {str(ipaddress.ip_address(value))}
        except ValueError:
            code='import json,socket,sys; print(json.dumps(sorted({r[4][0] for r in socket.getaddrinfo(sys.argv[1],None,socket.AF_UNSPEC,socket.SOCK_STREAM)})))'
            addresses=json.loads(command(['python3','-c',code,value]))
            if not isinstance(addresses,list) or not addresses:raise ValueError('DNS returned no addresses')
            return {str(ipaddress.ip_address(address)) for address in addresses}
    try:expected=resolve(host)
    except (ValueError,subprocess.TimeoutExpired):raise ValueError('Installed server address could not be resolved')
    try:actual=resolve(domain)
    except (ValueError,subprocess.TimeoutExpired):return 'failed'
    return 'verified' if actual and actual.issubset(expected) else 'propagating'

def renewal_file(domain):
    if not isinstance(domain,str) or not re.fullmatch(r'[a-zA-Z0-9.-]{1,253}',domain) or '..' in domain or domain.startswith('.'):
        raise ValueError('Invalid certificate domain')
    return RENEWAL_ROOT/(domain+'.conf')

def renewal_policy(text,enabled=None):
    lines=text.splitlines(keepends=True);start=next((i for i,line in enumerate(lines) if line.strip()=='[renewalparams]'),None)
    if start is None:raise ValueError('Certificate renewal configuration has no renewalparams section')
    end=next((i for i in range(start+1,len(lines)) if lines[i].lstrip().startswith('[')),len(lines))
    positions=[i for i in range(start+1,end) if re.match(r'^\s*autorenew\s*=',lines[i])]
    if len(positions)>1:raise ValueError('Duplicate certificate renewal policy')
    value=lines[positions[0]].split('=',1)[1].split('#',1)[0].strip().lower() if positions else 'true'
    if value not in ['true','false']:raise ValueError('Invalid certificate renewal policy')
    if enabled is None:return value=='true'
    replacement='autorenew = '+('True' if enabled else 'False')+'\n'
    if positions:lines[positions[0]]=replacement
    else:
        if not lines[start].endswith('\n'):lines[start]+='\n'
        lines.insert(start+1,replacement)
    return ''.join(lines)

def certificate_key_type(path):
    text=command(['openssl','x509','-in',str(path),'-noout','-text'])
    if re.search(r'Public Key Algorithm:\s*rsaEncryption',text):
        match=re.search(r'Public-Key:\s*\((\d+) bit\)',text)
        return 'RSA-'+match.group(1) if match else None
    if re.search(r'Public Key Algorithm:\s*id-ecPublicKey',text):
        match=re.search(r'ASN1 OID:\s*(\S+)',text)
        return {'prime256v1':'ECC-P256','secp384r1':'ECC-P384'}.get(match.group(1)) if match else None
    return None

def managed_domain_provider(domain):
    hostname=domain.lower().rstrip('.')
    for suffix,provider in [('sslip.io','sslip'),('nip.io','nip'),('traefik.me','traefik'),('a-i.st','open-domain'),('a-i.sh','open-domain'),('duckdns.org','duckdns'),('dynu.net','dynu'),('freeddns.org','dynu'),('dynu.com','dynu'),('mywire.org','dynu')]:
        if hostname.endswith('.'+suffix):return {'baseDomain':suffix,'dnsProvider':provider}
    return None

def managed_domain_result(p,settings):
    domain=settings.get('domain','')
    provider=p.managed_domain_provider(domain) or ({'baseDomain':'.'.join(domain.split('.')[-2:]) if '.' in domain else domain,'dnsProvider':'custom'} if domain else None)
    rows=p.certificates(settings) if provider else []
    if not rows:return None
    item=rows[0]
    return dict(item,serverId=settings.get('nodeId','main'),hostname=item['domain'],publicIp=settings['host'],**provider,
        dnsStatus=p.certificate_dns(item['domain'],settings),proxied=False,challengeType='HTTP-01',certificateStatus=item['status'],
        acmeProvider="Let's Encrypt",ipVersion='v4',dnsRecordId='',dnsZone=provider['baseDomain'],dnsTtl=0,
        currentState='ACTIVE' if item['status'] in ['Healthy','Expiring'] else 'ACME_FAILED',
        lastCheckedAt=datetime.datetime.now(datetime.timezone.utc).isoformat(),createdAt=item['issuedAt'],
        tlsListenersActive=bool(set(settings.get('selectedProtocolIds',[]))-set(settings.get('disabledProtocolIds',[])) & {'vless-ws-tls','trojan-tls','ssh-tls','hysteria2'}))

def provision_managed_domain(p,params):
    if not isinstance(params,dict) or set(params)-{'serverId','publicIp','serverSlug','locationCode','challengeType','autoRenew','keyType','acmeProvider','domain','hostname'}:raise ValueError('Invalid managed hostname request')
    with p.locked_state():
        settings=p.load('settings.json',{})
        if params.get('serverId')!=settings.get('nodeId','main'):raise ValueError('Managed hostname node mismatch')
        address=ipaddress.ip_address(settings.get('host',''))
        if address.version!=4 or not address.is_global:raise ValueError('A public server IPv4 address is required')
        if params.get('publicIp') and params['publicIp']!=str(address):raise ValueError('Requested IP differs from the selected server')
        if params.get('challengeType','HTTP-01')!='HTTP-01':raise ValueError('Free hostnames use HTTP-01; DNS-01 credentials are not configured')
        if params.get('acmeProvider',"Let's Encrypt")!="Let's Encrypt":raise ValueError('Only the configured Let\'s Encrypt CA is supported')
        key=params.get('keyType','ECC-P256');auto=params.get('autoRenew',True)
        choices={'RSA-2048':['--key-type','rsa','--rsa-key-size','2048'],'ECC-P256':['--key-type','ecdsa','--elliptic-curve','secp256r1'],'ECC-P384':['--key-type','ecdsa','--elliptic-curve','secp384r1']}
        if not isinstance(key,str) or key not in choices or type(auto) is not bool:raise ValueError('Invalid certificate options')
        req_domain=(params.get('domain') or params.get('hostname') or '').strip().lower().rstrip('.')
        domain=req_domain or settings.get('domain') or ('sorna-'+str(address).replace('.','-')+'.a-i.sh')
        if not req_domain and not p.managed_domain_provider(domain):raise ValueError('Installed custom domain is preserved; use the custom domain certificate form')
        if p.certificate_dns(domain,settings)!='verified':raise ValueError('Free hostname DNS does not match the selected server')
        pending=p.load('managed-domain-pending.json')
        if pending and (not isinstance(pending,dict) or pending.get('domain')!=domain or pending.get('nodeId')!=settings.get('nodeId','main')):raise ValueError('An unfinished certificate installation belongs to another domain or node; inspect before retrying')
        intent={'nodeId':settings.get('nodeId','main'),'domain':domain,'keyType':key,'autoRenew':auto}
        current=managed_domain_result(p,dict(settings,domain=domain))
        if current and current['certificateStatus'] in ['Healthy','Expiring'] and current.get('keyType')==key:
            updated=dict(settings,domain=domain,managedFreeDomain=True)
            if pending or current['autoRenew']!=auto or not settings.get('domain'):
                p.save('managed-domain-pending.json',intent)
                p.finish_certificate_issuance(domain,auto,key,'',updated)
                p.save('settings.json',updated)
                (p.ROOT/'managed-domain-pending.json').unlink(missing_ok=True)
                return managed_domain_result(p,updated)
            return current
        if settings.get('certificateManagedBy'):raise ValueError('Certificate is managed by the main server; renew it there')
        p.command(['nginx','-t']);p.command(['systemctl','is-active','--quiet','nginx'])
        options=['--force-renewal'] if current and current['certificateStatus'] in ['Healthy','Expiring'] else ['--keep-until-expiring']
        p.save('managed-domain-pending.json',intent)
        p.command(['certbot','certonly','--webroot','-w','/var/www/html','--cert-name',domain,'-d',domain,'--non-interactive','--agree-tos','--register-unsafely-without-email',*options,*choices[key]],timeout=300)
        updated=dict(settings,domain=domain,managedFreeDomain=True)
        p.finish_certificate_issuance(domain,auto,key,'',updated)
        p.save('settings.json',updated)
        (p.ROOT/'managed-domain-pending.json').unlink(missing_ok=True)
        return managed_domain_result(p,updated)

def managed_domain_node_operation(p,node,operation,params=None):
    settings=p.load('settings.json',{})
    if node==settings.get('nodeId','main'):
        if operation=='read':
            with p.locked_state():return managed_domain_result(p,p.load('settings.json',{}))
        if operation=='provision':return provision_managed_domain(p,params)
    if settings.get('nodeId','main')!='main':raise ValueError('Use the main panel for remote certificates')
    definition=next((row for row in p.load('inventory-tunnels.json',[]) if node in [row['entryServerId'],row['exitServerId']]),None)
    if not definition:raise ValueError('Selected node has no authorized management tunnel; connect it using the installer first')
    return p.tunnel_peer_call(node,definition['id'],{'operation':'managed-domain','action':operation,'params':params})


def certificates(settings):
    domain=settings.get('domain','')
    if not domain:return []
    if not re.fullmatch(r'[a-zA-Z0-9.-]{1,253}',domain):raise ValueError('Invalid configured certificate domain')
    path=pathlib.Path('/etc/letsencrypt/live')/domain/'cert.pem'
    result={'id':domain,'domain':domain,'provider':"Let's Encrypt",'status':'Missing','issuedAt':'','expiresAt':'','daysRemaining':0,'renewalState':'automatic','serverId':'main','serverName':settings.get('name','Main server'),'serverIp':settings.get('host',''),'usedByProtocols':[p for p in settings.get('selectedProtocolIds',[]) if p in ['vless-ws-tls','trojan-tls','ssh-tls','hysteria2']],'autoRenew':True}
    try:
        enabled=renewal_policy(renewal_file(domain).read_text());result.update({'autoRenew':enabled,'renewalState':'automatic' if enabled else 'manual'})
    except (OSError,ValueError):result.update({'autoRenew':False,'renewalState':'failed'})
    if not path.exists():return [result]
    try:
        metadata=ssl._ssl._test_decode_cert(str(path))
        issued=ssl.cert_time_to_seconds(metadata['notBefore']);expires=ssl.cert_time_to_seconds(metadata['notAfter'])
        now=time.time();days=int((expires-now)//86400)
        names=[value for kind,value in metadata.get('subjectAltName',[]) if kind=='DNS']
        result.update({'issuedAt':datetime.datetime.fromtimestamp(issued,datetime.timezone.utc).isoformat(),'expiresAt':datetime.datetime.fromtimestamp(expires,datetime.timezone.utc).isoformat(),'daysRemaining':days,'status':'Invalid' if domain not in names or issued>now or expires<=now else 'Expiring' if days<30 else 'Healthy'})
    except (ValueError,ssl.SSLError,OSError):result['status']='Invalid'
    try:
        key=certificate_key_type(path)
        if key:result['keyType']=key
    except (ValueError,OSError,subprocess.TimeoutExpired):pass
    return [result]

def issue_certificate(params,settings):
    if not isinstance(params,dict) or set(params)-{'domain','serverId','email','autoRenew','keyType'}:raise ValueError('Invalid certificate request')
    domain=params.get('domain','')
    if not isinstance(domain,str):raise ValueError('Invalid certificate domain')
    domain=domain.strip().lower().rstrip('.')
    if params.get('serverId')!='main':raise ValueError('Installed server is required')
    if domain!=settings.get('domain'):raise ValueError('A new domain requires certificate and listener migration; use the installed domain')
    key=params.get('keyType','ECC-P256');choices={'RSA-2048':['--key-type','rsa','--rsa-key-size','2048'],'ECC-P256':['--key-type','ecdsa','--elliptic-curve','secp256r1'],'ECC-P384':['--key-type','ecdsa','--elliptic-curve','secp384r1']}
    if not isinstance(key,str) or key not in choices:raise ValueError('Invalid certificate key type')
    auto=params.get('autoRenew',True)
    if type(auto) is not bool:raise ValueError('Invalid automatic renewal setting')
    email=params.get('email','')
    if not isinstance(email,str) or len(email)>254 or email and not re.fullmatch(r'[A-Za-z0-9.!#$%&\x27*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?',email):raise ValueError('Invalid ACME email')
    if certificate_dns(domain,settings)!='verified':raise ValueError('Domain DNS does not match the installed server')
    command(['nginx','-t']);command(['systemctl','is-active','--quiet','nginx'])
    args=['certbot','certonly','--webroot','-w','/var/www/html','--cert-name',domain,'-d',domain,'--non-interactive','--agree-tos','--force-renewal',*choices[key]]
    args+=['--email',email] if email else ['--register-unsafely-without-email']
    command(args,timeout=300)
    try:return finish_certificate_issuance(domain,auto,key,email,settings)
    except Exception as error:
        raise ValueError('Certbot completed but certificate installation verification failed: '+str(error)) from error

def finish_certificate_issuance(domain,auto,key,email,settings):
    result=certificates(settings)[0]
    if result['status'] not in ['Healthy','Expiring']:raise ValueError('Certificate file remains missing or invalid after issuance')
    if result.get('keyType')!=key:raise ValueError('Issued certificate key type does not match the request or could not be verified')
    path=renewal_file(domain);original=path.read_text();updated=renewal_policy(original,auto)
    backup=ROOT/'certificate-renewal-backup.conf';backup.write_text(original);backup.chmod(0o600)
    temporary=path.with_suffix('.sorna.tmp')
    try:
        temporary.write_text(updated);temporary.chmod(0o600);temporary.replace(path)
    finally:temporary.unlink(missing_ok=True)
    active=set(settings.get('selectedProtocolIds',[]))-set(settings.get('disabledProtocolIds',[]))
    units=[]
    if settings.get('panelTls'):command(['nginx','-t']);units.append('nginx')
    if active & {'vless-ws-tls','trojan-tls'}:
        command(['/usr/local/bin/xray','run','-test','-config',str(ROOT/'xray.json')]);units.append('sorna-xray')
    if 'ssh-tls' in active:units.extend(['sorna-sshd-tls','sorna-stunnel'])
    if 'hysteria2' in active:units.append('sorna-hysteria')
    for unit in units:
        command(['systemctl','reload-or-restart',unit]);command(['systemctl','is-active','--quiet',unit])
    audit('Certificate issued and installed '+domain)
    result=certificates(settings)[0];result.update({'type':'user_domain','dnsStatus':'verified','keyType':key,'acmeEmail':email})
    return result

GEODATA_CACHE={}

def recover_routing_change(apply_runtime=True):
    record=load('routing-change.json')
    if not record:return False
    names={'xray.json','routing-state.json','outbound-state.json'}
    if not isinstance(record,dict) or record.get('phase') not in ['prepared','committed'] or any(not isinstance(record.get(key),dict) or set(record[key])!=names for key in ['old','new']):raise ValueError('Invalid routing recovery journal')
    for name in names:
        if load(name) not in [record['old'][name],record['new'][name]]:raise ValueError('Routing recovery cannot overwrite newer configuration')
    state=record['new'] if record['phase']=='committed' else record['old']
    for name,value in state.items():
        if value is None:(ROOT/name).unlink(missing_ok=True)
        else:save(name,value)
    if apply_runtime:
        command(['/usr/local/bin/xray','run','-test','-config',str(ROOT/'xray.json')])
        command(['systemctl','restart','sorna-xray']);command(['systemctl','is-active','--quiet','sorna-xray'])
    (ROOT/'routing-change.json').unlink()
    return True

def recover_country_routing(apply_runtime=True):
    record=load('country-routing-change.json')
    if not record:return
    if record.get('phase') not in ['prepared','committed']:raise ValueError('Invalid country routing recovery phase')
    old=record['old'];new=record['new'];current=load('xray.json')
    if current not in [old['xray.json'],new['xray.json']]:raise ValueError('Country recovery cannot overwrite a newer Xray configuration')
    state=new if record['phase']=='committed' else old
    for name,value in state.items():
        if name not in ['xray.json','country-routing.json','routing-state.json']:raise ValueError('Invalid country recovery state file')
        save(name,value)
    if apply_runtime:
        command(['/usr/local/bin/xray','run','-test','-config',str(ROOT/'xray.json')])
        command(['systemctl','restart','sorna-xray']);command(['systemctl','is-active','--quiet','sorna-xray'])
    (ROOT/'country-routing-change.json').unlink()

def protobuf_fields(data):
    position=0
    def varint():
        nonlocal position
        value=0
        for shift in range(0,70,7):
            if position>=len(data):raise ValueError('Truncated geodata')
            byte=data[position];position+=1;value|=(byte&127)<<shift
            if not byte&128:return value
        raise ValueError('Invalid geodata varint')
    while position<len(data):
        key=varint();field=key>>3;wire=key&7
        if not field:raise ValueError('Invalid geodata field')
        if wire==0:value=varint()
        elif wire in [1,2,5]:
            size=varint() if wire==2 else 8 if wire==1 else 4
            if size>len(data)-position:raise ValueError('Truncated geodata field')
            value=memoryview(data)[position:position+size];position+=size
        else:raise ValueError('Unsupported geodata wire type')
        yield field,wire,value

def installed_geodata(name):
    path=ROOT/name;stat=path.stat()
    if not 0<stat.st_size<=64*1024*1024:raise ValueError('Invalid geodata file size')
    key=(str(path),stat.st_mtime_ns,stat.st_size)
    cached=GEODATA_CACHE.get(name)
    if cached and cached['key']==key:return cached
    data=path.read_bytes();counts={}
    for field,wire,entry in protobuf_fields(data):
        if field!=1 or wire!=2:continue
        code=None;count=0
        for nested,nested_wire,value in protobuf_fields(entry):
            if nested==1 and nested_wire==2:code=bytes(value).decode('ascii').lower()
            if nested==2 and nested_wire==2:count+=1
        if code:counts[code]=counts.get(code,0)+count
    result={'key':key,'counts':counts,'sha256':hashlib.sha256(data).hexdigest(),'updated':datetime.datetime.fromtimestamp(stat.st_mtime,datetime.timezone.utc).isoformat()}
    GEODATA_CACHE[name]=result;return result

def country_domain_category(code,counts):
    # Community GeoSite uses category-ir/category-ru; custom files may use ISO names.
    return next((tag for tag in [code,'category-'+code] if counts.get(tag)),None)

def country_domain_patterns(code,counts):
    category=country_domain_category(code,counts)
    return ['geosite:'+category] if category else ['domain:'+code]

def country_profiles():
    installed=bool(load('xray.json'));state=load('country-routing.json',{})
    datasets={};failures=[]
    for name in ['geoip.dat','geosite.dat']:
        try:datasets[name]=installed_geodata(name)
        except (OSError,ValueError,UnicodeError):
            datasets[name]={'counts':{},'sha256':'unavailable','updated':''};failures.append(name)
    ipdata=datasets['geoip.dat'];domains=datasets['geosite.dat']
    result=[]
    for code,name in [('ir','Iran'),('cn','China'),('ru','Russia'),('all','Full VPN (All Routed)')]:
        stored=state.get(code,{})
        reason='Install Xray before configuring country routing.' if not installed else 'Missing or invalid installed dataset: '+', '.join(failures) if failures else 'Installed GeoIP has no dataset for '+code.upper() if code!='all' and not ipdata['counts'].get(code) else ''
        result.append({'id':'profile-'+('full-vpn' if code=='all' else code),'countryName':name,'countryCode':code.upper(),'mode':stored.get('mode','vpn'),'dnsMode':stored.get('dnsMode','remote'),'cidrCount':ipdata['counts'].get(code,0),'domainCount':domains['counts'].get(country_domain_category(code,domains['counts']),0) if code!='all' else 0,'datasetSource':'Installed Xray geoip.dat / geosite.dat','datasetVersion':ipdata['sha256'][:12]+'/'+domains['sha256'][:12],'lastUpdated':max(ipdata['updated'],domains['updated']) or 'Unavailable','health':'warning' if reason else 'healthy','customOverridesCount':0,'canConfigure':not bool(reason),'unavailableReason':reason})
    return result

def country_rules(state,cfg):
    if not state:return []
    ipdata=installed_geodata('geoip.dat');domains=installed_geodata('geosite.dat')
    outbounds=cfg.get('outbounds',[]);tags={row.get('tag') for row in outbounds}
    if not outbounds:raise ValueError('No installed Xray outbound')
    routing=cfg.get('routing',{})
    default=next((row for row in routing.get('rules',[]) if row.get('ruleTag')=='sorna-default'),{'outboundTag':outbounds[0]['tag']})
    balancer_tags={row.get('tag') for row in routing.get('balancers',[])}
    result=[]
    for code,options in sorted(state.items(),key=lambda item:item[0]=='all'):
        mode=options['mode']
        target={'outboundTag':'direct' if mode=='direct' else 'block'} if mode in ['direct','block'] else {key:default[key] for key in ['outboundTag','balancerTag'] if default.get(key)}
        if len(target)!=1 or ('outboundTag' in target and target['outboundTag'] not in tags) or ('balancerTag' in target and target['balancerTag'] not in balancer_tags):raise ValueError('Required country outbound or balancer is not installed')
        base={'type':'field',**target,'ruleTag':'sorna-country-'+code}
        if code=='all':result.append(dict(base,network='tcp,udp'));continue
        result.append(dict(base,domain=country_domain_patterns(code,domains['counts']),ruleTag=base['ruleTag']+'-domain'))
        if ipdata['counts'].get(code):result.append(dict(base,ip=['geoip:'+code],ruleTag=base['ruleTag']+'-ip'))
        else:raise ValueError('Installed GeoIP has no dataset for '+code.upper())
    return result

def configure_country_dns(cfg,state,settings):
    dns=cfg.setdefault('dns',{});servers=dns.get('servers') or ['localhost']
    # Remove only entries owned by this feature; preserve manual DNS servers and flags.
    servers=[row for row in servers if not isinstance(row,dict) or not str(row.get('tag','')).startswith('sorna-country-dns-')]
    # The managed system resolver follows global DNS changes and encryption.
    # Preserve explicit Xray resolvers instead of freezing bootstrap IPs here.
    domains=installed_geodata('geosite.dat')['counts']
    entries=[]
    for code,options in state.items():
        if code=='all' or options.get('dnsMode')=='remote':continue
        patterns=country_domain_patterns(code,domains)
        entries.append({'address':'localhost','domains':patterns,'skipFallback':True,'tag':'sorna-country-dns-'+code})
    dns['servers']=entries+servers
    for outbound in cfg.get('outbounds',[]):
        if outbound.get('protocol')=='freedom':outbound.setdefault('settings',{})['targetStrategy']='UseIP'

def recover_xray_inbound_change(apply_runtime=True):
    record=load('xray-inbound-change.json')
    if not record:return False
    names={'xray.json','disabled-inbounds.json','settings.json'}
    if not isinstance(record,dict) or record.get('phase') not in ['prepared','committed'] or any(not isinstance(record.get(key),dict) or set(record[key])!=names for key in ['old','new']):raise ValueError('Invalid Xray inbound recovery record')
    for name in names:
        if load(name) not in [record['old'][name],record['new'][name]]:raise ValueError('Inbound recovery cannot overwrite newer configuration')
    selected=record['new'] if record['phase']=='committed' else record['old']
    if 'firewall' in record:
        restore_custom_xray_firewall(record['firewall'],'new' if record['phase']=='committed' else 'old',apply_runtime)
    for name,value in selected.items():
        if value is None:(ROOT/name).unlink(missing_ok=True)
        else:save(name,value)
    if apply_runtime:
        command(['/usr/local/bin/xray','run','-test','-config',str(ROOT/'xray.json')])
        command(['systemctl','restart','sorna-xray']);command(['systemctl','is-active','--quiet','sorna-xray'])
    (ROOT/'xray-inbound-change.json').unlink()
    return True

def xray_inbound_revision():
    state={name:load(name) for name in ['xray.json','disabled-inbounds.json','settings.json']}
    return hashlib.sha256(json.dumps(state,sort_keys=True,separators=(',',':'),ensure_ascii=True).encode()).hexdigest()

CUSTOM_FIREWALL_HOOK='\n# Sorna managed custom Xray listeners\n/usr/bin/python3 /usr/local/lib/sorna/control_plane.py custom-xray-firewall\n'

def custom_xray_rules(settings):
    records=settings.get('customXrayInbounds',{})
    if not isinstance(records,dict) or len(records)>64:raise ValueError('Invalid custom listener registry')
    result={}
    for tag in records:
        port=settings.get('ports',{}).get(tag)
        if not isinstance(tag,str) or not re.fullmatch(r'[A-Za-z0-9_.-]{1,100}',tag) or type(port) is not int or not 1<=port<=65535:raise ValueError('Invalid custom listener firewall ownership')
        result[tag]=port
    return result

def custom_xray_udp_rules(settings):
    rules=custom_xray_rules(settings)
    return {tag:port for tag,port in rules.items() if settings['customXrayInbounds'][tag].get('udp') is True}

def custom_xray_firewall_rule(tag,port,present,transport='tcp'):
    custom_xray_rules({'customXrayInbounds':{tag:{}},'ports':{tag:port}})
    if transport not in ['tcp','udp']:raise ValueError('Invalid custom firewall transport')
    rule=['INPUT','-p',transport,'--dport',str(port),'-m','comment','--comment','sorna-xray:'+tag,'-j','ACCEPT']
    def exists():
        result=subprocess.run(['iptables','-w','10','-C',*rule],capture_output=True,timeout=15)
        if result.returncode not in [0,1]:raise ValueError('Custom listener firewall check failed')
        return result.returncode==0
    if exists()!=present:command(['iptables','-w','10','-I' if present else '-D',*rule])
    if exists()!=present:raise ValueError('Custom listener firewall readback failed')

def write_custom_xray_firewall_script(value):
    if not isinstance(value,str) or len(value.encode())>2097152 or FIREWALL_SCRIPT.is_symlink():raise ValueError('Invalid managed firewall script')
    temporary=FIREWALL_SCRIPT.with_suffix('.xray.tmp')
    try:
        with temporary.open('w') as stream:
            os.chmod(temporary,0o700);stream.write(value);stream.flush();os.fsync(stream.fileno())
        temporary.replace(FIREWALL_SCRIPT)
        if os.name!='nt':
            descriptor=os.open(str(FIREWALL_SCRIPT.parent),os.O_RDONLY)
            try:os.fsync(descriptor)
            finally:os.close(descriptor)
    finally:temporary.unlink(missing_ok=True)

def restore_custom_xray_firewall(record,selected,apply_runtime=True):
    if not isinstance(record,dict) or set(record) not in [{'oldScript','newScript','oldRules','newRules'},{'oldScript','newScript','oldRules','newRules','oldUdpRules','newUdpRules'}] or selected not in ['old','new']:raise ValueError('Invalid custom firewall recovery record')
    for key in ['oldScript','newScript']:
        if not isinstance(record[key],str) or len(record[key].encode())>2097152:raise ValueError('Invalid custom firewall recovery script')
    for key in ['oldRules','newRules']:
        if not isinstance(record[key],dict):raise ValueError('Invalid custom firewall recovery rules')
        custom_xray_rules({'customXrayInbounds':{tag:{} for tag in record[key]},'ports':record[key]})
    for key in ['oldUdpRules','newUdpRules']:
        rules=record.get(key,{})
        if not isinstance(rules,dict):raise ValueError('Invalid UDP firewall recovery rules')
        custom_xray_rules({'customXrayInbounds':{tag:{} for tag in rules},'ports':rules})
    if FIREWALL_SCRIPT.is_symlink() or FIREWALL_SCRIPT.read_text() not in [record['oldScript'],record['newScript']]:raise ValueError('Newer firewall script prevents recovery')
    wanted=record[selected+'Rules']
    if apply_runtime:
        for tag,port in wanted.items():custom_xray_firewall_rule(tag,port,True)
        for tag,port in set(record['oldRules'].items())|set(record['newRules'].items()):
            if wanted.get(tag)!=port:custom_xray_firewall_rule(tag,port,False)
    if apply_runtime:
        wanted_udp=record.get(selected+'UdpRules',{})
        for tag,port in wanted_udp.items():custom_xray_firewall_rule(tag,port,True,'udp')
        for tag,port in set(record.get('oldUdpRules',{}).items())|set(record.get('newUdpRules',{}).items()):
            if wanted_udp.get(tag)!=port:custom_xray_firewall_rule(tag,port,False,'udp')
    write_custom_xray_firewall_script(record[selected+'Script'])

def wait_xray_listener_ready(inbound,timeout=10):
    address=ipaddress.ip_address(inbound.get('listen','0.0.0.0'))
    host=('::1' if address.version==6 else '127.0.0.1') if address.is_unspecified else str(address)
    deadline=time.monotonic()+timeout
    while True:
        try:
            if not (inbound.get('protocol')=='dokodemo-door' and inbound.get('settings',{}).get('network')=='udp'):
                with socket.create_connection((host,inbound['port']),timeout=min(0.5,max(0.01,deadline-time.monotonic()))):pass
            command(['systemctl','is-active','--quiet','sorna-xray'])
            if custom_inbound_uses_udp(inbound):
                pid=command(['systemctl','show','sorna-xray','--property=MainPID','--value'])
                ready=False
                if pid.isdigit() and int(pid)>0:
                    for line in command(['ss','-H','-lunp']).splitlines():
                        fields=line.split()
                        if len(fields)<4 or not re.search(r'\bpid='+re.escape(pid)+r',',line):continue
                        local,port=fields[3].rsplit(':',1)
                        local=local.strip('[]')
                        if port==str(inbound['port']) and (local==str(address) or local=='*' or (address.is_unspecified and local in ['0.0.0.0','::'])):
                            ready=True;break
                if not ready:raise OSError('Xray UDP listener is not ready')
            return
        except OSError:
            if time.monotonic()>=deadline:raise ValueError('Xray listener did not become ready; configuration will be restored')
            time.sleep(min(0.1,max(0,deadline-time.monotonic())))

def custom_inbound_uses_udp(inbound):
    options=inbound.get('settings',{})
    return inbound.get('protocol')=='shadowsocks' or (inbound.get('protocol')=='socks' and options.get('udp') is True) or (inbound.get('protocol')=='dokodemo-door' and 'udp' in options.get('network','tcp').split(','))

def validate_proxy_inbound(inbound):
    protocol=inbound['protocol'];options=inbound['settings']
    if protocol in ['socks','http']:
        accounts=options.get('accounts',[])
        if not isinstance(accounts,list) or len(accounts)>32:raise ValueError('Invalid proxy accounts')
        for account in accounts:
            if not isinstance(account,dict) or set(account)!={'user','pass'} or any(not isinstance(account[k],str) or not 1<=len(account[k])<=255 or any(ord(c)<32 for c in account[k]) for k in ['user','pass']):raise ValueError('Proxy username and password are required')
        if len({account['user'] for account in accounts})!=len(accounts):raise ValueError('Duplicate proxy username')
        if protocol=='socks':
            if options.get('auth','noauth') not in ['noauth','password'] or type(options.get('udp',False)) is not bool:raise ValueError('Invalid SOCKS options')
            if options.get('auth')=='password' and not accounts:raise ValueError('SOCKS password authentication requires an account')
            if options.get('auth','noauth')=='noauth' and accounts:raise ValueError('Anonymous SOCKS must not contain accounts')
    elif protocol=='dokodemo-door':
        address=options.get('address');port=options.get('port')
        if not isinstance(address,str) or not address or len(address)>253 or not re.fullmatch(r'[A-Za-z0-9_.:-]+',address):raise ValueError('Invalid forwarding target address')
        if type(port) is not int or not 1<=port<=65535 or options.get('network','tcp') not in ['tcp','udp','tcp,udp']:raise ValueError('Invalid forwarding port or network')
        if options.get('followRedirect',False) is not False:raise ValueError('Transparent redirect requires separate routing configuration')
    stream=inbound.get('streamSettings',{})
    if stream.get('network','tcp') not in ['tcp','raw'] or stream.get('security','none') not in (['none','tls'] if protocol=='http' else ['none']):raise ValueError('Unsupported proxy transport')

def apply_custom_xray_inbounds(request,settings,revision):
    if not isinstance(revision,str) or not re.fullmatch(r'[0-9a-f]{64}',revision) or not hmac.compare_digest(revision,xray_inbound_revision()):raise ValueError('Installed configuration changed; refresh Xray listeners before saving')
    if not isinstance(request,dict) or set(request)!={'create','delete'} or not isinstance(request['create'],list) or not isinstance(request['delete'],list) or not 1<=len(request['create'])+len(request['delete'])<=64:raise ValueError('Invalid custom listener change')
    original={name:load(name) for name in ['xray.json','disabled-inbounds.json','settings.json']}
    cfg=json.loads(json.dumps(original['xray.json']));inactive=json.loads(json.dumps(original['disabled-inbounds.json'] or []));updated=json.loads(json.dumps(settings))
    registry=updated.setdefault('customXrayInbounds',{})
    custom_xray_rules(updated)
    installed={row['tag']:row for row in cfg.get('inbounds',[])+inactive}
    deleted=request['delete']
    if any(not isinstance(tag,str) or tag not in registry for tag in deleted) or len(set(deleted))!=len(deleted):raise ValueError('Only registered custom listeners may be deleted')
    for tag in deleted:
        if any(tag in client.get('protocolIds',[]) for client in load('clients.json',[])):raise ValueError('Remove account assignments before deleting this listener')
        if tag in settings.get('xrayInboundTunnels',{}) or any(tag in row.get('ports',{}) or tag in row.get('targetPorts',{}) for row in load('inventory-tunnels.json',[])) or tag in load('tunnel/current/metadata.json',{}).get('targetPorts',{}):raise ValueError('Remove tunnel assignments before deleting this listener')
        registry.pop(tag);updated['ports'].pop(tag,None)
    cfg['inbounds']=[row for row in cfg.get('inbounds',[]) if row['tag'] not in deleted]
    inactive=[row for row in inactive if row['tag'] not in deleted]
    updated['selectedProtocolIds']=[tag for tag in updated.get('selectedProtocolIds',[]) if tag not in deleted]
    updated['disabledProtocolIds']=[tag for tag in updated.get('disabledProtocolIds',[]) if tag not in deleted]
    for item in request['create']:
        if not isinstance(item,dict) or set(item)!={'config','remark','enable'} or not isinstance(item['config'],dict) or type(item['enable']) is not bool:raise ValueError('Invalid custom listener request')
        inbound=json.loads(json.dumps(item['config']));tag=inbound.get('tag');port=inbound.get('port');remark=item['remark']
        if not isinstance(tag,str) or not re.fullmatch(r'[A-Za-z0-9_.-]{1,100}',tag) or tag in installed or tag in updated.get('selectedProtocolIds',[]) or tag in ['wireguard','ssh-direct','ssh-tls']:raise ValueError('Custom listener tag is invalid or already installed')
        if inbound.get('protocol') not in ['vless','trojan','vmess','shadowsocks','socks','http','dokodemo-door']:raise ValueError('Unsupported managed custom listener protocol')
        if type(port) is not int or not 1<=port<=65535 or port in [22,8091,8093] or any(value==port for name,value in updated.get('ports',{}).items() if name!='wireguard') or port==updated.get('webPanel',{}).get('port'):raise ValueError('Custom listener port is invalid or reserved')
        if not isinstance(remark,str) or not 1<=len(remark)<=100 or any(ord(char)<32 for char in remark):raise ValueError('Invalid custom listener remark')
        address=inbound.get('listen','0.0.0.0')
        try:ip=ipaddress.ip_address(address)
        except ValueError:raise ValueError('Custom listener requires an IP listen address')
        with socket.socket(socket.AF_INET6 if ip.version==6 else socket.AF_INET,socket.SOCK_STREAM) as probe:
            try:probe.bind((str(ip),port))
            except OSError as failure:raise ValueError('Custom listener port is already in use or its address is unavailable') from failure
        if not isinstance(inbound.get('settings'),dict) or inbound['settings'].get('clients'):raise ValueError('Create an empty listener and assign managed accounts afterwards')
        if inbound['protocol'] in ['socks','http','dokodemo-door']:validate_proxy_inbound(inbound)
        if inbound['protocol']=='vless' and inbound['settings'].get('decryption','none')!='none':raise ValueError('VLESS encryption export is not implemented; decryption must be none')
        if inbound['protocol']=='shadowsocks':
            shadowsocks_account(inbound,{'id':'validation','trojanPassword':'validation'})
            if inbound['settings'].get('network','tcp,udp')!='tcp,udp':raise ValueError('Managed Shadowsocks requires TCP and UDP')
            inbound['settings']['network']='tcp,udp'
        if custom_inbound_uses_udp(inbound):
            with socket.socket(socket.AF_INET6 if ip.version==6 else socket.AF_INET,socket.SOCK_DGRAM) as probe:
                try:probe.bind((str(ip),port))
                except OSError as failure:raise ValueError('Custom UDP listener port is already in use') from failure
        stream=inbound.get('streamSettings',{})
        if not isinstance(stream,dict) or stream.get('network','tcp') not in ['tcp','raw','ws','grpc'] or stream.get('security','none') not in ['none','tls','reality']:raise ValueError('Custom listener transport export is not implemented')
        if inbound['protocol']=='shadowsocks' and (stream.get('network','tcp') not in ['tcp','raw'] or stream.get('security','none')!='none'):raise ValueError('Managed Shadowsocks uses native TCP/UDP without an additional transport')
        if inbound['protocol']=='vmess' and stream.get('security')=='reality':raise ValueError('VMess REALITY is not supported')
        if stream.get('security')=='tls':
            domain=settings.get('domain','')
            if not isinstance(domain,str) or not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9.-]{0,251}[A-Za-z0-9]',domain) or '..' in domain:raise ValueError('Install a managed TLS domain before creating this listener')
            tls=stream.setdefault('tlsSettings',{})
            if not isinstance(tls,dict):raise ValueError('Invalid custom TLS settings')
            certificates=[{'certificateFile':f'/etc/letsencrypt/live/{domain}/fullchain.pem','keyFile':f'/etc/letsencrypt/live/{domain}/privkey.pem'}]
            if tls.get('certificates') not in [None,certificates]:raise ValueError('Custom TLS listeners use the installed managed certificate')
            tls['certificates']=certificates
        if inbound['protocol'] in ['vless','trojan','vmess','shadowsocks']:inbound['settings']['clients']=[]
        installed[tag]=inbound;registry[tag]={'remark':remark,**({'udp':True} if custom_inbound_uses_udp(inbound) else {})}
        updated['selectedProtocolIds'].append(tag);updated['ports'][tag]=port
        if item['enable']:cfg['inbounds'].append(inbound)
        else:inactive.append(inbound);updated['disabledProtocolIds'].append(tag)
    if len(installed)-len(deleted)>64:raise ValueError('At most 64 Xray listeners are supported')
    old_rules=custom_xray_rules(settings);new_rules=custom_xray_rules(updated)
    if FIREWALL_SCRIPT.is_symlink() or not FIREWALL_SCRIPT.is_file():raise ValueError('Installed managed firewall script is required')
    old_script=FIREWALL_SCRIPT.read_text();base=old_script.removesuffix(CUSTOM_FIREWALL_HOOK)
    if CUSTOM_FIREWALL_HOOK in base:raise ValueError('Managed firewall hook was changed; inspect before saving')
    new_script=base+CUSTOM_FIREWALL_HOOK if new_rules else base
    replacement={'xray.json':cfg,'disabled-inbounds.json':inactive,'settings.json':updated}
    record={'phase':'prepared','old':original,'new':replacement,'firewall':{'oldScript':old_script,'newScript':new_script,'oldRules':old_rules,'newRules':new_rules,'oldUdpRules':custom_xray_udp_rules(settings),'newUdpRules':custom_xray_udp_rules(updated)}}
    candidate=ROOT/'xray-custom-candidate.json'
    try:
        save(candidate.name,cfg);command(['/usr/local/bin/xray','run','-test','-config',str(candidate)])
        collect_client_usage(load('clients.json',[]));save('xray-inbound-change.json',record)
        try:
            restore_custom_xray_firewall(record['firewall'],'new')
            for name,value in replacement.items():save(name,value)
            command(['systemctl','restart','sorna-xray']);command(['systemctl','is-active','--quiet','sorna-xray'])
            for item in request['create']:
                if item['enable']:wait_xray_listener_ready(item['config'])
            save('xray-inbound-change.json',dict(record,phase='committed'));(ROOT/'xray-inbound-change.json').unlink()
        except Exception as failure:
            committed=load('xray-inbound-change.json',{}).get('phase')=='committed'
            try:recover_xray_inbound_change()
            except Exception as recovery:raise ValueError('Custom listener change failed; recovery remains incomplete') from failure
            if not committed:raise
    finally:candidate.unlink(missing_ok=True)
    audit('Custom Xray listener inventory changed')
    return {'success':True,'message':'Custom listener configuration and owned firewall rules applied.'}

def apply_xray_sniffing(rows,settings,expected_revision=None):
    if expected_revision is not None:
        if not isinstance(expected_revision,str) or not re.fullmatch(r'[0-9a-f]{64}',expected_revision) or not hmac.compare_digest(expected_revision,xray_inbound_revision()):raise ValueError('Installed configuration changed; refresh Xray listeners before saving')
    if not isinstance(rows,list) or len(rows)>64:raise ValueError('Invalid inbound list')
    cfg=load('xray.json',{})
    inactive=load('disabled-inbounds.json',[])
    installed={i['tag']:i for i in cfg.get('inbounds',[])+inactive}
    if len(rows)!=len(installed) or {r.get('id') for r in rows}!=set(installed):raise ValueError('Adding/removing listeners requires a listener migration')
    disabled=[];routes=dict(settings.get('xrayInboundTunnels',{}))
    for row in rows:
        if set(row)-{'id','enable','sniffing','wsPath','wsHost','wsEarlyData','tlsOptions','realityOptions','tunnelId'}:raise ValueError('Unsupported inbound operation')
        if 'tunnelId' in row:
            validated_inbound_tunnel(row['tunnelId'],settings,installed[row['id']])
            if row['tunnelId']:routes[row['id']]=row['tunnelId']
            else:routes.pop(row['id'],None)
        if 'wsPath' in row:
            path=row['wsPath'];stream=installed[row['id']].get('streamSettings',{})
            if stream.get('network')!='ws':raise ValueError('WebSocket path requires an installed WebSocket listener')
            if not isinstance(path,str) or not 1<=len(path)<=1024 or not path.startswith('/') or path.startswith('//') or any(ord(c)<=32 or ord(c)==127 for c in path) or '#' in path:raise ValueError('Invalid WebSocket path')
            stream.setdefault('wsSettings',{})['path']=path
        if 'wsHost' in row or 'wsEarlyData' in row:
            stream=installed[row['id']].get('streamSettings',{})
            if stream.get('network')!='ws':raise ValueError('WebSocket options require an installed WebSocket listener')
            options=stream.setdefault('wsSettings',{})
            if 'wsHost' in row:
                host=row['wsHost']
                if not isinstance(host,str) or len(host)>253 or (host and not re.fullmatch(r'[A-Za-z0-9.\[\]:-]+',host)):raise ValueError('Invalid WebSocket host')
                if host:
                    parsed=urlsplit('//'+host)
                    if not parsed.hostname or parsed.username or parsed.password or (parsed.port is not None and not 1<=parsed.port<=65535):raise ValueError('Invalid WebSocket host')
                options['host']=host
                options['headers']={key:value for key,value in options.get('headers',{}).items() if key.lower()!='host'}
                if not options['headers']:options.pop('headers')
            if 'wsEarlyData' in row:
                if type(row['wsEarlyData']) is not bool:raise ValueError('Invalid WebSocket early data state')
                parsed=urlsplit(options.get('path','/'))
                pairs=[(key,value) for key,value in parse_qsl(parsed.query,keep_blank_values=True) if key!='ed']
                if row['wsEarlyData']:pairs.append(('ed','2560'))
                options['path']=urlunsplit(('', '',parsed.path,urlencode(pairs),''))
        if 'realityOptions' in row:
            stream=installed[row['id']].get('streamSettings',{})
            options=row['realityOptions']
            if stream.get('security')!='reality':raise ValueError('REALITY options require an installed REALITY listener')
            if not isinstance(options,dict) or set(options)!={'target','serverNames'}:raise ValueError('Unsupported REALITY options')
            target=options['target'];names=options['serverNames']
            if not isinstance(target,str) or not re.fullmatch(r'[A-Za-z0-9.\[\]:-]{1,259}',target):raise ValueError('Invalid REALITY target')
            parsed=urlsplit('//'+target)
            if not parsed.hostname or parsed.port is None or not 1<=parsed.port<=65535 or parsed.username or parsed.password:raise ValueError('REALITY target requires a hostname and port')
            if not isinstance(names,list) or not 1<=len(names)<=16 or any(not isinstance(name,str) or len(name)>253 or not re.fullmatch(r'[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?',name) or '..' in name for name in names) or len(set(names))!=len(names):raise ValueError('Invalid REALITY server names')
            reality=stream.setdefault('realitySettings',{})
            reality['target']=target;reality.pop('dest',None);reality['serverNames']=names
        if 'tlsOptions' in row:
            stream=installed[row['id']].get('streamSettings',{})
            if stream.get('security')!='tls':raise ValueError('TLS options require an installed TLS listener')
            options=row['tlsOptions']
            allowed={'minVersion','maxVersion','alpn','rejectUnknownSni'}
            if not isinstance(options,dict) or set(options)-allowed:raise ValueError('Unsupported TLS options')
            merged=dict(stream.get('tlsSettings',{}),**options)
            minimum=merged.get('minVersion') or '1.2';maximum=merged.get('maxVersion') or '1.3'
            if minimum not in ['1.2','1.3'] or maximum not in ['1.2','1.3'] or minimum>maximum:raise ValueError('Invalid TLS version range')
            alpn=merged.get('alpn',[])
            if not isinstance(alpn,list) or len(alpn)>2 or any(not isinstance(value,str) or value not in ['h2','http/1.1'] for value in alpn) or len(set(alpn))!=len(alpn):raise ValueError('Invalid TLS ALPN')
            if stream.get('network')=='ws' and alpn and 'http/1.1' not in alpn:raise ValueError('WebSocket TLS requires HTTP/1.1 ALPN')
            if type(merged.get('rejectUnknownSni',False)) is not bool:raise ValueError('Invalid TLS SNI rejection state')
            stream['tlsSettings']=merged
        if not isinstance(row.get('enable'),bool):raise ValueError('Invalid enabled state')
        sniff=row.get('sniffing',{})
        if not isinstance(sniff,dict) or set(sniff)-{'enabled','destOverride','metadataOnly','routeOnly'}:raise ValueError('Invalid sniffing options')
        if any(not isinstance(sniff.get(k,False),bool) for k in ['enabled','metadataOnly','routeOnly']):raise ValueError('Invalid sniffing flag')
        overrides=sniff.get('destOverride',[])
        if not isinstance(overrides,list) or any(p not in ['http','tls','quic','fakedns','fakedns+others'] for p in overrides):raise ValueError('Invalid sniffing protocol')
        installed[row['id']]['sniffing']=sniff
        if not row['enable']:disabled.append(row['id'])
    original={name:load(name) for name in ['xray.json','disabled-inbounds.json','settings.json']}
    cfg['inbounds']=[i for tag,i in installed.items() if tag not in disabled]
    inactive=[i for tag,i in installed.items() if tag in disabled]
    updated_settings=dict(settings,disabledProtocolIds=sorted((set(settings.get('disabledProtocolIds',[]))-set(installed))|set(disabled)),xrayInboundTunnels=routes)
    replacement={'xray.json':cfg,'disabled-inbounds.json':inactive,'settings.json':updated_settings}
    candidate=ROOT/'xray-candidate.json'
    try:
        candidate.write_text(json.dumps(cfg));candidate.chmod(0o600)
        command(['/usr/local/bin/xray','run','-test','-config',str(candidate)])
        # Read the running engine before a listener restart resets its counters.
        # Keep this after candidate validation so rejected edits do not sample usage.
        collect_client_usage(load('clients.json',[]))
        record={'phase':'prepared','old':original,'new':replacement}
        save('xray-inbound-change.json',record)
        try:
            for name,value in replacement.items():save(name,value)
            command(['systemctl','restart','sorna-xray'])
            command(['systemctl','is-active','--quiet','sorna-xray'])
            save('xray-inbound-change.json',dict(record,phase='committed'))
            (ROOT/'xray-inbound-change.json').unlink()
        except Exception as failure:
            committed=load('xray-inbound-change.json',{}).get('phase')=='committed'
            try:recover_xray_inbound_change()
            except Exception as recovery:raise ValueError('Xray inbound change failed; recovery remains incomplete') from failure
            if not committed:raise
    finally:candidate.unlink(missing_ok=True)
    audit('Xray listener activation and sniffing settings applied')
    return {'success':True,'message':'Installed listener activation, sniffing and WebSocket path settings applied; service active.'}

def deletion_records():
    records=load('client-deletions.json',{})
    current={key:value for key,value in records.items() if value.get('expiresAt',0)>time.time()}
    if len(current)!=len(records):save('client-deletions.json',current)
    return current

def deleted_client_operation(identifier,operation,restore=False):
    if not isinstance(identifier,str) or not re.fullmatch(r'cli-[0-9a-f]{16}',identifier) or not isinstance(operation,str) or not re.fullmatch(r'[0-9a-f]{32}',operation):raise ValueError('Invalid client deletion recovery identity')
    records=deletion_records();record=records.get(identifier)
    if not record:
        if not restore:return True
        raise ValueError('Client deletion recovery record is absent or expired')
    if not hmac.compare_digest(record['operationId'],operation):raise ValueError('Another deletion owns this recovery record')
    if restore:
        clients=load('clients.json',[]);original=record['client'];existing=next((client for client in clients if client['id']==identifier),None)
        if existing:
            if client_revision(existing)!=record['revision']:raise ValueError('A newer account prevents deletion recovery')
        else:
            if original.get('expiresAt') and datetime.datetime.fromisoformat(original['expiresAt'].replace('Z','+00:00'))<=datetime.datetime.now(datetime.timezone.utc):original=dict(original,status='EXPIRED')
            candidate=clients+[original]
            try:
                if original.get('sshUsername'):set_ssh_account_enabled(original['sshUsername'],original['status']=='ACTIVE',original)
                apply_clients(candidate);save('clients.json',candidate)
            except Exception as error:
                try:
                    if original.get('sshUsername'):set_ssh_account_enabled(original['sshUsername'],False,original)
                    apply_clients(clients);save('clients.json',clients)
                except Exception as recovery:raise ValueError('Deleted client recovery failed; node recovery is incomplete') from recovery
                raise error
        audit('Deleted client restored by matching cluster operation '+identifier)
    records.pop(identifier,None);save('client-deletions.json',records)
    return True

def client_change_records():
    records=load('client-changes.json',{})
    current={key:value for key,value in records.items() if value.get('addedSshClient') or value.get('removedSshClient') or value.get('expiresAt',0)>time.time()}
    if len(current)!=len(records):save('client-changes.json',current)
    return current

def client_change_operation(identifier,operation,restore=False,expected_revision=None):
    if not isinstance(identifier,str) or not re.fullmatch(r'cli-[0-9a-f]{16}',identifier) or not isinstance(operation,str) or not re.fullmatch(r'[0-9a-f]{32}',operation):raise ValueError('Invalid client change recovery identity')
    records=client_change_records();record=records.get(identifier)
    if not record:
        if not restore:return True
        clients=load('clients.json',[]);current=next((client for client in clients if client['id']==identifier),None)
        if current and current.get('lastOperationId')==operation+'-restored':return True
        if current and expected_revision is not None and client_revision(current)==expected_revision:
            if current.get('sshUsername'):set_ssh_account_enabled(current['sshUsername'],current['status']=='ACTIVE',current)
            apply_clients(clients);return True
        raise ValueError('Client change recovery record is absent or expired')
    if not hmac.compare_digest(record['operationId'],operation):raise ValueError('Another change owns this recovery record')
    if not restore and record.get('removedSshClient'):
        retired=record['removedSshClient']
        if any(client.get('sshUsername')==retired['sshUsername'] for client in load('clients.json',[])):raise ValueError('SSH account is still referenced; removal cannot be committed')
        remove_retired_ssh_user(retired)
    if restore:
        clients=load('clients.json',[]);current=next((client for client in clients if client['id']==identifier),None)
        if not current:raise ValueError('A deleted client cannot be restored through an edit operation')
        if current.get('lastOperationId')==operation+'-restored':
            if record.get('addedSshClient'):remove_created_ssh_user(record['addedSshClient'])
            records.pop(identifier,None);save('client-changes.json',records);return True
        if client_revision(current)!=record['revision'] and current.get('lastOperationId')!=operation:raise ValueError('A newer edit prevents client recovery')
        original=record['client'];restored=dict(current)
        for field in record['fields']:
            if field in original:restored[field]=original[field]
            else:restored.pop(field,None)
        if restored.get('expiresAt') and datetime.datetime.fromisoformat(restored['expiresAt'].replace('Z','+00:00'))<=datetime.datetime.now(datetime.timezone.utc):restored['status']='EXPIRED'
        restored['lastOperationId']=operation+'-restored'
        candidate=[restored if client['id']==identifier else client for client in clients]
        try:
            if restored.get('sshUsername'):
                if 'sshPassword' in record['fields']:set_managed_ssh_password(restored)
                else:set_ssh_account_enabled(restored['sshUsername'],restored['status']=='ACTIVE',restored)
            apply_clients(candidate);save('clients.json',candidate)
            if record.get('addedSshClient'):remove_created_ssh_user(record['addedSshClient'])
        except Exception as error:
            try:
                if current.get('sshUsername'):
                    if 'sshPassword' in record['fields']:set_managed_ssh_password(current)
                    else:set_ssh_account_enabled(current['sshUsername'],current['status']=='ACTIVE',current)
                apply_clients(clients);save('clients.json',clients)
            except Exception as recovery:raise ValueError('Client edit recovery failed; node recovery is incomplete') from recovery
            raise error
        audit('Client edit restored by matching cluster operation '+identifier)
    records.pop(identifier,None);save('client-changes.json',records);return True

def atomic_private_text(path,value):
    path=pathlib.Path(path)
    descriptor,temporary=tempfile.mkstemp(prefix='.sorna-',dir=str(path.parent))
    try:
        with os.fdopen(descriptor,'w',encoding='utf-8') as stream:
            os.chmod(temporary,0o600);stream.write(value);stream.flush();os.fsync(stream.fileno())
        os.replace(temporary,path)
        if os.name!='nt':
            directory=os.open(str(path.parent),os.O_RDONLY)
            try:os.fsync(directory)
            finally:os.close(directory)
    finally:
        pathlib.Path(temporary).unlink(missing_ok=True)

def coordinator_key(settings):
    if settings.get('nodeId','main')!='main':raise ValueError('Only the main node owns a coordinator key')
    path=ROOT/'coordinator_ed25519'
    if not path.exists():command(['ssh-keygen','-t','ed25519','-N','','-C','sorna-certificate-coordinator','-f',str(path)])
    if path.is_symlink() or not path.is_file():raise ValueError('Invalid coordinator key file')
    path.chmod(0o600)
    public=' '.join(command(['ssh-keygen','-y','-f',str(path)]).split()[:2])
    return {'nodeId':'main','publicKey':public}

def authorize_coordinator(payload,settings):
    import pwd
    if not isinstance(payload,dict) or set(payload)!={'nodeId','username','publicKey'} or payload['nodeId']!=settings.get('nodeId') or payload['nodeId']=='main':raise ValueError('Invalid coordinator authorization target')
    username=payload['username'];public=payload['publicKey']
    if not isinstance(username,str) or not re.fullmatch(r'[a-z_][a-z0-9_-]{0,31}',username):raise ValueError('Invalid coordinator SSH username')
    if not isinstance(public,str) or not re.fullmatch(r'ssh-ed25519 [A-Za-z0-9+/]{68}',public):raise ValueError('Invalid coordinator public key')
    raw=base64.b64decode(public.split()[1],validate=True)
    if len(raw)!=51 or raw[:19]!=b'\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20':raise ValueError('Invalid Ed25519 public key encoding')
    account=pwd.getpwnam(username)
    if account.pw_uid!=0 and account.pw_uid<1000:raise ValueError('Coordinator requires the verified management account')
    effective=command(['/usr/sbin/sshd','-T','-C',f'user={username},host=localhost,addr=127.0.0.1'])
    key_paths=next((line.split()[1:] for line in effective.splitlines() if line.startswith('authorizedkeysfile ')),[])
    if '.ssh/authorized_keys' not in key_paths:raise ValueError('Custom management AuthorizedKeysFile requires an explicit coordinator setup')
    home=pathlib.Path(account.pw_dir);directory=home/'.ssh';keys=directory/'authorized_keys'
    if home.is_symlink() or directory.is_symlink() or keys.is_symlink():raise ValueError('Symlinked management SSH paths are not modified')
    created_directory=not directory.exists()
    directory.mkdir(mode=0o700,exist_ok=True)
    if created_directory:os.chown(directory,account.pw_uid,account.pw_gid)
    if keys.exists() and (not keys.is_file() or keys.stat().st_size>1024*1024):raise ValueError('Invalid management authorized_keys file')
    owner=keys.stat() if keys.exists() else None
    existing=keys.read_text() if keys.exists() else ''
    # Replace only this application's marked delegation; retain the administrator's keys.
    lines=[line for line in existing.splitlines() if not line.endswith(' sorna-certificate-coordinator')]
    worker=('/usr/bin/python3 /usr/local/lib/sorna/control_plane.py coordinator-worker' if account.pw_uid==0 else 'sudo -n /usr/bin/python3 /usr/local/lib/sorna/control_plane.py coordinator-worker')
    lines.append(f'restrict,command="{worker}" {public} sorna-certificate-coordinator')
    atomic_private_text(keys,'\n'.join(lines)+'\n')
    os.chown(keys,owner.st_uid if owner else account.pw_uid,owner.st_gid if owner else account.pw_gid)
    save('coordinator-authorization.json',{'publicKey':public,'username':username,'nodeId':payload['nodeId']})
    return {'success':True,'nodeId':payload['nodeId']}

def coordinator_peer_rpc(peer,method,args=None):
    permitted=['getNodeIdentity','getSharedCertificateState','applySharedCertificate']
    if method not in permitted:raise ValueError('Coordinator operation is not permitted')
    argv=['ssh','-F','/dev/null','-T','-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes','-o','GlobalKnownHostsFile=/dev/null','-o','UserKnownHostsFile='+str(ROOT/'coordinator_known_hosts'),'-o','ConnectTimeout=20','-o','ServerAliveInterval=15','-o','ServerAliveCountMax=2','-i',str(ROOT/'coordinator_ed25519'),'-p',str(peer['port']),peer['username']+'@'+peer['host'],'sorna-coordinator']
    result=subprocess.run(argv,input=json.dumps({'method':method,'args':args or []}),text=True,capture_output=True,timeout=150)
    if result.returncode:raise ValueError('Coordinator SSH request failed on '+peer['nodeId'])
    if len(result.stdout)>262144:raise ValueError('Coordinator response exceeds size limit')
    response=json.loads(result.stdout)
    if response.get('error'):raise ValueError('Coordinator operation failed on '+peer['nodeId'])
    return response['result']

def pinned_host_lines(peer):
    lines=[f'[{peer["host"]}]:{peer["port"]} {peer["hostKey"]}']
    if peer['port']==22:lines.append(f'{peer["host"]} {peer["hostKey"]}')
    return lines


def configure_certificate_coordinator(peers,settings):
    if settings.get('nodeId','main')!='main' or not shared_certificate_state(settings)['required']:raise ValueError('A TLS main node is required')
    if not isinstance(peers,list) or not 1<=len(peers)<=12:raise ValueError('Invalid coordinator peer list')
    known=[];ids=set();endpoints=set()
    for peer in peers:
        if not isinstance(peer,dict) or set(peer)!={'nodeId','host','port','username','hostKey'}:raise ValueError('Invalid coordinator peer')
        if not isinstance(peer['nodeId'],str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}',peer['nodeId']) or peer['nodeId']=='main' or peer['nodeId'] in ids:raise ValueError('Invalid coordinator node identity')
        ids.add(peer['nodeId'])
        if not isinstance(peer['host'],str) or not re.fullmatch(r'[A-Za-z0-9.:-]{1,253}',peer['host']) or peer['host'].startswith('-'):raise ValueError('Invalid coordinator SSH host')
        if type(peer['port']) is not int or not 1<=peer['port']<=65535 or (peer['host'],peer['port']) in endpoints:raise ValueError('Invalid coordinator SSH port')
        endpoints.add((peer['host'],peer['port']))
        if not isinstance(peer['username'],str) or not re.fullmatch(r'[a-z_][a-z0-9_-]{0,31}',peer['username']):raise ValueError('Invalid coordinator SSH account')
        if not isinstance(peer['hostKey'],str) or not re.fullmatch(r'(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521)) [A-Za-z0-9+/=]{40,8192}',peer['hostKey']):raise ValueError('Invalid pinned SSH host key')
        raw=base64.b64decode(peer['hostKey'].split()[1],validate=True);length=int.from_bytes(raw[:4],'big')
        if len(raw)<4+length or raw[4:4+length].decode('ascii')!=peer['hostKey'].split()[0]:raise ValueError('SSH host key algorithm mismatch')
        known.extend(pinned_host_lines(peer))
    coordinator_key(settings)
    path=ROOT/'coordinator_known_hosts';previous=path.read_text() if path.exists() else None
    previous_configuration=load('certificate-coordinator.json')
    unit_paths=[pathlib.Path('/etc/systemd/system/sorna-certificate-coordinator.'+suffix) for suffix in ['service','timer']]
    previous_units={unit:unit.read_text() if unit.exists() else None for unit in unit_paths}
    timer='sorna-certificate-coordinator.timer'
    previous_active=subprocess.run(['systemctl','is-active','--quiet',timer],capture_output=True,timeout=15).returncode==0
    previous_enabled=subprocess.run(['systemctl','is-enabled','--quiet',timer],capture_output=True,timeout=15).returncode==0
    atomic_private_text(path,'\n'.join(known)+'\n')
    try:
        for peer in peers:
            identity=coordinator_peer_rpc(peer,'getNodeIdentity')
            certificate=coordinator_peer_rpc(peer,'getSharedCertificateState')
            if identity.get('nodeId')!=peer['nodeId'] or certificate.get('nodeId')!=peer['nodeId'] or certificate.get('managedBy')!='main' or certificate.get('domain')!=settings.get('domain'):raise ValueError('Delegated certificate node identity mismatch')
        save('certificate-coordinator.json',{'peers':peers})
        atomic_private_text('/etc/systemd/system/sorna-certificate-coordinator.service','[Unit]\nDescription=Distribute renewed Sorna cluster certificates\nAfter=network-online.target\nWants=network-online.target\n[Service]\nType=oneshot\nExecStart=/usr/bin/python3 /usr/local/lib/sorna/control_plane.py coordinate-certificates\nUMask=0077\nTimeoutStartSec=6000\nNoNewPrivileges=yes\nPrivateTmp=yes\n')
        atomic_private_text('/etc/systemd/system/sorna-certificate-coordinator.timer','[Unit]\nDescription=Check Sorna cluster certificates hourly\n[Timer]\nOnBootSec=10min\nOnUnitActiveSec=1h\nRandomizedDelaySec=5min\n[Install]\nWantedBy=timers.target\n')
        command(['systemctl','daemon-reload']);command(['systemctl','enable','--now','sorna-certificate-coordinator.timer']);command(['systemctl','is-active','--quiet','sorna-certificate-coordinator.timer'])
    except Exception as failure:
        try:
            command(['systemctl','disable','--now',timer]) if previous_units[unit_paths[1]] is not None or unit_paths[1].exists() else None
            if previous is None:path.unlink(missing_ok=True)
            else:atomic_private_text(path,previous)
            if previous_configuration is None:(ROOT/'certificate-coordinator.json').unlink(missing_ok=True)
            else:save('certificate-coordinator.json',previous_configuration)
            for unit,value in previous_units.items():
                if value is None:unit.unlink(missing_ok=True)
                else:atomic_private_text(unit,value)
            command(['systemctl','daemon-reload'])
            if previous_units[unit_paths[1]] is not None:
                command(['systemctl','enable' if previous_enabled else 'disable',timer])
                if previous_active:command(['systemctl','start',timer])
        except Exception as recovery:raise ValueError('Certificate coordinator setup failed; recovery incomplete') from recovery
        raise failure
    return {'success':True,'peerCount':len(peers)}

def coordinate_certificates():
    with installation_access():return _coordinate_certificates()

def _coordinate_certificates():
    with locked_state():
        settings=load('settings.json',{});configuration=load('certificate-coordinator.json',{});state=shared_certificate_state(settings)
        if settings.get('nodeId','main')!='main' or not state['required']:raise ValueError('Invalid certificate coordinator node')
        material=export_shared_certificate(settings)
        if hashlib.sha256(material['fullchain'].encode()).hexdigest()!=state['fingerprint']:raise ValueError('Source certificate changed during export; retry coordinator')
    updated=[];failures=[]
    for peer in configuration.get('peers',[]):
        try:
            identity=coordinator_peer_rpc(peer,'getNodeIdentity');remote=coordinator_peer_rpc(peer,'getSharedCertificateState')
            if identity.get('nodeId')!=peer['nodeId'] or remote.get('nodeId')!=peer['nodeId'] or remote.get('domain')!=state['domain'] or remote.get('managedBy')!='main':raise ValueError('Certificate coordinator identity mismatch')
            if remote.get('fingerprint')==state['fingerprint']:continue
            result=coordinator_peer_rpc(peer,'applySharedCertificate',[{'nodeId':peer['nodeId'],'material':material}])
            if result.get('success') is not True or result.get('nodeId')!=peer['nodeId'] or result.get('fingerprint')!=state['fingerprint']:raise ValueError('Certificate coordinator activation mismatch')
            updated.append(peer['nodeId'])
        except Exception:failures.append(peer['nodeId'])
    with locked_state():save('certificate-coordinator-status.json',{'updatedAt':datetime.datetime.now(datetime.timezone.utc).isoformat(),'updated':updated,'failed':failures})
    if failures:raise ValueError('Certificate distribution failed on nodes: '+', '.join(failures))
    return {'success':True,'updated':updated}

def shared_certificate_state(settings):
    domain=settings.get('domain','')
    required=settings.get('panelTls') or any(protocol in ['vless-ws-tls','trojan-tls','ssh-tls','hysteria2'] for protocol in settings.get('selectedProtocolIds',[]))
    if not required:return {'nodeId':settings.get('nodeId','main'),'required':False}
    if not isinstance(domain,str) or not re.fullmatch(r'(?=.{1,253}$)(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}',domain):raise ValueError('Invalid installed certificate domain')
    folder=pathlib.Path('/etc/letsencrypt/live')/domain
    certificate=folder/'fullchain.pem'
    if not certificate.is_file() or certificate.stat().st_size>65536:raise ValueError('Installed certificate is missing or too large')
    return {'nodeId':settings.get('nodeId','main'),'required':True,'domain':domain,'managedBy':settings.get('certificateManagedBy','local'),'fingerprint':hashlib.sha256(certificate.read_bytes()).hexdigest()}

def export_shared_certificate(settings):
    if settings.get('nodeId','main')!='main':raise ValueError('Only the main node exports the cluster certificate')
    state=shared_certificate_state(settings)
    if not state['required']:raise ValueError('No shared TLS certificate is installed')
    folder=pathlib.Path('/etc/letsencrypt/live')/state['domain'];key=folder/'privkey.pem'
    if not key.is_file() or key.stat().st_size>65536:raise ValueError('Installed certificate key is missing or too large')
    return {'domain':state['domain'],'fullchain':(folder/'fullchain.pem').read_text(),'privateKey':key.read_text()}

def apply_shared_certificate(payload,settings):
    if not isinstance(payload,dict) or payload.get('nodeId')!=settings.get('nodeId') or settings.get('nodeId','main')=='main' or settings.get('certificateManagedBy')!='main':raise ValueError('Only an identified additional node may receive the main certificate')
    state=shared_certificate_state(settings);material=payload.get('material')
    if not state['required'] or not isinstance(material,dict) or set(material)!= {'domain','fullchain','privateKey'} or material['domain']!=state['domain']:raise ValueError('Shared certificate domain does not match the installed node')
    if any(not isinstance(material[key],str) or not material[key] or len(material[key])>65536 for key in ['fullchain','privateKey']):raise ValueError('Invalid shared certificate material')
    with tempfile.TemporaryDirectory(prefix='sorna-certificate-') as temporary:
        candidate=pathlib.Path(temporary)/'fullchain.pem';key=pathlib.Path(temporary)/'privkey.pem'
        candidate.write_text(material['fullchain']);candidate.chmod(0o600);key.write_text(material['privateKey']);key.chmod(0o600)
        command(['openssl','verify','-purpose','sslserver','-verify_hostname',state['domain'],'-untrusted',str(candidate),str(candidate)])
        command(['openssl','x509','-in',str(candidate),'-checkend','86400','-noout'])
        if command(['openssl','x509','-in',str(candidate),'-pubkey','-noout'])!=command(['openssl','pkey','-in',str(key),'-pubout']):raise ValueError('Shared certificate and private key do not match')
        folder=pathlib.Path('/etc/letsencrypt/live')/state['domain'];files={folder/'fullchain.pem':candidate.read_bytes(),folder/'privkey.pem':key.read_bytes()}
        previous={file:file.read_bytes() for file in files}
        def replace(values):
            for file,value in values.items():
                staged=file.with_name(file.name+'.sorna-'+secrets.token_hex(8));staged.write_bytes(value);staged.chmod(0o600)
                try:staged.replace(file)
                finally:staged.unlink(missing_ok=True)
        selected=set(settings.get('selectedProtocolIds',[]))-set(settings.get('disabledProtocolIds',[]))
        units=[]
        if selected&{'vless-ws-tls','trojan-tls'}:units.append('sorna-xray')
        if 'ssh-tls' in selected:units.extend(['sorna-sshd-tls','sorna-stunnel'])
        if 'hysteria2' in selected:units.append('sorna-hysteria')
        def activate():
            command(['nginx','-t'])
            if 'sorna-xray' in units:command(['/usr/local/bin/xray','run','-test','-config',str(ROOT/'xray.json')])
            command(['systemctl','reload','nginx']);command(['systemctl','is-active','--quiet','nginx'])
            for unit in units:command(['systemctl','restart',unit]);command(['systemctl','is-active','--quiet',unit])
        try:replace(files);activate()
        except Exception as error:
            try:replace(previous);activate()
            except Exception as recovery:raise ValueError('Shared certificate update failed; node recovery is incomplete') from recovery
            raise error
    audit('Main certificate redistributed and TLS services activated for '+state['domain'])
    return {'success':True,**shared_certificate_state(settings)}

def simulate_installed_route(request,settings,clients):
    if not isinstance(request,dict):raise ValueError('Invalid route test request')
    cfg=load('xray.json',{})
    api=cfg.get('api') or {};address=api.get('listen','')
    if not re.fullmatch(r'127\.0\.0\.1:[0-9]{1,5}',address) or 'RoutingService' not in api.get('services',[]):raise ValueError('The installed Xray routing API is unavailable; update the server installation')
    port=request.get('port');network=request.get('network')
    if type(port) is not int or not 1<=port<=65535 or network not in ['tcp','udp']:raise ValueError('Invalid destination port or network')
    domain=request.get('domain','').strip();destination=request.get('ip','').strip();source=request.get('sourceIp','').strip()
    if not domain and not destination:raise ValueError('A destination domain or IP is required')
    if domain and (len(domain)>253 or not re.fullmatch(r'[A-Za-z0-9_.-]+',domain)):raise ValueError('Invalid destination domain')
    packed_target=[ipaddress.ip_address(destination).packed] if destination else []
    packed_source=[ipaddress.ip_address(source).packed] if source else []
    inbound=request.get('inboundTag','');protocol=request.get('protocol','')
    if not isinstance(inbound,str) or not isinstance(protocol,str) or len(inbound)>128 or len(protocol)>128:raise ValueError('Invalid route context')
    user=''
    if request.get('clientId'):
        client=next((client for client in clients if client.get('id')==request['clientId']),None)
        if not client:raise ValueError('The selected client is not installed on this node')
        user=client['id']
    import grpc
    from google.protobuf import descriptor_pb2,descriptor_pool,message_factory
    schema=descriptor_pb2.FileDescriptorProto(name='sorna_route_test.proto',package='sorna.route',syntax='proto3')
    context=schema.message_type.add(name='RoutingContext')
    fields=[('InboundTag',1,9,False),('Network',2,5,False),('SourceIPs',3,12,True),('TargetIPs',4,12,True),('SourcePort',5,13,False),('TargetPort',6,13,False),('TargetDomain',7,9,False),('Protocol',8,9,False),('User',9,9,False),('OutboundGroupTags',11,9,True),('OutboundTag',12,9,False)]
    for name,number,kind,repeated in fields:context.field.add(name=name,number=number,type=kind,label=3 if repeated else 1)
    wrapper=schema.message_type.add(name='TestRouteRequest');wrapper.field.add(name='RoutingContext',number=1,type=11,type_name='.sorna.route.RoutingContext',label=1)
    pool=descriptor_pool.DescriptorPool();pool.Add(schema)
    def message(name):
        descriptor=pool.FindMessageTypeByName('sorna.route.'+name)
        return message_factory.GetMessageClass(descriptor) if hasattr(message_factory,'GetMessageClass') else message_factory.MessageFactory(pool).GetPrototype(descriptor)
    Context=message('RoutingContext');Request=message('TestRouteRequest')
    query=Request(RoutingContext=Context(InboundTag=inbound,Network=2 if network=='tcp' else 3,SourceIPs=packed_source,TargetIPs=packed_target,TargetPort=port,TargetDomain=domain,Protocol=protocol,User=user))
    with grpc.insecure_channel(address,options=[('grpc.max_receive_message_length',65536)]) as channel:
        result=channel.unary_unary('/xray.app.router.command.RoutingService/TestRoute',request_serializer=lambda value:value.SerializeToString(),response_deserializer=Context.FromString)(query,timeout=10,wait_for_ready=True)
    outbound=next((row for row in cfg.get('outbounds',[]) if row.get('tag')==result.OutboundTag),None)
    if not outbound:raise ValueError('Xray returned an unknown outbound; refresh the installed configuration')
    action='DIRECT' if outbound.get('protocol')=='freedom' else 'BLOCK' if outbound.get('protocol')=='blackhole' else 'OUTBOUND'
    return {'matchedRuleId':None,'matchedRuleName':'Installed Xray routing decision','priority':0,'action':action,'target':result.OutboundTag,'reason':'Result returned by the running Xray RoutingService using installed rules; this API version does not return a matched rule ID or per-rule trace.','evaluatedRules':[],'finalOutbound':result.OutboundTag,'timestamp':datetime.datetime.now(datetime.timezone.utc).isoformat(),'simulatedLatencyMs':0,'latencyAvailable':False,'traceAvailable':False}

def created_client_operation(identifier,operation,discard=False):
    if not isinstance(identifier,str) or not re.fullmatch(r'cli-[0-9a-f]{16}',identifier) or not isinstance(operation,str) or not re.fullmatch(r'[0-9a-f]{32}',operation):raise ValueError('Invalid creation operation')
    records=load('client-creations.json',{});record=records.get(identifier)
    clients=load('clients.json',[]);current=next((row for row in clients if row.get('id')==identifier),None)
    if not record:
        if discard and current:raise ValueError('Creation ownership cannot be verified')
        return True
    if record.get('operationId')!=operation:raise ValueError('Creation operation ownership mismatch')
    if discard and current and current.get('lastOperationId')!=operation:raise ValueError('A newer client change prevents creation recovery')
    if discard:
        remaining=[row for row in clients if row.get('id')!=identifier]
        username=record['client'].get('sshUsername')
        if username:
            if not re.fullmatch(r'sv[a-z0-9_]{1,28}',username):raise ValueError('Invalid managed SSH account')
            if not record['client'].get('sshCreationOperation') and not re.fullmatch(r'sv[0-9a-f]{12}',username):raise ValueError('Legacy SSH ownership cannot be verified')
            exists=subprocess.run(['getent','passwd',username],capture_output=True).returncode==0
            if exists and record['client'].get('sshCreationOperation'):verify_created_ssh_user(record['client'])
            if exists:set_ssh_account_enabled(username,False,record['client'])
        apply_clients(remaining)
        if username and exists:
            if record['client'].get('sshCreationOperation'):remove_created_ssh_user(record['client'])
            else:command(['userdel',username])
        save('clients.json',remaining)
    elif not current:raise ValueError('Cannot commit an incomplete creation')
    records.pop(identifier);save('client-creations.json',records)
    audit('Client creation '+('discarded ' if discard else 'committed ')+identifier)
    return True

def recover_standalone_creations():
    # Native cluster intents remain owned by the Windows coordinator.
    records=load('client-creations.json',{})
    for identifier,record in list(records.items()):
        if record.get('coordinator')!='standalone':continue
        clients=load('clients.json',[])
        current=next((row for row in clients if row.get('id')==identifier),None)
        if current and current.get('lastOperationId')!=record.get('operationId'):
            raise ValueError('A newer account prevents standalone creation recovery')
        created_client_operation(identifier,record.get('operationId'),discard=current is None)

def inventory_key(settings,tunnel=False):
    if settings.get('nodeId','main')!='main':raise ValueError('Only the main node owns a coordinator key')
    path=ROOT/('tunnel_ed25519' if tunnel else 'inventory_ed25519')
    if not path.exists():command(['ssh-keygen','-t','ed25519','-N','','-C','sorna-inventory-reader','-f',str(path)])
    if path.is_symlink() or not path.is_file():raise ValueError('Invalid coordinator key file')
    path.chmod(0o600)
    public=' '.join(command(['ssh-keygen','-y','-f',str(path)]).split()[:2])
    return {'nodeId':'main','publicKey':public}

def authorize_inventory(payload,settings,tunnel=False):
    import pwd
    if not isinstance(payload,dict) or set(payload)!={'nodeId','username','publicKey'} or payload['nodeId']!=settings.get('nodeId') or payload['nodeId']=='main':raise ValueError('Invalid coordinator authorization target')
    username=payload['username'];public=payload['publicKey']
    if not isinstance(username,str) or not re.fullmatch(r'[a-z_][a-z0-9_-]{0,31}',username):raise ValueError('Invalid coordinator SSH username')
    if not isinstance(public,str) or not re.fullmatch(r'ssh-ed25519 [A-Za-z0-9+/]{68}',public):raise ValueError('Invalid coordinator public key')
    raw=base64.b64decode(public.split()[1],validate=True)
    if len(raw)!=51 or raw[:19]!=b'\x00\x00\x00\x0bssh-ed25519\x00\x00\x00\x20':raise ValueError('Invalid Ed25519 public key encoding')
    account=pwd.getpwnam(username)
    if account.pw_uid!=0 and account.pw_uid<1000:raise ValueError('Coordinator requires the verified management account')
    effective=command(['/usr/sbin/sshd','-T','-C',f'user={username},host=localhost,addr=127.0.0.1'])
    key_paths=next((line.split()[1:] for line in effective.splitlines() if line.startswith('authorizedkeysfile ')),[])
    if '.ssh/authorized_keys' not in key_paths:raise ValueError('Custom management AuthorizedKeysFile requires an explicit coordinator setup')
    home=pathlib.Path(account.pw_dir);directory=home/'.ssh';keys=directory/'authorized_keys'
    if home.is_symlink() or directory.is_symlink() or keys.is_symlink():raise ValueError('Symlinked management SSH paths are not modified')
    created_directory=not directory.exists()
    directory.mkdir(mode=0o700,exist_ok=True)
    if created_directory:os.chown(directory,account.pw_uid,account.pw_gid)
    if keys.exists() and (not keys.is_file() or keys.stat().st_size>1024*1024):raise ValueError('Invalid management authorized_keys file')
    owner=keys.stat() if keys.exists() else None
    existing=keys.read_text() if keys.exists() else ''
    # Replace only this application's marked delegation; retain the administrator's keys.
    marker='sorna-tunnel-manager' if tunnel else 'sorna-inventory-reader'
    lines=[line for line in existing.splitlines() if not line.endswith(' '+marker)]
    worker=('/usr/bin/python3 ' if account.pw_uid==0 else 'sudo -n /usr/bin/python3 ')+'/usr/local/lib/sorna/control_plane.py '+('tunnel-worker' if tunnel else 'inventory-worker')
    lines.append(f'restrict,command="{worker}" {public} {marker}')
    atomic_private_text(keys,'\n'.join(lines)+'\n')
    os.chown(keys,owner.st_uid if owner else account.pw_uid,owner.st_gid if owner else account.pw_gid)
    save('tunnel-authorization.json' if tunnel else 'inventory-authorization.json',{'publicKey':public,'username':username,'nodeId':payload['nodeId']})
    return {'success':True,'nodeId':payload['nodeId']}


def configure_inventory_peers(peers,settings):
    if settings.get('nodeId','main')!='main':raise ValueError('Only the main node configures inventory peers')
    if not isinstance(peers,list) or not 1<=len(peers)<=12:raise ValueError('Invalid inventory peer list')
    known=[];ids=set();endpoints=set()
    for peer in peers:
        if not isinstance(peer,dict) or set(peer)!={'nodeId','host','port','username','hostKey'}:raise ValueError('Invalid coordinator peer')
        if not isinstance(peer['nodeId'],str) or not re.fullmatch(r'[a-zA-Z0-9_-]{1,80}',peer['nodeId']) or peer['nodeId']=='main' or peer['nodeId'] in ids:raise ValueError('Invalid coordinator node identity')
        ids.add(peer['nodeId'])
        if not isinstance(peer['host'],str) or not re.fullmatch(r'[A-Za-z0-9.:-]{1,253}',peer['host']) or peer['host'].startswith('-'):raise ValueError('Invalid coordinator SSH host')
        if type(peer['port']) is not int or not 1<=peer['port']<=65535 or (peer['host'],peer['port']) in endpoints:raise ValueError('Invalid coordinator SSH port')
        endpoints.add((peer['host'],peer['port']))
        if not isinstance(peer['username'],str) or not re.fullmatch(r'[a-z_][a-z0-9_-]{0,31}',peer['username']):raise ValueError('Invalid coordinator SSH account')
        if not isinstance(peer['hostKey'],str) or not re.fullmatch(r'(ssh-ed25519|ssh-rsa|ecdsa-sha2-nistp(?:256|384|521)) [A-Za-z0-9+/=]{40,8192}',peer['hostKey']):raise ValueError('Invalid pinned SSH host key')
        raw=base64.b64decode(peer['hostKey'].split()[1],validate=True);length=int.from_bytes(raw[:4],'big')
        if len(raw)<4+length or raw[4:4+length].decode('ascii')!=peer['hostKey'].split()[0]:raise ValueError('SSH host key algorithm mismatch')
        known.extend(pinned_host_lines(peer))
    path=ROOT/'inventory_known_hosts'
    previous=path.read_text() if path.exists() else None
    atomic_private_text(path,'\n'.join(known)+'\n')
    try:
        registered=[]
        for peer in peers:
            row=inventory_peer_read(peer,servers_only=True)['servers'][0]
            display={key:row[key] for key in ['name','country','countryCode','role','ssh','isExitEligible']}
            registered.append({**peer,'display':display})
        save('inventory-peers.json',registered)
    except Exception:
        if previous is None:path.unlink(missing_ok=True)
        else:atomic_private_text(path,previous)
        raise
    return {'success':True,'peerCount':len(registered)}


def inventory_peer_read(peer,servers_only=False):
    result=subprocess.run(['ssh','-F','/dev/null','-T','-o','BatchMode=yes','-o','IdentitiesOnly=yes',
        '-o','StrictHostKeyChecking=yes','-o','GlobalKnownHostsFile=/dev/null',
        '-o','UserKnownHostsFile='+str(ROOT/'inventory_known_hosts'),
        '-o','ConnectTimeout=4','-i',str(ROOT/'inventory_ed25519'),
        '-p',str(peer['port']),peer['username']+'@'+peer['host'],'sorna-inventory-servers' if servers_only else 'sorna-inventory'],
        input=json.dumps({'command':'sorna-inventory-servers' if servers_only else 'sorna-inventory'}),
        capture_output=True,text=True,timeout=30 if servers_only else 8)
    if result.returncode or len(result.stdout)>65536:raise ValueError('Inventory unavailable')
    remote=json.loads(result.stdout)
    if len(remote['servers'])!=1 or remote['servers'][0]['id']!=peer['nodeId']:raise ValueError('Inventory node identity mismatch')
    return remote


def inventory_worker_result(original_command):
    # Keep slow tunnel listener/TLS probes out of server availability checks.
    if original_command not in ['', 'sorna-inventory', 'sorna-inventory-servers']:
        raise ValueError('Restricted inventory operation')
    result={'servers':rpc('getLocalServerInventory',[])}
    if original_command!='sorna-inventory-servers':
        result.update(tunnel=local_tunnel_health(),tunnels=local_tunnel_healths())
    return result


def inventory_worker_request(payload):
    # stdin survives sudo's environment filtering for delegated non-root users.
    if not payload:return inventory_worker_result('sorna-inventory')
    if len(payload)>128:raise ValueError('Inventory request exceeds limit')
    request=json.loads(payload)
    if not isinstance(request,dict) or set(request)!={'command'}:
        raise ValueError('Restricted inventory request')
    return inventory_worker_result(request['command'])


def local_tunnel_health():
    try:
        from tunnel_deploy import health
        result=health()
        if result.get('success'):
            metadata=load('tunnel/current/metadata.json',{})
            result['targetPorts']=metadata.get('targetPorts',{})
            result['protocolTypes']=metadata.get('protocolTypes',{})
        return result
    except Exception:return {'success':False,'serviceActive':False}

def local_tunnel_healths():
    local=load('settings.json',{}).get('nodeId','main');results={}
    for definition in load('inventory-tunnels.json',[]):
        if local not in [definition.get('entryServerId'),definition.get('exitServerId')]:continue
        identifier=definition['id'];instance=definition.get('managedInstanceId')
        if instance is None:
            results[identifier]=local_tunnel_health();continue
        try:
            validate_tunnel_instance_owner(definition)
            from tunnel_deploy import instance_worker
            worker=instance_worker(instance);result=worker.health()
            metadata=json.loads((worker.ROOT/'current'/'metadata.json').read_text())
            result.update(targetPorts=metadata.get('targetPorts',{}),protocolTypes=metadata.get('protocolTypes',{}))
            results[identifier]=result
        except Exception:results[identifier]={'success':False,'serviceActive':False}
    return results


def node_ssh_request(request,register=False):
    # Authenticate only after the administrator's independently verified host pin matches.
    if not isinstance(request,dict) or set(request)-{'ip','sshPort','sshUsername','sshPassword','fingerprint'}:raise ValueError('Invalid SSH node request')
    host=request.get('ip');port=request.get('sshPort');username=request.get('sshUsername');password=request.get('sshPassword');pin=request.get('fingerprint')
    if not isinstance(host,str) or not re.fullmatch(r'[A-Za-z0-9.:-]{1,253}',host) or host.startswith('-'):raise ValueError('Invalid SSH host')
    if type(port) is not int or not 1<=port<=65535:raise ValueError('Invalid SSH port')
    if not isinstance(username,str) or not re.fullmatch(r'[a-z_][a-z0-9_-]{0,31}',username):raise ValueError('Invalid SSH username')
    if not isinstance(password,str) or not 1<=len(password)<=1024:raise ValueError('SSH password is required')
    if not isinstance(pin,str) or not re.fullmatch(r'SHA256:[A-Za-z0-9+/]{43}',pin):raise ValueError('Verified SSH host fingerprint is required')
    settings=load('settings.json',{})
    if settings.get('nodeId','main')!='main':raise ValueError('Add cluster nodes from the main panel')
    try:import paramiko
    except ImportError:raise ValueError('Install the Ubuntu python3-paramiko dependency on the main node')
    transport=None;connection=None
    try:
        connection=socket.create_connection((host,port),timeout=8)
        transport=paramiko.Transport(connection);transport.auth_timeout=8;transport.banner_timeout=8;transport.start_client(timeout=8)
        key=transport.get_remote_server_key()
        fingerprint='SHA256:'+base64.b64encode(hashlib.sha256(key.asbytes()).digest()).decode().rstrip('=')
        if not hmac.compare_digest(fingerprint,pin):raise ValueError('SSH host fingerprint does not match; password was not sent')
        transport.auth_password(username,password)
        def remote_rpc(method,args=None):
            channel=transport.open_session(timeout=8);channel.settimeout(15)
            try:
                channel.exec_command(('' if username=='root' else 'sudo -n ')+'python3 /usr/local/lib/sorna/control_plane.py rpc')
                channel.sendall(json.dumps({'method':method,'args':args or []}).encode());channel.shutdown_write()
                output=b'';deadline=time.monotonic()+20
                while True:
                    if channel.recv_ready():output+=channel.recv(65536)
                    if channel.recv_stderr_ready():channel.recv_stderr(65536)
                    if len(output)>262144:raise ValueError('Remote node response exceeds limit')
                    if channel.exit_status_ready() and not channel.recv_ready():break
                    if time.monotonic()>deadline:raise ValueError('Remote node inspection timed out')
                    time.sleep(0.01)
                if channel.recv_exit_status()!=0:raise ValueError('Sorna node is not installed or management access was denied')
                response=json.loads(output)
                if 'error' in response:raise ValueError('Remote node operation failed')
                return response['result']
            finally:channel.close()
        identity=remote_rpc('getNodeIdentity');identifier=identity.get('nodeId')
        if not isinstance(identifier,str) or not re.fullmatch(r'[A-Za-z0-9_-]{1,80}',identifier) or identifier=='main':raise ValueError('A separately installed secondary Sorna node is required')
        rows=remote_rpc('getLocalServerInventory')
        if not isinstance(rows,list) or len(rows)!=1 or rows[0].get('id')!=identifier or rows[0].get('status')!='healthy':raise ValueError('Secondary node identity or installed service health check failed')
        result={'success':True,'nodeId':identifier,'fingerprint':fingerprint,'server':rows[0]}
        if not register:return result
        with locked_state():
            peers=load('inventory-peers.json',[])
            existing=next((peer for peer in peers if peer['nodeId']==identifier or (peer['host'],peer['port'])==(host,port)),None)
            host_key=key.get_name()+' '+key.get_base64()
            if existing:
                if any(existing.get(k)!=v for k,v in {'nodeId':identifier,'host':host,'port':port,'username':username,'hostKey':host_key}.items()):raise ValueError('Node is already registered with different SSH settings')
            elif len(peers)>=12:raise ValueError('At most 12 secondary nodes are supported')
            # Re-registering the same verified endpoint repairs missing delegation.
            # Both keys remain restricted to their separate forced SSH commands.
            for method,tunnel in [('authorizeInventory',False),('authorizeTunnelManagement',True)]:
                public=inventory_key(settings,tunnel=tunnel)['publicKey']
                acknowledged=remote_rpc(method,[{'nodeId':identifier,'username':username,'publicKey':public}])
                if not isinstance(acknowledged,dict) or acknowledged.get('success') is not True or acknowledged.get('nodeId')!=identifier:
                    raise ValueError('Node '+method+' delegation was not acknowledged; retry registration')
            if existing:return dict(result,alreadyRegistered=True)
            peers=[{k:peer[k] for k in ['nodeId','host','port','username','hostKey']} for peer in peers]
            configure_inventory_peers(peers+[{'nodeId':identifier,'host':host,'port':port,'username':username,'hostKey':host_key}],settings)
            audit('SSH node registered '+identifier)
            return dict(result,alreadyRegistered=False)
    except (ValueError,OSError):raise
    except Exception:raise ValueError('SSH authentication or remote node inspection failed')
    finally:
        if transport:transport.close()
        if connection:connection.close()

def cluster_server_inventory():
    rows=rpc('getLocalServerInventory',[])
    peers=load('inventory-peers.json',[])
    if len(peers)>12:raise ValueError('Invalid inventory peer count')
    def read(peer):
        try:return inventory_peer_read(peer,servers_only=True)['servers']
        except (OSError,ValueError,KeyError,TypeError,subprocess.TimeoutExpired):
            return [{**peer['display'],'id':peer['nodeId'],'ip':peer['host'],'status':'down',
                'lastSeen':'','latencyAvailable':False,'activeClientsAvailable':False,
                'cpuUsageAvailable':False,'serviceHealth':{},'inboundListeners':[],
                'protocolsCount':0,'inventoryError':'SSH inventory unavailable or identity mismatch'}]
    # A slow peer must not multiply the bounded SSH wait by the cluster size.
    if peers:
        with ThreadPoolExecutor(max_workers=len(peers)) as executor:
            for observed in executor.map(read,peers):rows.extend(observed)
    return rows


def cluster_tunnel_inventory():
    definitions=load('inventory-tunnels.json',[])
    if not definitions:return []
    local_id=load('settings.json',{}).get('nodeId','main')
    health={local_id:{'tunnels':local_tunnel_healths()}}
    for peer in load('inventory-peers.json',[]):
        try:health[peer['nodeId']]=inventory_peer_read(peer)
        except (OSError,ValueError,KeyError,TypeError,subprocess.TimeoutExpired):health[peer['nodeId']]={}
    rows=[]
    def observation(definition,node):
        value=health.get(node,{})
        if 'tunnels' in value:
            states=value['tunnels']
            return states.get(definition['id'],{}) if isinstance(states,dict) else {}
        return value.get('tunnel',{}) if definition.get('managedInstanceId') is None else {}
    for definition in definitions:
        checks={}
        for side in ['entry','exit']:
            current=observation(definition,definition[side+'ServerId'])
            client=(definition['type']=='standard' and side=='entry') or (definition['type']=='reverse' and side=='exit')
            checks[side]=all(current.get(key) is True for key in ['success','serviceActive','listenersVerified']) and current.get('mode')==definition['type'] and current.get('side')==side and current.get('generation')==definition[side+'Generation'] and (not client or current.get('peerTlsVerified') is True)
        healthy=all(checks.values())
        rows.append({**{key:value for key,value in definition.items() if not key.endswith('Generation')},
            'targetPorts':observation(definition,definition['exitServerId']).get('targetPorts',definition.get('targetPorts',{})),
            'protocolTypes':observation(definition,definition['exitServerId']).get('protocolTypes',definition.get('protocolTypes',{})),
            'status':'healthy' if healthy else 'down','reconnectState':'connected' if healthy else 'failed',
            'serviceHealth':checks,'metricsAvailable':False,'latencyMs':0,'jitterMs':0,
            'packetLossPercent':0,'rxThroughputMbps':0,'txThroughputMbps':0,
            'uptime':'','lastHandshake':'','failoverActive':False})
    return rows


def tunnel_worker_request(data):
    with installation_access():return _tunnel_worker_request(data)

def tunnel_creation_identity(identifier,definition):
    """Validate a fresh two-host claim against this participant's pinned inventory."""
    fields={'id','name','type','managedInstanceId','entryServerId','exitServerId','ports','targetPorts','protocolTypes','relayPort','entryGeneration','exitGeneration'}
    if not isinstance(identifier,str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,47}',identifier):raise ValueError('Invalid creation identifier')
    if not isinstance(definition,dict) or set(definition)!=fields or definition.get('id')!=identifier or definition.get('managedInstanceId')!=identifier:
        raise ValueError('Creation identity or fields differ')
    if not isinstance(definition['name'],str) or not definition['name'].strip() or len(definition['name'])>128:raise ValueError('Invalid tunnel name')
    settings=load('settings.json',{});local=settings.get('nodeId','main')
    entry,exit=definition['entryServerId'],definition['exitServerId']
    if not isinstance(entry,str) or not isinstance(exit,str) or entry==exit or local not in [entry,exit]:raise ValueError('Creation requires two distinct participant nodes')
    hosts={peer['nodeId']:peer['host'] for peer in load('inventory-peers.json',[])}
    hosts[local]=settings.get('host')
    if not hosts.get(entry) or not hosts.get(exit) or hosts[entry]==hosts[exit]:raise ValueError('Creation endpoints require distinct pinned inventory')
    for field in ['entryGeneration','exitGeneration']:
        if not isinstance(definition[field],str) or not re.fullmatch(r'generation-[a-f0-9]{24}',definition[field]):raise ValueError('Invalid creation generation')
    from tunnel_config import configurations
    configurations(definition['type'],hosts[entry],hosts[exit],definition['relayPort'],definition['ports'],definition['targetPorts'],definition['protocolTypes'])
    if local==exit:
        installed={key:value for key,value in settings.get('ports',{}).items() if key in settings.get('selectedProtocolIds',[])}
        inbounds=load('xray.json',{}).get('inbounds',[])
        for tag,port in definition['targetPorts'].items():
            if tag in settings.get('disabledProtocolIds',[]):raise ValueError('Creation target protocol was disabled before reservation')
            if tag in definition['protocolTypes']:
                matches=[row for row in inbounds if row.get('tag')==tag]
                if len(matches)!=1 or matches[0].get('protocol')!=definition['protocolTypes'][tag] or matches[0].get('enable',True) is False or type(matches[0].get('port')) is not int or matches[0]['port']!=port:raise ValueError('Creation target does not match an installed inbound')
            elif installed.get(tag)!=port:raise ValueError('Creation target does not match an installed protocol')
    return {'definition':definition,'hosts':{entry:hosts[entry],exit:hosts[exit]},'side':'entry' if local==entry else 'exit'}

def reserve_tunnel_creation(identifier,payload):
    if set(payload)!={'operation','definition'}:raise ValueError('Invalid creation reservation request')
    claim=tunnel_creation_identity(identifier,payload['definition'])
    from tunnel_deploy import instance_worker
    worker=instance_worker(identifier)
    # Serialize claims and registration together; reservations never appear healthy in inventory.
    with locked_state():
        rows=load('inventory-tunnels.json',[])+list(load('deleted-tunnels.json',{}).values())
        if any(row.get('id')==identifier or row.get('managedInstanceId')==identifier for row in rows):raise ValueError('Creation instance is already registered or recoverable')
        reservations=load('tunnel-creation-reservations.json',{})
        previous=reservations.get(identifier)
        if previous is not None:
            if previous.get('cancellation'):raise ValueError('Creation reservation was cancelled or requires cancellation recovery; use a new identifier')
            if previous!=claim:raise ValueError('Creation reservation belongs to another request')
            return {'success':True,'id':identifier,'generation':claim['definition'][claim['side']+'Generation'],'reserved':True}
        if worker.ROOT.exists() or worker.ROOT.is_symlink() or worker.UNIT.exists() or worker.UNIT.is_symlink():raise ValueError('Creation service or directory already exists without this reservation')
        if sum(item.get('cancellation')!='cancelled' and not item.get('committed') for item in reservations.values())>=64:raise ValueError('Pending tunnel creation limit reached; recover existing operations')
        def listeners(item):
            definition=item['definition'];side=item['side'];result=set()
            from tunnel_config import protocol_transports
            if side=='entry':
                for tag,port in definition['ports'].items():
                    result.update((transport,port) for transport in protocol_transports(tag,definition['protocolTypes']))
            if side==('exit' if definition['type']=='standard' else 'entry'):result.add(('tcp',definition['relayPort']))
            return result
        requested=listeners(claim)
        if any(other.get('cancellation')!='cancelled' and requested & listeners(other) for other in reservations.values()):raise ValueError('Creation ports are reserved by another operation')
        reservations[identifier]=claim;save('tunnel-creation-reservations.json',reservations)
        return {'success':True,'id':identifier,'generation':claim['definition'][claim['side']+'Generation'],'reserved':True}

def cancel_tunnel_creation(identifier,claim,payload):
    definition=claim['definition'];side=claim['side'];generation=definition[side+'Generation']
    if payload!={'operation':'cancel-creation','generation':generation}:raise ValueError('Creation cancellation differs from its reservation')
    if load('settings.json',{}).get('nodeId','main')!=definition[side+'ServerId']:raise ValueError('Creation participant identity changed')
    from tunnel_deploy import instance_worker
    worker=instance_worker(identifier);worker.prepare_root()
    with worker.operation_lock(),locked_state():
        records=load('tunnel-creation-reservations.json',{})
        if records.get(identifier)!=claim:raise ValueError('Creation reservation changed before cancellation')
        if any(row.get('id')==identifier or row.get('managedInstanceId')==identifier for row in load('inventory-tunnels.json',[])+list(load('deleted-tunnels.json',{}).values())):raise ValueError('Registered creation cannot be cancelled')
        if claim.get('cancellation')=='cancelled':return {'success':True,'cancelled':True,'generation':generation}
        folder=worker.generation_folder(generation);current=worker.ROOT/'current'
        if current.exists() or current.is_symlink():
            if not current.is_symlink() or current.resolve()!=folder.resolve():raise ValueError('Creation cancellation found an unowned current generation')
        snapshot=folder/'activation.json'
        if snapshot.is_symlink():raise ValueError('Unsafe creation activation snapshot')
        if snapshot.exists():
            previous=json.loads(snapshot.read_text())
            if previous.get('previous') is not None or previous.get('unit') is not None or previous.get('active') is not False or previous.get('enabled') is not False or previous.get('firewallRules')!=[]:raise ValueError('Creation cancellation cannot restore an earlier service')
            if worker.UNIT.exists() or worker.UNIT.is_symlink():
                receipt=folder/'activation-ready.json'
                if worker.UNIT.is_symlink() or receipt.is_symlink() or not receipt.is_file():raise ValueError('Creation unit ownership is ambiguous; inspect activation recovery')
                ready=json.loads(receipt.read_text())
                if ready.get('generation')!=generation or ready.get('previous') is not None or ready.get('unitHash')!=hashlib.sha256(worker.UNIT.read_bytes()).hexdigest():raise ValueError('Creation service unit changed before cancellation')
        elif current.exists() or current.is_symlink() or worker.UNIT.exists() or worker.UNIT.is_symlink():raise ValueError('Creation activation has no recovery snapshot')
        records[identifier]={**claim,'cancellation':'cancelling'};save('tunnel-creation-reservations.json',records)
        # Keep the reservation until service, unit and scoped firewall absence are proven.
        if snapshot.exists():worker.restore(generation)
        if current.exists() or current.is_symlink() or worker.UNIT.exists() or worker.UNIT.is_symlink():raise ValueError('Creation cancellation left service state; recovery required')
        if worker.removal_service_state('is-active') or worker.removal_service_state('is-enabled'):raise ValueError('Creation cancellation left an active or enabled service')
        firewall=worker.ROOT/'firewall-state.json'
        if firewall.is_symlink() or firewall.exists() and json.loads(firewall.read_text()):raise ValueError('Creation cancellation left firewall rules')
        records[identifier]={**claim,'cancellation':'cancelled'};save('tunnel-creation-reservations.json',records)
        return {'success':True,'cancelled':True,'generation':generation}

def rollback_tunnel_creation(identifier,payload):
    """Unpublish only an unchanged creation claim, then resume local cancellation."""
    claim=load('tunnel-creation-reservations.json',{}).get(identifier)
    if not claim:raise ValueError('Creation reservation required for rollback')
    definition=claim['definition'];side=claim['side'];generation=definition[side+'Generation']
    if payload!={'operation':'rollback-creation','generation':generation}:raise ValueError('Creation rollback differs from its reservation')
    if load('settings.json',{}).get('nodeId','main')!=definition[side+'ServerId']:raise ValueError('Creation participant identity changed')
    from tunnel_deploy import instance_worker
    worker=instance_worker(identifier);worker.prepare_root()
    with worker.operation_lock(),locked_state():
        records=load('tunnel-creation-reservations.json',{})
        if records.get(identifier)!=claim:raise ValueError('Creation reservation changed before rollback')
        registry={**definition,'exitServerIds':[definition['exitServerId']],'multiExitStrategy':'round-robin'}
        rows=load('inventory-tunnels.json',[])
        matches=[row for row in rows if row.get('id')==identifier or row.get('managedInstanceId')==identifier]
        if matches and matches!=[registry]:raise ValueError('A newer tunnel registry entry prevents creation rollback')
        if any(row.get('id')==identifier or row.get('managedInstanceId')==identifier for row in load('deleted-tunnels.json',{}).values()):raise ValueError('Deleted tunnel recovery prevents creation rollback')
        if local_tunnel_dependencies(identifier)['dependencies']:raise ValueError('Creation has dependencies; rollback is blocked')
        if claim.get('cancellation')!='cancelled':
            claim={**claim,'cancellation':'cancelling'};records[identifier]=claim
            save('tunnel-creation-reservations.json',records)
        if matches:save('inventory-tunnels.json',[row for row in rows if row.get('id')!=identifier])
    # Do not recursively acquire the instance file lock during cancellation.
    return cancel_tunnel_creation(identifier,claim,{'operation':'cancel-creation','generation':generation})

def creation_coordinator_endpoints(definition):
    settings=load('settings.json',{});local=settings.get('nodeId','main')
    if local!='main':raise ValueError('Create cluster tunnels from the main coordinator')
    if local not in [definition['entryServerId'],definition['exitServerId']]:raise ValueError('Creation coordinator must currently be a tunnel participant')
    peers={peer['nodeId']:peer for peer in load('inventory-peers.json',[])}
    result={}
    for node in [definition['entryServerId'],definition['exitServerId']]:
        if node==local:result[node]={'nodeId':node,'host':settings['host']}
        else:
            if node not in peers:raise ValueError('Pinned creation peer required')
            peer=peers[node]
            result[node]={key:peer[key] for key in ['nodeId','host','port','username','hostKey']}
    return result

def creation_coordinator_steps(definition):
    entry,exit=definition['entryServerId'],definition['exitServerId']
    server=exit if definition['type']=='standard' else entry
    staged=[server,entry if server==exit else exit]
    commits=[node for node in [entry,exit] if node!='main']+['main']
    return [('reserve-creation',node) for node in [entry,exit]]+[('stage',node) for node in staged]+[('activate',node) for node in staged]+[('health',node) for node in [entry,exit]]+[('commit-creation',node) for node in commits]

def run_tunnel_creation_record(record):
    if not isinstance(record,dict) or set(record)!={'definition','credentials','endpoints','next','attempted','phase'}:raise ValueError('Invalid creation coordinator journal')
    definition=record['definition'];identifier=definition['id']
    if record['endpoints']!=creation_coordinator_endpoints(definition):raise ValueError('Creation coordinator endpoints changed; inspect recovery')
    steps=creation_coordinator_steps(definition)
    if type(record['next']) is not int or not 0<=record['next']<=len(steps) or record['phase'] not in ['running','completed']:raise ValueError('Invalid creation coordinator progress')
    expected_attempt=None if record['next']==len(steps) else {'operation':steps[record['next']][0],'nodeId':steps[record['next']][1]}
    if record['attempted'] is not None and record['attempted']!=expected_attempt or record['phase']=='completed' and (record['next']!=len(steps) or record['attempted'] is not None):raise ValueError('Invalid creation coordinator attempted step')
    if set(record['credentials'])!={'server','client'}:raise ValueError('Invalid creation coordinator credentials')
    for credentials in record['credentials'].values():
        if not isinstance(credentials,dict) or set(credentials)!={'certificate','privateKey','ca'} or any(not isinstance(value,str) or not value or len(value)>65536 for value in credentials.values()):raise ValueError('Invalid creation credential material')
    while record['next']<len(steps):
        operation,node=steps[record['next']];side='entry' if node==definition['entryServerId'] else 'exit';generation=definition[side+'Generation']
        server_side='exit' if definition['type']=='standard' else 'entry'
        payload={'operation':operation}
        if operation=='reserve-creation':payload['definition']=definition
        elif operation=='stage':
            payload.update(mode=definition['type'],side=side,generation=generation,entryHost=record['endpoints'][definition['entryServerId']]['host'],exitHost=record['endpoints'][definition['exitServerId']]['host'],relayPort=definition['relayPort'],ports=definition['ports'],targetPorts=definition['targetPorts'],protocolTypes=definition['protocolTypes'],credentials=record['credentials']['server' if side==server_side else 'client'])
        elif operation in ['activate','commit-creation']:
            payload['generation']=generation
            if operation=='activate':payload['expectedPrevious']=None
        record['attempted']={'operation':operation,'nodeId':node}
        save('tunnel-create-pending.json',record)
        response=tunnel_peer_call(node,identifier,payload)
        if not isinstance(response,dict):raise ValueError('Creation participant did not acknowledge operation')
        if operation=='stage':
            valid=response.get('generation')==generation and response.get('role')==('server' if side==server_side else 'client')
        elif operation=='health':
            valid=all(response.get(key) is True for key in ['success','serviceActive','listenersVerified']) and response.get('generation')==generation and response.get('side')==side and response.get('mode')==definition['type'] and (side==server_side or response.get('peerTlsVerified') is True)
        else:
            valid=response.get('success') is True and response.get('generation')==generation
            if operation=='reserve-creation':valid=valid and response.get('reserved') is True and response.get('id')==identifier
            if operation=='commit-creation':valid=valid and response.get('committed') is True and response.get('id')==identifier
        if not valid:raise ValueError('Creation participant acknowledgement differs from journal')
        record['next']+=1;record['attempted']=None
        save('tunnel-create-pending.json',record)
    record['phase']='completed';save('tunnel-create-pending.json',record)
    return {'success':True,'id':identifier,'completed':True}

def coordinate_tunnel_creation(definition=None):
    """Internal creation/retry entry point; not yet exposed by the web form."""
    with installation_access(),tunnel_removal_lock():
        record=load('tunnel-create-pending.json',{})
        if record.get('phase')=='cancelled' and (definition is None or definition==record.get('definition')):return {'success':True,'id':record['definition']['id'],'cancelled':True}
        if record.get('phase')=='cancelling':raise ValueError('Creation cancellation must be resumed before creating another tunnel')
        if record and record.get('phase') not in ['completed','cancelled']:
            if definition is not None and definition!=record.get('definition'):raise ValueError('Another tunnel creation requires recovery')
        elif definition is None or record and definition==record.get('definition'):
            if not record:raise ValueError('No creation operation to resume')
        else:
            tunnel_creation_identity(definition.get('id'),definition)
            endpoints=creation_coordinator_endpoints(definition)
            from tunnel_pki import generate_credentials
            record={'definition':definition,'credentials':generate_credentials(),'endpoints':endpoints,'next':0,'attempted':None,'phase':'running'}
            save('tunnel-create-pending.json',record)
        return run_tunnel_creation_record(record)

def local_tunnel_creation_targets():
    settings=load('settings.json',{});disabled=set(settings.get('disabledProtocolIds',[]));targets=[]
    for tag in settings.get('selectedProtocolIds',[]):
        port=settings.get('ports',{}).get(tag)
        if tag in ['wireguard','ssh-direct','ssh-tls','hysteria2'] and tag not in disabled and type(port) is int and 1<=port<=65535:targets.append({'tag':tag,'port':port,'protocol':tag})
    for inbound in load('xray.json',{}).get('inbounds',[]):
        tag=inbound.get('tag');protocol=inbound.get('protocol');port=inbound.get('port')
        if protocol not in ['vless','vmess','trojan','shadowsocks'] or not isinstance(tag,str) or tag in disabled or inbound.get('enable',True) is False:continue
        if not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}',tag) or type(port) is not int or not 1<=port<=65535:continue
        if protocol=='shadowsocks' and (inbound.get('settings',{}).get('method') not in ['2022-blake3-aes-128-gcm','2022-blake3-aes-256-gcm'] or inbound.get('settings',{}).get('network','tcp,udp')!='tcp,udp'):continue
        targets.append({'tag':tag,'port':port,'protocol':protocol})
    if len({item['tag'] for item in targets})!=len(targets) or len(targets)>128:raise ValueError('Ambiguous or excessive installed tunnel targets')
    return {'nodeId':settings.get('nodeId','main'),'targets':targets}

def tunnel_creation_targets(node):
    if not isinstance(node,str) or not node:raise ValueError('Selected exit node required')
    result=tunnel_peer_call(node,'read-targets',{'operation':'creation-targets'})
    if not isinstance(result,dict) or set(result)!={'nodeId','targets'} or result['nodeId']!=node or not isinstance(result['targets'],list) or len(result['targets'])>128:raise ValueError('Installed target inventory could not be verified')
    for item in result['targets']:
        if not isinstance(item,dict) or set(item)!={'tag','port','protocol'} or not isinstance(item['tag'],str) or not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}',item['tag']) or type(item['port']) is not int or not 1<=item['port']<=65535 or item['protocol'] not in ['vless','vmess','trojan','shadowsocks','wireguard','ssh-direct','ssh-tls','hysteria2']:raise ValueError('Invalid installed target inventory')
    if len({item['tag'] for item in result['targets']})!=len(result['targets']):raise ValueError('Ambiguous installed target inventory')
    return result

def create_tunnel_from_request(request):
    fields={'id','name','type','entryServerId','exitServerId','ports','relayPort'}
    if not isinstance(request,dict) or set(request)!=fields:raise ValueError('Exact tunnel creation fields required')
    identifier=request['id']
    if not isinstance(identifier,str) or not re.fullmatch(r'web-[a-f0-9]{32}',identifier):raise ValueError('Stable web creation identifier required')
    if not isinstance(request['ports'],dict) or not request['ports'] or len(request['ports'])>64:raise ValueError('Select installed protocols and their entry ports')
    targets={item['tag']:item for item in tunnel_creation_targets(request['exitServerId'])['targets']}
    if any(tag not in targets for tag in request['ports']):raise ValueError('Selected protocol is not an enabled installed target')
    definition={**request,'managedInstanceId':identifier,'targetPorts':{tag:targets[tag]['port'] for tag in request['ports']},'protocolTypes':{tag:targets[tag]['protocol'] for tag in request['ports'] if targets[tag]['protocol'] in ['vless','vmess','trojan','shadowsocks']},'entryGeneration':'generation-'+hashlib.sha256((identifier+':entry').encode()).hexdigest()[:24],'exitGeneration':'generation-'+hashlib.sha256((identifier+':exit').encode()).hexdigest()[:24]}
    return coordinate_tunnel_creation(definition)

def public_tunnel_creation_status():
    record=load('tunnel-create-pending.json',{})
    if not record:return {'phase':'idle'}
    definition=record['definition']
    return {'phase':record['phase'],'id':definition['id'],'name':definition['name'],'completedSteps':record['next'],'totalSteps':len(creation_coordinator_steps(definition)),'attempted':record['attempted'],'cancelledParticipants':record.get('cancelNext',0)}

def public_rpc_validation_error(data,error):
    method=data.get('method') if isinstance(data,dict) else None
    if method in ['createTunnel','resumeTunnelCreation','cancelTunnelCreation']:
        try:
            status=public_tunnel_creation_status()
            if status['phase'] in ['running','cancelling']:
                return {'error':'Tunnel operation did not complete; resume the pending operation or cancel and recover.','creation':status}
        except (OSError,ValueError,KeyError,TypeError):pass
    exposed=['removeTunnel','getTunnelDependencies','createManagedDomain','applyCustomXrayInbounds','testNodeSsh','registerExistingNode']
    return {'error':str(error) if method in exposed else 'Invalid or unsupported operation'}

def tunnel_creation_status(identifier,payload):
    if not isinstance(identifier,str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,47}',identifier):raise ValueError('Invalid creation status identifier')
    if set(payload)!={'operation','generation'} or not isinstance(payload['generation'],str) or not re.fullmatch(r'generation-[a-f0-9]{24}',payload['generation']):raise ValueError('Invalid creation status request')
    with locked_state():
        claim=load('tunnel-creation-reservations.json',{}).get(identifier)
        if not claim:
            if any(row.get('id')==identifier or row.get('managedInstanceId')==identifier for row in load('inventory-tunnels.json',[])+list(load('deleted-tunnels.json',{}).values())):raise ValueError('Creation status identity conflicts with an existing tunnel')
            return {'id':identifier,'generation':payload['generation'],'state':'absent'}
        definition=claim['definition'];side=claim['side']
        if payload['generation']!=definition[side+'Generation'] or load('settings.json',{}).get('nodeId','main')!=definition[side+'ServerId']:raise ValueError('Creation status generation or participant differs')
        state=claim.get('cancellation') or ('committed' if claim.get('committed') else 'reserved')
        return {'id':identifier,'generation':payload['generation'],'state':state}

def cancel_coordinated_tunnel_creation():
    with installation_access(),tunnel_removal_lock():
        record=load('tunnel-create-pending.json',{})
        if not record:raise ValueError('No creation operation to cancel')
        definition=record['definition'];identifier=definition['id']
        if record.get('phase')=='completed':raise ValueError('Completed creation requires normal coordinated tunnel removal')
        if record.get('phase')=='cancelled':return {'success':True,'id':identifier,'cancelled':True}
        if record.get('phase') not in ['running','cancelling']:raise ValueError('Invalid creation cancellation journal')
        if record['endpoints']!=creation_coordinator_endpoints(definition):raise ValueError('Creation coordinator endpoints changed; inspect cancellation recovery')
        nodes=['main']+[node for node in [definition['entryServerId'],definition['exitServerId']] if node!='main']
        if type(record.get('cancelNext',0)) is not int or not 0<=record.get('cancelNext',0)<=len(nodes):raise ValueError('Invalid creation cancellation progress')
        record.update(phase='cancelling',cancelNext=record.get('cancelNext',0));save('tunnel-create-pending.json',record)
        while record['cancelNext']<len(nodes):
            node=nodes[record['cancelNext']];side='entry' if node==definition['entryServerId'] else 'exit';generation=definition[side+'Generation']
            record['attempted']={'operation':'rollback-creation','nodeId':node};save('tunnel-create-pending.json',record)
            status=tunnel_peer_call(node,identifier,{'operation':'creation-status','generation':generation})
            if not isinstance(status,dict) or status.get('id')!=identifier or status.get('generation')!=generation or status.get('state') not in ['absent','reserved','committed','cancelling','cancelled']:raise ValueError('Creation cancellation status could not be verified')
            if status['state'] not in ['absent','cancelled']:
                result=tunnel_peer_call(node,identifier,{'operation':'rollback-creation','generation':generation})
                if not isinstance(result,dict) or result.get('success') is not True or result.get('cancelled') is not True or result.get('generation')!=generation:raise ValueError('Creation rollback was not acknowledged')
            record['cancelNext']+=1;record['attempted']=None;save('tunnel-create-pending.json',record)
        record['phase']='cancelled';save('tunnel-create-pending.json',record)
        return {'success':True,'id':identifier,'cancelled':True}

def commit_tunnel_creation(identifier,payload):
    """Publish this participant only after exact generation and live health proof."""
    claim=load('tunnel-creation-reservations.json',{}).get(identifier)
    if not claim or claim.get('cancellation'):raise ValueError('Active creation reservation required for commit')
    definition=claim['definition'];side=claim['side'];generation=definition[side+'Generation']
    if payload!={'operation':'commit-creation','generation':generation}:raise ValueError('Creation commit differs from its reservation')
    original={key:value for key,value in claim.items() if key!='committed'}
    if tunnel_creation_identity(identifier,definition)!=original:raise ValueError('Creation pinned topology changed before commit')
    from tunnel_deploy import instance_worker
    worker=instance_worker(identifier)
    with worker.operation_lock(),locked_state():
        records=load('tunnel-creation-reservations.json',{})
        if records.get(identifier)!=claim:raise ValueError('Creation reservation changed before commit')
        if any(row.get('id')==identifier or row.get('managedInstanceId')==identifier for row in load('deleted-tunnels.json',{}).values()):raise ValueError('Recoverable deleted instance cannot be committed')
        registry={**definition,'exitServerIds':[definition['exitServerId']],'multiExitStrategy':'round-robin'}
        rows=load('inventory-tunnels.json',[])
        matches=[row for row in rows if row.get('id')==identifier or row.get('managedInstanceId')==identifier]
        if matches and matches!=[registry]:raise ValueError('A different tunnel registry entry exists')
        worker.inspect_generation(generation)
        metadata=json.loads((worker.ROOT/'current'/'metadata.json').read_text())
        expected={'mode':definition['type'],'side':side,'ports':definition['ports'],'targetPorts':definition['targetPorts'],'protocolTypes':definition['protocolTypes'],'relayPort':definition['relayPort']}
        if any(metadata.get(key)!=value for key,value in expected.items()):raise ValueError('Creation installed metadata differs from reservation')
        receipt=worker.ROOT/generation/'activation-ready.json'
        if receipt.is_symlink() or not receipt.is_file() or worker.UNIT.is_symlink():raise ValueError('Creation activation receipt is missing or unsafe')
        ready=json.loads(receipt.read_text())
        if ready.get('generation')!=generation or ready.get('previous') is not None or ready.get('unitHash')!=hashlib.sha256(worker.UNIT.read_bytes()).hexdigest():raise ValueError('Creation activation receipt differs from installed service')
        health=worker.health()
        keys=['success','serviceActive','listenersVerified']
        if side==('entry' if definition['type']=='standard' else 'exit'):keys.append('peerTlsVerified')
        if not all(health.get(key) is True for key in keys) or health.get('generation')!=generation or health.get('mode')!=definition['type'] or health.get('side')!=side or not worker.removal_service_state('is-enabled'):raise ValueError('Creation live service health could not be verified')
        # If the second save is interrupted, an identical commit can finish it.
        if not matches:save('inventory-tunnels.json',rows+[registry])
        records[identifier]={**claim,'committed':True};save('tunnel-creation-reservations.json',records)
        return {'success':True,'committed':True,'generation':generation,'id':identifier}

def reserved_tunnel_operation(identifier,claim,payload):
    if not isinstance(payload,dict):raise ValueError('Invalid reserved tunnel operation')
    if payload.get('operation')=='cancel-creation':return cancel_tunnel_creation(identifier,claim,payload)
    if claim.get('cancellation'):raise ValueError('Creation cancellation must finish before further operations')
    definition=claim['definition'];side=claim['side'];generation=definition[side+'Generation']
    if tunnel_creation_identity(identifier,definition)!=claim:raise ValueError('Creation pinned topology changed; recovery required')
    operation=payload.get('operation')
    if operation=='stage':
        expected={'operation':'stage','mode':definition['type'],'side':side,'entryHost':claim['hosts'][definition['entryServerId']],'exitHost':claim['hosts'][definition['exitServerId']],'relayPort':definition['relayPort'],'ports':definition['ports'],'targetPorts':definition['targetPorts'],'protocolTypes':definition['protocolTypes'],'generation':generation}
        if set(payload)!=set(expected)|{'credentials'} or any(payload[key]!=value for key,value in expected.items()):raise ValueError('Creation stage differs from its reservation')
    elif operation=='activate':
        if payload!={'operation':'activate','generation':generation,'expectedPrevious':None}:raise ValueError('Creation activation differs from its reservation')
    elif operation=='restore':
        if payload!={'operation':'restore','generation':generation}:raise ValueError('Creation recovery differs from its reservation')
    elif operation=='health':
        if payload!={'operation':'health'}:raise ValueError('Invalid creation health request')
    else:raise ValueError('Reserved tunnel operation is not authorized')
    from tunnel_deploy import instance_worker
    worker=instance_worker(identifier);worker.prepare_root()
    with worker.operation_lock(),locked_state():
        if load('tunnel-creation-reservations.json',{}).get(identifier)!=claim:raise ValueError('Creation reservation changed before operation')
        if any(row.get('id')==identifier or row.get('managedInstanceId')==identifier for row in load('inventory-tunnels.json',[])+list(load('deleted-tunnels.json',{}).values())):raise ValueError('Creation instance was registered before operation')
        current=worker.ROOT/'current'
        if current.exists() or current.is_symlink():
            if not current.is_symlink() or current.resolve()!= (worker.ROOT/generation).resolve():raise ValueError('Creation service points to an unowned generation')
        elif worker.UNIT.exists() or worker.UNIT.is_symlink():
            # A crashed activation can leave a unit before pointing current.
            # Never adopt that ambiguous state as a clean first activation.
            if operation!='restore':raise ValueError('Creation unit requires recovery before retry')
        return worker.dispatch(payload)

def validate_tunnel_instance_owner(definition):
    instance=definition.get('managedInstanceId')
    if instance is None:return
    if not isinstance(instance,str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,47}',instance):raise ValueError('Invalid registered tunnel instance')
    rows=load('inventory-tunnels.json',[])+list(load('deleted-tunnels.json',{}).values())
    if any(row.get('id')!=definition['id'] and row.get('managedInstanceId')==instance for row in rows):raise ValueError('Tunnel instance is owned by another registered or recoverable tunnel')


def _tunnel_worker_request(data):
    if not isinstance(data,dict) or set(data)!={'id','payload'}:raise ValueError('Invalid tunnel request')
    if data['id']=='read-targets' and data['payload']=={'operation':'creation-targets'}:return local_tunnel_creation_targets()
    if isinstance(data['payload'],dict) and data['payload'].get('operation')=='creation-status':
        return tunnel_creation_status(data['id'],data['payload'])
    if isinstance(data['payload'],dict) and data['payload'].get('operation')=='reserve-creation':
        return reserve_tunnel_creation(data['id'],data['payload'])
    if isinstance(data['payload'],dict) and data['payload'].get('operation')=='commit-creation':
        return commit_tunnel_creation(data['id'],data['payload'])
    if isinstance(data['payload'],dict) and data['payload'].get('operation')=='rollback-creation':
        return rollback_tunnel_creation(data['id'],data['payload'])
    definition=next((row for row in load('inventory-tunnels.json',[]) if row['id']==data['id']),None)
    registered=definition is not None
    if not definition:definition=load('deleted-tunnels.json',{}).get(data['id'])
    if not definition:
        reservation=load('tunnel-creation-reservations.json',{}).get(data['id'])
        if reservation:return reserved_tunnel_operation(data['id'],reservation,data['payload'])
        raise ValueError('Registered tunnel required')
    payload=data['payload']
    if not isinstance(payload,dict) or not isinstance(payload.get('operation'),str):raise ValueError('Invalid tunnel operation')
    if 'instanceId' in payload or 'managedInstanceId' in payload:raise ValueError('Tunnel instance is selected only from the registered definition')
    local=load('settings.json',{}).get('nodeId','main')
    if local not in [definition.get('entryServerId'),definition.get('exitServerId')]:raise ValueError('Tunnel belongs to another node')
    validate_tunnel_instance_owner(definition)
    instance=definition.get('managedInstanceId')
    if instance is None:
        from tunnel_deploy import operation_lock,dispatch
        metadata=lambda:load('tunnel/current/metadata.json',{})
    else:
        from tunnel_deploy import instance_worker
        worker=instance_worker(instance)
        operation_lock=worker.operation_lock;dispatch=worker.dispatch
        def metadata():
            path=worker.ROOT/'current'/'metadata.json'
            return json.loads(path.read_text()) if path.is_file() else {}
    operation=payload['operation']
    if not registered and operation!='deregister':raise ValueError('Deleted tunnel only permits idempotent registry cleanup')
    if operation=='managed-domain':
        if set(payload)!={'operation','action','params'} or payload['action'] not in ['read','provision']:raise ValueError('Invalid managed certificate operation')
        settings=load('settings.json',{})
        if settings.get('nodeId','main') not in [definition['entryServerId'],definition['exitServerId']]:raise ValueError('Certificate node is outside registered topology')
        return managed_domain_node_operation(sys.modules[__name__],settings.get('nodeId','main'),payload['action'],payload['params'])
    if operation=='dependencies':
        if set(payload)!={'operation'}:raise ValueError('Invalid dependency request')
        with locked_state():return local_tunnel_dependencies(definition['id'])
    if operation=='deregister':
        if set(payload)!={'operation','definition'} or payload['definition']!=definition:raise ValueError('Tunnel registry identity changed')
        with operation_lock(),locked_state():
            local=load('settings.json',{}).get('nodeId','main')
            side='entry' if local==definition['entryServerId'] else 'exit' if local==definition['exitServerId'] else None
            if not side:raise ValueError('Tunnel registry belongs to another node')
            dispatch({'operation':'removal-status','generation':definition[side+'Generation']})
            rows=load('inventory-tunnels.json',[]);deleted=load('deleted-tunnels.json',{})
            existing=next((row for row in rows if row['id']==definition['id']),None)
            if existing and existing!=definition:raise ValueError('A newer tunnel registry entry exists')
            deleted[definition['id']]=definition;save('deleted-tunnels.json',deleted)
            save('inventory-tunnels.json',[row for row in rows if row['id']!=definition['id']])
            return {'success':True}
    if operation in ['remove','restore-removed','inspect']:
        settings=load('settings.json',{});local=settings.get('nodeId','main')
        side='entry' if local==definition['entryServerId'] else 'exit' if local==definition['exitServerId'] else None
        if not side or set(payload)!={'operation','generation'} or payload['generation']!=definition[side+'Generation']:raise ValueError('Tunnel generation or node identity changed')
        with operation_lock(),locked_state():
            if operation=='remove' and local_tunnel_dependencies(definition['id'])['dependencies']:raise ValueError('Tunnel still has registered dependencies')
            return dispatch(payload)
    if operation not in ['stage','activate','restore','health','metadata','registry']:raise ValueError('Tunnel operation is not authorized')
    with operation_lock():
        if operation=='metadata':return metadata()
        if operation=='registry':
            updated=payload['definition']
            if updated.get('id')!=definition['id'] or any(updated.get(key)!=definition.get(key) for key in ['entryServerId','exitServerId','ports','managedInstanceId']):raise ValueError('Tunnel topology migration is not authorized')
            # Instance locks do not serialize the shared registry across bridges.
            with locked_state():
                rows=load('inventory-tunnels.json',[])
                latest=next((row for row in rows if row['id']==definition['id']),None)
                if latest!=definition:raise ValueError('Tunnel registry changed before update')
                save('inventory-tunnels.json',[updated if row['id']==definition['id'] else row for row in rows])
            return True
        if operation=='stage':
            staged_metadata=metadata()
            settings=load('settings.json',{});local=settings.get('nodeId','main')
            side='entry' if definition['entryServerId']==local else 'exit' if definition['exitServerId']==local else None
            hosts={peer['nodeId']:peer['host'] for peer in load('inventory-peers.json',[])}
            hosts.update(load('tunnel-hosts.json',{}));hosts[local]=settings['host']
            if payload.get('side')!=side or payload.get('ports')!=definition['ports'] or payload.get('targetPorts')!=staged_metadata.get('targetPorts') or payload.get('relayPort')!=staged_metadata.get('relayPort'):raise ValueError('Tunnel ports or role changed unexpectedly')
            if payload.get('protocolTypes',{})!=staged_metadata.get('protocolTypes',{}):raise ValueError('Tunnel protocol types changed unexpectedly')
            if payload.get('entryHost')!=hosts.get(definition['entryServerId']) or payload.get('exitHost')!=hosts.get(definition['exitServerId']):raise ValueError('Tunnel endpoints do not match pinned inventory')
        return dispatch(payload)


def tunnel_peer_call(node_id,identifier,payload):
    if node_id==load('settings.json',{}).get('nodeId','main'):return tunnel_worker_request({'id':identifier,'payload':payload})
    peer=next((row for row in load('inventory-peers.json',[]) if row['nodeId']==node_id),None)
    if not peer:raise ValueError('Pinned tunnel peer not registered')
    result=subprocess.run(['ssh','-F','/dev/null','-T','-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes','-o','GlobalKnownHostsFile=/dev/null','-o','UserKnownHostsFile='+str(ROOT/'inventory_known_hosts'),'-o','ConnectTimeout=5','-i',str(ROOT/'tunnel_ed25519'),'-p',str(peer['port']),peer['username']+'@'+peer['host'],'sorna-tunnel'],input=json.dumps({'id':identifier,'payload':payload}),capture_output=True,text=True,timeout=(360 if payload.get('action')=='provision' else 20) if payload.get('operation')=='managed-domain' else 150)
    response=json.loads(result.stdout)
    if result.returncode or 'error' in response:raise ValueError(response.get('error','Remote certificate operation failed') if payload.get('operation')=='managed-domain' else 'Restricted tunnel peer operation failed')
    return response['result']


def local_tunnel_dependencies(identifier):
    settings=load('settings.json',{})
    dependencies=[]
    for client in load('clients.json',[]):
        if client.get('wgTunnelId')==identifier:dependencies.append({'kind':'wireguard-client','id':client['id'],'name':client.get('name',client['id'])})
    for tag,route in settings.get('xrayInboundTunnels',{}).items():
        if route==identifier:dependencies.append({'kind':'xray-inbound','id':tag,'name':tag})
    if settings.get('hysteriaTunnelId')==identifier:dependencies.append({'kind':'hysteria-route','id':'hysteria2','name':'Hysteria2'})
    for rule in (load('routing-state.json',{}) or {}).get('rows',[]):
        if rule.get('targetTunnelId')==identifier:dependencies.append({'kind':'routing-rule','id':rule['id'],'name':rule.get('name',rule['id'])})
    for outbound in (load('outbound-state.json',{}) or {}).get('definitions',[]):
        if outbound.get('targetTunnelId')==identifier:dependencies.append({'kind':'routing-outbound','id':outbound['tag'],'name':outbound['tag']})
    return {'nodeId':settings.get('nodeId','main'),'dependencies':dependencies}


def cluster_tunnel_dependencies(identifier):
    if not isinstance(identifier,str) or not identifier:raise ValueError('Tunnel ID required')
    definition=next((row for row in load('inventory-tunnels.json',[]) if row['id']==identifier),None)
    if not definition:raise ValueError('Registered tunnel required')
    nodes=list(dict.fromkeys([definition['entryServerId'],definition['exitServerId']]))
    result=[]
    for node in nodes:
        response=tunnel_peer_call(node,identifier,{'operation':'dependencies'})
        if not isinstance(response,dict) or response.get('nodeId')!=node or not isinstance(response.get('dependencies'),list):raise ValueError('Tunnel dependency inspection failed; deletion must remain blocked')
        for item in response['dependencies']:
            if not isinstance(item,dict) or set(item)!={'kind','id','name'} or any(not isinstance(value,str) for value in item.values()):raise ValueError('Invalid tunnel dependency response')
            result.append(dict(item,nodeId=node))
    return {'id':identifier,'checkedNodes':nodes,'dependencies':result,'hasDependencies':bool(result)}


def recover_pending_tunnel_edit():
    record=load('tunnel-edit-pending.json',{})
    if not record:return False
    if not isinstance(record,dict) or set(record)!={'id','previous','staged','attempted'}:raise ValueError('Invalid tunnel recovery record')
    previous=record['previous'];identifier=record['id']
    if not isinstance(previous,dict) or previous.get('id')!=identifier:raise ValueError('Invalid previous tunnel definition')
    nodes=[previous['entryServerId'],previous['exitServerId']]
    if len(set(nodes))!=2 or not isinstance(record['staged'],dict) or not isinstance(record['attempted'],list):raise ValueError('Invalid tunnel recovery nodes')
    if any(node not in nodes or node not in record['staged'] for node in record['attempted']):raise ValueError('Invalid attempted tunnel activation')
    # Restore rejects stale snapshots if an unrelated newer generation is active.
    for node in reversed(record['attempted']):
        tunnel_peer_call(node,identifier,{'operation':'restore','generation':record['staged'][node]})
    for side,node in zip(['entry','exit'],nodes):
        for attempt in range(3):
            try:
                current=tunnel_peer_call(node,identifier,{'operation':'health'})
                break
            except (ValueError,OSError,subprocess.TimeoutExpired):
                if attempt==2:raise
                time.sleep(1)
        if current.get('generation')!=previous[side+'Generation'] or current.get('mode')!=previous['type'] or current.get('side')!=side or not all(current.get(key) is True for key in ['success','serviceActive','listenersVerified']):raise ValueError('Previous tunnel health could not be confirmed; recovery record retained')
        client=(previous['type']=='standard' and side=='entry') or (previous['type']=='reverse' and side=='exit')
        if client and current.get('peerTlsVerified') is not True:raise ValueError('Previous tunnel mutual TLS could not be confirmed')
    for node in nodes:tunnel_peer_call(node,identifier,{'operation':'registry','definition':previous})
    save('tunnel-edit-pending.json',{})
    audit('Incomplete tunnel edit recovered '+identifier)
    return True

@contextmanager
def tunnel_removal_lock():
    import fcntl
    with (ROOT/'tunnel-edit.lock').open('a') as handle:
        os.chmod(ROOT/'tunnel-edit.lock',0o600)
        try:fcntl.flock(handle.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:raise ValueError('Another tunnel operation is running')
        yield

def recover_pending_tunnel_removal():
    record=load('tunnel-remove-pending.json',{})
    if not record:return None
    if not isinstance(record,dict) or set(record)!={'definition','attempted','phase'} or record['phase'] not in ['prepared','committed']:raise ValueError('Invalid tunnel removal journal')
    definition=record['definition'];identifier=definition['id'];nodes=[definition['entryServerId'],definition['exitServerId']]
    if len(set(nodes))!=2 or not isinstance(record['attempted'],list) or len(set(record['attempted']))!=len(record['attempted']) or any(node not in nodes for node in record['attempted']):raise ValueError('Invalid tunnel removal recovery nodes')
    if record['phase']=='committed':
        for node in nodes:
            result=tunnel_peer_call(node,identifier,{'operation':'deregister','definition':definition})
            if not isinstance(result,dict) or result.get('success') is not True:raise ValueError('Tunnel registry cleanup was not acknowledged')
    else:
        failures=[]
        for node in reversed(record['attempted']):
            side='entry' if node==nodes[0] else 'exit'
            try:
                result=tunnel_peer_call(node,identifier,{'operation':'restore-removed','generation':definition[side+'Generation']})
                if not isinstance(result,dict) or result.get('success') is not True:raise ValueError('Tunnel recovery was not acknowledged')
            except Exception:failures.append(node)
        if failures:raise ValueError('Tunnel recovery is incomplete on '+', '.join(failures))
        if record['attempted']:
            for side,node in zip(['entry','exit'],nodes):
                result=tunnel_peer_call(node,identifier,{'operation':'health'})
                if result.get('generation')!=definition[side+'Generation'] or not all(result.get(key) is True for key in ['success','serviceActive','listenersVerified']):raise ValueError('Recovered tunnel health failed; journal retained')
                client=(definition['type']=='standard' and side=='entry') or (definition['type']=='reverse' and side=='exit')
                if client and result.get('peerTlsVerified') is not True:raise ValueError('Recovered tunnel TLS failed; journal retained')
    save('tunnel-remove-pending.json',{})
    return identifier if record['phase']=='committed' else None

def remove_installed_tunnel(identifier):
    if load('settings.json',{}).get('nodeId','main')!='main':raise ValueError('Remove tunnels from the main panel')
    if not isinstance(identifier,str) or not identifier:raise ValueError('Tunnel ID required')
    with tunnel_removal_lock():
        if recover_pending_tunnel_removal()==identifier:return True
        recover_pending_tunnel_edit()
        definition=next((row for row in load('inventory-tunnels.json',[]) if row['id']==identifier),None)
        if not definition:raise ValueError('Registered tunnel required')
        usage=cluster_tunnel_dependencies(identifier)
        if usage['hasDependencies']:raise ValueError('Move registered accounts, inbounds and routing dependencies before removing this tunnel')
        # Stop the client first; recovery starts the server before its client.
        order=[definition['entryServerId'],definition['exitServerId']]
        if definition['type']=='reverse':order.reverse()
        for node in order:
            side='entry' if node==definition['entryServerId'] else 'exit'
            result=tunnel_peer_call(node,identifier,{'operation':'inspect','generation':definition[side+'Generation']})
            if result.get('generation')!=definition[side+'Generation'] or result.get('side')!=side or result.get('mode')!=definition['type']:raise ValueError('Tunnel identity changed before removal')
        record={'definition':definition,'attempted':[],'phase':'prepared'}
        save('tunnel-remove-pending.json',record)
        try:
            for node in order:
                side='entry' if node==definition['entryServerId'] else 'exit'
                record['attempted'].append(node);save('tunnel-remove-pending.json',record)
                result=tunnel_peer_call(node,identifier,{'operation':'remove','generation':definition[side+'Generation']})
                if not isinstance(result,dict) or result.get('success') is not True or result.get('removed') is not True:raise ValueError('Tunnel removal was not acknowledged')
        except Exception as failure:
            try:recover_pending_tunnel_removal()
            except Exception as recovery:raise ValueError('Tunnel removal failed; recovery is incomplete. Retry to recover before another change.') from recovery
            raise failure
        save('tunnel-remove-pending.json',dict(record,phase='committed'))
        recover_pending_tunnel_removal()
        audit('Tunnel removed with recoverable node snapshots '+identifier)
        return True


def update_installed_tunnel(identifier,updates):
    import fcntl
    from tunnel_pki import generate_credentials
    if load('settings.json',{}).get('nodeId','main')!='main':raise ValueError('Edit tunnels from the main panel')
    if not isinstance(updates,dict) or set(updates)!={'name','type','entryServerId','exitServerIds','multiExitStrategy'}:raise ValueError('Invalid tunnel edit fields')
    if not isinstance(updates['name'],str) or not updates['name'].strip() or len(updates['name'])>120 or any(ord(c)<32 for c in updates['name']):raise ValueError('Invalid tunnel name')
    if updates['type'] not in ['standard','reverse']:raise ValueError('Invalid tunnel architecture')
    with (ROOT/'tunnel-edit.lock').open('a') as handle:
        os.chmod(ROOT/'tunnel-edit.lock',0o600)
        try:fcntl.flock(handle.fileno(),fcntl.LOCK_EX|fcntl.LOCK_NB)
        except BlockingIOError:raise ValueError('Another tunnel edit is running')
        recover_pending_tunnel_removal()
        recover_pending_tunnel_edit()
        definitions=load('inventory-tunnels.json',[])
        old=next((row for row in definitions if row['id']==identifier),None)
        if not old:raise ValueError('Tunnel not found')
        if updates['entryServerId']!=old['entryServerId'] or updates['exitServerIds']!=[old['exitServerId']]:raise ValueError('Use the existing distinct entry and exit; multi-exit migration is not implemented')
        if updates['multiExitStrategy']!='round-robin':raise ValueError('Failover and lowest-ping need multiple independent exit nodes')
        new=dict(old,name=updates['name'].strip(),type=updates['type'])
        if new['type']==old['type']:
            save('tunnel-edit-pending.json',{'id':identifier,'previous':old,'staged':{},'attempted':[]})
            try:
                for node in [old['entryServerId'],old['exitServerId']]:tunnel_peer_call(node,identifier,{'operation':'registry','definition':new})
            except Exception:
                for node in [old['entryServerId'],old['exitServerId']]:tunnel_peer_call(node,identifier,{'operation':'registry','definition':old})
                save('tunnel-edit-pending.json',{})
                raise
            save('tunnel-edit-pending.json',{})
            return True
        nodes=[old['entryServerId'],old['exitServerId']]
        metadata={node:tunnel_peer_call(node,identifier,{'operation':'metadata'}) for node in nodes}
        first,second=(metadata[node] for node in nodes)
        if any(first.get(key)!=second.get(key) for key in ['relayPort','targetPorts']) or first.get('protocolTypes',{})!=second.get('protocolTypes',{}):raise ValueError('Tunnel forwarding metadata differs between nodes')
        hosts={peer['nodeId']:peer['host'] for peer in load('inventory-peers.json',[])};hosts['main']=load('settings.json')['host']
        server=old['exitServerId'] if new['type']=='standard' else old['entryServerId'];order=[server,next(node for node in nodes if node!=server)]
        credentials=generate_credentials();staged={};attempted=[]
        save('tunnel-edit-pending.json',{'id':identifier,'previous':old,'staged':staged,'attempted':attempted})
        try:
            for node in order:
                side='entry' if node==old['entryServerId'] else 'exit';role='server' if node==server else 'client'
                payload={'operation':'stage','mode':new['type'],'side':side,'entryHost':hosts[old['entryServerId']],'exitHost':hosts[old['exitServerId']],'relayPort':metadata[node]['relayPort'],'ports':old['ports'],'targetPorts':metadata[node]['targetPorts'],'protocolTypes':metadata[node].get('protocolTypes',{}),'credentials':credentials[role]}
                staged[node]=tunnel_peer_call(node,identifier,payload)['generation']
                save('tunnel-edit-pending.json',{'id':identifier,'previous':old,'staged':staged,'attempted':attempted})
            for node in order:
                attempted.append(node)
                save('tunnel-edit-pending.json',{'id':identifier,'previous':old,'staged':staged,'attempted':attempted})
                side='entry' if node==old['entryServerId'] else 'exit'
                tunnel_peer_call(node,identifier,{'operation':'activate','generation':staged[node],'expectedPrevious':old[side+'Generation']})
                new[side+'Generation']=staged[node]
            for node in nodes:tunnel_peer_call(node,identifier,{'operation':'health'})
            for node in nodes:tunnel_peer_call(node,identifier,{'operation':'registry','definition':new})
            save('tunnel-edit-pending.json',{});audit('Tunnel updated '+identifier);return True
        except Exception:
            failures=[]
            for node in reversed(attempted):
                try:tunnel_peer_call(node,identifier,{'operation':'restore','generation':staged[node]})
                except Exception:failures.append(node)
            for node in nodes:
                try:tunnel_peer_call(node,identifier,{'operation':'registry','definition':old})
                except Exception:failures.append(node)
            if failures:raise ValueError('Tunnel rollback incomplete; recovery record retained')
            save('tunnel-edit-pending.json',{});raise


def client_ingress_settings(settings,request):
    if not isinstance(request,dict) or set(request)!={'host','ports'}:raise ValueError('One ingress host and port mapping are required')
    host=request['host'];mapping=request['ports']
    if not isinstance(host,str) or not host or len(host)>253:raise ValueError('Invalid ingress host')
    try:ipaddress.ip_address(host)
    except ValueError:
        if not re.fullmatch(r'[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?',host):raise ValueError('Invalid ingress hostname')
    required=set(settings.get('selectedProtocolIds',[]))
    if not isinstance(mapping,dict) or set(mapping)!=required or any(type(port) is not int or port!=settings['ports'].get(protocol) for protocol,port in mapping.items()):raise ValueError('Ingress must forward every selected protocol on its installed port')
    return dict(settings,clientIngressHost=host)


def execute_diagnostics(settings=None):
    if settings is None:
        settings=load('settings.json',{})
    items=[]
    logs=[]
    timestamp=int(time.time()*1000)

    # 1. DNS Resolution Probe
    dns_start=time.monotonic()
    dns_status='fail'
    dns_latency=None
    dns_exp=''
    try:
        orig_timeout=socket.getdefaulttimeout()
        socket.setdefaulttimeout(3.0)
        try:
            socket.getaddrinfo('github.com',443,socket.AF_UNSPEC,socket.SOCK_STREAM)
            dns_latency=max(1,round((time.monotonic()-dns_start)*1000))
            dns_status='pass'
            dns_exp=f'Resolved github.com in {dns_latency}ms'
            logs.append(f'DNS Resolution: PASS ({dns_latency}ms)')
        finally:
            socket.setdefaulttimeout(orig_timeout)
    except Exception as err:
        dns_status='fail'
        dns_exp='DNS resolution failed: '+str(err)[:120]
        logs.append('DNS Resolution: FAIL ('+dns_exp+')')

    items.append({
        'id':'dns-resolution',
        'name':'DNS Resolution Check',
        'target':'github.com:443',
        'status':dns_status,
        'latencyMs':dns_latency,
        'explanation':dns_exp
    })

    # 2. Inbound TCP Handshake Probe
    protocols=settings.get('selectedProtocolIds',[])
    xray_inbounds=settings.get('xrayInbounds',[])
    reality_port=443
    for ib in xray_inbounds:
        if ib.get('tag')=='vless-reality' and isinstance(ib.get('port'),int):
            reality_port=ib['port']
            break

    tcp_start=time.monotonic()
    tcp_status='fail'
    tcp_latency=None
    tcp_exp=''
    if 'vless-reality' not in protocols and 'reality' not in protocols:
        tcp_status='unavailable'
        tcp_exp='VLESS REALITY inbound is not enabled on this node'
        logs.append('TCP Inbound Check: UNAVAILABLE (REALITY not enabled)')
    else:
        try:
            with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as s:
                s.settimeout(3.0)
                s.connect(('127.0.0.1',reality_port))
            tcp_latency=max(1,round((time.monotonic()-tcp_start)*1000))
            tcp_status='pass'
            tcp_exp=f'TCP handshake to port {reality_port} succeeded in {tcp_latency}ms'
            logs.append(f'TCP Inbound Port {reality_port}: PASS ({tcp_latency}ms)')
        except Exception as err:
            tcp_status='fail'
            tcp_exp=f'TCP connect to port {reality_port} failed: '+str(err)[:120]
            logs.append(f'TCP Inbound Port {reality_port}: FAIL ('+str(err)[:120]+')')

    items.append({
        'id':'tcp-inbound',
        'name':f'Port {reality_port} TCP Handshake (REALITY)',
        'target':f'127.0.0.1:{reality_port}',
        'status':tcp_status,
        'latencyMs':tcp_latency,
        'explanation':tcp_exp
    })

    # 3. WireGuard UDP Protocol Check
    wg_status='fail'
    wg_exp=''
    wg_latency=None
    wg_port=settings.get('wireguard',{}).get('port',51820)
    if 'wireguard' not in protocols:
        wg_status='unavailable'
        wg_exp='WireGuard protocol is not enabled on this node'
        logs.append('WireGuard UDP Check: UNAVAILABLE (Protocol not enabled)')
    else:
        wg_start=time.monotonic()
        try:
            with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as s:
                s.settimeout(2.0)
                s.connect(('127.0.0.1',wg_port))
            wg_latency=max(1,round((time.monotonic()-wg_start)*1000))
            wg_status='pass'
            wg_exp=f'UDP socket to WireGuard port {wg_port} verified in {wg_latency}ms'
            logs.append(f'WireGuard UDP Check: PASS ({wg_latency}ms)')
        except Exception as err:
            wg_status='fail'
            wg_exp=f'WireGuard port {wg_port} socket error: '+str(err)[:120]
            logs.append(f'WireGuard UDP Check: FAIL ('+str(err)[:120]+')')

    items.append({
        'id':'udp-wireguard',
        'name':'WireGuard UDP Roundtrip',
        'target':f'127.0.0.1:{wg_port}',
        'status':wg_status,
        'latencyMs':wg_latency,
        'explanation':wg_exp
    })

    # 4. Anti-Probing / Camouflage Fallback Check
    cam_status='fail'
    cam_exp=''
    cam_latency=None
    fallback_host='yahoo.com'
    for ib in xray_inbounds:
        stream=ib.get('streamSettings',{})
        real_sett=stream.get('realitySettings',{})
        if real_sett.get('dest'):
            fallback_host=real_sett['dest'].split(':')[0]
            break

    cam_start=time.monotonic()
    try:
        import ssl
        ctx=ssl.create_default_context()
        ctx.check_hostname=False
        ctx.verify_mode=ssl.CERT_NONE
        with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as s:
            s.settimeout(3.5)
            s.connect((fallback_host,443))
            with ctx.wrap_socket(s,server_hostname=fallback_host) as ss:
                pass
        cam_latency=max(1,round((time.monotonic()-cam_start)*1000))
        cam_status='pass'
        cam_exp=f'TLS SNI handshake to fallback {fallback_host}:443 verified in {cam_latency}ms'
        logs.append(f'Camouflage Fallback ({fallback_host}): PASS ({cam_latency}ms)')
    except Exception as err:
        cam_status='fail'
        cam_exp=f'Camouflage handshake to {fallback_host}:443 failed: '+str(err)[:120]
        logs.append(f'Camouflage Fallback ({fallback_host}): FAIL ('+str(err)[:120]+')')

    items.append({
        'id':'sni-fallback',
        'name':f'SNI Fallback ({fallback_host}) Camouflage',
        'target':f'{fallback_host}:443',
        'status':cam_status,
        'latencyMs':cam_latency,
        'explanation':cam_exp
    })

    tested=[i for i in items if i['status']!='unavailable']
    if not tested:
        overall='unavailable'
    elif all(i['status']=='pass' for i in tested):
        overall='pass'
    elif any(i['status']=='pass' for i in tested):
        overall='partial'
    else:
        overall='fail'

    return {
        'timestamp':timestamp,
        'overallStatus':overall,
        'items':items,
        'logs':logs
    }


def rpc(method,args):
    with installation_access():return _rpc(method,args)

def _rpc(method,args):
    if method=='runDiagnostics':
        if len(args)>1:raise ValueError('runDiagnostics accepts at most one options object')
        return execute_diagnostics(load('settings.json',{}))

    if method in ['createTunnel','getTunnelCreationTargets','getTunnelCreationStatus','resumeTunnelCreation','cancelTunnelCreation']:
        if load('settings.json',{}).get('nodeId','main')!='main':raise ValueError('Manage cluster tunnel creation from the main panel')
        if method in ['createTunnel','getTunnelCreationTargets']:
            if len(args)!=1:raise ValueError('One creation request or target node required')
            return create_tunnel_from_request(args[0]) if method=='createTunnel' else tunnel_creation_targets(args[0])
        if args:raise ValueError('Creation status or recovery takes no arguments')
        if method=='getTunnelCreationStatus':return public_tunnel_creation_status()
        return coordinate_tunnel_creation() if method=='resumeTunnelCreation' else cancel_coordinated_tunnel_creation()
    if method=='removeTunnel':
        if len(args)!=1:raise ValueError('One tunnel ID required')
        return remove_installed_tunnel(args[0])
    if method=='getTunnelDependencies':
        if len(args)!=1:raise ValueError('One tunnel ID required')
        return cluster_tunnel_dependencies(args[0])
    if method in ['getApiAccess','rotateApiToken','revokeApiToken']:
        if args:raise ValueError('API token operation takes no arguments')
        with locked_state():
            if method=='getApiAccess':return api_token_status()
            if method=='revokeApiToken':
                save('api-token.json',{})
                return api_token_status()
            token='sorna_api_'+secrets.token_urlsafe(32)
            now=time.time();_,revision=session_policy(load('auth.json'))
            save('api-token.json',{'digest':hashlib.sha256(token.encode()).hexdigest(),'createdAt':now,'expiresAt':now+30*86400,'authRevision':revision})
            return dict(api_token_status(),token=token)
    if method in ['testNodeSsh','registerExistingNode']:
        if len(args)!=1:raise ValueError('One SSH node request is required')
        return node_ssh_request(args[0],method=='registerExistingNode')
    if method=='createManagedDomain':
        if len(args)!=1 or not isinstance(args[0],dict) or not isinstance(args[0].get('serverId'),str):raise ValueError('Selected server is required')
        return managed_domain_node_operation(sys.modules[__name__],args[0]['serverId'],'provision',args[0])
    if method=='getManagedDomains':
        nodes=[load('settings.json',{}).get('nodeId','main')]
        if nodes==['main']:nodes += [row['nodeId'] for row in load('inventory-peers.json',[])]
        result=[]
        for node in nodes:
            try:
                row=managed_domain_node_operation(sys.modules[__name__],node,'read')
                if row:result.append(row)
            except (ValueError,OSError,KeyError,subprocess.TimeoutExpired):continue
        return result
    if method=='updateTunnel':
        if len(args)!=2:raise ValueError('Tunnel ID and updates required')
        return update_installed_tunnel(args[0],args[1])
    if method=='configureInventoryPeers':
        if len(args)!=1:raise ValueError('One inventory peer list is required')
        return configure_inventory_peers(args[0],load('settings.json',{}))
    if method=='getServers':return cluster_server_inventory()
    if method=='getTunnels':
        if load('settings.json',{}).get('nodeId','main')=='main' and load('tunnel-remove-pending.json',{}):
            with tunnel_removal_lock():recover_pending_tunnel_removal()
        return cluster_tunnel_inventory()
    if method=='testTunnel':
        if len(args)!=1:raise ValueError('One tunnel ID is required')
        row=next((row for row in cluster_tunnel_inventory() if row['id']==args[0]),None)
        if not row or row['status']!='healthy':raise ValueError('Tunnel services, generations or TLS verification failed')
        return True
    if method=='simulateInstalledRoute':
        if len(args)!=1:raise ValueError('One route test request is required')
        # Native gRPC initialization can hang before its own request deadline.
        # Keep it outside the shared state lock and enforce a process deadline.
        with locked_state():
            settings=load('settings.json',{})
            clients=[{'id':row['id']} for row in load('clients.json',[])]
        runtime=pathlib.Path('/usr/local/lib/sorna/rpc-runtime/bin/python3')
        interpreter=str(runtime) if runtime.exists() else sys.executable
        try:
            result=subprocess.run([interpreter,str(pathlib.Path(__file__).resolve()),'route-worker'],input=json.dumps({'request':args[0],'settings':settings,'clients':clients}),capture_output=True,text=True,timeout=15)
        except subprocess.TimeoutExpired as failure:
            raise ValueError('Installed routing API timed out; other panel operations remain available') from failure
        if result.returncode:raise ValueError('Installed routing API failed: '+result.stderr[-1000:])
        return json.loads(result.stdout)
    if method=='getClientProfileBundle':
        if len(args)!=1 or not isinstance(args[0],str):raise ValueError('One client ID is required')
        with locked_state():
            recover_wireguard_state()
            settings=load('settings.json',{})
            record=load('cluster-subscriptions.json',{}).get(args[0])
            if not record:
                client=next((row for row in load('clients.json',[]) if row['id']==args[0] and row['status']=='ACTIVE'),None)
                if not client:raise ValueError('Active client not found')
                profiles=[downloadable_client_profile(settings,current_client_profiles(settings,[client])[0])]
            else:profiles=None
        # Sources may include this node: never hold the state lock during network requests.
        if profiles is None:profiles=cluster_subscription_links(dict(record,clientId=args[0]),True)
        return {'clientId':args[0],'profiles':profiles+tunnel_client_profiles(profiles)}
    with locked_state():
        recover_wireguard_state()
        recover_standalone_creations()
        settings=load('settings.json',{})
        clients=load('clients.json',[])
        if method=='getTunnelManagementKey':return inventory_key(settings,True)
        if method=='authorizeTunnelManagement':
            if len(args)!=1:raise ValueError('Tunnel authorization required')
            return authorize_inventory(args[0],settings,True)
        if method=='getInventoryKey':return inventory_key(settings)
        if method=='authorizeInventory':
            if len(args)!=1:raise ValueError('One inventory authorization is required')
            return authorize_inventory(args[0],settings)
        if method=='getNodeIdentity':return {'nodeId':settings.get('nodeId','main'),'selectedProtocolIds':settings.get('selectedProtocolIds',[])}
        if method=='getClusterSubscriptionUrls':
            if args:raise ValueError('Subscription URL inventory takes no arguments')
            return {identifier:panel_url(settings)+'/cluster-sub/'+record['token'] for identifier,record in load('cluster-subscriptions.json',{}).items()}
        if method=='setClusterSubscription':
            if not settings.get('panelTls'):raise ValueError('Shared subscription coordinator requires HTTPS')
            if len(args)!=2 or not isinstance(args[0],str) or not re.fullmatch(r'cli-[0-9a-f]{16}',args[0]):raise ValueError('Client ID and sources are required')
            sources=args[1]
            if not isinstance(sources,list) or not 1<=len(sources)<=13:raise ValueError('Invalid subscription source count')
            for source in sources:
                if not isinstance(source,dict) or set(source)!={'host','url'} or not isinstance(source['host'],str) or not re.fullmatch(r'[A-Za-z0-9.:-]{1,253}',source['host']):raise ValueError('Invalid subscription source')
                url=urlsplit(source['url'])
                if url.scheme!='https' or not url.hostname or url.username or url.password or url.query or url.fragment or not re.fullmatch(r'/sub/[A-Za-z0-9_-]{20,100}',url.path):raise ValueError('Shared subscriptions require HTTPS node panels')
            records=load('cluster-subscriptions.json',{})
            existing=records.get(args[0])
            if not existing and len(records)>=10000:raise ValueError('Cluster subscription capacity reached')
            record={'token':existing['token'] if existing else secrets.token_urlsafe(32),'sources':sources,'clientId':args[0]}
            records[args[0]]=record;save('cluster-subscriptions.json',records)
            return panel_url(settings)+'/cluster-sub/'+record['token']
        if method=='setClientIngress':
            if len(args)!=1:raise ValueError('One ingress host and port mapping are required')
            updated=client_ingress_settings(settings,args[0])
            previous=dict(settings)
            try:save('settings.json',updated);audit('Client ingress configured')
            except Exception:save('settings.json',previous);raise
            return True
        if method in ['discardCreatedClient','commitCreatedClient']:
            if len(args)!=2:raise ValueError('Client ID and creation operation ID are required')
            return created_client_operation(args[0],args[1],method=='discardCreatedClient')
        if method in ['restoreDeletedClient','commitDeletedClient']:
            if len(args)!=2:raise ValueError('Client ID and deletion operation ID are required')
            return deleted_client_operation(args[0],args[1],method=='restoreDeletedClient')
        if method in ['restoreClientChange','commitClientChange']:
            if len(args) not in [2,3]:raise ValueError('Client ID and change operation ID are required')
            return client_change_operation(args[0],args[1],method=='restoreClientChange',args[2] if len(args)==3 else None)
        if method=='getCoordinatorKey':
            if args:raise ValueError('Coordinator key takes no arguments')
            return coordinator_key(settings)
        if method=='authorizeCoordinator':
            if len(args)!=1:raise ValueError('One coordinator authorization is required')
            return authorize_coordinator(args[0],settings)
        if method=='configureCertificateCoordinator':
            if len(args)!=1:raise ValueError('One coordinator peer list is required')
            return configure_certificate_coordinator(args[0],settings)
        if method=='getSharedCertificateState':return shared_certificate_state(settings)
        if method=='exportSharedCertificate':return export_shared_certificate(settings)
        if method=='applySharedCertificate':
            if len(args)!=1:raise ValueError('One shared certificate request is required')
            return apply_shared_certificate(args[0],settings)
        if method=='restartServer':
            if args!=[settings.get('nodeId','main')]:raise ValueError('The requested server is not this installed node')
            return restart_vpn_services(settings)
        if method=='restartSshServices':return restart_vpn_services(settings,'ssh')
        if method=='setSshDaemonOptions':
            if len(args)!=1:raise ValueError('One SSH daemon configuration is required')
            return apply_ssh_daemon_options(args[0],settings,clients)
        if method=='setSshSessionLimit':
            if len(args)!=1 or type(args[0]) is not int or not 0<=args[0]<=1000:raise ValueError('SSH session limit must be an integer between 0 and 1000')
            if not any(protocol in ('ssh-direct','ssh-tls') for protocol in settings.get('selectedProtocolIds',[])):raise ValueError('SSH is not installed')
            if args[0] and (not hasattr(os,'pidfd_open') or not hasattr(signal,'pidfd_send_signal')):raise ValueError('Safe SSH session termination is unavailable on this server')
            updated=dict(settings,sshMaxSessionsPerUser=args[0]);save('settings.json',updated)
            enforce_ssh_session_limit(updated,clients)
            audit('SSH per-user authenticated connection limit changed');return True
        if method=='restartXrayServices':return restart_vpn_services(settings,'xray')
        if method=='killSshSession':return terminate_ssh_session(args[0],settings,clients)
        if method=='applyXraySniffing':
            if len(args)!=2 or not isinstance(args[1],str):raise ValueError('Listener changes require the loaded configuration revision')
            return apply_xray_sniffing(args[0],settings,args[1])
        if method=='applyCustomXrayInbounds':
            if len(args)!=2:raise ValueError('Custom listener changes and loaded revision required')
            return apply_custom_xray_inbounds(args[0],settings,args[1])
        if method=='getGlobalDns':
            cfg=dict(settings.get('dns') or {'preset':'system','primaryDns':'','secondaryDns':'','customServers':[],'enableDoh':False,'enableDot':False})
            units=['systemd-resolved']
            if cfg['preset']!='system' and (cfg.get('enableDoh') or cfg.get('enableDot')):units.append('sorna-dnsproxy')
            healthy=[subprocess.run(['systemctl','is-active','--quiet',unit],capture_output=True,timeout=10).returncode==0 for unit in units]
            cfg['status']='untested' if all(healthy) else 'degraded'
            cfg.pop('lastTestedLatencyMs',None)
            probe=load('dns-probe.json',{})
            if all(healthy) and probe.get('fingerprint')==dns_fingerprint(settings) and 0<=time.time()-probe.get('testedAt',0)<300:
                cfg['status']='active' if probe.get('success') else 'degraded'
                if probe.get('success'):cfg['lastTestedLatencyMs']=probe['latencyMs']
            return cfg
        if method=='testDns':
            if args:raise ValueError('DNS test takes no arguments')
            start=time.monotonic()
            try:
                command(['resolvectl','--cache=no','--legend=no','query','github.com'],timeout=8);result={'success':True,'latencyMs':round((time.monotonic()-start)*1000)}
            except (ValueError,OSError,subprocess.TimeoutExpired):result={'success':False,'latencyMs':0}
            save('dns-probe.json',{**result,'testedAt':time.time(),'fingerprint':dns_fingerprint(settings)})
            return result
        if method=='configureDns':
            import provision
            if len(args)!=1:raise ValueError('One DNS configuration is required')
            cfg=provision.validated_dns_config(args[0])
            updated=dict(settings,dns=cfg)
            provision.dns({'dns':cfg},commit=lambda:save('settings.json',updated))
            audit('DNS settings applied');return {'success':True}
        if method=='updatePanelAccess':
            updates=args[0];password=args[1] if len(args)>1 else None
            if set(updates)-{'username','sessionTimeoutMinutes','port'} or ('port' in updates and (type(updates['port']) is not int or updates['port']!=settings.get('panelPort'))):raise ValueError('Panel port and TLS changes require reinstall and are not applied silently')
            auth=load('auth.json')
            if 'sessionTimeoutMinutes' in updates:
                auth['sessionTimeoutMinutes']=updates['sessionTimeoutMinutes']
            session_policy(auth)
            if updates.get('username'):
                if not re.fullmatch('[a-zA-Z0-9_-]{1,32}',updates['username']):raise ValueError('Invalid username')
                auth['username']=updates['username']
            if password:
                if len(password)<12 or len(password)>256:raise ValueError('Password must contain 12–256 characters')
                auth['salt']=secrets.token_hex(16);auth['hash']=hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(auth['salt']),600000).hex()
            save('auth.json',auth);SESSIONS.clear();audit('Panel credentials updated');return {'success':True,'message':'Credentials updated. Sign in again.'}
        if method=='getPanelAccess':
            auth=load('auth.json');duration,_=session_policy(auth)
            return {'username':auth['username'],'port':settings['panelPort'],'httpsEnabled':bool(settings.get('panelTls')),'sessionTimeoutMinutes':duration//60}
        if method=='resetClientTraffic':
            if len(args) not in [1,3] or not isinstance(args[0],str):raise ValueError('A client ID and optional reset guard are required')
            client=next((row for row in clients if row['id']==args[0]),None)
            if not client:raise ValueError('Client not found')
            operation=args[2] if len(args)==3 else secrets.token_hex(16)
            if not isinstance(operation,str) or not re.fullmatch(r'[0-9a-f]{32}',operation):raise ValueError('Invalid usage reset operation')
            existing=load('client-usage.json',{}).get(client['id'],{})
            if existing.get('lastResetOperationId')==operation:return True
            if len(args)==3 and args[1]!=client_revision(client):raise ValueError('Client changed before usage reset; refresh first')
            collect_client_usage(clients)
            usage=load('client-usage.json',{});record=usage.get(client['id'])
            if not record or not record.get('available'):raise ValueError('Complete traffic accounting is required before resetting usage')
            now=datetime.datetime.now(datetime.timezone.utc).isoformat()
            record.update({'totalBytes':0,'lastResetOperationId':operation,'lastResetAt':now,'trackingStartedAt':now})
            # Keep sampled source baselines so old lifetime counters are not charged again.
            save('client-usage.json',usage)
            audit('Client measured traffic reset '+client['id'])
            return True
        if method=='getClients':
            collect_client_usage(clients)
            return selected_wireguard_profiles(settings,current_client_profiles(settings,clients))
        if method=='getTrafficAnalytics':
            if len(args)!=1 or args[0] not in ['1h','24h','7d','30d']:raise ValueError('One supported traffic period is required')
            collect_client_usage(clients)
            return traffic_analytics(args[0],settings)
        if method=='getSshConfig':return ssh_inventory(settings,clients)
        if method=='setWireguardPort':
            if len(args)!=1:raise ValueError('One WireGuard port is required')
            return change_wireguard_port(args[0],settings)
        if method=='setWireguardEndpoint':
            if len(args)!=1:raise ValueError('One WireGuard endpoint host is required')
            return set_wireguard_endpoint(args[0],settings)
        if method=='setWireguardDns':
            if len(args)!=1:raise ValueError('One WireGuard DNS setting is required')
            return set_wireguard_dns(args[0],settings)
        if method=='setWireguardMtu':
            if len(args)!=1 or type(args[0]) is not int or not 1280<=args[0]<=9000:raise ValueError('WireGuard MTU must be between 1280 and 9000')
            if 'wireguard' not in settings.get('selectedProtocolIds',[]):raise ValueError('WireGuard is not installed')
            original=WG_CONFIG.read_text();matches=re.findall(r'^MTU[ \t]*=[ \t]*(\d+)[ \t]*$',original,re.MULTILINE)
            if len(matches)>1:raise ValueError('Installed WireGuard MTU configuration is ambiguous')
            previous=int(matches[0]) if matches else 1420
            if matches:updated=re.sub(r'^MTU[ \t]*=[ \t]*\d+[ \t]*$',f'MTU = {args[0]}',original,flags=re.MULTILINE)
            else:
                if len(re.findall(r'^\[Interface\][ \t]*$',original,re.MULTILINE))!=1:raise ValueError('WireGuard interface section is missing or ambiguous')
                updated=re.sub(r'^\[Interface\][ \t]*$',f'[Interface]\nMTU = {args[0]}',original,count=1,flags=re.MULTILINE)
            enabled='wireguard' not in settings.get('disabledProtocolIds',[]);applied=False;temporary=WG_CONFIG.with_suffix('.sorna.tmp')
            try:
                if enabled:
                    command(['systemctl','is-active','--quiet','wg-quick@sorna0'])
                    interface=json.loads(command(['ip','-json','link','show','dev','sorna0']))
                    if len(interface)!=1 or type(interface[0].get('mtu')) is not int:raise ValueError('Current WireGuard MTU could not be verified')
                    previous=interface[0]['mtu']
                    command(['ip','link','set','dev','sorna0','mtu',str(args[0])]);applied=True
                temporary.write_text(updated);temporary.chmod(0o600);temporary.replace(WG_CONFIG)
                audit('WireGuard MTU updated');return True
            except Exception as error:
                try:
                    temporary.write_text(original);temporary.chmod(0o600);temporary.replace(WG_CONFIG)
                    if applied:command(['ip','link','set','dev','sorna0','mtu',str(previous)])
                except Exception as recovery:raise ValueError('WireGuard MTU change failed and recovery is incomplete: '+str(recovery)) from error
                raise
            finally:temporary.unlink(missing_ok=True)
        if method=='getWireguardConfig':return wireguard_inventory(settings,current_client_profiles(settings,clients))
        if method in ['setWireguardPeerEnabled','deleteWireguardPeer','updateWireguardPeer']:
            deleting=method=='deleteWireguardPeer';editing=method=='updateWireguardPeer'
            if (deleting and (len(args)!=2 or not isinstance(args[1],str))) or (not deleting and (len(args)!=3 or not isinstance(args[2],str) or (not editing and type(args[1]) is not bool))):raise ValueError('Peer ID, requested change and current revision are required')
            if not isinstance(args[0],str):raise ValueError('Peer ID is required')
            found=next((row for row in clients if row['id']==args[0] and row.get('wgPublicKey')),None)
            if not found:raise ValueError('Installed WireGuard peer not found')
            if not hmac.compare_digest(client_revision(found),args[1] if deleting else args[2]):raise ValueError('Peer changed concurrently; refresh before retrying')
            if not deleting and not editing and args[1] and (found['status']!='ACTIVE' or (found.get('expiresAt') and datetime.datetime.fromisoformat(found['expiresAt'].replace('Z','+00:00'))<=datetime.datetime.now(datetime.timezone.utc))):raise ValueError('Inactive or expired account cannot enable its WireGuard peer')
            previous=json.loads(json.dumps(clients));old_client=json.loads(json.dumps(found))
            if editing:
                changes=args[1]
                if not isinstance(changes,dict) or not changes or set(changes)-{'name','allowedIps','keepalive','clientMtu','rotateKeys','usePresharedKey'}:raise ValueError('Unsupported WireGuard peer fields')
                if 'name' in changes:
                    if not isinstance(changes['name'],str) or not changes['name'].strip() or len(changes['name'])>80:raise ValueError('Invalid peer name')
                    found['name']=changes['name'].strip()
                if 'allowedIps' in changes:
                    try:address=ipaddress.ip_network(changes['allowedIps'],strict=True)
                    except (ValueError,TypeError):raise ValueError('Peer address must be an IPv4 /32')
                    if address.version!=4 or address.prefixlen!=32 or not address.subnet_of(ipaddress.ip_network('10.77.0.0/24')) or int(str(address.network_address).split('.')[-1]) not in range(2,255):raise ValueError('Peer address is outside the managed subnet')
                    if any(row['id']!=found['id'] and row.get('wgAllowedIps')==str(address) for row in clients):raise ValueError('Peer address is already assigned')
                    found['wgAllowedIps']=str(address)
                for field,key,low,high in [('keepalive','wgPersistentKeepalive',0,65535),('clientMtu','wgClientMtu',1280,9000)]:
                    if field in changes:
                        if type(changes[field]) is not int or not low<=changes[field]<=high:raise ValueError('Invalid peer '+field)
                        found[key]=changes[field]
                for field in ['rotateKeys','usePresharedKey']:
                    if field in changes and type(changes[field]) is not bool:raise ValueError('Invalid peer key option')
                if changes.get('rotateKeys'):
                    private=command(['wg','genkey']);found['wgPrivateKey']=private;found['wgPublicKey']=command(['wg','pubkey'],private+'\n')
                    if found.get('wgPresharedKey'):found['wgPresharedKey']=command(['wg','genpsk'])
                if changes.get('usePresharedKey') is False:found['wgPresharedKey']=''
                elif changes.get('usePresharedKey') is True and not found.get('wgPresharedKey'):found['wgPresharedKey']=command(['wg','genpsk'])
            elif deleting:
                for key in list(found):
                    if key.startswith('wg') or key=='wireguardConfig':found.pop(key)
                for key in ['protocols','protocolIds']:found[key]=[protocol for protocol in found.get(key,[]) if protocol!='wireguard']
                if not found['protocolIds']:found['status']='DISABLED'
            else:found['wgEnabled']=args[1]
            found['lastOperationId']=secrets.token_hex(16)
            record={'phase':'prepared','clientId':found['id'],'oldClient':old_client,'newClient':json.loads(json.dumps(found))}
            save('wireguard-peer-change.json',record)
            try:
                apply_wireguard_clients(clients);save('clients.json',clients)
                save('wireguard-peer-change.json',dict(record,phase='committed'))
                (ROOT/'wireguard-peer-change.json').unlink()
                audit(('WireGuard peer removed ' if deleting else 'WireGuard peer state updated ')+found['id']);return True
            except Exception as failure:
                if load('wireguard-peer-change.json',{}).get('phase')=='committed':raise ValueError('WireGuard peer change committed; recovery cleanup remains pending') from failure
                try:
                    apply_wireguard_clients(previous);save('clients.json',previous)
                    (ROOT/'wireguard-peer-change.json').unlink(missing_ok=True)
                except Exception as recovery:raise ValueError('WireGuard peer change failed; rollback incomplete: '+str(recovery)) from failure
                raise
        if method=='rotateWireguardServerKey':
            if args:raise ValueError('Server key rotation takes no arguments')
            if 'wireguard' not in settings.get('selectedProtocolIds',[]):raise ValueError('WireGuard is not installed')
            original=WG_CONFIG.read_text();key_file=ROOT/'wireguard-private.key';old_key=key_file.read_text()
            matches=re.findall(r'^PrivateKey[ \t]*=[ \t]*(\S+)[ \t]*$',original,re.MULTILINE)
            if len(matches)!=1 or matches[0]!=old_key.strip():raise ValueError('Installed WireGuard key state is inconsistent')
            private=command(['wg','genkey']);public=command(['wg','pubkey'],private+'\n')
            if not re.fullmatch(r'[A-Za-z0-9+/]{43}=',private) or not re.fullmatch(r'[A-Za-z0-9+/]{43}=',public):raise ValueError('WireGuard returned invalid keys')
            enabled='wireguard' not in settings.get('disabledProtocolIds',[])
            def replace(path,text):
                temporary=path.with_suffix('.rotation.tmp')
                try:
                    with open(temporary,'w') as stream:
                        os.chmod(temporary,0o600);stream.write(text);stream.flush();os.fsync(stream.fileno())
                    temporary.replace(path)
                    if os.name!='nt':
                        directory=os.open(str(path.parent),os.O_RDONLY)
                        try:os.fsync(directory)
                        finally:os.close(directory)
                finally:temporary.unlink(missing_ok=True)
            changed=False
            new_config=re.sub(r'^PrivateKey[ \t]*=[ \t]*\S+[ \t]*$',lambda _:f'PrivateKey = {private}',original,flags=re.MULTILINE)
            rotation={'phase':'prepared','oldKey':old_key,'newKey':private+'\n','oldConfig':original,'newConfig':new_config}
            try:
                if enabled:command(['systemctl','is-active','--quiet','wg-quick@sorna0'])
                save('wireguard-rotation.json',rotation)
                replace(key_file,private+'\n');changed=True
                replace(WG_CONFIG,new_config)
                if enabled:
                    command(['wg','set','sorna0','private-key',str(key_file)])
                    if command(['wg','show','sorna0','public-key'])!=public:raise ValueError('Running WireGuard key readback did not match')
                save('wireguard-rotation.json',dict(rotation,phase='committed'))
                (ROOT/'wireguard-rotation.json').unlink()
                audit('WireGuard server key rotated; clients must download updated profiles')
                return True
            except Exception as error:
                durable=load('wireguard-rotation.json',{})
                if durable.get('phase')=='committed':raise ValueError('WireGuard key rotation committed; recovery cleanup remains pending') from error
                if changed:
                    try:
                        replace(key_file,old_key);replace(WG_CONFIG,original)
                        if enabled:command(['wg','set','sorna0','private-key',str(key_file)])
                        (ROOT/'wireguard-rotation.json').unlink(missing_ok=True)
                    except Exception as recovery:raise ValueError('WireGuard rotation failed; rollback incomplete: '+str(recovery)) from error
                raise
        if method=='getXrayInbounds':
            cfg=load('xray.json',{})
            disabled=load('disabled-inbounds.json',[])
            running=subprocess.run(['systemctl','is-active','--quiet','sorna-xray'],capture_output=True).returncode==0
            revision=xray_inbound_revision()
            result=[]
            for inbound in cfg.get('inbounds',[])+disabled:
                custom=settings.get('customXrayInbounds',{}).get(inbound['tag'])
                row={'configRevision':revision,'config':inbound,'source':'custom' if custom is not None else 'builtin','remark':custom.get('remark',inbound['tag']) if custom is not None else inbound['tag'],'tunnelId':settings.get('xrayInboundTunnels',{}).get(inbound['tag'],''),'enabled':inbound['tag'] not in settings.get('disabledProtocolIds',[]),'running':running,'serverName':settings.get('name','Main server')}
                row['serverId']=settings.get('nodeId','main')
                private=inbound.get('streamSettings',{}).get('realitySettings',{}).get('privateKey')
                if private:
                    output=command(['/usr/local/bin/xray','x25519','-i',private])
                    row['realityPublicKey']=next((line.split(':',1)[1].strip() for line in output.splitlines() if line.lower().startswith(('public','password'))),'')
                    if not row['realityPublicKey']:raise ValueError('Cannot read installed REALITY public key')
                result.append(row)
            return result
        if method=='getLogs':return sorted(load('logs.json',[])+journal_logs(settings),key=lambda row:row.get('timestamp',''),reverse=True)[:1000]
        if method=='clearLogs':
            if args:raise ValueError('Log clearing takes no arguments')
            previous=load('logs.json',[])
            try:
                save('logs.json',[]);audit('Panel audit log cleared by authenticated administrator')
            except Exception:
                save('logs.json',previous);raise
            return sorted(load('logs.json',[])+journal_logs(settings),key=lambda row:row.get('timestamp',''),reverse=True)[:1000]
        if method=='getCountryProfiles':
            if args:raise ValueError('Country inventory takes no arguments')
            return country_profiles()
        if method=='updateCountryProfile':
            if len(args)!=2 or args[0] not in ['profile-ir','profile-cn','profile-ru','profile-full-vpn']:raise ValueError('Invalid country profile')
            changes=args[1]
            if not isinstance(changes,dict) or not changes or set(changes)-{'mode','dnsMode'}:raise ValueError('Invalid country profile changes')
            if 'mode' in changes and changes['mode'] not in ['direct','vpn','block']:raise ValueError('Invalid country route mode')
            if 'dnsMode' in changes and changes['dnsMode'] not in ['split','remote','local']:raise ValueError('Invalid country DNS mode')
            code='all' if args[0]=='profile-full-vpn' else args[0][-2:]
            if code=='all' and changes.get('dnsMode','remote')!='remote':raise ValueError('Global profile uses global DNS; choose regional DNS on a country profile')
            cfg=load('xray.json')
            if not cfg:raise ValueError('Xray is not installed')
            original=json.loads(json.dumps(cfg));old_state=load('country-routing.json',{});old_routing=load('routing-state.json')
            state=json.loads(json.dumps(old_state));state[code]=dict(state.get(code,{'mode':'vpn','dnsMode':'remote'}),**changes)
            routing=cfg.setdefault('routing',{});rules=[row for row in routing.get('rules',[]) if not str(row.get('ruleTag','')).startswith('sorna-country-')]
            catchall=[row for row in rules if row.get('ruleTag')=='sorna-default']
            routing['rules']=[row for row in rules if row.get('ruleTag')!='sorna-default']+country_rules(state,cfg)+catchall
            routing['domainStrategy']='IPIfNonMatch';configure_country_dns(cfg,state,settings)
            new_routing=dict(old_routing,routing=routing) if old_routing and old_routing.get('routing')==original.get('routing') else old_routing
            record={'phase':'prepared','old':{'xray.json':original,'country-routing.json':old_state,'routing-state.json':old_routing},'new':{'xray.json':cfg,'country-routing.json':state,'routing-state.json':new_routing}}
            candidate=ROOT/'country-routing-candidate.json';candidate.write_text(json.dumps(cfg));candidate.chmod(0o600)
            changed=False
            try:
                command(['/usr/local/bin/xray','run','-test','-config',str(candidate)])
                save('country-routing-change.json',record);changed=True
                save('xray.json',cfg)
                command(['systemctl','restart','sorna-xray']);command(['systemctl','is-active','--quiet','sorna-xray'])
                save('country-routing.json',state)
                save('routing-state.json',new_routing)
                save('country-routing-change.json',dict(record,phase='committed'))
                (ROOT/'country-routing-change.json').unlink()
                audit('Country routing profile applied '+code.upper())
            except Exception as failure:
                if changed:
                    try:
                        committed=load('country-routing-change.json',{}).get('phase')=='committed'
                        recover_country_routing()
                        if committed:return country_profiles()
                    except Exception as recovery:raise ValueError('Country route update failed; recovery incomplete') from recovery
                raise failure
            finally:candidate.unlink(missing_ok=True)
            return country_profiles()
        if method=='applyRoutingRules':
            if not 1<=len(args)<=3:raise ValueError('Routing rules and optional outbound/balancer definitions are required')
            rows=args[0];cfg=load('xray.json')
            if not cfg:raise ValueError('Xray is not installed')
            if not isinstance(rows,list) or len(rows)>500:raise ValueError('Invalid routing rule list')
            if any(not isinstance(row,dict) or 'priority' in row and (type(row['priority']) is not int or row['priority']<1) for row in rows):raise ValueError('Invalid routing priority')
            rows=[row for _,row in sorted(enumerate(rows),key=lambda item:item[1].get('priority',item[0]+1))]
            previous=json.loads(json.dumps(cfg))
            definitions=args[1] if len(args)>1 else None
            if definitions is not None:
                if not isinstance(definitions,list) or not definitions or len(definitions)>100:raise ValueError('Invalid outbound list')
                outbounds=[];seen=set()
                for definition in definitions:
                    tag=definition.get('tag');protocol=definition.get('protocol')
                    if not isinstance(tag,str) or not re.fullmatch(r'[a-zA-Z0-9_.-]{1,64}',tag) or tag in seen or tag==((cfg.get('api') or {}).get('tag')):raise ValueError('Invalid, reserved or duplicate outbound tag')
                    seen.add(tag)
                    if protocol not in ['freedom','blackhole','vless','vmess','trojan','shadowsocks','wireguard','socks','http']:raise ValueError('Unsupported Xray outbound protocol')
                    if type(definition.get('enabled')) is not bool:raise ValueError('Invalid outbound state')
                    options=definition.get('settings') or {}
                    if not isinstance(options,dict):raise ValueError('Invalid outbound settings')
                    options=json.loads(json.dumps(options))
                    address=definition.get('serverAddress');port=definition.get('serverPort')
                    if address:
                        if not isinstance(address,str) or len(address)>253 or any(c.isspace() for c in address) or type(port) is not int or not 1<=port<=65535:raise ValueError('Invalid outbound endpoint')
                        key='vnext' if protocol in ['vless','vmess'] else 'servers'
                        servers=options.get(key) or []
                        if not servers and protocol in ['socks','http']:servers=[{}]
                        if not servers:raise ValueError('Outbound authentication settings must be supplied in imported JSON')
                        servers[0].update({'address':address,'port':port});options[key]=servers
                    outbound={'tag':tag,'protocol':protocol,'settings':options}
                    if definition.get('streamSettings') is not None:
                        if not isinstance(definition['streamSettings'],dict):raise ValueError('Invalid transport settings')
                        outbound['streamSettings']=definition['streamSettings']
                    if definition['enabled']:outbounds.append(outbound)
                if not outbounds:raise ValueError('At least one enabled outbound is required')
                cfg['outbounds']=outbounds
            tags={o['tag'] for o in cfg.get('outbounds',[]) if 'tag' in o};compiled=[];ids=set()
            balancer_definitions=args[2] if len(args)>2 else None
            if balancer_definitions is not None:
                if not isinstance(balancer_definitions,list) or len(balancer_definitions)>100:raise ValueError('Invalid balancer list')
                balancers=[];seen=set();observed=set();needs_burst=False
                for definition in balancer_definitions:
                    tag=definition.get('tag');strategy=definition.get('strategy');selectors=definition.get('selector',[])
                    if not isinstance(tag,str) or not re.fullmatch(r'[a-zA-Z0-9_.-]{1,64}',tag) or tag in seen or strategy not in ['random','roundRobin','leastPing','leastLoad'] or type(definition.get('enabled')) is not bool:raise ValueError('Invalid balancer definition')
                    seen.add(tag)
                    if not isinstance(selectors,list) or not selectors or any(not isinstance(s,str) or not s or '*' in s[:-1] for s in selectors):raise ValueError('Invalid balancer selectors')
                    prefixes=[s[:-1] if s.endswith('*') else s for s in selectors]
                    members={t for t in tags if any(t.startswith(p) for p in prefixes)}
                    if not members:raise ValueError('Balancer has no enabled outbound members')
                    fallback=definition.get('fallbackTag')
                    if fallback and fallback not in tags:raise ValueError('Balancer fallback is not installed')
                    balancer={'tag':tag,'selector':prefixes,'strategy':{'type':strategy}}
                    if fallback:balancer['fallbackTag']=fallback
                    if definition['enabled']:
                        balancers.append(balancer)
                        if strategy=='leastLoad':needs_burst=True
                        if strategy in ['leastPing','leastLoad'] or fallback:observed.update(members)
                cfg.setdefault('routing',{})['balancers']=balancers
                if observed:
                    if needs_burst or cfg.get('burstObservatory'):
                        normal=cfg.pop('observatory',{})
                        observation=cfg.get('burstObservatory') or {'pingConfig':{'destination':normal.get('probeURL') or normal.get('probeUrl') or 'https://www.google.com/generate_204','interval':normal.get('probeInterval') or '1m','timeout':'5s','sampling':2}}
                        observation['subjectSelector']=sorted(set(observation.get('subjectSelector',[]))|set(normal.get('subjectSelector',[]))|observed)
                        cfg['burstObservatory']=observation
                    else:
                        observation=cfg.get('observatory') or {'probeURL':'https://www.google.com/generate_204','probeInterval':'60s','enableConcurrency':True}
                        observation['subjectSelector']=sorted(set(observation.get('subjectSelector',[]))|observed);cfg['observatory']=observation
            balancer_tags={b['tag'] for b in (cfg.get('routing') or {}).get('balancers',[])}
            fields={'domains':'domain','ips':'ip','sourceIps':'source','inboundTags':'inboundTag','protocols':'protocol','users':'user','clientIds':'user','port':'port','sourcePort':'sourcePort','network':'network'}
            for row in rows:
                if not isinstance(row,dict) or not isinstance(row.get('id'),str) or row['id'] in ids or type(row.get('enabled')) is not bool:raise ValueError('Invalid rule identity/state')
                ids.add(row['id']);conditions=row.get('conditions') or {}
                if not isinstance(conditions,dict) or set(conditions)-set(fields):raise ValueError('Unsupported routing condition')
                rule={'type':'field'}
                for field,value in conditions.items():
                    if field in ['port','sourcePort','network']:
                        if not isinstance(value,str) or not value or len(value)>256:raise ValueError('Invalid routing condition')
                    elif not isinstance(value,list) or not value or len(value)>1000 or any(not isinstance(v,str) or not v or len(v)>512 for v in value):raise ValueError('Invalid routing condition list')
                    if field=='domains':
                        value=['regexp:'+re.escape(v[7:])+'$' if v.startswith('suffix:') else 'full:'+v[6:] if v.startswith('exact:') else v for v in value]
                    if field=='network' and value=='any':value='tcp,udp'
                    if field=='clientIds':
                        installed={client['id'] for client in load('clients.json',[])}
                        if any(identifier not in installed for identifier in value):raise ValueError('Routing client is not installed on this node')
                    if field in ['users','clientIds']:rule['user']=list(dict.fromkeys(rule.get('user',[])+value))
                    else:rule[fields[field]]=value
                if len(rule)==1:raise ValueError('Routing rule requires match conditions')
                action=row.get('action');target='direct' if action=='DIRECT' else 'block' if action=='BLOCK' else row.get('targetOutboundTag') if action=='OUTBOUND' else None
                if action=='INHERIT':continue
                if action=='VPN':target=cfg['outbounds'][0]['tag']
                if action in ['TUNNEL','EXIT SERVER']:
                    field='targetTunnelId' if action=='TUNNEL' else 'targetServerId'
                    identifier=row.get(field)
                    available=definitions if definitions is not None else (load('outbound-state.json',{}) or {}).get('definitions',[])
                    matches=[outbound['tag'] for outbound in available or [] if outbound.get('enabled') and outbound.get(field)==identifier and outbound.get('tag') in tags and outbound.get('protocol') not in ['freedom','blackhole']]
                    if not identifier or len(matches)!=1:raise ValueError('Select exactly one authenticated installed outbound for the chosen '+action.lower())
                    if action=='EXIT SERVER' and identifier==settings.get('nodeId','main'):raise ValueError('Routing to this same server would create a loop')
                    if action=='TUNNEL':
                        tunnel=next((item for item in cluster_tunnel_inventory() if item['id']==identifier),None)
                        if not tunnel or tunnel['status']!='healthy':raise ValueError('Selected tunnel is unavailable')
                        if tunnel['exitServerId']==settings.get('nodeId','main'):raise ValueError('This tunnel returns to this server; outbound routing would create a loop')
                    target=matches[0]
                if action=='BALANCER':
                    target=row.get('targetBalancerTag')
                    if target not in balancer_tags:raise ValueError('Routing action requires an enabled balancer')
                    rule['balancerTag']=target
                else:
                    if target not in tags:raise ValueError('Routing action requires an installed outbound')
                    rule['outboundTag']=target
                if row['enabled']:compiled.append(rule)
            old_state=load('routing-state.json');old_outbounds=load('outbound-state.json')
            default=next((row for row in (previous.get('routing') or {}).get('rules',[]) if row.get('ruleTag')=='sorna-default'),{})
            if (default.get('outboundTag') in tags and not default.get('balancerTag')) or (default.get('balancerTag') in balancer_tags and not default.get('outboundTag')):
                default={key:value for key,value in default.items() if key in ['outboundTag','balancerTag']}
            else:default={'outboundTag':cfg['outbounds'][0]['tag']}
            default={'type':'field','network':'tcp,udp',**default,'ruleTag':'sorna-default'}
            cfg.setdefault('routing',{})['rules']=[default]
            cfg['routing']['rules']=compiled+country_rules(load('country-routing.json',{}),cfg)+[default]
            candidate=ROOT/'routing-candidate.json';candidate.write_text(json.dumps(cfg));candidate.chmod(0o600)
            changed=False
            try:
                command(['/usr/local/bin/xray','run','-test','-config',str(candidate)])
                new_state={'routing':cfg['routing'],'rows':rows,'balancerDefinitions':balancer_definitions}
                new_outbounds={'outbounds':cfg['outbounds'],'definitions':definitions} if definitions is not None else old_outbounds
                record={'phase':'prepared','old':{'xray.json':previous,'routing-state.json':old_state,'outbound-state.json':old_outbounds},'new':{'xray.json':cfg,'routing-state.json':new_state,'outbound-state.json':new_outbounds}}
                save('routing-change.json',record)
                changed=True
                candidate.replace(ROOT/'xray.json')
                command(['systemctl','restart','sorna-xray']);command(['systemctl','is-active','--quiet','sorna-xray'])
                save('routing-state.json',new_state)
                if definitions is not None:save('outbound-state.json',new_outbounds)
                save('routing-change.json',dict(record,phase='committed'))
                (ROOT/'routing-change.json').unlink()
                audit('Routing rules applied')
            except Exception as error:
                if not changed:raise
                recovery=[]
                try:save('routing-change.json',dict(record,phase='prepared'))
                except Exception as restore_error:recovery.append('journal: '+str(restore_error))
                try:save('xray.json',previous);save('routing-state.json',old_state);save('outbound-state.json',old_outbounds)
                except Exception as restore_error:recovery.append('configuration: '+str(restore_error))
                try:command(['systemctl','restart','sorna-xray']);command(['systemctl','is-active','--quiet','sorna-xray'])
                except Exception as restore_error:recovery.append('service: '+str(restore_error))
                if recovery:raise ValueError(str(error)+'; recovery incomplete: '+'; '.join(recovery)) from error
                (ROOT/'routing-change.json').unlink(missing_ok=True)
                raise
            finally:candidate.unlink(missing_ok=True)
            return {'success':True,'appliedCount':len(compiled),'message':'Xray routing configuration validated and applied.'}
        if method=='getRoutingState':
            cfg=load('xray.json',{})
            managed=load('outbound-state.json')
            definitions=managed['definitions'] if managed and managed.get('outbounds')==cfg.get('outbounds') else None
            routing_state=load('routing-state.json')
            balancer_definitions=routing_state.get('balancerDefinitions') if routing_state and routing_state.get('routing')==cfg.get('routing') else None
            return {'outbounds':cfg.get('outbounds',[]),'outboundDefinitions':definitions,'balancers':(cfg.get('routing') or {}).get('balancers',[]),'balancerDefinitions':balancer_definitions}
        if method=='getRoutes':
            cfg=load('xray.json',{});rules=(cfg.get('routing') or {}).get('rules',[])
            managed=load('routing-state.json')
            if managed and managed.get('routing')==cfg.get('routing'):return managed['rows']
            result=[]
            fields={'domain':'domains','ip':'ips','source':'sourceIps','inboundTag':'inboundTags','protocol':'protocols','user':'users','port':'port','sourcePort':'sourcePort','network':'network'}
            for index,rule in enumerate(rules):
                if str(rule.get('ruleTag','')).startswith('sorna-country-') or rule.get('ruleTag')=='sorna-default':continue
                target=rule.get('outboundTag','')
                action='DIRECT' if target=='direct' else 'BLOCK' if target=='block' else 'BALANCER' if rule.get('balancerTag') else 'OUTBOUND'
                result.append({'id':'installed-route-'+str(index),'priority':index+1,'name':'Installed Xray rule '+str(index+1),'enabled':True,'status':'active','action':action,'targetOutboundTag':target,'targetBalancerTag':rule.get('balancerTag'),'conditions':{mapped:rule[key] for key,mapped in fields.items() if key in rule},'description':'Read from installed Xray configuration; counters unavailable'})
            return result
        if method=='issueUserDomainCert':
            if len(args)!=1:raise ValueError('Certificate request is required')
            return issue_certificate(args[0],settings)
        if method=='validateCertDns':
            if not args:raise ValueError('Certificate domain is required')
            return certificate_dns(args[0],settings)
        if method=='getCertificates':return certificates(settings)
        if method=='renewCertificate':
            if settings.get('certificateManagedBy')=='main':raise ValueError('This node receives certificate renewals from the main server')
            current=certificates(settings)
            if not current or not args or args[0]!=current[0]['id'] or current[0]['status']=='Missing':raise ValueError('Certificate not found')
            options=['--force-renewal'] if current[0]['renewalState']=='manual' else []
            command(['certbot','renew','--cert-name',current[0]['domain'],'--non-interactive',*options])
            updated=certificates(settings)[0]
            if updated['status'] not in ['Healthy','Expiring']:raise ValueError('Certificate remains invalid after renewal')
            audit('Certificate renewal checked '+current[0]['domain']);return True
        if method=='toggleCertAutoRenew':
            if not args or args[0]!=settings.get('domain'):raise ValueError('Certificate not found')
            path=renewal_file(args[0]);original=path.read_text();updated=renewal_policy(original,not renewal_policy(original))
            backup=ROOT/'certificate-renewal-backup.conf';backup.write_text(original);backup.chmod(0o600)
            temporary=path.with_suffix('.sorna.tmp')
            try:
                temporary.write_text(updated);temporary.chmod(0o600);temporary.replace(path)
                audit('Certificate automatic renewal policy updated')
            except Exception:
                temporary.write_text(original);temporary.chmod(0o600);temporary.replace(path);raise
            finally:temporary.unlink(missing_ok=True)
            return True
        if method=='getLocalServerInventory':
            import shutil
            disk=shutil.disk_usage('/')
            mem=dict(line.split(':',1) for line in pathlib.Path('/proc/meminfo').read_text().splitlines())
            total=int(mem['MemTotal'].split()[0]);available=int(mem['MemAvailable'].split()[0])
            checks=service_health(settings)
            healthy=all(checks.values())
            listeners=[]
            active_tcp={line.split()[3].rsplit(':',1)[-1] for line in command(['ss','-H','-lnt']).splitlines() if len(line.split())>3}
            active_udp={line.split()[3].rsplit(':',1)[-1] for line in command(['ss','-H','-lun']).splitlines() if len(line.split())>3}
            for protocol in settings.get('selectedProtocolIds',[]):
                port=settings.get('ports',{}).get(protocol)
                transport='udp' if protocol in ['wireguard','hysteria2'] else 'tcp'
                listeners.append({'protocol':protocol,'port':port,'transport':transport,'listening':str(port) in (active_udp if transport=='udp' else active_tcp) and protocol not in settings.get('disabledProtocolIds',[])})
            telemetry={'kernelVersion':pathlib.Path('/proc/sys/kernel/osrelease').read_text().strip(),'inboundListeners':listeners,'latencyAvailable':False,'activeClientsAvailable':False}
            return [{'id':settings.get('nodeId','main'),'name':settings.get('name','Main server'),'ip':settings.get('host',''),'country':settings.get('location',''),'countryCode':settings.get('countryCode','UN'),'city':'','role':settings.get('nodeRole','MAIN'),'ssh':{'username':'','authMethod':'private_key','port':settings.get('managementSshPort',22)},'status':'healthy' if healthy else 'degraded','serviceHealth':checks,'latencyMs':0,'uptime':command(['uptime','-p']),'ramUsage':round((total-available)/total*100,1),'diskUsage':round(disk.used/disk.total*100,1),**cpu_metrics(),**network_rates(),'activeClients':0,'protocolsCount':sum(row['listening'] for row in listeners),'isExitEligible':settings.get('relayOnly') is not True,'version':'Sorna agent 0.1','lastSeen':datetime.datetime.now(datetime.timezone.utc).isoformat(),**telemetry}]
        if method=='getHysteriaTunnel':return settings.get('hysteriaTunnelId','')
        if method=='setHysteriaTunnel':
            if len(args)!=1 or not isinstance(args[0],str):raise ValueError('One tunnel ID is required')
            if 'hysteria2' not in settings.get('selectedProtocolIds',[]):raise ValueError('Hysteria is not installed')
            hysteria_tunnel(settings,args[0])
            save('settings.json',dict(settings,hysteriaTunnelId=args[0]))
            return True
        if method=='getProtocols':
            xray_ids=xray_protocol_ids(settings)
            return [{'id':p,'name':p,'code':p.upper(),'category':'xray' if p in xray_ids else 'other','description':'Installed service; runtime checks required','defaultPort':settings['ports'][p],'transport':'UDP' if p in ['wireguard','hysteria2'] else 'TCP / UDP' if p=='shadowsocks-2022' else 'TCP','security':'','enabled':p not in settings.get('disabledProtocolIds',[]),'requirements':[],'capabilities':[]} for p in settings.get('selectedProtocolIds',[])]
        if method=='toggleProtocol':
            if len(args) not in [1,2] or (len(args)==2 and (args[0]!='wireguard' or type(args[1]) is not bool)):raise ValueError('Invalid protocol state request')
            identifier=args[0]
            if identifier not in settings.get('selectedProtocolIds',[]):raise ValueError('Protocol is not installed')
            if identifier=='hysteria2':return set_hysteria_enabled(settings,identifier in settings.get('disabledProtocolIds',[]))
            if identifier=='wireguard':
                disabled=set(settings.get('disabledProtocolIds',[]));desired=args[1] if len(args)==2 else identifier in disabled
                old_active=subprocess.run(['systemctl','is-active','--quiet','wg-quick@sorna0'],capture_output=True,timeout=15).returncode==0
                enabled_output=subprocess.run(['systemctl','is-enabled','wg-quick@sorna0'],capture_output=True,text=True,timeout=15).stdout.strip()
                if enabled_output not in ['enabled','disabled']:raise ValueError('Unexpected WireGuard unit enablement state; inspect systemd')
                if desired:disabled.discard(identifier)
                else:disabled.add(identifier)
                updated=dict(settings,disabledProtocolIds=sorted(disabled))
                record={'phase':'prepared','oldSettings':settings,'newSettings':updated,'desired':desired,'oldActive':old_active,'oldEnabled':enabled_output=='enabled'}
                save('wireguard-service-change.json',record)
                try:
                    save('settings.json',updated)
                    command(['systemctl','enable' if desired else 'disable','--now','wg-quick@sorna0'])
                    actual=subprocess.run(['systemctl','is-active','--quiet','wg-quick@sorna0'],capture_output=True,timeout=15).returncode==0
                    if actual!=desired:raise ValueError('WireGuard service state readback mismatch')
                    audit('WireGuard service state changed')
                    save('wireguard-service-change.json',dict(record,phase='committed'))
                    (ROOT/'wireguard-service-change.json').unlink();return True
                except Exception as failure:
                    committed=load('wireguard-service-change.json',{}).get('phase')=='committed'
                    try:recover_wireguard_service_change()
                    except Exception as recovery:raise ValueError('WireGuard service change failed; recovery incomplete: '+str(recovery)) from failure
                    if committed:return True
                    raise
            if identifier=='ssh-direct':
                previous=json.loads(json.dumps(settings));disabled=set(settings.get('disabledProtocolIds',[]))
                enabling=identifier in disabled
                if enabling:disabled.remove(identifier)
                else:disabled.add(identifier)
                config=ROOT/'sshd_config';original=config.read_text()
                updated=re.sub(r'^ListenAddress\s+.*$', 'ListenAddress '+('0.0.0.0' if enabling else '127.0.0.1'),original,flags=re.MULTILINE)
                if updated==original:raise ValueError('Dedicated SSH listener configuration does not match requested state')
                candidate=ROOT/'sshd-candidate.conf';candidate.write_text(updated);candidate.chmod(0o600);changed=False
                try:
                    command(['/usr/sbin/sshd','-t','-f',str(candidate)])
                    candidate.replace(config);changed=True
                    command(['systemctl','restart','sorna-sshd']);command(['systemctl','is-active','--quiet','sorna-sshd'])
                    settings['disabledProtocolIds']=sorted(disabled);save('settings.json',settings);apply_ssh_membership(clients);audit('Dedicated direct SSH listener toggled')
                except Exception as error:
                    if not changed:raise
                    recovery=[]
                    try:config.write_text(original);config.chmod(0o600);save('settings.json',previous);apply_ssh_membership(clients)
                    except Exception as restore_error:recovery.append('configuration: '+str(restore_error))
                    try:command(['systemctl','restart','sorna-sshd']);command(['systemctl','is-active','--quiet','sorna-sshd'])
                    except Exception as restore_error:recovery.append('service: '+str(restore_error))
                    if recovery:raise ValueError(str(error)+'; recovery incomplete: '+'; '.join(recovery)) from error
                    raise
                finally:candidate.unlink(missing_ok=True)
                return True
            if identifier in ['wireguard','ssh-tls']:
                unit='wg-quick@sorna0' if identifier=='wireguard' else 'sorna-stunnel'
                previous=json.loads(json.dumps(settings));disabled=set(settings.get('disabledProtocolIds',[]))
                enabling=args[1] if len(args)==2 else identifier in disabled
                if enabling:disabled.discard(identifier)
                else:disabled.add(identifier)
                try:
                    command(['systemctl','enable' if enabling else 'disable','--now',unit])
                    if enabling:command(['systemctl','is-active','--quiet',unit])
                    settings['disabledProtocolIds']=sorted(disabled);save('settings.json',settings)
                    apply_ssh_membership(clients)
                    audit('Protocol toggled '+identifier)
                except Exception as error:
                    recovery=[]
                    try:
                        command(['systemctl','disable' if enabling else 'enable','--now',unit])
                        if not enabling:command(['systemctl','is-active','--quiet',unit])
                    except Exception as restore_error:recovery.append('service: '+str(restore_error))
                    try:save('settings.json',previous);apply_ssh_membership(clients)
                    except Exception as restore_error:recovery.append('settings: '+str(restore_error))
                    if recovery:raise ValueError(str(error)+'; recovery incomplete: '+'; '.join(recovery)) from error
                    raise
                return True
            if identifier not in ['vless-reality','vless-ws-tls','trojan-tls','shadowsocks-2022']:raise ValueError('This protocol requires service-level management; toggle is not yet supported')
            previous=json.loads(json.dumps(settings))
            disabled=set(settings.get('disabledProtocolIds',[]))
            if identifier in disabled:disabled.remove(identifier)
            else:disabled.add(identifier)
            settings['disabledProtocolIds']=sorted(disabled);save('settings.json',settings)
            try:apply_clients(clients)
            except Exception:
                save('settings.json',previous);raise
            audit('Protocol toggled '+identifier);return True
        if method=='createClient':
            if len(args)!=1 or not isinstance(args[0],dict):raise ValueError('One account request is required')
            request=args[0];web_operation=request.get('webCreationOperation')
            if web_operation is not None and any(identifier!=settings.get('nodeId','main') for identifier in request.get('assignedServerIds',[])):
                raise ValueError('Create shared multi-location accounts through the Windows manager; web account creation currently supports this server only')
            request_digest=None
            if web_operation is not None:
                if request.get('clusterOperationId') is not None or not isinstance(web_operation,str) or not re.fullmatch(r'[0-9a-f]{32}',web_operation):raise ValueError('Invalid web creation operation')
                request_digest=hashlib.sha256(json.dumps(request,sort_keys=True,separators=(',',':'),ensure_ascii=True,allow_nan=False).encode()).hexdigest()
                previous=next((row for row in clients if row.get('webCreationOperation')==web_operation),None)
                if previous:
                    if not hmac.compare_digest(previous.get('webCreationDigest',''),request_digest):raise ValueError('Creation operation was reused for a different request')
                    return selected_wireguard_profiles(settings,current_client_profiles(settings,[previous]))[0]
            # apply_clients synchronizes all installed WireGuard peers, even
            # when the new account only requests another protocol. Management
            # SSH/HTTP may be ready before the VPN interface finishes booting.
            # Reject before generating an intent or creating a Unix account.
            if 'wireguard' in settings.get('selectedProtocolIds',[]) and 'wireguard' not in settings.get('disabledProtocolIds',[]):
                try:
                    command(['systemctl','is-active','--quiet','wg-quick@sorna0'])
                    command(['wg','show','sorna0','peers'])
                except Exception as failure:
                    raise ValueError('WireGuard is not ready; no account was created. Wait for the VPN service and retry.') from failure
            client=client_model(request);next_clients=clients+[client]
            if web_operation is not None:client.update(webCreationOperation=web_operation,webCreationDigest=request_digest)
            standalone=request.get('clusterOperationId') is None
            operation=secrets.token_hex(16) if standalone else args[0].get('clusterOperationId')
            if client.get('sshUsername'):client['sshCreationOperation']=operation or secrets.token_hex(16)
            if operation is not None:
                if not isinstance(operation,str) or not re.fullmatch(r'[0-9a-f]{32}',operation):raise ValueError('Invalid creation operation ID')
                records=load('client-creations.json',{})
                if client['id'] in records or len(records)>=1000:raise ValueError('Pending creations must be resolved first')
                client['lastOperationId']=operation
                records[client['id']]={'client':json.loads(json.dumps(client)),'operationId':operation,'createdAt':time.time(),'coordinator':'standalone' if standalone else 'native'}
                save('client-creations.json',records)
            created_ssh=False;services_touched=False
            try:
                if client.get('sshUsername'):
                    username=client['sshUsername']
                    if not re.fullmatch(r'sv[a-z0-9_]{1,28}',username):raise ValueError('Invalid managed SSH account')
                    command(['useradd','-M','-s','/usr/sbin/nologin','-G','sorna-vpn','-c','sorna-operation-'+client['sshCreationOperation'],username]);created_ssh=True
                    command(['chpasswd'],username+':'+client['sshPassword']+'\n')
                services_touched=True;apply_clients(next_clients)
                save('clients.json',next_clients);audit('Client created '+client['id'])
                result=selected_wireguard_profiles(settings,current_client_profiles(settings,[client]))[0]
                if standalone:created_client_operation(client['id'],operation)
                return result
            except Exception as failure:
                incomplete=[]
                if services_touched:
                    try:apply_clients(clients)
                    except Exception:incomplete.append('service rollback')
                if created_ssh:
                    try:
                        remove_created_ssh_user(client)
                    except Exception:incomplete.append('SSH account cleanup')
                try:save('clients.json',clients)
                except Exception:incomplete.append('client state rollback')
                if incomplete:raise ValueError('Client creation failed; incomplete recovery: '+', '.join(incomplete)) from failure
                if standalone:
                    records=load('client-creations.json',{})
                    if records.get(client['id'],{}).get('operationId')==operation:
                        records.pop(client['id']);save('client-creations.json',records)
                raise
        if method in ['deleteClient','updateClient','updateClientStatus']:
            original_clients=json.loads(json.dumps(clients))
            identifier=args[0];found=next((c for c in clients if c['id']==identifier),None)
            if not found:raise ValueError('Client not found')
            guard=args[1] if method=='deleteClient' and len(args)>1 else args[2] if method!='deleteClient' and len(args)>2 else None
            if guard is not None:
                if not isinstance(guard,dict) or not isinstance(guard.get('revision'),str) or not isinstance(guard.get('operationId'),str) or not re.fullmatch(r'[0-9a-f]{32}',guard['operationId']):raise ValueError('Invalid client operation guard')
                if not hmac.compare_digest(guard['revision'],client_revision(found)):raise ValueError('Client was changed concurrently; refresh before retrying')
            if method=='deleteClient':
                if guard:
                    records=deletion_records()
                    if identifier in records or len(records)>=1000:raise ValueError('Pending deletion recovery records must be resolved first')
                    records[identifier]={'client':json.loads(json.dumps(found)),'revision':client_revision(found),'operationId':guard['operationId'],'expiresAt':time.time()+7*86400}
                    save('client-deletions.json',records)
                clients=[c for c in clients if c['id']!=identifier]
            else:
                changes=dict(args[1]) if method=='updateClient' else {'status':args[1]}
                if set(changes)-{'name','status','notes','expiresAt','protocols','trojanPassword','ssPassword','sshPassword','sshUsername','wgAllowedIps','wgRotateKeys','wgTunnelId','trafficLimitGb','maxDevices','maxSessions'}:raise ValueError('Unsupported account update fields')
                if 'protocols' in changes:
                    requested=changes['protocols'];aliases={'VLESS-REALITY':'vless-reality','VLESS-WS-TLS':'vless-ws-tls','TROJAN-TLS':'trojan-tls','SHADOWSOCKS-2022':'shadowsocks-2022','HYSTERIA2':'hysteria2','WIREGUARD':'wireguard','SSH':'ssh-direct','SSH-DIRECT':'ssh-direct','SSH-TLS':'ssh-tls'}
                    validate_client_protocol_selection(requested)
                    wanted=list(dict.fromkeys(aliases.get(protocol.upper(),protocol) for protocol in requested))
                    if any(protocol not in settings.get('selectedProtocolIds',[]) for protocol in wanted):raise ValueError('Account requests an uninstalled protocol')
                    validated_traffic_limit({'trafficLimitGb':changes.get('trafficLimitGb',found.get('trafficLimitGb',0)),'assignedServerIds':found.get('assignedServerIds')},wanted)
                    xray_ids=xray_protocol_ids(settings,accounting=True)
                    old_other=set(found.get('protocolIds',[]))-xray_ids
                    new_other=set(wanted)-xray_ids
                    old_ssh={protocol for protocol in old_other if protocol in ('ssh-direct','ssh-tls')};new_ssh={protocol for protocol in new_other if protocol in ('ssh-direct','ssh-tls')}
                    if old_ssh!=new_ssh:
                        if not guard:raise ValueError('SSH membership changes require a guarded account transition')
                        if old_ssh and new_ssh:
                            transport='tls' if new_ssh=={'ssh-tls'} else 'tcp'
                            changes.update({'sshTransport':transport,'sshSni':settings.get('domain','') if transport=='tls' else '', 'sshPort':settings['ports'].get('ssh-tls' if transport=='tls' else 'ssh-direct',2222)})
                        elif old_ssh:changes.update({key:None for key in found if key.startswith('ssh')})
                        else:
                            generated=client_model({'name':found['name'],'protocols':sorted(new_ssh)})
                            changes.update({key:value for key,value in generated.items() if key.startswith('ssh')})
                            changes['sshCreationOperation']=guard['operationId']
                    if 'wireguard' in new_other and 'wireguard' not in old_other:
                        generated=client_model({'name':found['name'],'protocols':['wireguard'],**({'wgAllowedIps':changes['wgAllowedIps']} if changes.get('wgAllowedIps') else {})})
                        changes.update({key:value for key,value in generated.items() if key.startswith('wg') or key=='wireguardConfig'})
                    elif 'wireguard' in old_other and 'wireguard' not in new_other:
                        changes.update({key:None for key in found if key.startswith('wg') or key=='wireguardConfig'})
                    changes['protocols']=wanted;changes['protocolIds']=wanted
                if method=='updateClient' and 'sshUsername' in args[1]:
                    username=changes.get('sshUsername')
                    if not found.get('sshUsername') or not any(protocol in ['ssh-direct','ssh-tls'] for protocol in changes.get('protocolIds',found.get('protocolIds',[]))):raise ValueError('Username migration requires an existing retained SSH account')
                    if not isinstance(username,str) or not re.fullmatch(r'sv[a-z0-9_]{1,28}',username):raise ValueError('Invalid managed SSH username')
                    if username!=found['sshUsername']:
                        if not guard:raise ValueError('SSH username migration requires a guarded account transition')
                        existing=subprocess.run(['getent','passwd',username],capture_output=True,timeout=10)
                        if existing.returncode==0:raise ValueError('SSH username is already assigned on this node')
                        if existing.returncode!=2:raise ValueError('SSH username availability could not be verified')
                        if any(row['id']!=identifier and row.get('sshUsername')==username for row in clients):raise ValueError('SSH username is already assigned to another account')
                        verify_managed_ssh_identity(found)
                        changes['sshCreationOperation']=guard['operationId']
                if 'sshPassword' in changes and changes['sshPassword'] is not None:
                    password=changes['sshPassword']
                    if not changes.get('sshUsername',found.get('sshUsername')):raise ValueError('Account has no installed managed SSH user')
                    if not isinstance(password,str) or not 12<=len(password)<=256 or any(ord(character)<32 or ord(character)==127 for character in password):raise ValueError('SSH password must contain 12–256 characters without control characters')
                if 'trojanPassword' in changes:
                    password=changes['trojanPassword']
                    validate_shared_protocol_password(password,changes.get('protocolIds',found.get('protocolIds',[])))
                if 'ssPassword' in changes:
                    if 'shadowsocks-2022' not in changes.get('protocolIds',found.get('protocolIds',[])):raise ValueError('Account has no installed Shadowsocks protocol')
                    installed=load('xray.json',{}).get('inbounds',[])+load('disabled-inbounds.json',[])
                    inbound=next((row for row in installed if row.get('tag')=='shadowsocks-2022'),None)
                    if not inbound:raise ValueError('Installed Shadowsocks listener is unavailable')
                    shadowsocks_account(inbound,dict(found,ssPassword=changes['ssPassword']))
                if 'expiresAt' in changes:
                    expiry=changes['expiresAt']
                    if not isinstance(expiry,str) or len(expiry)>64:raise ValueError('Invalid expiration timestamp')
                    if expiry:
                        try:parsed=datetime.datetime.fromisoformat(expiry.replace('Z','+00:00'))
                        except ValueError:raise ValueError('Invalid expiration timestamp')
                        if parsed.tzinfo is None or parsed.utcoffset()!=datetime.timedelta(0) or parsed<=datetime.datetime.now(datetime.timezone.utc):raise ValueError('Expiration must be a future UTC timestamp')
                        changes['expiresAt']=parsed.isoformat().replace('+00:00','Z')
                if 'wgAllowedIps' in changes and changes['wgAllowedIps'] is None and 'wireguard' in changes.get('protocolIds',found.get('protocolIds',[])):raise ValueError('A managed peer address cannot be empty')
                if changes.get('wgAllowedIps') is not None:
                    if not changes.get('wgPublicKey',found.get('wgPublicKey')):raise ValueError('Account has no installed WireGuard peer')
                    try:address=ipaddress.ip_network(changes['wgAllowedIps'],strict=True)
                    except (ValueError,TypeError):raise ValueError('Peer address must be a single IPv4 /32')
                    if address.version!=4 or address.prefixlen!=32 or not address.subnet_of(ipaddress.ip_network('10.77.0.0/24')) or int(str(address.network_address).split('.')[-1]) not in range(2,255):raise ValueError('Peer address is outside the managed subnet')
                    if any(row['id']!=identifier and row.get('wgAllowedIps')==str(address) for row in clients):raise ValueError('Peer address is already assigned')
                    changes['wgAllowedIps']=str(address)
                if 'wgTunnelId' in changes:
                    if 'wireguard' not in changes.get('protocolIds',found.get('protocolIds',[])) and changes['wgTunnelId']:raise ValueError('A tunnel route requires WireGuard')
                    if changes['wgTunnelId'] is not None or 'wireguard' in changes.get('protocolIds',found.get('protocolIds',[])):validated_wireguard_tunnel(changes['wgTunnelId'],settings,bool(guard))
                rotate=changes.pop('wgRotateKeys',False)
                if type(rotate) is not bool:raise ValueError('Invalid WireGuard key rotation request')
                if rotate:
                    if not found.get('wgPublicKey'):raise ValueError('Account has no installed WireGuard peer')
                    private=command(['wg','genkey']);changes.update(wgPrivateKey=private,wgPublicKey=command(['wg','pubkey'],private+'\n'))
                    if found.get('wgPresharedKey'):changes['wgPresharedKey']=command(['wg','genpsk'])
                if 'trafficLimitGb' in changes:
                    changes['trafficLimitGb']=validated_traffic_limit({'trafficLimitGb':changes['trafficLimitGb'],'assignedServerIds':found.get('assignedServerIds')},changes.get('protocolIds',found.get('protocolIds',[])))
                if 'maxDevices' in changes:
                    max_d=changes['maxDevices']
                    if type(max_d) is not int or not 0<=max_d<=100:raise ValueError('Invalid maxDevices limit')
                    if max_d>0 and not ('wireguard' in changes.get('protocolIds',found.get('protocolIds',[])) or any(p in ('ssh-direct','ssh-tls') for p in changes.get('protocolIds',found.get('protocolIds',[])))):
                        raise ValueError('Hardware device limits cannot be enforced for Xray UUID protocols; device limits are supported for WireGuard peers and SSH sessions')
                if 'maxSessions' in changes:
                    max_s=changes['maxSessions']
                    if type(max_s) is not int or not 0<=max_s<=1000:raise ValueError('Invalid maxSessions limit')
                    if max_s>0 and not any(p in ('ssh-direct','ssh-tls') for p in changes.get('protocolIds',found.get('protocolIds',[]))):
                        raise ValueError('Session limits apply to SSH accounts; Xray protocols use independent streams')
                if changes.get('status','ACTIVE') not in ['ACTIVE','DISABLED','SUSPENDED']:raise ValueError('Unsupported status')
                effective_expiry=changes.get('expiresAt',found.get('expiresAt',''))
                if changes.get('status')=='ACTIVE' and effective_expiry and datetime.datetime.fromisoformat(effective_expiry.replace('Z','+00:00'))<=datetime.datetime.now(datetime.timezone.utc):raise ValueError('Renew the expired account before re-enabling it')
                effective_limit=changes.get('trafficLimitGb',found.get('trafficLimitGb',0))
                if changes.get('status')=='ACTIVE' and effective_limit:
                    collect_client_usage(clients)
                    measured=load('client-usage.json',{}).get(identifier,{})
                    if not measured.get('available'):raise ValueError('Restore complete traffic accounting before re-enabling a limited account')
                    if measured.get('totalBytes',0)>=int(effective_limit*1000000000):raise ValueError('Increase or reset the exhausted quota before re-enabling this account')
                if guard:
                    records=client_change_records()
                    if identifier in records or len(records)>=1000:raise ValueError('Pending client change records must be resolved first')
                    records[identifier]={'client':json.loads(json.dumps(found)),'revision':client_revision(found),'operationId':guard['operationId'],'fields':list(changes),'expiresAt':time.time()+7*86400}
                    if changes.get('sshUsername') and changes['sshUsername']!=found.get('sshUsername'):
                        records[identifier]['addedSshClient']={key:changes[key] for key in ['sshUsername','sshCreationOperation']}
                    if 'sshUsername' in changes and changes['sshUsername']!=found.get('sshUsername') and found.get('sshUsername'):
                        records[identifier]['removedSshClient']={key:found[key] for key in ['sshUsername','sshCreationOperation'] if key in found}
                    save('client-changes.json',records)
                found.update(changes)
                for key in list(found):
                    if (key.startswith(('wg','ssh')) or key=='wireguardConfig') and found[key] is None:found.pop(key)
                found['lastOperationId']=guard['operationId'] if guard else secrets.token_hex(16)
            try:
                previous_account=next(client for client in original_clients if client['id']==identifier)
                if method=='updateClient' and previous_account.get('sshUsername') and previous_account['sshUsername']!=found.get('sshUsername'):set_ssh_account_enabled(previous_account['sshUsername'],False,previous_account)
                if method=='updateClient' and found.get('sshUsername') and found['sshUsername']!=previous_account.get('sshUsername'):
                    command(['useradd','-M','-s','/usr/sbin/nologin','-G','sorna-vpn','-c','sorna-operation-'+found['sshCreationOperation'],found['sshUsername']])
                if found.get('sshUsername'):
                    if method=='updateClient' and ('sshPassword' in changes or found.get('sshUsername')!=previous_account.get('sshUsername')):set_managed_ssh_password(found)
                    else:set_ssh_account_enabled(found['sshUsername'],method!='deleteClient' and found['status']=='ACTIVE',found)
                apply_clients(clients);save('clients.json',clients);audit('Client changed '+identifier)
            except Exception as error:
                try:
                    previous=next(client for client in original_clients if client['id']==identifier)
                    if previous.get('sshUsername'):
                        if method=='updateClient' and 'sshPassword' in changes:set_managed_ssh_password(previous)
                        else:set_ssh_account_enabled(previous['sshUsername'],previous['status']=='ACTIVE',previous)
                    apply_clients(original_clients);save('clients.json',original_clients)
                    if method=='updateClient' and found.get('sshUsername') and found['sshUsername']!=previous.get('sshUsername'):remove_created_ssh_user(found)
                except Exception as recovery:raise ValueError('Client change failed; node recovery is incomplete') from recovery
                raise error
            if guard is not None:return {'success':True,'clientRevision':client_revision(found),'operationId':guard['operationId']}
            return True if method!='updateClient' else selected_wireguard_profiles(settings,current_client_profiles(settings,[found]))[0]
        raise ValueError('Unsupported live control-plane operation: '+method)

class QuietServer(http.server.ThreadingHTTPServer):
    # A browser that closes the connection mid-response is normal; do not log a traceback for it.
    def handle_error(self,request,client_address):
        if isinstance(sys.exc_info()[1],(BrokenPipeError,ConnectionResetError,ConnectionAbortedError)):return
        super().handle_error(request,client_address)

class Handler(http.server.BaseHTTPRequestHandler):
    def log_message(self,*args):pass
    def respond(self,code,value,cookie=None):
        data=json.dumps(value).encode();self.send_response(code);self.send_header('Content-Type','application/json');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(data)))
        if cookie:self.send_header('Set-Cookie',cookie)
        self.end_headers();self.wfile.write(data)
    def do_GET(self):
        if self.path=='/api/health':return self.respond(200,{'service':'sorna-control-plane','version':'0.1'})
        try:
            with installation_access():return self.get_installed_profile()
        except InstallationInProgress as error:return self.respond(503,{'error':str(error),'retryAfterSeconds':30})
    def get_installed_profile(self):
        if self.path.startswith(('/cluster-sub/','/cluster-profile/')):
            profiles=self.path.startswith('/cluster-profile/')
            token=self.path.split('/',2)[2]
            if not re.fullmatch(r'[A-Za-z0-9_-]{20,100}',token):return self.respond(404,{'error':'Not found'})
            with locked_state():
                record=next((dict(row,clientId=identifier) for identifier,row in load('cluster-subscriptions.json',{}).items() if hmac.compare_digest(row['token'],token)),None)
            if not record:return self.respond(404,{'error':'Not found'})
            try:
                result=cluster_subscription_links(record,profiles)
                data=json.dumps({'clientId':record['clientId'],'profiles':result}).encode() if profiles else base64.b64encode('\n'.join(result).encode())
            except Exception:return self.respond(503,{'error':'A subscription location is unavailable; retry later'})
            self.send_response(200);self.send_header('Content-Type','application/json' if profiles else 'text/plain');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
        if self.path.startswith(('/sub/','/profile/')):
            profiles=self.path.startswith('/profile/')
            token=self.path.split('/',2)[2]
            if len(token)>100:return self.respond(404,{'error':'Not found'})
            with locked_state():
                recover_wireguard_state()
                client=next((c for c in load('clients.json',[]) if hmac.compare_digest(c.get('subscriptionToken',''),token)),None)
                if not client or client['status']!='ACTIVE':return self.respond(404,{'error':'Not found'})
                client=current_client_profiles(load('settings.json',{}),[client])[0]
                if profiles:
                    settings=load('settings.json',{})
                    profile=downloadable_client_profile(settings,client)
                    return self.respond(200,profile)
                data=base64.b64encode('\n'.join(p['uri'] for p in client.get('inboundLinks',[])).encode())
                self.send_response(200);self.send_header('Content-Type','text/plain');self.send_header('Cache-Control','no-store');self.send_header('Content-Length',str(len(data)));self.end_headers();self.wfile.write(data);return
        return self.respond(404,{'error':'Not found'})
    def do_POST(self):
        try:
            if self.path=='/api/logout':return self.post_control_plane()
            with installation_access():return self.post_control_plane()
        except InstallationInProgress as error:return self.respond(503,{'error':str(error),'retryAfterSeconds':30})
    def post_control_plane(self):
        try:
            if self.headers.get('Content-Type','').split(';')[0]!='application/json':return self.respond(415,{'error':'JSON required'})
            length=int(self.headers.get('Content-Length','0'))
            if length<1 or length>65536:return self.respond(413,{'error':'Request size limit'})
            data=json.loads(self.rfile.read(length))
            if not isinstance(data,dict):return self.respond(400,{'error':'JSON object required'})
            if self.path=='/api/login':
                ip=login_client_address(self.client_address[0],self.headers.get('X-Real-IP'))
                if not reserve_login_attempt(ip):return self.respond(429,{'error':'Too many attempts'})
                now=time.time()
                auth=load('auth.json');password=str(data.get('password',''))
                digest=hashlib.pbkdf2_hmac('sha256',password.encode(),bytes.fromhex(auth['salt']),600000).hex()
                if not hmac.compare_digest(str(data.get('username','')),auth['username']) or not hmac.compare_digest(digest,auth['hash']):return self.respond(401,{'error':'Invalid credentials'})
                duration,revision=session_policy(auth)
                token=secrets.token_urlsafe(32);SESSIONS[token]={'expires':now+duration,'authRevision':revision}
                secure='; Secure' if self.headers.get('X-Forwarded-Proto')=='https' else ''
                return self.respond(200,{'ok':True},f'sorna_session={token}; HttpOnly; SameSite=Strict; Path=/api; Max-Age={duration}{secure}')
            cookies=http.cookies.SimpleCookie();cookies.load(self.headers.get('Cookie',''))
            token=cookies.get('sorna_session');value=token.value if token else ''
            if self.path=='/api/logout':
                SESSIONS.pop(value,None)
                secure='; Secure' if self.headers.get('X-Forwarded-Proto')=='https' else ''
                return self.respond(200,{'ok':True},f'sorna_session=; HttpOnly; SameSite=Strict; Path=/api; Max-Age=0{secure}')
            authorization=self.headers.get('Authorization','')
            bearer=bool(authorization)
            if bearer:
                if self.headers.get('X-Forwarded-Proto')!='https':return self.respond(403,{'error':'API tokens require HTTPS'})
                if not authorization.startswith('Bearer ') or not api_token_matches(authorization[7:]):return self.respond(401,{'error':'Invalid or expired API token'})
            else:
                session=SESSIONS.get(value,{})
                _,revision=session_policy(load('auth.json'))
                if session.get('expires',0)<=time.time() or not hmac.compare_digest(session.get('authRevision',''),revision):
                    SESSIONS.pop(value,None)
                    return self.respond(401,{'error':'Authentication required'})
            if self.path!='/api/rpc':return self.respond(404,{'error':'Not found'})
            if not isinstance(data.get('method'),str) or not data['method'] or not isinstance(data.get('args',[]),list):return self.respond(400,{'error':'RPC method and argument list required'})
            if bearer and data['method'] not in API_METHODS:return self.respond(403,{'error':'Operation is outside this API token scope'})
            if data['method']=='rotateApiToken' and self.headers.get('X-Forwarded-Proto')!='https':return self.respond(403,{'error':'API token creation requires HTTPS'})
            if self.headers.get('Content-Type','').split(';')[0]!='application/json':return self.respond(415,{'error':'JSON required'})
            return self.respond(200,{'result':rpc(str(data['method']),data.get('args',[]))})
        except (ValueError,KeyError,TypeError) as error:self.respond(400,public_rpc_validation_error(locals().get('data'),error))
        except Exception:self.respond(500,{'error':'Control plane operation failed; inspect server journal'})

if __name__=='__main__':
    if len(sys.argv)>1 and sys.argv[1]=='route-worker':
        data=json.load(sys.stdin)
        print(json.dumps(simulate_installed_route(data['request'],data['settings'],data['clients'])))
    elif len(sys.argv)>1 and sys.argv[1]=='tunnel-worker':
        try:
            payload=sys.stdin.buffer.read(262145)
            if len(payload)>262144 or not load('tunnel-authorization.json'):raise ValueError('Unauthorized tunnel operation')
            print(json.dumps({'result':tunnel_worker_request(json.loads(payload))}))
        except Exception as error:
            try:managed=json.loads(payload).get('payload',{}).get('operation')=='managed-domain'
            except Exception:managed=False
            print(json.dumps({'error':str(error) if managed else 'Restricted tunnel operation failed'}));sys.exit(1)
    elif len(sys.argv)>1 and sys.argv[1]=='inventory-worker':
        # A dedicated forced SSH command exposes public telemetry only.
        print(json.dumps(inventory_worker_request(sys.stdin.buffer.read(129))))
    elif len(sys.argv)>1 and sys.argv[1]=='coordinator-worker':
        try:
            payload=sys.stdin.buffer.read(262145)
            if len(payload)>262144:raise ValueError('Coordinator request exceeds limit')
            data=json.loads(payload)
            if not load('coordinator-authorization.json') or data.get('method') not in ['getNodeIdentity','getSharedCertificateState','applySharedCertificate']:raise ValueError('Coordinator operation is not authorized')
            print(json.dumps({'result':rpc(data['method'],data.get('args',[]))}))
        except Exception:
            print(json.dumps({'error':'Restricted coordinator operation failed'}));sys.exit(1)
    elif len(sys.argv)>1 and sys.argv[1]=='coordinate-certificates':
        import fcntl
        with open(ROOT/'certificate-coordinator.lock','a+b') as handle:
            os.chmod(ROOT/'certificate-coordinator.lock',0o600)
            try:fcntl.flock(handle,fcntl.LOCK_EX|fcntl.LOCK_NB)
            except BlockingIOError:sys.exit(0)
            try:print(json.dumps(coordinate_certificates()))
            except Exception as failure:print(str(failure),file=sys.stderr);sys.exit(1)
    elif len(sys.argv)>1 and sys.argv[1]=='capture-usage':
        with locked_state():collect_client_usage(load('clients.json',[]))
    elif len(sys.argv)>1 and sys.argv[1]=='wireguard-enabled':
        sys.exit(1 if 'wireguard' in load('settings.json',{}).get('disabledProtocolIds',[]) else 0)
    elif len(sys.argv)>1 and sys.argv[1]=='recover-wireguard':
        with locked_state():recover_wireguard_state(False)
    elif len(sys.argv)>1 and sys.argv[1]=='custom-xray-firewall':
        with locked_state():
            recover_xray_inbound_change(False)
            for tag,port in custom_xray_rules(load('settings.json',{})).items():custom_xray_firewall_rule(tag,port,True)
            for tag,port in custom_xray_udp_rules(load('settings.json',{})).items():custom_xray_firewall_rule(tag,port,True,'udp')
    elif len(sys.argv)>1 and sys.argv[1]=='rpc':
        data=json.load(sys.stdin)
        try:print(json.dumps({'result':rpc(data['method'],data.get('args',[]))}))
        except Exception as err:print(json.dumps({'error':str(err)}));sys.exit(1)
    else:
        with locked_state():recover_wireguard_state()
        threading.Thread(target=expire_clients,daemon=True).start()
        QuietServer(('127.0.0.1',8091),Handler).serve_forever()


