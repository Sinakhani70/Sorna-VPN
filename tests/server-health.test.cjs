const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const Module=require('node:module');
const esbuild=require('esbuild');
const React=require('react');
const {renderToString}=require('react-dom/server');

test('AppProvider preserves live probes and certificate issuance failures',async()=>{
  const calls=[];
  let certificateReadFails=false;
  const previousWindow=global.window,previousStorage=global.localStorage;
  global.window={sornaDesktop:{rpc:async(method,args)=>{
    calls.push({method,args});
    if(method==='getServers')return [{id:'main',status:'healthy'}];
    if(method==='validateCertDns')return 'failed';
    if(method==='testDns')return {success:false,latencyMs:0};
    if(method==='getGlobalDns')return {preset:'system',status:'degraded'};
    if(method==='issueUserDomainCert')throw new Error('ACME unavailable');
    if(method==='updateTunnel')throw new Error('Tunnel activation failed');
    if(method==='getCertificates'){
      if(certificateReadFails)throw new Error('Connection lost during inventory refresh');
      return [{id:'vpn.example.org',status:'Healthy'}];
    }
    throw new Error('Mutation attempted by read-only server probe: '+method);
  }}};
  global.localStorage={getItem:()=>null,setItem:()=>{}};
  try {
    const root=path.resolve(__dirname,'..');
    const output=esbuild.buildSync({entryPoints:[path.join(root,'src/context/AppContext.tsx')],bundle:true,write:false,platform:'node',format:'cjs',external:['react'],logLevel:'silent'}).outputFiles[0].text;
    const filename=path.join(root,'health-probe.cjs');
    const compiled=new Module(filename,module);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(root);compiled._compile(output,filename);
    const {AppProvider,useApp}=compiled.exports;
    let context;
    function Probe(){context=useApp();return null;}
    renderToString(React.createElement(AppProvider,null,React.createElement(Probe)));
    await context.testServer('main');
    assert.deepEqual(calls,[{method:'getServers',args:[]}]);
    calls.length=0;
    await context.testServer('missing');
    assert.deepEqual(calls,[{method:'getServers',args:[]}]);
    calls.length=0;
    assert.equal(await context.validateCertDns('vpn.example.org','203.0.113.7'),'failed');
    assert.deepEqual(calls,[{method:'validateCertDns',args:['vpn.example.org','203.0.113.7']}]);
    calls.length=0;
    assert.deepEqual(await context.testGlobalDns(),{success:false,latencyMs:0});
    assert.deepEqual(calls,[{method:'testDns',args:[]},{method:'getGlobalDns',args:[]}]);
    calls.length=0;
    const tunnelEdit={name:'Real tunnel',type:'reverse',entryServerId:'de',exitServerIds:['main'],multiExitStrategy:'round-robin'};
    await assert.rejects(context.updateTunnel('t',tunnelEdit),/Tunnel activation failed/);
    assert.deepEqual(calls,[{method:'updateTunnel',args:['t',tunnelEdit]}]);
    calls.length=0;
    const issuance={domain:'vpn.example.org',serverId:'main',keyType:'ECC-P256'};
    await assert.rejects(context.issueUserDomainCert(issuance),/ACME unavailable/);
    assert.deepEqual(calls,[{method:'issueUserDomainCert',args:[issuance]},{method:'getCertificates',args:[]}]);
    certificateReadFails=true;
    await assert.rejects(context.issueUserDomainCert(issuance),/ACME unavailable/);
  }finally{
    if(previousWindow===undefined)delete global.window;else global.window=previousWindow;
    if(previousStorage===undefined)delete global.localStorage;else global.localStorage=previousStorage;
  }
});
