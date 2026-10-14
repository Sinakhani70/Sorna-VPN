const test=require('node:test');
const assert=require('node:assert/strict');
const {deployTunnel,deployRegisteredTunnel}=require('../desktop/tunnel-orchestrator.cjs');

test('installer registration failure restores activated services before reporting failure',async()=>{
 const nodes=[{id:'tunnel-entry',target:{ip:'192.0.2.1',sshUsername:'root'},connection:{id:'entry'}},{id:'main',target:{ip:'192.0.2.2',sshUsername:'root'},connection:{id:'exit'}}];
 const events=[],notifications=[];
 const transport={exec:async(connection,command,input)=>{
  if(!command.includes('tunnel_deploy.py'))return input?'':JSON.stringify({server:{},client:{}});
  const payload=JSON.parse(input);events.push(payload.operation+'-'+connection.id);
  return JSON.stringify({result:payload.operation==='stage'?{generation:'generation-'+connection.id}:{success:true}});
 }};
 const plan={name:'Installer bridge',mode:'standard',exitServerId:'main',relayPort:24443,ports:{wireguard:51821}};
 const register=async(actualPlan,actualNodes,generations,source,actualTransport)=>{
  assert.equal(actualPlan,plan);assert.equal(actualNodes,nodes);assert.equal(source,'control-plane-source');assert.equal(actualTransport,transport);
  assert.deepEqual(generations,{entryGeneration:'generation-entry',exitGeneration:'generation-exit'});
  assert.deepEqual(events.slice(-2),['health-exit','health-entry']);
  events.push('registration');throw Error('Registration failed');
 };
 await assert.rejects(deployRegisteredTunnel(plan,nodes,'control-plane-source',event=>notifications.push(event),transport,register),/Registration failed/);
 assert.deepEqual(events.slice(-3),['registration','restore-entry','restore-exit']);
 assert.equal(notifications.some(event=>event.id==='tunnel-services'&&event.status==='completed'),false);
});

test('custom relay reads installed exit identity before uploads and carries it into both stages',async()=>{
 const nodes=[{id:'tunnel-entry',target:{ip:'192.0.2.1',sshUsername:'root'},connection:{id:'entry'}},{id:'main',target:{ip:'192.0.2.2',sshUsername:'root'},connection:{id:'exit'}}];
 const plan={mode:'standard',exitServerId:'main',relayPort:24443,ports:{custom:28080},targetPorts:{custom:18080}};
 const stages=[];let commands=0;
 const transport={exec:async(connection,command,input)=>{
  commands++;
  const payload=input?JSON.parse(input):null;
  if(payload?.targets){assert.equal(commands,1);assert.equal(connection.id,'exit');assert.deepEqual(payload.targets,{custom:18080});return JSON.stringify({custom:'vmess'});}
  if(!input)return JSON.stringify({server:{},client:{}});
  if(payload.operation==='stage'){stages.push(payload);return JSON.stringify({result:{generation:'generation-'+connection.id}});}
  return JSON.stringify({result:{success:true}});
 }};
 await deployTunnel(plan,nodes,()=>{},transport);
 assert.equal(stages.length,2);assert.ok(stages.every(stage=>stage.protocolTypes.custom==='vmess'&&stage.targetPorts.custom===18080));
 commands=0;
 await assert.rejects(deployTunnel({...plan,protocolTypes:{custom:'vless'}},nodes,()=>{},transport),/identity differs/);
 assert.equal(commands,1);
});

test('tunnel orchestration uploads both sides, stages before activation and restores both after failure',async()=>{
  for(const mode of ['standard','reverse']){
    const nodes=[{id:'tunnel-entry',target:{ip:'10.0.0.1',sshUsername:'root'},connection:{id:'entry'}},{id:'main',target:{ip:'10.0.0.2',sshUsername:'root'},connection:{id:'exit'}}];
    const events=[];let fail=false,healthFail=false;
    const transport={exec:async(connection,command,input)=>{
      if(!command.includes('tunnel_deploy.py')){
        if(!input)return JSON.stringify({server:{certificate:'server',privateKey:'server-key',ca:'ca'},client:{certificate:'client',privateKey:'client-key',ca:'ca'}});
        assert.deepEqual(Object.keys(JSON.parse(input)).sort(),['tunnel_binary.py','tunnel_config.py','tunnel_deploy.py','tunnel_firewall.py','tunnel_pki.py']);events.push('upload-'+connection.id);return '';
      }
      const payload=JSON.parse(input);events.push(payload.operation+'-'+connection.id);
      if(payload.operation==='stage')return JSON.stringify({result:{generation:'generation-'+connection.id}});
      if(fail&&payload.operation==='activate'&&connection.id===(mode==='standard'?'entry':'exit'))throw Error('Second side failed');
      if(healthFail&&payload.operation==='health')throw Error('Peer health failed');
      return JSON.stringify({result:{success:true}});
    }};
    const plan={mode,exitServerId:'main',relayPort:28443,ports:{wireguard:51820}};
    await deployTunnel(plan,nodes,()=>{},transport);
    const server=mode==='standard'?'exit':'entry',client=server==='exit'?'entry':'exit';
    assert.deepEqual(events,['upload-entry','upload-exit','stage-'+server,'stage-'+client,'activate-'+server,'activate-'+client,'health-'+server,'health-'+client]);
    events.length=0;fail=true;await assert.rejects(deployTunnel(plan,nodes,()=>{},transport),/Second side failed/);
    assert.deepEqual(events.slice(-2),['restore-'+client,'restore-'+server]);
    events.length=0;fail=false;healthFail=true;
    await assert.rejects(deployTunnel(plan,nodes,()=>{},transport),/Peer health failed/);
    assert.deepEqual(events.slice(-2),['restore-'+client,'restore-'+server]);
  }
});
