const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));let sourceConnection,peerConnection;
 try{
  sourceConnection=await ssh.connect(input.main.target,(_,fp)=>fp===input.main.fingerprint);
  peerConnection=await ssh.connect(input.peer.target,(_,fp)=>fp===input.peer.fingerprint);
  if(!peerConnection.sornaVerifiedHostKey)throw Error('Verified peer host key required');
  const code=`import json,sys,tempfile,pathlib,re,subprocess
data=json.load(sys.stdin)
scope={'__name__':'coordinator_validation','__file__':'/usr/local/lib/sorna/control_plane.py'}
exec(compile(data['source'],'candidate-control-plane.py','exec'),scope)
with tempfile.TemporaryDirectory(prefix='sorna-coordinator-validation-',dir='/run') as folder:
 scope['ROOT']=pathlib.Path(folder)
 identity=scope['coordinator_key']({'nodeId':'main'})
 if not re.fullmatch(r'ssh-ed25519 [A-Za-z0-9+/]{68}',identity['publicKey']):raise ValueError('Fresh certificate coordinator key schema mismatch')
 peer=data['peer'];pins=pathlib.Path(folder)/'known_hosts'
 pins.write_text('\\n'.join(scope['pinned_host_lines'](peer))+'\\n');pins.chmod(0o600)
 result=subprocess.run(['ssh','-F','/dev/null','-T','-o','BatchMode=yes','-o','IdentitiesOnly=yes','-o','StrictHostKeyChecking=yes','-o','GlobalKnownHostsFile=/dev/null','-o','UserKnownHostsFile='+str(pins),'-o','ConnectTimeout=5','-i','/etc/sorna/inventory_ed25519','-p',str(peer['port']),peer['username']+'@'+peer['host'],'sorna-inventory'],capture_output=True,text=True,timeout=15)
 if result.returncode:raise ValueError('Actual pinned SSH transport failed')
 inventory=json.loads(result.stdout)
 if inventory['servers'][0]['id']!=peer['nodeId']:raise ValueError('Actual peer identity mismatch')
 print(json.dumps({'result':'PASS','freshCoordinatorKeyValid':True,'actualPinnedSsh':True,'peerNodeId':peer['nodeId'],'temporaryFilesRemovedOnExit':True,'productionCertificatesChanged':False,'certificateDistributionTested':False}))`;
  const peer={nodeId:input.peer.id,host:input.peer.target.ip,port:input.peer.target.sshPort,username:input.peer.target.sshUsername,hostKey:peerConnection.sornaVerifiedHostKey};
  const output=await ssh.exec(sourceConnection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(code).toString('base64')}'))"`,JSON.stringify({source:fs.readFileSync('remote/control_plane.py','utf8'),peer}),()=>{},30000);
  const report={checkedAt:new Date().toISOString(),...JSON.parse(output)};
  fs.mkdirSync('artifacts/feature-validation',{recursive:true});fs.writeFileSync('artifacts/feature-validation/coordinator-ssh.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report));
 }finally{sourceConnection?.end();peerConnection?.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
