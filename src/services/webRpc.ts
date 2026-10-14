// Retry a lost response with an unchanged operation ID, never a new account request.
export async function webRpcResponse(method:string,args:unknown[]):Promise<Response>{
  const creating=method==='createClient' && args.length===1 && args[0]!==null && typeof args[0]==='object' && !Array.isArray(args[0]);
  const operation=creating?Array.from(crypto.getRandomValues(new Uint8Array(16)),byte=>byte.toString(16).padStart(2,'0')).join(''):undefined;
  const requestArgs=creating?[{...args[0] as Record<string,unknown>,webCreationOperation:operation}]:args;
  const body=JSON.stringify({method,args:requestArgs});
  const send=async()=>{
    const response=await fetch('/api/rpc',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body});
    if(response.status===401)window.dispatchEvent(new Event('sorna-session-expired'));
    return response;
  };
  try{return await send();}
  catch(error){
    if(!creating)throw error;
    return send();
  }
}
