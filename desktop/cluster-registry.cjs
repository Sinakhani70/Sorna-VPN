const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {isIP}=require('node:net');
const {z}=require('zod');
const publicTarget=z.object({
  ip:z.string().min(1).max(253).refine(value=>!!isIP(value)||/^(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(value)),
  sshPort:z.number().int().min(1).max(65535),sshUsername:z.string().regex(/^[a-z_][a-z0-9_-]{0,31}$/i),authMethod:z.enum(['password','private_key']),name:z.string().max(120).optional()
}).strict();
const node=z.object({id:z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),target:publicTarget,ports:z.record(z.string(),z.number().int().min(1).max(65535)).optional()}).strict();
const tunnelSide=node.extend({generation:z.string().regex(/^generation-[a-f0-9]{24}$/)}).strict();
const schema=z.object({version:z.literal(1),nodes:z.array(node).min(1).max(13),tunnels:z.array(z.object({id:z.string().max(80),name:z.string().max(120),type:z.enum(['standard','reverse']),entry:tunnelSide,exit:tunnelSide}).strict()).max(12)}).strict().superRefine((value,context)=>{
  if(value.nodes[0].id!=='main'||new Set(value.nodes.map(item=>item.id)).size!==value.nodes.length)context.addIssue({code:'custom',message:'Invalid cluster node identities'});
  for(const tunnel of value.tunnels)if(!value.nodes.some(item=>item.id===tunnel.exit.id&&sameEndpoint(item.target,tunnel.exit.target)))context.addIssue({code:'custom',message:'Tunnel exit is outside the stored cluster'});
});
function sameEndpoint(a,b){return a?.ip?.toLowerCase()===b?.ip?.toLowerCase()&&a?.sshPort===b?.sshPort;}
function publicNode(item){
  const {ip,sshPort,sshUsername,authMethod,name}=item.target;
  return {id:item.id,target:{ip,sshPort,sshUsername,authMethod,...(name?{name}:{})},...(item.ports?{ports:item.ports}:{}),...(item.generation?{generation:item.generation}:{})};
}
function saveRegistry(file,nodes,tunnels){
  const value=schema.parse({version:1,nodes:nodes.map(publicNode),tunnels:tunnels.map(item=>({id:item.id,name:item.name,type:item.type,entry:publicNode(item.entry),exit:publicNode(item.exit)}))});
  fs.mkdirSync(path.dirname(file),{recursive:true});const temporary=file+'.'+randomUUID()+'.tmp';
  try{fs.writeFileSync(temporary,JSON.stringify(value),{mode:0o600,flag:'wx'});fs.renameSync(temporary,file);}
  finally{if(fs.existsSync(temporary))fs.unlinkSync(temporary);}
}
function loadRegistry(file){
  if(!fs.existsSync(file))return {nodes:[],tunnels:[]};
  if(fs.statSync(file).size>65536)throw Error('Stored cluster metadata exceeds its size limit');
  const value=schema.parse(JSON.parse(fs.readFileSync(file,'utf8')));
  return {nodes:value.nodes,tunnels:value.tunnels};
}
function attachCredentials(nodes,tunnels,target){
  const update=item=>sameEndpoint(item.target,target)?{...item,target:{...item.target,sshUsername:target.sshUsername,authMethod:target.authMethod,sshPassword:target.sshPassword,privateKey:target.privateKey}}:item;
  return {nodes:nodes.map(update),tunnels:tunnels.map(item=>({...item,entry:update(item.entry),exit:update(item.exit)}))};
}
module.exports={loadRegistry,saveRegistry,attachCredentials,sameEndpoint};
