const fs=require('node:fs');
const path=require('node:path');
const ssh=require('./ssh.cjs');

function pythonCommand(node,source){
  const code=Buffer.from(source).toString('base64');
  return `${node.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${code}'))"`;
}

async function deployTunnel(plan,nodes,notify=()=>{},transport=ssh,commit=async()=>{}){
  const entry=nodes.find(node=>node.id==='tunnel-entry'),exit=nodes.find(node=>node.id===plan.exitServerId);
  if(!entry||!exit)throw Error('Prepared entry and exit connections are required');
  if(!['standard','reverse'].includes(plan.mode))throw Error('Invalid tunnel mode');
  const builtin=['vless-reality','vless-ws-tls','trojan-tls','wireguard','ssh-direct','ssh-tls','shadowsocks-2022','hysteria2'];
  const custom=Object.keys(plan.ports||{}).filter(tag=>!builtin.includes(tag));
  if(custom.length){
    const source="import json,pathlib,sys\np=json.load(sys.stdin);rows=json.loads(pathlib.Path('/etc/sorna/xray.json').read_text()).get('inbounds',[]);types={}\nfor tag,port in p['targets'].items():\n matches=[row for row in rows if row.get('tag')==tag]\n if len(matches)!=1 or matches[0].get('protocol') not in ['vless','trojan','vmess','shadowsocks'] or type(matches[0].get('port')) is not int or matches[0]['port']!=port:raise ValueError('Installed tunnel target does not match')\n types[tag]=matches[0]['protocol']\nprint(json.dumps(types))";
    const targets=Object.fromEntries(custom.map(tag=>[tag,(plan.targetPorts||plan.ports)[tag]]));
    const actual=JSON.parse(await transport.exec(exit.connection,pythonCommand(exit,source),JSON.stringify({targets}),()=>{},30000));
    if(!actual||typeof actual!=='object'||Array.isArray(actual)||Object.keys(actual).length!==custom.length||custom.some(tag=>!['vless','trojan','vmess','shadowsocks'].includes(actual[tag])||(plan.protocolTypes?.[tag]!==undefined&&plan.protocolTypes[tag]!==actual[tag])))throw Error('Installed tunnel protocol identity differs from requested configuration');
    plan={...plan,protocolTypes:{...plan.protocolTypes,...actual}};
  }
  const files={};
  for(const name of ['tunnel_config.py','tunnel_binary.py','tunnel_pki.py','tunnel_deploy.py','tunnel_firewall.py'])files[name]=fs.readFileSync(path.join(__dirname,'../remote',name),'utf8');
  const upload="import json,pathlib,sys\np=pathlib.Path('/usr/local/lib/sorna');p.mkdir(parents=True,exist_ok=True)\nfor name,source in json.load(sys.stdin).items():\n if name not in ['tunnel_config.py','tunnel_binary.py','tunnel_pki.py','tunnel_deploy.py','tunnel_firewall.py']:raise ValueError('Invalid module')\n f=p/name;t=f.with_suffix('.tmp');t.write_text(source);t.chmod(0o700);t.replace(f)\n w=pathlib.Path('/root/sorna vpn');w.mkdir(mode=0o700,parents=True,exist_ok=True);g=w/name;g.write_text(source);g.chmod(0o700)\n";
  const execute=async(node,payload)=>{
    const result=JSON.parse(await transport.exec(node.connection,`${node.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import os,sys,runpy;os.chdir('/root/sorna vpn');sys.path.insert(0,'/usr/local/lib/sorna');runpy.run_path('/usr/local/lib/sorna/tunnel_deploy.py',run_name='__main__')"`,JSON.stringify(payload),()=>{},180000));
    if(result.error)throw Error(result.error);return result.result;
  };
  for(const node of [entry,exit]){
    notify({id:'tunnel-upload-'+node.id,status:'running',serverTarget:node.target.ip});
    await transport.exec(node.connection,pythonCommand(node,upload),JSON.stringify(files),()=>{},60000);
  }
  const credentialSource="import json,sys\nsys.path.insert(0,'/usr/local/lib/sorna')\nfrom tunnel_pki import generate_credentials\nprint(json.dumps(generate_credentials()))";
  const credentials=JSON.parse(await transport.exec(exit.connection,pythonCommand(exit,credentialSource),'',()=>{},120000));
  const staged=[];const activated=[];
  const server=plan.mode==='standard'?exit:entry;
  try{
    for(const node of [server,server===entry?exit:entry]){
      const side=node===entry?'entry':'exit',role=node===server?'server':'client';
      const result=await execute(node,{operation:'stage',mode:plan.mode,side,entryHost:entry.target.ip,exitHost:exit.target.ip,relayPort:plan.relayPort,ports:plan.ports,...(plan.targetPorts?{targetPorts:plan.targetPorts}:{}),...(plan.protocolTypes?{protocolTypes:plan.protocolTypes}:{}),credentials:credentials[role]});
      staged.push({node,generation:result.generation});
    }
    for(const item of staged){
      // Record attempts before RPC so an ambiguous disconnect is recoverable.
      activated.push(item);await execute(item.node,{operation:'activate',generation:item.generation,...(item.node.generation?{expectedPrevious:item.node.generation}:{})});
    }
    for(const item of staged)await execute(item.node,{operation:'health'});
    const generations={entryGeneration:staged.find(item=>item.node===entry).generation,exitGeneration:staged.find(item=>item.node===exit).generation};
    await commit(generations);
    notify({id:'tunnel-services',status:'completed',serverTarget:entry.target.ip});
    return generations;
  }catch(error){
    const failed=[];
    for(const item of activated.reverse()){
      try{await execute(item.node,{operation:'restore',generation:item.generation});}catch{failed.push(item.node.id);}
    }
    if(failed.length)throw Error('Tunnel deployment failed; inspect recovery on '+failed.join(', '));
    throw error;
  }
}
async function deployRegisteredTunnel(plan,nodes,controlPlaneSource,notify=()=>{},transport=ssh,register=require('./tunnel-registration.cjs').registerTunnel){
  // Registry failure must stay inside the same service rollback boundary.
  return deployTunnel(plan,nodes,notify,transport,generations=>register(plan,nodes,generations,controlPlaneSource,transport));
}
module.exports={deployTunnel,deployRegisteredTunnel};

