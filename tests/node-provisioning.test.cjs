const test=require('node:test');
const assert=require('node:assert/strict');
const {provisionNodes}=require('../desktop/node-provisioning.cjs');
const completed=request=>JSON.stringify({runId:request.runId,sourceSha256:request.sourceSha256,inputSha256:request.inputSha256,phase:'completed',events:[{sequence:1,stage:'provisioning',status:'running'},{sequence:2,stage:'provisioning',status:'completed'}]});

test('Hysteria transfers TLS certificates even with HTTP web panel',async()=>{
  const target=ip=>({ip,sshPort:22,sshUsername:'root'});
  const nodes=[{id:'main',target:target('10.0.0.1'),connection:'main'},{id:'de',target:target('10.0.0.2'),connection:'de'}];
  const draft={mainServer:nodes[0].target,selectedProtocolIds:['hysteria2'],webPanel:{enableTls:false,domain:'vpn.example.org',port:9000}};
  const certificate={domain:'vpn.example.org',fullchain:'certificate',privateKey:'fixture'};
  const payloads=[];
  const transport={exec:async(connection,command,input)=>{
    const request=JSON.parse(input);
    if(Object.keys(request).length===1)return JSON.stringify(certificate);
    const payload=JSON.parse(request.payloadJson);
    assert.equal(request.action,'start');
    assert.ok(input.endsWith('\n'));
    payloads.push(payload);return completed(request);
  }};
  await provisionNodes(draft,nodes,{provisionSource:'fixture',controlPlaneSource:'cp',webAssets:{}},()=>{},transport);
  assert.equal(payloads.length,2);
  assert.deepEqual(payloads[1].certificateMaterial,certificate);
  assert.equal(payloads[1].ports.hysteria2,8444);
});

test('all locations receive code and protocols with their own SSH port allocation',async()=>{
  const target=ip=>({ip,sshPort:22,sshUsername:'root'});
  const nodes=[{id:'main',target:target('10.0.0.1'),connection:'main'},{id:'de',target:{...target('10.0.0.2'),sshPort:443},connection:'de'},{id:'tunnel-entry',target:target('10.0.0.3'),connection:'entry'}];
  const draft={mainServer:nodes[0].target,selectedProtocolIds:['vless-reality','ssh-tls'],webPanel:{enableTls:true,domain:'vpn.example.org',port:9000},multiLocationEnabled:true,tunnelEnabled:true};
  const payloads=[];const certificate={domain:'vpn.example.org',fullchain:'certificate',privateKey:'private'};
  const transport={exec:async(connection,command,input)=>{
    const request=JSON.parse(input);
    if(Object.keys(request).length===1)return JSON.stringify(certificate);
    const payload=JSON.parse(request.payloadJson);
    payloads.push({connection,payload});return completed(request);
  }};
  const installed=await provisionNodes(draft,nodes,{provisionSource:'fixture-source',controlPlaneSource:'cp',webAssets:{}},()=>{},transport);
  assert.equal(payloads.length,2);assert.equal(installed.length,2);
  for(const {payload} of payloads){
    assert.deepEqual(Object.keys(payload.remoteModules).sort(),['tunnel_binary.py','tunnel_config.py','tunnel_deploy.py','tunnel_firewall.py','tunnel_pki.py']);
    assert.match(payload.remoteModules['tunnel_config.py'],/def protocol_transports/);
    assert.match(payload.remoteModules['tunnel_deploy.py'],/def remove_generation/);
  }
  assert.equal(payloads[0].payload.ports['vless-reality'],443);assert.equal(payloads[1].payload.ports['vless-reality'],444);
  assert.equal(payloads[0].payload.certificateMaterial,undefined);assert.deepEqual(payloads[1].payload.certificateMaterial,certificate);
  assert.equal(payloads[1].payload.mainServer.ip,'10.0.0.2');assert.equal(payloads[1].payload.provisionSource,'fixture-source');
});
test('Ubuntu payload excludes all SSH credentials while preserving required TLS and panel credentials',async()=>{
  const main={ip:'10.0.0.1',name:'Main',sshPort:22,sshUsername:'root',sshPassword:'fixture-main-ssh-password',privateKey:'fixture-main-ssh-key'};
  const location={ip:'10.0.0.2',sshPort:443,sshUsername:'operator',sshPassword:'fixture-location-ssh-password',privateKey:'fixture-location-ssh-key'};
  const relay={ip:'10.0.0.3',sshPort:22,sshUsername:'root',sshPassword:'fixture-relay-ssh-password',privateKey:'fixture-relay-ssh-key'};
  const nodes=[{id:'main',target:main,connection:'main'},{id:'de',target:location,connection:'de'},{id:'tunnel-entry',target:relay,connection:'relay'}];
  const draft={mainServer:main,additionalServers:[location],tunnelServer:relay,multiLocationEnabled:true,tunnelEnabled:true,selectedProtocolIds:['hysteria2'],webPanel:{enableTls:false,domain:'vpn.example.org',port:9000,password:'fixture-panel-password'}};
  const certificate={domain:'vpn.example.org',fullchain:'fixture-certificate',privateKey:'fixture-tls-key'},payloads=[];
  const transport={exec:async (connection,command,input)=>{
    const request=JSON.parse(input);
    if(Object.keys(request).length===1)return JSON.stringify(certificate);
    const payload=JSON.parse(request.payloadJson);
    payloads.push(payload);return completed(request);
  }};
  const installed=await provisionNodes(draft,nodes,{provisionSource:'source',controlPlaneSource:'cp',webAssets:{},certificateMaterial:certificate,unexpectedConnection:relay},()=>{},transport);
  assert.equal(payloads.length,2);
  for(const payload of payloads){
    const serialized=JSON.stringify(payload);
    for(const target of [main,location,relay])for(const secret of [target.sshPassword,target.privateKey])assert.equal(serialized.includes(secret),false);
    assert.equal(payload.tunnelServer,undefined);assert.deepEqual(payload.additionalServers,[]);
    assert.equal(payload.unexpectedConnection,undefined);
    assert.equal(payload.webPanel.password,'fixture-panel-password');assert.deepEqual(payload.certificateMaterial,certificate);
  }
  assert.deepEqual(payloads[0].mainServer,{ip:main.ip,sshPort:22,name:'Main'});
  assert.deepEqual(payloads[1].mainServer,{ip:location.ip,sshPort:443});
  assert.equal(main.sshPassword,'fixture-main-ssh-password');assert.equal(installed[0].target,main);
});
test('unknown main job stops before certificate export or another location is installed',async()=>{
 const nodes=[{id:'main',target:{ip:'10.0.0.1',sshPort:22,sshUsername:'root'},connection:'main'},{id:'de',target:{ip:'10.0.0.2',sshPort:22,sshUsername:'root'},connection:'de'}];
 const draft={mainServer:nodes[0].target,selectedProtocolIds:['hysteria2'],webPanel:{enableTls:false,domain:'vpn.example.org',port:9000}},seen=[];
 const transport={exec:async (connection,command,input)=>{const request=JSON.parse(input);seen.push({connection,action:request.action});return JSON.stringify({runId:request.runId,sourceSha256:request.sourceSha256,inputSha256:request.inputSha256,phase:'unknown',events:[]});}};
 await assert.rejects(provisionNodes(draft,nodes,{provisionSource:'source',controlPlaneSource:'cp',webAssets:{}},()=>{},transport),/inspect existing job/);
 assert.deepEqual(seen,[{connection:'main',action:'start'}]);assert.equal(nodes[1].provisioningRunId,undefined);
});
