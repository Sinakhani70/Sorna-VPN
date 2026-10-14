const {labProfile}=require('./validation-lab-profile.cjs');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
const {installation}=require('../desktop/validation.cjs');
const {preflightAll}=require('../desktop/cluster-preflight.cjs');
const {prepareServers}=require('../desktop/installation-start.cjs');
const {provisionNodes}=require('../desktop/node-provisioning.cjs');
const {hysteriaArtifacts}=require('../desktop/protocol-artifacts.cjs');
(async()=>{
 const d=JSON.parse(fs.readFileSync(0,'utf8'));const profile=labProfile(d.labProfile);let main,host,guest;
 if(d.reportAttempt!==undefined&&!/^[a-z][a-z0-9-]{1,40}$/.test(d.reportAttempt))throw Error('Invalid validation attempt identifier');
 const originalReport='artifacts/feature-validation/fresh-ubuntu-24'+profile.reportSuffix+'.json';
 const reportFile=originalReport.replace(/\.json$/,d.reportAttempt?'-'+d.reportAttempt+'.json':'.json');
 if(fs.existsSync(reportFile))throw Error('Existing validation evidence must not be overwritten');
 if(d.reportAttempt&&(!fs.existsSync(originalReport)||JSON.parse(fs.readFileSync(originalReport,'utf8')).result!=='FAIL'))throw Error('A recovery attempt requires an existing failed report');
 const report={startedAt:new Date().toISOString(),result:'RUNNING',scope:'Fresh isolated Ubuntu 24.04 amd64 VM; real SSH production preparation and provisioning; public domain, ACME, multi-node installation and Windows UI clicks excluded',events:[]};
 if(d.reportAttempt){report.recoveryOf=originalReport;report.scope='Recovery on the existing isolated Ubuntu 24.04 VM after a failed attempt; not a clean first-attempt installation; public domain, ACME, multi-node installation and Windows UI clicks excluded';}
 const save=()=>fs.writeFileSync(reportFile,JSON.stringify(report,null,2));
 const notify=event=>{report.events.push(event);save();console.log(JSON.stringify(event));};
 const python=code=>`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(code).toString('base64')}'))"`;
 for(const pin of [d.fingerprint,d.jump?.fingerprint])if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin||''))throw Error('Verified host fingerprints required');
 save();
 try{
  main=await ssh.connect(d.jump.target,(_,fp)=>fp===d.jump.fingerprint);
  const socket=await new Promise((resolve,reject)=>main.forwardOut('127.0.0.1',0,d.target.ip,d.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
  host=await ssh.connect(d.target,(_,fp)=>fp===d.fingerprint,socket);
  const identity=JSON.parse(await ssh.exec(host,python(`import json,pathlib,hashlib,base64; p=pathlib.Path('${profile.root}'); key=(p/'host-key.pub').read_text().split()[1]; print(json.dumps({'privateKey':(p/'client-key').read_text(),'fingerprint':'SHA256:'+base64.b64encode(hashlib.sha256(base64.b64decode(key)).digest()).decode().rstrip('='),'state':json.loads((p/'state.json').read_text())}))`),'',()=>{},15000));
  if(identity.state.phase!=='guest-booting')throw Error('Expected the validation guest boot phase; inspect the existing lab before proceeding');
  const checkGuestRunning=async()=>{
   const status=await ssh.exec(host,`systemctl show ${profile.unit} --property=ActiveState --property=MainPID`,'',()=>{},15000);
   const values=Object.fromEntries(status.trim().split(/\r?\n/).map(line=>line.split('=')));
   if(values.ActiveState!=='active'||!/^\d+$/.test(values.MainPID||'')||Number(values.MainPID)<=0)throw Error('Validation VM is not running; existing disk was not recreated');
   report.guestRuntime={activeState:values.ActiveState,pid:Number(values.MainPID),checkedAt:new Date().toISOString()};save();
  };
  await checkGuestRunning();
  const target={ip:'10.0.2.15',sshPort:22,sshUsername:'root',authMethod:'private_key',privateKey:identity.privateKey,name:'Fresh Ubuntu 24 validation'};
  const deadline=Date.now()+15*60000;
  while(!guest){
   let identityMismatch=false;
   try{
    const stream=await new Promise((resolve,reject)=>host.forwardOut('127.0.0.1',0,'127.0.0.1',profile.sshPort,(error,value)=>error?reject(error):resolve(value)));
    guest=await ssh.connect(target,(_,fp)=>{identityMismatch=fp!==identity.fingerprint;return !identityMismatch;},stream);
   }catch(error){if(identityMismatch)throw Error('Validation guest SSH identity mismatch');await checkGuestRunning();if(Date.now()>deadline)throw Error('Validation guest SSH did not become ready');await new Promise(resolve=>setTimeout(resolve,5000));}
  }
  const adminPassword=crypto.randomBytes(24).toString('base64url');
  await ssh.exec(guest,'cloud-init status --wait','',()=>{},900000);
  if(d.reportAttempt)await ssh.exec(guest,python(`import pathlib
busy=[]
for p in pathlib.Path('/proc').glob('[0-9]*'):
 try:
  if (p/'comm').read_text().strip() in ['apt-get','dpkg']:busy.append(p.name)
 except OSError:pass
assert not busy,'Existing package operation is still running; do not restart'
`),'',()=>{},30000);
  const selectedProtocolIds=d.selectedProtocolIds||(profile.name==='protocol-upgrade'?['vless-reality','vless-ws-tls','trojan-tls','wireguard','ssh-direct','ssh-tls']:['all-protocols','release-all-protocols'].includes(profile.name)?['vless-reality','vless-ws-tls','trojan-tls','wireguard','ssh-direct','ssh-tls','shadowsocks-2022','hysteria2']:['vless-reality','wireguard','ssh-direct']);
  const needsTls=selectedProtocolIds.some(id=>['vless-ws-tls','trojan-tls','ssh-tls','hysteria2'].includes(id));
  let certificateMaterial=d.certificateMaterial;
  if(d.reuseJumpCertificate)throw Error('Production certificate transfer is not authorized by this validator');
  if(needsTls&&d.createLabCertificate===true){
   if(certificateMaterial||!['all-protocols','protocol-upgrade','release-all-protocols'].includes(profile.name))throw Error('Lab certificate requires an isolated TLS validation profile and no other certificate source');
   const certificateSource=fs.readFileSync('tests/create-lab-certificate.py','utf8');
   certificateMaterial=JSON.parse(await ssh.exec(guest,python(certificateSource),'',()=>{},420000));
   report.certificateSource='Disposable guest-only test CA; public trust and ACME issuance excluded';
  }
  if(needsTls&&!certificateMaterial)throw Error('TLS protocol validation in the isolated guest requires explicit trusted certificate material; this is not an ACME test');
  const draft=installation.parse({mainServer:target,multiLocationEnabled:false,additionalServers:[],tunnelEnabled:false,preferredRealityPort:18443,selectedProtocolIds,webPanel:{username:'validation_admin',password:adminPassword,confirmPassword:adminPassword,port:18445,enableTls:false,domain:needsTls?certificateMaterial.domain:''},dns:{preset:'cloudflare',primaryDns:'1.1.1.1',secondaryDns:'1.0.0.1',customServers:[],enableDoh:false,enableDot:false}});
  report.selectedProtocolIds=selectedProtocolIds;report.sharedCertificateProvided=needsTls;save();
  const transport={...ssh,connect:async()=>guest};
  const reconnect=async()=>{
   const stream=await new Promise((resolve,reject)=>host.forwardOut('127.0.0.1',0,'127.0.0.1',profile.sshPort,(error,value)=>error?reject(error):resolve(value)));
   guest=await ssh.connect(target,(_,fp)=>fp===identity.fingerprint,stream);return guest;
  };
  const nodes=await preflightAll(draft,(_,fp)=>fp===identity.fingerprint,notify,transport);
  if(nodes[0].info.installed)throw Error('Guest is already installed; refusing to call this a fresh installation');
  report.freshPreflight=nodes[0].info;report.imageSha256=identity.state.imageSha256;save();
  await prepareServers(nodes,fs.readFileSync('remote/prepare_installation.py','utf8'),transport,notify,{reconnect});
  const webAssets={},dist=path.resolve('dist');
  function assets(directory){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isDirectory())assets(file);else webAssets[path.relative(dist,file).split(path.sep).join('/')]=fs.readFileSync(file).toString('base64');}}
  assets(dist);
  await provisionNodes(draft,nodes,{provisionSource:fs.readFileSync('remote/provision.py','utf8'),controlPlaneSource:fs.readFileSync('remote/control_plane.py','utf8'),webAssets,...(selectedProtocolIds.includes('hysteria2')?{hysteriaArtifacts:hysteriaArtifacts()}:{}),...(needsTls?{certificateMaterial}:{})},notify,transport,{reconnect});
  const verify="import sys,json,pathlib,subprocess,socket; selected=json.load(sys.stdin); sys.path.insert(0,'/usr/local/lib/sorna'); import control_plane as p; root=pathlib.Path('/root/sorna vpn'); assert json.loads(pathlib.Path('/etc/sorna/installation.json').read_text())['state']=='completed'; assert root.stat().st_mode&0o777==0o700; mtu=subprocess.check_output(['cat','/sys/class/net/sorna0/mtu'],text=True).strip() if 'wireguard' in selected else None; assert mtu is None or mtu=='1280'; assert socket.getaddrinfo('example.com',80); protocols=p.rpc('getProtocols',[]); assert {row['id'] for row in protocols}==set(selected); services=p.service_health(p.load('settings.json')); assert all(services.values()); print(json.dumps({'installationCompleted':True,'workspacePrivate':True,'wireguardMtu':int(mtu) if mtu else None,'dnsResolution':True,'protocolCount':len(protocols),'serviceHealth':services}))";
  report.verification=JSON.parse(await ssh.exec(guest,python(verify),JSON.stringify(selectedProtocolIds),()=>{},30000));
  if(report.verification.protocolCount!==selectedProtocolIds.length)throw Error('Installed protocol count differs from selected protocols');
  report.result='PASS';report.completedAt=new Date().toISOString();save();console.log(JSON.stringify({result:report.result,verification:report.verification}));
 }catch(error){report.result='FAIL';report.error=error.message;report.completedAt=new Date().toISOString();save();throw error;}
 finally{guest?.end();host?.end();main?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
