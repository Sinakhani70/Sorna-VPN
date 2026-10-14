const test=require('node:test');
const assert=require('node:assert/strict');
const esbuild=require('esbuild');
const vm=require('node:vm');
const path=require('node:path');

test('live managed domains read server inventory and never run simulated DNS or certificate mutations',async()=>{
  const code=esbuild.buildSync({entryPoints:[path.join(__dirname,'../src/services/managedDomainService.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text;
  const calls=[];
  const context={module:{exports:{}},window:{sornaDesktop:{rpc:async(method,args)=>{calls.push({method,args});return [];}}}};
  vm.runInNewContext(code,context);
  const service=context.module.exports.managedDomainService;
  assert.equal((await service.listManagedDomains()).length,0);
  assert.equal(calls.length,1);
  assert.equal(calls[0].method,'getManagedDomains');
  for(const method of ['getResolverDiagnostics','requestCertificate','regenerateHostname','deleteManagedDomain']){
    await assert.rejects(service[method]({publicIp:'203.0.113.7'}),/provider is not configured/);
  }
  assert.equal(calls.length,1);
});

test('live DNS failure is preserved and renewal uses the installed certificate RPC',async()=>{
  const code=esbuild.buildSync({entryPoints:[path.join(__dirname,'../src/services/managedDomainService.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text;
  const calls=[];let status='failed',renewed=false;
  const domain={id:'node.sslip.io',hostname:'node.sslip.io',publicIp:'155.103.69.51',usedByProtocols:['Web Panel']};
  const context={module:{exports:{}},Date,window:{sornaDesktop:{rpc:async(method,args)=>{
    calls.push({method,args});
    if(method==='getManagedDomains')return [{...domain,renewed,dnsStatus:status}];
    if(method==='validateCertDns')return status;
    if(method==='renewCertificate'){renewed=true;return true;}
    throw Error('Unexpected method');
  }}}};
  vm.runInNewContext(code,context);const service=context.module.exports.managedDomainService;
  const failed=await service.checkDnsPropagation(domain.id);
  assert.equal(failed.verified,false);assert.equal(failed.resolvedIps.length,0);
  status='verified';assert.equal((await service.checkDnsPropagation(domain.id)).verified,true);
  assert.equal((await service.renewCertificate(domain.id)).renewed,true);
  assert.equal(calls.filter(call=>call.method==='renewCertificate').length,1);
  await assert.rejects(service.renewCertificate('unknown'),/not found/);
  assert.equal(calls.filter(call=>call.method==='renewCertificate').length,1);
});

test('free hostname creation targets the selected real server and reports backend errors',async()=>{
 const code=esbuild.buildSync({entryPoints:[path.join(__dirname,'../src/services/managedDomainService.ts')],bundle:true,write:false,platform:'node',format:'cjs',logLevel:'silent'}).outputFiles[0].text;
 let fail=false;const calls=[],progress=[];
 const context={module:{exports:{}},Date,Error,window:{sornaDesktop:{rpc:async(method,args)=>{calls.push({method,args});if(fail)throw Error('HTTP-01 could not reach selected server');return {hostname:'sorna-91-107-186-66.a-i.sh',serverId:'de',serverName:'Germany',publicIp:'91.107.186.66'};}}}};
 vm.runInNewContext(code,context);const service=context.module.exports.managedDomainService;
 const result=await service.createManagedDomain({serverId:'de',publicIp:'91.107.186.66'},state=>progress.push(state));
 assert.equal(result.serverId,'de');assert.equal(calls[0].method,'createManagedDomain');assert.equal(calls[0].args[0].serverId,'de');assert.equal(calls[0].args[0].challengeType,'HTTP-01');assert.equal(progress.at(-1),'ACTIVE');
 fail=true;await assert.rejects(service.createManagedDomain({serverId:'de'}),error=>error.state==='ACME_FAILED'&&error.humanReason.includes('HTTP-01'));
});
