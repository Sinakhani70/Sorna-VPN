const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));let conn;
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified fingerprint required');
 try{
  conn=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
  const source=fs.readFileSync('remote/provision.py','utf8');
  const inspect=process.argv.includes('--inspect');
  const code=inspect?`import pathlib,json
rows=[]
readers=[]
for p in pathlib.Path('/proc').iterdir():
 if not p.name.isdigit():continue
 try:
  command=(p/'cmdline').read_bytes()
  if command.startswith(b'/tmp/sorna-hysteria-health-'):rows.append(int(p.name))
  if command.startswith(b'python3\\x00-c\\x00') and b'exec(base64.b64decode(' in command:
   readers.append({'pid':int(p.name),'wait':(p/'wchan').read_text().strip(),'residentPages':int((p/'statm').read_text().split()[1])})
 except OSError:pass
print(json.dumps({'processes':rows,'readers':readers,'folders':[str(p) for p in pathlib.Path('/tmp').glob('sorna-hysteria-health-*')]}))
`:fs.readFileSync('tests/hysteria-health-server.py','utf8');
  let binary;
  const artifact='artifacts/dependencies/hysteria-linux-amd64';
  if(!inspect&&fs.existsSync(artifact)){
   const bytes=fs.readFileSync(artifact);
   if(crypto.createHash('sha256').update(bytes).digest('hex')!=='907ba8c9693edb104b20582681fb7dc15639d5b64a9cbb616a7b539190a86691')throw Error('Local Hysteria checksum mismatch');
   binary=require('node:zlib').gzipSync(bytes,{level:9}).toString('base64');
  }
  const output=await ssh.exec(conn,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(code).toString('base64')}'))"`,JSON.stringify({provisionSource:source,...(binary?{gzipBinary:binary}:{})}),()=>{},600000);
  if(inspect){console.log(output);return;}
  const report={checkedAt:new Date().toISOString(),host:input.target.ip,provisionSha256:crypto.createHash('sha256').update(source).digest('hex'),...JSON.parse(output)};
  fs.mkdirSync('artifacts/feature-validation',{recursive:true});fs.writeFileSync('artifacts/feature-validation/hysteria-health.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{conn?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
