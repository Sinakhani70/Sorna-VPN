const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
function load(file,requireFn=require){const source=ts.transpileModule(fs.readFileSync(file,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;const module={exports:{}};new Function('require','module','exports',source)(requireFn,module,module.exports);return module.exports;}
const profileExport=load('src/services/profileExport.ts');
const {protocolTunnels,tunnelReady,connectionExports}=load('src/services/tunnelProtocolProfiles.ts',id=>id==='./profileExport'?profileExport:require(id));

test('installed Shadowsocks is listed and additional protocol tunnel exports stay distinct',()=>{
 const tunnel={id:'relay',ports:{'shadowsocks-2022':28388}};
 assert.deepEqual(protocolTunnels([tunnel],'xray').map(row=>row.id),['relay']);
 const links=[{tag:'shadowsocks-2022',uri:'ss://method:password@entry.example:28388#test'},{tag:'hysteria2',uri:'hysteria2://account%3Apassword@entry.example:28444?sni=cert.example'}];
 const profiles=[{serverId:'main',serverHost:'entry.example',tunnelId:'relay',links}];
 assert.deepEqual(connectionExports(profiles,'xray','relay').map(row=>row.value),[links[0].uri]);
 assert.deepEqual(connectionExports(profiles,'xray',''),[]);
 assert.deepEqual(connectionExports(profiles,'hysteria2','relay').map(row=>row.value),[links[1].uri]);
 assert.deepEqual(protocolTunnels([{id:'hy',ports:{hysteria2:28444}},tunnel],'hysteria2').map(row=>row.id),['hy']);
});
test('protocol route list requires actual forwarding ports and both healthy sides',()=>{
 const rows=[{id:'wg',ports:{wireguard:51821},status:'healthy',reconnectState:'connected',serviceHealth:{entry:true,exit:true}},{id:'xray',ports:{'vless-reality':28443},status:'healthy',reconnectState:'connected',serviceHealth:{entry:true,exit:false}},{id:'unknown'}];
 assert.deepEqual(protocolTunnels(rows,'wireguard').map(row=>row.id),['wg']);
 assert.deepEqual(protocolTunnels(rows,'xray').map(row=>row.id),['xray']);
 assert.equal(tunnelReady(rows[0]),true);assert.equal(tunnelReady(rows[1]),false);
});
test('route export preserves URI security fields and never substitutes a direct profile',()=>{
 const direct='vless://test@155.103.69.51:18443?security=reality&sni=example.org&pbk=key&sid=01';
 const relay=direct.replace('155.103.69.51:18443','91.107.186.66:28443');
 const profiles=[{serverId:'main',serverHost:'155.103.69.51',links:[{tag:'vless-reality',uri:direct}]},{serverId:'main',serverHost:'91.107.186.66',tunnelId:'germany',links:[{tag:'vless-reality',uri:relay}]}];
 assert.equal(connectionExports(profiles,'xray','germany')[0].value,relay);
 assert.equal(connectionExports(profiles,'xray','')[0].value,direct);
 assert.deepEqual(connectionExports(profiles,'xray','missing'),[]);
 assert.deepEqual(connectionExports(profiles,'wireguard','germany'),[]);
});
test('custom forwarding is classified by recorded core type rather than tag prefix',()=>{
 const rows=[
  {id:'custom',ports:{'ssh-registry-smoke':28080},protocolTypes:{'ssh-registry-smoke':'vmess'}},
  {id:'custom-ss',ports:{'ss-node':28388},protocolTypes:{'ss-node':'shadowsocks'}},
  {id:'misleading',ports:{'vmess-unregistered':28081}},
  {id:'bad-port',ports:{custom:70000},protocolTypes:{custom:'vless'}},
  {id:'reserved',ports:{wireguard:51821},protocolTypes:{wireguard:'vmess'}},
  {id:'unsupported',ports:{custom:28082},protocolTypes:{custom:'unknown'}}
 ];
 assert.deepEqual(protocolTunnels(rows,'xray').map(row=>row.id),['custom','custom-ss']);
 assert.deepEqual(protocolTunnels(rows,'wireguard').map(row=>row.id),['reserved']);
});
