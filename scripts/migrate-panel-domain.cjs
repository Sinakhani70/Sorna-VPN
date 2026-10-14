const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^[a-z0-9][a-z0-9.-]{1,250}[a-z0-9]$/.test(input.domain||''))throw Error('Valid destination domain required');
 const connection=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
 try{
  const source=`import json,sys,socket,pathlib,uuid,copy,re
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p
d=json.load(sys.stdin);new=d['domain'];settings=p.load('settings.json');old=settings['domain']
addresses={item[4][0] for item in socket.getaddrinfo(new,None)}
if addresses!={settings['host']}:raise ValueError('Destination DNS differs from server IP')
prior_certificate=pathlib.Path('/etc/letsencrypt/live')/old/'fullchain.pem'
aliases=re.findall(r'DNS:([A-Za-z0-9.-]+)',p.command(['openssl','x509','-in',str(prior_certificate),'-noout','-ext','subjectAltName']))
names=list(dict.fromkeys([new,old]+aliases))
arguments=['certbot','certonly','--webroot','-w','/var/www/html','--cert-name',new]
for hostname in names:arguments+=['-d',hostname]
p.command(arguments+['--non-interactive','--agree-tos','--register-unsafely-without-email','--key-type','rsa','--rsa-key-size','2048','--expand','--keep-until-expiring'],timeout=300)
certificate=pathlib.Path('/etc/letsencrypt/live')/new/'fullchain.pem'
for hostname in names:
 if 'does match' not in p.command(['openssl','x509','-in',str(certificate),'-noout','-checkhost',hostname]):raise ValueError('Issued certificate identity mismatch')
p.command(['openssl','x509','-in',str(certificate),'-noout','-checkend','86400'])
with p.locked_state():
 if p.load('settings.json')['domain']!=old:raise ValueError('Domain changed during certificate issuance')
 p.collect_client_usage(p.load('clients.json',[]))
 paths=[p.ROOT/'settings.json',p.ROOT/'xray.json',p.ROOT/'stunnel.conf',pathlib.Path('/etc/nginx/conf.d/sorna.conf')]
 previous={str(path):path.read_text() for path in paths if path.exists()}
 backup=p.ROOT/'backups'/('domain-migration-'+uuid.uuid4().hex+'.json');backup.parent.mkdir(mode=0o700,exist_ok=True)
 p.atomic_private_text(backup,json.dumps(previous))
 units=['nginx']+(['sorna-xray'] if any(x.startswith(('vless','trojan')) for x in settings['selectedProtocolIds']) else [])+(['sorna-stunnel'] if 'ssh-tls' in settings['selectedProtocolIds'] else [])
 try:
  updated=copy.deepcopy(settings);updated['domain']=new
  p.save('settings.json',updated)
  for path in paths[1:]:
   if not path.exists():continue
   changed=previous[str(path)].replace(old,new)
   if path.name=='sorna.conf':changed=changed.replace('server_name '+new+';','server_name '+new+' '+old+';')
   p.atomic_private_text(path,changed)
  p.command(['nginx','-t'])
  if 'sorna-xray' in units:p.command(['/usr/local/bin/xray','run','-test','-config',str(p.ROOT/'xray.json')])
  for unit in units:p.command(['systemctl','reload-or-restart',unit]);p.command(['systemctl','is-active','--quiet',unit])
  p.audit('Panel domain migrated to '+new+' with previous certificate identity retained')
 except Exception:
  for name,value in previous.items():p.atomic_private_text(pathlib.Path(name),value)
  for unit in units:p.command(['systemctl','reload-or-restart',unit])
  raise
 print(json.dumps({'domain':new,'previousDomain':old,'certificateValidForBoth':True,'services':p.service_health(updated),'backupCreated':True}))
`;
  const result=JSON.parse(await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify({domain:input.domain}),()=>{},360000));
  const report={checkedAt:new Date().toISOString(),...result};
  fs.writeFileSync('artifacts/feature-validation/panel-domain-migration.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }finally{connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
