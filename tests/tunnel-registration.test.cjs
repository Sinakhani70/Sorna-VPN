const test=require('node:test');
const assert=require('node:assert/strict');
const {registerTunnel}=require('../desktop/tunnel-registration.cjs');
const nodes=()=>['main','de','tunnel-entry'].map(id=>({id,target:{ip:id+'.example',sshPort:22,sshUsername:'root'},connection:{id,sornaVerifiedHostKey:'ssh-ed25519 pinned'}}));
function transport(events,fail=false){let pending=null;return {acquireRegistrationLock:async()=>({assertOwned(){},async release(){}}),exec:async(connection,command,input)=>{
 const d=JSON.parse(input);events.push({id:connection.id,...d});
 if(typeof fail==='function'&&fail(connection.id,d))throw Error('Injected unavailable participant');
 if(d.operation==='load')return JSON.stringify({record:pending});
 if(d.operation==='begin'||d.operation==='save'){pending=structuredClone(d.record);return JSON.stringify({success:true});}
 if(d.operation==='clear'){pending=null;return JSON.stringify({success:true});}
 if(d.source)return JSON.stringify({nodeId:connection.id,relayOnly:true});
 if(d.method==='getInventoryKey'||d.method==='getTunnelManagementKey')return JSON.stringify({result:{nodeId:'main',publicKey:'ssh-ed25519 public'}});
 if(d.method==='configureInventoryPeers')return JSON.stringify({result:{success:true,peerCount:2}});
 if(d.method==='getTunnels')return JSON.stringify({result:[{id:'tunnel-entry',type:'reverse',entryServerId:'tunnel-entry',exitServerId:'de',status:'healthy',reconnectState:'connected',serviceHealth:{entry:true,exit:true},ports:{'vless-reality':18443}}]});
 if(d.method)return JSON.stringify({result:{success:true,nodeId:connection.id}});
 if(d.operation==='read')return JSON.stringify({previous:null,previousHosts:{}});
 if(fail===true&&d.operation==='write'&&connection.id==='de')throw Error('Disconnected during registration');
 return JSON.stringify({success:true});
}};}
const plan={mode:'reverse',exitServerId:'de',ports:{'vless-reality':18443}};
const generations={entryGeneration:'entry-gen',exitGeneration:'exit-gen'};

test('installer ingress snapshot survives journal and rollback after main publication fails',async()=>{
 const events=[];
 const base=transport(events,(id,d)=>id==='main'&&d.operation==='write');
 const wrapped={...base,exec:async(connection,command,input)=>{
  const response=await base.exec(connection,command,input),d=JSON.parse(input);
  if(d.operation==='read'&&connection.id==='de')return JSON.stringify({...JSON.parse(response),previousIngress:{present:true,value:'old.example'}});
  return response;
 }};
 await assert.rejects(registerTunnel({...plan,applyClientIngress:true},nodes(),generations,'source',wrapped),/Injected unavailable participant/);
 const record=events.find(event=>event.operation==='begin').record;
 assert.equal(record.definition.clientIngressHost,'tunnel-entry.example');
 assert.deepEqual(record.snapshots.find(row=>row.nodeId==='de').previousIngress,{present:true,value:'old.example'});
 assert.deepEqual(events.find(event=>event.operation==='restore'&&event.id==='de').previousIngress,{present:true,value:'old.example'});
 assert.deepEqual(events.filter(event=>event.operation==='restore').map(event=>event.id),['main','de','tunnel-entry']);
});

test('installer refuses missing ingress recovery snapshot before publishing any definition',async()=>{
 const events=[];
 await assert.rejects(registerTunnel({...plan,applyClientIngress:true},nodes(),generations,'source',transport(events)),/ingress recovery snapshot/);
 assert.equal(events.some(event=>event.operation==='begin'||event.operation==='write'),false);
});
test('fresh relay and tunnel are registered on all participants with main last',async()=>{
 const events=[];const result=await registerTunnel(plan,nodes(),generations,'control plane source',transport(events));
 assert.equal(result.entryGeneration,'entry-gen');
 assert.deepEqual(events.filter(e=>e.operation==='write').map(e=>e.id),['tunnel-entry','de','main']);
 assert.equal(events.filter(e=>e.method==='authorizeInventory').length,2);
 assert.equal(events.some(e=>e.method==='configureInventoryPeers'&&e.args[0].some(n=>n.nodeId==='tunnel-entry')),true);
});
test('ambiguous second write restores both attempted nodes and never publishes on main',async()=>{
 const events=[];await assert.rejects(registerTunnel(plan,nodes(),generations,'source',transport(events,true)),/Disconnected/);
 assert.deepEqual(events.filter(e=>e.operation==='restore').map(e=>e.id),['de','tunnel-entry']);
 assert.equal(events.some(e=>e.operation==='write'&&e.id==='main'),false);
});
test('unverified host identity is rejected before bootstrap mutation',async()=>{
 const peers=nodes();delete peers[2].connection.sornaVerifiedHostKey;const events=[];
 await assert.rejects(registerTunnel(plan,peers,generations,'source',transport(events)),/Verified SSH/);
 assert.equal(events.length,0);
});
test('failed rollback keeps server journal and next invocation recovers before new bootstrap',async()=>{
 const events=[];let unavailable=true;
 const remote=transport(events,(id,d)=>unavailable&&id==='de'&&['write','restore'].includes(d.operation));
 await assert.rejects(registerTunnel(plan,nodes(),generations,'source',remote),/recovery required/);
 assert.equal(events.some(e=>e.operation==='clear'),false);
 const record=events.filter(e=>e.operation==='save').at(-1).record;
 assert.deepEqual(record.attempted,['tunnel-entry','de']);
 assert.equal(JSON.stringify(record).includes('sshPassword'),false);
 unavailable=false;events.length=0;
 await registerTunnel(plan,nodes(),generations,'source',remote);
 assert.deepEqual(events.filter(e=>e.operation==='restore').map(e=>e.id),['de','tunnel-entry']);
 assert.ok(events.findIndex(e=>e.operation==='restore')<events.findIndex(e=>e.source));
});
test('pending registration refuses a changed endpoint before restoring any participant',async()=>{
 const events=[];let unavailable=true;
 const remote=transport(events,(id,d)=>unavailable&&id==='de'&&['write','restore'].includes(d.operation));
 await assert.rejects(registerTunnel(plan,nodes(),generations,'source',remote),/recovery required/);
 unavailable=false;events.length=0;const changed=nodes();changed[1].target.ip='changed.example';
 await assert.rejects(registerTunnel(plan,changed,generations,'source',remote),/different verified endpoints/);
 assert.equal(events.some(e=>e.operation==='restore'||e.source),false);
});
test('loss of registration lock stops commands and still releases its channel',async()=>{
 const events=[];const remote=transport(events);let released=false;
 remote.acquireRegistrationLock=async()=>({assertOwned(){throw Error('Registration lock lost');},async release(){released=true;}});
 await assert.rejects(registerTunnel(plan,nodes(),generations,'source',remote),/lock lost/);
 assert.equal(events.length,0);assert.equal(released,true);
});
test('unhealthy visible tunnel rolls back all definitions instead of reporting success',async()=>{
 const events=[];const remote=transport(events);const execute=remote.exec;
 remote.exec=async(...args)=>{
  if(JSON.parse(args[2]).method==='getTunnels')return JSON.stringify({result:[{id:'tunnel-entry',status:'down'}]});
  return execute(...args);
 };
 await assert.rejects(registerTunnel(plan,nodes(),generations,'source',remote),/live inventory health/);
 assert.deepEqual(events.filter(e=>e.operation==='restore').map(e=>e.id),['main','de','tunnel-entry']);
 assert.equal(events.at(-1).operation,'clear');
});
