const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
const {prepareDomains,prepareServers}=require('../desktop/installation-start.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const draft=await prepareDomains({mainServer:input.target,multiLocationEnabled:false,tunnelEnabled:false,webPanel:{domain:''}});
 const connection=await ssh.connect(draft.mainServer,(_,fingerprint)=>fingerprint===input.fingerprint);
 try{
  await prepareServers([{id:'main',target:draft.mainServer,connection}],fs.readFileSync('remote/prepare_installation.py','utf8'),ssh,event=>console.log(JSON.stringify(event)));
  const output=await ssh.exec(connection,"stat -c '%a %n' '/root/sorna vpn' '/root/sorna vpn/prepare_installation.py' '/root/sorna vpn/update.log' '/root/sorna vpn/upgrade.log'",'',()=>{},30000);
  const report={checkedAt:new Date().toISOString(),result:'PASS',sshDomain:draft.mainServer.sshHost,hostKeyPinned:true,ubuntuUpdateUpgrade:true,workspace:output.trim().split('\n'),fullFreshInstallationTested:false};
  fs.writeFileSync('artifacts/feature-validation/installation-start.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }finally{connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
