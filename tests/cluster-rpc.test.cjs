const test=require('node:test');
const assert=require('node:assert/strict');
const {invokeNode,selectNode}=require('../desktop/cluster-rpc.cjs');
test('restart selects the named SSH node, preserves identity and closes connections',async()=>{
  const main={ip:'main',sshUsername:'root'},other={ip:'de',sshUsername:'operator'};
  const nodes=[{id:'main',target:main},{id:'de',target:other}];
  let ended=0,connections=0;
  const transport={connect:async target=>{connections++;assert.equal(target,other);return {end(){ended++;}};},exec:async(_connection,command,payload)=>{assert.ok(command.startsWith('sudo -n '));assert.deepEqual(JSON.parse(payload),{method:'restartServer',args:['de']});return JSON.stringify({result:{success:true}});}};
  assert.deepEqual(await invokeNode({method:'restartServer',args:['de']},nodes,main,()=>{},transport),{success:true});
  assert.equal(ended,1);
  await assert.rejects(invokeNode({method:'restartServer',args:['unknown']},nodes,main,()=>{},transport),/not connected/);
  assert.equal(connections,1);
  transport.exec=async()=>{throw Error('remote failed');};
  await assert.rejects(invokeNode({method:'restartServer',args:['de']},nodes,main,()=>{},transport),/remote failed/);
  assert.equal(ended,2);
  assert.equal(selectNode({method:'restartServer',args:['main']},[],main).target,main);
  assert.throws(()=>selectNode({method:'restartServer',args:[]},nodes,main),/One installed/);
});
