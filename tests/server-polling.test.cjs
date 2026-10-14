const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const Module=require('node:module');
const esbuild=require('esbuild');
const root=path.resolve(__dirname,'..');
const compiled=new Module(path.join(root,'polling-test.cjs'),module);
compiled.filename=path.join(root,'polling-test.cjs');compiled.paths=Module._nodeModulePaths(root);
compiled._compile(esbuild.buildSync({entryPoints:[path.join(root,'src/services/serverPolling.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text,compiled.filename);
const {startServerPolling}=compiled.exports;
const flush=()=>new Promise(resolve=>setImmediate(resolve));

test('server polling pauses while hidden and recovers after a failed read',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let visible=false,calls=0,failures=0;const received=[];
  const stop=startServerPolling(async()=>{calls++;if(calls===1)throw new Error('Disconnected');return [{id:'main'}];},value=>received.push(value),()=>failures++,()=>visible);
  t.mock.timers.tick(30000);await flush();assert.equal(calls,0);
  visible=true;t.mock.timers.tick(30000);await flush();assert.equal(failures,1);
  t.mock.timers.tick(30000);await flush();assert.deepEqual(received,[[{id:'main'}]]);
  stop();t.mock.timers.tick(30000);await flush();assert.equal(calls,2);
});

test('server polling never overlaps reads and ignores a response after cleanup',async t=>{
  t.mock.timers.enable({apis:['setTimeout']});
  let resolveRead,calls=0,delivered=0;
  const stop=startServerPolling(()=>{calls++;return new Promise(resolve=>{resolveRead=resolve;});},()=>delivered++,()=>{},()=>true);
  t.mock.timers.tick(30000);await flush();t.mock.timers.tick(60000);await flush();assert.equal(calls,1);
  stop();resolveRead([{id:'main'}]);await flush();assert.equal(delivered,0);
  t.mock.timers.tick(60000);await flush();assert.equal(calls,1);
});
