const fs=require('node:fs');const path=require('node:path');const ssh=require('../desktop/ssh.cjs');
async function main(){
 const input=JSON.parse(fs.readFileSync(0,'utf8'));const conn=await ssh.connect(input.target,(_,fp)=>fp===input.fingerprint);
 try{
  const prepare="import pathlib,subprocess,time; p=pathlib.Path('/etc/sorna'); t=p/'tunnel'\nif p.exists() and not (p/'settings.json').exists():\n if {x.name for x in p.iterdir()}!={'tunnel'} or (t/'current').exists() or (t/'current').is_symlink():raise ValueError('Unexpected prior state; inspect before installation')\n if subprocess.run(['systemctl','is-active','--quiet','sorna-tunnel'],capture_output=True).returncode==0:raise ValueError('Tunnel is still active')\n t.rename(pathlib.Path('/etc')/('sorna-tunnel-validation-'+str(time.time_ns())));p.rmdir()\nprint('LOCATION_PREPARED')";
  console.log(await ssh.exec(conn,"python3 -c '"+prepare.replace(/'/g,"'\\''")+"'",'',()=>{},30000));
  const webAssets={};function collect(folder,prefix=''){for(const entry of fs.readdirSync(folder,{withFileTypes:true})){const name=prefix+entry.name;if(entry.isDirectory())collect(path.join(folder,entry.name),name+'/');else webAssets[name]=fs.readFileSync(path.join(folder,entry.name)).toString('base64');}}collect('dist');
  const provisionSource=fs.readFileSync('remote/provision.py','utf8');
  const draft={mainServer:input.target,nodeId:'exit-de',nodeMetadata:{location:'Germany',countryCode:'DE'},selectedProtocolIds:['vless-reality','wireguard','ssh-direct'],ports:{'vless-reality':18443,wireguard:51820,'ssh-direct':2222},dns:{preset:'system',primaryDns:'',secondaryDns:'',customServers:[],enableDoh:false,enableDot:false},webPanel:{username:input.adminUsername,password:input.adminPassword,confirmPassword:input.adminPassword,port:18445,domain:'',enableTls:false},controlPlaneSource:fs.readFileSync('remote/control_plane.py','utf8'),provisionSource,webAssets};
  const encoded=Buffer.from(provisionSource).toString('base64');
  await ssh.exec(conn,`python3 -c "import base64;exec(base64.b64decode('${encoded}'))"`,JSON.stringify(draft),line=>{try{const e=JSON.parse(line);console.log(JSON.stringify({step:e.id,status:e.status,title:e.title,message:e.message}));}catch{}},1800000);
  console.log('SECOND_LOCATION_INSTALLED');
 }finally{conn.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
