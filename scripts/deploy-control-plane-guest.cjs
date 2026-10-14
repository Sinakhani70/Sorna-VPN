const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
const {labProfile}=require('./validation-lab-profile.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8')),profile=labProfile(input.labProfile);
 if(profile.name!=='protocol-upgrade'||!['deploy','inspect'].includes(input.action))throw Error('Explicit deployment or inspection of the existing protocol-upgrade guest required');
 const file='artifacts/feature-validation/control-plane-guest-deployment.json';
 const modules=['control_plane.py','tunnel_deploy.py','tunnel_config.py','tunnel_binary.py','tunnel_firewall.py'];
 const sources=Object.fromEntries(modules.map(name=>[name,fs.readFileSync('remote/'+name,'utf8')]));
 const hashes=Object.fromEntries(Object.entries(sources).map(([name,source])=>[name,crypto.createHash('sha256').update(source).digest('hex')]));
 const attempt=input.action==='inspect'?JSON.parse(fs.readFileSync(file,'utf8')):{startedAt:new Date().toISOString(),result:'RUNNING',sourceHashes:hashes};
 const save=value=>fs.writeFileSync(file,JSON.stringify({...attempt,...value},null,2));
 if(input.action==='deploy')save({});
 const python=source=>`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
 let jump,host,guest;
 try{
  for(const pin of [input.fingerprint,input.jump?.fingerprint])if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin||''))throw Error('Verified SSH identities required');
  jump=await ssh.connect(input.jump.target,(_,pin)=>pin===input.jump.fingerprint);
  const stream=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,value)=>error?reject(error):resolve(value)));
  host=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint,stream);
  if((await ssh.exec(host,`systemctl is-active ${profile.unit}`,'',()=>{},15000)).trim()!=='active')throw Error('Existing guest is not active; no restart attempted');
  const identity=JSON.parse(await ssh.exec(host,python(`import json,pathlib,base64,hashlib;root=pathlib.Path('${profile.root}');state=json.loads((root/'state.json').read_text());assert state['imageSha256']=='6a81c37564db9b1ee84e141922625e1d7c5b389b99bb3c572e0243607d5bb4d2';key=(root/'host-key.pub').read_text().split()[1];print(json.dumps({'privateKey':(root/'client-key').read_text(),'fingerprint':'SHA256:'+base64.b64encode(hashlib.sha256(base64.b64decode(key)).digest()).decode().rstrip('=')}))`),'',()=>{},15000));
  const guestStream=await new Promise((resolve,reject)=>host.forwardOut('127.0.0.1',0,'127.0.0.1',profile.sshPort,(error,value)=>error?reject(error):resolve(value)));
  guest=await ssh.connect({ip:'10.0.2.15',sshPort:22,sshUsername:'root',authMethod:'private_key',privateKey:identity.privateKey},(_,pin)=>pin===identity.fingerprint,guestStream);
  const inspect=`import pathlib,json,hashlib,subprocess,urllib.request
state=pathlib.Path('/etc/sorna');settings=json.loads((state/'settings.json').read_text())
assert settings.get('host')=='10.0.2.15' and 'DataSourceNoCloud' in pathlib.Path('/var/lib/cloud/instance/datasource').read_text()
modules=${JSON.stringify(modules)}
with urllib.request.urlopen('http://127.0.0.1:8091/api/health',timeout=5) as response:healthy=response.status==200
units=['nginx','sorna-agent','sorna-xray','sorna-hysteria','wg-quick@sorna0','sorna-sshd','sorna-sshd-tls','sorna-stunnel']
print(json.dumps({'moduleHashes':{name:hashlib.sha256((pathlib.Path('/usr/local/lib/sorna')/name).read_bytes()).hexdigest() for name in modules},'stateHashes':{name:hashlib.sha256((state/name).read_bytes()).hexdigest() for name in ['settings.json','clients.json','xray.json']},'httpHealthy':healthy,'servicesHealthy':all(subprocess.run(['systemctl','is-active','--quiet',unit],timeout=20).returncode==0 for unit in units),'pendingDeployment':(state/'control-plane-deploy-pending.json').exists()}))`;
  if(input.action==='deploy'){
   const before=JSON.parse(await ssh.exec(guest,python(inspect),'',()=>{},180000));
   if(!before.httpHealthy||!before.servicesHealthy)throw Error('Existing guest services must be healthy');
   attempt.beforeStateHashes=before.stateHashes;save({});
   await ssh.exec(guest,python(fs.readFileSync('scripts/control-plane-deployment.py','utf8')),JSON.stringify(sources),()=>{},600000);
  }
  const after=JSON.parse(await ssh.exec(guest,python(inspect),'',()=>{},180000));
  const inventoryProbe=`import subprocess,json,os,time,pathlib,hashlib
environment=dict(os.environ);environment.pop('SSH_ORIGINAL_COMMAND',None)
started=time.monotonic()
result=subprocess.run(['python3','/usr/local/lib/sorna/control_plane.py','inventory-worker'],input=json.dumps({'command':'sorna-inventory-servers'}),capture_output=True,text=True,env=environment,timeout=60)
if result.returncode:raise ValueError('Guest inventory worker command failed')
value=json.loads(result.stdout);identity=json.loads(pathlib.Path('/etc/sorna/settings.json').read_text()).get('nodeId','main')
verified=set(value)=={'servers'} and isinstance(value['servers'],list) and len(value['servers'])==1 and value['servers'][0].get('id')==identity
state=pathlib.Path('/etc/sorna')
print(json.dumps({'serverInventoryCommandVerified':verified,'serverInventoryDurationMs':round((time.monotonic()-started)*1000),'inventoryStateHashes':{name:hashlib.sha256((state/name).read_bytes()).hexdigest() for name in ['settings.json','clients.json','xray.json']}}))`;
  const inventory=JSON.parse(await ssh.exec(guest,python(inventoryProbe),'',()=>{},90000));
  const sourceMatches=modules.every(name=>after.moduleHashes[name]===attempt.sourceHashes[name]);
  const statePreserved=attempt.beforeStateHashes&&Object.keys(attempt.beforeStateHashes).every(name=>after.stateHashes[name]===attempt.beforeStateHashes[name]&&inventory.inventoryStateHashes[name]===attempt.beforeStateHashes[name]);
  const result=sourceMatches&&statePreserved&&after.httpHealthy&&after.servicesHealthy&&!after.pendingDeployment&&inventory.serverInventoryCommandVerified?'PASS':'FAIL';
  save({...after,...inventory,result,sourceMatches,statePreserved,observedAt:new Date().toISOString()});console.log(JSON.stringify({result,sourceMatches,statePreserved,...after,...inventory}));
  if(result!=='PASS')process.exitCode=1;
 }catch(error){save({result:'UNKNOWN',error:error.message,observationEndedAt:new Date().toISOString()});throw error;}
 finally{guest?.end();host?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
