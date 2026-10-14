const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');

async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host fingerprint required');
  const code=fs.readFileSync(require('node:path').join(__dirname,'control-plane-deployment.py'),'utf8');
  let conn,jump;
  try{
    if(input.jump){
      if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.jump.fingerprint||''))throw Error('Verified jump host fingerprint required');
      jump=await ssh.connect(input.jump.target,(_,fingerprint)=>fingerprint===input.jump.fingerprint);
      const socket=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
      conn=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint,socket);
    }else conn=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  }catch(error){jump?.end();throw error;}

  const prefix=input.target.sshUsername==='root'?'':'sudo -n ';
  const encoded=Buffer.from(code).toString('base64');
  try{
    const command=prefix+`python3 -c "import base64;exec(base64.b64decode('${encoded}'))"`;
    const sources=Object.fromEntries(['control_plane.py','tunnel_deploy.py','tunnel_config.py','tunnel_binary.py','tunnel_firewall.py'].map(name=>[name,fs.readFileSync('remote/'+name,'utf8')]));
    process.stdout.write(await ssh.exec(conn,command,JSON.stringify(sources)+'\n',()=>{},600000));
  }finally{conn.end();jump?.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});

