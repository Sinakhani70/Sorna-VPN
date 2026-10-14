const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const Module=require('node:module');
const esbuild=require('esbuild');

test('live routing preserves failed drafts and refreshes only after server apply succeeds',async()=>{
  const previousWindow=global.window,previousStorage=global.localStorage;
  let installed=[{id:'installed',priority:1,name:'Actual rule',enabled:true,action:'BLOCK',conditions:{ips:['geoip:private']}}];
  let fail=true;const calls=[];
  global.localStorage={getItem:()=>{throw Error('Live routing read prototype storage');},setItem:()=>{throw Error('Live routing persisted server draft locally');}};
  global.window={sornaDesktop:{rpc:async(method,args)=>{
    calls.push({method,args:structuredClone(args)});
    if(method==='getRoutes')return structuredClone(installed);
    if(method==='getRoutingState')return {outbounds:[{tag:'direct',protocol:'freedom'},{tag:'block',protocol:'blackhole'}],balancers:[]};
    if(method==='applyRoutingRules'){
      if(fail)throw Error('Server rejected candidate');
      installed=structuredClone(args[0]);return {success:true,appliedCount:installed.length,message:'Applied on server'};
    }
    throw Error('Unexpected RPC '+method);
  }}};
  try{
    const root=path.resolve(__dirname,'..'),filename=path.join(root,'routing-live.cjs');
    const code=esbuild.buildSync({entryPoints:[path.join(root,'src/services/routingService.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text;
    const compiled=new Module(filename,module);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(root);compiled._compile(code,filename);
    const service=compiled.exports.routingService;
    assert.deepEqual(service.getRules(),[]);
    await service.refreshInstalled();
    assert.equal(service.getDiff().hasPendingChanges,false);
    service.saveOutbound({id:'direct',name:'Renamed direct'});
    assert.equal(service.getDiff().hasPendingChanges,true);
    service.discardChanges();
    assert.equal(service.getOutbounds()[0].name,'direct');
    assert.equal(service.getDiff().hasPendingChanges,false);
    service.updateRule('installed',{conditions:{domains:['full:example.org']}});
    const rejected=await service.applyChanges();
    assert.equal(rejected.success,false);assert.match(rejected.message,/Server rejected/);
    assert.deepEqual(service.getActiveRules()[0].conditions,{ips:['geoip:private']});
    assert.deepEqual(service.getRules()[0].conditions,{domains:['full:example.org']});
    assert.equal(calls.filter(c=>c.method==='getRoutes').length,1);
    fail=false;
    assert.equal((await service.applyChanges()).success,true);
    assert.deepEqual(service.getActiveRules()[0].conditions,{domains:['full:example.org']});
    assert.equal(calls.filter(c=>c.method==='getRoutes').length,2);
    assert.equal(calls.filter(c=>c.method==='applyRoutingRules').length,2);
    assert.deepEqual(calls.filter(c=>c.method==='applyRoutingRules')[1].args[1].map(o=>o.protocol),['freedom','blackhole']);
  }finally{
    if(previousWindow===undefined)delete global.window;else global.window=previousWindow;
    if(previousStorage===undefined)delete global.localStorage;else global.localStorage=previousStorage;
  }
});
