const {labProfile}=require('./validation-lab-profile.cjs');
const fs=require('node:fs'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const d=JSON.parse(fs.readFileSync(0,'utf8'));const profile=labProfile(d.labProfile);let connection,jump;
 if(!['start','resume','stop','status','inspect-guest','inspect-services','inspect-recovery','inspect-certificate','validate-inventory-ssh'].includes(d.action))throw Error('Unsupported lab action');
 for(const pin of [d.fingerprint,d.jump?.fingerprint].filter(Boolean))if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin))throw Error('Verified host fingerprint required');
 if(!d.fingerprint||d.jump&&!d.jump.fingerprint)throw Error('Host identity required');
 try{
  if(d.jump){
   jump=await ssh.connect(d.jump.target,(_,fp)=>fp===d.jump.fingerprint);
   const socket=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,d.target.ip,d.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
   connection=await ssh.connect(d.target,(_,fp)=>fp===d.fingerprint,socket);
  }else connection=await ssh.connect(d.target,(_,fp)=>fp===d.fingerprint);
  const code=`import json,pathlib,subprocess,sys,time
d=json.load(sys.stdin);root=pathlib.Path(d['profile']['root']);unit=d['profile']['unit'];ssh_port=str(d['profile']['sshPort'])
if root.is_symlink() or root.parent.is_symlink():raise ValueError('Unsafe validation workspace')
if d['action']=='start':
 result=subprocess.run(['systemctl','show',unit+'-setup','-p','LoadState','--value'],capture_output=True,text=True)
 if result.stdout.strip()!='not-found':raise ValueError('Existing validation setup unit must be inspected; refusing duplicate start')
 root.mkdir(mode=0o700,parents=True,exist_ok=True);root.chmod(0o700)
 script=root/'setup.py'
 if script.is_symlink():raise ValueError('Unsafe lab script')
 script.write_text(d['source']);script.chmod(0o700)
 subprocess.run(['systemd-run','--unit='+unit+'-setup','--property=RuntimeMaxSec=3600','env','SORNA_VALIDATION_PROFILE='+d['profile']['name'],'python3',str(script)],check=True,capture_output=True)
state=json.loads((root/'state.json').read_text()) if (root/'state.json').is_file() else {'phase':'pending'}
if d['action']=='stop':
 status=subprocess.run(['systemctl','show',unit,'-p','LoadState','--value'],capture_output=True,text=True,check=True).stdout.strip()
 if status!='loaded' or not (root/'guest.qcow2').is_file():raise ValueError('Existing validation unit and guest disk required; no other service will be stopped')
 subprocess.run(['systemctl','stop',unit],check=True,capture_output=True,timeout=60)
 state.update(phase='guest-stopped',stoppedAt=time.time())
 temporary=root/'state.next';temporary.write_text(json.dumps(state));temporary.chmod(0o600);temporary.replace(root/'state.json')
if d['action']=='resume':
 unit_status=subprocess.run(['systemctl','show',unit,'-p','LoadState','-p','ActiveState'],capture_output=True,text=True,check=True).stdout
 if 'LoadState=loaded' not in unit_status or not (root/'guest.qcow2').is_file():raise ValueError('Existing guest disk and unit required; refusing to recreate a guest')
 if 'ActiveState=active' not in unit_status and 'ActiveState=activating' not in unit_status:
  subprocess.run(['systemctl','start',unit],check=True,capture_output=True,timeout=30)
  state.update(phase='guest-booting',resumedAt=time.time())
  temporary=root/'state.next';temporary.write_text(json.dumps(state));temporary.chmod(0o600);temporary.replace(root/'state.json')
console=root/'console.log'
if console.is_file():
 with console.open('rb') as handle:
  handle.seek(max(0,console.stat().st_size-16000));lines=handle.read().decode(errors='replace').splitlines()
 state['bootMessages']=[line for line in lines if any(word in line for word in ['Started','Failed','FAILED','login:','ssh.service','finished at','cloud-init','Reached target','Network','start job'])][-12:]
for name in [unit+'-setup',unit]:
 state[name]=subprocess.run(['systemctl','show',name,'-p','LoadState','-p','ActiveState','-p','SubState','-p','Result','-p','ExecMainStatus'],capture_output=True,text=True).stdout
if (root/'host-key.pub').is_file():
 scan=subprocess.run(['ssh-keyscan','-T','3','-p',ssh_port,'-t','ed25519','127.0.0.1'],capture_output=True,text=True,timeout=5)
 rows=[line.split() for line in scan.stdout.splitlines() if not line.startswith('#')]
 expected=(root/'host-key.pub').read_text().split()[:2]
 state['guestSshReady']=any(row[1:3]==expected for row in rows)
 if d['action'] in ['inspect-guest','inspect-services','inspect-recovery','inspect-certificate','validate-inventory-ssh']:
  known=root/'known_hosts';known.write_text('[127.0.0.1]:'+ssh_port+' '+' '.join(expected)+chr(10));known.chmod(0o600)
  try:
   command='id -u; tail -n 3 "/root/sorna vpn/update.log" "/root/sorna vpn/upgrade.log"; ps -C apt-get,dpkg -o pid,ppid,etime,stat,pcpu,wchan:18,comm --no-headers'
   if d['action'] in ['inspect-guest','validate-inventory-ssh']:
    import base64
    command='python3 -c '+chr(34)+"import base64;exec(base64.b64decode('"+base64.b64encode(d['inspectionSource'].encode()).decode()+"'))"+chr(34)
   if d['action']=='inspect-services':command='systemctl show wg-quick@sorna0 sorna-state-recovery sorna-xray sorna-agent -p Id -p ActiveState -p SubState -p Result -p ExecMainStatus; ip link show sorna0; uname -r; sha256sum /usr/local/lib/sorna/control_plane.py /usr/local/lib/sorna/provision.py'
   if d['action']=='inspect-certificate':command='ps -C update-ca-certificates,run-parts,openssl -o pid,ppid,etime,stat,comm --no-headers; openssl x509 -in /usr/local/share/ca-certificates/sorna-disposable-validation.crt -noout -subject -fingerprint -sha256; test ! -e /etc/sorna/installation.json'
   if d['action']=='inspect-recovery':
    probe="import sys,json,subprocess;sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p;records=p.load('client-creations.json',{});print(json.dumps({'clients':[{'id':x.get('id'),'name':x.get('name')} for x in p.load('clients.json',[])],'pending':[{'id':k,'coordinator':v.get('coordinator'),'name':v.get('client',{}).get('name'),'sshUserExists':subprocess.run(['getent','passwd',v.get('client',{}).get('sshUsername','__absent__')],capture_output=True).returncode==0} for k,v in records.items()]}));r=subprocess.run(['wg-quick','strip','sorna0'],capture_output=True,text=True);print(json.dumps({'stripCode':r.returncode,'stripError':r.stderr,'configBytes':len(r.stdout)}))"
    probe+=";import hashlib,pathlib;fixture=p.load('custom-registry-smoke.json',{});module=pathlib.Path('/usr/local/lib/sorna/control_plane.py');print(json.dumps({'fixturePending':bool(fixture),'xrayChangePending':bool(p.load('xray-inbound-change.json',{})),'customRegistry':list(p.load('settings.json',{}).get('customXrayInbounds',{})),'moduleSha256':hashlib.sha256(module.read_bytes()).hexdigest(),'normalizedModuleSha256':hashlib.sha256(module.read_text().encode()).hexdigest(),'savedModuleSha256':hashlib.sha256(fixture.get('oldModule','').encode()).hexdigest(),'agent':subprocess.run(['systemctl','is-active','sorna-agent'],capture_output=True,text=True).stdout.strip()}))"
    import base64
    command='python3 -c '+chr(34)+"import base64;exec(base64.b64decode('"+base64.b64encode(probe.encode()).decode()+"'))"+chr(34)
   login=subprocess.run(['ssh','-i',str(root/'client-key'),'-p',ssh_port,'-o','BatchMode=yes','-o','ConnectTimeout=20','-o','StrictHostKeyChecking=yes','-o','UserKnownHostsFile='+chr(34)+str(known)+chr(34),'root@127.0.0.1',command],capture_output=True,text=True,timeout=180 if d['action']=='validate-inventory-ssh' else 60)
   limit=12000 if d['action'] in ['inspect-guest','validate-inventory-ssh'] else 1500
   state['guestInspection']=login.stdout[-limit:]
   state['guestInspectionTruncated']=len(login.stdout)>limit
   if login.returncode:state['guestLoginError']=login.stderr[-500:]
  except subprocess.TimeoutExpired:state['guestInspection']='Guest observation timed out; existing installation was not restarted'
print(json.dumps(state))
`;
  const inspectionFile=d.action==='validate-inventory-ssh'?'tests/inventory-ssh-guest-smoke.py':'tests/inspect-installation-processes.py';
  const output=await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(code).toString('base64')}'))"`,JSON.stringify({action:d.action,profile,...(['inspect-guest','validate-inventory-ssh'].includes(d.action)?{inspectionSource:fs.readFileSync(inspectionFile,'utf8')}:{}),...(d.action==='start'?{source:fs.readFileSync('tests/ubuntu-vm-lab.py','utf8')}:{})}),()=>{},d.action==='validate-inventory-ssh'?210000:90000);
  const report={checkedAt:new Date().toISOString(),host:d.target.ip,...JSON.parse(output)};
  if(d.action==='validate-inventory-ssh'){
    try{report.inventoryProof=JSON.parse(report.guestInspection);}
    catch{report.inventoryProof=null;}
    report.result=report.inventoryProof?.result==='PASS'&&!report.guestLoginError?'PASS':report.guestInspection?.includes('observation timed out')?'UNKNOWN':'FAIL';
    if(report.result!=='PASS')process.exitCode=1;
  }
  fs.writeFileSync('artifacts/feature-validation/'+(d.action==='validate-inventory-ssh'?'inventory-ssh-guest':'ubuntu-vm-lab')+profile.reportSuffix+'.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{connection?.end();jump?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});



