// Admin authentication travels through the pinned SSH connection to the local agent.
// The cookie stays in this main process and is never exposed to the renderer or disk.
const source = `import json,sys,urllib.request,urllib.error
p=json.load(sys.stdin)
r=urllib.request.Request('http://127.0.0.1:8091'+p['path'],data=json.dumps(p['body']).encode(),headers={'Content-Type':'application/json','Cookie':p.get('cookie','')},method='POST')
try:
 with urllib.request.urlopen(r,timeout=20) as response:
  print(json.dumps({'ok':True,'cookie':response.headers.get('Set-Cookie','').split(';')[0],'data':json.load(response)}))
except urllib.error.HTTPError as error:
 print(json.dumps({'ok':False,'status':error.code}))
`;
function adminSession(ssh,verify){
  let state=null,pending=null;
  async function request(target,path,body,cookie=''){
    let connection;
    try{
      connection=await ssh.connect(target,verify);
      const command=`${target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
      return JSON.parse(await ssh.exec(connection,command,JSON.stringify({path,body,cookie}),()=>{},30000));
    }finally{connection?.end();}
  }
  return {
    async login(target,username,password){
      state=null;
      if(typeof username!=='string'||!username||username.length>32||typeof password!=='string'||!password||password.length>256)throw Error('Enter admin username and password');
      const result=await request(target,'/api/login',{username,password});
      if(!result.ok||!/^sorna_session=[A-Za-z0-9_-]+$/.test(result.cookie||''))throw Error(result.status===429?'Too many login attempts; wait one minute':'Admin authentication failed');
      state={target:{...target},cookie:result.cookie};
    },
    async require(){
      if(!state)throw Error('Sign in to the Windows app first');
      if(pending)return pending;
      const current=state;
      pending=(async()=>{
        const result=await request(current.target,'/api/rpc',{method:'getPanelAccess',args:[]},current.cookie);
        if(state!==current)throw Error('Admin session changed; sign in again');
        if(!result.ok){state=null;throw Error('Admin session expired; sign in again');}
      })();
      try{await pending;}finally{pending=null;}
    },
    async logout(){const previous=state;state=null;if(previous)await request(previous.target,'/api/logout',{},previous.cookie);},
    clear(){state=null;}
  };
}
module.exports={adminSession};
