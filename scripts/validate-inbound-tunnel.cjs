const fs=require('node:fs'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host fingerprint required');
 const conn=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
 try{
  const source=fs.readFileSync('tests/inbound-tunnel-server-smoke.py','utf8');
  const output=await ssh.exec(conn,`python3 -c "import base64;exec(compile(base64.b64decode('${Buffer.from(source).toString('base64')}'),'inbound-tunnel-smoke','exec'))"`,JSON.stringify({clientId:input.clientId,tunnelId:input.tunnelId}),()=>{},120000);
  const report={checkedAt:new Date().toISOString(),...JSON.parse(output)};
  fs.writeFileSync('artifacts/feature-validation/inbound-tunnel.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{conn.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
