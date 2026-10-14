async function collectServers(nodes,read){
  const results=await Promise.allSettled(nodes.map(async node=>{
    const rows=await read(node);
    if(!Array.isArray(rows)||rows.length!==1||!rows[0]||typeof rows[0]!=='object')throw Error('Invalid node inventory');
    return {...rows[0],id:node.id};
  }));
  return results.map((result,index)=>{
    if(result.status==='fulfilled')return result.value;
    const node=nodes[index];
    return {id:node.id,name:node.target.name||node.id,ip:node.target.ip,country:'',countryCode:'UN',city:'',role:node.id==='main'?'MAIN':'MULTI-LOCATION',ssh:{username:'',authMethod:'private_key',port:node.target.sshPort},status:'offline',latencyMs:0,uptime:'',cpuUsage:0,cpuMetricsAvailable:false,ramUsage:0,diskUsage:0,networkRxMbps:0,networkTxMbps:0,networkMetricsAvailable:false,activeClients:0,protocolsCount:0,isExitEligible:false,version:'',lastSeen:''};
  });
}
module.exports={collectServers};
