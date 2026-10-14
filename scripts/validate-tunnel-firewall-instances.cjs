const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const file='artifacts/feature-validation/tunnel-firewall-instances-candidate.json';
 const attempt={startedAt:new Date().toISOString(),result:'RUNNING'};
 const save=value=>fs.writeFileSync(file,JSON.stringify({...attempt,...value},null,2));save({});
 let connection;
 try{
  if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host fingerprint required');
  const source=fs.readFileSync('remote/tunnel_firewall.py','utf8');
  const sources={source,workerSource:fs.readFileSync('remote/tunnel_deploy.py','utf8')};
  for(const name of ['tunnel_config','tunnel_binary','tunnel_pki'])sources[name]=fs.readFileSync('remote/'+name+'.py','utf8');
  connection=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
  const code=Buffer.from(fs.readFileSync('tests/tunnel-firewall-instances-server-smoke.py')).toString('base64');
  const output=await ssh.exec(connection,`${input.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${code}'))"`,JSON.stringify(sources),()=>{},180000);
  const report=JSON.parse(output.trim().split('\n').at(-1));
  if(report.sourceSha256!==crypto.createHash('sha256').update(source).digest('hex'))throw Error('Tested candidate source mismatch');
  if(report.workerSha256!==crypto.createHash('sha256').update(sources.workerSource).digest('hex'))throw Error('Tested worker source mismatch');
  save({...report,completedAt:new Date().toISOString()});console.log(JSON.stringify(report,null,2));
 }catch(error){save({result:'FAIL',completedAt:new Date().toISOString(),error:error.message});throw error;}
 finally{connection?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
