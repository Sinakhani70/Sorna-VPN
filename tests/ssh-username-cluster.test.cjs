const {test}=require('node:test');
const assert=require('node:assert/strict');
const {clusterClients}=require('../desktop/cluster-clients.cjs');
function fixture(failSecond=false){
  const nodes=['main','de'].map((id,index)=>({id,target:{ip:`192.0.2.${index+1}`,sshUsername:'root'}}));
  const original={id:'cli-0123456789abcdef',name:'test',status:'ACTIVE',sshUsername:'svold',sshCreationOperation:'a'.repeat(32),clientRevision:'old',protocols:['ssh-direct']};
  const rows=new Map(nodes.map(node=>[node.id,{...original}]));const calls=[];let ended=0;
  const transport={connect:async target=>({node:nodes.find(node=>node.target.ip===target.ip),end(){ended++;}}),exec:async(connection,command,input)=>{
    const {method,args}=JSON.parse(input),id=connection.node.id;calls.push({id,method,args});let result;
    if(method==='getNodeIdentity')result={nodeId:id};
    else if(method==='getClients')result=[{...rows.get(id)}];
    else if(method==='updateClient'){
      if(failSecond&&id==='de')return JSON.stringify({error:'Injected second-node failure'});
      rows.set(id,{...rows.get(id),...args[1],sshCreationOperation:args[2].operationId,clientRevision:'new'});
      result={success:true,operationId:args[2].operationId,clientRevision:'new'};
    }else if(method==='restoreClientChange'){rows.set(id,{...original});result=true;}
    else if(method==='commitClientChange')result=true;
    else throw Error('Unexpected RPC '+method);
    return JSON.stringify({result});
  }};
  return {nodes,transport,rows,calls,get ended(){return ended;}};
}
test('SSH username migration uses guarded updates and commits on every location',async()=>{
  const f=fixture();const result=await clusterClients({method:'updateClient',args:['cli-0123456789abcdef',{sshUsername:'svnew'}]},f.nodes,()=>true,f.transport);
  assert.equal(result.sshUsername,'svnew');assert.equal(f.ended,2);
  assert.equal(f.calls.filter(row=>row.method==='commitClientChange').length,2);
  for(const row of f.calls.filter(row=>row.method==='updateClient')){
    assert.equal(row.args[2].revision,'old');assert.match(row.args[2].operationId,/^[a-f0-9]{32}$/);
  }
});
test('second-location failure restores SSH identity on earlier location',async()=>{
  const f=fixture(true);
  await assert.rejects(clusterClients({method:'updateClient',args:['cli-0123456789abcdef',{sshUsername:'svnew'}]},f.nodes,()=>true,f.transport),/previous values were restored/);
  for(const row of f.rows.values()){assert.equal(row.sshUsername,'svold');assert.equal(row.sshCreationOperation,'a'.repeat(32));}
  assert.equal(f.calls.filter(row=>row.method==='restoreClientChange').length,2);
  assert.equal(f.calls.filter(row=>row.method==='commitClientChange').length,0);
  assert.equal(f.ended,2);
});
