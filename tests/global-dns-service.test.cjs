const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
function service(rpc){
 const source=ts.transpileModule(fs.readFileSync('src/services/globalDnsService.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
 const loaded={exports:{}};new Function('require','module','exports',source)(()=>({liveRpc:rpc}),loaded,loaded.exports);return loaded.exports;
}
test('DNS failure remains failure and malformed success is rejected',async()=>{
 assert.deepEqual(await service(async()=>({success:false,latencyMs:0})).testInstalledDns(),{success:false,latencyMs:0});
 await assert.rejects(service(async()=>({success:true,latencyMs:'12'})).testInstalledDns(),/Invalid/);
});
test('DNS save requires acknowledgement then returns authoritative server settings',async()=>{
 const calls=[],stored={preset:'google',status:'untested'};
 const api=service(async(method,args)=>{calls.push([method,args]);return method==='configureDns'?{success:true}:stored;});
 assert.equal(await api.saveInstalledDns({preset:'google'}),stored);
 assert.deepEqual(calls.map(row=>row[0]),['configureDns','getGlobalDns']);
});
test('failed DNS save does not read back or return local success',async()=>{
 const calls=[];
 await assert.rejects(service(async method=>{calls.push(method);return {success:false};}).saveInstalledDns({}),/did not confirm/);
 assert.deepEqual(calls,['configureDns']);
});
test('DNS test stops waiting after deadline',async t=>{
 t.mock.timers.enable({apis:['setTimeout']});
 const pending=service(()=>new Promise(()=>{})).testInstalledDns();
 const rejected=assert.rejects(pending,/timed out/);
 t.mock.timers.tick(25001);await rejected;
});
