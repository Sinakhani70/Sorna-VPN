const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));let connection,jump;
 if(!['baseline','inspect'].includes(input.action))throw Error('Explicit read-only action required');
 if(input.evidenceId!==undefined&&!/^[a-z0-9][a-z0-9-]{0,47}$/.test(input.evidenceId))throw Error('Invalid deployment evidence identifier');
 const key=crypto.createHash('sha256').update(input.target.ip).digest('hex').slice(0,12);
 const suffix=input.evidenceId?'-'+input.evidenceId:'';
 const baselineFile=`artifacts/feature-validation/control-plane-baseline-${key}${suffix}.json`;
 const reportFile=`artifacts/feature-validation/control-plane-deployment-${key}${suffix}.json`;
 if(input.action==='baseline'&&fs.existsSync(baselineFile))throw Error('Existing baseline is retained; do not overwrite deployment evidence');
 const modules=['control_plane.py','tunnel_deploy.py','tunnel_config.py','tunnel_binary.py','tunnel_firewall.py'];
 const expected=Object.fromEntries(modules.map(name=>[name,crypto.createHash('sha256').update(fs.readFileSync('remote/'+name)).digest('hex')]));
 try{
  for(const pin of [input.fingerprint,input.jump?.fingerprint].filter(Boolean))if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin))throw Error('Verified SSH identity required');
  if(!input.fingerprint||input.jump&&!input.jump.fingerprint)throw Error('Verified SSH identity required');
  let stream;
  if(input.jump){jump=await ssh.connect(input.jump.target,(_,pin)=>pin===input.jump.fingerprint);stream=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,value)=>error?reject(error):resolve(value)));}
  connection=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint,stream);
  const source=`import pathlib,json,hashlib,sys,urllib.request
sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p
root=pathlib.Path('/etc/sorna');modules=${JSON.stringify(modules)}
with urllib.request.urlopen('http://127.0.0.1:8091/api/health',timeout=5) as response:healthy=response.status==200
servers=p.cluster_server_inventory();tunnels=p.cluster_tunnel_inventory();settings=p.load('settings.json',{})
names=['settings.json','clients.json','xray.json','inventory-tunnels.json']
print(json.dumps({'nodeId':settings.get('nodeId','main'),'moduleHashes':{name:hashlib.sha256((pathlib.Path('/usr/local/lib/sorna')/name).read_bytes()).hexdigest() for name in modules},'stateHashes':{name:hashlib.sha256((root/name).read_bytes()).hexdigest() if (root/name).exists() else None for name in names},'httpHealthy':healthy,'pendingDeployment':(root/'control-plane-deploy-pending.json').exists(),'clientCount':len(p.load('clients.json',[])),'servers':[{'id':row['id'],'status':row['status'],'serviceHealth':row.get('serviceHealth',{})} for row in servers],'tunnels':[{'id':row['id'],'status':row['status'],'reconnectState':row.get('reconnectState'),'serviceHealth':row.get('serviceHealth',{})} for row in tunnels]}))`;
  const value=JSON.parse(await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,'',()=>{},90000));
  const report={checkedAt:new Date().toISOString(),host:input.target.ip,...value};
  if(input.action==='baseline'){fs.writeFileSync(baselineFile,JSON.stringify(report,null,2));console.log(JSON.stringify({result:'BASELINE',...report}));return;}
  const before=JSON.parse(fs.readFileSync(baselineFile,'utf8'));
  report.sourceMatches=modules.every(name=>value.moduleHashes[name]===expected[name]);
  report.statePreserved=Object.keys(before.stateHashes).every(name=>before.stateHashes[name]===value.stateHashes[name]);
  report.result=report.sourceMatches&&report.statePreserved&&value.httpHealthy&&!value.pendingDeployment&&value.servers.every(row=>row.status==='healthy')&&value.tunnels.every(row=>row.status==='healthy'&&row.reconnectState==='connected')?'PASS':'FAIL';
  fs.writeFileSync(reportFile,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
  if(report.result!=='PASS')process.exitCode=1;
 }finally{connection?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
