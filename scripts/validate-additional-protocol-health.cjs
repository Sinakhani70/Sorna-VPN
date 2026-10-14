const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));let conn;
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified fingerprint required');
 try{
  conn=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
  const source=fs.readFileSync('remote/control_plane.py','utf8');
  const code=fs.readFileSync('tests/additional-protocol-health-server.py','utf8');
  const output=await ssh.exec(conn,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(code).toString('base64')}'))"`,JSON.stringify({controlPlaneSource:source}),()=>{},60000);
  const report={checkedAt:new Date().toISOString(),host:input.target.ip,controlPlaneSha256:crypto.createHash('sha256').update(source).digest('hex'),...JSON.parse(output)};
  fs.mkdirSync('artifacts/feature-validation',{recursive:true});
  fs.writeFileSync('artifacts/feature-validation/additional-protocol-health.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
 }finally{conn?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
