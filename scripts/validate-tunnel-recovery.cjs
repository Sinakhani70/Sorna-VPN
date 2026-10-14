const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified SSH host fingerprint required');
  const source=`import json,sys
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p
identifier=json.load(sys.stdin)['id']
old=next(row for row in p.load('inventory-tunnels.json',[]) if row['id']==identifier)
if p.load('tunnel-edit-pending.json',{}):raise ValueError('An existing recovery record must be resolved first')
original=p.tunnel_peer_call
updates={'name':old['name'],'type':old['type'],'entryServerId':old['entryServerId'],'exitServerIds':[old['exitServerId']],'multiExitStrategy':'round-robin'}
injected=False
def interrupt(node,identifier,payload):
 global injected
 result=original(node,identifier,payload)
 if payload['operation']=='activate':
  injected=True
  raise SystemExit('simulated process termination after first activation')
 return result
try:
 p.tunnel_peer_call=interrupt
 try:p.update_installed_tunnel(identifier,dict(updates,type='standard' if old['type']=='reverse' else 'reverse'))
 except SystemExit:pass
 if not injected:raise ValueError('Interruption was not reached')
 record=p.load('tunnel-edit-pending.json',{})
 if len(record.get('attempted',[]))!=1:raise ValueError('Durable activation record missing')
finally:
 p.tunnel_peer_call=original
 if p.load('tunnel-edit-pending.json',{}):p.update_installed_tunnel(identifier,updates)
current=next(row for row in p.load('inventory-tunnels.json',[]) if row['id']==identifier)
if current!=old or p.load('tunnel-edit-pending.json',{}):raise ValueError('Original definition was not restored')
row=next(row for row in p.rpc('getTunnels',[]) if row['id']==identifier)
if row['status']!='healthy':raise ValueError('Recovered tunnel is not healthy')
print(json.dumps({'result':'PASS','id':identifier,'mode':old['type'],'interruptedAfterFirstActivation':injected,'originalGenerationsRestored':True,'bothSidesHealthy':True,'pendingCleared':True}))
`;
  const connection=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  try{
    const prefix=input.target.sshUsername==='root'?'':'sudo -n ';
    const output=await ssh.exec(connection,prefix+`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify({id:input.tunnelId}),()=>{},240000);
    const result=JSON.parse(output);
    fs.writeFileSync('artifacts/feature-validation/tunnel-edit-recovery.json',JSON.stringify({checkedAt:new Date().toISOString(),...result},null,2));
    console.log(result);
  }finally{connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
