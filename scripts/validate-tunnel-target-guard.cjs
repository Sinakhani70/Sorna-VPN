const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));let conn;
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified fingerprint required');
 try{
  conn=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
  const configSource=fs.readFileSync('remote/tunnel_config.py','utf8'),deploySource=fs.readFileSync('remote/tunnel_deploy.py','utf8');
  const code=fs.readFileSync('tests/tunnel-target-guard-server-smoke.py','utf8');
  const output=await ssh.exec(conn,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(code).toString('base64')}'))"`,JSON.stringify({configSource,deploySource}),()=>{},30000);
  const report={checkedAt:new Date().toISOString(),host:input.target.ip,configSha256:crypto.createHash('sha256').update(configSource).digest('hex'),deploySha256:crypto.createHash('sha256').update(deploySource).digest('hex'),...JSON.parse(output)};
  fs.mkdirSync('artifacts/feature-validation',{recursive:true});fs.writeFileSync('artifacts/feature-validation/tunnel-target-guard.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{conn?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
