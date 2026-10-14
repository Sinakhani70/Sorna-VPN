const fs=require('node:fs');
const path=require('node:path');
const ssh=require('../desktop/ssh.cjs');

async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified SSH fingerprint required');
  const assets={};
  function walk(dir){
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      const file=path.join(dir,entry.name);
      if(entry.isSymbolicLink())throw Error('Symlink in web build');
      if(entry.isDirectory())walk(file);
      else assets[path.relative('dist',file).split(path.sep).join('/')]=fs.readFileSync(file).toString('base64');
    }
  }
  walk('dist');
  if(input.action!==undefined&&!['deploy','inspect-processes','cancel-stalled-upload','inspect-agent-upload','cancel-agent-upload'].includes(input.action))throw Error('Unsupported deployment action');
  const inspection=['inspect-processes','cancel-stalled-upload','inspect-agent-upload','cancel-agent-upload'].includes(input.action);
  const cancellation=['cancel-stalled-upload','cancel-agent-upload'].includes(input.action);
  const agentUpload=['inspect-agent-upload','cancel-agent-upload'].includes(input.action);
  if(cancellation&&(!Number.isSafeInteger(input.pid)||input.pid<=1||!/^[a-f0-9]{64}$/.test(input.sourceHash||'')))throw Error('Exact deployment identity required');
  const code=inspection?`import pathlib,os,json,re,base64,hashlib,signal
active=[]
for entry in pathlib.Path('/proc').iterdir():
 if not entry.name.isdigit() or int(entry.name)==os.getpid():continue
 try:
  args=(entry/'cmdline').read_bytes().split(b'\\0')
  if not args or not pathlib.Path(args[0].decode()).name.startswith('python'):continue
  if b'-c' not in args:continue
  source=args[args.index(b'-c')+1].decode()
  match=re.search(r"base64.b64decode\\('([^']+)'\\)",source)
  if match:source=base64.b64decode(match.group(1)).decode()
  if ${agentUpload?`source.startswith('"""Recoverable, fixed-module update of an already installed Sorna agent.') and 'source=sys.stdin.buffer.read(4194305)' in source`:`'/var/www/sorna' in source and 'decoded={}' in source and 'def activate(name,data)' in source`}:
   stat=(entry/'stat').read_text().split();elapsed=float(pathlib.Path('/proc/uptime').read_text().split()[0])-int(stat[21])/os.sysconf('SC_CLK_TCK')
   active.append({'pid':int(entry.name),'state':stat[2],'parentPid':int(stat[3]),'elapsedSeconds':round(elapsed),'sourceHash':hashlib.sha256(source.encode()).hexdigest(),'waitChannel':(entry/'wchan').read_text().strip(),'stdinTarget':os.readlink(entry/'fd/0')})
 except (OSError,ValueError,IndexError,UnicodeError):continue
if ${cancellation?'True':'False'}:
 matches=[item for item in active if item['pid']==${Number.isSafeInteger(input.pid)?input.pid:0} and item['sourceHash']==${JSON.stringify(input.sourceHash||'')} and item['waitChannel']=='pipe_read' and item['elapsedSeconds']>120]
 if len(matches)!=1:raise ValueError('Stalled upload identity not confirmed; no signal sent')
 os.kill(matches[0]['pid'],signal.SIGTERM)
 print(json.dumps({'terminatedStalledUpload':matches[0]['pid']}))
else:print(json.dumps({'activeDeploymentPids':active}))
`:`import json,sys,pathlib,base64,uuid,os,hashlib
assets=json.loads(sys.stdin.readline())
root=pathlib.Path('/var/www/sorna')
if not pathlib.Path('/etc/sorna/settings.json').is_file():raise ValueError('Sorna installation required')
if root.is_symlink() or not root.is_dir():raise ValueError('Installed web directory required')
if not isinstance(assets,dict) or 'index.html' not in assets:raise ValueError('Complete web build required')
decoded={}
for name in assets:
 rel=pathlib.PurePosixPath(name)
 if rel.is_absolute() or '..' in rel.parts:raise ValueError('Invalid path')
 target=root/str(rel)
 if any(part.is_symlink() for part in [target,*target.parents]):raise ValueError('Symlink in web target')
 decoded[name]=base64.b64decode(assets[name],validate=True)
backup=pathlib.Path('/root/sorna vpn/backups')/('web-'+uuid.uuid4().hex)
backup.mkdir(mode=0o700,parents=True)
previous={name:(root/name).read_bytes() if (root/name).is_file() else None for name in decoded}
for name,data in previous.items():
 if data is not None:
  saved=backup/name;saved.parent.mkdir(mode=0o700,parents=True,exist_ok=True);saved.write_bytes(data);saved.chmod(0o600)
def activate(name,data):
 target=root/name;target.parent.mkdir(parents=True,exist_ok=True)
 temp=target.with_name(target.name+'.deploy-tmp')
 with temp.open('wb') as handle:
  os.fchmod(handle.fileno(),0o644);handle.write(data);handle.flush();os.fsync(handle.fileno())
 temp.replace(target)
try:
 for name in sorted(decoded,key=lambda n:n=='index.html'):activate(name,decoded[name])
 for name,data in decoded.items():
  if (root/name).read_bytes()!=data:raise ValueError('Web asset readback mismatch')
except Exception:
 for name,data in previous.items():
  if data is None:(root/name).unlink(missing_ok=True)
  else:activate(name,data)
 raise
print(json.dumps({'status':'WEB_ASSETS_UPDATED','backup':str(backup),'files':len(decoded),'indexSha256':hashlib.sha256(decoded['index.html']).hexdigest()}))
`;
  let conn,jump;
  try{
    if(input.jump){
      if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.jump.fingerprint||''))throw Error('Verified jump host fingerprint required');
      jump=await ssh.connect(input.jump.target,(_,fingerprint)=>fingerprint===input.jump.fingerprint);
      const socket=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,input.target.ip,input.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
      conn=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint,socket);
    }else conn=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
    const prefix=input.target.sshUsername==='root'?'':'sudo -n ';
    const encoded=Buffer.from(code).toString('base64');
    console.log(await ssh.exec(conn,`${prefix}python3 -c "import base64;exec(base64.b64decode('${encoded}'))"`,inspection?'':JSON.stringify(assets)+'\n',()=>{},120000));
  }finally{conn?.end();jump?.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
