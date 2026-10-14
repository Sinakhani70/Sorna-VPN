const fs=require('node:fs'),ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host pin required');
 const conn=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint);
 const source=`import json,sys,socket
p=json.load(sys.stdin);n={'__name__':'preflight_validation'};exec(compile(p['source'],'preflight.py','exec'),n)
checks=[]
for kind,protocol,transport in [(socket.SOCK_STREAM,'panel','tcp'),(socket.SOCK_DGRAM,'shadowsocks-2022','udp')]:
 with socket.socket(socket.AF_INET,kind) as occupied:
  occupied.bind(('127.0.0.1',0))
  if kind==socket.SOCK_STREAM:occupied.listen()
  port=occupied.getsockname()[1]
  try:n['inspect_ports']({protocol:port})
  except ValueError as error:
   if '/'+transport not in str(error):raise
  else:raise ValueError('Occupied port was accepted')
  checks.append({'check':'occupied '+transport+' rejected','status':'PASS'})
with socket.socket(socket.AF_INET,socket.SOCK_STREAM) as occupied:
 occupied.bind(('127.0.0.1',0));occupied.listen()
 result=n['inspect_ports']({'wireguard':occupied.getsockname()[1]})
 if result[0]['transport']!='udp':raise ValueError('Incorrect WireGuard transport')
checks.append({'check':'TCP-only listener does not block WireGuard UDP','status':'PASS'})
wireguard=n['inspect_wireguard']()
print(json.dumps({'checks':checks,'wireguardKernel':wireguard,'packageUpdatesStarted':False,'installedServicesChanged':False}))
`;
 try{
  const command=`${input.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
  const result=JSON.parse(await ssh.exec(conn,command,JSON.stringify({source:fs.readFileSync('remote/preflight.py','utf8')}),()=>{},30000));
  fs.writeFileSync('artifacts/feature-validation/preflight-ports-ubuntu.json',JSON.stringify({...result,checkedAt:new Date().toISOString()},null,2));
  console.log(JSON.stringify(result));
 }finally{conn.end();}
}
main().catch(()=>{console.error('Ubuntu preflight port check failed');process.exitCode=1;});
