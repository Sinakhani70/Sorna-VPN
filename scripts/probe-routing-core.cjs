const fs=require('fs'),ssh=require('../desktop/ssh.cjs');
const source=`import json,subprocess,os
p=json.load(open('/etc/sorna/xray.json'))
for strategy in ['random','roundRobin','leastPing','leastLoad']:
 p['routing']['balancers']=[{'tag':'smoke','selector':['direct'],'strategy':{'type':strategy}}]
 r=subprocess.run(['/usr/local/bin/xray','run','-test','-config','stdin:'],input=json.dumps(p),text=True,capture_output=True,env={**os.environ,'XRAY_LOCATION_ASSET':'/etc/sorna'})
 print(json.dumps({'strategy':strategy,'code':r.returncode,'diagnostic':(r.stdout+r.stderr)[-1200:]}))
`;
(async()=>{const input=JSON.parse(fs.readFileSync(0,'utf8'));const c=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);try{console.log(await ssh.exec(c,'python3 -c "import base64;exec(base64.b64decode(\''+Buffer.from(source).toString('base64')+'\'))"'));}finally{c.end();}})().catch(e=>{console.error(e.message);process.exitCode=1});
