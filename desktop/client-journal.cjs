const fs=require('node:fs');
const path=require('node:path');
const {randomBytes}=require('node:crypto');
const {z}=require('zod');
const {publishSharedSubscription}=require('./shared-subscription.cjs');
const record=z.object({method:z.enum(['createClient','deleteClient','updateClient','updateClientStatus','resetClientTraffic']).default('deleteClient'),id:z.string().regex(/^[0-9a-f]{32}$/),clientId:z.string().regex(/^cli-[0-9a-f]{16}$/),phase:z.enum(['applying','committing','publishing']),nodes:z.array(z.object({id:z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),ip:z.string().min(1).max(253),sshPort:z.number().int().min(1).max(65535),operationId:z.string().regex(/^[0-9a-f]{32}$/),coordinator:z.boolean().optional(),revision:z.string().regex(/^[0-9a-f]{64}$/).optional()}).strict()).min(1).max(13)}).strict().refine(value=>value.phase!=='publishing'||value.method==='createClient',{message:'Only creation operations can publish a subscription'}).refine(value=>value.method==='createClient'||value.nodes.every(node=>!!node.revision),{message:'Existing-account operations require prior revisions'}).refine(value=>value.nodes.every(node=>!node.coordinator||(value.method==='createClient'&&node.id==='main'))&&value.nodes.some(node=>!node.coordinator),{message:'Invalid subscription coordinator role'});
function journal(file){
  return {
    read(){if(!fs.existsSync(file))return null;if(fs.statSync(file).size>16384)throw Error('Client operation journal is oversized');return record.parse(JSON.parse(fs.readFileSync(file,'utf8')));},
    write(value){
      const data=record.parse(value);fs.mkdirSync(path.dirname(file),{recursive:true});const temp=file+'.'+randomBytes(8).toString('hex')+'.tmp';
      try{fs.writeFileSync(temp,JSON.stringify(data),{mode:0o600,flag:'wx'});fs.renameSync(temp,file);}
      finally{if(fs.existsSync(temp))fs.unlinkSync(temp);}
    },
    clear(){if(fs.existsSync(file))fs.unlinkSync(file);}
  };
}
async function recoverDeletion(log,nodes,verify,transport){
  const record=log.read();if(!record)return false;
  const prepared=[];
  async function rpc(item,method,args=[]){
    const command=`${item.node.target.sshUsername==='root'?'':'sudo -n '}python3 /usr/local/lib/sorna/control_plane.py rpc`;
    const response=JSON.parse(await transport.exec(item.connection,command,JSON.stringify({method,args}),()=>{},120000));
    if(response.error)throw Error(response.error);return response.result;
  }
  try{
    for(const saved of record.nodes){
      const node=nodes.find(item=>item.id===saved.id);if(!node)throw Error('Pending client operation references an unavailable node');
      if(node.target.ip.toLowerCase()!==saved.ip.toLowerCase()||node.target.sshPort!==saved.sshPort)throw Error('Pending operation belongs to a different cluster endpoint');
      const connection=await transport.connect(node.target,verify),item={node,connection,saved,coordinator:!!saved.coordinator};prepared.push(item);
      if((await rpc(item,'getNodeIdentity'))?.nodeId!==node.id)throw Error('Pending operation node identity changed');
    }
    if(record.method==='resetClientTraffic'){
      if(record.nodes.length!==1||record.phase!=='applying')throw Error('Invalid pending traffic reset');
      const item=prepared[0];
      if(await rpc(item,'resetClientTraffic',[record.clientId,item.saved.revision,item.saved.operationId])!==true)throw Error('Pending traffic reset was not acknowledged');
      log.clear();return true;
    }
    for(const item of [...prepared].reverse()){
      const creating=record.method==='createClient',editing=!creating&&record.method!=='deleteClient';
      if(creating){if(item.coordinator)continue;if(record.phase!=='publishing')await rpc(item,record.phase==='applying'?'discardCreatedClient':'commitCreatedClient',[record.clientId,item.saved.operationId]);continue;}
      if(!item.saved.revision)throw Error('Pending change revision is missing');
      if(record.phase==='applying'){
        if(editing)await rpc(item,'restoreClientChange',[record.clientId,item.saved.operationId,item.saved.revision]);
        else{
          const current=(await rpc(item,'getClients')).find(client=>client.id===record.clientId);
          if(!current)await rpc(item,'restoreDeletedClient',[record.clientId,item.saved.operationId]);
          else if(current.clientRevision!==item.saved.revision)throw Error('A newer client account prevents pending deletion recovery');
        }
      }
      await rpc(item,editing?'commitClientChange':'commitDeletedClient',[record.clientId,item.saved.operationId]);
    }
    if(record.method==='createClient'&&record.phase!=='applying'){
      log.write({...record,phase:'publishing'});
      await publishSharedSubscription(prepared,rpc,record.clientId);
    }
    log.clear();return true;
  }finally{for(const item of prepared)item.connection.end();}
}
module.exports={journal,recoverDeletion};
