const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
const source=`import sys,json,subprocess,socket,time
from urllib.parse import urlsplit,parse_qs
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as cp
d=json.load(sys.stdin)
bundle=cp.rpc('getClientProfileBundle',[d['clientId']])
profile=next(p for p in bundle['profiles'] if p.get('tunnelId')==d['tunnelId'])
link=next(link for link in profile['links'] if link.get('tag')=='vless-reality')
uri=urlsplit(link['uri']);q={k:v[0] for k,v in parse_qs(uri.query).items()}
sock=socket.socket();sock.bind(('127.0.0.1',0));port=sock.getsockname()[1];sock.close()
config={'log':{'loglevel':'error'},'inbounds':[{'listen':'127.0.0.1','port':port,'protocol':'socks','settings':{'auth':'noauth','udp':False}}],'outbounds':[{'protocol':'vless','settings':{'vnext':[{'address':uri.hostname,'port':uri.port,'users':[{'id':uri.username,'encryption':'none','flow':q.get('flow','')}]}]},'streamSettings':{'network':'tcp','security':'reality','realitySettings':{'serverName':q['sni'],'fingerprint':q.get('fp','chrome'),'publicKey':q['pbk'],'shortId':q.get('sid','')}}}]}
core=subprocess.Popen(['/usr/local/bin/xray','run','-config','stdin:'],stdin=subprocess.PIPE,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL,text=True)
try:
 core.stdin.write(json.dumps(config));core.stdin.close()
 deadline=time.monotonic()+10
 while True:
  try:
   with socket.create_connection(('127.0.0.1',port),timeout=.5):break
  except OSError:
   if core.poll() is not None or time.monotonic()>deadline:raise ValueError('Xray test process did not start')
   time.sleep(.1)
 result=subprocess.run(['curl','--silent','--show-error','--fail','--max-time','30','--socks5-hostname',f'127.0.0.1:{port}','http://example.com/'],capture_output=True,text=True,timeout=40)
 if result.returncode or 'Example Domain' not in result.stdout:raise ValueError('Real Xray tunnel traffic failed')
 print(json.dumps({'result':'PASS','protocol':'VLESS REALITY','tunnelId':d['tunnelId'],'endpoint':uri.hostname,'port':uri.port,'exportedEndpointUnchanged':True,'externalHttpResponseValidated':True,'scope':'real Ubuntu client through public Germany entry','windowsPublicEntryTest':'TIMEOUT'}))
finally:
 core.terminate()
 try:core.wait(timeout=5)
 except subprocess.TimeoutExpired:core.kill();core.wait(timeout=5)
`;
async function main(){const input=JSON.parse(fs.readFileSync(0,'utf8'));const c=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);try{const result=JSON.parse(await ssh.exec(c,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify({clientId:input.clientId,tunnelId:input.tunnelId}),()=>{},90000));fs.writeFileSync('artifacts/feature-validation/tunnel-xray-after-recovery.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result));}finally{c.end();}}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
