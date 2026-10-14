const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),Module=require('node:module');
const esbuild=require('esbuild'),React=require('react'),{renderToStaticMarkup}=require('react-dom/server'),jsQR=require('jsqr');
function load(file){const filename=path.resolve(file);const code=esbuild.buildSync({entryPoints:[filename],bundle:true,write:false,platform:'node',format:'cjs',external:['react','qrcode.react'],logLevel:'silent'}).outputFiles[0].text;const mod=new Module(filename,module);mod.filename=filename;mod.paths=Module._nodeModulePaths(path.dirname(filename));mod._compile(code,filename);return mod.exports;}
const {ProfileQr}=load('src/components/common/ProfileQr.tsx'),{wireguardFilename,checkedWireguardProfile}=load('src/services/profileExport.ts'),{xrayProfileExport}=load('src/services/xrayProfileExport.ts');

test('Shadowsocks2022 and Hysteria2 exports preserve account secrets and trusted TLS',()=>{
 const method='2022-blake3-aes-128-gcm',password='server+/=:user+/=';
 const ss='ss://'+method+':'+encodeURIComponent(password)+'@[2001:db8::1]:8388#test';
 const identity='cli-0123456789abcdef:secret+/=';
 const hy='hysteria2://'+encodeURIComponent(identity)+'@entry.example:8444?sni=origin.example#test';
 const sing=JSON.parse(xrayProfileExport([{uri:ss},{uri:hy}],'singbox')).outbounds.slice(1);
 assert.equal(sing[0].method,method);assert.equal(sing[0].password,password);assert.equal(sing[0].server,'2001:db8::1');
 assert.equal(sing[1].password,identity);assert.deepEqual(sing[1].tls,{enabled:true,server_name:'origin.example'});
 const clash=JSON.parse(xrayProfileExport([{uri:ss},{uri:hy}],'clash')).proxies;
 assert.equal(clash[0].cipher,method);assert.equal(clash[1].sni,'origin.example');assert.equal(clash[1]['skip-cert-verify'],false);
});
test('VMess profiles preserve real identities and TLS in Clash and sing-box exports',()=>{
 const payload={v:'2',ps:'آزمون',add:'2001:db8::1',port:'23456',id:'d9057daa-68ab-4b07-bea7-d5b9d4853627',aid:'0',scy:'auto',net:'ws',type:'none',host:'ws.example',path:'/actual',tls:'tls',sni:'tls.example',insecure:'0'};
 const uri='vmess://'+Buffer.from(JSON.stringify(payload)).toString('base64');
 assert.equal(decodeSvg(renderToStaticMarkup(React.createElement(ProfileQr,{value:uri}))),uri);
 const sing=JSON.parse(xrayProfileExport([{uri}],'singbox')).outbounds[1];
 assert.equal(sing.type,'vmess');assert.equal(sing.uuid,payload.id);assert.equal(sing.server,'2001:db8::1');assert.equal(sing.server_port,23456);assert.equal(sing.alter_id,0);assert.equal(sing.security,'auto');assert.equal(sing.transport.path,'/actual');assert.equal(sing.tls.server_name,'tls.example');assert.equal(sing.password,undefined);
 const clash=JSON.parse(xrayProfileExport([{uri}],'clash')).proxies[0];
 assert.equal(clash.uuid,payload.id);assert.equal(clash.alterId,0);assert.equal(clash.cipher,'auto');assert.equal(clash.tls,true);assert.match(clash.name,/آزمون/);
});
test('gRPC service identity is retained in VMess and VLESS client exports',()=>{
 const payload={v:'2',add:'entry.example',port:'23456',id:'d9057daa-68ab-4b07-bea7-d5b9d4853627',aid:'0',net:'grpc',type:'gun',path:'actual/service',tls:'tls',sni:'origin.example'};
 const vmess='vmess://'+Buffer.from(JSON.stringify(payload)).toString('base64');
 const vless='vless://'+payload.id+'@entry.example:23456?type=grpc&security=tls&serviceName=actual%2Fservice&mode=gun&sni=origin.example';
 for(const uri of [vmess,vless]){
  const sing=JSON.parse(xrayProfileExport([{uri}],'singbox')).outbounds[1];assert.deepEqual(sing.transport,{type:'grpc',service_name:'actual/service'});assert.equal(sing.tls.server_name,'origin.example');
  const clash=JSON.parse(xrayProfileExport([{uri}],'clash')).proxies[0];assert.equal(clash.network,'grpc');assert.deepEqual(clash['grpc-opts'],{'grpc-service-name':'actual/service'});
 }
 assert.throws(()=>xrayProfileExport([{uri:vless.replace('mode=gun','mode=multi')}],'singbox'),/Multi-mode/);
});
function decodeSvg(svg){
  const modules=Number(svg.match(/viewBox="0 0 (\d+)/)[1]),scale=6,width=modules*scale;
  const pixels=new Uint8ClampedArray(width*width*4).fill(255);
  const black=svg.match(/<path fill="#000000" d="([^"]+)"/)[1];
  for(const match of black.matchAll(/M(\d+)[ ,](\d+)\s*h(\d+)v1H\d+z/g)){
    const x=Number(match[1])*scale,y=Number(match[2])*scale,length=Number(match[3])*scale;
    for(let j=y;j<y+scale;j++)for(let i=x;i<x+length;i++){const at=(j*width+i)*4;pixels[at]=pixels[at+1]=pixels[at+2]=0;}
  }
  return jsQR(pixels,width,width)?.data;
}
const key=Buffer.alloc(32,3).toString('base64'),wg=`[Interface]\nPrivateKey = ${key}\nAddress = 10.77.0.2/32\nDNS = 1.1.1.1\nMTU = 1280\n\n[Peer]\nPublicKey = ${key}\nEndpoint = 198.18.0.1:51820\nAllowedIPs = 0.0.0.0/0\nPersistentKeepalive = 25\n`;
const link='vless://c84a7e2b-4921-4f18-bb92-9118e9a112df@198.18.0.1:18443?encryption=none&security=reality&sni=www.cloudflare.com&fp=chrome&pbk='+encodeURIComponent(key)+'&sid=0123456789abcdef&flow=xtls-rprx-vision&type=tcp#'+encodeURIComponent('کاربر تست');
test('actual rendered QR decodes to the exact VLESS, subscription, SSH or complete WireGuard profile',()=>{
  for(const value of [link,wg,'https://vpn.example/sub/actual_token','ssh://user:encoded%40password@198.18.0.1:2222'])assert.equal(decodeSvg(renderToStaticMarkup(React.createElement(ProfileQr,{value}))),value);
});
test('WireGuard filenames support Persian and long names, reject reserved names and profiles never use placeholder keys',()=>{
  for(const name of ['کاربر آزمایشی','Sorna real protocol test','CON','a/b:c','x'.repeat(100),'']){const filename=wireguardFilename(name);assert.match(filename,/^[A-Za-z0-9_=+.-]{1,15}\.conf$/);assert.doesNotMatch(filename,/^(CON|PRN|AUX|NUL)\.conf$/i);}
  assert.equal(checkedWireguardProfile('\uFEFF'+wg.replaceAll('\n','\r\n')),wg);
  assert.throws(()=>checkedWireguardProfile(wg.replace(key,'placeholder')),/Invalid/);
});
test('exports preserve real REALITY keys, short ID, SNI, port and flow across supported client formats',()=>{
  const links=[{uri:link}];assert.equal(Buffer.from(xrayProfileExport(links,'b64'),'base64').toString(),link);
  const sing=JSON.parse(xrayProfileExport(links,'singbox')).outbounds[1];assert.equal(sing.server_port,18443);assert.equal(sing.tls.reality.public_key,key);assert.equal(sing.tls.reality.short_id,'0123456789abcdef');assert.equal(sing.flow,'xtls-rprx-vision');
  const clash=JSON.parse(xrayProfileExport(links,'clash')).proxies[0];assert.equal(clash['reality-opts']['public-key'],key);assert.equal(clash.servername,'www.cloudflare.com');assert.equal(clash.port,18443);
  const trojan='trojan://actual%40password@vpn.example:2053?security=tls&type=ws&path=%2Factual&host=cdn.example#Trojan';
  const out=JSON.parse(xrayProfileExport([{uri:trojan}],'singbox')).outbounds[1];assert.equal(out.password,'actual@password');assert.equal(out.transport.path,'/actual');assert.equal(out.transport.headers.Host,'cdn.example');assert.equal(out.uuid,undefined);
});
