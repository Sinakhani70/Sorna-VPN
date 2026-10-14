const {isIP}=require('node:net');
const {lookup}=require('node:dns/promises');
function hostname(ip){
  if(isIP(ip)!==4||/^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(ip))throw Error('A public IPv4 address is required for automatic free DNS');
  return 'sorna-'+ip.replaceAll('.','-')+'.a-i.sh';
}
async function allocate(ip,resolver=lookup,timeoutMs=10000){
  const domain=hostname(ip);
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000)throw Error('Invalid DNS verification timeout');
  let timer;
  try{
    const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Initial hostname DNS verification timed out; SSH and server updates have not started')),timeoutMs);});
    const records=await Promise.race([Promise.resolve().then(()=>resolver(domain,{all:true})),deadline]);
    if(!Array.isArray(records)||!records.length||records.some(record=>!record||record.address!==ip))throw Error('Free hostname DNS does not match the server IP');
    return {hostname:domain,publicIp:ip,challengeType:'HTTP-01',dnsStatus:'verified',certificateStatus:'Not checked'};
  }finally{clearTimeout(timer);}
}
module.exports={hostname,allocate};
