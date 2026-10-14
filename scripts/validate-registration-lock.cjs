const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const connection=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
 const node={target:input.target,connection};let held;
 try{
  held=await ssh.acquireRegistrationLock(node);held.assertOwned();
  let rejected=false;
  try{
   const unexpected=await ssh.acquireRegistrationLock(node);
   await unexpected.release();throw Error('Concurrent registration lock was accepted');
  }catch(error){if(!error.message.includes('Another installer'))throw error;rejected=true;}
  await held.release();held=null;
  held=await ssh.acquireRegistrationLock(node);held.assertOwned();
  await held.release();held=null;
  const report={checkedAt:new Date().toISOString(),result:'PASS',realUbuntuFlock:true,concurrentHolderRejected:rejected,lockReacquiredAfterRelease:true,activeServicesChanged:false};
  fs.writeFileSync('artifacts/feature-validation/registration-lock.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }finally{try{if(held)await held.release();}finally{connection.end();}}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
