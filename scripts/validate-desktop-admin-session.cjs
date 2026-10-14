const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
const {adminSession}=require('../desktop/admin-session.cjs');
async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host pin required');
  const session=adminSession(ssh,(_,pin)=>pin===input.fingerprint);
  const checks=[];
  try{
    await session.login(input.target,input.username,input.password);
    checks.push({check:'Web admin credentials accepted through pinned SSH',status:'PASS'});
    await session.require();
    checks.push({check:'Authenticated server RPC accepted',status:'PASS'});
    await session.logout();
    let rejected=false;
    try{await session.require();}catch(error){if(error.message==='Sign in to the Windows app first')rejected=true;else throw error;}
    if(!rejected)throw Error('Signed-out session remained usable');
    checks.push({check:'Signed-out session rejected',status:'PASS'});
    const report={checkedAt:new Date().toISOString(),scope:'Real desktop authentication module against installed agent; UI form submission is a separate check',checks};
    fs.writeFileSync('artifacts/feature-validation/desktop-admin-session-live.json',JSON.stringify(report,null,2));
    console.log(JSON.stringify(report));
  }finally{await session.logout().catch(()=>{});session.clear();}
}
main().catch(()=>{console.error('Desktop admin session validation failed; no credentials or cookies logged');process.exitCode=1;});
