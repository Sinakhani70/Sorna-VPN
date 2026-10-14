const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
const {labProfile}=require('./validation-lab-profile.cjs');
const {installation}=require('../desktop/validation.cjs');
const {preflightAll}=require('../desktop/cluster-preflight.cjs');
const {prepareServers}=require('../desktop/installation-start.cjs');
const {provisionNodes}=require('../desktop/node-provisioning.cjs');
const {hysteriaArtifacts}=require('../desktop/protocol-artifacts.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const profile=labProfile(input.labProfile);
 if(profile.name!=='protocol-upgrade')throw Error('Only the isolated protocol-upgrade guest is supported');
 const reportFile='artifacts/feature-validation/protocol-upgrade.json';
 const report={startedAt:new Date().toISOString(),result:'RUNNING',scope:'Real six-to-eight protocol installation upgrade in an isolated Ubuntu guest; public ACME, public reachability and process interruption excluded',events:[]};
 const save=()=>fs.writeFileSync(reportFile,JSON.stringify(report,null,2));save();
 const notify=event=>{report.events.push(event);save();console.log(JSON.stringify(event));};
 const python=source=>`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
 const digest=content=>crypto.createHash('sha256').update(content).digest('hex');
 let jump,host,guest;
 try{
  if(input.resumeFixture!==undefined&&typeof input.resumeFixture!=='boolean')throw Error('resumeFixture must be boolean');
  const baseline=JSON.parse(fs.readFileSync('artifacts/feature-validation/fresh-ubuntu-24'+profile.reportSuffix+'.json','utf8'));
  if(baseline.result!=='PASS'||baseline.verification?.protocolCount!==6)throw Error('Completed fresh six-protocol baseline required');
  for(const pin of [input.fingerprint,input.jump?.fingerprint])if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin||''))throw Error('Verified host identities required');
  const manifest=JSON.parse(fs.readFileSync('artifacts/feature-validation/windows-bundle-integrity.json','utf8'));
  const setup=fs.readFileSync('artifacts/windows/Sorna VPN Setup 0.0.0.exe');
  if(manifest.status!=='PASS'||digest(setup)!==manifest.installerSha256)throw Error('Current verified Windows package required');
  for(const row of manifest.checks)if(digest(fs.readFileSync(row.file))!==row.sha256)throw Error('Source drift from packaged installer: '+row.file);
  report.installerSha256=manifest.installerSha256;save();
  jump=await ssh.connect(input.jump.target,(_,fp)=>fp===input.jump.fingerprint);
  const hostStream=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
  host=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint,hostStream);
  const identity=JSON.parse(await ssh.exec(host,python(`import json,pathlib,hashlib,base64;root=pathlib.Path('${profile.root}');key=(root/'host-key.pub').read_text().split()[1];print(json.dumps({'privateKey':(root/'client-key').read_text(),'fingerprint':'SHA256:'+base64.b64encode(hashlib.sha256(base64.b64decode(key)).digest()).decode().rstrip('='),'imageSha256':json.loads((root/'state.json').read_text())['imageSha256']}))`),'',()=>{},15000));
  if(identity.imageSha256!==baseline.imageSha256)throw Error('Guest image differs from baseline evidence');
  const checkGuestRunning=async()=>{
   const status=await ssh.exec(host,`systemctl show ${profile.unit} --property=ActiveState --property=MainPID`,'',()=>{},15000);
   const values=Object.fromEntries(status.trim().split(/\r?\n/).map(line=>line.split('=')));
   if(values.ActiveState!=='active'||!/^\d+$/.test(values.MainPID||'')||Number(values.MainPID)<=0)throw Error('Existing validation guest is not running');
   report.guestRuntime={activeState:values.ActiveState,pid:Number(values.MainPID),checkedAt:new Date().toISOString()};save();
  };
  await checkGuestRunning();
  const target={ip:'10.0.2.15',sshPort:22,sshUsername:'root',authMethod:'private_key',privateKey:identity.privateKey,name:'Protocol upgrade validation'};
  const deadline=Date.now()+15*60000;
  while(!guest){
   let identityMismatch=false;
   try{
    const guestStream=await new Promise((resolve,reject)=>host.forwardOut('127.0.0.1',0,'127.0.0.1',profile.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
    guest=await ssh.connect(target,(_,fp)=>{identityMismatch=fp!==identity.fingerprint;return !identityMismatch;},guestStream);
   }catch(error){
    if(identityMismatch)throw Error('Validation guest SSH identity mismatch');
    await checkGuestRunning();
    if(Date.now()>deadline)throw Error('Guest SSH readiness deadline exceeded; inspect existing guest before retrying');
    await new Promise(resolve=>setTimeout(resolve,5000));
   }
  }
  const certificate=JSON.parse(await ssh.exec(guest,python("import json,pathlib;assert 'DataSourceNoCloud' in pathlib.Path('/var/lib/cloud/instance/datasource').read_text();s=json.loads(pathlib.Path('/etc/sorna/settings.json').read_text());assert s['host']=='10.0.2.15' and s['domain']=='sorna-validation.invalid';r=pathlib.Path('/etc/letsencrypt/live/sorna-validation.invalid');print(json.dumps({'domain':s['domain'],'fullchain':(r/'fullchain.pem').read_text(),'privateKey':(r/'privkey.pem').read_text()}))"),'',()=>{},30000));
  const password=crypto.randomBytes(24).toString('base64url');
  const draft=installation.parse({mainServer:target,multiLocationEnabled:false,additionalServers:[],tunnelEnabled:false,preferredRealityPort:18443,selectedProtocolIds:['vless-reality','vless-ws-tls','trojan-tls','wireguard','ssh-direct','ssh-tls','shadowsocks-2022','hysteria2'],webPanel:{username:'validation_admin',password,confirmPassword:password,port:18445,enableTls:false,domain:certificate.domain},dns:{preset:'cloudflare',primaryDns:'1.1.1.1',secondaryDns:'1.0.0.1',customServers:[],enableDoh:false,enableDot:false}});
  const transport={...ssh,connect:async()=>guest};
  const reconnect=async()=>{
   const stream=await new Promise((resolve,reject)=>host.forwardOut('127.0.0.1',0,'127.0.0.1',profile.sshPort,(error,value)=>error?reject(error):resolve(value)));
   guest=await ssh.connect(target,(_,fp)=>fp===identity.fingerprint,stream);return guest;
  };
  const nodes=await preflightAll(draft,(_,fp)=>fp===identity.fingerprint,notify,transport);
  const fixture=fs.readFileSync('tests/protocol-upgrade-fixture.py','utf8');
  report.fixture=JSON.parse(await ssh.exec(guest,python(fixture),JSON.stringify({action:input.resumeFixture===true?'resume':'prepare'}),()=>{},180000));save();
  await prepareServers(nodes,fs.readFileSync('remote/prepare_installation.py','utf8'),transport,notify,{reconnect});
  const webAssets={},dist=path.resolve('dist');
  function assets(directory){for(const entry of fs.readdirSync(directory,{withFileTypes:true})){const file=path.join(directory,entry.name);if(entry.isDirectory())assets(file);else webAssets[path.relative(dist,file).split(path.sep).join('/')]=fs.readFileSync(file).toString('base64');}}
  assets(dist);
  await provisionNodes(draft,nodes,{provisionSource:fs.readFileSync('remote/provision.py','utf8'),controlPlaneSource:fs.readFileSync('remote/control_plane.py','utf8'),webAssets,hysteriaArtifacts:hysteriaArtifacts(),certificateMaterial:certificate},notify,transport,{reconnect});
  report.verification=JSON.parse(await ssh.exec(guest,python(fixture),JSON.stringify({action:'verify'}),()=>{},180000));save();
  const moduleNames=['provision.py','control_plane.py','prepare_installation.py','tunnel_config.py','tunnel_binary.py','tunnel_pki.py','tunnel_deploy.py','tunnel_firewall.py'];
  const actual=JSON.parse(await ssh.exec(guest,python("import json,pathlib,hashlib,sys;names=json.load(sys.stdin);print(json.dumps({name:hashlib.sha256((pathlib.Path('/root/sorna vpn')/name if name=='prepare_installation.py' else pathlib.Path('/usr/local/lib/sorna')/name).read_bytes()).hexdigest() for name in names}))"),JSON.stringify(moduleNames),()=>{},30000));
  for(const name of moduleNames)if(actual[name]!==digest(fs.readFileSync('remote/'+name)))throw Error('Deployed source mismatch: '+name);
  report.sourceFilesMatched=moduleNames.length;save();
  const traffic={baseSource:fs.readFileSync('tests/fresh-protocol-server-smoke.py','utf8'),wireguardSource:fs.readFileSync('tests/wireguard-server-smoke.py','utf8')};
  report.traffic=JSON.parse((await ssh.exec(guest,python(fs.readFileSync('tests/all-protocol-server-smoke.py','utf8')),JSON.stringify(traffic),()=>{},1800000)).trim().split('\n').at(-1));save();
  report.cleanup=JSON.parse(await ssh.exec(guest,python(fixture),JSON.stringify({action:'cleanup'}),()=>{},180000));
  report.result='PASS';report.completedAt=new Date().toISOString();save();console.log(JSON.stringify({result:'PASS',verification:report.verification,traffic:report.traffic,cleanup:report.cleanup}));
 }catch(error){report.result='FAIL';report.error=error.message;report.completedAt=new Date().toISOString();save();throw error;}
 finally{guest?.end();host?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
