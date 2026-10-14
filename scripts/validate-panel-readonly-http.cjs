const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const d=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(d.fingerprint||''))throw Error('Verified SSH identity required');
 const hostId=crypto.createHash('sha256').update(d.target.ip).digest('hex').slice(0,12);
 const reportFile=`artifacts/feature-validation/panel-readonly-${d.publicTls?'https':'http'}-${hostId}.json`;
 const connection=await ssh.connect(d.target,(_,fp)=>fp===d.fingerprint);
 try{
  const code=Buffer.from(fs.readFileSync('tests/panel-readonly-http-smoke.py')).toString('base64');
  const report=JSON.parse(await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${code}'))"`,JSON.stringify({username:d.username,password:d.password,publicTls:d.publicTls===true})+'\n',()=>{},240000));
  report.checkedAt=new Date().toISOString();fs.writeFileSync(reportFile,JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{connection.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
