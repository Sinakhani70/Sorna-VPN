const fs=require('fs'),ssh=require('../desktop/ssh.cjs');
const source=`import sys,json,subprocess
sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p
r=subprocess.run(['journalctl','-u','sorna-xray','--no-pager','-n','40'],capture_output=True,text=True,timeout=20);print(r.stdout)
for args in [['systemctl','show','sorna-xray','-p','Result','-p','ActiveState','-p','SubState'],['systemctl','reset-failed','sorna-xray']]:
 r=subprocess.run(args,capture_output=True,text=True,timeout=20);print(r.stdout.strip())
p.recover_wireguard_state()
p.command(['/usr/local/bin/xray','run','-test','-config',str(p.ROOT/'xray.json')])
p.command(['systemctl','restart','sorna-xray']);p.command(['systemctl','is-active','--quiet','sorna-xray'])
print('RECOVERED_HEALTHY')
`;
(async()=>{const input=JSON.parse(fs.readFileSync(0,'utf8'));const c=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);try{console.log(await ssh.exec(c,'python3 -c "import base64;exec(base64.b64decode(\''+Buffer.from(source).toString('base64')+'\'))"'));}finally{c.end();}})().catch(e=>{console.error(e.message);process.exitCode=1});
