async function configureCertificateCoordinator(nodes,transport){
  if(nodes.length<2)return;
  const main=nodes.find(node=>node.id==='main');
  if(!main)throw Error('Certificate coordinator needs the main node');
  async function rpc(node,method,args=[]){
    const command=`${node.target.sshUsername==='root'?'':'sudo -n '}python3 /usr/local/lib/sorna/control_plane.py rpc`;
    const response=JSON.parse(await transport.exec(node.connection,command,JSON.stringify({method,args}),()=>{},method==='configureCertificateCoordinator'?Math.max(180000,nodes.length*300000):180000));
    if(response.error)throw Error(response.error);return response.result;
  }
  const identity=await rpc(main,'getCoordinatorKey');
  if(identity?.nodeId!=='main'||typeof identity.publicKey!=='string')throw Error('Coordinator key identity mismatch');
  const peers=[];
  for(const node of nodes.filter(item=>item!==main)){
    if(!node.connection.sornaVerifiedHostKey)throw Error('A verified SSH host key is required for autonomous certificate distribution');
    const result=await rpc(node,'authorizeCoordinator',[{nodeId:node.id,username:node.target.sshUsername,publicKey:identity.publicKey}]);
    if(result?.nodeId!==node.id||result.success!==true)throw Error('Coordinator authorization was not acknowledged');
    peers.push({nodeId:node.id,host:node.target.ip,port:node.target.sshPort,username:node.target.sshUsername,hostKey:node.connection.sornaVerifiedHostKey});
  }
  const result=await rpc(main,'configureCertificateCoordinator',[peers]);
  if(result?.success!==true||result.peerCount!==peers.length)throw Error('Autonomous certificate coordinator configuration failed');
}
module.exports={configureCertificateCoordinator};
