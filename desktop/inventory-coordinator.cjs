async function configureInventoryCoordinator(nodes,transport){
  if(nodes.length<2)return;
  const main=nodes.find(node=>node.id==='main');
  if(!main)throw Error('Inventory coordinator requires the main node');
  const peers=nodes.filter(node=>node!==main);
  // Validate every pinned identity before changing any delegation.
  for(const node of peers)if(!node.connection?.sornaVerifiedHostKey)throw Error('Verified SSH host keys are required for inventory registration');
  async function rpc(node,method,args=[]){
    const prefix=node.target.sshUsername==='root'?'':'sudo -n ';
    const response=JSON.parse(await transport.exec(node.connection,prefix+'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args}),()=>{},Math.max(30000,nodes.length*15000)));
    if(response.error)throw Error(response.error);
    return response.result;
  }
  const identity=await rpc(main,'getInventoryKey');
  if(identity?.nodeId!=='main'||typeof identity.publicKey!=='string')throw Error('Inventory coordinator identity mismatch');
  for(const node of peers){
    const result=await rpc(node,'authorizeInventory',[{nodeId:node.id,username:node.target.sshUsername,publicKey:identity.publicKey}]);
    if(result?.success!==true||result.nodeId!==node.id)throw Error('Inventory authorization identity mismatch');
  }
  const result=await rpc(main,'configureInventoryPeers',[peers.map(node=>({nodeId:node.id,host:node.target.ip,port:node.target.sshPort,username:node.target.sshUsername,hostKey:node.connection.sornaVerifiedHostKey}))]);
  if(result?.success!==true||result.peerCount!==peers.length)throw Error('Inventory registration was not acknowledged');
}
async function configureTunnelCoordinator(nodes,transport){
  const main=nodes.find(node=>node.id==='main');
  if(!main)throw Error('Main tunnel coordinator required');
  for(const node of nodes)if(node!==main&&!node.connection?.sornaVerifiedHostKey)throw Error('Verified SSH host keys required');
  const rpc=async(node,method,args=[])=>{
    const prefix=node.target.sshUsername==='root'?'':'sudo -n ';
    const response=JSON.parse(await transport.exec(node.connection,prefix+'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args}),()=>{},30000));
    if(response.error)throw Error(response.error);return response.result;
  };
  const key=await rpc(main,'getTunnelManagementKey');
  if(key.nodeId!=='main'||typeof key.publicKey!=='string')throw Error('Tunnel coordinator identity mismatch');
  for(const node of nodes.filter(node=>node!==main)){
    const result=await rpc(node,'authorizeTunnelManagement',[{nodeId:node.id,username:node.target.sshUsername,publicKey:key.publicKey}]);
    if(result?.success!==true||result.nodeId!==node.id)throw Error('Tunnel delegation failed');
  }
}
module.exports={configureInventoryCoordinator,configureTunnelCoordinator};
