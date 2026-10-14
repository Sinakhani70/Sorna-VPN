const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
const source=`import pathlib,subprocess,json,time
unit=pathlib.Path('/etc/systemd/system/sorna-tunnel.service')
if not unit.is_file() or 'Description=Sorna encrypted TCP/UDP tunnel' not in unit.read_text():raise ValueError('Managed tunnel required')
root=pathlib.Path('/etc/systemd/system/sorna-tunnel.service.d');root.mkdir(exist_ok=True)
target=root/'90-sorna-recovery.conf';previous=target.read_bytes() if target.exists() else None
def run(args):return subprocess.check_output(args,timeout=30,text=True).strip()
try:
 target.write_text('[Unit]\\nStartLimitIntervalSec=0\\n[Service]\\nRestart=always\\nRestartSec=3\\n')
 target.chmod(0o644);run(['systemctl','daemon-reload']);run(['systemctl','enable','sorna-tunnel'])
 old=run(['systemctl','show','sorna-tunnel','-p','MainPID','--value'])
 if old=='0':raise ValueError('Tunnel must be active before recovery test')
 run(['systemctl','kill','--kill-who=main','--signal=SIGTERM','sorna-tunnel'])
 deadline=time.monotonic()+45
 while time.monotonic()<deadline:
  current=run(['systemctl','show','sorna-tunnel','-p','MainPID','--value'])
  if current not in ['0',old] and subprocess.run(['systemctl','is-active','--quiet','sorna-tunnel']).returncode==0:break
  time.sleep(1)
 else:raise ValueError('Automatic tunnel process recovery failed')
 print(json.dumps({'automaticRecovery':True,'enabled':run(['systemctl','is-enabled','sorna-tunnel']),'restartPolicy':run(['systemctl','show','sorna-tunnel','-p','Restart','--value'])}))
except Exception:
 if previous is None:target.unlink(missing_ok=True)
 else:target.write_bytes(previous)
 run(['systemctl','daemon-reload']);run(['systemctl','restart','sorna-tunnel']);raise
`;
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const report={checkedAt:new Date().toISOString(),nodes:[]};
 const coordinator=input.nodes.find(node=>node.id==='main');
 let jump;
 async function connect(node){
  if(node.id==='main')return ssh.connect(node.target,(_,fingerprint)=>fingerprint===node.fingerprint);
  if(!jump)jump=await ssh.connect(coordinator.target,(_,fingerprint)=>fingerprint===coordinator.fingerprint);
  const socket=await new Promise((resolve,reject)=>jump.forwardOut('127.0.0.1',0,node.target.ip,node.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
  return ssh.connect(node.target,(_,fingerprint)=>fingerprint===node.fingerprint,socket);
 }
 try{
 for(const node of input.nodes){
  const c=await connect(node);
  try{report.nodes.push({host:node.target.ip,...JSON.parse(await ssh.exec(c,'python3 -',source,()=>{},90000))});}finally{c.end();}
 }
 const main=input.nodes.find(node=>node.id==='main');const c=await ssh.connect(main.target,(_,fingerprint)=>fingerprint===main.fingerprint);
 try{
  let tunnels;
  for(let attempt=0;attempt<8;attempt++){
   const response=JSON.parse(await ssh.exec(c,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method:'getTunnels',args:[]}),()=>{},90000));
   if(response.error)throw Error(response.error);tunnels=response.result;
   if(tunnels.length&&tunnels.every(tunnel=>tunnel.status==='healthy'))break;
   await new Promise(resolve=>setTimeout(resolve,1500));
  }
  if(!tunnels?.length||tunnels.some(tunnel=>tunnel.status!=='healthy'))throw Error('Both tunnel sides did not recover');
  report.tunnels=tunnels;report.result='PASS';fs.writeFileSync('artifacts/feature-validation/tunnel-stability.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report,null,2));
 }finally{c.end();}
 }finally{jump?.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});

