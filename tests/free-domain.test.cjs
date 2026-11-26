const {test}=require('node:test');
const assert=require('node:assert/strict');
const {allocate,hostname}=require('../desktop/free-domain.cjs');
test('free DNS verifies the actual public address and never claims certificate issuance',async()=>{
  assert.equal(hostname('155.103.69.51'),'sorna-155-103-69-51.a-i.sh');
  for(const ip of ['127.0.0.1','10.1.1.1','192.168.1.1','172.31.0.1','169.254.1.1','bad'])assert.throws(()=>hostname(ip));
  const result=await allocate('155.103.69.51',async()=>[{address:'155.103.69.51'}]);
  assert.equal(result.certificateStatus,'Not checked');
  await assert.rejects(allocate('155.103.69.51',async()=>[{address:'91.107.186.66'}]));
  await assert.rejects(allocate('155.103.69.51',async()=>[]));
});

test('unresponsive DNS stops before SSH rather than leaving allocation pending',async()=>{
  await assert.rejects(allocate('155.103.69.51',()=>new Promise(()=>{}),20),/timed out; SSH and server updates have not started/);
});

test('late DNS completion cannot turn a timed-out allocation into success',async()=>{
  let finish;
  const operation=allocate('155.103.69.51',()=>new Promise(resolve=>{finish=resolve;}),20);
  await assert.rejects(operation,/timed out/);
  finish([{address:'155.103.69.51'}]);
});

test('resolver failure and malformed responses fail without claiming verified DNS',async()=>{
  await assert.rejects(allocate('155.103.69.51',async()=>{throw Error('resolver unavailable');}),/resolver unavailable/);
  for(const value of [null,{},[null]])await assert.rejects(allocate('155.103.69.51',async()=>value),/does not match/);
});

test('duckdns updates remote IP and verifies hostname',async()=>{
  assert.equal(hostname('155.103.69.51','duckdns','myvpn'),'myvpn.duckdns.org');
  assert.equal(hostname('155.103.69.51','duckdns','myvpn.duckdns.org'),'myvpn.duckdns.org');
  assert.throws(()=>hostname('155.103.69.51','duckdns',''));
  assert.throws(()=>hostname('155.103.69.51','duckdns','invalid..domain'));

  let requestedUrl='';
  const fakeFetcher=async(url)=>{
    requestedUrl=url;
    return {text:async()=>'OK'};
  };

  const result=await allocate(
    {ip:'155.103.69.51',provider:'duckdns',domain:'myvpn',token:'my-token'},
    async()=>[{address:'155.103.69.51'}],
    5000,
    fakeFetcher
  );

  assert.equal(result.hostname,'myvpn.duckdns.org');
  assert.equal(result.provider,'duckdns');
  assert.ok(requestedUrl.includes('domains=myvpn'));
  assert.ok(requestedUrl.includes('token=my-token'));
  assert.ok(requestedUrl.includes('ip=155.103.69.51'));

  await assert.rejects(
    allocate({ip:'155.103.69.51',provider:'duckdns',domain:'myvpn',token:'bad-token'},async()=>[{address:'155.103.69.51'}],5000,async()=>({text:async()=>'KO'})),
    /DuckDNS update failed/
  );
});

test('dynu updates remote IP and verifies hostname',async()=>{
  assert.equal(hostname('155.103.69.51','dynu','myvpn.freeddns.org'),'myvpn.freeddns.org');
  assert.throws(()=>hostname('155.103.69.51','dynu',''));
  assert.throws(()=>hostname('155.103.69.51','dynu','invalid host'));

  let requestedUrl='';
  let requestedHeaders={};
  const fakeFetcher=async(url,opts)=>{
    requestedUrl=url;
    requestedHeaders=opts.headers||{};
    return {text:async()=>'good 155.103.69.51'};
  };

  const result=await allocate(
    {ip:'155.103.69.51',provider:'dynu',domain:'myvpn.freeddns.org',username:'myuser',password:'mypass'},
    async()=>[{address:'155.103.69.51'}],
    5000,
    fakeFetcher
  );

  assert.equal(result.hostname,'myvpn.freeddns.org');
  assert.equal(result.provider,'dynu');
  assert.ok(requestedUrl.includes('hostname=myvpn.freeddns.org'));
  assert.ok(requestedHeaders['Authorization']?.startsWith('Basic '));

  await assert.rejects(
    allocate({ip:'155.103.69.51',provider:'dynu',domain:'myvpn.freeddns.org',token:'bad'},async()=>[{address:'155.103.69.51'}],5000,async()=>({text:async()=>'badauth'})),
    /Dynu update failed/
  );
});

test('nip.io, traefik.me and sslip.io generate valid hostnames and verify against IP without tokens',async()=>{
  assert.equal(hostname('155.103.69.51','nip.io'),'sorna-155-103-69-51.nip.io');
  assert.equal(hostname('155.103.69.51','traefik.me'),'sorna-155-103-69-51.traefik.me');
  assert.equal(hostname('155.103.69.51','sslip.io'),'sorna-155-103-69-51.sslip.io');

  const resNip=await allocate({ip:'155.103.69.51',provider:'nip.io'},async()=>[{address:'155.103.69.51'}]);
  assert.equal(resNip.hostname,'sorna-155-103-69-51.nip.io');
  assert.equal(resNip.provider,'nip.io');
  assert.equal(resNip.dnsStatus,'verified');

  const resTraefik=await allocate({ip:'155.103.69.51',provider:'traefik.me'},async()=>[{address:'155.103.69.51'}]);
  assert.equal(resTraefik.hostname,'sorna-155-103-69-51.traefik.me');
  assert.equal(resTraefik.provider,'traefik.me');
  assert.equal(resTraefik.dnsStatus,'verified');

  const resSslip=await allocate({ip:'155.103.69.51',provider:'sslip.io'},async()=>[{address:'155.103.69.51'}]);
  assert.equal(resSslip.hostname,'sorna-155-103-69-51.sslip.io');
  assert.equal(resSslip.provider,'sslip.io');
  assert.equal(resSslip.dnsStatus,'verified');

  // Verify multi-record response with matching IPv4 does not fail
  const resMulti=await allocate({ip:'155.103.69.51',provider:'nip.io'},async()=>[{address:'2600::1',family:6},{address:'155.103.69.51',family:4}]);
  assert.equal(resMulti.hostname,'sorna-155-103-69-51.nip.io');
  assert.equal(resMulti.dnsStatus,'verified');
});

