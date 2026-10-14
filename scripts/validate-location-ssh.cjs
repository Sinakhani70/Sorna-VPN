const fs=require('node:fs');const ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));let conn;
 const report={checkedAt:new Date().toISOString(),checks:[]};
 try{
  conn=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint);
  if(input.installDependency){
   const code="import importlib.util,subprocess;found=importlib.util.find_spec('paramiko');subprocess.run(['apt-get','install','-y','python3-paramiko'],check=True,timeout=180) if found is None else None;print('PARAMIKO_READY')";
   const encoded=Buffer.from(code).toString('base64');
   const output=await ssh.exec(conn,`python3 -c "import base64;exec(base64.b64decode('${encoded}'))"`,'',()=>{},200000);
   if(!output.includes('PARAMIKO_READY'))throw Error('SSH dependency was not confirmed');
   report.checks.push({name:'SSH dependency',status:'PASS'});
  }
  if(input.node){
   const rpc=async(method,args)=>{
    const response=JSON.parse(await ssh.exec(conn,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args}),()=>{},90000));
    if(response.error)throw Error(response.error);return response.result;
   };
   const before=await rpc('getServers',[]);
   const probe=await rpc('testNodeSsh',[input.node]);
   if(!probe.success || probe.server.status!=='healthy')throw Error('Secondary node SSH or service health failed');
   report.checks.push({name:'Main to secondary SSH',status:'PASS',nodeId:probe.nodeId,serviceHealth:probe.server.serviceHealth});
   const registration=await rpc('registerExistingNode',[input.node]);
   const after=await rpc('getServers',[]);
   if(!registration.success || after.filter(row=>row.id===probe.nodeId).length!==1 || before.some(row=>!after.some(current=>current.id===row.id)))throw Error('Cluster inventory verification failed');
   report.checks.push({name:'Registration readback',status:'PASS',alreadyRegistered:registration.alreadyRegistered,serverCount:after.length});
  }
 }catch(error){report.error=error.message;process.exitCode=1;}
 finally{conn?.end();fs.mkdirSync('artifacts/feature-validation',{recursive:true});fs.writeFileSync('artifacts/feature-validation/location-ssh.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
