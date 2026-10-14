const fs=require('node:fs');const ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const conn=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
 const code="import sys,json;sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p;d=json.load(sys.stdin)\ntry: print(json.dumps({'result':p.rpc(d['method'],d['args'])}))\nexcept Exception as e: print(json.dumps({'error':str(e)}))";
 const rpc=async(method,args=[])=>{const v=JSON.parse(await ssh.exec(conn,"python3 -c '"+code.replace(/'/g,"'\\''")+"'",JSON.stringify({method,args}),()=>{},180000));if(v.error)throw Error(v.error);return v.result;};
 const report={checkedAt:new Date().toISOString(),checks:[]};let previous;
 try{
  previous=await rpc('getGlobalDns');delete previous.status;delete previous.lastTestedLatencyMs;
  for(const [preset,primaryDns,secondaryDns] of [['cloudflare','1.1.1.1','1.0.0.1'],['google','8.8.8.8','8.8.4.4'],['adguard','94.140.14.14','94.140.15.15']]){
   for(const transport of ['DoH','DoT']){
    if(input.only && input.only!==preset+' '+transport)continue;
    console.log('CHECK '+preset+' '+transport);
    await rpc('configureDns',[{preset,primaryDns,secondaryDns,customServers:[],enableDoh:transport==='DoH',enableDot:transport==='DoT'}]);
    const result=await rpc('testDns');if(!result.success)throw Error(preset+' '+transport+' query failed');
    const status=await rpc('getGlobalDns');if(status.status!=='active')throw Error('Resolver did not become active');
    report.checks.push({preset,transport,status:'PASS',latencyMs:result.latencyMs});
   }
  }
 }catch(error){report.checks.push({status:'FAIL',error:error.message});process.exitCode=1;}
 finally{
  if(previous){try{await rpc('configureDns',[previous]);const test=await rpc('testDns');report.restored=test.success;if(!test.success)process.exitCode=1;}catch(error){report.restored=false;report.restoreError=error.message;process.exitCode=1;}}
  conn.end();fs.mkdirSync('artifacts/feature-validation',{recursive:true});fs.writeFileSync('artifacts/feature-validation/live-dns.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
