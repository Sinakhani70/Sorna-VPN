const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const Module=require('node:module');
const esbuild=require('esbuild');

test('live WireGuard applies partial port and MTU changes and preserves rejected state',async()=>{
  const previousWindow=global.window,previousStorage=global.localStorage;
  let installed={interfaceName:'sorna0',listenPort:51820,mtu:1380,addressIpv4:'10.77.0.1/24',inboundListeners:[],peers:[],activeSessions:[]};
  let fail=false;const mutations=[];
  global.localStorage={getItem:()=>null,setItem:()=>{throw Error('Live settings must remain on server');}};
  global.window={sornaDesktop:{rpc:async(method,args)=>{
    if(method==='getWireguardConfig')return structuredClone(installed);
    mutations.push({method,args:structuredClone(args)});
    if(fail)throw Error('Server rejected update');
    if(method==='setWireguardPort')installed.listenPort=args[0];
    else if(method==='setWireguardMtu')installed.mtu=args[0];
    else if(method==='setWireguardEndpoint')installed.endpointHost=args[0];
    else if(method==='setWireguardDns')installed.dns=args[0];
    else throw Error('Unexpected RPC '+method);
    return true;
  }}};
  try{
    const root=path.resolve(__dirname,'..'),filename=path.join(root,'wireguard-live.cjs');
    const code=esbuild.buildSync({entryPoints:[path.join(root,'src/services/wireguardAndSshService.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text;
    const compiled=new Module(filename,module);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(root);compiled._compile(code,filename);
    const service=compiled.exports.wireguardAndSshService;
    assert.equal((await service.applyWgInterface({listenPort:51821})).listenPort,51821);
    assert.deepEqual(mutations,[{method:'setWireguardPort',args:[51821]}]);
    assert.equal((await service.applyWgInterface({mtu:1300})).mtu,1300);
    assert.deepEqual(mutations[1],{method:'setWireguardMtu',args:[1300]});
    await service.applyWgInterface({});await service.applyWgInterface({listenPort:51821,mtu:1300});
    assert.equal(mutations.length,2);
    await assert.rejects(service.applyWgInterface({listenPort:51822,mtu:1280}),/separately/);
    await assert.rejects(service.applyWgInterface({addressIpv4:'10.88.0.1\/24'}),/migration/);
    assert.equal(mutations.length,2);
    fail=true;await assert.rejects(service.applyWgInterface({listenPort:51822}),/Server rejected/);
    assert.equal(service.getWgConfig().listenPort,51821);assert.equal(service.getWgConfig().mtu,1300);
    fail=false;
    assert.equal((await service.applyWgInterface({endpointHost:'vpn.example.org'})).endpointHost,'vpn.example.org');
    assert.deepEqual(mutations.at(-1),{method:'setWireguardEndpoint',args:['vpn.example.org']});
    const count=mutations.length;
    await assert.rejects(service.applyWgInterface({endpointHost:'other.example.org',listenPort:51822}),/separately/);
    assert.equal(mutations.length,count);
    assert.equal((await service.applyWgInterface({dns:'9.9.9.9'})).dns,'9.9.9.9');
    assert.deepEqual(mutations.at(-1),{method:'setWireguardDns',args:['9.9.9.9']});
  }finally{
    if(previousWindow===undefined)delete global.window;else global.window=previousWindow;
    if(previousStorage===undefined)delete global.localStorage;else global.localStorage=previousStorage;
  }
});
