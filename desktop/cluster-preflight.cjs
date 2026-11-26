const fs=require('node:fs');
const path=require('node:path');
const {target,ports}=require('./validation.cjs');
const ssh=require('./ssh.cjs');

function targets(draft){
  const nodes=[{id:'main',target:target.parse(draft.mainServer)}];
  if(draft.multiLocationEnabled){
    for(const node of draft.additionalServers||[]){
      if(typeof node.id!=='string'||!(/^[A-Za-z0-9_-]{1,80}$/).test(node.id)||node.id==='tunnel-entry'||nodes.some(n=>n.id===node.id))throw Error('Invalid, reserved or duplicate location identifier');
      nodes.push({id:node.id,target:target.parse(node),metadata:{location:node.location||'',countryCode:node.countryCode||'UN'}});
    }
  }
  if(draft.tunnelEnabled){
    if(!['standard','reverse'].includes(draft.tunnelServer?.tunnelType))throw Error('Invalid tunnel type');
    if(!nodes.some(n=>n.id===draft.tunnelServer.exitServerId))throw Error('Tunnel exit must be an enabled location');
    nodes.push({id:'tunnel-entry',target:target.parse(draft.tunnelServer)});
  }
  const hosts=new Set();
  for(const node of nodes){const host=node.target.ip.toLowerCase();if(hosts.has(host))throw Error('Each location and tunnel entry must use a distinct host');hosts.add(host);}
  return nodes;
}

async function preflightAll(draft,verify,notify=()=>{},transport=ssh){
  const nodes=targets(draft);const opened=[];
  const code=Buffer.from(fs.readFileSync(path.join(__dirname,'../remote/preflight.py'),'utf8')).toString('base64');
  try{
    for(const node of nodes){
      notify({id:node.id,status:'running',serverTarget:node.target.ip});
      const connection=await transport.connect(node.target,verify);opened.push({...node,connection});
      const command=`${node.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${code}'))"`;
      const requestedPorts=node.id==='tunnel-entry'?undefined:{...ports({...draft,mainServer:node.target}),panel:draft.webPanel.port};
      const info=JSON.parse(await transport.exec(connection,command,JSON.stringify(requestedPorts?{ports:requestedPorts}:{}),()=>{},30000));
      if(info.installed&&info.nodeId!==node.id)throw Error('The installed node identity differs from the selected location: '+node.id);
      if(info.installed&&node.id!=='tunnel-entry'){
        const actual=info.assignments,expectedPorts=ports({...draft,mainServer:node.target});
        if(!actual||!Array.isArray(actual.selectedProtocolIds)||!actual.ports||typeof actual.ports!=='object'||Array.isArray(actual.ports)||Object.entries(actual.ports).some(([name,port])=>expectedPorts[name]!==port)||actual.selectedProtocolIds.some(name=>!draft.selectedProtocolIds.includes(name))||(node.id!=='main'&&(actual.domain!==draft.webPanel.domain||actual.panelPort!==draft.webPanel.port||actual.panelTls!==draft.webPanel.enableTls)))throw Error('Existing protocol, domain, port or TLS assignments require migration on '+node.id+'; installation has not started');
      }
      opened.at(-1).info=info;notify({id:node.id,status:'completed',serverTarget:node.target.ip});
    }
    return opened;
  }catch(error){for(const node of opened)node.connection.end();throw error;}
}
module.exports={targets,preflightAll};
