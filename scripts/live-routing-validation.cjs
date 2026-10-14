const fs=require('node:fs');
const {spawnSync}=require('node:child_process');
const ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const conn=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
 const rpc=async(method,args=[])=>{console.log('CHECK '+method);const code="import sys,json;sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p;d=json.load(sys.stdin)\ntry: print(json.dumps({'result':p.rpc(d['method'],d['args'])}))\nexcept Exception as e: print(json.dumps({'error':str(e)}))";const v=JSON.parse(await ssh.exec(conn,"python3 -c '"+code.replace(/'/g,"'\\''")+"'",JSON.stringify({method,args}),()=>{},45000));if(v.error)throw Error(v.error);return v.result;};
 const report={checkedAt:new Date().toISOString(),checks:[]};
 let previous;
 const python="import sys,json;sys.path.insert(0,'/usr/local/lib/sorna');import control_plane as p; names=['xray.json','routing-state.json','outbound-state.json','country-routing.json']; action=json.load(sys.stdin);\nif action['operation']=='snapshot': print(json.dumps({n:p.load(n) for n in names}))\nelse:\n for n,v in action['files'].items():\n  if n not in names:raise ValueError('Unexpected restore path')\n  if v is None:(p.ROOT/n).unlink(missing_ok=True)\n  else:p.save(n,v)\n p.command(['systemctl','restart','sorna-xray']);p.command(['systemctl','is-active','--quiet','sorna-xray']);print('RESTORED')";
 const remote=async data=>ssh.exec(conn,"python3 -c '"+python.replace(/'/g,"'\\''")+"'",JSON.stringify(data),()=>{},60000);
 try{
  previous=JSON.parse(await remote({operation:'snapshot'}));
  const baseline=spawnSync(process.execPath,['scripts/live-xray-test.cjs'],{input:JSON.stringify(input),encoding:'utf8',windowsHide:true,timeout:60000});
  if(baseline.status!==0)throw Error('Positive traffic baseline failed: '+baseline.stderr);
  report.checks.push({name:'positive traffic baseline',status:'PASS'});
  const rows=await rpc('getRoutes');
  await rpc('applyRoutingRules',[[{id:'sorna-real-filter-smoke',priority:1,name:'Temporary real filter test',enabled:true,action:'BLOCK',conditions:{domains:['full:example.com'],network:'tcp'}},...rows.map((row,index)=>({...row,priority:index+10}))]]);
  const decision=await rpc('simulateInstalledRoute',[{domain:'example.com',port:80,network:'tcp',inboundTag:'vless-reality'}]);
  if(decision.action!=='BLOCK')throw Error('Running engine did not block test domain');
  const traffic=spawnSync(process.execPath,['scripts/live-xray-test.cjs'],{input:JSON.stringify({...input,expectBlocked:true}),encoding:'utf8',windowsHide:true,timeout:60000});
  if(traffic.status!==0)throw Error('Blocked traffic test failed: '+traffic.stderr);
  report.checks.push({name:'domain filter',status:'PASS',engineDecision:decision.action,actualTrafficRejected:true});
  await remote({operation:'restore',files:previous});
  await rpc('applyRoutingRules',[[
   {id:'late',priority:20,enabled:true,action:'DIRECT',conditions:{domains:['full:example.org']}},
   {id:'early',priority:1,enabled:true,action:'BLOCK',conditions:{domains:['full:example.org']}}
  ]]);
  const priority=await rpc('simulateInstalledRoute',[{domain:'example.org',port:443,network:'tcp',inboundTag:'vless-reality'}]);
  if(priority.action!=='BLOCK')throw Error('Priority order failed');
  report.checks.push({name:'explicit rule priority',status:'PASS'});
  await remote({operation:'restore',files:previous});
  const state=await rpc('getRoutingState');
  const definitions=state.outbounds.map(outbound=>({id:outbound.tag,tag:outbound.tag,protocol:outbound.protocol,enabled:true,settings:outbound.settings||{},streamSettings:outbound.streamSettings}));
  const direct=definitions.find(outbound=>outbound.protocol==='freedom');
  if(!direct)throw Error('No direct outbound for isolated balancer test');
  await rpc('applyRoutingRules',[[{id:'balancer-smoke',priority:1,enabled:true,action:'BALANCER',targetBalancerTag:'sorna-smoke-pool',conditions:{domains:['full:example.org']}}],definitions,[{id:'smoke',tag:'sorna-smoke-pool',strategy:'roundRobin',selector:[direct.tag],enabled:true,fallbackTag:direct.tag}]]);
  const balanced=await rpc('simulateInstalledRoute',[{domain:'example.org',port:443,network:'tcp',inboundTag:'vless-reality'}]);
  if(balanced.finalOutbound!==direct.tag)throw Error('Installed balancer selected wrong outbound');
  report.checks.push({name:'roundRobin single-member balancer',status:'PASS',engineDecision:balanced.finalOutbound,multiExitFailoverTested:false});
  await remote({operation:'restore',files:previous});
  await rpc('applyRoutingRules',[[{id:'client-smoke',priority:1,enabled:true,action:'BLOCK',conditions:{clientIds:[input.clientId],domains:['full:example.org']}}]]);
  const userRoute=await rpc('simulateInstalledRoute',[{domain:'example.org',port:443,network:'tcp',inboundTag:'vless-reality',clientId:input.clientId}]);
  if(userRoute.action!=='BLOCK')throw Error('Client rule failed');
  report.checks.push({name:'installed client identity',status:'PASS'});
  await remote({operation:'restore',files:previous});
  const profiles=await rpc('getCountryProfiles');
  for(const profile of profiles.filter(p=>p.countryCode!=='ALL')){
   await rpc('updateCountryProfile',[profile.id,{mode:'block',dnsMode:'split'}]);
   const ip={IR:'5.160.0.1',CN:'114.114.114.114',RU:'77.88.8.8'}[profile.countryCode];
   const selected=await rpc('simulateInstalledRoute',[{ip,port:443,network:'tcp',inboundTag:'vless-reality'}]);
   if(selected.action!=='BLOCK')throw Error('Regional engine decision did not block '+profile.countryCode);
   report.checks.push({name:'regional rule '+profile.countryCode,status:'PASS',installedCoreAccepted:true,cidrCount:profile.cidrCount,engineDecision:selected.action,testIp:ip});
   const domain={IR:'example.ir',CN:'baidu.com',RU:'example.ru'}[profile.countryCode];
   const domainSelected=await rpc('simulateInstalledRoute',[{domain,port:443,network:'tcp',inboundTag:'vless-reality'}]);
   if(domainSelected.action!=='BLOCK')throw Error('Regional domain rule failed '+profile.countryCode);
   report.checks.push({name:'regional domain '+profile.countryCode,status:'PASS',domain,engineDecision:domainSelected.action});
   const dnsState=JSON.parse(await remote({operation:'snapshot'}));
   if(!dnsState['xray.json'].dns?.servers?.some(server=>typeof server==='object' && server.skipFallback===true))throw Error('Split DNS entry missing');
   report.checks.push({name:'split DNS '+profile.countryCode,status:'PASS',configurationAcceptedByInstalledCore:true});
   await remote({operation:'restore',files:previous});
  }
 }catch(error){report.checks.push({name:'validation',status:'FAIL',error:error.message});process.exitCode=1;}
 finally{
  if(previous){try{await remote({operation:'restore',files:previous});report.restored=true;}catch(error){report.restored=false;report.restoreError=error.message;process.exitCode=1;}}
  conn.end();fs.mkdirSync('artifacts/feature-validation',{recursive:true});fs.writeFileSync('artifacts/feature-validation/live-routing.json',JSON.stringify(report,null,2));console.log(JSON.stringify(report));
 }
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
