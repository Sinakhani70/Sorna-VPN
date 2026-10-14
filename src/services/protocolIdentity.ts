export function protocolIdentity(value:string):string{
  const normalized=value.toLowerCase();
  return normalized==='ssh'?'ssh-direct':normalized;
}
