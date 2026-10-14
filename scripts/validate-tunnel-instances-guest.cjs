const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
const {labProfile}=require('./validation-lab-profile.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8')),profile=labProfile(input.labProfile);
 if(profile.name!=='protocol-upgrade')throw Error('Explicit protocol-upgrade guest required');
 const file='artifacts/feature-validation/tunnel-instances-guest.json';
 const previous=input.action==='inspect'?JSON.parse(fs.readFileSync(file,'utf8')):null;
 if(input.action!==undefined&&!['run','inspect'].includes(input.action))throw Error('Invalid test action');
 const attempt=previous||{startedAt:new Date().toISOString(),attemptId:crypto.randomBytes(5).toString('hex'),result:'RUNNING'};
 if(!/^[a-f0-9]{10}$/.test(attempt.attemptId||''))throw Error('Valid saved attempt identity required');
 const save=value=>fs.writeFileSync(file,JSON.stringify({...attempt,...value},null,2));save({});
 const python=source=>`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
 let jump,host,guest;
 try{
  for(const pin of [input.fingerprint,input.jump?.fingerprint])if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin||''))throw Error('Verified SSH identities required');
  jump=await ssh.connect(input.jump.target,(_,pin)=>pin===input.jump.fingerprint);
  const hostStream=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
  host=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint,hostStream);
  const status=await ssh.exec(host,`systemctl is-active ${profile.unit}`,'',()=>{},15000);
  if(status.trim()!=='active')throw Error('Existing validation guest is not active; no restart attempted');
  const identity=JSON.parse(await ssh.exec(host,python(`import json,pathlib,hashlib,base64;root=pathlib.Path('${profile.root}');state=json.loads((root/'state.json').read_text());assert state['imageSha256']=='6a81c37564db9b1ee84e141922625e1d7c5b389b99bb3c572e0243607d5bb4d2';key=(root/'host-key.pub').read_text().split()[1];print(json.dumps({'privateKey':(root/'client-key').read_text(),'fingerprint':'SHA256:'+base64.b64encode(hashlib.sha256(base64.b64decode(key)).digest()).decode().rstrip('=')}))`),'',()=>{},15000));
  const guestStream=await new Promise((resolve,reject)=>host.forwardOut('127.0.0.1',0,'127.0.0.1',profile.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
  guest=await ssh.connect({ip:'10.0.2.15',sshPort:22,sshUsername:'root',authMethod:'private_key',privateKey:identity.privateKey},(_,pin)=>pin===identity.fingerprint,guestStream);
  if(input.action==='inspect'){
   const report=JSON.parse(await ssh.exec(guest,python(`import pathlib;print(pathlib.Path('/etc/sorna/validation-tunnel-reports/${attempt.attemptId}.json').read_text())`),'',()=>{},30000));
   save({...report,observedAt:new Date().toISOString()});console.log(JSON.stringify(report));return;
  }
  const sources=Object.fromEntries(['tunnel_deploy','tunnel_firewall','tunnel_config','tunnel_binary','tunnel_pki'].map(name=>[name,fs.readFileSync('remote/'+name+'.py','utf8')]));
  const output=await ssh.exec(guest,python(fs.readFileSync('tests/tunnel-instances-guest-smoke.py','utf8')),JSON.stringify({sources,attemptId:attempt.attemptId}),()=>{},2400000);
  const report=JSON.parse(output.trim().split('\n').at(-1));
  for(const [name,source] of Object.entries(sources))if(report.sourceHashes?.[name]!==crypto.createHash('sha256').update(source).digest('hex'))throw Error('Runtime test source mismatch: '+name);
  save({...report,completedAt:new Date().toISOString()});console.log(JSON.stringify(report));
  if(report.result!=='PASS')process.exitCode=1;
 }catch(error){save({result:'UNKNOWN',error:error.message,observationEndedAt:new Date().toISOString()});throw error;}
 finally{guest?.end();host?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
