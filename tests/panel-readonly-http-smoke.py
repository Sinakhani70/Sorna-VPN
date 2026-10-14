"""Authenticated read-only HTTP coverage. Never serialize returned credentials or profiles."""
import hashlib
import json
import pathlib
import urllib.error
import urllib.request
import sys

d=json.loads(sys.stdin.readline())
base='http://127.0.0.1:8091'
if d.get('publicTls'):
    settings=json.loads(pathlib.Path('/etc/sorna/settings.json').read_text())
    domain=settings.get('domain','')
    import re
    if not re.fullmatch(r'[a-zA-Z0-9.-]{1,253}',domain):raise RuntimeError('Installed public hostname is invalid')
    port=settings.get('panelPort',18445)
    if type(port) is not int or not 1<=port<=65535:raise RuntimeError('Installed panel port is invalid')
    base='https://'+domain+':'+str(port)
cookie=''
rows=[]
root=pathlib.Path('/etc/sorna')
names=['settings.json','clients.json','xray.json','country-routing.json']
def hashes():
    return {name:hashlib.sha256((root/name).read_bytes()).hexdigest() if (root/name).is_file() else None for name in names}
before=hashes()
def request(path,payload):
    headers={'Content-Type':'application/json'}
    if cookie:headers['Cookie']=cookie
    req=urllib.request.Request(base+path,data=json.dumps(payload).encode(),headers=headers,method='POST')
    with urllib.request.urlopen(req,timeout=45) as response:
        value=json.loads(response.read(16*1024*1024))
        return value,response.headers.get('Set-Cookie','')
try:
    for fake in ['', 'sorna_session=invalid-validation-cookie']:
        cookie=fake
        try:request('/api/rpc',{'method':'getPanelAccess','args':[]})
        except urllib.error.HTTPError as error:
            if error.code!=401:raise RuntimeError('Unexpected unauthenticated response status')
        else:raise RuntimeError('Unauthenticated panel data was accessible')
    cookie=''
    login,session_header=request('/api/login',{'username':d['username'],'password':d['password']})
    cookie=session_header.split(';',1)[0]
    if not cookie or login.get('error'):raise RuntimeError('Admin login failed')
    if not all(flag in session_header for flag in ['HttpOnly','SameSite=Strict','Path=/api']):raise RuntimeError('Session cookie protections missing')
    if d.get('publicTls') and '; Secure' not in session_header:raise RuntimeError('Public TLS session cookie is not Secure')
    for method,kind in [
        ('getServers',list),('getTunnels',list),('getClients',list),
        ('getProtocols',list),('getXrayInbounds',list),('getWireguardConfig',dict),
        ('getSshConfig',dict),('getGlobalDns',dict),('getPanelAccess',dict),
        ('getCountryProfiles',list),('getRoutes',list),('getRoutingState',dict),
        ('getCertificates',list),('getManagedDomains',list),('getLogs',list),
        ('getTrafficAnalytics',dict),('getApiAccess',dict),('getTunnelCreationStatus',dict),
    ]:
        value,_=request('/api/rpc',{'method':method,'args':['24h'] if method=='getTrafficAnalytics' else []})
        result=value.get('result')
        if value.get('error') or not isinstance(result,kind):
            raise RuntimeError('Unexpected response shape for '+method)
        rows.append({'method':method,'result':'PASS','shape':'array' if kind is list else 'object','count':len(result)})
finally:
    if cookie:request('/api/logout',{})
after=hashes()
if before!=after:raise RuntimeError('Read-only calls changed protected configuration')
print(json.dumps({'result':'PASS','checks':rows,'unauthenticatedAccessRejected':True,'invalidCookieRejected':True,'sessionCookieProtectionsVerified':True,'publicTlsCertificateVerified':bool(d.get('publicTls')),'protectedConfigurationUnchanged':True,'sourceSha256':hashlib.sha256(pathlib.Path('/usr/local/lib/sorna/control_plane.py').read_bytes()).hexdigest(),'scope':'Authenticated read-only response shapes and unauthenticated rejection; public TLS handshake only when selected; no write operations, visual coverage or client traffic tested'}))
