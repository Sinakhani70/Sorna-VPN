const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const esbuild=require('esbuild');

function runtime({development=false,desktop=false,fetchResult}){
 const compiled=esbuild.transformSync(fs.readFileSync('src/services/liveMode.ts','utf8'),{loader:'ts',format:'cjs',define:{'import.meta.env':JSON.stringify({DEV:development})}}).code;
 const module={exports:{}};let requests=0;
 const fetch=async()=>{requests++;if(fetchResult instanceof Error)throw fetchResult;return fetchResult;};
 new Function('module','exports','window','location','fetch',compiled)(module,module.exports,{sornaDesktop:desktop?{}:undefined},{protocol:'https:'},fetch);
 return {mode:module.exports,requests:()=>requests};
}

test('production remains live when the API is offline and never enables preview',async()=>{
 const {mode,requests}=runtime({fetchResult:new Error('offline')});
 assert.equal(mode.liveServerDetected(),true);
 assert.equal(await mode.isLiveServer(),true);
 assert.equal(await mode.isLiveServer(),true);
 assert.equal(requests(),0);
});
test('development preview remains available without a control plane',async()=>{
 const {mode}=runtime({development:true,fetchResult:new Error('offline')});
 assert.equal(await mode.isLiveServer(),false);
 assert.equal(mode.liveServerDetected(),false);
});
test('development connected to a real control plane uses live operations',async()=>{
 const {mode,requests}=runtime({development:true,fetchResult:{ok:true,json:async()=>({service:'sorna-control-plane'})}});
 assert.equal(await mode.isLiveServer(),true);
 assert.equal(mode.liveServerDetected(),true);
 assert.equal(await mode.isLiveServer(),true);
 assert.equal(requests(),1);
});
test('desktop uses its authenticated bridge without probing preview',async()=>{
 const {mode,requests}=runtime({development:true,desktop:true});
 assert.equal(mode.liveServerDetected(),true);
 assert.equal(await mode.isLiveServer(),true);
 assert.equal(requests(),0);
});
