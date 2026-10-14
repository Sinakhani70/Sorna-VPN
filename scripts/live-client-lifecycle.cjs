const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const ssh=require('../desktop/ssh.cjs');
async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(!/^cli-[0-9a-f]{16}$/.test(input.clientId||''))throw Error('Explicit test account ID required');
  const conn=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  const prefix=input.target.sshUsername==='root'?'':'sudo -n ';
  async function rpc(method,args){
    const response=JSON.parse(await ssh.exec(conn,prefix+'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args}),()=>{},120000));
    if(response.error)throw Error(response.error);
    return response.result;
  }
  function traffic(expectBlocked){
    const result=spawnSync(process.execPath,['scripts/live-xray-test.cjs'],{input:JSON.stringify({...input,expectBlocked}),encoding:'utf8',windowsHide:true,timeout:90000});
    if(result.status!==0)throw Error(result.stderr||'Traffic test process failed');
    process.stdout.write(result.stdout);
  }
  let changed=false;
  try{
    const account=(await rpc('getClients',[])).find(row=>row.id===input.clientId);
    if(!account||account.status!=='ACTIVE')throw Error('Test requires an existing ACTIVE account');
    changed=true;
    await rpc('updateClientStatus',[input.clientId,'DISABLED']);
    traffic(true);
  }finally{
    try{if(changed)await rpc('updateClientStatus',[input.clientId,'ACTIVE']);}
    finally{conn.end();}
  }
  traffic(false);
  console.log('CLIENT_STATUS_LIFECYCLE_PASSED');
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
