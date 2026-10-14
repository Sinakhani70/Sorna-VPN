// Short portable tunnel names accepted by WireGuard for Windows and wg-quick.
export function wireguardFilename(name:string,id=''){
  const stem=name.normalize('NFKD').replace(/[^A-Za-z0-9_=+-]/g,'_').replace(/^_+|_+$/g,'')||'sorna';
  const suffix=id.replace(/[^A-Za-z0-9]/g,'').slice(-6);
  let safe=(suffix?stem.slice(0,8)+'-'+suffix:stem.slice(0,15));
  if(/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])$/i.test(safe))safe='wg-'+safe;
  return safe+'.conf';
}
export function checkedWireguardProfile(value:string){
  const text=value.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim()+'\n';
  if(!/^\[Interface\]$/m.test(text)||!/^\[Peer\]$/m.test(text))throw Error('A real WireGuard configuration is unavailable');
  for(const field of ['PrivateKey','PublicKey']){
    const key=text.match(new RegExp('^'+field+'\\s*=\\s*([^\\n]+)$','m'))?.[1].trim();
    if(!key||!/^[A-Za-z0-9+/]{43}=$/.test(key))throw Error('Invalid WireGuard '+field);
  }
  if(!/^Address\s*=\s*\S+/m.test(text)||!/^Endpoint\s*=\s*\S+:\d+\s*$/m.test(text))throw Error('WireGuard address or endpoint is missing');
  return text;
}
