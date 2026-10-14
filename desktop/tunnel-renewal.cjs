const {executeTunnel}=require('./tunnel-control.cjs');
const {deployTunnel}=require('./tunnel-orchestrator.cjs');
async function renewTunnel(tunnel,verify,transport,commit,{force=false}={}){
  const prepared=[];
  try{
    for(const side of ['entry','exit']){
      const node=tunnel[side],connection=await transport.connect(node.target,verify);
      prepared.push({...node,connection});
      const info=await executeTunnel(node,{operation:'renewal-info',generation:node.generation},verify,transport,connection);
      if(info?.success!==true||info.generation!==node.generation||info.side!==side||info.mode!==tunnel.type||!Number.isFinite(info.expiresInSeconds))throw Error('Tunnel renewal identity or certificate metadata is invalid');
      prepared.at(-1).renewal=info;
    }
    const entry=prepared[0],exit=prepared[1];
    if(entry.renewal.relayPort!==exit.renewal.relayPort||JSON.stringify(Object.entries(entry.renewal.ports).sort())!==JSON.stringify(Object.entries(exit.renewal.ports).sort()))throw Error('Both tunnel nodes must have matching forwarding configuration before renewal');
    const entryTargets=entry.renewal.targetPorts||entry.renewal.ports,exitTargets=exit.renewal.targetPorts||exit.renewal.ports;
    if(JSON.stringify(Object.entries(entryTargets).sort())!==JSON.stringify(Object.entries(exitTargets).sort()))throw Error('Tunnel target ports must match before renewal');
    const entryTypes=entry.renewal.protocolTypes||{},exitTypes=exit.renewal.protocolTypes||{};
    if(JSON.stringify(Object.entries(entryTypes).sort())!==JSON.stringify(Object.entries(exitTypes).sort()))throw Error('Tunnel protocol types must match before renewal');
    if(!force && prepared.every(node=>node.renewal.expiresInSeconds>30*86400))return {renewed:false};
    const newTunnel=await deployTunnel({mode:tunnel.type,exitServerId:exit.id,relayPort:exit.renewal.relayPort,ports:exit.renewal.ports,targetPorts:exitTargets,protocolTypes:exitTypes},prepared,()=>{},transport,async generations=>{
      const candidate={...tunnel,entry:{...tunnel.entry,generation:generations.entryGeneration},exit:{...tunnel.exit,generation:generations.exitGeneration}};
      await commit(candidate);
    });
    return {renewed:true,...newTunnel};
  }finally{for(const node of prepared)node.connection.end();}
}
module.exports={renewTunnel};
