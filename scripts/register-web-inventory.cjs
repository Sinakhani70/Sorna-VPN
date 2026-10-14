// Credentials are accepted on stdin and never persisted by this script.
const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const nodes=[];
 try{
  for(const config of [input.exit,input.entry]){
   const deployed=spawnSync(process.execPath,['scripts/deploy-control-plane.cjs'],{input:JSON.stringify(config),encoding:'utf8',windowsHide:true,timeout:150000});
   if(deployed.status!==0)throw Error(deployed.stderr||'Control plane deployment failed');
   nodes.push({config,connection:await ssh.connect(config.target,(_,fp)=>fp===config.fingerprint)});
  }
  const execute=(node,source,data='')=>ssh.exec(node.connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,data,()=>{},30000);
  const key=await execute(nodes[0],`import pathlib,subprocess,os
p=pathlib.Path('/etc/sorna/inventory_ed25519')
if not p.exists():subprocess.run(['ssh-keygen','-q','-t','ed25519','-N','','-f',str(p)],check=True)
os.chmod(p,0o600)
print(subprocess.check_output(['ssh-keygen','-y','-f',str(p)],text=True).strip())`);
  await execute(nodes[1],`import pathlib,sys,os
key=sys.stdin.read().strip()
if not key.startswith('ssh-ed25519 ') or '\\n' in key:raise ValueError('Invalid inventory key')
folder=pathlib.Path('/root/.ssh');folder.mkdir(mode=0o700,exist_ok=True)
p=folder/'authorized_keys'
if folder.is_symlink() or p.is_symlink():raise ValueError('Unsafe authorized keys path')
lines=p.read_text().splitlines() if p.exists() else []
lines=[line for line in lines if not line.endswith(' sorna-inventory-reader')]
lines.append('restrict,command="/usr/bin/python3 /usr/local/lib/sorna/control_plane.py inventory-worker" '+key+' sorna-inventory-reader')
tmp=folder/'authorized_keys.sorna-next';tmp.write_text('\\n'.join(lines)+'\\n');tmp.chmod(0o600);tmp.replace(p)
print('READ_ONLY_INVENTORY_AUTHORIZED')`,key);
  const remote=JSON.parse(await ssh.exec(nodes[1].connection,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method:'getLocalServerInventory',args:[]}),()=>{},30000)).result[0];
  // Obtain the exact host key only over the already pinned SSH connection.
  const hostKey=(await execute(nodes[1],"import pathlib;print(pathlib.Path('/etc/ssh/ssh_host_ed25519_key.pub').read_text().strip())")).trim().split(' ').slice(0,2).join(' ');
  const target=input.entry.target;
  await execute(nodes[0],`import sys,json,pathlib
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as cp
data=json.load(sys.stdin)
cp.atomic_private_text(pathlib.Path('/etc/sorna/inventory_known_hosts'),data['knownHosts'])
cp.save('inventory-peers.json',[data['peer']])
rows=cp.rpc('getServers',[])
if len(rows)!=2 or rows[1]['status']=='down':raise ValueError('Live SSH inventory verification failed')
print(json.dumps({'servers':[{'id':row['id'],'ip':row['ip'],'status':row['status']} for row in rows]}))`,JSON.stringify({knownHosts:`[${target.ip}]:${target.sshPort} ${hostKey}\n${target.ip} ${hostKey}\n`,peer:{nodeId:remote.id,host:target.ip,port:target.sshPort,username:target.sshUsername,display:{name:remote.name,country:remote.country,countryCode:remote.countryCode,role:remote.role,ssh:remote.ssh,isExitEligible:true,ramUsage:0,diskUsage:0,activeClients:0,uptime:''}}})).then(console.log);
 }finally{for(const node of nodes)node.connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
