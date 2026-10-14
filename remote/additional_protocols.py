"""Native protocol configuration helpers; no installation side effects."""
import base64
import re
import secrets
from urllib.parse import quote,urlencode

SS2022={'2022-blake3-aes-128-gcm':16,'2022-blake3-aes-256-gcm':32}

def shadowsocks_key(method):
    if method not in SS2022:raise ValueError('Unsupported multi-user Shadowsocks cipher')
    return base64.b64encode(secrets.token_bytes(SS2022[method])).decode()

def validate_shadowsocks_key(method,key):
    if method not in SS2022 or not isinstance(key,str):raise ValueError('Invalid Shadowsocks key')
    try:decoded=base64.b64decode(key,validate=True)
    except (ValueError,TypeError):raise ValueError('Invalid Shadowsocks key')
    if len(decoded)!=SS2022[method]:raise ValueError('Invalid Shadowsocks key length')
    return key

def shadowsocks_user(method,key,identifier):
    return {'password':validate_shadowsocks_key(method,key),'email':identifier}

def endpoint(host,port):
    if not isinstance(host,str) or not host or re.search(r'[\s/@?#]',host) or type(port) is not int or not 1<=port<=65535:raise ValueError('Invalid protocol endpoint')
    return f'[{host}]:{port}' if ':' in host else f'{host}:{port}'

def shadowsocks_uri(host,port,method,server_key,user_key,name):
    password=validate_shadowsocks_key(method,server_key)+':'+validate_shadowsocks_key(method,user_key)
    # SIP002 requires unencoded userinfo for AEAD-2022, with percent encoding.
    return f'ss://{quote(method,safe="")}:{quote(password,safe="")}@{endpoint(host,port)}#{quote(name,safe="")}'

def hysteria_config(port,domain,users,stats_secret):
    endpoint('0.0.0.0',port)
    if not isinstance(domain,str) or not re.fullmatch(r'(?:[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}',domain):raise ValueError('Managed TLS domain required')
    if not isinstance(users,dict) or any(not isinstance(key,str) or not key or ':' in key or not isinstance(value,str) or not value for key,value in users.items()):raise ValueError('Invalid Hysteria users')
    if not isinstance(stats_secret,str) or len(stats_secret)<24:raise ValueError('Hysteria statistics secret required')
    directory='/etc/letsencrypt/live/'+domain
    return {'listen':':'+str(port),'tls':{'cert':directory+'/fullchain.pem','key':directory+'/privkey.pem'},'auth':({'type':'userpass','userpass':users} if users else {'type':'command','command':'/usr/bin/false'}),'trafficStats':{'listen':'127.0.0.1:8093','secret':stats_secret}}

def hysteria_uri(host,port,username,password,domain,name):
    if not username or ':' in username or not password or not domain:raise ValueError('Hysteria identity required')
    return f'hysteria2://{quote(username+":"+password,safe="")}@{endpoint(host,port)}?{urlencode({"sni":domain})}#{quote(name,safe="")}'
