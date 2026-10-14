const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  const connection=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint);
  try{
    async function rpc(method,args=[]){
      const response=JSON.parse(await ssh.exec(connection,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args}),()=>{},150000));
      if(response.error)throw Error(response.error);return response.result;
    }
    const tunnels=await rpc('getTunnels');
    if(!tunnels.length)throw Error('A registered two-node tunnel is required');
    const checks=[];
    for(const tunnel of tunnels){
      const result=await rpc('getTunnelDependencies',[tunnel.id]);
      const expected=[...new Set([tunnel.entryServerId,tunnel.exitServerId])].sort();
      if(JSON.stringify([...result.checkedNodes].sort())!==JSON.stringify(expected))throw Error('Both tunnel nodes were not inspected');
      if(result.hasDependencies!==Boolean(result.dependencies.length))throw Error('Inconsistent dependency result');
      checks.push({id:tunnel.id,status:'PASS',checkedNodes:result.checkedNodes,dependencyCount:result.dependencies.length,dependencies:result.dependencies});
    }
    const report={checkedAt:new Date().toISOString(),readOnly:true,checks};
    fs.mkdirSync('artifacts/feature-validation',{recursive:true});
    fs.writeFileSync('artifacts/feature-validation/tunnel-dependencies-live.json',JSON.stringify(report,null,2));
    console.log(JSON.stringify(report));
  }finally{connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
