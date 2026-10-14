const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),Module=require('node:module'),esbuild=require('esbuild');
test('live inbound route survives drawer defaults; unsupported port edits remain rejected',async()=>{
 const previousWindow=global.window,previousStorage=global.localStorage;
 const config={tag:'vless-reality',port:18443,listen:'0.0.0.0',protocol:'vless',settings:{clients:[{id:'uuid',email:'test'}],decryption:'none'},streamSettings:{network:'tcp',security:'reality',realitySettings:{privateKey:'private',serverNames:['example.com'],target:'example.com:443',shortIds:['12345678']}}};
 let route='';const mutations=[];
 global.localStorage={getItem:()=>null,setItem:()=>{}};
 global.window={sornaDesktop:{rpc:async(method,args)=>{
  if(method==='getXrayInbounds')return [{config,configRevision:'a'.repeat(64),realityPublicKey:'real-public',tunnelId:route,enabled:true,running:true,serverName:'Main'}];
  if(method==='applyXraySniffing'){mutations.push(structuredClone(args));route=args[0][0].tunnelId;return {success:true};}
  throw Error(method);
 }}};
 try{
  const root=path.resolve(__dirname,'..'),filename=path.join(root,'inbound-live.cjs');
  const code=esbuild.buildSync({entryPoints:[path.join(root,'src/services/xrayInboundService.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text;
  const compiled=new Module(filename,module);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(root);compiled._compile(code,filename);
  const service=compiled.exports.xrayInboundService;const [row]=await service.listInbounds();
  assert.equal(row.streamSettings.realitySettings.publicKey,'real-public');
  const sockopt={tcpFastOpen:true,tproxy:'off',mark:255,acceptProxyProtocol:0};
  const edited={...row,tunnelId:'bridge',decryption:'none',ssCipher:'2022-blake3-aes-128-gcm',ssPassword:'',ssNetwork:'tcp,udp',socksAuthMode:'noauth',socksUsername:'',socksPassword:'',dokodemoAddress:'1.1.1.1',dokodemoPort:53,streamSettings:{...row.streamSettings,tcpSettings:{headerType:'none'},wsSettings:{path:'/stream',host:''},grpcSettings:{serviceName:'vless-grpc',multiMode:true},sockopt},advanced:{...row.advanced,sockopt}};
  await service.applyPendingChanges([edited]);assert.equal(mutations[0][0][0].tunnelId,'bridge');assert.equal(service.getInbounds()[0].tunnelId,'bridge');
  await assert.rejects(service.applyPendingChanges([{...service.getInbounds()[0],port:19999}]),/Existing listener migration requires a separate operation.*Listen Port/);assert.equal(mutations.length,1);
 }finally{if(previousWindow===undefined)delete global.window;else global.window=previousWindow;if(previousStorage===undefined)delete global.localStorage;else global.localStorage=previousStorage;}
});
