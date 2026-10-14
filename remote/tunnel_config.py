"""GOST v3 configurations for an encrypted entry-to-exit port relay.

Certificates are provisioned separately; no insecure TLS fallback is generated.
"""
import ipaddress
import re

def host_port(host,port):
    if not isinstance(host,str) or not host or len(host)>253:raise ValueError('Invalid relay host')
    try:
        address=ipaddress.ip_address(host)
    except ValueError:
        if ':' in host or re.fullmatch(r'[0-9.]+',host) or not all(re.fullmatch(r'[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?',label) for label in host.split('.')):raise ValueError('Invalid relay host')
        return f'{host}:{port}'
    if address.is_unspecified or address.is_multicast:raise ValueError('Unusable relay host')
    return f'[{address}]:{port}' if address.version==6 else f'{address}:{port}'

def protocol_transports(protocol,protocol_types=None):
    if protocol in ['wireguard','hysteria2']:return ('udp',)
    if protocol=='shadowsocks-2022' or (protocol_types or {}).get(protocol)=='shadowsocks':return ('tcp','udp')
    return ('tcp',)

def configurations(mode,entry_host,exit_host,relay_port,ports,target_ports=None,protocol_types=None):
    if mode not in ['standard','reverse']:raise ValueError('Invalid tunnel mode')
    if type(relay_port) is not int or not 1024<=relay_port<=65535:raise ValueError('Invalid relay port')
    if not ports:raise ValueError('At least one protocol port is required')
    protocol_types={} if protocol_types is None else protocol_types
    if not isinstance(protocol_types,dict) or any(key not in ports or value not in ['vless','trojan','vmess','shadowsocks'] for key,value in protocol_types.items()):raise ValueError('Invalid relay protocol types')
    for protocol,port in ports.items():
        if not isinstance(protocol,str) or not re.fullmatch(r'[a-zA-Z0-9][a-zA-Z0-9_.-]{0,127}',protocol):raise ValueError('Invalid relay protocol tag')
        if protocol not in ['vless-reality','vless-ws-tls','trojan-tls','wireguard','ssh-direct','ssh-tls','shadowsocks-2022','hysteria2'] and protocol not in protocol_types:raise ValueError('Unsupported relay protocol')
        builtin_types={'vless-reality':'vless','vless-ws-tls':'vless','trojan-tls':'trojan','shadowsocks-2022':'shadowsocks'}
        if protocol in protocol_types and (protocol in ['wireguard','ssh-direct','ssh-tls','hysteria2'] or protocol in builtin_types and protocol_types[protocol]!=builtin_types[protocol]):raise ValueError('Conflicting relay protocol type')
        if type(port) is not int or not 1<=port<=65535 or port==relay_port:raise ValueError('Invalid or conflicting forwarded port')
    if len(set(ports.values()))!=len(ports):raise ValueError('Duplicate forwarded ports')
    target_ports=ports if target_ports is None else target_ports
    if set(target_ports)!=set(ports) or any(type(port) is not int or not 1<=port<=65535 for port in target_ports.values()):raise ValueError('Invalid target ports')
    base='/etc/sorna/tunnel/'
    tls={'certFile':base+'cert.pem','keyFile':base+'key.pem','caFile':base+'ca.pem','options':{'minVersion':'VersionTLS12'}}
    server={'services':[{'name':'sorna-relay','addr':f':{relay_port}','handler':{'type':'relay','metadata':{'bind':mode=='reverse'}},'listener':{'type':'tls','tls':tls}}]}
    remote=exit_host if mode=='standard' else entry_host
    # Each deployment receives its own private CA and a server certificate with this SAN.
    client_tls={**tls,'secure':True,'serverName':'sorna-relay'}
    client={'services':[],'chains':[{'name':'sorna-chain','hops':[{'name':'relay-hop','nodes':[{'name':'relay-node','addr':host_port(remote,relay_port),'connector':{'type':'relay'},'dialer':{'type':'tls','tls':client_tls}}]}]}]}
    service_names=set()
    for protocol,port in ports.items():
        for transport in protocol_transports(protocol,protocol_types):
            service={'name':'sorna-'+protocol+('-'+transport if len(protocol_transports(protocol,protocol_types))>1 else ''),'addr':f'0.0.0.0:{port}','handler':{'type':transport if mode=='standard' else 'r'+transport},'listener':{'type':transport if mode=='standard' else 'r'+transport},'forwarder':{'nodes':[{'name':'vpn-service','addr':f'127.0.0.1:{target_ports[protocol]}'}]}}
            if service['name'] in service_names:raise ValueError('Conflicting relay service names; rename custom listener')
            service_names.add(service['name'])
            service['handler' if mode=='standard' else 'listener']['chain']='sorna-chain'
            if transport=='udp':service['listener']['metadata']={'keepAlive':True,'ttl':'60s','readBufferSize':65535}
            client['services'].append(service)
    return {'entry':client if mode=='standard' else server,'exit':server if mode=='standard' else client}
