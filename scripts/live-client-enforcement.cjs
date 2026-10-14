const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const ssh=require('../desktop/ssh.cjs');

async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host fingerprint required');
  const conn=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  const prefix=input.target.sshUsername==='root'?'':'sudo -n ';
  async function rpc(method,args){
    const response=JSON.parse(await ssh.exec(conn,prefix+'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args}),()=>{},120000));
    if(response.error)throw Error(response.error);
    return response.result;
  }
  let identifier;
  function traffic(expectBlocked=false){
    const result=spawnSync(process.execPath,['scripts/live-xray-test.cjs'],{input:JSON.stringify({...input,clientId:identifier,expectBlocked}),encoding:'utf8',windowsHide:true,timeout:90000});
    process.stdout.write(result.stdout||'');
    if(result.status!==0)throw Error(result.stderr||'Actual traffic test failed');
  }
  async function waitStatus(status){
    const deadline=Date.now()+90000;
    do{
      const account=(await rpc('getClients',[])).find(row=>row.id===identifier);
      if(!account)throw Error('Temporary account disappeared');
      if(account.status===status)return account;
      await new Promise(resolve=>setTimeout(resolve,2500));
    }while(Date.now()<deadline);
    throw Error('Automatic account enforcement did not reach '+status);
  }
  try{
    const created=await rpc('createClient',[{name:'Temporary automatic enforcement smoke',protocols:['vless-reality'],trafficLimitGb:1}]);
    identifier=created.id;
    traffic();
    await rpc('updateClient',[identifier,{trafficLimitGb:0.000000001}]);
    await waitStatus('SUSPENDED');
    traffic(true);
    console.log('MEASURED_QUOTA_ENFORCEMENT_PASSED');
    await rpc('updateClient',[identifier,{trafficLimitGb:0,status:'ACTIVE'}]);
    traffic();
    await rpc('updateClient',[identifier,{expiresAt:new Date(Date.now()+10000).toISOString()}]);
    await waitStatus('EXPIRED');
    traffic(true);
    console.log('AUTOMATIC_EXPIRY_ENFORCEMENT_PASSED');
  }finally{
    try{if(identifier){await rpc('deleteClient',[identifier]);console.log('TEMPORARY_ENFORCEMENT_ACCOUNT_REMOVED');}}
    finally{conn.end();}
  }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
