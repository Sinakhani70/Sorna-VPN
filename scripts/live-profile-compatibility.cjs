const fs=require('node:fs'),path=require('node:path');
const ssh=require('../desktop/ssh.cjs');
async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  const connection=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  async function python(source,timeout=120000){return ssh.exec(connection,'python3 -',source,()=>{},timeout);}
  try{
    const setup=await python(`import sys,json
sys.path.insert(0,'/usr/local/lib/sorna')
import control_plane as p
p.rpc('setWireguardMtu',[1280])
changed=0
for c in p.rpc('getClients',[]):
 if c.get('wgPrivateKey') and c.get('wgClientMtu')!=1280:
  p.rpc('updateWireguardPeer',[c['id'],{'clientMtu':1280},c['clientRevision']]);changed+=1
inventory=p.rpc('getWireguardConfig',[])
assert inventory['mtu']==1280
print(json.dumps({'serverMtu':inventory['mtu'],'updatedPeers':changed}))
`);console.log('WIREGUARD_MTU',setup.trim());
    const account=JSON.parse(await ssh.exec(connection,'python3 /usr/local/lib/sorna/control_plane.py rpc',JSON.stringify({method:'getClients',args:[]}))).result.find(row=>row.id===input.clientId);
    if(!account?.wireguardConfig)throw Error('Explicit test account has no WireGuard profile');
    if(input.testWindowsImport){
      const name='sorna-qr-smoke',directory='C:\\Program Files\\WireGuard\\Data\\Configurations';
      const plain=path.join(directory,name+'.conf'),encrypted=plain+'.dpapi';
      if(fs.existsSync(plain)||fs.existsSync(encrypted))throw Error('Windows test profile already exists; will not replace it');
      let created=false;
      try{
        fs.writeFileSync(plain,account.wireguardConfig,{encoding:'utf8',flag:'wx',mode:0o600});created=true;
        const deadline=Date.now()+20000;
        while(!fs.existsSync(encrypted)&&Date.now()<deadline)await new Promise(resolve=>setTimeout(resolve,250));
        if(!fs.existsSync(encrypted)||fs.existsSync(plain)||fs.statSync(encrypted).size===0)throw Error('Official Windows WireGuard did not accept/encrypt the exported configuration');
        console.log('OFFICIAL_WINDOWS_WIREGUARD_IMPORT_PASS');
      }finally{
        if(created)for(const file of [plain,encrypted])if(fs.existsSync(file))fs.unlinkSync(file);
      }
    }
    const smoke=fs.readFileSync('tests/wireguard-server-smoke.py','utf8').replace("if __name__=='__main__':main()",`if __name__=='__main__':\n sys.argv=['smoke',${JSON.stringify(input.clientId)}];main()`);
    console.log((await python(smoke)).trim());
  }finally{connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
