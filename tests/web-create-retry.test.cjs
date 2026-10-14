const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const vm=require('node:vm');
const path=require('node:path');

test('HTTP account creation uses secure bytes without randomUUID and retries the same operation',async()=>{
  const code=esbuild.buildSync({entryPoints:[path.join(__dirname,'../src/services/webRpc.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text;
  const requests=[];
  const context={module:{exports:{}},Uint8Array,crypto:{getRandomValues:bytes=>{bytes.fill(171);return bytes;}},fetch:async(url,options)=>{
    requests.push({url,...options});
    if(requests.length===1)throw Error('Lost acknowledgement');
    return {ok:true};
  }};
  vm.runInNewContext(code,context);
  await context.module.exports.webRpcResponse('createClient',[{name:'HTTP test'}]);
  assert.equal(requests.length,2);
  assert.equal(requests[0].body,requests[1].body);
  assert.equal(JSON.parse(requests[0].body).args[0].webCreationOperation,'ab'.repeat(16));
  assert.equal(requests[0].credentials,'same-origin');
});

test('expired HTTP session notifies the panel without retrying a rejected mutation',async()=>{
  const code=esbuild.buildSync({entryPoints:[path.join(__dirname,'../src/services/webRpc.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text;
  let requests=0;const events=[];
  const context={module:{exports:{}},Event:class{constructor(type){this.type=type;}},window:{dispatchEvent:event=>events.push(event.type)},fetch:async()=>{requests++;return {status:401,ok:false};}};
  vm.runInNewContext(code,context);
  const response=await context.module.exports.webRpcResponse('deleteClient',['test-account']);
  assert.equal(response.status,401);
  assert.equal(requests,1);
  assert.deepEqual(events,['sorna-session-expired']);
});
