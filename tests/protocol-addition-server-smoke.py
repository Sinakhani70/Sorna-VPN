"""Validate additive configuration with the real installed Xray, without deployment."""
import base64,hashlib,importlib.util,json,os,pathlib,secrets,socket,subprocess,sys,tempfile
from unittest.mock import patch

sources=json.load(sys.stdin)
binary=pathlib.Path('/usr/local/bin/xray')
if not binary.is_file():raise RuntimeError('An installed Xray binary is required')
with tempfile.TemporaryDirectory(prefix='sorna-addition-smoke-') as directory:
    root=pathlib.Path(directory);source=root/'provision.py';source.write_text(sources['provisionSource'])
    spec=importlib.util.spec_from_file_location('candidate',source);p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p);p.ROOT=root
    with socket.socket(socket.AF_INET,socket.SOCK_DGRAM) as udp,socket.socket() as tcp:
        udp.bind(('0.0.0.0',0));port=udp.getsockname()[1];tcp.bind(('0.0.0.0',port))
    old={'ports':{'wireguard':51820},'selectedProtocolIds':['wireguard'],'domain':'','panelPort':18445,'panelTls':False}
    draft={'ports':{**old['ports'],'shadowsocks-2022':port},'selectedProtocolIds':['wireguard','shadowsocks-2022'],'webPanel':{'domain':'','port':18445,'enableTls':False},'mainServer':{'sshPort':22}}
    key=lambda:base64.b64encode(secrets.token_bytes(16)).decode()
    existing={'log':{'loglevel':'warning'},'inbounds':[{'tag':'existing-custom','listen':'127.0.0.1','port':23456,'protocol':'shadowsocks','settings':{'method':'2022-blake3-aes-128-gcm','password':key(),'clients':[{'email':'preserved-fixture','password':key()}],'network':'tcp,udp'}}],
              'outbounds':[{'tag':'direct','protocol':'freedom'}],'routing':{'rules':[{'ruleTag':'preserved-route','type':'field','network':'tcp,udp','outboundTag':'direct'}]}}
    (root/'settings.json').write_text(json.dumps(old));(root/'xray.json').write_text(json.dumps(existing))
    checks=[];original_write=p.write
    def write(path,content,mode=0o600):
        path=pathlib.Path(path)
        if path.is_relative_to(root):return original_write(path,content,mode)
        if str(path)!='/usr/local/lib/sorna/xray_api_guard.py':raise AssertionError('Unexpected external write')
    def run(args,*unused,**kwargs):
        if args[:3]==[str(binary),'run','-test']:
            completed=subprocess.run(args,capture_output=True,text=True,timeout=30,env={**os.environ,'XRAY_LOCATION_ASSET':'/etc/sorna'})
            if completed.returncode:raise RuntimeError('Real Xray candidate validation failed: '+completed.stderr[-800:])
            checks.append(True);return ''
        if args[:2]==['/usr/bin/python3','/usr/local/lib/sorna/xray_api_guard.py']:return ''
        raise AssertionError('Unexpected service command')
    record=p.reserve_protocol_addition(draft)
    assert record['addedProtocols']==['shadowsocks-2022']
    with patch.object(p,'write',side_effect=write),patch.object(p,'run',side_effect=run),patch.object(p,'unit'):
        p.configure_xray(draft)
        saved=json.loads((root/'xray.json').read_text())
        assert saved['inbounds'][0]==existing['inbounds'][0]
        assert saved['routing']['rules'][0]==existing['routing']['rules'][0]
        saved['inbounds'][1]['settings']['clients']=[{'email':'added-fixture','password':key()}]
        (root/'xray.json').write_text(json.dumps(saved))
        (root/'settings.json').write_text(json.dumps(record['newAssignments']))
        p.reserve_protocol_addition(draft);p.configure_xray(draft)
        resumed=json.loads((root/'xray.json').read_text())
        assert resumed['inbounds']==saved['inbounds']
    assert len(checks)==2
print(json.dumps({'result':'PASS','realXrayValidations':len(checks),'existingUsersAndRoutingPreserved':True,'resumeAfterSettingsAndAccountsCommit':True,'servicesChanged':False,'scope':'Temporary fixture configuration and real Xray syntax validation; complete installer upgrade and traffic not covered','provisionSha256':hashlib.sha256(sources['provisionSource'].encode()).hexdigest(),'controlPlaneSha256':hashlib.sha256(sources['controlPlaneSource'].encode()).hexdigest()}))
