const crypto=require('node:crypto');
const ssh=require('../desktop/ssh.cjs');

// Hold the original credential only in this process; restore after input or 5 minutes.
exports.main=async function(input){
  if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host fingerprint required');
  const conn=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  const prefix=input.target.sshUsername==='root'?'':'sudo -n ';
  const command=prefix+'python3 /usr/local/lib/sorna/control_plane.py rpc';
  let original;
  let changed=false;
  try{
    original=JSON.parse(await ssh.exec(conn,prefix+'cat /etc/sorna/auth.json'));
    const password=crypto.randomBytes(24).toString('base64url');
    changed=true;
    const response=JSON.parse(await ssh.exec(conn,command,JSON.stringify({method:'updatePanelAccess',args:[{},password]})));
    if(response.error)throw Error(response.error);
    console.log(JSON.stringify({temporaryBrowserLogin:true,username:original.username,password,restoreWithinSeconds:300}));
    await new Promise(resolve=>{
      let timer;
      const done=()=>{clearTimeout(timer);process.stdin.removeListener('data',done);process.removeListener('SIGINT',done);process.removeListener('SIGTERM',done);process.stdin.pause();resolve();};
      timer=setTimeout(done,300000);
      process.stdin.once('data',done);process.once('SIGINT',done);process.once('SIGTERM',done);process.stdin.resume();
    });
  }finally{
    try{
      if(changed){
        const restore="import json,sys;sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p;p.save('auth.json',json.load(sys.stdin))";
        const quoted="'"+restore.replace(/'/g,"'\\''")+"'";
        await ssh.exec(conn,prefix+'python3 -c '+quoted,JSON.stringify(original));
        console.log('ORIGINAL_PANEL_CREDENTIALS_RESTORED');
      }
    }finally{conn.end();}
  }
};
