const {collectTunnels}=require('./tunnel-inventory.cjs');
async function executeTunnel(node,payload,verify,transport,connection){
  let owned;
  try{
    if(!connection){owned=await transport.connect(node.target,verify);connection=owned;}
    const command=`${node.target.sshUsername==='root'?'':'sudo -n '}python3 /usr/local/lib/sorna/tunnel_deploy.py`;
    const response=JSON.parse(await transport.exec(connection,command,JSON.stringify(payload),()=>{},45000));
    if(response.error)throw Error(response.error);
    return response.result;
  }finally{owned?.end();}
}
async function restartTunnel(id,tunnels,verify,transport){
  const tunnel=tunnels.find(item=>item.id===id);
  if(!tunnel)throw Error('The selected tunnel is not connected in this installation session');
  const nodes=tunnel.type==='standard'?[tunnel.exit,tunnel.entry]:[tunnel.entry,tunnel.exit];
  const prepared=[];const attempted=[];
  try{
    for(const node of nodes){
      const connection=await transport.connect(node.target,verify);prepared.push({node,connection});
      const identity=await executeTunnel(node,{operation:'inspect',generation:node.generation},verify,transport,connection);
      if(identity?.success!==true||identity.generation!==node.generation||identity.mode!==tunnel.type||identity.side!==(node===tunnel.entry?'entry':'exit'))throw Error('Tunnel identity verification failed before restart');
    }
    for(const item of prepared){attempted.push(item.node.id);await executeTunnel(item.node,{operation:'restart',generation:item.node.generation},verify,transport,item.connection);}
    const [row]=await collectTunnels([tunnel],node=>executeTunnel(node,{operation:'health'},verify,transport,prepared.find(item=>item.node===node).connection));
    if(row.status!=='healthy')throw Error('Both tunnel nodes did not pass post-restart health checks');
    return true;
  }catch(error){
    if(attempted.length)throw Error('Tunnel restart did not complete; restart was attempted on '+attempted.join(', ')+'. '+error.message);
    throw error;
  }finally{for(const item of prepared)item.connection.end();}
}
module.exports={executeTunnel,restartTunnel};
