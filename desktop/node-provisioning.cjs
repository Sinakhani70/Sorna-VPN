const {ports}=require('./validation.cjs');
const ssh=require('./ssh.cjs');
const fs=require('node:fs');
const path=require('node:path');
const {runProvisioningJob}=require('./provisioning-job.cjs');

function runtimeModules(){
  return Object.fromEntries(['tunnel_config.py','tunnel_binary.py','tunnel_pki.py','tunnel_deploy.py','tunnel_firewall.py'].map(name=>[name,fs.readFileSync(path.join(__dirname,'../remote',name),'utf8')]));
}

async function provisionNodes(draft,nodes,sources,notify=()=>{},transport=ssh,options={}){
  const locations=nodes.filter(node=>node.id!=='tunnel-entry');
  if(locations[0]?.id!=='main')throw Error('Main server must be provisioned first');
  const installed=[];let certificateMaterial;
  const remoteModules=runtimeModules();
  const allowedSources={};
  for(const name of ['provisionSource','controlPlaneSource','webAssets','hysteriaArtifacts','certificateMaterial']){
    if(Object.hasOwn(sources,name))allowedSources[name]=sources[name];
  }
  const needsTls=draft.webPanel.enableTls||draft.selectedProtocolIds.some(protocol=>['vless-ws-tls','trojan-tls','ssh-tls','hysteria2'].includes(protocol));
  for(const node of locations){
    // Authentication stays on the SSH transport. Ubuntu only needs these node fields.
    const nodeConfig={ip:node.target.ip,sshPort:node.target.sshPort,...(node.target.name?{name:node.target.name}:{})};
    const nodeDraft={...draft,mainServer:nodeConfig,multiLocationEnabled:false,additionalServers:[],tunnelEnabled:false};
    delete nodeDraft.tunnelServer;
    const payload={...nodeDraft,ubuntuPrepared:node.ubuntuPrepared===true,ports:ports(nodeDraft),...allowedSources,remoteModules,...(certificateMaterial?{certificateMaterial}:{}),nodeId:node.id,nodeMetadata:node.metadata||{}};
    await runProvisioningJob(node,payload,transport,notify,options);
    installed.push({id:node.id,target:node.target,ports:payload.ports});
    if(node.id==='main'&&needsTls&&locations.length>1){
      const source="import json,pathlib,sys\nd=json.load(sys.stdin)['domain'];p=pathlib.Path('/etc/letsencrypt/live')/d\nprint(json.dumps({'domain':d,'fullchain':(p/'fullchain.pem').read_text(),'privateKey':(p/'privkey.pem').read_text()}))";
      const encoded=Buffer.from(source).toString('base64');
      certificateMaterial=JSON.parse(await transport.exec(node.connection,`${node.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${encoded}'))"`,JSON.stringify({domain:draft.webPanel.domain}),()=>{},30000));
    }
  }
  return installed;
}
module.exports={provisionNodes};
