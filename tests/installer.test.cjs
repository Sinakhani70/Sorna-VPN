const test=require('node:test');
const assert=require('node:assert/strict');
const {Server,utils}=require('ssh2');
const {target,installation,ports}=require('../desktop/validation.cjs');
const {connect,exec}=require('../desktop/ssh.cjs');
function draft(){return {mainServer:{ip:'127.0.0.1',sshPort:22,sshUsername:'root',authMethod:'password',sshPassword:'actual-test-password'},additionalServers:[],multiLocationEnabled:false,tunnelEnabled:false,selectedProtocolIds:['vless-reality','vless-ws-tls','wireguard','ssh-tls'],webPanel:{username:'admin',password:'actual-strong-test-password',confirmPassword:'actual-strong-test-password',port:8443,enableTls:true,domain:'vpn.unit.test'}};}

test('internal API and Hysteria statistics ports cannot become public listeners',()=>{
 for(const reserved of [8091,8093]){
  const d=draft();d.preferredRealityPort=reserved;
  assert.notEqual(ports(d)['vless-reality'],reserved);
  assert.equal(installation.safeParse({...d,webPanel:{...d.webPanel,port:reserved}}).success,false);
 }
});
test('installer rejects placeholder credentials before opening SSH',()=>{
  assert.equal(target.safeParse({...draft().mainServer,sshPassword:'••••••••'}).success,false);
  assert.equal(target.safeParse({...draft().mainServer,ip:'198.51.100.89'}).success,false);
});
test('installer rejects shell injection in host and user fields',()=>{
  assert.equal(target.safeParse({...draft().mainServer,ip:'host; touch /tmp/a'}).success,false);
  assert.equal(target.safeParse({...draft().mainServer,sshUsername:'root;id'}).success,false);
});
test('protocol allocation separates panel, management and TLS backing SSH ports',()=>{
  const d=draft();d.mainServer.sshPort=2222;
  const result=ports(d);
  assert.equal(result['vless-ws-tls'],8444);
  assert.equal(result['ssh-direct'],2223);
  const all=[d.mainServer.sshPort,d.webPanel.port,...Object.values(result)];
  assert.equal(new Set(all).size,all.length);
  d.preferredRealityPort=8443;
  assert.equal(ports(d)['vless-reality'],8444);
  assert.equal(ports(d)['vless-ws-tls'],8445);
});
test('installer rejects unsupported features before any server mutation',()=>{
  assert.equal(installation.safeParse({...draft(),tunnelEnabled:true}).success,false);
  assert.equal(installation.safeParse({...draft(),multiLocationEnabled:true,additionalServers:[draft().mainServer]}).success,false);
  assert.equal(installation.safeParse({...draft(),dns:{preset:'custom',primaryDns:'1.1.1.1',secondaryDns:'',customServers:[],enableDoh:true,enableDot:false}}).success,false);
});
test('encrypted DNS requires validated resolver settings and rejects service argument injection',()=>{
  const dns={preset:'cloudflare',primaryDns:'1.1.1.1',secondaryDns:'1.0.0.1',customServers:[],enableDoh:true,enableDot:true};
  assert.equal(installation.safeParse({...draft(),dns}).success,true);
  assert.equal(installation.safeParse({...draft(),dns:{...dns,preset:'custom',dohUrl:'https://dns.example/ --upstream=evil'}}).success,false);
  assert.equal(installation.safeParse({...draft(),dns:{...dns,preset:'custom',dohUrl:'https://user:pass@dns.example/query'}}).success,false);
  for(const dohUrl of ["https://dns.example/query?name='broken",'https://dns.example/query#fragment','https://dns.example/'+ 'a'.repeat(2048)]){
    assert.equal(installation.safeParse({...draft(),dns:{...dns,preset:'custom',enableDot:false,dohUrl}}).success,false);
  }
});
test('standalone plan ignores disabled example nodes and rejects admin port collision',()=>{
  assert.equal(installation.safeParse({...draft(),additionalServers:[{ip:'203.0.113.14'}]}).success,true);
  const d=draft();d.webPanel.port=d.mainServer.sshPort=8443;
  assert.equal(installation.safeParse(d).success,false);
});
test('real SSH transport enforces host verification and propagates remote exit failures',async(t)=>{
  const host=utils.generateKeyPairSync('ed25519');
  const server=new Server({hostKeys:[host.private]},client=>{
    client.on('error',()=>{});
    client.on('authentication',ctx=>ctx.method==='password'&&ctx.password==='test-password'?ctx.accept():ctx.reject());
    client.on('ready',()=>client.on('session',accept=>{
      const session=accept();session.on('exec',(accept,_reject,info)=>{
        const stream=accept();stream.on('data',()=>{});
        if(info.command==='read-only-check'){stream.write('Ubuntu test fixture\n');stream.exit(0);}else{stream.stderr.write('expected failure');stream.exit(7);}
        stream.end();
      });
    }));
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>server.close());
  const target={ip:'127.0.0.1',sshPort:server.address().port,sshUsername:'test',authMethod:'password',sshPassword:'test-password'};
  await assert.rejects(connect(target,()=>false));
  let seen='';
  const connection=await connect(target,(_host,fingerprint)=>{seen=fingerprint;return true;});
  t.after(()=>connection.end());
  assert.match(seen,/^SHA256:/);
  assert.equal((await exec(connection,'read-only-check','',()=>{},5000)).trim(),'Ubuntu test fixture');
  await assert.rejects(exec(connection,'failing-check','',()=>{},5000),/failed \(7\)/);
});
