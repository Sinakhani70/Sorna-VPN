const fs=require('node:fs');const {spawnSync}=require('node:child_process');
const ssh=require('../desktop/ssh.cjs');const {deployTunnel}=require('../desktop/tunnel-orchestrator.cjs');
const {collectTunnels}=require('../desktop/tunnel-inventory.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const nodes=[];
 const report={checkedAt:new Date().toISOString(),checks:[]};
 try{
  for(const [id,config] of [['main',input.exit],['tunnel-entry',input.entry]])nodes.push({id,target:config.target,connection:await ssh.connect(config.target,(_,fp)=>fp===config.fingerprint)});
  const exit=nodes[0],entry=nodes[1];
  const execute=async(node,payload)=>{const v=JSON.parse(await ssh.exec(node.connection,'python3 /usr/local/lib/sorna/tunnel_deploy.py',JSON.stringify(payload),()=>{},60000));if(v.error)throw Error(v.error);return v.result;};
  for(const scenario of ['separate-ports','entry-only']){
  if(scenario==='entry-only')await ssh.exec(entry.connection,'systemctl stop sorna-xray wg-quick@sorna0 sorna-sshd','',()=>{},30000);
  try{
  for(const mode of ['standard','reverse']){
   let generations;
   try{
    console.log('DEPLOY '+mode);
    const diagnosticTransport={...ssh,exec:async(...args)=>{try{return await ssh.exec(...args);}catch(error){if(error.remoteOutput){try{const v=JSON.parse(error.remoteOutput);if(v.error)throw Error(v.error);}catch(parsed){if(parsed.name!=='SyntaxError')throw parsed;}}throw error;}}};
    generations=await deployTunnel({mode,exitServerId:'main',relayPort:24443,ports:{'vless-reality':scenario==='separate-ports'?28443:18443,wireguard:scenario==='separate-ports'?51821:51820},targetPorts:{'vless-reality':18443,wireguard:51820}},nodes,()=>{},diagnosticTransport);
    const tunnel={id:'real-test',name:'Real two host test',type:mode,entry:{...entry,generation:generations.entryGeneration},exit:{...exit,generation:generations.exitGeneration}};
    const [health]=await collectTunnels([tunnel],node=>execute(node,{operation:'health'}));
    if(health.status!=='healthy')throw Error('Two-host tunnel inventory is not healthy');
    const traffic=spawnSync(process.execPath,['scripts/live-xray-test.cjs'],{input:JSON.stringify({...input.exit,clientId:input.clientId,testEntryHost:entry.target.ip,testEntryPort:scenario==='separate-ports'?28443:18443}),encoding:'utf8',windowsHide:true,timeout:60000});
    if(traffic.status!==0)throw Error('VLESS through entry failed: '+traffic.stderr);
    const source="import sys;sys.argv=['smoke',"+JSON.stringify(input.clientId)+','+JSON.stringify(entry.target.ip)+','+(scenario==='separate-ports'?51821:51820)+"]\n"+fs.readFileSync('tests/wireguard-server-smoke.py','utf8');
    const udp=JSON.parse(await ssh.exec(exit.connection,'python3 -',source,()=>{},90000));
    if(udp.result!=='PASS')throw Error('WireGuard tunnel traffic failed');
    report.checks.push({scenario,mode,status:'PASS',twoHostInventory:health.status,mutualTls:true,vlessExternalHttp:true,wireguardPublicUdp:udp});
   }finally{
    if(generations){for(const [node,generation] of [[entry,generations.entryGeneration],[exit,generations.exitGeneration]])await execute(node,{operation:'restore',generation});}
   }
  }
  }finally{if(scenario==='entry-only')await ssh.exec(entry.connection,'systemctl start sorna-xray wg-quick@sorna0 sorna-sshd','',()=>{},30000);}
  }
  report.restored=true;
  if(input.keepActive){
   const active=await deployTunnel({mode:'standard',exitServerId:'main',relayPort:24443,ports:{'vless-reality':28443,wireguard:51821},targetPorts:{'vless-reality':18443,wireguard:51820}},nodes,()=>{},ssh);
   const definition={id:'germany-main-standard',name:'Germany to Main (separate ports)',type:'standard',entryServerId:'exit-de',exitServerId:'main',entryServerName:'Germany test location',exitServerName:'Main server',...active,ports:{'vless-reality':28443,wireguard:51821}};
   const source="import sys,json;sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as cp;cp.save('inventory-tunnels.json',json.load(sys.stdin));print('TUNNEL_INVENTORY_REGISTERED')";
   for(const node of nodes)await ssh.exec(node.connection,'python3 -c '+JSON.stringify(source),JSON.stringify([definition]),()=>{},30000);
   report.activeTunnel={id:definition.id,type:definition.type,ports:definition.ports};
  }
 }catch(error){report.checks.push({status:'FAIL',error:error.message});process.exitCode=1;}
 finally{for(const node of nodes)node.connection.end();fs.mkdirSync('artifacts/feature-validation',{recursive:true});fs.writeFileSync('artifacts/feature-validation/two-host-tunnel-scenarios.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
