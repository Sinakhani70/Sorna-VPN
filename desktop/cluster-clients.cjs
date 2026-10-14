const {randomBytes}=require('node:crypto');
const {publishSharedSubscription}=require('./shared-subscription.cjs');
function mergeClients(groups){
  const clients=new Map();
  for(const {node,rows} of groups)for(const row of rows){
    if(!row||typeof row.id!=='string')throw Error('Invalid installed client response');
    let merged=clients.get(row.id);
    if(!merged){merged={...row,trafficUsedGb:0,trafficUsedBytes:'0',trafficMetricsAvailable:true,assignedServerIds:[],inboundLinks:[],nodeProfiles:[],clusterSyncStatus:'synchronized'};clients.set(row.id,merged);}
    const used=row.trafficUsedGb??0;
    if(typeof used!=='number'||!Number.isFinite(used)||used<0)throw Error('Invalid client traffic measurement');
    merged.trafficUsedGb+=used;
    merged.trafficMetricsAvailable=merged.trafficMetricsAvailable&&row.trafficMetricsAvailable===true;
    if(typeof row.trafficUsedBytes==='string'&&/^\d{1,30}$/.test(row.trafficUsedBytes))merged.trafficUsedBytes=(BigInt(merged.trafficUsedBytes)+BigInt(row.trafficUsedBytes)).toString();
    else merged.trafficMetricsAvailable=false;
    if(merged.trafficLimitGb>0&&merged.trafficMetricsAvailable){
      const quotaBytes=BigInt(Math.floor(merged.trafficLimitGb*1000000000));
      if(BigInt(merged.trafficUsedBytes)>=quotaBytes){
        merged.clusterQuotaExceeded=true;
        if(merged.status==='ACTIVE')merged.clusterSyncStatus='quota-exhausted-pending-sync';
      }
    }
    if(merged.name!==row.name||merged.status!==row.status||merged.expiresAt!==row.expiresAt)merged.clusterSyncStatus='diverged';
    if(row.clusterSubscriptionUrl)merged.subscriptionUrl=row.clusterSubscriptionUrl;
    if(merged.subscriptionUrl?.includes('/cluster-sub/'))merged.profileBundleUrl=merged.subscriptionUrl.replace('/cluster-sub/','/cluster-profile/');
    merged.assignedServerIds.push(node.id);
    merged.inboundLinks.push(...(row.inboundLinks||[]).map(link=>({...link,serverId:node.id})));
    if(row.wgTunnelId && row.wgRouteActive){for(const key of ['wgTunnelId','wgTunnelHost','wgRouteActive','wireguardRouteError','wireguardConfig','wgPublicKey','wgPrivateKey','wgPresharedKey','wgAllowedIps'])merged[key]=row[key];}
    merged.nodeProfiles.push({...row,serverId:node.id,serverIp:row.serverIp||node.target.ip});
    merged.protocols=[...new Set([...(merged.protocols||[]),...(row.protocols||[])])];
  }
  return [...clients.values()];
}
async function clusterClients(request,nodes,verify,transport,journal){
  const prepared=[];let selectedLocations;
  const supported=['getClients','createClient','deleteClient','updateClient','updateClientStatus','resetClientTraffic'];
  if(!supported.includes(request.method))throw Error('Unsupported cluster client operation');
  const expectedCount=request.method==='getClients'?0:['createClient','deleteClient','resetClientTraffic'].includes(request.method)?1:2;
  if(!Array.isArray(request.args)||request.args.length!==expectedCount)throw Error('Invalid cluster client operation arguments');
  if(request.method==='updateClient'&&(!request.args[1]||typeof request.args[1]!=='object'||Array.isArray(request.args[1])||Object.keys(request.args[1]).some(key=>!['name','status','notes','expiresAt','protocols','trojanPassword','ssPassword','sshPassword','sshUsername','wgAllowedIps','wgRotateKeys','wgTunnelId','trafficLimitGb','maxDevices','maxSessions'].includes(key))))throw Error('Unsupported cluster account update fields');
  if(request.method==='createClient'){
    const selected=request.args[0]?.assignedServerIds || ['main'];
    if(selected!==undefined&&(!Array.isArray(selected)||!selected.length||selected.some(id=>typeof id!=='string'||!nodes.some(node=>node.id===id))||new Set(selected).size!==selected.length))throw Error('Select installed client locations');
    selectedLocations=selected;
    nodes=nodes.filter(node=>node.id==='main'||selected.includes(node.id));
  }
  const rpc=async(item,method,args=[])=>{
    const command=`${item.node.target.sshUsername==='root'?'':'sudo -n '}python3 /usr/local/lib/sorna/control_plane.py rpc`;
    const response=JSON.parse(await transport.exec(item.connection,command,JSON.stringify({method,args}),()=>{},120000));
    if(response.error)throw Error(response.error);return response.result;
  };
  try{
    // Verify all selected nodes before changing any client account.
    for(const node of nodes){
      const connection=await transport.connect(node.target,verify),item={node,connection};prepared.push(item);
      const identity=await rpc(item,'getNodeIdentity');
      if(identity?.nodeId!==node.id)throw Error('Cluster client node identity mismatch: '+node.id);
      item.coordinator=request.method==='createClient'&&!selectedLocations.includes(node.id);
      item.rows=await rpc(item,'getClients');
      if(!Array.isArray(item.rows))throw Error('Invalid client inventory from '+node.id);
    }
    if(request.method==='getClients'){
      const merged=mergeClients(prepared),anchor=prepared.find(item=>item.node.id==='main');
      if(anchor){const urls=await rpc(anchor,'getClusterSubscriptionUrls');for(const client of merged)if(urls[client.id]){client.subscriptionUrl=urls[client.id];client.profileBundleUrl=urls[client.id].replace('/cluster-sub/','/cluster-profile/');}}
      return merged;
    }
    if(request.method==='createClient'){
      const id='cli-'+randomBytes(8).toString('hex'),created=[];
      if(journal?.read())throw Error('Resolve the pending client operation first');
      for(const item of prepared)item.operationId=randomBytes(16).toString('hex');
      const record={method:'createClient',id:randomBytes(16).toString('hex'),clientId:id,phase:'applying',nodes:prepared.map(item=>({id:item.node.id,ip:item.node.target.ip,sshPort:item.node.target.sshPort,operationId:item.operationId,coordinator:item.coordinator}))};
      journal?.write(record);
      try{
        for(const item of prepared.filter(item=>!item.coordinator)){
          const row=await rpc(item,'createClient',[{...request.args[0],clusterClientId:id,clusterOperationId:item.operationId}]);
          if(row?.id!==id)throw Error('Created client identity did not match');
          created.push({node:item.node,rows:[row]});
        }
      }catch(error){
        const failed=[];
        for(const item of [...prepared].reverse().filter(item=>!item.coordinator))try{await rpc(item,'discardCreatedClient',[id,item.operationId]);}catch{failed.push(item.node.id);}
        if(failed.length)throw Error('Client creation failed; recovery remains on '+failed.join(', '));
        journal?.clear();throw error;
      }
      journal?.write({...record,phase:'committing'});
      const failed=[];
      for(const item of prepared.filter(item=>!item.coordinator))try{await rpc(item,'commitCreatedClient',[id,item.operationId]);}catch{failed.push(item.node.id);}
      if(failed.length)throw Error('Client created but creation-record cleanup remains on '+failed.join(', '));
      journal?.write({...record,phase:'publishing'});
      try{
        const url=await publishSharedSubscription(prepared,rpc,id);
        if(url)created[0].rows[0].clusterSubscriptionUrl=url;
      }catch{throw Error('Client accounts were created; shared subscription setup remains pending for reconnect recovery');}
      journal?.clear();
      return mergeClients(created)[0];
    }
    const id=request.args[0];
    if(typeof id!=='string')throw Error('A client ID is required');
    const affected=prepared.filter(item=>item.rows.some(row=>row.id===id));
    if(!affected.length)throw Error('Client is not installed on the connected cluster');
    if(request.method==='resetClientTraffic'){
      if(journal?.read())throw Error('Resolve the pending account operation before resetting usage');
      for(const item of affected){
        const client=item.rows.find(row=>row.id===id);
        if(client.trafficMetricsAvailable!==true)throw Error('Complete measured traffic is required before reset');
      }
      if(!journal)throw Error('Durable account operation journal is required for traffic reset');
      const operationId=randomBytes(16).toString('hex');
      journal.write({
        method:'resetClientTraffic',
        id:randomBytes(16).toString('hex'),
        clientId:id,
        phase:'applying',
        nodes:affected.map(item=>({
          id:item.node.id,
          ip:item.node.target.ip,
          sshPort:item.node.target.sshPort,
          operationId,
          revision:item.rows.find(row=>row.id===id).clientRevision
        }))
      });
      for(const item of affected){
        const client=item.rows.find(row=>row.id===id);
        const result=await rpc(item,'resetClientTraffic',[id,client.clientRevision,operationId]);
        if(result!==true)throw Error('Traffic reset was not acknowledged on '+item.node.id);
      }
      journal.clear();
      return true;
    }
    let deletionRecord;
    if(journal){
      if(journal.read())throw Error('Resolve the pending client operation before deleting another account');
      for(const item of affected)item.operationId=randomBytes(16).toString('hex');
      deletionRecord={method:request.method,id:randomBytes(16).toString('hex'),clientId:id,phase:'applying',nodes:affected.map(item=>({id:item.node.id,ip:item.node.target.ip,sshPort:item.node.target.sshPort,operationId:item.operationId,revision:item.rows.find(row=>row.id===id).clientRevision}))};
      journal.write(deletionRecord);
    }
    const attempted=[];
    try{
      for(const item of affected){
        const original=item.rows.find(row=>row.id===id);
        if(typeof original.clientRevision!=='string')throw Error('Update the node control plane before using guarded cluster operations');
        item.operationId=item.operationId||randomBytes(16).toString('hex');attempted.push(item);
        const args=[...request.args,{revision:original.clientRevision,operationId:item.operationId}];
        const result=await rpc(item,request.method,args);
        if(result?.success!==true||result.operationId!==item.operationId)throw Error('Cluster change acknowledgement did not match its operation');
        item.changedRevision=result.clientRevision;
      }
    }catch(error){
      if(request.method==='deleteClient'){
        const failed=[];
        for(const item of [...attempted].reverse())try{
          const original=item.rows.find(row=>row.id===id),current=(await rpc(item,'getClients')).find(row=>row.id===id);
          if(!current){
            await rpc(item,'restoreDeletedClient',[id,item.operationId]);
            const restored=(await rpc(item,'getClients')).find(row=>row.id===id);
            if(!restored||restored.uuid!==original.uuid||(restored.status!==original.status&&restored.status!=='EXPIRED'))throw Error('Deletion recovery readback did not match');
          }
          else if(current.clientRevision!==original.clientRevision)throw Error('A newer account prevents recovery');
          await rpc(item,'commitDeletedClient',[id,item.operationId]);
        }catch{failed.push(item.node.id);}
        if(failed.length)throw Error('Cluster client deletion failed; recovery is incomplete on '+failed.join(', '));
        if(deletionRecord)journal.clear();
        throw Error('Cluster client deletion failed and original accounts were restored: '+error.message);
      }
      const failed=[];
      for(const item of [...attempted].reverse()){
        const original=item.rows.find(row=>row.id===id);
        const changedFields=Object.keys(request.args[1]||{}).filter(key=>key!=='wgRotateKeys');
        if(request.args[1]?.protocols)changedFields.push('protocolIds','wgPrivateKey','wgPublicKey','wgPresharedKey','wgAllowedIps','wgPersistentKeepalive','wgClientMtu','wgEnabled','wireguardConfig','sshUsername','sshPassword','sshCreationOperation','sshTransport','sshSni','sshPort');
        if(request.args[1]?.sshUsername)changedFields.push('sshCreationOperation');
        if(request.args[1]?.wgRotateKeys)changedFields.push('wgPrivateKey','wgPublicKey','wgPresharedKey');
        const changes=request.method==='updateClientStatus'?{status:original.status}:Object.fromEntries(changedFields.map(key=>[key,original[key]]));
        try{
          await rpc(item,'restoreClientChange',[id,item.operationId,original.clientRevision]);
          const restored=(await rpc(item,'getClients')).find(row=>row.id===id);
          if(!restored||Object.entries(changes).some(([key,value])=>JSON.stringify(restored[key])!==JSON.stringify(value)&&!(key==='status'&&restored.status==='EXPIRED'&&restored.expiresAt&&Date.parse(restored.expiresAt)<=Date.now())))throw Error('Recovery readback did not match');
        }catch{failed.push(item.node.id);}
      }
      if(failed.length)throw Error('Cluster client change failed; recovery is incomplete on '+failed.join(', '));
      if(deletionRecord)journal.clear();
      throw Error('Cluster client change failed and previous values were restored: '+error.message);
    }
    {
      if(deletionRecord)journal.write({...deletionRecord,phase:'committing'});
      const failed=[];
      for(const item of affected)try{await rpc(item,request.method==='deleteClient'?'commitDeletedClient':'commitClientChange',[id,item.operationId]);}catch{failed.push(item.node.id);}
      if(failed.length)throw Error('Client change completed but recovery-record cleanup remains on '+failed.join(', '));
      if(deletionRecord)journal.clear();
    }
    if(request.method==='updateClient'){
      const updated=[];
      for(const item of affected)updated.push({node:item.node,rows:(await rpc(item,'getClients')).filter(row=>row.id===id)});
      return mergeClients(updated)[0];
    }
    return true;
  }finally{for(const item of prepared)item.connection.end();}
}
async function syncClusterQuotas(nodes,verify,transport,journal){
  const clients=await clusterClients({method:'getClients',args:[]},nodes,verify,transport,journal);
  const overQuota=clients.filter(c=>c.clusterQuotaExceeded&&c.status==='ACTIVE'&&c.assignedServerIds.length>1);
  const suspended=[];
  for(const client of overQuota){
    await clusterClients({method:'updateClientStatus',args:[client.id,'SUSPENDED']},nodes,verify,transport,journal);
    suspended.push(client.id);
  }
  return {checkedCount:clients.length,suspendedCount:suspended.length,suspendedClientIds:suspended};
}
module.exports={clusterClients,mergeClients,syncClusterQuotas};

