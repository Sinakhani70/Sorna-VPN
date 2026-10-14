const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));let conn,jump;
 const valid=pin=>/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin||'');
 if(!valid(input.fingerprint)||input.jump&&!valid(input.jump.fingerprint))throw Error('Verified host fingerprints required');
 try{
  if(input.jump){
   jump=await ssh.connect(input.jump.target,(_,fp)=>fp===input.jump.fingerprint);
   const socket=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
   conn=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint,socket);
  }else conn=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
  const code="import hashlib,json,pathlib,urllib.request; source=pathlib.Path('/usr/local/lib/sorna/control_plane.py').read_bytes(); response=urllib.request.urlopen('http://127.0.0.1:8091/api/health',timeout=5); print(json.dumps({'sha256':hashlib.sha256(source).hexdigest(),'healthy':response.status==200}))";
  const result=JSON.parse(await ssh.exec(conn,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(code).toString('base64')}'))"`,'',()=>{},15000));
  if(result.sha256!==crypto.createHash('sha256').update(fs.readFileSync('remote/control_plane.py')).digest('hex')||!result.healthy)throw Error('Installed source or HTTP health differs');
  console.log(JSON.stringify({result:'PASS',host:input.target.ip,sourceMatches:true,healthy:true}));
 }finally{conn?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
