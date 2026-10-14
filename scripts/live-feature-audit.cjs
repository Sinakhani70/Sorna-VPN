const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  const connection=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
  const report={checkedAt:new Date().toISOString(),checks:[]};
  try{
    for(const method of ['getServers','getTunnels','getXrayInbounds','getGlobalDns','testDns','getCountryProfiles','getRoutes']){
      try{
        const response=JSON.parse(await ssh.exec(connection,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args:[]}),()=>{},45000));
        if(response.error)throw Error(response.error);
        const value=response.result;
        if(method==='testDns' && !value.success)throw Error('Installed DNS query failed');
        if(method==='getServers' && value.some(v=>v.status!=='healthy'))throw Error('Degraded nodes: '+JSON.stringify(value.filter(v=>v.status!=='healthy').map(v=>({id:v.id,status:v.status,serviceHealth:v.serviceHealth}))));
        if(method==='getTunnels' && value.some(v=>v.status!=='healthy'||v.reconnectState!=='connected'))throw Error('An installed tunnel is not connected');
        const detail=method==='getServers'?value.map(v=>({id:v.id,status:v.status,serviceHealth:v.serviceHealth})):method==='getTunnels'?value.map(v=>({id:v.id,status:v.status,reconnectState:v.reconnectState,serviceHealth:v.serviceHealth})):method==='getXrayInbounds'?value.map(v=>({tag:v.config.tag,enabled:v.enabled,running:v.running,port:v.config.port})):method==='getCountryProfiles'?value:method==='getRoutes'?{count:value.length}:value;
        report.checks.push({method,status:'PASS',detail});
      }catch(error){report.checks.push({method,status:'FAIL',error:error.message});}
    }
    fs.mkdirSync('artifacts/feature-validation',{recursive:true});
    const history='artifacts/feature-validation/inventory-history';
    fs.mkdirSync(history,{recursive:true});
    fs.writeFileSync(history+'/'+report.checkedAt.replace(/[:.]/g,'-')+'.json',JSON.stringify(report,null,2),{flag:'wx'});
    fs.writeFileSync('artifacts/feature-validation/live-inventory.json',JSON.stringify(report,null,2));
    console.log(JSON.stringify(report));
    if(report.checks.some(check=>check.status!=='PASS'))process.exitCode=1;
  }finally{connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
