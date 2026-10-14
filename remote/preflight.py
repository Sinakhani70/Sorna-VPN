"""Read-only compatibility check used by every installer SSH test."""
import json
import os
import pathlib
import platform
import socket
import sys

def inspect_wireguard(root=pathlib.Path('/')):
    try:
        fields=dict(line.split(':',1) for line in (root/'proc/self/status').read_text().splitlines() if ':' in line)
        effective=int(fields['CapEff'].strip(),16)
    except (OSError,KeyError,ValueError) as error:raise ValueError('Cannot verify network administration capability before WireGuard installation') from error
    if not effective & (1<<12):raise ValueError('WireGuard requires CAP_NET_ADMIN; enable it on the host before installation')
    kernel=platform.release()
    if not kernel or '/' in kernel or '\\' in kernel or kernel in ['.','..']:raise ValueError('Invalid running kernel identity')
    if (root/'sys/module/wireguard').is_dir():return {'kernel':kernel,'support':'loaded','netAdmin':True,'loadVerified':True}
    modules=root/'lib/modules'/kernel
    builtin=modules/'modules.builtin'
    if builtin.is_file() and any(line.strip().endswith('/wireguard.ko') for line in builtin.read_text().splitlines()):
        return {'kernel':kernel,'support':'builtin','netAdmin':True,'loadVerified':True}
    if modules.is_dir() and any(file.is_file() and file.name in ['wireguard.ko','wireguard.ko.xz','wireguard.ko.zst','wireguard.ko.gz'] for file in modules.rglob('wireguard.ko*')):
        return {'kernel':kernel,'support':'module-present','netAdmin':True,'loadVerified':False}
    raise ValueError('WireGuard module for the running kernel was not found; install host kernel support before continuing')

def inspect_ports(ports):
    supported={'vless-reality','vless-ws-tls','trojan-tls','wireguard','ssh-direct','ssh-tls','shadowsocks-2022','hysteria2','panel'}
    if not isinstance(ports,dict) or not ports or set(ports)-supported or any(type(port) is not int or not 1<=port<=65535 for port in ports.values()):raise ValueError('Invalid installation port assignments')
    checked=[]
    for protocol,port in ports.items():
        transports=['tcp','udp'] if protocol=='shadowsocks-2022' else ['udp'] if protocol in ['wireguard','hysteria2'] else ['tcp']
        for transport in transports:
            with socket.socket(socket.AF_INET,socket.SOCK_STREAM if transport=='tcp' else socket.SOCK_DGRAM) as listener:
                try:listener.bind(('0.0.0.0',port))
                except OSError as error:raise ValueError(f'Port {port}/{transport} is unavailable; package updates have not started') from error
            checked.append({'protocol':protocol,'port':port,'transport':transport})
    return checked

def inspect_server(root=pathlib.Path('/'),ports=None):
    release=dict(line.split('=',1) for line in (root/'etc/os-release').read_text().splitlines() if '=' in line)
    distro=release.get('ID','').strip('"');version=release.get('VERSION_ID','').strip('"')
    architecture=platform.machine()
    if distro!='ubuntu' or version not in ['22.04','24.04']:raise ValueError('Only Ubuntu 22.04 and 24.04 are supported')
    if architecture not in ['x86_64','aarch64']:raise ValueError('Unsupported CPU architecture')
    if not (root/'run/systemd/system').is_dir():raise ValueError('A systemd Ubuntu server is required')
    if os.geteuid()!=0:raise ValueError('Root or passwordless sudo is required')
    settings_path=root/'etc/sorna/settings.json'
    installed=settings_path.is_file()
    node_id=None
    assignments=None
    if installed:
        if settings_path.stat().st_size>1048576:raise ValueError('Installed node settings exceed the size limit')
        settings=json.loads(settings_path.read_text())
        node_id=settings.get('nodeId','main')
        if not isinstance(node_id,str) or not node_id or len(node_id)>80:raise ValueError('Installed node identity is invalid')
        assignments={key:settings.get(key) for key in ['ports','selectedProtocolIds','domain','panelPort','panelTls']}
    wireguard=inspect_wireguard(root) if isinstance(ports,dict) and 'wireguard' in ports else None
    checked=[]
    if ports is not None:
        requested=ports
        if installed:
            previous=assignments.get('ports')
            if not isinstance(previous,dict):raise ValueError('Invalid installed port assignments')
            owned={**previous,'panel':assignments.get('panelPort')}
            requested={name:port for name,port in ports.items() if name not in owned or owned[name]!=port}
            pending_path=root/'etc/sorna/protocol-additions.json'
            if pending_path.exists():
                if pending_path.stat().st_size>1048576:raise ValueError('Pending protocol addition exceeds the size limit')
                pending=json.loads(pending_path.read_text())
                new=pending.get('newAssignments',{}) if isinstance(pending,dict) else {}
                if not isinstance(new,dict) or not isinstance(new.get('ports'),dict) or ports!={**new['ports'],'panel':new.get('panelPort')}:raise ValueError('Resume the recorded protocol addition before another installation')
                # The installation journal owns these ports; provisioning will
                # validate its complete assignments again under exclusive lock.
                requested={}
        if requested:checked=inspect_ports(requested)
    return {'osInfo':f'Ubuntu {version}; systemd; privileged installation access verified','architecture':architecture,'installed':installed,'nodeId':node_id,'assignments':assignments,'checkedPorts':checked,'wireguardKernel':wireguard,'tunnelInstalled':(root/'etc/sorna/tunnel/current/metadata.json').is_file()}

if __name__=='__main__':
    raw=sys.stdin.read();request=json.loads(raw) if raw.strip() else {}
    if not isinstance(request,dict) or set(request)-{'ports'}:raise ValueError('Invalid preflight request')
    print(json.dumps(inspect_server(ports=request.get('ports'))))
