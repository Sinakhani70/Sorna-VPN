const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),Module=require('node:module'),esbuild=require('esbuild'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
test('account tunnel selector lists only connected WireGuard bridges and retains unavailable selection visibly',()=>{
 const root=path.resolve(__dirname,'..'),filename=path.join(root,'wg-selector.cjs');
 const code=esbuild.buildSync({entryPoints:[path.join(root,'src/components/protocols/ClientWireguardTunnelSelect.tsx')],bundle:true,write:false,platform:'node',format:'cjs',external:['react'],logLevel:'silent'}).outputFiles[0].text;
 const compiled=new Module(filename,module);compiled.filename=filename;compiled.paths=Module._nodeModulePaths(root);compiled._compile(code,filename);
 const healthy={id:'healthy',name:'Germany bridge',entryServerName:'Germany',exitServerName:'Main',exitServerId:'main',ports:{wireguard:51821},status:'healthy',reconnectState:'connected',serviceHealth:{entry:true,exit:true}};
 const tunnels=[healthy,{...healthy,id:'offline',name:'Offline bridge',status:'degraded'},{...healthy,id:'xray',name:'Xray only',ports:{'vless-reality':28443}}];
 const html=renderToStaticMarkup(React.createElement(compiled.exports.ClientWireguardTunnelSelect,{value:'offline',onChange:()=>{},tunnels,serverIds:['main'],language:'en'}));
 assert.match(html,/Germany bridge/);assert.match(html,/UDP 51821/);assert.doesNotMatch(html,/Offline bridge|Xray only/);assert.match(html,/<option value="offline" disabled="" selected="">offline — Tunnel unavailable/);assert.match(html,/Direct to account server/);
});
test('cluster account keeps the selected tunnel peer identity from the terminating node',()=>{
 const {mergeClients}=require('../desktop/cluster-clients.cjs');
 const common={id:'client',name:'same',status:'ACTIVE',expiresAt:'',trafficUsedGb:0,trafficMetricsAvailable:true,trafficUsedBytes:'0',protocols:['wireguard'],wgTunnelId:'bridge'};
 const rows=mergeClients([
  {node:{id:'main',target:{ip:'main'}},rows:[{...common,wireguardConfig:'',wgPrivateKey:'main-key',wgRouteActive:false}]},
  {node:{id:'exit',target:{ip:'exit'}},rows:[{...common,wireguardConfig:'selected-profile',wgPrivateKey:'exit-key',wgPublicKey:'exit-public',wgRouteActive:true,wgTunnelHost:'entry'}]}
 ]);
 assert.equal(rows[0].wireguardConfig,'selected-profile');assert.equal(rows[0].wgPrivateKey,'exit-key');assert.equal(rows[0].nodeProfiles[0].wgPrivateKey,'main-key');
});
