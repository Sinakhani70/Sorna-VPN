const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const report={checkedAt:new Date().toISOString(),host:input.target.ip,checks:[]};
 let connection;
 try{
  connection=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  for(const domain of ['github.com','example.com']){
   const start=Date.now();
   try{
    const output=await ssh.exec(connection,'resolvectl --cache=no --legend=no query '+domain,'',()=>{},10000);
    report.checks.push({domain,status:'PASS',latencyMs:Date.now()-start,output:output.trim()});
   }catch(error){report.checks.push({domain,status:'FAIL',error:error.message});process.exitCode=1;}
  }
  if(input.rpc){
   const code="import json,sys;sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p;test=p.rpc('testDns',[]);settings=p.rpc('getGlobalDns',[]);print(json.dumps({'test':test,'preset':settings.get('preset'),'status':settings.get('status'),'enableDoh':settings.get('enableDoh'),'enableDot':settings.get('enableDot'),'countryProfiles':len(p.rpc('getCountryProfiles',[]))}))";
   const encoded=Buffer.from(code).toString('base64');
   report.controlPlane=JSON.parse(await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${encoded}'))"`,'',()=>{},25000));
   if(!report.controlPlane.test.success || report.controlPlane.status!=='active')process.exitCode=1;
  }
 }catch(error){report.error=error.message;process.exitCode=1;}
 finally{
  connection?.end();
  fs.mkdirSync('artifacts/feature-validation',{recursive:true});
  fs.writeFileSync('artifacts/feature-validation/server-dns-probe.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
 }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
