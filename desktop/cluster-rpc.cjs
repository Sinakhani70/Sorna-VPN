function selectNode(request,nodes,mainTarget){
  if(request.method!=='restartServer')return {target:mainTarget,request};
  if(!Array.isArray(request.args)||request.args.length!==1||typeof request.args[0]!=='string')throw Error('One installed server ID is required');
  const available=nodes.length?nodes:[{id:'main',target:mainTarget}];
  const node=available.find(item=>item.id===request.args[0]);
  if(!node?.target)throw Error('The selected server is not connected in this installation session');
  return {target:node.target,request:{method:request.method,args:[node.id]}};
}
async function invokeNode(request,nodes,mainTarget,verify,transport){
  const selected=selectNode(request,nodes,mainTarget);
  let connection;
  try{
    connection=await transport.connect(selected.target,verify);
    const command=`${selected.target.sshUsername==='root'?'':'sudo -n '}python3 /usr/local/lib/sorna/control_plane.py rpc`;
    const response=JSON.parse(await transport.exec(connection,command,JSON.stringify(selected.request),()=>{},request.method==='issueUserDomainCert'?420000:120000));
    if(response.error)throw Error(response.error);
    return response.result;
  }finally{connection?.end();}
}
module.exports={selectNode,invokeNode};
