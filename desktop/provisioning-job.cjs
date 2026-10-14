const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const titles={provisioning:'Server provisioning',os:'Ubuntu and architecture verified',packages:'Install Ubuntu service dependencies','routing-runtime':'Install isolated Xray routing API runtime','security-updates':'Enable Ubuntu automatic security updates without reboot',network:'Configure BBR when supported by the current kernel',dns:'Configure and verify DNS resolver',certificate:'Issue trusted TLS certificate (HTTP port 80 must be reachable)','xray-download':'Download official Xray release and verify SHA256','xray-config':'Validate and start selected Xray listeners','hysteria-download':'Load verified Hysteria2 release','hysteria-config':'Configure and start Hysteria2 TLS listener',wireguard:'Configure kernel WireGuard and NAT',ssh:'Start dedicated OpenSSH and optional TLS wrapper',firewall:'Allow selected protocol ports without replacing existing firewall','firewall-note':'Cloud firewall reachability must be verified separately','bbr-note':'BBR unavailable in current kernel; existing congestion control retained',panel:'Deploy authenticated control plane and web panel',health:'Verify services, local listeners and control-plane health',reboot:'Ubuntu reports a reboot is required; no reboot was performed',update:'Update Ubuntu package index',upgrade:'Upgrade Ubuntu packages without distribution upgrade or automatic reboot'};

async function runProvisioningJob(node,payload,transport,notify=()=>{},options={}){
 const frame=JSON.stringify(payload)+'\n';
 const identity={sourceSha256:crypto.createHash('sha256').update(payload.provisionSource).digest('hex'),inputSha256:crypto.createHash('sha256').update(frame).digest('hex')};
 if(node.provisioningRunId&&(!node.provisioningIdentity||node.provisioningIdentity.sourceSha256!==identity.sourceSha256||node.provisioningIdentity.inputSha256!==identity.inputSha256))throw Error('Existing provisioning job has different inputs; inspect it before starting another');
 const resuming=!!node.provisioningRunId;
 node.provisioningRunId ||= crypto.randomBytes(16).toString('hex');node.provisioningIdentity=identity;
 const worker=Buffer.from(fs.readFileSync(path.join(__dirname,'../remote/provisioning_job.py'),'utf8')).toString('base64');
 const command=`${node.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${worker}'))"`;
 const sleep=options.sleep||((ms)=>new Promise(resolve=>setTimeout(resolve,ms)));
 const query=async initial=>{
  let action=initial,reconnect=false;
  for(let attempt=0;attempt<3;attempt++){
   try{
    if(reconnect){node.connection=await options.reconnect(node);reconnect=false;}
    const request={action,runId:node.provisioningRunId,...identity,...(action==='start'?{payloadJson:frame}:{})};
    const input=JSON.stringify(request)+'\n';
    if(Buffer.byteLength(input)>128*1024*1024)throw Error('Provisioning job request exceeds 128 MiB');
    const result=JSON.parse(await transport.exec(node.connection,command,input,()=>{},action==='start'?1800000:45000));
    if(result.runId!==node.provisioningRunId||result.sourceSha256!==identity.sourceSha256||result.inputSha256!==identity.inputSha256||!['pending','running','completed','failed','unknown','absent'].includes(result.phase)||!Array.isArray(result.events)||result.events.length>64)throw Error('Provisioning job identity or status differs');
    return result;
   }catch(error){
    if(!/disconnected|timed out|ECONN|not connected|No response|Channel open failure/i.test(error.message||'')||!options.reconnect||attempt===2)throw error;
    try{node.connection.end();}catch{}
    action='status';reconnect=true;await sleep(5000);
   }
  }
 };
 const deadline=Date.now()+155*60000;
 let result=await query(resuming?'status':'start'),last=0;
 for(;;){
  let previous=0;
  for(const event of result.events){
   if(!event||!Number.isSafeInteger(event.sequence)||event.sequence<=previous||typeof event.stage!=='string'||!(/^[a-z][a-z0-9-]{0,79}$/).test(event.stage)||!['running','completed','failed','warning'].includes(event.status))throw Error('Invalid provisioning event history');
   previous=event.sequence;
   if(event.sequence<=last)continue;
   if(event.sequence!==last+1)throw Error('Provisioning history is incomplete; inspect the existing job');
   last=event.sequence;notify({id:node.id+'-'+event.stage,title:titles[event.stage]||'Server installation: '+event.stage,status:event.status,serverTarget:node.target.ip});
  }
  if(result.events.length&&previous<last)throw Error('Provisioning history moved backwards; inspect the existing job');
  if(result.phase==='completed'){
   const final=result.events.at(-1);
   if(!final||final.stage!=='provisioning'||final.status!=='completed')throw Error('Provisioning completion was not observed');
   return {runId:node.provisioningRunId,...identity};
  }
  if(['failed','unknown','absent'].includes(result.phase))throw Error('Server provisioning '+result.phase+'; inspect existing job '+node.provisioningRunId+' before retrying');
  if(Date.now()>deadline)throw Error('Provisioning observation timed out; inspect existing job '+node.provisioningRunId+' before retrying');
  await sleep(5000);result=await query('status');
 }
}
module.exports={runProvisioningJob};
