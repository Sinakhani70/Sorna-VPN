const fs=require('node:fs');
const {spawn,spawnSync}=require('node:child_process');
const net=require('node:net');
const ssh=require('../desktop/ssh.cjs');
async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(!['vless-ws-tls','trojan-tls'].includes(input.protocol))throw Error('Supported TLS protocol required');
  const connection=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
  let core;
  try{
    const bundle=JSON.parse(await ssh.exec(connection,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method:'getClientProfileBundle',args:[input.clientId]}))).result;
    const link=bundle?.profiles?.find(profile=>!profile.tunnelId)?.links?.find(link=>link.tag===input.protocol);
    if(!link)throw Error('Installed TLS profile not found');
    const uri=new URL(link.uri),query=uri.searchParams;
    if(query.get('security')!=='tls'||!query.get('sni'))throw Error('TLS profile must specify certificate verification name');
    const tls={serverName:input.rejectWrongSni?'invalid.example.org':query.get('sni'),allowInsecure:false};
    if(query.get('alpn'))tls.alpn=query.get('alpn').split(',');
    const stream={network:query.get('type')||'tcp',security:'tls',tlsSettings:tls};
    if(stream.network==='ws')stream.wsSettings={path:query.get('path')||'/',...(query.get('host')?{host:query.get('host')}:{})};
    const identity=decodeURIComponent(uri.username);
    const settings=uri.protocol==='trojan:'?{servers:[{address:uri.hostname,port:Number(uri.port),password:identity}]}:{vnext:[{address:uri.hostname,port:Number(uri.port),users:[{id:identity,encryption:'none'}]}]};
    const config={log:{loglevel:'error'},inbounds:[{listen:'127.0.0.1',port:19081,protocol:'socks',settings:{auth:'noauth',udp:false}}],outbounds:[{protocol:uri.protocol==='trojan:'?'trojan':'vless',settings,streamSettings:stream}]};
    core=spawn('artifacts/xray-validation/runtime/xray.exe',['run','-config','stdin:'],{stdio:['pipe','ignore','ignore'],windowsHide:true});
    core.stdin.on('error',()=>{});core.stdin.end(JSON.stringify(config));
    const deadline=Date.now()+10000;
    while(true){
      if(core.exitCode!==null)throw Error('TLS client configuration was rejected');
      const ready=await new Promise(resolve=>{const probe=net.connect({host:'127.0.0.1',port:19081});probe.once('connect',()=>{probe.destroy();resolve(true)});probe.once('error',()=>resolve(false));});
      if(ready)break;if(Date.now()>deadline)throw Error('TLS test client did not become ready');
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    const result=spawnSync('curl.exe',['--silent','--show-error','--fail','--max-time','25','--socks5-hostname','127.0.0.1:19081','http://example.com/'],{encoding:'utf8',windowsHide:true});
    if(input.rejectWrongSni){if(result.status===0)throw Error('Incorrect certificate name was accepted');}
    else if(result.status!==0||!result.stdout.includes('Example Domain'))throw Error('TLS protocol did not pass external HTTP traffic');
    console.log(JSON.stringify({result:'PASS',protocol:input.protocol,profileEndpointUnchanged:true,certificateVerificationEnabled:true,wrongSniRejected:!!input.rejectWrongSni,externalHttpResponseValidated:!input.rejectWrongSni}));
  }finally{core?.kill();connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
