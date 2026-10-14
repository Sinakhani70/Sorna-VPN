const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),Module=require('node:module'),esbuild=require('esbuild'),crypto=require('node:crypto');
function service(){
 const root=path.resolve(__dirname,'..'),file=path.join(root,'custom-inbound-test.cjs');
 const code=esbuild.buildSync({entryPoints:[path.join(root,'src/services/xrayInboundService.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text;
 const compiled=new Module(file,module);compiled.filename=file;compiled.paths=Module._nodeModulePaths(root);compiled._compile(code,file);return compiled.exports.xrayInboundService;
}

test('proxy settings and Shadowsocks secrets survive JSON round trips',()=>{
 const manager=service();
 for(const protocol of ['socks','http','dokodemo-door','shadowsocks']){
  const inbound=manager.createDefaultInbound(protocol,'main');
  if(protocol==='socks'){inbound.socksAuthMode='password';inbound.socksUsername='alice';inbound.socksPassword='secret';}
  const config=JSON.parse(manager.inboundToJson(inbound));
  const parsed=manager.parseInboundJson(JSON.stringify(config),'main');assert.equal(parsed.error,undefined);
  const restored={...inbound,...parsed.inbound};
  assert.deepEqual(JSON.parse(manager.inboundToJson(restored)).settings,config.settings);
 }
});
test('proxy password authentication rejects missing credentials',()=>{
 const manager=service(),inbound=manager.createDefaultInbound('socks','main');
 inbound.socksAuthMode='password';inbound.socksUsername='';inbound.socksPassword='';
 assert.equal(manager.validateInbound(inbound,[]).errors.some(row=>row.field==='accounts'),true);
 inbound.socksAuthMode='noauth';inbound.socksUsername='stale';inbound.socksPassword='stale';
 assert.deepEqual(JSON.parse(manager.inboundToJson(inbound)).settings.accounts,[]);
});

test('Shadowsocks defaults and generated 2022 keys match AES key lengths',()=>{
 const manager=service();
 for(const [cipher,size] of [['2022-blake3-aes-128-gcm',16],['2022-blake3-aes-256-gcm',32]]){
  const first=manager.generateShadowsocksKey(cipher),second=manager.generateShadowsocksKey(cipher);
  assert.equal(Buffer.from(first,'base64').length,size);assert.notEqual(first,second);
  assert.equal(Buffer.from(first,'base64').toString('base64'),first);
 }
 const inbound=manager.createDefaultInbound('shadowsocks','main');
 assert.equal(Buffer.from(inbound.ssPassword,'base64').length,16);
 const config=JSON.parse(manager.inboundToJson(inbound));
 assert.equal(config.settings.password,inbound.ssPassword);
 assert.equal(config.settings.network,'tcp,udp');
 assert.equal(manager.validateInbound(inbound,[]).errors.some(row=>row.field==='ssPassword'),false);
 inbound.ssCipher='2022-blake3-aes-256-gcm';
 assert.equal(manager.validateInbound(inbound,[]).errors.some(row=>row.field==='ssPassword'),true);
 inbound.ssPassword=manager.generateShadowsocksKey(inbound.ssCipher);
 assert.equal(manager.validateInbound(inbound,[]).errors.some(row=>row.field==='ssPassword'),false);
});
test('REALITY form keys are a matching X25519 pair in Xray base64url encoding',()=>{
 const manager=service(),keys=manager.generateRealityKeys();
 assert.match(keys.privateKey,/^[A-Za-z0-9_-]{43}$/);assert.match(keys.publicKey,/^[A-Za-z0-9_-]{43}$/);
 const privateKey=crypto.createPrivateKey({key:Buffer.concat([Buffer.from('302e020100300506032b656e04220420','hex'),Buffer.from(keys.privateKey,'base64url')]),format:'der',type:'pkcs8'});
 const publicKey=crypto.createPublicKey(privateKey).export({format:'der',type:'spki'}).subarray(-32).toString('base64url');
 assert.equal(publicKey,keys.publicKey);assert.notEqual(manager.generateRealityKeys().privateKey,keys.privateKey);
});
test('fallbacks round-trip in protocol settings instead of the ignored inbound root',()=>{
 const manager=service(),inbound=manager.createDefaultInbound('vless','main');
 inbound.fallbacks=[{id:'fallback-test',name:'',alpn:'http/1.1',path:'',dest:8080,xver:0}];
 const config=JSON.parse(manager.inboundToJson(inbound));assert.equal(config.fallbacks,undefined);
 assert.equal(config.settings.fallbacks[0].dest,8080);
 const parsed=manager.parseInboundJson(JSON.stringify(config),'main');assert.equal(parsed.inbound.fallbacks[0].dest,'8080');
});
test('staged custom listener creation and deletion use revisioned live RPC and refresh',async()=>{
 const oldWindow=global.window,oldStorage=global.localStorage;
 const base={tag:'vless-reality',port:18443,listen:'0.0.0.0',protocol:'vless',settings:{clients:[],decryption:'none'},streamSettings:{network:'tcp',security:'none'}};
 let installed=[{config:base,source:'builtin',remark:'Main',serverId:'main'}],revision='a'.repeat(64);const calls=[];
 global.localStorage={getItem:()=>null,setItem:()=>{}};
 global.window={sornaDesktop:{rpc:async(method,args)=>{
  if(method==='getXrayInbounds')return installed.map(row=>({...row,configRevision:revision,enabled:true,running:true,serverName:'Main'}));
  if(method==='applyCustomXrayInbounds'){
   calls.push(structuredClone(args));assert.equal(args[1],revision);
   installed=installed.filter(row=>!args[0].delete.includes(row.config.tag));
   installed.push(...args[0].create.map(row=>({...row,source:'custom',serverId:'main'})));revision='b'.repeat(64);return {success:true,message:'Applied'};
  }
  throw Error(method);
 }}};
 try{
  const manager=service(),[original]=await manager.listInbounds();
  const added={...manager.createDefaultInbound('vless','main'),tag:'my-custom',port:23456,remark:'Custom name'};
  await manager.applyPendingChanges([original,added]);
  assert.equal(calls[0][0].create[0].config.tag,'my-custom');assert.deepEqual(calls[0][0].delete,[]);
  const row=manager.getInbounds().find(row=>row.id==='my-custom');assert.equal(row.source,'custom');assert.equal(row.remark,'Custom name');
  await manager.applyPendingChanges(manager.getInbounds().filter(row=>row.id!=='my-custom'));
  assert.deepEqual(calls[1][0].delete,['my-custom']);assert.equal(manager.getInbounds().length,1);
  await assert.rejects(manager.applyPendingChanges([{...manager.getInbounds()[0],enable:false},added]),/separately/);
  assert.equal(calls.length,2);
  const retained=manager.getInbounds()[0];
  const shadowsocks={...manager.createDefaultInbound('shadowsocks','main'),id:'draft-ss',tag:'custom-ss',port:64611};
  const http={...manager.createDefaultInbound('http','main'),id:'draft-http',tag:'custom-http',port:15330};
  await manager.applyPendingChanges([retained,shadowsocks,http]);
  assert.deepEqual(calls[2][0].create.map(row=>row.config.protocol),['shadowsocks','http']);
  assert.equal(calls[2][0].create[0].config.settings.clients,undefined);
  assert.equal(calls[2][0].create[1].config.settings.accounts.length,1);
  assert.equal(manager.getInbounds().length,3);
  await assert.rejects(manager.applyPendingChanges(manager.getInbounds().map(row=>row.id===retained.id?{...row,port:18444}:row)),/Listen Port/);
  assert.equal(calls.length,3);
 }finally{if(oldWindow===undefined)delete global.window;else global.window=oldWindow;if(oldStorage===undefined)delete global.localStorage;else global.localStorage=oldStorage;}
});
