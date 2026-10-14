const test=require('node:test');
const assert=require('node:assert/strict');
const {collectTunnels}=require('../desktop/tunnel-inventory.cjs');
test('tunnel health requires both correct generations and client TLS, and exposes unavailable telemetry',async()=>{
  for(const type of ['standard','reverse']){
    const tunnel={id:'bridge',name:'bridge',type,entry:{id:'entry',target:{name:'Entry'},generation:'entry-generation'},exit:{id:'main',target:{name:'Exit'},generation:'exit-generation'}};
    const read=async node=>({success:true,serviceActive:true,listenersVerified:true,peerTlsVerified:true,mode:type,side:node===tunnel.entry?'entry':'exit',generation:node.generation});
    const [healthy]=await collectTunnels([tunnel],read);assert.equal(healthy.status,'healthy');assert.equal(healthy.metricsAvailable,false);assert.equal(healthy.lastHandshake,'');
    const [partial]=await collectTunnels([tunnel],async node=>{if(node===tunnel.entry)throw Error('SSH failed');return read(node);});assert.equal(partial.status,'degraded');
    const [offline]=await collectTunnels([tunnel],async()=>{throw Error('SSH failed');});assert.equal(offline.status,'offline');
    const [stale]=await collectTunnels([tunnel],async node=>({...await read(node),generation:'unexpected'}));assert.equal(stale.status,'degraded');
    const [unverified]=await collectTunnels([tunnel],async node=>({...await read(node),peerTlsVerified:false}));assert.equal(unverified.status,'degraded');
  }
});
