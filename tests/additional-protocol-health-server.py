"""Validate managed Shadowsocks schemas using installed Xray without changing it."""
import base64,hashlib,json,pathlib,secrets,subprocess,sys,types

data=json.load(sys.stdin)
root=pathlib.Path('/etc/sorna')
def snapshot():
    files=['xray.json','settings.json','clients.json']
    return {'files':{name:hashlib.sha256((root/name).read_bytes()).hexdigest() for name in files},'pid':subprocess.check_output(['systemctl','show','sorna-xray','--property=MainPID','--value'],text=True).strip()}
before=snapshot()
plane=types.ModuleType('candidate_additional_plane');sys.modules[plane.__name__]=plane
exec(compile(data['controlPlaneSource'],'candidate-control-plane','exec'),plane.__dict__)
client={'id':'cli-0123456789abcdef','trojanPassword':secrets.token_urlsafe(32)}
results=[]
for method,size in [('2022-blake3-aes-128-gcm',16),('2022-blake3-aes-256-gcm',32)]:
    inbound={'tag':'health-ss','listen':'127.0.0.1','port':28388,'protocol':'shadowsocks','settings':{'method':method,'password':base64.b64encode(secrets.token_bytes(size)).decode(),'network':'tcp,udp'}}
    inbound['settings']['clients']=[plane.shadowsocks_account(inbound,client)]
    config={'inbounds':[inbound],'outbounds':[{'protocol':'freedom','tag':'direct'}]}
    result=subprocess.run(['/usr/local/bin/xray','run','-test','-format','json','-config','/dev/stdin'],input=json.dumps(config),capture_output=True,text=True,timeout=20)
    if result.returncode:
        diagnostic=(result.stdout+'\n'+result.stderr)[-2000:]
        for secret in [client['trojanPassword'],inbound['settings']['password'],inbound['settings']['clients'][0]['password']]:diagnostic=diagnostic.replace(secret,'[redacted]')
        raise RuntimeError('Installed Xray rejected managed Shadowsocks '+method+': '+diagnostic)
    results.append(method)
assert snapshot()==before,'Installed configuration or Xray process changed during health check'
print(json.dumps({'result':'PASS','methods':results,'installedStateUnchanged':True,'scope':'Installed Xray schema validation only; no listeners started and no traffic test'}))
