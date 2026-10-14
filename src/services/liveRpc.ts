import {webRpcResponse} from './webRpc';
import {desktopBridge} from './desktopProvisioning';

export async function liveRpc<T>(method:string,args:unknown[]=[]):Promise<T>{
  const bridge=desktopBridge();
  if(bridge)return bridge.rpc(method,args);
  const response=await webRpcResponse(method,args);
  const value=await response.json();
  if(!response.ok || value.error)throw new Error(value.error || 'Control plane request failed');
  return value.result;
}
