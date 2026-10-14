const test=require('node:test');
const assert=require('node:assert/strict');
const {configureInventoryCoordinator}=require('../desktop/inventory-coordinator.cjs');
test('installer registers only verified provisioned locations with a dedicated read-only key',async()=>{
 const nodes=['main','de','fr'].map(id=>({id,target:{ip:id+'.example',sshPort:2222,sshUsername:'operator'},connection:{id,sornaVerifiedHostKey:'ssh-ed25519 pinned-'+id}}));
 const events=[];
 const transport={exec:async(connection,command,input)=>{
  assert.ok(command.startsWith('sudo -n python3'));
  const request=JSON.parse(input);events.push({id:connection.id,...request});
  if(request.method==='getInventoryKey')return JSON.stringify({result:{nodeId:'main',publicKey:'ssh-ed25519 inventory-only'}});
  if(request.method==='authorizeInventory')return JSON.stringify({result:{success:true,nodeId:connection.id}});
  assert.equal(request.method,'configureInventoryPeers');
  assert.deepEqual(request.args[0].map(peer=>peer.nodeId),['de','fr']);
  assert.equal(request.args[0][0].hostKey,'ssh-ed25519 pinned-de');
  assert.equal(JSON.stringify(request).includes('password'),false);
  return JSON.stringify({result:{success:true,peerCount:2}});
 }};
 await configureInventoryCoordinator(nodes,transport);
 assert.deepEqual(events.map(event=>event.method),['getInventoryKey','authorizeInventory','authorizeInventory','configureInventoryPeers']);
 delete nodes[2].connection.sornaVerifiedHostKey;
 events.length=0;
 await assert.rejects(configureInventoryCoordinator(nodes,transport),/Verified SSH/);
 assert.equal(events.length,0);
});
