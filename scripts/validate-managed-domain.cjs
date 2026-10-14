const fs=require('node:fs'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 for(const pin of [input.fingerprint,input.peer.fingerprint])if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(pin||''))throw Error('Verified host fingerprints required');
 const main=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);let peer;
 try{
  async function rpc(method,args=[]){const value=JSON.parse(await ssh.exec(main,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method,args}),()=>{},400000));if(value.error)throw Error(value.error);return value.result;}
  const before=(await rpc('getManagedDomains')).find(row=>row.serverId===input.serverId);
  if(!before||before.certificateStatus!=='Healthy')throw Error('Selected server certificate is not healthy in cluster inventory');
  const repeated=await rpc('createManagedDomain',[{serverId:input.serverId,publicIp:input.peer.target.ip,keyType:before.keyType,autoRenew:before.autoRenew,challengeType:'HTTP-01'}]);
  if(repeated.issuedAt!==before.issuedAt)throw Error('Retry unexpectedly issued a new certificate');
  const socket=await new Promise((resolve,reject)=>main.forwardOut('127.0.0.1',0,input.peer.target.ip,input.peer.target.sshPort,(error,stream)=>error?reject(error):resolve(stream)));
  peer=await ssh.connect(input.peer.target,(_,fp)=>fp===input.peer.fingerprint,socket);
  const source=`import ssl,socket,threading,json,sys
name=json.load(sys.stdin)['hostname'];root='/etc/letsencrypt/live/'+name
server=ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER);server.load_cert_chain(root+'/fullchain.pem',root+'/privkey.pem')
listener=socket.socket();listener.bind(('127.0.0.1',0));listener.listen(1);listener.settimeout(10);address=listener.getsockname();errors=[]
def serve():
 try:
  conn,_=listener.accept()
  with server.wrap_socket(conn,server_side=True) as secured:secured.sendall(b'SORNA_TLS_OK')
 except Exception as error:errors.append(str(error))
 finally:listener.close()
thread=threading.Thread(target=serve);thread.start()
with socket.create_connection(address,timeout=10) as connection:
 with ssl.create_default_context().wrap_socket(connection,server_hostname=name) as secured:
  assert secured.recv(64)==b'SORNA_TLS_OK';cipher=secured.cipher()[0];version=secured.version()
thread.join(10)
if errors or thread.is_alive():raise ValueError('TLS handshake verification failed')
print(json.dumps({'trustedTlsHandshake':True,'hostnameVerified':True,'version':version,'cipher':cipher,'scope':'isolated loopback TLS server using the installed real certificate'}))
`;
  const tls=JSON.parse(await ssh.exec(peer,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`,JSON.stringify({hostname:before.hostname}),()=>{},30000));
  const tunnels=await rpc('getTunnels');if(tunnels.some(row=>row.status!=='healthy'))throw Error('Tunnel health check failed');
  const report={checkedAt:new Date().toISOString(),result:'PASS',domain:before,clusterInventoryVerified:true,retryPreservedCertificate:true,tunnelHealthPreserved:true,...tls};
  fs.writeFileSync('artifacts/feature-validation/managed-domain-germany.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }finally{peer?.end();main.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
