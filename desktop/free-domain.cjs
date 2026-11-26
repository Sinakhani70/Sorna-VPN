const {isIP}=require('node:net');
const {lookup}=require('node:dns/promises');

function validateIp(ip){
  if(isIP(ip)!==4||/^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2\d|3[01]))\./.test(ip))throw Error('A public IPv4 address is required for automatic free DNS');
  return ip;
}

function hostname(ip,provider='a-i.sh',customDomain=''){
  validateIp(ip);
  const dashed = ip.replaceAll('.','-');
  if(provider==='a-i.sh'||provider==='a-i.st'){
    return 'sorna-'+dashed+'.a-i.sh';
  }
  if(provider==='nip.io'){
    return 'sorna-'+dashed+'.nip.io';
  }
  if(provider==='traefik.me'){
    return 'sorna-'+dashed+'.traefik.me';
  }
  if(provider==='sslip.io'){
    return 'sorna-'+dashed+'.sslip.io';
  }
  if(provider==='duckdns'){
    if(!customDomain||!customDomain.trim())throw Error('DuckDNS subdomain or domain is required');
    let sub=customDomain.trim().toLowerCase();
    if(sub.endsWith('.duckdns.org'))sub=sub.slice(0,-12);
    if(!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(sub))throw Error('Invalid DuckDNS subdomain');
    return sub+'.duckdns.org';
  }
  if(provider==='dynu'){
    if(!customDomain||!customDomain.trim())throw Error('Dynu hostname is required');
    const dom=customDomain.trim().toLowerCase();
    if(!/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(dom))throw Error('Invalid Dynu hostname format');
    return dom;
  }
  return 'sorna-'+dashed+'.a-i.sh';
}

async function updateDuckDns(subdomain,token,ip,fetcher=fetch){
  const sub=subdomain.endsWith('.duckdns.org')?subdomain.slice(0,-12):subdomain;
  const url=`https://www.duckdns.org/update?domains=${encodeURIComponent(sub)}&token=${encodeURIComponent(token)}&ip=${encodeURIComponent(ip)}`;
  const res=await fetcher(url,{method:'GET',signal:AbortSignal.timeout(10000)});
  const text=(await res.text()).trim();
  if(!text.includes('OK'))throw Error(`DuckDNS update failed (${text||res.status}). Verify your subdomain and token.`);
  return true;
}

async function updateDynu(domain,credentials,ip,fetcher=fetch){
  const {username,password,token}=credentials||{};
  const pass=password||token;
  if(!pass)throw Error('Dynu requires an update password or API key/token');
  let url=`https://api.dynu.com/nic/update?hostname=${encodeURIComponent(domain)}&myip=${encodeURIComponent(ip)}`;
  const headers={};
  if(username){
    headers['Authorization']='Basic '+Buffer.from(`${username}:${pass}`).toString('base64');
  }else{
    url+=`&password=${encodeURIComponent(pass)}`;
  }
  const res=await fetcher(url,{method:'GET',headers,signal:AbortSignal.timeout(10000)});
  const text=(await res.text()).trim();
  if(!text.startsWith('good')&&!text.startsWith('nochg'))throw Error(`Dynu update failed (${text||res.status}). Check hostname and credentials.`);
  return true;
}

async function allocate(input,resolver=lookup,timeoutMs=10000,fetcher=fetch){
  const opts=typeof input==='string'?{ip:input,provider:'a-i.sh'}:input||{};
  const ip=validateIp(opts.ip);
  let provider=opts.provider;
  if(!provider){
    if(opts.domain?.endsWith('.a-i.sh')||opts.domain?.endsWith('.a-i.st'))provider='a-i.sh';
    else if(opts.domain?.endsWith('.nip.io'))provider='nip.io';
    else if(opts.domain?.endsWith('.traefik.me'))provider='traefik.me';
    else if(opts.domain?.endsWith('.sslip.io'))provider='sslip.io';
    else if(opts.domain?.endsWith('.duckdns.org'))provider='duckdns';
    else if(opts.domain?.endsWith('.dynu.net')||opts.domain?.endsWith('.freeddns.org'))provider='dynu';
    else provider='a-i.sh';
  }
  const domain = (opts.domain && opts.domain.includes('.'))
    ? (provider === 'duckdns' || provider === 'dynu' ? hostname(ip, provider, opts.domain) : opts.domain)
    : hostname(ip, provider, opts.domain);
  if(!Number.isInteger(timeoutMs)||timeoutMs<1||timeoutMs>60000)throw Error('Invalid DNS verification timeout');

  if(provider==='duckdns'&&opts.token){
    await updateDuckDns(domain,opts.token,ip,fetcher);
  }else if(provider==='dynu'&&(opts.password||opts.token)){
    await updateDynu(domain,{username:opts.username,password:opts.password,token:opts.token},ip,fetcher);
  }

  let timer;
  try{
    const deadline=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Initial hostname DNS verification timed out; SSH and server updates have not started')),timeoutMs);});
    let records;
    try {
      records = await Promise.race([Promise.resolve().then(()=>resolver(domain,{all:true})),deadline]);
    } catch (err) {
      if (typeof resolver === 'function' && resolver === lookup) {
        try {
          const { Resolver } = require('node:dns/promises');
          const fb = new Resolver();
          fb.setServers(['8.8.8.8','1.1.1.1','9.9.9.9']);
          const ips = await Promise.race([fb.resolve4(domain), deadline]);
          records = ips.map(a => ({ address: a, family: 4 }));
        } catch {
          throw err;
        }
      } else {
        throw err;
      }
    }
    let matched = Array.isArray(records) && records.length > 0 && records.some(r => r && r.address === ip);
    if (!matched && typeof resolver === 'function' && resolver === lookup) {
      try {
        const { Resolver } = require('node:dns/promises');
        const fb = new Resolver();
        fb.setServers(['8.8.8.8','1.1.1.1','9.9.9.9']);
        const ips = await Promise.race([fb.resolve4(domain), deadline]);
        if (Array.isArray(ips) && ips.includes(ip)) {
          matched = true;
        }
      } catch {}
    }
    if(!matched)throw Error('Free hostname DNS does not match the server IP');
    return {hostname:domain,publicIp:ip,provider,challengeType:'HTTP-01',dnsStatus:'verified',certificateStatus:'Not checked'};
  }finally{clearTimeout(timer);}
}

module.exports={hostname,allocate,updateDuckDns,updateDynu};
