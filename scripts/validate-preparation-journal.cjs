const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const d=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(d.fingerprint||''))throw Error('Verified SSH identity required');
 const kind=d.kind||'preparation';
 if(!['preparation','provision'].includes(kind))throw Error('Unsupported lifecycle test');
 const source=fs.readFileSync(kind==='provision'?'remote/provision.py':'remote/prepare_installation.py','utf8');
 const test=fs.readFileSync('tests/preparation-journal-server-smoke.py','utf8');
 const connection=await ssh.connect(d.target,(_,fp)=>fp===d.fingerprint);
 try{
  const command=`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(test).toString('base64')}'))"`;
  const report=JSON.parse(await ssh.exec(connection,command,JSON.stringify({source,kind})+'\n',()=>{},45000));
  report.checkedAt=new Date().toISOString();report.sourceSha256=crypto.createHash('sha256').update(source).digest('hex');
  fs.writeFileSync('artifacts/feature-validation/'+(kind==='provision'?'provision-progress':'preparation-journal')+'.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{connection.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
