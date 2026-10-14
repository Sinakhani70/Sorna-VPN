const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
const {bootstrapSource,registrySource}=require('../desktop/tunnel-registration.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const connection=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
 try{
  const source=`import json,sys,tempfile,pathlib,io,contextlib,importlib.util
d=json.load(sys.stdin)
with tempfile.TemporaryDirectory(prefix='sorna-relay-bootstrap-') as directory:
 base=pathlib.Path(directory);root=base/'state';code=base/'code'
 program=d['bootstrap'].replace("pathlib.Path('/etc/sorna')",'pathlib.Path('+repr(str(root))+')').replace("pathlib.Path('/usr/local/lib/sorna')",'pathlib.Path('+repr(str(code))+')')
 payload={'nodeId':'tunnel-entry','name':'Isolated relay test','host':'127.0.0.1','sshPort':22,'source':d['controlPlane']}
 original_replace=pathlib.Path.replace
 def interrupt(path,target):
  if pathlib.Path(target)==root/'settings.json':raise SystemExit('Injected bootstrap interruption')
  return original_replace(path,target)
 def execute(value):
  previous=sys.stdin
  try:
   sys.stdin=io.StringIO(json.dumps(value))
   with contextlib.redirect_stdout(io.StringIO()):exec(compile(program,'relay-bootstrap','exec'),{})
  finally:sys.stdin=previous
 pathlib.Path.replace=interrupt
 try:
  try:execute(payload)
  except SystemExit:pass
  else:raise AssertionError('Interruption did not occur')
 finally:pathlib.Path.replace=original_replace
 assert (root/'relay-bootstrap-pending.json').exists()
 assert (code/'control_plane.py').exists() and not (root/'settings.json').exists()
 execute(payload)
 assert not (root/'relay-bootstrap-pending.json').exists()
 assert json.loads((root/'settings.json').read_text())['relayOnly'] is True
 assert (code/'control_plane.py').read_bytes()==d['controlPlane'].encode('utf-8')
 assert (root/'settings.json').stat().st_mode&0o777==0o600
 spec=importlib.util.spec_from_file_location('isolated_relay_plane',code/'control_plane.py');plane=importlib.util.module_from_spec(spec);spec.loader.exec_module(plane)
 plane.ROOT=root;plane.WG_CONFIG=root/'absent-wireguard.conf'
 inventory=plane.rpc('getLocalServerInventory',[])[0]
 assert inventory['role']=='ENTRY' and inventory['isExitEligible'] is False
 assert set(inventory['serviceHealth'])=={'sorna-tunnel'}
 sys.modules['control_plane']=plane
 definition={'id':'isolated-tunnel','entryServerId':'tunnel-entry','exitServerId':'main','ports':{'vless-reality':18443}}
 request={'operation':'write','definition':definition,'previous':None,'hosts':{'main':'127.0.0.2'}}
 original_save=plane.save
 def interrupted_save(name,value):
  if name=='tunnel-hosts.json':raise SystemExit('Injected inventory interruption')
  original_save(name,value)
 def registry_execute(value):
  previous=sys.stdin
  try:
   sys.stdin=io.StringIO(json.dumps(value))
   with contextlib.redirect_stdout(io.StringIO()):exec(compile(d['registry'],'registry','exec'),{})
  finally:sys.stdin=previous
 plane.save=interrupted_save
 try:
  try:registry_execute(request)
  except SystemExit:pass
  else:raise AssertionError('Inventory interruption did not occur')
 finally:plane.save=original_save
 assert plane.load('inventory-tunnels.json')[0]['id']==definition['id']
 assert (root/'tunnel-registration-files.json').exists()
 registry_execute(dict(request,operation='read'))
 assert plane.load('inventory-tunnels.json')==[] and plane.load('tunnel-hosts.json')=={}
 assert not (root/'tunnel-registration-files.json').exists()
 registry_execute(request)
 assert plane.load('inventory-tunnels.json')==[definition] and plane.load('tunnel-hosts.json')==request['hosts']
 before=(root/'settings.json').read_text()
 try:execute(dict(payload,nodeId='wrong-node'))
 except ValueError:pass
 else:raise AssertionError('Node identity mismatch accepted')
 assert (root/'settings.json').read_text()==before
 settings=json.loads(before);settings.pop('relayOnly');(root/'settings.json').write_text(json.dumps(settings))
 try:execute(payload)
 except ValueError:pass
 else:raise AssertionError('Full VPN node overwrite accepted')
 print(json.dumps({'result':'PASS','isolatedUbuntuExecution':True,'freshInterruptedBootstrapRecovered':True,'interruptedInventoryPairRecovered':True,'identityMismatchRejected':True,'fullVpnNodePreserved':True,'entryInventoryVerified':True,'privateFileModeVerified':True,'productionConfigurationChanged':False}))
`;
  const output=await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify({bootstrap:bootstrapSource,registry:registrySource,controlPlane:fs.readFileSync('remote/control_plane.py','utf8')}),()=>{},60000);
  const report={checkedAt:new Date().toISOString(),...JSON.parse(output)};
  fs.writeFileSync('artifacts/feature-validation/relay-bootstrap.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }finally{connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
