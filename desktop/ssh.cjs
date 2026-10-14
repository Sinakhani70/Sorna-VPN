const {StringDecoder}=require('node:string_decoder');
const {Client}=require('ssh2');
const {createHash}=require('node:crypto');
const {target}=require('./validation.cjs');

async function connect(input, verify, socket) {
  const t=target.parse(input);
  return new Promise((resolve,reject)=>{
    const conn=new Client(); let settled=false;
    const timeout=setTimeout(()=>{conn.destroy();reject(new Error('SSH connection timed out'));},60000);
    conn.once('ready',()=>{settled=true;clearTimeout(timeout);resolve(conn);});
    conn.once('close',()=>{if(!settled){clearTimeout(timeout);reject(new Error('SSH connection closed before authentication'));}});
    conn.on('error',err=>{if(!settled){clearTimeout(timeout);reject(err);}});
    conn.connect({host:t.sshHost||t.ip,port:t.sshPort,username:t.sshUsername,
      ...(socket?{sock:socket}:{}),
      ...(t.authMethod==='private_key'?{privateKey:t.privateKey}:{password:t.sshPassword}),
      readyTimeout:60000,keepaliveInterval:15000,keepaliveCountMax:3,
      hostVerifier:(key,done)=>{
        const fingerprint='SHA256:'+createHash('sha256').update(key).digest('base64').replace(/=+$/,'');
        Promise.resolve(verify(`${t.ip}:${t.sshPort}`,fingerprint)).then(v=>{
          if(v){
            const length=key.readUInt32BE(0),algorithm=key.subarray(4,4+length).toString('ascii');
            if(length>128||!/^[-a-zA-Z0-9@.]+$/.test(algorithm))return done(false);
            conn.sornaVerifiedHostKey=algorithm+' '+key.toString('base64');
          }
          done(!!v);
        },()=>done(false));
      }});
  });
}
function exec(conn,command,input='',onLine=()=>{},timeoutMs=1800000){
  return new Promise((resolve,reject)=>{
    conn.exec(command,(err,stream)=>{
      if(err)return reject(err);
      let output='',pending='',stderr='',done=false,outputBytes=0;
      const stdoutDecoder=new StringDecoder('utf8'),stderrDecoder=new StringDecoder('utf8');
      const timer=setTimeout(()=>{abort(new Error('Remote command timed out; inspect server before retrying.'));},timeoutMs);
      function abort(error){finish(error);try{stream.signal('TERM');}catch{}try{stream.close();}catch{}}
      function finish(err){if(done)return;done=true;clearTimeout(timer);err?reject(err):resolve(output);}
      stream.on('data',data=>{
        if(done)return;
        outputBytes+=Buffer.byteLength(data);
        if(outputBytes>4*1024*1024)return abort(new Error('Remote output exceeded limit; inspect server before retrying.'));
        const text=stdoutDecoder.write(data);output+=text;pending+=text;
        const lines=pending.split('\n'); pending=lines.pop();
        try{for(const line of lines)onLine(line);}catch(error){abort(error);}
      });
      stream.stderr.on('data',data=>{if(!done)stderr=(stderr+stderrDecoder.write(data)).slice(-4096);});
      stream.on('error',finish);
      stream.on('close',code=>{if(done)return;const tail=stdoutDecoder.end();output+=tail;pending+=tail;stderr=(stderr+stderrDecoder.end()).slice(-4096);try{if(pending)onLine(pending);}catch(error){return finish(error);}if(code===0)return finish();const error=new Error(`Remote command failed (${code ?? 'disconnected'}). ${stderr.replace(/[\x00-\x08]/g,'').slice(-1500)}`);error.remoteOutput=output;finish(error);});
      stream.end(input);
    });
  });
}
module.exports={connect,exec,acquireRegistrationLock:require('./registration-lock.cjs').acquireRegistrationLock};
