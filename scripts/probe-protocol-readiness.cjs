const fs=require('node:fs'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));let connection;
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host fingerprint required');
 try{
  connection=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  const source=`import json,sys,subprocess,hashlib,pathlib
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p
s=p.load('settings.json',{})
units=['sorna-xray','sorna-hysteria','sorna-sshd','sorna-stunnel','wg-quick@sorna0','sorna-agent','nginx']
services={name:subprocess.run(['systemctl','is-active',name],capture_output=True,text=True).stdout.strip() for name in units}
xray=p.load('xray.json',{}) or {}
rows=[{'tag':row.get('tag'),'protocol':row.get('protocol'),'port':row.get('port'),'transport':row.get('streamSettings',{}).get('network','tcp'),'security':row.get('streamSettings',{}).get('security','none')} for row in xray.get('inbounds',[])]
print(json.dumps({'selectedProtocolIds':s.get('selectedProtocolIds',[]),'disabledProtocolIds':s.get('disabledProtocolIds',[]),'services':services,'xrayListeners':rows,'controlPlaneSha256':hashlib.sha256(pathlib.Path(p.__file__).read_bytes()).hexdigest(),'trafficTested':False}))
`;
  const result=JSON.parse(await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,'',()=>{},30000));
  const report={checkedAt:new Date().toISOString(),host:input.target.ip,scope:'Read-only installed protocol and service inventory; no credentials or client exports collected; traffic not tested',...result};
  fs.writeFileSync('artifacts/feature-validation/protocol-readiness.json',JSON.stringify(report,null,2));
  console.log(JSON.stringify(report,null,2));
 }finally{connection?.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
