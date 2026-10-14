"""Read-only candidate guard check against an installed Ubuntu node."""
import hashlib,json,pathlib,sys,types

data=json.load(sys.stdin)
root=pathlib.Path('/etc/sorna/tunnel')
def snapshot():
    files=[pathlib.Path('/etc/sorna/xray.json'),root/'current'/'metadata.json',root/'current'/'gost.json']
    return {'files':{str(p):hashlib.sha256(p.read_bytes()).hexdigest() if p.exists() else None for p in files},'generations':sorted(p.name for p in root.glob('generation-*')),'current':str((root/'current').resolve())}
before=snapshot()
config=types.ModuleType('tunnel_config');exec(compile(data['configSource'],'candidate-tunnel-config','exec'),config.__dict__);sys.modules['tunnel_config']=config
def forbidden(*args,**kwargs):raise AssertionError('Guard attempted mutation')
for name,function in [('tunnel_binary','install'),('tunnel_firewall','apply')]:
    module=types.ModuleType(name);setattr(module,function,forbidden);sys.modules[name]=module
deploy=types.ModuleType('candidate_tunnel_deploy');exec(compile(data['deploySource'],'candidate-tunnel-deploy','exec'),deploy.__dict__)
deploy.command=forbidden
tag='sorna-validation-missing-target'
assert not any(row.get('tag')==tag for row in json.loads(pathlib.Path('/etc/sorna/xray.json').read_text()).get('inbounds',[]))
checks=[]
for mode in ['standard','reverse']:
    try:
        deploy.stage({'mode':mode,'side':'exit','entryHost':'192.0.2.1','exitHost':'192.0.2.2','relayPort':24443,'ports':{tag:28080},'targetPorts':{tag:18080},'protocolTypes':{tag:'vmess'}})
    except ValueError as error:
        assert str(error)=='Installed tunnel target changed before staging'
        checks.append(mode)
    else:raise AssertionError('Missing installed target was accepted')
assert snapshot()==before,'Installed tunnel changed'
print(json.dumps({'result':'PASS','rejectedModes':checks,'installedTunnelUnchanged':True,'scope':'Candidate modules in memory; missing target rejection only; no deployment or traffic'}))
