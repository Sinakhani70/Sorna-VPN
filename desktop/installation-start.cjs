const {isIP}=require('node:net');
const freeDomain=require('./free-domain.cjs');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');

async function prepareDomains(draft,allocate=freeDomain.allocate){
  const result=structuredClone(draft);
  const nodes=[result.mainServer,...(result.multiLocationEnabled?result.additionalServers:[]),...(result.tunnelEnabled?[result.tunnelServer]:[])];
  for(const node of nodes){
    if(isIP(node.ip)!==4)throw Error('Enter a public IPv4 address to allocate the initial SSH domain');
    const chosenDomain=node.domain||(node===result.mainServer&&result.webPanel?.domain&&!result.webPanel.domain.endsWith('.a-i.sh')&&!result.webPanel.domain.endsWith('.sslip.io')&&result.webPanel.domain!=='vpn.mydomain.com'?result.webPanel.domain:undefined);
    let domain;
    const provider = node.provider || (chosenDomain?.endsWith('.a-i.sh') ? 'a-i.sh' : chosenDomain?.endsWith('.nip.io') ? 'nip.io' : chosenDomain?.endsWith('.traefik.me') ? 'traefik.me' : (chosenDomain?.endsWith('.sslip.io') ? 'sslip.io' : undefined));
    const invokeAllocate = async (opts) => {
      try {
        return await allocate(opts);
      } catch (err) {
        if (err instanceof TypeError && err.message?.includes('replaceAll')) {
          return await allocate(typeof opts === 'string' ? opts : opts.ip);
        }
        throw err;
      }
    };

    try {
      if(chosenDomain || provider){
        domain = await invokeAllocate({ ip: node.ip, domain: chosenDomain, provider });
      } else {
        domain = await invokeAllocate(node.ip);
      }
    } catch (primaryErr) {
      if ((!provider || provider === 'a-i.sh') && /timed out|ENOTFOUND|does not match/i.test(primaryErr?.message || '')) {
        try {
          domain = await invokeAllocate({ ip: node.ip, provider: 'traefik.me' });
        } catch {
          throw primaryErr;
        }
      } else {
        throw primaryErr;
      }
    }
    node.sshHost=domain.hostname;
    if(node===result.mainServer&&(!result.webPanel.domain||result.webPanel.domain.endsWith('.a-i.sh')||result.webPanel.domain.endsWith('.sslip.io'))){
      result.webPanel.domain=domain.hostname;
    }
  }
  return result;
}
async function prepareServers(nodes,source,transport,notify=()=>{},options={}){
  const worker=Buffer.from(fs.readFileSync(path.join(__dirname,'../remote/preparation_job.py'),'utf8')).toString('base64');
  const digest=crypto.createHash('sha256').update(source).digest('hex');
  const sleep=options.sleep||((ms)=>new Promise(resolve=>setTimeout(resolve,ms)));
  for(const node of nodes){
    const resuming=!!node.preparationRunId;
    node.preparationRunId ||= crypto.randomBytes(16).toString('hex');
    const command=`${node.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${worker}'))"`;
    const deadline=Date.now()+95*60000;
    const query=async initialAction=>{
      let action=initialAction,connectNeeded=false;
      for(let attempt=0;attempt<3;attempt++){
        try{
          if(connectNeeded){node.connection=await options.reconnect(node);connectNeeded=false;}
          const request={action,runId:node.preparationRunId,sourceSha256:digest,...(action==='start'?{source}:{})};
          const response=JSON.parse(await transport.exec(node.connection,command,JSON.stringify(request)+'\n',()=>{},45000));
          if(response.runId!==node.preparationRunId||response.sourceSha256!==digest||!['pending','running','completed','failed','unknown','absent'].includes(response.phase))throw Error('Preparation job identity or status differs');
          return response;
        }catch(error){
          const disconnected=/disconnected|timed out|ECONN|not connected|No response|Channel open failure/i.test(error.message||'');
          if(connectNeeded&&!disconnected)throw error;
          if(!disconnected&&action!=='status')throw error;
          if(attempt===2)throw error;
          // A missing start acknowledgement is inspected with the same identity.
          // Never send start again after an uncertain transport outcome.
          if(disconnected){
            if(!options.reconnect)throw error;
            try{node.connection.end();}catch{}
            connectNeeded=true;
          }
          action='status';await sleep(5000);
        }
      }
    };
    let response=await query(resuming?'status':'start'),lastEvent='',lastSequence=0;
    for(;;){
      const history=response.events;
      if(history!==undefined&&(!Array.isArray(history)||history.length>32))throw Error('Invalid preparation event history');
      const events=history?.length?history:response.event?[response.event]:[];
      let previous=0;
      for(const event of events){
        if(!event||!['preparation','update','upgrade','clock'].includes(event.stage)||!['running','completed','failed'].includes(event.status))throw Error('Invalid preparation event history');
        if(history?.length){
          if(!Number.isSafeInteger(event.sequence)||event.sequence<=previous)throw Error('Invalid preparation event order');
          previous=event.sequence;
          if(event.sequence<=lastSequence)continue;
          if(event.sequence!==lastSequence+1)throw Error('Preparation event history is incomplete; inspect the existing job');
          lastSequence=event.sequence;
        }
        const key=JSON.stringify(event);
        if(key!==lastEvent){notify({id:node.id+'-'+event.stage,title:'Ubuntu '+event.stage,status:event.status,serverTarget:node.target.ip});lastEvent=key;}
      }
      if(history?.length&&previous<lastSequence)throw Error('Preparation event history moved backwards; inspect the existing job');
      if(response.phase==='completed'){
        const final=events.at(-1);
        if(!final||final.stage!=='preparation'||final.status!=='completed')throw Error('Preparation completion was not observed');
        break;
      }
      if(['failed','unknown','absent'].includes(response.phase))throw Error('Ubuntu preparation '+response.phase+'; inspect existing job '+node.preparationRunId+' before retrying');
      if(Date.now()>deadline)throw Error('Ubuntu preparation observation timed out; inspect existing job '+node.preparationRunId+' before retrying');
      await sleep(5000);response=await query('status');
    }
    node.ubuntuPrepared=true;
  }
}
module.exports={prepareDomains,prepareServers};
