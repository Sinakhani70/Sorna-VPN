const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),Module=require('node:module'),esbuild=require('esbuild'),React=require('react'),{renderToString}=require('react-dom/server');
test('tunnel deletion preserves rejected operations and distinguishes confirmed deletion from refresh failure',async()=>{
  const previousWindow=global.window,previousStorage=global.localStorage;
  let mode='reject';const calls=[];
  global.window={sornaDesktop:{rpc:async(method,args)=>{
    calls.push({method,args});
    if(method==='removeTunnel'){if(mode==='reject')throw Error('Registered dependencies remain');return mode==='unacknowledged'?false:true;}
    if(method==='getCertificates')throw Error('Certificate refresh unavailable');
    return [];
  }}};
  global.localStorage={getItem:()=>null,setItem:()=>{}};
  try{
    const root=path.resolve(__dirname,'..'),filename=path.join(root,'removal-live.cjs');
    const code=esbuild.buildSync({entryPoints:[path.join(root,'src/context/AppContext.tsx')],bundle:true,write:false,platform:'node',format:'cjs',external:['react'],logLevel:'silent'}).outputFiles[0].text;
    const compiled=new Module(filename,module);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(root);compiled._compile(code,filename);
    let context;function Probe(){context=compiled.exports.useApp();return null;}
    renderToString(React.createElement(compiled.exports.AppProvider,null,React.createElement(Probe)));
    await assert.rejects(context.removeTunnel('bridge'),/dependencies/);
    assert.deepEqual(calls,[{method:'removeTunnel',args:['bridge']}]);calls.length=0;
    mode='unacknowledged';await assert.rejects(context.removeTunnel('bridge'),/not acknowledged/);
    assert.deepEqual(calls,[{method:'removeTunnel',args:['bridge']}]);calls.length=0;
    mode='success';await context.removeTunnel('bridge');
    assert.equal(calls[0].method,'removeTunnel');assert(calls.some(call=>call.method==='getTunnels'));
  }finally{
    if(previousWindow===undefined)delete global.window;else global.window=previousWindow;
    if(previousStorage===undefined)delete global.localStorage;else global.localStorage=previousStorage;
  }
});
