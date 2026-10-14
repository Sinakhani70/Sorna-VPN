/** Candidate only: require Web Crypto even on HTTP where randomUUID is absent. */
function secureBytes(length:number):Uint8Array {
  const provider=globalThis.crypto;
  if(!provider||typeof provider.getRandomValues!=='function')throw Error('Secure credential generation is unavailable');
  return provider.getRandomValues(new Uint8Array(length));
}

export function secureUuid():string {
  const bytes=secureBytes(16);
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,byte=>byte.toString(16).padStart(2,'0')).join('');
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function secureShortId():string {
  return Array.from(secureBytes(8),byte=>byte.toString(16).padStart(2,'0')).join('');
}

export function securePassword(length=18,characters='ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$%^&*'):string {
  if(!Number.isInteger(length)||length<1||length>1024)throw Error('Invalid password length');
  if(!characters||characters.length>128||new Set(characters).size!==characters.length||!/^[\x21-\x7e]+$/.test(characters))throw Error('Invalid password alphabet');
  const ceiling=Math.floor(256/characters.length)*characters.length;
  let result='';
  while(result.length<length){
    for(const byte of secureBytes(Math.min(1024,(length-result.length)*2))){
      if(byte<ceiling&&result.length<length)result+=characters[byte%characters.length];
    }
  }
  return result;
}
