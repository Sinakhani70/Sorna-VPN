const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
const {registrySource,transactionSource}=require('../desktop/tunnel-registration.cjs');
(async()=>{
 const file='artifacts/feature-validation/tunnel-registration-journal.json';
 const report={startedAt:new Date().toISOString(),result:'RUNNING',scope:'Real Linux child SIGKILL and installer registry/ingress recovery in private temporary state; live VPN configuration is read-only'};
 const save=values=>fs.writeFileSync(file,JSON.stringify({...report,...values},null,2));save({});
 let connection,jump;
 try{
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(input.action!=='run')throw Error('Explicit test run required');
  for(const pin of [input.fingerprint,input.jump?.fingerprint].filter(Boolean))if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin))throw Error('Verified SSH identities required');
  if(!input.fingerprint||input.jump&&!input.jump.fingerprint)throw Error('Verified SSH identities required');
  let stream;
  if(input.jump){
   jump=await ssh.connect(input.jump.target,(_,pin)=>pin===input.jump.fingerprint);
   stream=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,value)=>error?reject(error):resolve(value)));
  }
  connection=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint,stream);
  const sources={controlPlane:fs.readFileSync('remote/control_plane.py','utf8'),registry:registrySource,transaction:transactionSource};
  const source=fs.readFileSync('tests/tunnel-registration-journal-smoke.py','utf8');
  const command=`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
  const result=JSON.parse(await ssh.exec(connection,command,JSON.stringify(sources),()=>{},180000));
  for(const [name,value] of Object.entries(sources))if(result.sourceHashes?.[name]!==crypto.createHash('sha256').update(value).digest('hex'))throw Error('Test source mismatch');
  save({...result,completedAt:new Date().toISOString()});console.log(JSON.stringify(result));
  if(result.result!=='PASS')process.exitCode=1;
 }catch(error){save({result:'UNKNOWN',error:error.message});throw error;}
 finally{connection?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
