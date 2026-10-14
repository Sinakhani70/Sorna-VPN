// Fixed, isolated canary for the internal two-host creation coordinator.
const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
const python=source=>`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const mode=input.mode||'standard';
 const webApi=input.transport==='web-api';
 if(input.transport!==undefined&&!webApi)throw Error('Unsupported canary transport');
 if(webApi&&(!input.username||!input.password))throw Error('Existing panel admin credentials required');
 if(!['standard','reverse'].includes(mode))throw Error('Fixed canary mode required');
 const file=`artifacts/feature-validation/${webApi?'web-api-':''}created-tunnel-${mode}.json`;
 const forwardedPort=(mode==='standard'?51823:51824)+(webApi?2:0),relayPort=(mode==='standard'?24446:24447)+(webApi?2:0);
 if(!['run','inspect','remove','resume'].includes(input.action)||input.action==='resume'&&!webApi)throw Error('Explicit canary action required');
 if(input.main?.target?.ip!=='155.103.69.51'||input.entry?.target?.ip!=='91.107.186.66')throw Error('Fixed test endpoints required');
 for(const endpoint of [input.main,input.entry])if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(endpoint.fingerprint||''))throw Error('Verified host identity required');
 let main,entry,report;
 const save=value=>{report={...report,...value};fs.writeFileSync(file,JSON.stringify(report,null,2));};
 try{
  main=await ssh.connect(input.main.target,(_,pin)=>pin===input.main.fingerprint);
  const stream=await new Promise((resolve,reject)=>main.forwardOut('127.0.0.1',0,input.entry.target.ip,input.entry.target.sshPort,(error,value)=>error?reject(error):resolve(value)));
  entry=await ssh.connect(input.entry.target,(_,pin)=>pin===input.entry.fingerprint,stream);
  if(input.action==='run'){
   if(fs.existsSync(file))throw Error('Inspect existing canary report before another run');
   const id=webApi?'web-'+crypto.randomBytes(16).toString('hex'):'validation-created-'+crypto.randomBytes(6).toString('hex');
   report={startedAt:new Date().toISOString(),result:'RUNNING',scope:`Real two-host ${mode} WireGuard-port relay creation and live service/TLS health; no client handshake or web form`,definition:{id,managedInstanceId:id,name:'Creation coordinator validation',type:mode,entryServerId:'exit-de',exitServerId:'main',ports:{wireguard:forwardedPort},targetPorts:{wireguard:51820},protocolTypes:{},relayPort,entryGeneration:'generation-'+crypto.randomBytes(12).toString('hex'),exitGeneration:'generation-'+crypto.randomBytes(12).toString('hex')}};
   save({});
   if(webApi){
    report.scope=`Authenticated HTTP panel RPC through pinned SSH; real two-host ${mode} creation and live service/TLS health; browser submit and client handshake are separate checks`;
    for(const role of ['entry','exit'])report.definition[role+'Generation']='generation-'+crypto.createHash('sha256').update(id+':'+role).digest('hex').slice(0,24);
    save({});
   }
  }else report=JSON.parse(fs.readFileSync(file,'utf8'));
  const definition=report.definition;
  if(!(webApi?/^web-[a-f0-9]{32}$/:/^validation-created-[a-f0-9]{12}$/).test(definition.id)||definition.type!==mode||definition.entryServerId!=='exit-de'||definition.exitServerId!=='main'||definition.ports.wireguard!==forwardedPort||definition.relayPort!==relayPort)throw Error('Canary identity differs');
  const callWeb=async(method,args)=>{
   const source=`import json,sys,urllib.request
d=json.loads(sys.stdin.readline());cookie=''
def request(path,body):
 global cookie
 req=urllib.request.Request('http://127.0.0.1:8091'+path,data=json.dumps(body).encode(),headers={'Content-Type':'application/json','Cookie':cookie},method='POST')
 with urllib.request.urlopen(req,timeout=540) as response:
  if path=='/api/login':cookie=response.headers.get('Set-Cookie','').split(';')[0]
  return json.load(response)
try:
 request('/api/login',{'username':d['username'],'password':d['password']})
 result=request('/api/rpc',{'method':d['method'],'args':d['args']})['result']
 print(json.dumps(result))
finally:
 if cookie:request('/api/logout',{})
`;
   return JSON.parse(await ssh.exec(main,python(source),JSON.stringify({username:input.username,password:input.password,method,args})+'\n',()=>{},600000));
  };
  const expected=crypto.createHash('sha256').update(fs.readFileSync('remote/control_plane.py')).digest('hex');
  const inspect=`import sys,json,pathlib,hashlib,subprocess
sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p
d=json.load(sys.stdin);identifier=d['id'];root=pathlib.Path('/etc/sorna');unit='sorna-tunnel-'+identifier
names=['settings.json','clients.json','xray.json']
print(json.dumps({'sourceHash':hashlib.sha256(pathlib.Path(p.__file__).read_bytes()).hexdigest(),'stateHashes':{name:hashlib.sha256((root/name).read_bytes()).hexdigest() for name in names},'registry':next((row for row in p.load('inventory-tunnels.json',[]) if row['id']==identifier),None),'active':subprocess.run(['systemctl','is-active','--quiet',unit],capture_output=True).returncode==0,'enabled':subprocess.run(['systemctl','is-enabled','--quiet',unit],capture_output=True).returncode==0,'listeners':{transport:sorted({int(line.split()[3].rsplit(':',1)[-1]) for line in subprocess.run(['ss','-H','-ltn' if transport=='tcp' else '-lun'],capture_output=True,text=True,check=True).stdout.splitlines() if len(line.split())>3}) for transport in ['tcp','udp']},'pending':p.load('tunnel-create-pending.json',{}).get('phase')}))`;
  const read=connection=>ssh.exec(connection,python(inspect),JSON.stringify({id:definition.id}),()=>{},60000).then(JSON.parse);
  if(input.action==='run'){
   const before={main:await read(main),entry:await read(entry)};
   if(Object.values(before).some(row=>row.sourceHash!==expected||row.registry||row.active||row.enabled))throw Error('Canary requires matching source and absent service/registry');
   if(before.entry.listeners.udp.includes(forwardedPort)||before[mode==='standard'?'main':'entry'].listeners.tcp.includes(relayPort))throw Error('Canary ports are already in use');
   if(before.main.pending&&!['completed','cancelled'].includes(before.main.pending))throw Error('Existing creation requires recovery');
   save({before});
   const source="import sys,json;sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p;print(json.dumps(p.coordinate_tunnel_creation(json.load(sys.stdin))))";
   const request=Object.fromEntries(['id','name','type','entryServerId','exitServerId','ports','relayPort'].map(key=>[key,definition[key]]));
   const result=webApi?await callWeb('createTunnel',[request]):JSON.parse(await ssh.exec(main,python(source),JSON.stringify(definition),()=>{},600000));
   if(result.success!==true||result.completed!==true||result.id!==definition.id)throw Error('Creation not acknowledged');
  }
  if(input.action==='remove'){
   const source="import sys,json;sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p;print(json.dumps(p.remove_installed_tunnel(json.load(sys.stdin)['id'])))";
   if(webApi)await callWeb('removeTunnel',[definition.id]);
   else await ssh.exec(main,python(source),JSON.stringify({id:definition.id}),()=>{},600000);
  }
  if(input.action==='resume'){
   const result=await callWeb('resumeTunnelCreation',[]);
   if(result.success!==true||result.completed!==true||result.id!==definition.id)throw Error('HTTP resume not acknowledged');
   save({httpResumeVerified:true});
  }
  const after={main:await read(main),entry:await read(entry)};
  const preserved=Object.keys(after).every(node=>Object.entries(report.before[node].stateHashes).every(([name,hash])=>after[node].stateHashes[name]===hash));
  const absent=Object.values(after).every(row=>!row.registry&&!row.active&&!row.enabled);
  let health;
  if(input.action!=='remove'){
   const source="import sys,json;sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p;d=json.load(sys.stdin);print(json.dumps({node:p.tunnel_peer_call(node,d['id'],{'operation':'health'}) for node in ['exit-de','main']}))";
   health=JSON.parse(await ssh.exec(main,python(source),JSON.stringify({id:definition.id}),()=>{},180000));
  }
  const healthy=health&&Object.entries(health).every(([node,row])=>row.success===true&&row.serviceActive===true&&row.listenersVerified===true&&row.generation===definition[node==='main'?'exitGeneration':'entryGeneration']&&(node===(mode==='standard'?'main':'exit-de')||row.peerTlsVerified===true));
  const pass=preserved&&Object.values(after).every(row=>row.sourceHash===expected)&&(input.action==='remove'?absent:healthy&&Object.values(after).every(row=>row.registry?.id===definition.id&&row.active&&row.enabled));
  save({result:pass?'PASS':'FAIL',checkedAt:new Date().toISOString(),sourceHash:expected,after,health,statePreserved:preserved,...(input.action==='remove'?{removed:absent}:{creationVerified:!!healthy})});
  console.log(JSON.stringify({result:report.result,id:definition.id,statePreserved:preserved,creationVerified:report.creationVerified,removed:report.removed}));
  if(!pass)process.exitCode=1;
 }catch(error){if(report)save({result:'UNKNOWN',error:error.message});throw error;}
 finally{entry?.end();main?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
