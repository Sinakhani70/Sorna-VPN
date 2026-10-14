const test=require('node:test');
const assert=require('node:assert/strict');
const {recoverDeletion}=require('../desktop/client-journal.cjs');
test('traffic reset recovery retains the operation ID after lost acknowledgement',async()=>{
  const saved={method:'resetClientTraffic',clientId:'cli-'+'a'.repeat(16),phase:'applying',nodes:[{id:'main',ip:'server.example',sshPort:22,revision:'b'.repeat(64),operationId:'c'.repeat(32)}]};
  let cleared=false,closed=0;const calls=[];
  const log={read:()=>saved,clear:()=>{cleared=true;}};
  const nodes=[{id:'main',target:{ip:'server.example',sshPort:22,sshUsername:'root'}}];
  const transport={connect:async()=>({end:()=>closed++}),exec:async(connection,command,input)=>{
    const request=JSON.parse(input);calls.push(request);
    return JSON.stringify({result:request.method==='getNodeIdentity'?{nodeId:'main'}:true});
  }};
  assert.equal(await recoverDeletion(log,nodes,()=>{},transport),true);
  assert.deepEqual(calls[1],{method:'resetClientTraffic',args:[saved.clientId,saved.nodes[0].revision,saved.nodes[0].operationId]});
  assert.equal(cleared,true);assert.equal(closed,1);
});
