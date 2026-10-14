const fs=require('fs'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const conn=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
 const report={checkedAt:new Date().toISOString(),checks:[]};
 const testSource=fs.readFileSync('tests/wireguard-server-smoke.py','utf8');
 const source=`import json,sys,re
sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p
d=json.load(sys.stdin);created=None
try:
 tunnel=next(row for row in p.rpc('getTunnels',[]) if row['id']==d['tunnelId'])
 created=p.rpc('createClient',[{'name':'Sorna selected WG tunnel smoke','protocols':['wireguard'],'trafficLimitGb':0,'wgTunnelId':d['tunnelId']}])
 identifier=created['id'];raw=next(row for row in p.load('clients.json',[]) if row['id']==identifier)
 account=next(row for row in p.rpc('getClients',[]) if row['id']==identifier)
 if raw.get('wgTunnelId')!=d['tunnelId'] or not account.get('wgRouteActive'):raise ValueError('Selected route was not persisted and activated')
 endpoint=re.search(r'^Endpoint\\s*=\\s*(.*)$',account['wireguardConfig'],re.MULTILINE)[1]
 if not endpoint.endswith(':'+str(tunnel['ports']['wireguard'])) or endpoint==re.search(r'^Endpoint\\s*=\\s*(.*)$',raw['wireguardConfig'],re.MULTILINE)[1]:raise ValueError('Selected export did not use tunnel entry')
 peer=next(row for row in p.rpc('getWireguardConfig',[])['peers'] if row['clientId']==identifier)
 if peer['clientConfig']!=account['wireguardConfig']:raise ValueError('Protocol tab export disagrees with account export')
 print(json.dumps({'check':'persisted selected route','result':'PASS','endpoint':endpoint}),flush=True)
 sys.argv=['wireguard-server-smoke.py',identifier,'--selected-route']
 exec(compile(d['testSource'],'wireguard-server-smoke.py','exec'),{'__name__':'__main__'})
 p.rpc('updateClient',[identifier,{'wgTunnelId':''}])
 direct=next(row for row in p.rpc('getClients',[]) if row['id']==identifier)
 if direct['wireguardConfig']!=p.wireguard_profile(p.load('settings.json'),raw):raise ValueError('Direct route reset changed peer crypto or failed')
 p.rpc('updateClient',[identifier,{'wgTunnelId':d['tunnelId']}])
 updated=next(row for row in p.rpc('getClients',[]) if row['id']==identifier)
 if not updated.get('wgRouteActive') or updated['wgPublicKey']!=raw['wgPublicKey']:raise ValueError('Edit route failed or unexpectedly rotated keys')
 print(json.dumps({'check':'edit route and preserve peer identity','result':'PASS'}),flush=True)
finally:
 if created:
  p.rpc('deleteClient',[created['id']])
  if any(row['id']==created['id'] for row in p.load('clients.json',[])):raise ValueError('Temporary test account cleanup failed')
  print(json.dumps({'check':'temporary account cleanup','result':'PASS'}),flush=True)
`;
 try{
  const output=await ssh.exec(conn,'python3 -c "import base64;exec(base64.b64decode(\''+Buffer.from(source).toString('base64')+'\'))"',JSON.stringify({tunnelId:input.tunnelId,testSource}),()=>{},180000);
  report.checks=output.trim().split('\n').filter(Boolean).map(line=>JSON.parse(line));report.result='PASS';
 }catch(error){report.result='FAIL';report.error=error.message;process.exitCode=1;}
 finally{conn.end();fs.mkdirSync('artifacts/feature-validation',{recursive:true});fs.writeFileSync('artifacts/feature-validation/selected-wireguard-tunnel.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));}
})().catch(error=>{console.error(error.message);process.exitCode=1});
