const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const ssh=require('../desktop/ssh.cjs');
const {adminSession}=require('../desktop/admin-session.cjs');
const reportFile='artifacts/feature-validation/windows-admin-session.json';
const attempt={startedAt:new Date().toISOString(),result:'RUNNING'};
fs.writeFileSync(reportFile,JSON.stringify(attempt,null,2));
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host fingerprint required');
 const asar=await import('@electron/asar');
 const installed=path.resolve('artifacts/windows/separated-install-validation/resources/app.asar');
 const moduleFile='desktop/admin-session.cjs';
 if(!asar.extractFile(installed,moduleFile).equals(fs.readFileSync(moduleFile)))throw Error('Installed authentication module differs from tested source');
 let oldCookie='';
 const transport={...ssh,exec:async(...args)=>{
  const output=await ssh.exec(...args),request=JSON.parse(args[2]);
  if(request.path==='/api/login'){
   const response=JSON.parse(output);
   if(response.ok)oldCookie=response.cookie;
  }
  return output;
 }};
 const verify=(_,fingerprint)=>fingerprint===input.fingerprint;
 const session=adminSession(transport,verify);
 let loggedIn=false;
 try{
  await session.login(input.target,input.username,input.password);loggedIn=true;
  await session.require();
  await session.logout();loggedIn=false;
  let denied=false;
  try{await session.require();}catch(error){denied=error.message==='Sign in to the Windows app first';}
  if(!denied)throw Error('Logged-out access was not rejected');
  if(!oldCookie)throw Error('Authenticated session cookie was not observed');
  const source="import json,sys,urllib.request,urllib.error; p=json.load(sys.stdin); r=urllib.request.Request('http://127.0.0.1:8091/api/rpc',data=json.dumps({'method':'getPanelAccess','args':[]}).encode(),headers={'Content-Type':'application/json','Cookie':p['cookie']},method='POST')\ntry:\n with urllib.request.urlopen(r,timeout=20) as response:print(json.dumps({'status':response.status}))\nexcept urllib.error.HTTPError as error:print(json.dumps({'status':error.code}))";
  const connection=await ssh.connect(input.target,verify);
  try{
   const prefix=input.target.sshUsername==='root'?'':'sudo -n ';
   const response=JSON.parse(await ssh.exec(connection,prefix+`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify({cookie:oldCookie}),()=>{},30000));
   if(response.status!==401)throw Error('Server accepted the old cookie after logout');
  }finally{connection.end();oldCookie='';}
  let incorrectDenied=false;
  try{await session.login(input.target,input.username,crypto.randomBytes(32).toString('base64url'));loggedIn=true;}
  catch(error){incorrectDenied=error.message==='Admin authentication failed';}
  if(!incorrectDenied)throw Error('Incorrect administrator password was not rejected');
  const report={checkedAt:new Date().toISOString(),result:'PASS',host:input.target.ip,installedAuthenticationModuleMatches:true,webAdminAccountLogin:true,authenticatedSessionVerified:true,loggedOutAccessRejected:true,oldCookieRejectedByServer:true,incorrectPasswordRejected:true,scope:'Real installed Windows authentication module through pinned SSH to the live HTTP control plane; renderer form clicks and IPC navigation not tested'};
  fs.writeFileSync(reportFile,JSON.stringify({...attempt,...report},null,2));console.log(JSON.stringify(report,null,2));
 }finally{if(loggedIn)await session.logout();session.clear();}
})().catch(error=>{fs.writeFileSync(reportFile,JSON.stringify({...attempt,result:'FAIL',completedAt:new Date().toISOString(),error:error.message},null,2));console.error(error.message);process.exitCode=1;});
