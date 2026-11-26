const {app,BrowserWindow,ipcMain,dialog,session,shell,clipboard}=require('electron');
const path=require('node:path');
const fs=require('node:fs');
const {pathToFileURL}=require('node:url');
const {randomUUID}=require('node:crypto');
const {installation,ports,target:targetSchema}=require('./validation.cjs');
const ssh=require('./ssh.cjs');
const freeDomain=require('./free-domain.cjs');
const {prepareDomains,prepareServers}=require('./installation-start.cjs');
const {adminSession}=require('./admin-session.cjs');
const management=path.basename(process.execPath).toLowerCase()==='sorna manager.exe'||process.argv.includes('--sorna-management');
const registryHome=app.getPath('userData');
if(management)app.setPath('userData',path.join(app.getPath('appData'),'Sorna Manager'));
if(process.argv.includes('--sorna-smoke-test'))app.setPath('userData',path.join(app.getPath('temp'),management?'sorna-manager-smoke':'sorna-installer-smoke'));
const admin=adminSession(ssh,verify);
const {preflightAll}=require('./cluster-preflight.cjs');
const {deployRegisteredTunnel}=require('./tunnel-orchestrator.cjs');
const {provisionNodes}=require('./node-provisioning.cjs');
const {collectServers}=require('./cluster-inventory.cjs');
const {invokeNode}=require('./cluster-rpc.cjs');
const {collectTunnels}=require('./tunnel-inventory.cjs');
const {executeTunnel,restartTunnel}=require('./tunnel-control.cjs');
const {loadRegistry,saveRegistry,attachCredentials,sameEndpoint}=require('./cluster-registry.cjs');
const {renewTunnel}=require('./tunnel-renewal.cjs');
const {distributeCertificate}=require('./certificate-distribution.cjs');
const {configureCertificateCoordinator}=require('./certificate-coordinator.cjs');
const {configureInventoryCoordinator,configureTunnelCoordinator}=require('./inventory-coordinator.cjs');
const {clusterClients}=require('./cluster-clients.cjs');
const {journal,recoverDeletion}=require('./client-journal.cjs');
const clientJournal=()=>journal(path.join(app.getPath('userData'),'client-operation.json'));
const ownsSession=app.requestSingleInstanceLock();
if(!ownsSession)app.quit();
else app.on('second-instance',()=>{if(window){if(window.isMinimized())window.restore();window.focus();}});
let window,activeJob=null,installedTarget=null,installedNodes=[],installedTunnels=[];
let maintenanceBusy=false;
const maintenanceLogs=[];
function maintenanceLog(tunnel,message,failed=false){
  for(const node of [tunnel.entry,tunnel.exit])for(const secret of [node.target.sshPassword,node.target.privateKey].filter(Boolean))message=message.split(secret).join('[REDACTED]');
  maintenanceLogs.unshift({id:randomUUID(),timestamp:new Date().toISOString(),severity:failed?'error':'audit',category:'security',source:'Windows certificate coordinator',target:tunnel.id,message,result:failed?'failed':'success'});
  if(maintenanceLogs.length>100)maintenanceLogs.length=100;
}
async function renewStoredTunnel(tunnel,force=false){
  return renewTunnel(tunnel,verify,ssh,async candidate=>{
    const updated=installedTunnels.map(item=>item.id===candidate.id?candidate:item);
    saveRegistry(path.join(registryHome,'cluster-registry.json'),installedNodes,updated);
    installedTunnels=updated;
  },{force});
}
async function runRenewals(){
  if(!management||activeJob||maintenanceBusy||!installedTarget)return;
  maintenanceBusy=true;
  try{
    try{
      const pending=clientJournal().read();
      if(pending&&pending.nodes.every(saved=>{
        const node=installedNodes.find(item=>item.id===saved.id);
        return node&&(node.target.authMethod==='password'?!!node.target.sshPassword:!!node.target.privateKey);
      })){
        await recoverDeletion(clientJournal(),installedNodes,verify,ssh);
        const node=installedNodes[0];maintenanceLog({id:'client-recovery',entry:node,exit:node},'Pending client operation recovered after reconnect');
      }
    }catch(error){
      if(installedNodes[0])maintenanceLog({id:'client-recovery',entry:installedNodes[0],exit:installedNodes[0]},'Pending client operation recovery failed: '+error.message,true);
    }
    if(installedNodes.length>1&&installedNodes.every(node=>node.target.authMethod==='password'?!!node.target.sshPassword:!!node.target.privateKey)){
      const context={id:'cluster-public-certificate',entry:installedNodes[0],exit:installedNodes[1]};
      try{
        const result=await distributeCertificate(installedNodes,verify,ssh);
        if(result.updated.length)maintenanceLog(context,'Main public certificate distributed to nodes: '+result.updated.join(', '));
      }catch(error){maintenanceLog(context,'Public certificate distribution failed: '+error.message,true);}
    }
    for(const tunnel of [...installedTunnels]){
      if(![tunnel.entry,tunnel.exit].every(node=>node.target.authMethod==='password'?!!node.target.sshPassword:!!node.target.privateKey))continue;
      try{const result=await renewStoredTunnel(tunnel);if(result.renewed)maintenanceLog(tunnel,'Tunnel certificates renewed on both nodes; service and mutual TLS checks passed');}
      catch(error){maintenanceLog(tunnel,'Tunnel certificate maintenance failed: '+error.message,true);}
    }
  }finally{maintenanceBusy=false;}
}
const jobs=new Map();
const home=path.join(__dirname,'../dist/index.html');
const trustedURL=pathToFileURL(home).href;
function trusted(event){if(!window || event.sender!==window.webContents || event.senderFrame?.url!==trustedURL)throw new Error('Untrusted IPC sender');}
async function verify(endpoint,fingerprint){
  const file=path.join(app.getPath('userData'),'known-hosts.json');
  const known=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
  if(known[endpoint]===fingerprint)return true;
  const isChanged=Boolean(known[endpoint]);
  const answer=await dialog.showMessageBox(window,{
    type:isChanged?'warning':'question',
    buttons:['Cancel','Trust this server'],
    defaultId:isChanged?0:1,
    cancelId:0,
    title:isChanged?'SSH host key changed':'Verify SSH host',
    message:isChanged
      ?`The SSH host key for ${endpoint} has changed (server might have been reinstalled).\nDo you want to trust the new fingerprint?\n\nNew: ${fingerprint}\nPrevious: ${known[endpoint]}`
      :`Verify the fingerprint using your server provider console before trusting ${endpoint}.`,
    detail:fingerprint
  });
  if(answer.response!==1)return false;
  known[endpoint]=fingerprint;fs.mkdirSync(path.dirname(file),{recursive:true});fs.writeFileSync(file,JSON.stringify(known),{mode:0o600});return true;
}
function send(job,event){job.events.push(event);if(job.events.length>3000)job.events.shift();window?.webContents.send('sorna:progress',{jobId:job.id,...event});}
function redact(text,draft){
  let clean=String(text);
  const targets=[draft.mainServer,...(draft.multiLocationEnabled?draft.additionalServers:[]),...(draft.tunnelEnabled?[draft.tunnelServer]:[])];
  for(const s of [...targets.flatMap(target=>[target.sshPassword,target.privateKey]),draft.webPanel.password].filter(Boolean))clean=clean.split(s).join('[REDACTED]');
  return clean;
}
async function run(job,draft){
  let prepared=[],nextTunnels=[];
  try{
    send(job,{id:'domain',title:'Allocate and verify initial SSH domains',status:'running'});
    draft=await prepareDomains(draft);
    send(job,{id:'domain',title:'Initial SSH domains verified',status:'completed'});
    send(job,{id:'connect',title:'SSH connection',status:'running',serverTarget:draft.mainServer.ip});
    prepared=await preflightAll(draft,verify,event=>send(job,{...event,id:'preflight-'+event.id,title:'Ubuntu installation preflight'}));
    send(job,{id:'connect',title:'SSH connection',status:'completed',serverTarget:draft.mainServer.ip});
    await prepareServers(prepared,fs.readFileSync(path.join(__dirname,'../remote/prepare_installation.py'),'utf8'),ssh,event=>send(job,event),{reconnect:node=>ssh.connect(node.target,verify)});
    const python=fs.readFileSync(path.join(__dirname,'../remote/provision.py'),'utf8');
    const cp=fs.readFileSync(path.join(__dirname,'../remote/control_plane.py'),'utf8');
    const webAssets={};
    const dist=path.join(__dirname,'../dist');
    function assets(dir){for(const entry of fs.readdirSync(dir,{withFileTypes:true})){const file=path.join(dir,entry.name);if(entry.isDirectory())assets(file);else webAssets[path.relative(dist,file).split(path.sep).join('/')]=fs.readFileSync(file).toString('base64');}}
    assets(dist);
    const installed=await provisionNodes(draft,prepared,{controlPlaneSource:cp,provisionSource:python,webAssets,...(draft.selectedProtocolIds.includes('hysteria2')?{hysteriaArtifacts:require('./protocol-artifacts.cjs').hysteriaArtifacts()}:{})},event=>send(job,{...event,title:redact(event.title,draft),message:event.message?redact(event.message,draft):undefined}),ssh,{reconnect:node=>ssh.connect(node.target,verify)});
    if(installed.length>1){
      send(job,{id:'inventory-coordinator',title:'Register live cluster inventory',status:'running'});
      await configureInventoryCoordinator(prepared.filter(node=>installed.some(item=>item.id===node.id)),ssh);
      await configureTunnelCoordinator(prepared.filter(node=>installed.some(item=>item.id===node.id)),ssh);
      send(job,{id:'inventory-coordinator',title:'Live cluster inventory registered',status:'completed'});
    }
    if(installed.length>1&&(draft.webPanel.enableTls||draft.selectedProtocolIds.some(protocol=>['vless-ws-tls','trojan-tls','ssh-tls','hysteria2'].includes(protocol)))){
      send(job,{id:'certificate-coordinator',title:'Configure autonomous certificate distribution',status:'running'});
      await configureCertificateCoordinator(prepared.filter(node=>installed.some(item=>item.id===node.id)),ssh);
      send(job,{id:'certificate-coordinator',title:'Autonomous certificate distribution configured',status:'completed'});
    }
    if(draft.tunnelEnabled){
      const exit=installed.find(node=>node.id===draft.tunnelServer.exitServerId);
      if(!exit)throw new Error('Tunnel exit was not provisioned');
      const forwarded={...exit.ports};
      if(!draft.selectedProtocolIds.includes('ssh-direct'))delete forwarded['ssh-direct'];
      const used=new Set([...installed.flatMap(node=>Object.values(node.ports)),draft.webPanel.port,...prepared.map(node=>node.target.sshPort)]);
      let relayPort=28443;while(used.has(relayPort))relayPort++;
      const generations=await deployRegisteredTunnel({name:draft.tunnelServer.name,mode:draft.tunnelServer.tunnelType,exitServerId:draft.tunnelServer.exitServerId,relayPort,ports:forwarded,applyClientIngress:true},prepared,cp,event=>send(job,{...event,title:'Tunnel deployment'}),ssh);
      const entry=prepared.find(node=>node.id==='tunnel-entry');
      nextTunnels=[{id:'tunnel-entry',name:draft.tunnelServer.name||'Relay tunnel',type:draft.tunnelServer.tunnelType,entry:{id:entry.id,target:entry.target,generation:generations.entryGeneration},exit:{id:exit.id,target:exit.target,generation:generations.exitGeneration}}];
    }
    installedTarget={...draft.mainServer};
    installedNodes=installed;
    installedTunnels=nextTunnels;
    saveRegistry(path.join(registryHome,'cluster-registry.json'),installedNodes,installedTunnels);
    job.panelUrl=`${draft.webPanel.enableTls?'https':'http'}://${draft.webPanel.domain||draft.mainServer.ip}:${draft.webPanel.port}/`;job.status='completed';send(job,{id:'result',title:'Installation completed',status:'completed',serverTarget:draft.mainServer.ip});
  }catch(err){job.status='failed';send(job,{id:'result',title:'Installation failed',message:redact(err.message,draft),status:'failed',serverTarget:draft.mainServer.ip});}
  finally{for(const node of prepared)node.connection.end();activeJob=null;}
}
const smokeMode=process.argv.includes('--sorna-smoke-test');
let smokeTimer;
function smokeStage(stage,details={}){
  if(!smokeMode)return;
  const output=path.join(app.isPackaged?path.dirname(process.execPath):app.getAppPath(),'artifacts',management?'management-smoke':'installer-smoke');
  fs.mkdirSync(output,{recursive:true});
  fs.appendFileSync(path.join(output,'startup.jsonl'),JSON.stringify({time:new Date().toISOString(),stage,...details})+'\n');
}
if(smokeMode){
  smokeStage('process-started',{ownsSession,product:management?'management':'installer'});
  smokeTimer=setTimeout(()=>{smokeStage('startup-timeout');app.exit(1);},30000);
}
app.whenReady().then(()=>{
  smokeStage('app-ready');
  if(!ownsSession)return;
  try{
    const registry=loadRegistry(path.join(registryHome,'cluster-registry.json'));
    installedNodes=registry.nodes;installedTunnels=registry.tunnels;
  }catch(error){console.error('Stored cluster metadata could not be loaded:',error.message);}
  session.defaultSession.setPermissionRequestHandler((_webContents,_permission,callback)=>callback(false));
  session.defaultSession.webRequest.onHeadersReceived((details,callback)=>callback({responseHeaders:{...details.responseHeaders,'Content-Security-Policy':["default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-src 'none'"]}}));
  window=new BrowserWindow({width:1440,height:960,title:management?'Sorna Manager':'Sorna Installer',webPreferences:{preload:path.join(__dirname,'preload.cjs'),additionalArguments:[management?'--sorna-management':'--sorna-installer'],contextIsolation:true,nodeIntegration:false,sandbox:true}});
  smokeStage('window-created');
  window.webContents.on('did-fail-load',(_event,code,_description,_url,isMainFrame)=>{if(isMainFrame){smokeStage('load-failed',{code});if(smokeMode)app.exit(1);}});
  window.webContents.on('render-process-gone',(_event,details)=>{smokeStage('renderer-gone',{reason:details.reason,exitCode:details.exitCode});if(smokeMode)app.exit(1);});
  window.on('close',event=>{if(activeJob||maintenanceBusy){event.preventDefault();window.minimize();}});
  setInterval(()=>{void runRenewals();},3600000).unref();
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  window.webContents.on('will-navigate',(event,url)=>{if(url!==trustedURL)event.preventDefault();});
  window.loadFile(home).catch(error=>{smokeStage('load-rejected',{code:error.code||'LOAD_FAILED'});if(smokeMode)app.exit(1);else console.error('Application page could not be loaded.');});
  ipcMain.handle('sorna:connection-info',event=>{trusted(event);const target=installedNodes.find(node=>node.id==='main')?.target;return target?{ip:target.ip,sshPort:target.sshPort,sshUsername:target.sshUsername}:null;});
  ipcMain.handle('sorna:admin-login',async(event,input)=>{
    trusted(event);if(!management)throw Error('Open the Windows management app to sign in');
    const target=targetSchema.parse(input?.target);
    await admin.login(target,input?.username,input?.password);
    let connection;
    try{
      connection=await ssh.connect(target,verify);
      const code=Buffer.from(fs.readFileSync(path.join(__dirname,'../remote/preflight.py'),'utf8')).toString('base64');
      const info=JSON.parse(await ssh.exec(connection,`${target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${code}'))"`,'',()=>{},30000));
      if(!info.installed||info.nodeId!=='main')throw Error('Connect to the installed main Sorna server');
      if(!sameEndpoint(installedNodes.find(node=>node.id==='main')?.target,target)){installedNodes=[{id:'main',target}];installedTunnels=[];}
      const attached=attachCredentials(installedNodes,installedTunnels,target);installedNodes=attached.nodes;installedTunnels=attached.tunnels;installedTarget=target;
      saveRegistry(path.join(registryHome,'cluster-registry.json'),installedNodes,installedTunnels);
    }catch(error){admin.clear();throw error;}finally{connection?.end();}
  });
  ipcMain.handle('sorna:admin-logout',async event=>{trusted(event);await admin.logout();installedTarget=null;installedNodes=loadRegistry(path.join(registryHome,'cluster-registry.json')).nodes;installedTunnels=[];});
  ipcMain.handle('sorna:copy',(event,text)=>{
    trusted(event);
    if(typeof text==='string')clipboard.writeText(text);
    return true;
  });
  ipcMain.handle('sorna:open-management',event=>{
    trusted(event);if(management)throw Error('Management app is already open');
    let executable=app.isPackaged?path.join(path.dirname(process.execPath),'Sorna Manager.exe'):process.execPath;
    if(!fs.existsSync(executable)){
      if(app.isPackaged && fs.existsSync(process.execPath)){
        executable = process.execPath;
      } else {
        throw Error('Install the Windows management app using Sorna Setup first');
      }
    }
    const args=app.isPackaged?['--sorna-management']:[app.getAppPath(),'--sorna-management'];
    require('node:child_process').spawn(executable,args,{detached:true,stdio:'ignore',windowsHide:true}).unref();
  });
  ipcMain.handle('sorna:open-web-panel',async (event,customUrl)=>{
    trusted(event);const job=Array.from(jobs.values()).at(-1);
    const targetUrl=(typeof customUrl==='string'&&customUrl.startsWith('http'))?customUrl:(job?.panelUrl||null);
    if(!targetUrl)throw Error('Finish the installation first');
    await shell.openExternal(targetUrl);
  });
  if(process.argv.includes('--sorna-smoke-test')){
    window.webContents.once('did-finish-load',async()=>{
      smokeStage('page-loaded');
      try{
        await new Promise(resolve=>setTimeout(resolve,1200));
        const result=await window.webContents.executeJavaScript("({title:document.title,text:document.body.innerText.slice(0,1500),bridgeMethods:Object.keys(window.sornaDesktop||{}),nodeExposed:typeof process!=='undefined',rootChildren:document.getElementById('root').children.length,product:window.sornaDesktop.product,visibleProductTabs:Array.from(document.querySelectorAll('[id^=tab-]')).filter(e=>e.getBoundingClientRect().width>0).length,passwordFields:document.querySelectorAll('input[type=password]').length})");
        const output=path.join(app.isPackaged?path.dirname(process.execPath):app.getAppPath(),'artifacts',management?'management-smoke':'installer-smoke');fs.mkdirSync(output,{recursive:true});
        fs.writeFileSync(path.join(output,'smoke-result.json'),JSON.stringify(result,null,2));
        fs.writeFileSync(path.join(output,'smoke-screenshot.png'),(await window.webContents.capturePage()).toPNG());
        clearTimeout(smokeTimer);smokeStage('inspection-finished',{rootChildren:result.rootChildren});
        app.exit(result.rootChildren>0&&!result.nodeExposed&&result.visibleProductTabs===0&&(!management||result.passwordFields>=2)?0:1);
      }catch(error){console.error(error);app.exit(1);}
    });
  }
  ipcMain.handle('sorna:ssh-test',async(event,target)=>{
    trusted(event);if(management)throw Error('Use the management sign-in form');let conn;const start=Date.now();
    try{
      if(maintenanceBusy)throw new Error('Wait for tunnel certificate maintenance to finish before changing SSH connections');
      // Connect to the address the user entered. Resolving a third-party free-DNS name
      // here would let that DNS (or a poisoned resolver) redirect the SSH credentials.
      conn=await ssh.connect({...target,sshHost:target.sshHost||target.ip},verify);
      const code=Buffer.from(fs.readFileSync(path.join(__dirname,'../remote/preflight.py'),'utf8')).toString('base64');
      const command=`${target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${code}'))"`;
      const info=JSON.parse(await ssh.exec(conn,command,'',()=>{},30000));
      const savedNode=installedNodes.find(node=>sameEndpoint(node.target,target));
      const savedEntry=installedTunnels.some(tunnel=>sameEndpoint(tunnel.entry.target,target));
      if(savedNode && (!info.installed || info.nodeId!==savedNode.id))throw new Error('The server identity no longer matches the stored cluster node');
      if(savedEntry && !info.tunnelInstalled)throw new Error('The stored tunnel entry is no longer installed on this server');
      if(info.installed && target.connectAsMain===true){
        if(info.nodeId!=='main')throw new Error('The selected server is an additional location, not the installed main node');
        const main=installedNodes.find(node=>node.id==='main');
        if(!sameEndpoint(main?.target,target)&&clientJournal().read())throw new Error('Resolve the pending client operation before switching to another main server');
        if(!sameEndpoint(main?.target,target)){installedNodes=[];installedTunnels=[];}
        installedTarget={...target};
      }
      const connected=attachCredentials(installedNodes,installedTunnels,target);
      installedNodes=connected.nodes;installedTunnels=connected.tunnels;
      setImmediate(()=>{void runRenewals();});
      return {success:true,status:'connected',latencyMs:Date.now()-start,osInfo:info.osInfo,architecture:info.architecture};
    }
    catch(err){
      const isHostDenied=err.message?.includes('verification failed')||err.message?.includes('Host denied');
      const isAuth=err.message?.includes('authentication')||err.message?.includes('All configured authentication methods failed');
      return {
        success:false,
        status:isAuth?'auth_failed':'unreachable',
        latencyMs:Date.now()-start,
        errorMessage:isHostDenied
          ?'کلید امنیتی سرور (SSH Fingerprint) توسط شما تایید نشد یا با کلید قبلی ذخیره‌شده متفاوت است.'
          :err.message
      };
    }finally{conn?.end();}
  });
  ipcMain.handle('sorna:free-domain',async(event,input)=>{trusted(event);if(management)throw Error('Open the separate installer');return freeDomain.allocate(input);});
  ipcMain.handle('sorna:plan',(event,input)=>{trusted(event);if(management)throw Error('Open the separate installer');const parsed=installation.safeParse(input);return parsed.success?{ok:true,ports:ports(parsed.data)}:{ok:false,error:parsed.error.issues.map(i=>i.message).join('\n')};});
  ipcMain.handle('sorna:install',(event,input)=>{trusted(event);if(management)throw Error('Open the separate installer');if(activeJob||maintenanceBusy)throw new Error('Installation or tunnel certificate maintenance is already running');if(clientJournal().read())throw new Error('Resolve the pending client operation before starting another installation');const draft=installation.parse(input);const job={id:randomUUID(),status:'running',events:[]};jobs.set(job.id,job);activeJob=job.id;setImmediate(()=>run(job,draft));return {jobId:job.id};});
  ipcMain.handle('sorna:status',event=>{trusted(event);const last=Array.from(jobs.values()).at(-1);return last?{jobId:last.id,status:last.status,events:last.events}:null;});
  ipcMain.handle('sorna:local-info',event=>{trusted(event);return require('./local-options.cjs').localInfo(app);});
  ipcMain.handle('sorna:local-options',(event,input)=>{
    trusted(event);const options=require('zod').z.object({autoStart:require('zod').z.boolean(),createShortcut:require('zod').z.boolean()}).strict().parse(input);
    return require('./local-options.cjs').applyLocalOptions(app,shell,options);
  });
  ipcMain.handle('sorna:reset-server-locks',async(event,input)=>{
    trusted(event);if(management)throw Error('Open the separate installer');
    if(activeJob)throw new Error('Wait for the active installation to stop before resetting locks');
    const t=targetSchema.parse(input);let conn;
    try{
      conn=await ssh.connect(t,verify);
      const command=`${t.sshUsername==='root'?'':'sudo -n '}sh -c "systemctl stop 'sorna-provision-*' 2>/dev/null; systemctl reset-failed 'sorna-provision-*' 2>/dev/null; rm -f '/root/sorna vpn/provision-launch.lock' '/root/sorna vpn/active-provision-job.json' '/root/sorna vpn/installation-access.lock' '/etc/sorna/installation-access.lock'; rm -rf '/root/sorna vpn/provisioning-jobs'; python3 -c \\"import pathlib, json; p = pathlib.Path('/etc/sorna/installation.json'); s = pathlib.Path('/etc/sorna/settings.json'); ((p.unlink(), s.unlink()) if p.exists() and json.loads(p.read_text()).get('state') == 'running' else None)\\" 2>/dev/null"`;
      await ssh.exec(conn,command,'',()=>{},30000);
      return {success:true};
    }catch(err){return {success:false,message:err.message};}finally{conn?.end();}
  });
  ipcMain.handle('sorna:rpc',async(event,request)=>{
    trusted(event);
    if(!management)throw Error('Management operations belong to the separate Windows app');
    try{await admin.require();}catch(error){window?.webContents.send('sorna:session-expired');throw error;}
    if(!installedTarget){
      if(/^get/.test(request.method))return [];
      if(request.method==='runDiagnostics')return {timestamp:Date.now(),overallStatus:'unavailable',items:[{id:'tcp-inbound',name:'Port 443 TCP Handshake (REALITY)',target:'127.0.0.1:443',status:'unavailable',explanation:'No installed server connected in this session.'},{id:'udp-wireguard',name:'WireGuard UDP Roundtrip',target:'127.0.0.1:51820',status:'unavailable',explanation:'No installed server connected in this session.'},{id:'sni-fallback',name:'SNI Fallback Camouflage',target:'yahoo.com:443',status:'unavailable',explanation:'No installed server connected in this session.'},{id:'dns-resolution',name:'DNS Resolution Check',target:'github.com:443',status:'unavailable',explanation:'No installed server connected in this session.'}],logs:['Diagnostics unavailable: No installed server connected in this session.']};
      throw new Error('Install and connect to a real server first');
    }
    const allowed=['updateWireguardPeer','deleteWireguardPeer','setWireguardPeerEnabled','rotateWireguardServerKey','getClientProfileBundle','getHysteriaTunnel','setHysteriaTunnel','getServers','getPanelAccess','getGlobalDns','restartServer','restartSshServices','setSshSessionLimit','setSshDaemonOptions','restartXrayServices','killSshSession','getClients','getProtocols','getXrayInbounds','getWireguardConfig','setWireguardMtu','setWireguardPort','setWireguardEndpoint','setWireguardDns','getSshConfig','applyXraySniffing','applyCustomXrayInbounds','toggleProtocol','getTunnels','updateTunnel','getRoutes','getRoutingState','applyRoutingRules','getCertificates','issueUserDomainCert','validateCertDns','renewCertificate','toggleCertAutoRenew','getLogs','clearLogs','getCountryProfiles','updateCountryProfile','getManagedDomains','createManagedDomain','createClient','deleteClient','updateClient','updateClientStatus','resetClientTraffic','configureDns','testDns','updatePanelAccess','runDiagnostics'];
    if(![...allowed,'removeTunnel','getTunnelDependencies','getApiAccess','rotateApiToken','revokeApiToken','testNodeSsh','registerExistingNode','getTrafficAnalytics','restartTunnel','testTunnel','renewTunnelCertificate','simulateInstalledRoute'].includes(request.method)||!Array.isArray(request.args)||JSON.stringify(request).length>65536)throw new Error('Unsupported operation');
    if(maintenanceBusy && !request.method.startsWith('get'))throw new Error('Tunnel certificate maintenance is in progress');
    if(request.method==='removeTunnel'){
      if(activeJob)throw new Error('Installation is in progress');
      maintenanceBusy=true;
      try{
        const result=await invokeNode(request,installedNodes,installedTarget,verify,ssh);
        if(result!==true)throw new Error('Tunnel removal was not acknowledged');
        const remaining=installedTunnels.filter(tunnel=>tunnel.id!==request.args[0]);
        saveRegistry(path.join(registryHome,'cluster-registry.json'),installedNodes,remaining);installedTunnels=remaining;
        return true;
      }finally{maintenanceBusy=false;}
    }
    if(['getClients','createClient','deleteClient','updateClient','updateClientStatus','resetClientTraffic'].includes(request.method)){
      const clientNodes=installedNodes.length?installedNodes:[{id:'main',target:installedTarget}];
      if(request.method==='getClients')return clusterClients(request,clientNodes,verify,ssh);
      if(activeJob)throw new Error('Installation is in progress');
      maintenanceBusy=true;
      try{
        if(clientJournal().read())await recoverDeletion(clientJournal(),clientNodes,verify,ssh);
        return await clusterClients(request,clientNodes,verify,ssh,clientJournal());
      }
      finally{maintenanceBusy=false;}
    }
    if(request.method==='renewCertificate'&&installedNodes.length>1){
      if(activeJob)throw new Error('Installation is in progress');
      maintenanceBusy=true;
      const context={id:'cluster-public-certificate',entry:installedNodes[0],exit:installedNodes[1]};
      try{
        // Check reachability and reconcile pending changes before renewing the main certificate.
        await distributeCertificate(installedNodes,verify,ssh);
        const renewed=await invokeNode(request,installedNodes,installedTarget,verify,ssh);
        await distributeCertificate(installedNodes,verify,ssh);
        maintenanceLog(context,'Main certificate renewal checked and shared certificate distribution completed');
        return renewed;
      }catch(error){maintenanceLog(context,'Cluster public certificate renewal or distribution failed: '+error.message,true);throw error;}
      finally{maintenanceBusy=false;}
    }
    if(request.method==='renewTunnelCertificate'){
      if(request.args.length!==1||typeof request.args[0]!=='string')throw new Error('One installed tunnel ID is required');
      const tunnel=installedTunnels.find(item=>item.id===request.args[0]);
      if(!tunnel)throw new Error('The selected tunnel is not connected');
      if(activeJob)throw new Error('Installation is in progress');
      maintenanceBusy=true;
      try{const result=await renewStoredTunnel(tunnel,true);maintenanceLog(tunnel,'Tunnel certificates manually renewed on both nodes');return result;}
      catch(error){maintenanceLog(tunnel,'Manual tunnel certificate renewal failed: '+error.message,true);throw error;}
      finally{maintenanceBusy=false;}
    }
    if(['restartTunnel','testTunnel'].includes(request.method)){
      if(request.args.length!==1 || typeof request.args[0]!=='string')throw new Error('One installed tunnel ID is required');
      if(request.method==='restartTunnel')return restartTunnel(request.args[0],installedTunnels,verify,ssh);
      const tunnel=installedTunnels.find(item=>item.id===request.args[0]);
      if(!tunnel)throw new Error('The selected tunnel is not connected in this installation session');
      const [row]=await collectTunnels([tunnel],node=>executeTunnel(node,{operation:'health'},verify,ssh));
      if(row.status!=='healthy')throw new Error('Both tunnel nodes did not pass service and TLS checks');
      return true;
    }
    if(request.method==='getTunnels')return invokeNode(request,installedNodes,installedTarget,verify,ssh);
    if(request.method==='getServers')return invokeNode(request,installedNodes,installedTarget,verify,ssh);
    const result=await invokeNode(request,installedNodes,installedTarget,verify,ssh);
    if(request.method==='getLogs'||request.method==='clearLogs')return [...maintenanceLogs,...result].sort((a,b)=>b.timestamp.localeCompare(a.timestamp)).slice(0,1000);
    return result;
  });
}).catch(error=>{
  smokeStage('startup-rejected',{code:error.code||'STARTUP_FAILED'});
  console.error('Application startup failed:',error.message);
  if(smokeMode)app.exit(1);
});
app.on('window-all-closed',()=>{if(!activeJob&&!maintenanceBusy)app.quit();});
app.on('before-quit',event=>{if(activeJob||maintenanceBusy){event.preventDefault();dialog.showMessageBox({type:'warning',message:'Installation or certificate maintenance is running. Keep the application open until it finishes.'});}});












