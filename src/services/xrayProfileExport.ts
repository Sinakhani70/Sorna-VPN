export function xrayProfileExport(links:Array<{uri:string}>,format:'b64'|'clash'|'singbox'){
  if(format==='b64')return btoa(String.fromCharCode(...new TextEncoder().encode(links.map(link=>link.uri).join('\n'))));
  const profiles=links.map(({uri},index)=>{
    let url:URL,vmess:any;
    if(uri.startsWith('vmess://')){
      vmess=JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(uri.slice(8)),character=>character.charCodeAt(0))));
      if(!vmess.add||!vmess.id||!Number.isInteger(Number(vmess.port))||Number(vmess.port)<1||Number(vmess.port)>65535||Number(vmess.aid||0)!==0)throw Error('Invalid or unsupported VMess profile');
      const host=String(vmess.add).includes(':')?'['+vmess.add+']':vmess.add;
      url=new URL(`vmess://${encodeURIComponent(vmess.id)}@${host}:${vmess.port}`);
      url.hash=vmess.ps||'Sorna';
      for(const [key,value] of Object.entries({type:vmess.net||'tcp',security:vmess.tls||'none',sni:vmess.sni||'',host:vmess.host||'',path:vmess.path||'/',alpn:vmess.alpn||''}))url.searchParams.set(key,String(value));
      if(vmess.net==='grpc'){url.searchParams.set('serviceName',vmess.path||'');url.searchParams.set('mode',vmess.type||'gun');}
    }else url=new URL(uri);
    const q=url.searchParams,type=url.protocol.slice(0,-1);
    if(!['vless','trojan','vmess','ss','hysteria2'].includes(type))throw Error('Unsupported share URI');
    const name=(decodeURIComponent(url.hash.slice(1))||'Sorna')+'-'+(index+1);
    const server=url.hostname.replace(/^\[|\]$/g,''),port=Number(url.port),identity=decodeURIComponent(url.username),security=q.get('security');
    if(!server||!Number.isInteger(port)||port<1||port>65535)throw Error('Invalid share endpoint');
    if(type==='ss'){
      if(q.get('plugin'))throw Error('Shadowsocks plugin export is not implemented');
      const method=identity,password=decodeURIComponent(url.password);
      if(!['2022-blake3-aes-128-gcm','2022-blake3-aes-256-gcm'].includes(method)||!password)throw Error('Unsupported Shadowsocks identity');
      return format==='singbox'?{type:'shadowsocks',tag:name,server,server_port:port,method,password}:{name,type:'ss',server,port,cipher:method,password,udp:true};
    }
    if(type==='hysteria2'){
      if(!identity||q.has('obfs')||q.has('obfs-password')||q.get('insecure')==='1')throw Error('Unsupported Hysteria profile options');
      const password=identity+(url.password?':'+decodeURIComponent(url.password):''),sni=q.get('sni')||server;
      return format==='singbox'?{type:'hysteria2',tag:name,server,server_port:port,password,tls:{enabled:true,server_name:sni}}:{name,type:'hysteria2',server,port,password,sni,'skip-cert-verify':false};
    }
    const transport=q.get('type')||'tcp';
    if(!['tcp','raw','ws','grpc'].includes(transport))throw Error('Unsupported transport');
    if(transport==='grpc'&&q.get('mode')==='multi')throw Error('Multi-mode gRPC export is not supported by this client format');
    if(format==='singbox'){
      const result:any={type,tag:name,server,server_port:port,...(type==='trojan'?{password:identity}:{uuid:identity})};
      if(type==='vmess')Object.assign(result,{security:vmess.scy||'auto',alter_id:0});
      if(type==='vless'&&q.get('flow'))result.flow=q.get('flow');
      if(security==='tls'||security==='reality')result.tls={enabled:true,server_name:q.get('sni')||server,utls:{enabled:true,fingerprint:q.get('fp')||'chrome'},...(q.get('alpn')?{alpn:q.get('alpn')!.split(',')}:{})};
      if(security==='reality')result.tls.reality={enabled:true,public_key:q.get('pbk'),short_id:q.get('sid')||''};
      if(transport==='ws')result.transport={type:'ws',path:q.get('path')||'/',...(q.get('host')?{headers:{Host:q.get('host')}}:{})};
      if(transport==='grpc')result.transport={type:'grpc',service_name:q.get('serviceName')||''};
      return result;
    }
    const result:any={name,type,server,port,...(type==='trojan'?{password:identity}:{uuid:identity}),network:transport==='raw'?'tcp':transport,udp:true,tls:security==='tls'||security==='reality',servername:q.get('sni')||server,'client-fingerprint':q.get('fp')||'chrome'};
    if(type==='vmess')Object.assign(result,{cipher:vmess.scy||'auto',alterId:0});
    if(type==='vless'&&q.get('flow'))result.flow=q.get('flow');
    if(security==='reality')result['reality-opts']={'public-key':q.get('pbk'),'short-id':q.get('sid')||''};
    if(q.get('alpn'))result.alpn=q.get('alpn')!.split(',');
    if(transport==='ws')result['ws-opts']={path:q.get('path')||'/',...(q.get('host')?{headers:{Host:q.get('host')}}:{})};
    if(transport==='grpc')result['grpc-opts']={'grpc-service-name':q.get('serviceName')||''};
    return result;
  });
  if(format==='clash')return JSON.stringify({'mixed-port':1080,'allow-lan':false,mode:'rule',proxies:profiles,'proxy-groups':[{name:'Sorna',type:'select',proxies:profiles.map(row=>row.name)}],rules:['MATCH,Sorna']},null,2);
  return JSON.stringify({inbounds:[{type:'mixed',tag:'local',listen:'127.0.0.1',listen_port:1080}],outbounds:[{type:'selector',tag:'Sorna',outbounds:profiles.map(row=>row.tag)},...profiles],route:{final:'Sorna'}},null,2);
}
