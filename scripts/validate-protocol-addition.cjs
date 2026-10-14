const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host fingerprint required');
 const file='artifacts/feature-validation/protocol-addition-candidate.json',attempt={startedAt:new Date().toISOString(),result:'RUNNING'};
 const save=value=>fs.writeFileSync(file,JSON.stringify({...attempt,...value},null,2));save({});
 let connection;
 try{
  connection=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  const sources={controlPlaneSource:fs.readFileSync('remote/control_plane.py','utf8'),provisionSource:fs.readFileSync('remote/provision.py','utf8')};
  const code=Buffer.from(fs.readFileSync('tests/protocol-addition-server-smoke.py')).toString('base64');
  const output=await ssh.exec(connection,`${input.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${code}'))"`,JSON.stringify(sources),()=>{},180000);
  const report=JSON.parse(output.trim().split('\n').at(-1));
  for(const [key,name] of [['controlPlaneSource','controlPlaneSha256'],['provisionSource','provisionSha256']])if(report[name]!==crypto.createHash('sha256').update(sources[key]).digest('hex'))throw Error('Tested source mismatch');
  save({...report,completedAt:new Date().toISOString()});console.log(JSON.stringify(report,null,2));
 }catch(error){save({result:'FAIL',completedAt:new Date().toISOString(),error:error.message});throw error;}
 finally{connection?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
