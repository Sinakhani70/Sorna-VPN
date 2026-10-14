async function collectTunnels(tunnels,read){
  return Promise.all(tunnels.map(async tunnel=>{
    const outcomes=await Promise.allSettled([read(tunnel.entry),read(tunnel.exit)]);
    const checks=outcomes.map((outcome,index)=>{
      if(outcome.status!=='fulfilled')return false;
      const health=outcome.value;
      const side=index===0?'entry':'exit';
      const client=tunnel.type==='standard'?side==='entry':side==='exit';
      return health?.success===true && health.serviceActive===true && health.listenersVerified===true && (!client||health.peerTlsVerified===true) && health.mode===tunnel.type && health.side===side && health.generation===tunnel[side].generation;
    });
    const reachable=outcomes.some(outcome=>outcome.status==='fulfilled');
    return {id:tunnel.id,name:tunnel.name,type:tunnel.type,entryServerId:tunnel.entry.id,exitServerId:tunnel.exit.id,entryServerName:tunnel.entry.target.name||tunnel.entry.id,exitServerName:tunnel.exit.target.name||tunnel.exit.id,status:checks.every(Boolean)?'healthy':reachable?'degraded':'offline',reconnectState:checks.every(Boolean)?'connected':'failed',serviceHealth:{entry:checks[0],exit:checks[1]},metricsAvailable:false,latencyMs:0,jitterMs:0,packetLossPercent:0,rxThroughputMbps:0,txThroughputMbps:0,uptime:'',lastHandshake:'',failoverActive:false};
  }));
}
module.exports={collectTunnels};
