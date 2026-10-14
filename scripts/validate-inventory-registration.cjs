const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const ssh=require('../desktop/ssh.cjs');
const {configureInventoryCoordinator}=require('../desktop/inventory-coordinator.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const nodes=[];
 try{
  for(const config of input.nodes){
   if(input.deploy){
    const result=spawnSync(process.execPath,['scripts/deploy-control-plane.cjs'],{input:JSON.stringify(config),encoding:'utf8',windowsHide:true,timeout:150000});
    if(result.status!==0)throw Error(result.stderr||'Deployment failed');
   }
   nodes.push({...config,connection:await ssh.connect(config.target,(_,fp)=>fp===config.fingerprint)});
  }
  await configureInventoryCoordinator(nodes,ssh);
  const main=nodes.find(node=>node.id==='main');
  const result=JSON.parse(await ssh.exec(main.connection,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method:'getServers',args:[]}),()=>{},30000));
  if(result.error||result.result.length!==nodes.length||result.result.some(row=>row.status!=='healthy'))throw Error('Live inventory readback failed');
  const report={checkedAt:new Date().toISOString(),result:'PASS',productionInstallerModule:true,pinnedSsh:true,nodes:result.result.map(row=>({id:row.id,ip:row.ip,status:row.status}))};
  fs.mkdirSync('artifacts/feature-validation',{recursive:true});
  fs.writeFileSync('artifacts/feature-validation/automatic-inventory-registration.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
 }finally{for(const node of nodes)node.connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
