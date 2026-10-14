const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));let connection,jump;
 const valid=pin=>/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin||'');
 if(!valid(input.fingerprint)||input.jump&&!valid(input.jump.fingerprint))throw Error('Verified SSH fingerprints required');
 const hashes={};
 function walk(directory){for(const item of fs.readdirSync(directory,{withFileTypes:true})){
  const file=path.join(directory,item.name);
  if(item.isSymbolicLink())throw Error('Web build contains symlink');
  if(item.isDirectory())walk(file);
  else hashes[path.relative('dist',file).split(path.sep).join('/')]=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
 }}
 walk('dist');if(!hashes['index.html'])throw Error('Built web entry required');
 try{
  if(input.jump){
   jump=await ssh.connect(input.jump.target,(_,pin)=>pin===input.jump.fingerprint);
   const socket=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
   connection=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint,socket);
  }else connection=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint);
  const source=`import hashlib,json,pathlib,sys
expected=json.load(sys.stdin);root=pathlib.Path('/var/www/sorna')
for name,digest in expected.items():
 rel=pathlib.PurePosixPath(name)
 if rel.is_absolute() or '..' in rel.parts:raise ValueError('Invalid asset path')
 file=root/str(rel)
 if file.is_symlink() or not file.is_file() or hashlib.sha256(file.read_bytes()).hexdigest()!=digest:raise ValueError('Installed web asset mismatch: '+name)
print(json.dumps({'result':'PASS','assetsMatched':len(expected),'scope':'Installed web asset bytes; browser cache and rendered interactions excluded'}))
`;
  const result=JSON.parse(await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify(hashes),()=>{},30000));
  const report={checkedAt:new Date().toISOString(),host:input.target.ip,indexSha256:hashes['index.html'],...result};
  fs.writeFileSync('artifacts/feature-validation/web-assets-'+input.target.ip.replaceAll('.','-')+'.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{connection?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
