const test=require('node:test');
const assert=require('node:assert/strict');
const {prepareDomains,prepareServers}=require('../desktop/installation-start.cjs');
test('allocate domains for every SSH node before connecting and retain custom TLS domains',async()=>{
  const draft={mainServer:{ip:'155.103.69.51'},multiLocationEnabled:true,additionalServers:[{ip:'91.107.186.66'}],tunnelEnabled:false,webPanel:{domain:''}};
  const seen=[];
  const allocate=async ip=>{seen.push(ip);return {hostname:'sorna-'+ip.replaceAll('.','-')+'.a-i.sh'};};
  const ready=await prepareDomains(draft,allocate);
  assert.deepEqual(seen,['155.103.69.51','91.107.186.66']);
  assert.equal(ready.mainServer.sshHost,ready.webPanel.domain);
  assert.equal(draft.mainServer.sshHost,undefined);
  draft.webPanel.domain='vpn.example.org';
  assert.equal((await prepareDomains(draft,allocate)).webPanel.domain,'vpn.example.org');
  await assert.rejects(prepareDomains(draft,async()=>{throw Error('DNS mismatch');}),/DNS mismatch/);
});
test('prepare all nodes including relay; stop before later nodes after upgrade failure',async()=>{
  const nodes=['main','de','tunnel-entry'].map(id=>({id,target:{ip:id,sshUsername:'root'},connection:id}));
  const seen=[];
  const transport={exec:async (connection,command,input)=>{seen.push(connection);if(connection==='de')throw Error('upgrade failed');const request=JSON.parse(input);return JSON.stringify({runId:request.runId,sourceSha256:request.sourceSha256,phase:'completed',event:{stage:'preparation',status:'completed'}});}};
  await assert.rejects(prepareServers(nodes,'source',transport),/upgrade failed/);
  assert.deepEqual(seen,['main','de']);
  assert.equal(nodes[0].ubuntuPrepared,true);
  assert.equal(nodes[1].ubuntuPrepared,undefined);
});
test('lost start acknowledgement reconnects and observes the same job without starting twice',async()=>{
 const node={id:'main',target:{ip:'server',sshUsername:'root'},connection:{end(){}}};
 const requests=[],events=[];let calls=0;
 const transport={exec:async (connection,command,input)=>{
  const request=JSON.parse(input);requests.push(request);calls++;
  if(calls===1)throw Error('Remote command failed (disconnected).');
  return JSON.stringify({runId:request.runId,sourceSha256:request.sourceSha256,phase:calls===2?'running':'completed',event:{stage:'preparation',status:calls===2?'running':'completed'}});
 }};
 let reconnects=0;
 await prepareServers([node],'source',transport,event=>events.push(event),{sleep:async()=>{},reconnect:async()=>{reconnects++;return {end(){}};}});
 assert.equal(reconnects,1);assert.deepEqual(requests.map(r=>r.action),['start','status','status']);
 assert.equal(new Set(requests.map(r=>r.runId)).size,1);
 assert.equal(requests[1].source,undefined);assert.equal(node.ubuntuPrepared,true);
 assert.deepEqual(events.map(e=>e.status),['running','completed']);
});
test('unobserved or mismatched job cannot mark a node prepared or launch a replacement',async()=>{
 for(const mode of ['unknown','wrong-id']){
  const node={id:'main',target:{sshUsername:'root'},connection:{end(){}}};let calls=0;
  const transport={exec:async (connection,command,input)=>{calls++;const r=JSON.parse(input);return JSON.stringify({runId:mode==='wrong-id'?'0'.repeat(32):r.runId,sourceSha256:r.sourceSha256,phase:'unknown'});}};
  await assert.rejects(prepareServers([node],'source',transport),mode==='wrong-id'?/identity/:/inspect existing job/);
  assert.equal(calls,1);assert.equal(node.ubuntuPrepared,undefined);
 }
});
test('a transient reconnect failure does not resend start and host verification failure stops',async()=>{
 for(const rejectIdentity of [false,true]){
  const node={id:'main',target:{sshUsername:'root'},connection:{end(){}}};const actions=[];let reconnects=0;
  const transport={exec:async (connection,command,input)=>{const r=JSON.parse(input);actions.push(r.action);if(actions.length===1)throw Error('Remote command failed (disconnected).');return JSON.stringify({runId:r.runId,sourceSha256:r.sourceSha256,phase:'completed',event:{stage:'preparation',status:'completed'}});}};
  const options={sleep:async()=>{},reconnect:async()=>{reconnects++;if(rejectIdentity)throw Error('Host key verification failed');if(reconnects===1)throw Error('SSH connection timed out');return {end(){}};}};
  if(rejectIdentity){await assert.rejects(prepareServers([node],'source',transport,()=>{},options),/Host key verification/);assert.equal(reconnects,1);assert.equal(node.ubuntuPrepared,undefined);}
  else{await prepareServers([node],'source',transport,()=>{},options);assert.equal(reconnects,2);assert.equal(node.ubuntuPrepared,true);}
  assert.deepEqual(actions,rejectIdentity?['start']:['start','status']);
 }
});
test('polling replays skipped stage completions in order without duplicating earlier events',async()=>{
 const history=['preparation','update','upgrade','clock'].flatMap(stage=>[{stage,status:'running'},{stage,status:'completed'}]);
 // Real preparation completion follows every update/upgrade/clock event.
 history.splice(1,1);history.push({stage:'preparation',status:'completed'});
 history.forEach((row,index)=>row.sequence=index+1);
 const node={id:'main',target:{sshUsername:'root'},connection:{end(){}}},events=[];let calls=0;
 const transport={exec:async (connection,command,input)=>{const r=JSON.parse(input);calls++;const size=calls===1?2:calls===2?5:history.length;return JSON.stringify({runId:r.runId,sourceSha256:r.sourceSha256,phase:calls===3?'completed':'running',events:history.slice(0,size)});}};
 await prepareServers([node],'source',transport,event=>events.push(event),{sleep:async()=>{}});
 assert.equal(node.ubuntuPrepared,true);
 assert.deepEqual(events.map(e=>[e.id,e.status]),history.map(e=>['main-'+e.stage,e.status]));
});
test('missing progress history cannot mark preparation completed',async()=>{
 const node={id:'main',target:{sshUsername:'root'},connection:{end(){}}};
 const transport={exec:async (connection,command,input)=>{const r=JSON.parse(input);return JSON.stringify({runId:r.runId,sourceSha256:r.sourceSha256,phase:'completed',events:[{sequence:2,stage:'preparation',status:'completed'}]});}};
 await assert.rejects(prepareServers([node],'source',transport),/history is incomplete/);
 assert.equal(node.ubuntuPrepared,undefined);
});

test('completed phase without final preparation evidence cannot unlock provisioning',async()=>{
 for(const event of [undefined,{stage:'upgrade',status:'completed'},{stage:'preparation',status:'running'}]){
  const node={id:'main',target:{sshUsername:'root'},connection:{end(){}}};
  const transport={exec:async(connection,command,input)=>{const r=JSON.parse(input);return JSON.stringify({runId:r.runId,sourceSha256:r.sourceSha256,phase:'completed',event});}};
  await assert.rejects(prepareServers([node],'source',transport),/completion was not observed/);
  assert.equal(node.ubuntuPrepared,undefined);
 }
});

test('prepareDomains respects chosen provider and falls back to traefik.me if a-i.sh times out',async()=>{
  const calls=[];
  const mockAllocate=async opts=>{
    calls.push(opts);
    if(typeof opts==='object'&&opts.provider==='traefik.me'){
      return {hostname:'sorna-91-107-248-150.traefik.me',publicIp:opts.ip,provider:'traefik.me'};
    }
    if(typeof opts==='object'&&opts.provider==='nip.io'){
      return {hostname:'sorna-91-107-248-150.nip.io',publicIp:opts.ip,provider:'nip.io'};
    }
    // Simulate a-i.sh timing out
    throw Error('Initial hostname DNS verification timed out; SSH and server updates have not started');
  };

  // Test 1: Node configured with provider 'nip.io'
  const draftNip={mainServer:{ip:'91.107.248.150',provider:'nip.io'},webPanel:{domain:''}};
  const resNip=await prepareDomains(draftNip,mockAllocate);
  assert.equal(resNip.mainServer.sshHost,'sorna-91-107-248-150.nip.io');

  // Test 2: Node without provider defaults to a-i.sh, times out, and automatically falls back to traefik.me
  const draftFallback={mainServer:{ip:'91.107.248.150'},webPanel:{domain:''}};
  const resFallback=await prepareDomains(draftFallback,mockAllocate);
  assert.equal(resFallback.mainServer.sshHost,'sorna-91-107-248-150.traefik.me');
  assert.equal(resFallback.webPanel.domain,'sorna-91-107-248-150.traefik.me');
});

