const fs=require('node:fs'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host fingerprint required');
 input.target=require('../desktop/validation.cjs').target.parse(input.target);
 const reportFile='artifacts/feature-validation/panel-proxy-'+input.target.ip.replace(/[^A-Za-z0-9_-]/g,'-')+'.json';
 const attempt={startedAt:new Date().toISOString(),host:input.target.ip,result:'RUNNING'};
 const save=value=>fs.writeFileSync(reportFile,JSON.stringify({...attempt,...value},null,2));save({});
 const code=fs.readFileSync('scripts/panel-proxy-upgrade.py','utf8')+`
import fcntl,json,os,pathlib,subprocess,uuid,hashlib
target=pathlib.Path('/etc/nginx/conf.d/sorna.conf')
if target.is_symlink() or not target.is_file() or not pathlib.Path('/etc/sorna/settings.json').is_file():raise ValueError('Owned Sorna configuration required')
with open('/etc/sorna/panel-proxy-deploy.lock','a+b') as lock:
 os.fchmod(lock.fileno(),0o600);fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
 old=target.read_bytes();new=upgraded_panel_proxy(old.decode()).encode()
 subprocess.run(['nginx','-t'],check=True,capture_output=True,timeout=20)
 candidate=target.with_suffix('.conf.proxy-next')
 if candidate.exists() or candidate.is_symlink():raise ValueError('Inspect pending proxy candidate before retrying')
 def activate(value):
  with candidate.open('xb') as handle:
   os.fchmod(handle.fileno(),0o644);handle.write(value);handle.flush();os.fsync(handle.fileno())
  os.replace(candidate,target)
  if target.read_bytes()!=value:raise RuntimeError('Proxy readback mismatch')
  subprocess.run(['nginx','-t'],check=True,capture_output=True,timeout=20)
  subprocess.run(['systemctl','reload','nginx'],check=True,capture_output=True,timeout=30)
  subprocess.run(['systemctl','is-active','--quiet','nginx'],check=True,timeout=10)
 if new!=old:
  backup=pathlib.Path('/root/sorna vpn/backups')/('proxy-'+uuid.uuid4().hex);backup.mkdir(mode=0o700,parents=True)
  saved=backup/'sorna.conf';saved.write_bytes(old);saved.chmod(0o600)
  try:activate(new)
  except Exception:
   candidate.unlink(missing_ok=True);activate(old);raise
 print(json.dumps({'result':'PASS','changed':new!=old,'proxySha256':hashlib.sha256(target.read_bytes()).hexdigest(),'clientAddressOverwritten':True}))
`;
 let connection,jump;
 try{
  if(input.jump){
   if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.jump.fingerprint||''))throw Error('Verified jump fingerprint required');
   jump=await ssh.connect(input.jump.target,(_,fp)=>fp===input.jump.fingerprint);
   const socket=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,value)=>error?reject(error):resolve(value)));
   connection=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint,socket);
  }else connection=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
  const output=await ssh.exec(connection,`${input.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${Buffer.from(code).toString('base64')}'))"`,'',()=>{},90000);
  const report={checkedAt:new Date().toISOString(),host:input.target.ip,...JSON.parse(output.trim())};
  save({...report,completedAt:new Date().toISOString()});console.log(JSON.stringify(report));
 }catch(error){save({result:'FAIL',completedAt:new Date().toISOString(),error:error.message});throw error;}
 finally{connection?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
