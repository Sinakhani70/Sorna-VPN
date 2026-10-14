const test=require('node:test');
const assert=require('node:assert/strict');
const {collectServers}=require('../desktop/cluster-inventory.cjs');

test('cluster inventory preserves healthy nodes and reports unavailable nodes without invented metrics',async()=>{
  const nodes=[{id:'main',target:{ip:'10.0.0.1',sshPort:22}},{id:'de',target:{ip:'10.0.0.2',sshPort:2222,name:'Germany'}}];
  const rows=await collectServers(nodes,async node=>{
    if(node.id==='de')throw Error('SSH unavailable');
    return [{id:'main',name:'Actual main',status:'healthy',cpuUsage:0,cpuMetricsAvailable:true,networkRxMbps:0,networkMetricsAvailable:true}];
  });
  assert.equal(rows[0].status,'healthy');assert.equal(rows[0].cpuUsage,0);assert.equal(rows[0].cpuMetricsAvailable,true);
  assert.equal(rows[1].id,'de');assert.equal(rows[1].status,'offline');assert.equal(rows[1].ssh.port,2222);assert.equal(rows[1].cpuMetricsAvailable,false);assert.equal(rows[1].networkMetricsAvailable,false);assert.equal(rows[1].lastSeen,'');
  const renamed=await collectServers(nodes,async()=>[{id:'main',status:'healthy'}]);assert.deepEqual(renamed.map(row=>row.id),['main','de']);
});
