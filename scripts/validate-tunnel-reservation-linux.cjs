const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const file='artifacts/feature-validation/tunnel-reservation-linux.json';
 const report={startedAt:new Date().toISOString(),result:'RUNNING',scope:'Persistent reservation validation on real Linux in private temporary state; no stage, activation, web form or production mutation'};
 const save=value=>fs.writeFileSync(file,JSON.stringify({...report,...value},null,2));save({});
 let connection,jump;
 try{
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(input.action!=='run')throw Error('Explicit run required');
  for(const pin of [input.fingerprint,input.jump?.fingerprint].filter(Boolean))if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin))throw Error('Verified SSH identities required');
  if(!input.fingerprint||input.jump&&!input.jump.fingerprint)throw Error('Verified SSH identities required');
  let stream;
  if(input.jump){jump=await ssh.connect(input.jump.target,(_,pin)=>pin===input.jump.fingerprint);stream=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,value)=>error?reject(error):resolve(value)));}
  connection=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint,stream);
  const sources=Object.fromEntries(['control_plane.py','tunnel_config.py','tunnel_deploy.py','tunnel_binary.py','tunnel_firewall.py'].map(name=>[name,fs.readFileSync('remote/'+name,'utf8')]));
  const source=fs.readFileSync('tests/tunnel-reservation-linux-smoke.py','utf8');
  const result=JSON.parse(await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify(sources),()=>{},150000));
  for(const [name,value] of Object.entries(sources))if(result.sourceHashes?.[name]!==crypto.createHash('sha256').update(value).digest('hex'))throw Error('Test source mismatch');
  save({...result,completedAt:new Date().toISOString()});console.log(JSON.stringify(result));
  if(result.result!=='PASS')process.exitCode=1;
 }catch(error){save({result:'UNKNOWN',error:error.message});throw error;}
 finally{connection?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
