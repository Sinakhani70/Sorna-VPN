const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
function fixture(fail=false){
  let config={listenPort:51820,mtu:1280,endpointHost:'vpn.example',dns:'1.1.1.1',addressIpv4:'10.80.80.1/24'};
  const calls=[];
  const rpc=async(method,args)=>{
    calls.push([method,args]);
    if(method==='getWireguardConfig')return {...config};
    if(fail)throw Error('Server rejected operation');
    const field={setWireguardPort:'listenPort',setWireguardMtu:'mtu',setWireguardEndpoint:'endpointHost',setWireguardDns:'dns'}[method];
    assert.ok(field,method);config={...config,[field]:args[0]};
  };
  const source=ts.transpileModule(fs.readFileSync('src/services/wireguardAndSshService.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  const loaded={exports:{}};
  new Function('require','module','exports',source)(id=>{
    if(id==='./liveMode')return {isLiveServer:async()=>true,liveServerDetected:()=>true};
    if(id==='./liveRpc')return {liveRpc:rpc};
    if(id==='./wireguardKeys'||id==='./profileExport')return {};
    throw Error('Unexpected dependency '+id);
  },loaded,loaded.exports);
  return {service:loaded.exports.wireguardAndSshService,calls};
}
test('installed interface edits call server and reload authoritative inventory',async()=>{
  for(const [field,value,method] of [['listenPort',51822,'setWireguardPort'],['mtu',1320,'setWireguardMtu'],['dns','9.9.9.9','setWireguardDns'],['endpointHost','new.example','setWireguardEndpoint']]){
    const {service,calls}=fixture();
    const result=await service.applyWgInterface({[field]:value});
    assert.equal(result[field],value);
    assert.deepEqual(calls.map(row=>row[0]),['getWireguardConfig',method,'getWireguardConfig']);
    assert.deepEqual(calls[1][1],[value]);
  }
});
test('unsupported migration and simultaneous edits send no mutation',async()=>{
  for(const change of [{addressIpv4:'10.90.90.1/24'},{listenPort:51822,mtu:1320}]){
    const {service,calls}=fixture();
    await assert.rejects(service.applyWgInterface(change),/migration|separately/);
    assert.deepEqual(calls.map(row=>row[0]),['getWireguardConfig']);
  }
});
test('failed server edit propagates error and preserves loaded inventory',async()=>{
  const {service,calls}=fixture(true);
  await assert.rejects(service.applyWgInterface({listenPort:51822}),/Server rejected/);
  assert.equal(service.getWgConfig().listenPort,51820);
  assert.deepEqual(calls.map(row=>row[0]),['getWireguardConfig','setWireguardPort']);
});
test('unchanged settings only refresh inventory',async()=>{
  const {service,calls}=fixture();
  await service.applyWgInterface({listenPort:51820,mtu:1280,dns:'1.1.1.1',endpointHost:'vpn.example'});
  assert.deepEqual(calls.map(row=>row[0]),['getWireguardConfig','getWireguardConfig']);
});
