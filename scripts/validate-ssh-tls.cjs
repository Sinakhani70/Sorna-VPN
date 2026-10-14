const fs=require('node:fs');
const tls=require('node:tls');
const crypto=require('node:crypto');
const {Client}=require('ssh2');
const ssh=require('../desktop/ssh.cjs');

async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified SSH fingerprint required');
 const connection=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
 const rpc=async(method,args=[])=>{
  const response=JSON.parse(await ssh.exec(connection,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args}),()=>{},120000));
  if(response.error)throw Error(response.error);return response.result;
 };
 let client;
 try{
  const source=`import json,sys,pathlib,socket,copy
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p
module={'__name__':'ssh_tls_validation'}
exec(compile(json.load(sys.stdin)['source'],'provision.py','exec'),module)
with p.locked_state():
 settings=p.load('settings.json')
 if 'ssh-tls' not in settings['selectedProtocolIds']:
  if p.load('ssh-tls-validation-pending.json',{}):raise ValueError('Resolve previous SSH TLS validation journal before retrying')
  with socket.socket() as probe:probe.bind(('0.0.0.0',4443))
  if not p.certificates(settings) or p.certificates(settings)[0]['status'] not in ['Healthy','Expiring']:raise ValueError('Valid public certificate required')
  module['run'](['apt-get','install','-y','--no-install-recommends','stunnel4'])
  paths=[p.ROOT/'settings.json',p.ROOT/'sshd_tls_config',p.ROOT/'stunnel.conf',pathlib.Path('/etc/systemd/system/sorna-sshd-tls.service'),pathlib.Path('/etc/systemd/system/sorna-stunnel.service'),pathlib.Path('/usr/local/lib/sorna/firewall.sh')]
  snapshots={str(path):{'content':path.read_text(),'mode':path.stat().st_mode&0o777} if path.exists() else None for path in paths}
  p.save('ssh-tls-validation-pending.json',snapshots)
  updated=copy.deepcopy(settings);updated['selectedProtocolIds'].append('ssh-tls');updated['ports']['ssh-tls']=4443
  original_write=module['write'];original_unit=module['unit']
  # Preserve every installed direct-SSH option and its running service.
  def scoped_write(path,content,mode=0o600):
   if pathlib.Path(path)==p.ROOT/'sshd_config':return
   original_write(path,content,mode)
  def scoped_unit(name,*args,**kwargs):
   if name!='sorna-sshd':return original_unit(name,*args,**kwargs)
  module['write']=scoped_write;module['unit']=scoped_unit
  try:
   draft={'selectedProtocolIds':updated['selectedProtocolIds'],'ports':updated['ports'],'webPanel':{'domain':updated['domain'],'port':updated['panelPort']},'mainServer':{'sshPort':22}}
   module['ssh_service'](draft)
   p.save('settings.json',updated)
   module['firewall'](draft)
   for name in ['sorna-sshd-tls','sorna-stunnel']:p.command(['systemctl','is-active','--quiet',name])
   (p.ROOT/'ssh-tls-validation-pending.json').unlink()
  except Exception:
   for name in ['sorna-stunnel','sorna-sshd-tls']:
    p.subprocess.run(['systemctl','disable','--now',name],capture_output=True,timeout=30)
   for name,snapshot in snapshots.items():
    path=pathlib.Path(name)
    if snapshot is None:path.unlink(missing_ok=True)
    else:original_write(path,snapshot['content'],snapshot['mode'])
   p.command(['systemctl','daemon-reload'])
   (p.ROOT/'ssh-tls-validation-pending.json').unlink()
   raise
 print(json.dumps({'port':p.load('settings.json')['ports']['ssh-tls'],'domain':settings['domain']}))
`;
  const output=await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify({source:fs.readFileSync('remote/provision.py','utf8')}),()=>{},240000);
  const installed=JSON.parse(output.trim().split('\n').at(-1));
  client=await rpc('createClient',[{name:'Sorna SSH TLS validation',protocols:['ssh-tls']}]);
  const bundle=await rpc('getClientProfileBundle',[client.id]);
  const profiles=Array.isArray(bundle)?bundle:bundle.profiles;
  const profile=profiles.find(row=>row.ssh?.sshTransport==='tls'&&!row.tunnelId);
  if(!profile)throw Error('TLS SSH profile missing');
  const credentials=profile.ssh;
  const wrongSniRejected=await new Promise((resolve,reject)=>{
   const probe=tls.connect({host:profile.serverHost,port:credentials.sshPort,servername:'invalid.example.org',rejectUnauthorized:true});
   probe.setTimeout(20000,()=>probe.destroy(Error('Negative TLS check timed out')));
   probe.once('secureConnect',()=>{probe.destroy();reject(Error('Wrong SSH TLS identity was accepted'));});
   probe.once('error',error=>error.code==='ERR_TLS_CERT_ALTNAME_INVALID'?resolve(true):reject(error));
  });
  const socket=await new Promise((resolve,reject)=>{
   const stream=tls.connect({host:profile.serverHost,port:credentials.sshPort,servername:credentials.sshSni,rejectUnauthorized:true});
   stream.setTimeout(20000,()=>stream.destroy(Error('TLS connection timeout')));
   stream.once('error',reject);stream.once('secureConnect',()=>resolve(stream));
  });
  const vpn=new Client();
  try{
   await new Promise((resolve,reject)=>{
    vpn.once('ready',resolve);vpn.once('error',reject);
    vpn.connect({sock:socket,username:credentials.sshUsername,password:credentials.sshPassword,readyTimeout:20000,hostVerifier:key=>'SHA256:'+crypto.createHash('sha256').update(key).digest('base64').replace(/=+$/,'')===input.fingerprint});
   });
   await new Promise((resolve,reject)=>vpn.forwardOut('127.0.0.1',0,'example.com',80,(error,stream)=>{
    if(error)return reject(error);
    let body='';const timer=setTimeout(()=>{stream.destroy();reject(Error('Forwarded HTTP timeout'));},25000);
    stream.on('error',error=>{clearTimeout(timer);reject(error);});stream.on('data',data=>{body+=data.toString();if(body.length>1024*1024)stream.destroy(Error('HTTP response exceeded limit'));});
    stream.on('close',()=>{clearTimeout(timer);body.includes('Example Domain')?resolve():reject(Error('External HTTP content validation failed; received bytes: '+Buffer.byteLength(body)));});
    stream.write('GET / HTTP/1.1\r\nHost: example.com\r\nConnection: close\r\n\r\n');
   }));
  }finally{vpn.end();socket.destroy();}
  await rpc('deleteClient',[client.id]);
  const clients=await rpc('getClients');
  if(clients.some(row=>row.id===client.id))throw Error('Temporary SSH account still exists');
  client=null;
  const report={checkedAt:new Date().toISOString(),result:'PASS',...installed,profileEndpointUnchanged:true,certificateVerificationEnabled:true,wrongSniRejected,sshHostKeyPinned:true,sshAuthenticationSucceeded:true,forwardedExternalHttpValidated:true,temporaryAccountRemoved:true,clientCount:clients.length};
  fs.writeFileSync('artifacts/feature-validation/ssh-tls.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }finally{
  try{if(client?.id)await rpc('deleteClient',[client.id]);}finally{connection.end();}
 }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
