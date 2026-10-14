import {liveRpc} from './liveRpc';
import {GlobalDnsSettings} from '../types';

export async function testInstalledDns():Promise<{success:boolean;latencyMs:number}>{
  let timer:ReturnType<typeof setTimeout>;
  try{
    const result=await Promise.race([
      liveRpc<{success:boolean;latencyMs:number}>('testDns',[]),
      new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('DNS test timed out; retry after checking the server connection.')),25000);})
    ]);
    if(typeof result?.success!=='boolean' || !Number.isFinite(result.latencyMs) || result.latencyMs<0)throw new Error('Invalid DNS test response');
    return result;
  }finally{clearTimeout(timer!);}
}

export async function saveInstalledDns(request:GlobalDnsSettings):Promise<GlobalDnsSettings>{
  const result=await liveRpc<{success:boolean}>('configureDns',[request]);
  if(result?.success!==true)throw new Error('Server did not confirm DNS configuration');
  return readInstalledDns();
}

export async function readInstalledDns():Promise<GlobalDnsSettings>{
  let timer:ReturnType<typeof setTimeout>;
  try{return await Promise.race([
    liveRpc<GlobalDnsSettings>('getGlobalDns',[]),
    new Promise<never>((_,reject)=>{timer=setTimeout(()=>reject(new Error('DNS status readback timed out.')),10000);})
  ]);}finally{clearTimeout(timer!);}
}
