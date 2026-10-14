const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified SSH fingerprint required');
 const connection=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
 const rpc=async(method,args=[])=>{
  const response=JSON.parse(await ssh.exec(connection,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args}),()=>{},120000));
  if(response.error)throw Error(response.error);return response.result;
 };
 let client,report;
 try{
  const source=`import copy,json,pathlib,socket,sys
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as plane
module={'__name__':'tls_validation_provision'}
exec(compile(json.load(sys.stdin)['source'],'provision.py','exec'),module)
with plane.locked_state():
 plane.recover_wireguard_state()
 settings=plane.load('settings.json')
 cert=plane.certificates(settings)
 if not cert or cert[0]['status'] not in ['Healthy','Expiring']:raise ValueError('A valid installed TLS certificate is required')
 original={name:plane.load(name) for name in ['xray.json','disabled-inbounds.json','settings.json']}
 cfg=copy.deepcopy(original['xray.json']);updated=copy.deepcopy(settings)
 additions={'vless-ws-tls':8443,'trojan-tls':2053}
 existing={row['tag']:row for row in cfg['inbounds']+(original['disabled-inbounds.json'] or [])}
 wanted={protocol:port for protocol,port in additions.items() if protocol not in existing}
 for protocol,port in wanted.items():
  with socket.socket() as probe:probe.bind(('0.0.0.0',port))
 if wanted:
  generated=module['xray_config']({'selectedProtocolIds':list(wanted),'ports':wanted,'webPanel':{'domain':settings['domain']}})
  cfg['inbounds'].extend(generated['inbounds'])
  updated['ports'].update(wanted)
  updated['selectedProtocolIds']=list(dict.fromkeys(updated['selectedProtocolIds']+list(wanted)))
  replacement={'xray.json':cfg,'disabled-inbounds.json':original['disabled-inbounds.json'],'settings.json':updated}
  candidate=plane.ROOT/'tls-protocol-candidate.json'
  try:
   plane.save(candidate.name,cfg)
   plane.command(['/usr/local/bin/xray','run','-test','-config',str(candidate)])
   record={'phase':'prepared','old':original,'new':replacement};plane.save('xray-inbound-change.json',record)
   try:
    for name,value in replacement.items():
     if value is not None:plane.save(name,value)
    plane.command(['systemctl','restart','sorna-xray']);plane.command(['systemctl','is-active','--quiet','sorna-xray'])
    module['firewall']({'ports':updated['ports'],'webPanel':{'port':updated['panelPort']}})
    plane.save('xray-inbound-change.json',dict(record,phase='committed'))
    (plane.ROOT/'xray-inbound-change.json').unlink()
   except Exception:
    plane.recover_xray_inbound_change()
    module['firewall']({'ports':settings['ports'],'webPanel':{'port':settings['panelPort']}})
    raise
  finally:candidate.unlink(missing_ok=True)
 for protocol in additions:
  row=next(row for row in plane.load('xray.json')['inbounds'] if row['tag']==protocol)
  if row['streamSettings']['security']!='tls':raise ValueError('Installed protocol does not use TLS')
 print(json.dumps({'installed':list(additions),'domain':settings['domain']}))
`;
  const output=await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify({source:fs.readFileSync('remote/provision.py','utf8')}),()=>{},180000);
  // Provisioning events precede the final structured result.
  const installed=JSON.parse(output.trim().split('\n').at(-1));
  client=await rpc('createClient',[{name:'Sorna TLS validation',protocols:['vless-ws-tls','trojan-tls']}]);
  if(!client?.id)throw Error('TLS validation account was not created');
  const checks=[];
  // Existing listeners need the same live checks as newly installed ones.
  for(const protocol of ['vless-ws-tls','trojan-tls'])for(const rejectWrongSni of [false,true]){
   const result=spawnSync(process.execPath,['scripts/live-xray-tls-test.cjs'],{input:JSON.stringify({...input,clientId:client.id,protocol,rejectWrongSni}),encoding:'utf8',timeout:90000,windowsHide:true});
   if(result.status!==0)throw Error(result.stderr.trim()||'TLS client test failed');
   checks.push(JSON.parse(result.stdout));
  }
  report={checkedAt:new Date().toISOString(),...installed,checks};
 }finally{
  try{
   if(client?.id)await rpc('deleteClient',[client.id]);
   if(report){
    const clients=await rpc('getClients');
    const inbounds=(await rpc('getXrayInbounds')).map(row=>({id:row.config.tag,port:row.config.port,enabled:row.enabled,running:row.running,transport:row.config.streamSettings?.network}));
    if(clients.some(row=>row.id===client.id))throw Error('Temporary TLS account was not removed');
    if(!['vless-ws-tls','trojan-tls'].every(id=>inbounds.some(row=>row.id===id&&row.enabled&&row.running)))throw Error('TLS listener not active after validation');
    report.finalState={temporaryAccountRemoved:true,clientCount:clients.length,inbounds};
    fs.writeFileSync('artifacts/feature-validation/tls-protocols.json',JSON.stringify(report,null,2));
    console.log(JSON.stringify(report,null,2));
   }
  }
  finally{connection.end();}
 }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
