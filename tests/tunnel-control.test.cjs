const test=require('node:test');
const assert=require('node:assert/strict');
const {restartTunnel}=require('../desktop/tunnel-control.cjs');
test('two-node restart verifies both identities first, uses relay-first order and closes every connection',async()=>{
  for(const type of ['standard','reverse']){
    const tunnel={id:'t',type,entry:{id:'entry',generation:'ge',target:{}},exit:{id:'exit',generation:'gx',target:{}}};
    tunnel.entry.target.node=tunnel.entry;tunnel.exit.target.node=tunnel.exit;
    let failedInspection=false,failedRestart=false;const events=[];
    const transport={connect:async target=>({node:target.node,end(){events.push('close-'+this.node.id);}}),exec:async(connection,_command,input)=>{
      const p=JSON.parse(input),node=connection.node;events.push(p.operation+'-'+node.id);
      if(failedInspection&&p.operation==='inspect'&&node===tunnel.exit)throw Error('wrong generation');
      if(failedRestart&&p.operation==='restart'&&node===(type==='standard'?tunnel.entry:tunnel.exit))throw Error('restart failed');
      return JSON.stringify({result:{success:true,generation:node.generation,mode:type,side:node===tunnel.entry?'entry':'exit',serviceActive:true,listenersVerified:true,peerTlsVerified:true}});
    }};
    assert.equal(await restartTunnel('t',[tunnel],()=>{},transport),true);
    const order=type==='standard'?['exit','entry']:['entry','exit'];
    assert.deepEqual(events.slice(0,4),order.map(id=>'inspect-'+id).concat(order.map(id=>'restart-'+id)));
    assert.equal(events.filter(event=>event.startsWith('close-')).length,2);
    events.length=0;failedInspection=true;await assert.rejects(restartTunnel('t',[tunnel],()=>{},transport),/wrong generation/);
    assert.equal(events.some(event=>event.startsWith('restart-')),false);
    assert.equal(events.filter(event=>event.startsWith('close-')).length,type==='standard'?1:2);
    events.length=0;failedInspection=false;failedRestart=true;
    await assert.rejects(restartTunnel('t',[tunnel],()=>{},transport),/restart was attempted on/);
    assert.equal(events.filter(event=>event.startsWith('close-')).length,2);
    events.length=0;await assert.rejects(restartTunnel('missing',[tunnel],()=>{},transport),/not connected/);assert.deepEqual(events,[]);
  }
});
