const test=require('node:test'),assert=require('node:assert/strict');
const {runProvisioningJob}=require('../desktop/provisioning-job.cjs');
const payload={provisionSource:'fixture source',mainServer:{ip:'10.0.0.1',sshPort:22}};
const node=()=>({id:'main',target:{ip:'10.0.0.1',sshUsername:'root'},connection:{end(){}}});
const reply=(request,events,phase='completed')=>JSON.stringify({runId:request.runId,sourceSha256:request.sourceSha256,inputSha256:request.inputSha256,phase,events});
const history=[{sequence:1,stage:'provisioning',status:'running'},{sequence:2,stage:'ssh',status:'running'},{sequence:3,stage:'ssh',status:'completed'},{sequence:4,stage:'provisioning',status:'completed'}];
test('lost provisioning start acknowledgement only queries the same job after pinned reconnect',async()=>{
 const target=node(),requests=[],events=[],timeouts=[];let calls=0,reconnects=0;
 const transport={exec:async (connection,command,input,onLine,timeout)=>{const r=JSON.parse(input);requests.push(r);timeouts.push(timeout);calls++;if(calls===1)throw Error('Remote command failed (disconnected).');return reply(r,calls===2?history.slice(0,2):history,calls===2?'running':'completed');}};
 await runProvisioningJob(target,payload,transport,event=>events.push(event),{sleep:async()=>{},reconnect:async()=>{reconnects++;return {end(){}};}});
 assert.equal(reconnects,1);assert.deepEqual(requests.map(r=>r.action),['start','status','status']);
 assert.equal(new Set(requests.map(r=>r.runId)).size,1);assert.equal(requests[1].payloadJson,undefined);
 assert.deepEqual(timeouts,[1800000,45000,45000]);assert.deepEqual(events.map(e=>e.status),history.map(e=>e.status));
});
test('changed input cannot reuse a previously started provisioning identity',async()=>{
 const target=node();let calls=0;
 const transport={exec:async (connection,command,input)=>{calls++;return reply(JSON.parse(input),history);}};
 await runProvisioningJob(target,payload,transport);
 await assert.rejects(runProvisioningJob(target,{...payload,mainServer:{ip:'10.0.0.2',sshPort:22}},transport),/different inputs/);
 assert.equal(calls,1);
});
test('failed, unknown and incomplete provisioning observations cannot become installed nodes',async()=>{
 for(const phase of ['failed','unknown','absent','completed']){
  const target=node();let calls=0;
  const transport={exec:async (connection,command,input)=>{calls++;return reply(JSON.parse(input),phase==='completed'?[]:history.slice(0,1),phase);}};
  await assert.rejects(runProvisioningJob(target,payload,transport),phase==='completed'?/completion was not observed/:/inspect existing job/);
  assert.equal(calls,1);
 }
});
test('host key verification failure stops provisioning observation without resending input',async()=>{
 const requests=[];const transport={exec:async (connection,command,input)=>{requests.push(JSON.parse(input));throw Error('Remote command failed (disconnected).');}};
 await assert.rejects(runProvisioningJob(node(),payload,transport,()=>{},{sleep:async()=>{},reconnect:async()=>{throw Error('Host key verification failed');}}),/Host key verification/);
 assert.deepEqual(requests.map(r=>r.action),['start']);
});
