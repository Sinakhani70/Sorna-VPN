const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));let connection,jump;
 const source=fs.readFileSync('scripts/control-plane-deployment.py','utf8');
 const file='artifacts/feature-validation/control-plane-deployment-journal.json';
 const attempt={startedAt:new Date().toISOString(),result:'RUNNING'};
 const save=value=>fs.writeFileSync(file,JSON.stringify({...attempt,...value},null,2));save({});
 try{
  for(const pin of [input.fingerprint,input.jump?.fingerprint].filter(Boolean))if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin))throw Error('Verified host identity required');
  if(!input.fingerprint||input.jump&&!input.jump.fingerprint)throw Error('Verified host identity required');
  let stream;
  if(input.jump){
   jump=await ssh.connect(input.jump.target,(_,pin)=>pin===input.jump.fingerprint);
   stream=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,value)=>error?reject(error):resolve(value)));
  }
  connection=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint,stream);
  const code=Buffer.from(fs.readFileSync('tests/control-plane-deployment-server-smoke.py')).toString('base64');
  const output=await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${code}'))"`,JSON.stringify({source}),()=>{},120000);
  const report=JSON.parse(output.trim().split('\n').at(-1));
  if(report.sourceSha256!==crypto.createHash('sha256').update(source).digest('hex')||report.result!=='PASS')throw Error('Runtime source or result mismatch');
  save({...report,completedAt:new Date().toISOString()});console.log(JSON.stringify(report));
 }catch(error){save({result:'FAIL',error:error.message,completedAt:new Date().toISOString()});throw error;}
 finally{connection?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
