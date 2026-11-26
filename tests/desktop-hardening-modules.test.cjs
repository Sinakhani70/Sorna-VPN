const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {EventEmitter}=require('node:events');
const {publishSharedSubscription}=require('../desktop/shared-subscription.cjs');
const {loadRegistry,saveRegistry,attachCredentials,sameEndpoint}=require('../desktop/cluster-registry.cjs');
const {hysteriaArtifacts}=require('../desktop/protocol-artifacts.cjs');
const {distributeCertificate}=require('../desktop/certificate-distribution.cjs');
const {acquireRegistrationLock}=require('../desktop/registration-lock.cjs');

const target=(ip,extra={})=>({ip,sshPort:22,sshUsername:'root',authMethod:'password',...extra});
const tempFile=()=>path.join(fs.mkdtempSync(path.join(os.tmpdir(),'sorna-reg-')),'cluster.json');

test('shared subscription is skipped for a single node or without a main anchor',async()=>{
  const rpc=async()=>{throw Error('must not be called');};
  assert.equal(await publishSharedSubscription([{node:{id:'main'}}],rpc,'c1'),null);
  assert.equal(await publishSharedSubscription([{node:{id:'a'}},{node:{id:'b'}}],rpc,'c1'),null);
});

test('shared subscription stops when an account is missing and rejects bad acknowledgements',async()=>{
  const prepared=[{node:{id:'main',target:{ip:'1.1.1.1'}},coordinator:true},{node:{id:'b',target:{ip:'2.2.2.2'}}}];
  await assert.rejects(publishSharedSubscription(prepared,async()=>[],'c1'),/missing/);
  await assert.rejects(publishSharedSubscription(prepared,async()=>({}),'c1'),/Invalid subscription/);
  const rows=[{id:'c1',subscriptionUrl:'https://2.2.2.2/sub/x'}];
  const rpc=async(item,method)=>method==='getClients'?rows:'not-a-cluster-url';
  await assert.rejects(publishSharedSubscription(prepared,rpc,'c1'),/acknowledgement is invalid/);
});

test('shared subscription refuses non-https sources and returns the acknowledged URL',async()=>{
  const prepared=[{node:{id:'main',target:{ip:'1.1.1.1'}},coordinator:true},{node:{id:'b',target:{ip:'2.2.2.2'}}}];
  assert.equal(await publishSharedSubscription(prepared,async()=>[{id:'c1',subscriptionUrl:'http://2.2.2.2/sub'}],'c1'),null);
  const calls=[];
  const rpc=async(item,method,args)=>{calls.push(method);return method==='getClients'?[{id:'c1',subscriptionUrl:'https://2.2.2.2/sub'}]:'https://1.1.1.1/cluster-sub/abc';};
  assert.equal(await publishSharedSubscription(prepared,rpc,'c1'),'https://1.1.1.1/cluster-sub/abc');
  assert.deepEqual(calls,['getClients','setClusterSubscription']);
});

test('cluster registry round-trips without persisting credentials',()=>{
  const file=tempFile();
  const nodes=[{id:'main',target:target('1.1.1.1',{sshPassword:'secret-pass',privateKey:'secret-key'})}];
  saveRegistry(file,nodes,[]);
  const raw=fs.readFileSync(file,'utf8');
  assert.ok(!raw.includes('secret-pass')&&!raw.includes('secret-key'));
  assert.equal(loadRegistry(file).nodes[0].target.ip,'1.1.1.1');
  assert.deepEqual(loadRegistry(path.join(path.dirname(file),'missing.json')),{nodes:[],tunnels:[]});
});

test('cluster registry rejects invalid identities, hosts and oversized files',()=>{
  const file=tempFile();
  assert.throws(()=>saveRegistry(file,[{id:'other',target:target('1.1.1.1')}],[]));
  assert.throws(()=>saveRegistry(file,[{id:'main',target:target('bad host;rm -rf')}],[]));
  assert.throws(()=>saveRegistry(file,[{id:'main',target:target('1.1.1.1',{sshPort:70000})}],[]));
  assert.throws(()=>saveRegistry(file,[{id:'main',target:target('1.1.1.1')},{id:'main',target:target('2.2.2.2')}],[]));
  fs.writeFileSync(file,' '.repeat(70000));
  assert.throws(()=>loadRegistry(file),/size limit/);
  assert.ok(!fs.readdirSync(path.dirname(file)).some(name=>name.endsWith('.tmp')));
});

test('attachCredentials only decorates the matching endpoint',()=>{
  const nodes=[{id:'main',target:target('1.1.1.1')},{id:'b',target:target('2.2.2.2')}];
  const result=attachCredentials(nodes,[],target('1.1.1.1',{sshPassword:'pw'}));
  assert.equal(result.nodes[0].target.sshPassword,'pw');
  assert.equal(result.nodes[1].target.sshPassword,undefined);
  assert.ok(sameEndpoint(target('A.B'),target('a.b')));
  assert.ok(!sameEndpoint(target('1.1.1.1'),target('1.1.1.1',{sshPort:2222})));
});

test('hysteria artifacts ignore absent files and reject a checksum mismatch',()=>{
  const empty=fs.mkdtempSync(path.join(os.tmpdir(),'sorna-art-'));
  assert.deepEqual(hysteriaArtifacts(empty),{});
  fs.writeFileSync(path.join(empty,'hysteria-linux-amd64'),'tampered');
  assert.throws(()=>hysteriaArtifacts(empty),/checksum mismatch/);
});

test('bundled hysteria binaries match their pinned checksums',()=>{
  const artifacts=hysteriaArtifacts();
  assert.ok(artifacts.x86_64||artifacts.aarch64,'at least one bundled binary must verify');
  for(const item of Object.values(artifacts))assert.equal(item.encoding,'gzip-base64');
});

function certTransport(states,log){
  return {
    async connect(t){return {ip:t.ip,end(){log.push('end:'+t.ip);}};},
    async exec(connection,command,input){
      const {method,args}=JSON.parse(input);log.push(method+':'+connection.ip);
      const state=states[connection.ip];
      if(method==='getSharedCertificateState')return JSON.stringify({result:state});
      if(method==='exportSharedCertificate')return JSON.stringify({result:'material'});
      if(method==='applySharedCertificate')return JSON.stringify({result:{success:true,nodeId:args[0].nodeId,domain:state.domain,fingerprint:states['1.1.1.1'].fingerprint}});
      return JSON.stringify({error:'unexpected '+method});
    }
  };
}

test('certificate distribution only updates nodes whose fingerprint differs and closes connections',async()=>{
  const states={'1.1.1.1':{nodeId:'main',required:true,domain:'d.example',managedBy:'main',fingerprint:'F2'},'2.2.2.2':{nodeId:'b',required:true,domain:'d.example',managedBy:'main',fingerprint:'F1'},'3.3.3.3':{nodeId:'c',required:true,domain:'d.example',managedBy:'main',fingerprint:'F2'}};
  const log=[];
  const nodes=[['main','1.1.1.1'],['b','2.2.2.2'],['c','3.3.3.3']].map(([id,ip])=>({id,target:target(ip)}));
  const result=await distributeCertificate(nodes,()=>true,certTransport(states,log));
  assert.deepEqual(result.updated,['b']);
  assert.equal(log.filter(entry=>entry.startsWith('applySharedCertificate')).length,1);
  assert.equal(log.filter(entry=>entry.startsWith('end:')).length,3);
});

test('certificate distribution rejects identity mismatch and domain disagreement',async()=>{
  const nodes=[{id:'main',target:target('1.1.1.1')},{id:'b',target:target('2.2.2.2')}];
  await assert.rejects(distributeCertificate(nodes,()=>true,certTransport({'1.1.1.1':{nodeId:'wrong'},'2.2.2.2':{nodeId:'b'}},[])),/identity mismatch/);
  const states={'1.1.1.1':{nodeId:'main',required:true,domain:'a.example',managedBy:'main',fingerprint:'F'},'2.2.2.2':{nodeId:'b',required:true,domain:'other.example',managedBy:'main',fingerprint:'G'}};
  await assert.rejects(distributeCertificate(nodes,()=>true,certTransport(states,[])),/domains or ownership differ/);
  assert.deepEqual(await distributeCertificate([nodes[0]],()=>true,certTransport(states,[])),{updated:[]});
});

function fakeLockNode(script,username='root'){
  const commands=[];
  return {commands,target:{sshUsername:username},connection:{exec(command,callback){commands.push(command);const stream=new EventEmitter();stream.stderr={resume(){}};stream.close=()=>stream.emit('close',0);stream.end=()=>setImmediate(()=>stream.emit('close',0));callback(null,stream);setImmediate(()=>script(stream));}}};
}

test('registration lock resolves on LOCKED, uses sudo for non-root, and releases cleanly',async()=>{
  const node=fakeLockNode(stream=>stream.emit('data',Buffer.from('LOCKED\n')),'deploy');
  const lock=await acquireRegistrationLock(node);
  assert.match(node.commands[0],/^sudo -n python3/);
  lock.assertOwned();
  await lock.release();
  assert.throws(()=>lock.assertOwned(),/lock was lost/);
  await lock.release();
});

test('registration lock reports a concurrent installer when exit code 73 is returned',async()=>{
  const node=fakeLockNode(stream=>stream.emit('close',73));
  await assert.rejects(acquireRegistrationLock(node),/Another installer is registering tunnels/);
  assert.doesNotMatch(node.commands[0],/^sudo/);
});
