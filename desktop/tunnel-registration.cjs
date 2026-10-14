const {configureInventoryCoordinator,configureTunnelCoordinator}=require('./inventory-coordinator.cjs');
const {randomUUID}=require('node:crypto');

const bootstrap=`import json,pathlib,sys,os,fcntl
d=json.load(sys.stdin);root=pathlib.Path('/etc/sorna');code=pathlib.Path('/usr/local/lib/sorna')
root.mkdir(mode=0o700,parents=True,exist_ok=True);code.mkdir(parents=True,exist_ok=True)
root.chmod(0o700)
settings=root/'settings.json';source=code/'control_plane.py';journal=root/'relay-bootstrap-pending.json'
def atomic(path,value):
 temporary=path.with_suffix('.bootstrap-tmp')
 with open(temporary,'w') as handle:
  os.chmod(temporary,0o600);handle.write(value);handle.flush();os.fsync(handle.fileno())
 temporary.replace(path)
 descriptor=os.open(path.parent,os.O_RDONLY)
 try:os.fsync(descriptor)
 finally:os.close(descriptor)
def restore(snapshot):
 if set(snapshot)!={'settings','source'}:raise ValueError('Invalid relay bootstrap recovery record')
 for name,path in [('source',source),('settings',settings)]:
  if snapshot[name] is None:path.unlink(missing_ok=True)
  else:atomic(path,snapshot[name])
with open(root/'state.lock','a+b') as lock:
 os.chmod(root/'state.lock',0o600);fcntl.flock(lock,fcntl.LOCK_EX)
 if journal.exists():
  restore(json.loads(journal.read_text()));journal.unlink()
 if settings.exists():
  old=json.loads(settings.read_text())
  if old.get('nodeId')!=d['nodeId']:raise ValueError('Existing node identity differs')
  if old.get('relayOnly') is not True:raise ValueError('Existing full VPN node cannot become relay-only')
 else:
  if source.exists():raise ValueError('Existing control plane without node identity requires inspection')
  old={'nodeId':d['nodeId'],'nodeRole':'ENTRY','relayOnly':True,'name':d['name'],'host':d['host'],'managementSshPort':d['sshPort'],'selectedProtocolIds':[],'ports':{},'dns':{'preset':'system'},'countryCode':'UN'}
 compile(d['source'],'control_plane.py','exec')
 snapshot={'settings':settings.read_text() if settings.exists() else None,'source':source.read_text() if source.exists() else None}
 atomic(journal,json.dumps(snapshot))
 try:
  atomic(source,d['source']);atomic(settings,json.dumps(old))
 except Exception:
  restore(snapshot);journal.unlink();raise
 journal.unlink()
print(json.dumps({'nodeId':old['nodeId'],'relayOnly':True}))
`;

const registry=`import json,sys,os
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p
d=json.load(sys.stdin)
with p.locked_state():
 journal=p.ROOT/'tunnel-registration-files.json'
 def clear_journal():
  journal.unlink()
  if os.name!='nt':
   descriptor=os.open(journal.parent,os.O_RDONLY)
   try:os.fsync(descriptor)
   finally:os.close(descriptor)
 if journal.exists():
  recovery=json.loads(journal.read_text())
  allowed=[{'inventory-tunnels.json','tunnel-hosts.json'},{'inventory-tunnels.json','tunnel-hosts.json','settings.json'}]
  if set(recovery)!={'old','new'} or set(recovery['old'])!=set(recovery['new']) or any(set(recovery[phase]) not in allowed for phase in ['old','new']):raise ValueError('Invalid tunnel registration recovery record')
  for name in recovery['old']:
   if p.load(name,[] if name=='inventory-tunnels.json' else {}) not in [recovery['old'][name],recovery['new'][name]]:raise ValueError('Newer inventory prevents automatic recovery')
  for name,value in recovery['old'].items():p.save(name,value)
  clear_journal()
 def replace_pair(rows,hosts,settings_update=None):
  old={'inventory-tunnels.json':p.load('inventory-tunnels.json',[]),'tunnel-hosts.json':p.load('tunnel-hosts.json',{})}
  new={'inventory-tunnels.json':rows,'tunnel-hosts.json':hosts}
  if settings_update is not None:
   old['settings.json']=p.load('settings.json',{});new['settings.json']=settings_update
  p.save(journal.name,{'old':old,'new':new})
  for name,value in new.items():p.save(name,value)
  clear_journal()
 rows=p.load('inventory-tunnels.json',[]);previous=next((row for row in rows if row['id']==d['definition']['id']),None)
 settings=p.load('settings.json',{})
 ingress=d['definition'].get('clientIngressHost')
 ingress_local=ingress is not None and settings.get('nodeId','main')==d['definition']['exitServerId']
 current_ingress={'present':'clientIngressHost' in settings,'value':settings.get('clientIngressHost')}
 def previous_ingress():
  value=d.get('previousIngress')
  if not isinstance(value,dict) or set(value)!={'present','value'} or type(value['present']) is not bool or value['present'] and not isinstance(value['value'],str) or not value['present'] and value['value'] is not None:raise ValueError('Invalid ingress recovery snapshot')
  return value
 if d['operation']=='read':
  if previous and any(previous.get(key)!=d['definition'].get(key) for key in ['entryServerId','exitServerId','ports','managedInstanceId']):raise ValueError('Existing tunnel topology differs')
  if ingress_local:p.client_ingress_settings(settings,{'host':ingress,'ports':d['definition']['ports']})
  print(json.dumps({'previous':previous,'previousHosts':p.load('tunnel-hosts.json',{}),**({'previousIngress':current_ingress} if ingress_local else {})}))
 elif d['operation']=='write':
  if previous!=d['previous']:raise ValueError('Tunnel inventory changed during registration')
  instance=d['definition'].get('managedInstanceId')
  if instance is not None:
   import re
   if not isinstance(instance,str) or not re.fullmatch(r'[a-z][a-z0-9-]{0,47}',instance):raise ValueError('Invalid tunnel instance identifier')
   if any(row.get('id')!=d['definition']['id'] and row.get('managedInstanceId')==instance for row in rows+list(p.load('deleted-tunnels.json',{}).values())):raise ValueError('Tunnel instance is already reserved')
  if previous and previous.get('managedInstanceId')!=instance:raise ValueError('Existing tunnel instance cannot change')
  settings_update=None
  if ingress_local:
   if current_ingress!=previous_ingress():raise ValueError('Client ingress changed during registration')
   settings_update=p.client_ingress_settings(settings,{'host':ingress,'ports':d['definition']['ports']})
  replace_pair([row for row in rows if row['id']!=d['definition']['id']]+[d['definition']],d['hosts'],settings_update)
  print(json.dumps({'success':True}))
 elif d['operation']=='restore':
  if previous not in [d['definition'],d['previous']]:raise ValueError('Newer tunnel inventory cannot be overwritten')
  restored=[row for row in rows if row['id']!=d['definition']['id']]
  if d['previous'] is not None:restored.append(d['previous'])
  settings_update=None
  if ingress_local:
   old_ingress=previous_ingress()
   if current_ingress not in [old_ingress,{'present':True,'value':ingress}]:raise ValueError('Newer client ingress cannot be overwritten')
   settings_update=dict(settings)
   if old_ingress['present']:settings_update['clientIngressHost']=old_ingress['value']
   else:settings_update.pop('clientIngressHost',None)
  replace_pair(restored,d['previousHosts'],settings_update)
  print(json.dumps({'success':True}))
 else:raise ValueError('Invalid registration operation')
`;

const transaction=`import json,sys,os
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p
d=json.load(sys.stdin)
with p.locked_state():
 current=p.load('tunnel-registration-pending.json')
 if d['operation']=='load':print(json.dumps({'record':current}))
 elif d['operation']=='begin':
  if current:raise ValueError('Pending tunnel registration must be recovered')
  p.save('tunnel-registration-pending.json',d['record']);print(json.dumps({'success':True}))
 elif d['operation'] in ['save','clear']:
  if not current or current['id']!=d['id']:raise ValueError('Tunnel registration ownership changed')
  if d['operation']=='save':p.save('tunnel-registration-pending.json',d['record'])
  else:
   path=p.ROOT/'tunnel-registration-pending.json';path.unlink()
   if os.name!='nt':
    descriptor=os.open(path.parent,os.O_RDONLY)
    try:os.fsync(descriptor)
    finally:os.close(descriptor)
  print(json.dumps({'success':True}))
 else:raise ValueError('Invalid registration journal operation')
`;

async function registerTunnel(plan,nodes,generations,controlPlaneSource,transport){
 const main=nodes.find(node=>node.id==='main');
 if(!main||nodes.some(node=>!node.connection?.sornaVerifiedHostKey))throw Error('Verified SSH identities required before tunnel registration');
 const lock=await transport.acquireRegistrationLock(main);
 try{
  return await registerLocked(plan,nodes,generations,controlPlaneSource,{...transport,exec:async(...args)=>{lock.assertOwned();return transport.exec(...args);}});
 }finally{await lock.release();}
}

async function registerLocked(plan,nodes,generations,controlPlaneSource,transport){
 const main=nodes.find(node=>node.id==='main'),entry=nodes.find(node=>node.id==='tunnel-entry'),exit=nodes.find(node=>node.id===plan.exitServerId);
 if(!main||!entry||!exit||entry===exit)throw Error('Distinct prepared tunnel nodes and main coordinator required');
 if(nodes.some(node=>!node.connection?.sornaVerifiedHostKey))throw Error('Verified SSH identities required before tunnel registration');
 const execute=async(node,source,payload)=>{
  const command=`${node.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
  return JSON.parse(await transport.exec(node.connection,command,JSON.stringify(payload),()=>{},60000));
 };
 const log=async(payload)=>execute(main,transaction,payload);
 const pending=(await log({operation:'load'})).record;
 if(pending){
  if(!Array.isArray(pending.snapshots)||!Array.isArray(pending.attempted)||!pending.definition||typeof pending.id!=='string')throw Error('Invalid pending tunnel registration');
  const recovered=[];
  for(const saved of pending.snapshots){
   const node=nodes.find(node=>node.id===saved.nodeId);
   if(!node||node.target.ip!==saved.host||node.target.sshPort!==saved.port||node.connection.sornaVerifiedHostKey!==saved.hostKey)throw Error('Pending tunnel registration belongs to different verified endpoints');
   recovered.push({...saved,node});
  }
  for(const id of [...pending.attempted].reverse()){
   const saved=recovered.find(saved=>saved.nodeId===id);
   if(!saved)throw Error('Invalid pending tunnel participant');
   await execute(saved.node,registry,{operation:'restore',definition:pending.definition,previous:saved.previous,previousHosts:saved.previousHosts,previousIngress:saved.previousIngress});
  }
  await log({operation:'clear',id:pending.id});
 }
 const identity=await execute(entry,bootstrap,{nodeId:entry.id,name:plan.name||'Relay entry',host:entry.target.ip,sshPort:entry.target.sshPort,source:controlPlaneSource});
 if(identity.nodeId!==entry.id||identity.relayOnly!==true)throw Error('Relay identity was not acknowledged');
 await configureInventoryCoordinator(nodes,transport);
 await configureTunnelCoordinator(nodes,transport);
 const definition={id:'tunnel-entry',name:plan.name||'Relay tunnel',type:plan.mode,entryServerId:entry.id,exitServerId:exit.id,exitServerIds:[exit.id],multiExitStrategy:'round-robin',ports:plan.ports,entryGeneration:generations.entryGeneration,exitGeneration:generations.exitGeneration,...(plan.applyClientIngress?{clientIngressHost:entry.target.ip}:{})};
 const hosts={[entry.id]:entry.target.ip,[exit.id]:exit.target.ip};
 const participants=[...new Set([entry,exit,main])];
 const snapshots=[];
 for(const node of participants){
  const result=await execute(node,registry,{operation:'read',definition});
  if(plan.applyClientIngress&&node===exit){
   const value=result.previousIngress;
   if(!value||typeof value.present!=='boolean'||(value.present?typeof value.value!=='string':value.value!==null))throw Error('Exit ingress recovery snapshot was not acknowledged');
  }
  snapshots.push({node,previous:result.previous,previousHosts:result.previousHosts,previousIngress:result.previousIngress});
 }
 const attempted=[];
 const record={id:randomUUID(),definition,attempted:[],snapshots:snapshots.map(snapshot=>({nodeId:snapshot.node.id,host:snapshot.node.target.ip,port:snapshot.node.target.sshPort,hostKey:snapshot.node.connection.sornaVerifiedHostKey,previous:snapshot.previous,previousHosts:snapshot.previousHosts,previousIngress:snapshot.previousIngress}))};
 await log({operation:'begin',record});
 try{
  for(const snapshot of snapshots){
   attempted.push(snapshot);
   record.attempted.push(snapshot.node.id);
   await log({operation:'save',id:record.id,record});
   const result=await execute(snapshot.node,registry,{operation:'write',definition,hosts,previous:snapshot.previous,previousIngress:snapshot.previousIngress});
   if(result.success!==true)throw Error('Tunnel inventory registration was not acknowledged');
  }
  let verified=false;
  for(let attempt=0;attempt<3;attempt++){
   const command=`${main.target.sshUsername==='root'?'':'sudo -n '}python3 /usr/local/lib/sorna/control_plane.py rpc`;
   const response=JSON.parse(await transport.exec(main.connection,command,JSON.stringify({method:'getTunnels',args:[]}),()=>{},60000));
   if(response.error)throw Error(response.error);
   const row=Array.isArray(response.result)?response.result.find(row=>row.id===definition.id):null;
   verified=!!row&&row.type===definition.type&&row.entryServerId===entry.id&&row.exitServerId===exit.id&&row.status==='healthy'&&row.reconnectState==='connected'&&row.serviceHealth?.entry===true&&row.serviceHealth?.exit===true&&Object.keys(row.ports||{}).length===Object.keys(definition.ports).length&&Object.entries(definition.ports).every(([key,value])=>row.ports[key]===value);
   if(verified)break;
   if(attempt<2)await new Promise(resolve=>setTimeout(resolve,500));
  }
  if(!verified)throw Error('Registered tunnel did not pass live inventory health verification');
 }catch(error){
  const failed=[];
  for(const snapshot of attempted.reverse())try{await execute(snapshot.node,registry,{operation:'restore',definition,previous:snapshot.previous,previousHosts:snapshot.previousHosts,previousIngress:snapshot.previousIngress});}catch{failed.push(snapshot.node.id);}
  if(failed.length)throw Error('Tunnel registration failed; inventory recovery required on '+failed.join(', '));
  await log({operation:'clear',id:record.id});
  throw error;
 }
 await log({operation:'clear',id:record.id});
 return definition;
}
module.exports={registerTunnel,bootstrapSource:bootstrap,registrySource:registry,transactionSource:transaction};
