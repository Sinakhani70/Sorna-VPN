const {test}=require('node:test');
const assert=require('node:assert/strict');
const {allocate,hostname}=require('../desktop/free-domain.cjs');
test('free DNS verifies the actual public address and never claims certificate issuance',async()=>{
  assert.equal(hostname('155.103.69.51'),'sorna-155-103-69-51.a-i.sh');
  for(const ip of ['127.0.0.1','10.1.1.1','192.168.1.1','172.31.0.1','169.254.1.1','bad'])assert.throws(()=>hostname(ip));
  const result=await allocate('155.103.69.51',async()=>[{address:'155.103.69.51'}]);
  assert.equal(result.certificateStatus,'Not checked');
  await assert.rejects(allocate('155.103.69.51',async()=>[{address:'91.107.186.66'}]));
  await assert.rejects(allocate('155.103.69.51',async()=>[]));
});

test('unresponsive DNS stops before SSH rather than leaving allocation pending',async()=>{
  await assert.rejects(allocate('155.103.69.51',()=>new Promise(()=>{}),20),/timed out; SSH and server updates have not started/);
});

test('late DNS completion cannot turn a timed-out allocation into success',async()=>{
  let finish;
  const operation=allocate('155.103.69.51',()=>new Promise(resolve=>{finish=resolve;}),20);
  await assert.rejects(operation,/timed out/);
  finish([{address:'155.103.69.51'}]);
});

test('resolver failure and malformed responses fail without claiming verified DNS',async()=>{
  await assert.rejects(allocate('155.103.69.51',async()=>{throw Error('resolver unavailable');}),/resolver unavailable/);
  for(const value of [null,{},[null]])await assert.rejects(allocate('155.103.69.51',async()=>value),/does not match/);
});

