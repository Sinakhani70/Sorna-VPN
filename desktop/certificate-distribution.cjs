async function distributeCertificate(nodes,verify,transport){
  if(nodes.length<2)return {updated:[]};
  const prepared=[];
  async function rpc(item,method,args=[]){
    const command=`${item.node.target.sshUsername==='root'?'':'sudo -n '}python3 /usr/local/lib/sorna/control_plane.py rpc`;
    const response=JSON.parse(await transport.exec(item.connection,command,JSON.stringify({method,args}),()=>{},120000));
    if(response.error)throw Error(response.error);return response.result;
  }
  try{
    for(const node of nodes){
      const connection=await transport.connect(node.target,verify),item={node,connection};prepared.push(item);
      item.state=await rpc(item,'getSharedCertificateState');
      if(item.state?.nodeId!==node.id)throw Error('Certificate distribution node identity mismatch');
    }
    const main=prepared.find(item=>item.node.id==='main');
    if(!main)throw Error('The main certificate node is required');
    if(!main.state.required)return {updated:[]};
    const secondary=prepared.filter(item=>item!==main&&item.state.required);
    if(secondary.some(item=>item.state.domain!==main.state.domain||item.state.managedBy!=='main'))throw Error('Certificate domains or ownership differ across the cluster');
    const changed=secondary.filter(item=>item.state.fingerprint!==main.state.fingerprint);
    if(!changed.length)return {updated:[]};
    const material=await rpc(main,'exportSharedCertificate');
    const updated=[];
    for(const item of changed){
      try{
        const result=await rpc(item,'applySharedCertificate',[{nodeId:item.node.id,material}]);
        if(result?.success!==true||result.nodeId!==item.node.id||result.domain!==main.state.domain||result.fingerprint!==main.state.fingerprint)throw Error('Certificate activation readback did not match the main node');
        updated.push(item.node.id);
      }catch(error){throw Error('Certificate distribution failed on '+item.node.id+'; updated nodes: '+(updated.join(', ')||'none')+'. '+error.message);}
    }
    return {updated};
  }finally{for(const item of prepared)item.connection.end();}
}
module.exports={distributeCertificate};
