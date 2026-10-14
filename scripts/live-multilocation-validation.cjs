const fs=require('node:fs');const {spawnSync}=require('node:child_process');
const ssh=require('../desktop/ssh.cjs');const {clusterClients}=require('../desktop/cluster-clients.cjs');
const {collectServers}=require('../desktop/cluster-inventory.cjs');const {journal,recoverDeletion}=require('../desktop/client-journal.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const nodes=input.nodes;
 const verify=(endpoint,fp)=>nodes.some(node=>endpoint===node.target.ip+':'+node.target.sshPort&&fp===node.fingerprint);
 const log=journal('artifacts/feature-validation/multilocation-operation.json');
 const rpc=async(node,method,args=[])=>{const conn=await ssh.connect(node.target,verify);try{const r=JSON.parse(await ssh.exec(conn,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args}),()=>{},120000));if(r.error)throw Error(r.error);return r.result;}finally{conn.end();}};
 const report={checkedAt:new Date().toISOString(),checks:[]};let created;
 try{
  if(log.read())await recoverDeletion(log,nodes,verify,ssh);
  const servers=await collectServers(nodes,node=>rpc(node,'getLocalServerInventory'));
  if(servers.length!==2||servers.some(row=>row.status!=='healthy'))throw Error('Both location services must be healthy');
  report.checks.push({name:'SSH and live inventory',status:'PASS',nodes:servers.map(row=>({id:row.id,status:row.status,ip:row.ip}))});
  created=await clusterClients({method:'createClient',args:[{name:'Sorna multi location validation',assignedServerIds:nodes.map(node=>node.id),protocols:['vless-reality','wireguard','ssh-direct'],trafficLimitGb:0}]},nodes,verify,ssh,log);
  if(created.assignedServerIds.length!==2||created.nodeProfiles.length!==2)throw Error('Shared client is missing a location profile');
  report.checks.push({name:'two-node account creation',status:'PASS',locations:created.assignedServerIds,profileCount:created.nodeProfiles.length});
  for(const node of nodes){
   const traffic=spawnSync(process.execPath,['scripts/live-xray-test.cjs'],{input:JSON.stringify({...node,clientId:created.id}),encoding:'utf8',windowsHide:true,timeout:60000});
   if(traffic.status!==0)throw Error('Location traffic failed on '+node.id+': '+traffic.stderr);
   report.checks.push({name:'VLESS external traffic '+node.id,status:'PASS'});
  }
  const updated=await clusterClients({method:'updateClient',args:[created.id,{name:'Sorna synchronized validation'}]},nodes,verify,ssh,log);
  if(updated.nodeProfiles.some(row=>row.name!=='Sorna synchronized validation'))throw Error('Account names did not synchronize');
  await clusterClients({method:'updateClientStatus',args:[created.id,'SUSPENDED']},nodes,verify,ssh,log);
  for(const node of nodes){const rows=await rpc(node,'getClients');if(rows.find(row=>row.id===created.id)?.status!=='SUSPENDED')throw Error('Account status did not synchronize');}
  await clusterClients({method:'updateClientStatus',args:[created.id,'ACTIVE']},nodes,verify,ssh,log);
  report.checks.push({name:'synchronized update and suspension/reactivation',status:'PASS'});
 }catch(error){report.checks.push({status:'FAIL',error:error.message});process.exitCode=1;}
 finally{
  if(created){try{if(log.read())await recoverDeletion(log,nodes,verify,ssh);await clusterClients({method:'deleteClient',args:[created.id]},nodes,verify,ssh,log);for(const node of nodes)if((await rpc(node,'getClients')).some(row=>row.id===created.id))throw Error('Temporary account remains');report.temporaryAccountRemoved=true;}catch(error){report.cleanupError=error.message;process.exitCode=1;}}
  fs.mkdirSync('artifacts/feature-validation',{recursive:true});fs.writeFileSync('artifacts/feature-validation/multilocation.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
