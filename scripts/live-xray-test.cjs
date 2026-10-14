const fs=require('node:fs');
const {spawn,spawnSync}=require('node:child_process');
const net=require('node:net');
const ssh=require('../desktop/ssh.cjs');
async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  const conn=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  let core;
  try{
    const response=JSON.parse(await ssh.exec(conn,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method:'getClients',args:[]})));
    if(response.error)throw Error(response.error);
    const account=response.result.find(row=>row.id===input.clientId);
    let link=account?.inboundLinks?.find(row=>row.tag==='vless-reality');
    if(input.tunnelId){
      if(input.testEntryHost||input.testEntryPort)throw Error('Tunnel profile test must use the exported endpoint unchanged');
      const bundle=JSON.parse(await ssh.exec(conn,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method:'getClientProfileBundle',args:[input.clientId]}))).result;
      link=bundle?.profiles?.find(profile=>profile.tunnelId===input.tunnelId)?.links?.find(row=>row.tag==='vless-reality');
    }
    if(!link)throw Error('Test account has no REALITY profile');
    const uri=new URL(link.uri),q=uri.searchParams;
    if(input.testEntryHost){if(!net.isIP(input.testEntryHost))throw Error('Invalid explicit test entry address');uri.hostname=input.testEntryHost;}
    if(input.testEntryPort){if(!Number.isInteger(input.testEntryPort)||input.testEntryPort<1||input.testEntryPort>65535)throw Error('Invalid test entry port');uri.port=String(input.testEntryPort);}
    const config={log:{loglevel:'debug'},inbounds:[{listen:'127.0.0.1',port:19080,protocol:'socks',settings:{auth:'noauth',udp:false}}],outbounds:[{protocol:'vless',settings:{vnext:[{address:uri.hostname,port:Number(uri.port),users:[{id:uri.username,encryption:'none',flow:q.get('flow')||''}]}]},streamSettings:{network:'tcp',security:'reality',realitySettings:{serverName:q.get('sni'),fingerprint:q.get('fp')||'chrome',publicKey:q.get('pbk'),shortId:q.get('sid')||''}}}]};
    core=spawn('artifacts/xray-validation/runtime/xray.exe',['run','-config','stdin:'],{stdio:['pipe','pipe','pipe'],windowsHide:true});
    let diagnostic='';core.stdout.on('data',data=>{diagnostic=(diagnostic+data).slice(-2048);});core.stderr.on('data',data=>{diagnostic=(diagnostic+data).slice(-2048);});
    core.stdin.end(JSON.stringify(config));
    const deadline=Date.now()+15000;
    while(true){
      if(core.exitCode!==null)throw Error('Local Xray exited before readiness: '+diagnostic);
      const ready=await new Promise(resolve=>{const probe=net.connect({host:'127.0.0.1',port:19080});probe.once('connect',()=>{probe.destroy();resolve(true);});probe.once('error',()=>resolve(false));});
      if(ready)break;
      if(Date.now()>deadline)throw Error('Local Xray readiness timed out');
      await new Promise(resolve=>setTimeout(resolve,150));
    }
    const result=spawnSync('curl.exe',['--silent','--show-error','--fail','--max-time','30','--socks5-hostname','127.0.0.1:19080','http://example.com/'],{encoding:'utf8',windowsHide:true});
    await new Promise(resolve=>setTimeout(resolve,100));
    if(input.expectBlocked){
      if(result.status===0)throw Error('Disabled account unexpectedly passed traffic');
      console.log(JSON.stringify({result:'PASS',check:'disabled REALITY account rejected',clientId:input.clientId}));
      return;
    }
    if(result.status!==0||!result.stdout.includes('Example Domain'))throw Error('REALITY traffic failed: '+(result.stderr||'Unexpected response')+' '+diagnostic);
    console.log(JSON.stringify({result:'PASS',protocol:'VLESS REALITY',clientId:input.clientId,externalHttpTarget:'example.com',responseValidated:true}));
  }finally{core?.kill();conn.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
