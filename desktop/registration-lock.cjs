async function acquireRegistrationLock(node){
 const source="import fcntl,os,sys\nf=open('/etc/sorna/tunnel-registration.lock','a+b')\nos.chmod(f.name,0o600)\ntry:fcntl.flock(f,fcntl.LOCK_EX|fcntl.LOCK_NB)\nexcept BlockingIOError:sys.exit(73)\nprint('LOCKED',flush=True)\nsys.stdin.buffer.read()\n";
 const command=`${node.target.sshUsername==='root'?'':'sudo -n '}python3 -u -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
 return new Promise((resolve,reject)=>{
  let acquired=false,closed=false,channel,output='';
  const timer=setTimeout(()=>{channel?.close();reject(Error('Registration lock acquisition timed out'));},15000);
  node.connection.exec(command,(error,stream)=>{
   if(error){clearTimeout(timer);return reject(error);}channel=stream;
   stream.stderr.resume();
   stream.on('error',error=>{closed=true;clearTimeout(timer);if(!acquired)reject(error);});
   stream.on('close',code=>{closed=true;clearTimeout(timer);if(!acquired)reject(Error(code===73?'Another installer is registering tunnels':'Registration lock process closed'));});
   stream.on('data',data=>{
    output+=data.toString();
    if(!acquired&&output.includes('LOCKED\n')){
     acquired=true;clearTimeout(timer);
     resolve({assertOwned(){if(closed)throw Error('Registration lock was lost; retry to recover pending state');},release(){
      if(closed)return Promise.resolve();
      return new Promise((done,fail)=>{
       const deadline=setTimeout(()=>{stream.close();fail(Error('Registration lock release timed out'));},10000);
       stream.once('close',()=>{clearTimeout(deadline);done();});stream.end();
      });
     }});
    }
   });
  });
 });
}
module.exports={acquireRegistrationLock};
