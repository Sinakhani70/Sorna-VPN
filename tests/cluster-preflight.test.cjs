const test=require('node:test');
const assert=require('node:assert/strict');
const {targets,preflightAll}=require('../desktop/cluster-preflight.cjs');
const server=(ip)=>({ip,sshPort:22,sshUsername:'root',authMethod:'password',sshPassword:'fixture-password'});
const draft=()=>({mainServer:server('10.1.0.1'),selectedProtocolIds:['wireguard'],webPanel:{port:8888,domain:'',enableTls:false},multiLocationEnabled:true,additionalServers:[{id:'exit',...server('10.1.0.2')}],tunnelEnabled:true,tunnelServer:{...server('10.1.0.3'),tunnelType:'reverse',exitServerId:'exit'}});
test('cluster preflight checks every enabled node and closes all connections on failure',async()=>{
  const connected=[],closed=[],requests=[];let fail=false;
  const transport={connect:async node=>{connected.push(node.ip);return {ip:node.ip,end:()=>closed.push(node.ip)};},exec:async (connection,command,input)=>{requests.push(JSON.parse(input));if(fail&&connection.ip==='10.1.0.3')throw Error('Unsupported Ubuntu');return JSON.stringify({architecture:'x86_64',installed:false});}};
  const first=await preflightAll(draft(),()=>true,()=>{},transport);
  assert.deepEqual(connected,['10.1.0.1','10.1.0.2','10.1.0.3']);assert.equal(first.length,3);
  assert.deepEqual(requests.slice(0,3),[{ports:{wireguard:51820,panel:8888}},{ports:{wireguard:51820,panel:8888}},{}]);
  for(const node of first)node.connection.end();connected.length=0;closed.length=0;fail=true;
  await assert.rejects(preflightAll(draft(),()=>true,()=>{},transport),/Unsupported Ubuntu/);
  assert.deepEqual(closed,connected);
});
test('cluster targets reject duplicate hosts and disabled exits for both tunnel modes',()=>{
  for(const tunnelType of ['standard','reverse']){
    const value=draft();value.tunnelServer.tunnelType=tunnelType;assert.equal(targets(value).length,3);
    value.multiLocationEnabled=false;assert.throws(()=>targets(value),/enabled location/);
  }
  const value=draft();value.tunnelServer.ip=value.mainServer.ip;assert.throws(()=>targets(value),/distinct host/);
});

test('existing assignments on every location are checked before provisioning starts',async()=>{
  const {ports}=require('../desktop/validation.cjs');
  const value={...draft(),selectedProtocolIds:['wireguard'],webPanel:{port:8888,domain:'',enableTls:false}};
  const opened=[],closed=[];
  const transport={
    connect:async target=>{opened.push(target.ip);return {ip:target.ip,end:()=>closed.push(target.ip)};},
    exec:async connection=>{
      const node=connection.ip==='10.1.0.1'?{id:'main',target:value.mainServer}:{id:'exit',target:value.additionalServers[0]};
      return JSON.stringify({installed:true,nodeId:node.id,assignments:{ports:ports({...value,mainServer:node.target}),selectedProtocolIds:['wireguard'],domain:node.id==='exit'?'different.example':'',panelPort:8888,panelTls:false}});
    }
  };
  await assert.rejects(preflightAll(value,()=>true,()=>{},transport),/migration on exit; installation has not started/);
  assert.deepEqual(opened,['10.1.0.1','10.1.0.2']);
  assert.deepEqual(closed,opened);
});

test('installed protocols permit additive selection but reject removals and changed existing ports',async()=>{
  const value={...draft(),multiLocationEnabled:false,tunnelEnabled:false,selectedProtocolIds:['wireguard','shadowsocks-2022']};
  const assignments={ports:{wireguard:51820},selectedProtocolIds:['wireguard'],domain:'',panelPort:8888,panelTls:false};
  const transport={connect:async()=>({end(){}}),exec:async()=>JSON.stringify({installed:true,nodeId:'main',assignments})};
  assert.equal((await preflightAll(value,()=>true,()=>{},transport)).length,1);
  assignments.ports.wireguard=51821;
  await assert.rejects(preflightAll(value,()=>true,()=>{},transport),/require migration/);
  assignments.ports.wireguard=51820;assignments.selectedProtocolIds.push('hysteria2');
  await assert.rejects(preflightAll(value,()=>true,()=>{},transport),/require migration/);
});

test('main server allows updating webPanel domain, port, and TLS setting without migration error',async()=>{
  const value={...draft(),multiLocationEnabled:false,tunnelEnabled:false,selectedProtocolIds:['wireguard'],webPanel:{port:2055,domain:'sorna-91-107-248-150.traefik.me',enableTls:false}};
  const assignments={ports:{wireguard:51820},selectedProtocolIds:['wireguard'],domain:'old.domain.example',panelPort:8888,panelTls:true};
  const transport={connect:async()=>({end(){}}),exec:async()=>JSON.stringify({installed:true,nodeId:'main',assignments})};
  const result=await preflightAll(value,()=>true,()=>{},transport);
  assert.equal(result.length,1);
  assert.equal(result[0].id,'main');
});

