const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 for(const pin of [input.fingerprint,...(input.jump?[input.jump.fingerprint]:[])])if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin||''))throw Error('Verified SSH identities required');
 const expected={};
 function collect(folder){for(const entry of fs.readdirSync(folder,{withFileTypes:true})){
  const file=path.join(folder,entry.name);
  if(entry.isSymbolicLink())throw Error('Unexpected build symlink');
  if(entry.isDirectory())collect(file);
  else expected[path.relative('dist',file).split(path.sep).join('/')]=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 }}collect('dist');
 const source=`import json,pathlib,hashlib,sys
names=json.loads(sys.stdin.readline());root=pathlib.Path('/var/www/sorna');actual={}
for name in names:
 rel=pathlib.PurePosixPath(name)
 if rel.is_absolute() or '..' in rel.parts:raise ValueError('Invalid asset path')
 file=root/str(rel)
 actual[name]=hashlib.sha256(file.read_bytes()).hexdigest() if file.is_file() else None
print(json.dumps(actual))`;
 let connection,jump;
 try{
  if(input.jump){
   jump=await ssh.connect(input.jump.target,(_,pin)=>pin===input.jump.fingerprint);
   const stream=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
   connection=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint,stream);
  }else connection=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint);
  const actual=JSON.parse(await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify(Object.keys(expected))+'\n',()=>{},30000));
  const report={checkedAt:new Date().toISOString(),host:input.target.ip,result:Object.keys(expected).every(name=>expected[name]===actual[name])?'PASS':'MISMATCH',expected,actual};
  const hostId=crypto.createHash('sha256').update(input.target.ip).digest('hex').slice(0,12);
  fs.writeFileSync('artifacts/feature-validation/web-deployment-'+hostId+'.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));if(report.result!=='PASS')process.exitCode=1;
 }finally{connection?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
