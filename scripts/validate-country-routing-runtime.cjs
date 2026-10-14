const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified SSH identity required');
 const expected=crypto.createHash('sha256').update(fs.readFileSync('remote/control_plane.py')).digest('hex');
 const testSource=fs.readFileSync('tests/country-routing-server-smoke.py','utf8');
 const code=`import sys,json,hashlib,pathlib
sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p
d=json.loads(sys.stdin.readline())
if hashlib.sha256(pathlib.Path(p.__file__).read_bytes()).hexdigest()!=d['expected']:raise ValueError('Installed control plane differs from candidate source')
scope={'__name__':'country_runtime_smoke'};exec(compile(d['testSource'],'country-routing-server-smoke.py','exec'),scope)
print(json.dumps(scope['main'](p)))
`;
 const c=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint);
 try{
  const result=JSON.parse(await ssh.exec(c,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(code).toString('base64')}'))"`,JSON.stringify({expected,testSource})+'\n',()=>{},180000));
  const key=crypto.createHash('sha256').update(input.target.ip).digest('hex').slice(0,12);
  fs.writeFileSync(`artifacts/feature-validation/country-routing-runtime-${key}.json`,JSON.stringify({checkedAt:new Date().toISOString(),host:input.target.ip,sourceHash:expected,...result},null,2));console.log(JSON.stringify(result));
 }finally{c.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
