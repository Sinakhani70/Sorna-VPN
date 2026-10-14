async function publishSharedSubscription(prepared,rpc,clientId){
  if(prepared.length<2)return null;
  const anchor=prepared.find(item=>item.node.id==='main');
  if(!anchor)return null;
  const sources=[];
  for(const item of prepared.filter(item=>!item.coordinator)){
    const rows=await rpc(item,'getClients');
    if(!Array.isArray(rows))throw Error('Invalid subscription account inventory');
    const client=rows.find(row=>row.id===clientId);
    if(!client)throw Error('A created account is missing; shared subscription recovery stopped');
    if(!client.subscriptionUrl?.startsWith('https://'))return null;
    sources.push({host:item.node.target.ip,url:client.subscriptionUrl});
  }
  const url=await rpc(anchor,'setClusterSubscription',[clientId,sources]);
  if(typeof url!=='string'||!url.includes('/cluster-sub/'))throw Error('Shared subscription acknowledgement is invalid');
  return url;
}
module.exports={publishSharedSubscription};
