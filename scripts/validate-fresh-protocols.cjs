const {labProfile}=require('./validation-lab-profile.cjs');
const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const profile=labProfile(input.labProfile);let jump,host,guest;
 if(input.installationAttempt!==undefined&&!/^[a-z][a-z0-9-]{1,40}$/.test(input.installationAttempt))throw Error('Invalid installation attempt identifier');
 if(input.vmessTransport&&!['tcp','ws','grpc'].includes(input.vmessTransport))throw Error('Unsupported VMess validation transport');
 const candidateRequested=!!(input.testCandidate||input.testCustomRegistry||input.testVmess||input.recoverCustomRegistry);
 const reportFile='artifacts/feature-validation/'+(input.testVmess?('vmess-'+(input.vmessTransport||'tcp')+'-inbound.json'):input.testClock?'installation-clock.json':input.recoverCustomRegistry?'custom-inbound-recovery.json':input.testCustomRegistry?'custom-inbound-registry.json':candidateRequested?'candidate-ubuntu-protocols.json':'fresh-ubuntu-protocols.json').replace(/\.json$/,profile.reportSuffix+(input.installationAttempt?'-'+input.installationAttempt:'')+'.json');
 if(input.installationAttempt&&fs.existsSync(reportFile))throw Error('Existing recovery traffic evidence must not be overwritten');
 const attempt={startedAt:new Date().toISOString(),labProfile:profile.name,result:'RUNNING'};
 const save=value=>fs.writeFileSync(reportFile,JSON.stringify({...attempt,...value},null,2));
 save({});
 try{
 const installationEvidence='artifacts/feature-validation/fresh-ubuntu-24'+profile.reportSuffix+(input.installationAttempt?'-'+input.installationAttempt:'')+'.json';
 const installation=JSON.parse(fs.readFileSync(installationEvidence,'utf8'));
 if(input.installationAttempt&&!installation.recoveryOf)throw Error('Expected explicit recovery installation evidence');
 if(installation.result!=='PASS')throw Error('The existing fresh installation must finish successfully before traffic testing');
 for(const pin of [input.fingerprint,input.jump?.fingerprint])if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin||''))throw Error('Verified host fingerprints required');
 const python=source=>`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
  jump=await ssh.connect(input.jump.target,(_,fp)=>fp===input.jump.fingerprint);
  const socket=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
  host=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint,socket);
  const keys=JSON.parse(await ssh.exec(host,python(`import json,pathlib; p=pathlib.Path('${profile.root}'); print(json.dumps({'privateKey':(p/'client-key').read_text(),'hostKey':(p/'host-key.pub').read_text().split()[1],'imageSha256':json.loads((p/'state.json').read_text())['imageSha256']}))`),'',()=>{},15000));
  if(keys.imageSha256!==installation.imageSha256)throw Error('Validation guest image differs from the installed guest evidence');
  const fingerprint='SHA256:'+crypto.createHash('sha256').update(Buffer.from(keys.hostKey,'base64')).digest('base64').replace(/=+$/,'');
  const deadline=Date.now()+15*60000;
  while(!guest){
   try{
    const stream=await new Promise((resolve,reject)=>host.forwardOut('127.0.0.1',0,'127.0.0.1',profile.sshPort,(error,value)=>error?reject(error):resolve(value)));
    guest=await ssh.connect({ip:'10.0.2.15',sshPort:22,sshUsername:'root',authMethod:'private_key',privateKey:keys.privateKey},(_,fp)=>fp===fingerprint,stream);
   }catch(error){if(Date.now()>deadline)throw Error('Existing guest SSH did not become ready; installation was not repeated');await new Promise(resolve=>setTimeout(resolve,5000));}
  }
  let installedSourceEvidence;
  if(profile.name!=='historical'){
   const manifest=JSON.parse(fs.readFileSync('artifacts/feature-validation/windows-bundle-integrity.json','utf8'));
   if(manifest.status!=='PASS')throw Error('Current package source integrity must pass before release validation');
   const expected={};
   for(const name of ['control_plane.py','tunnel_config.py','tunnel_binary.py','tunnel_pki.py','tunnel_deploy.py','tunnel_firewall.py','prepare_installation.py','provision.py']){
    const bytes=fs.readFileSync('remote/'+name),hash=crypto.createHash('sha256').update(bytes).digest('hex');
    if(!manifest.checks.some(row=>row.file==='remote/'+name&&row.sha256===hash))throw Error('Source differs from packaged release: '+name);
    expected[(name==='prepare_installation.py'||name==='provision.py'?'/root/sorna vpn/':'/usr/local/lib/sorna/')+name]=hash;
   }
   const verification="import json,sys,pathlib,hashlib; expected=json.load(sys.stdin); actual={name:hashlib.sha256(pathlib.Path(name).read_bytes()).hexdigest() for name in expected}; assert actual==expected,'Installed source differs from the packaged release'; print(json.dumps({'matchedFiles':len(actual),'sha256':actual}))";
   installedSourceEvidence=JSON.parse(await ssh.exec(guest,python(verification),JSON.stringify(expected),()=>{},30000));
   installedSourceEvidence.setupSha256=manifest.installerSha256;
  }
  const candidateSource=input.testCandidate||input.testCustomRegistry||input.testVmess||input.recoverCustomRegistry?fs.readFileSync('remote/control_plane.py','utf8'):undefined;
  const allProtocols=['all-protocols','release-all-protocols'].includes(profile.name);
  const smoke=allProtocols?'tests/all-protocol-server-smoke.py':input.testClock?'tests/installation-clock-server-smoke.py':input.recoverCustomRegistry?'tests/recover-custom-inbound-smoke.py':input.testCustomRegistry||input.testVmess?'tests/custom-inbound-registry-server-smoke.py':'tests/fresh-protocol-server-smoke.py';
  const output=await ssh.exec(guest,python(fs.readFileSync(smoke,'utf8')),JSON.stringify({baseSource:allProtocols?fs.readFileSync('tests/fresh-protocol-server-smoke.py','utf8'):undefined,testVmess:!!input.testVmess,vmessTransport:input.vmessTransport||'tcp',clockSource:input.testClock?fs.readFileSync('remote/prepare_installation.py','utf8'):undefined,wireguardSource:fs.readFileSync('tests/wireguard-server-smoke.py','utf8'),candidateSource}),()=>{},900000);
  const report={checkedAt:new Date().toISOString(),labProfile:profile.name,installationEvidence,installationRecoveryOf:installation.recoveryOf||null,installationStartedAt:installation.startedAt,installedSourceEvidence,...JSON.parse(output.trim().split('\n').at(-1))};
  if(input.testClock&&report.clockSourceSha256!==crypto.createHash('sha256').update(fs.readFileSync('remote/prepare_installation.py')).digest('hex'))throw Error('Clock source differs from the tested candidate');
  if(candidateSource&&!input.recoverCustomRegistry&&report.sourceSha256!==crypto.createHash('sha256').update(candidateSource).digest('hex'))throw Error('Tested candidate differs from the submitted source');
  save(report);console.log(JSON.stringify(report,null,2));
 }catch(error){save({result:'FAIL',completedAt:new Date().toISOString(),error:error.message});throw error;}
 finally{guest?.end();host?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
