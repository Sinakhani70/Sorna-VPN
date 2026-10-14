const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified host pin required');
  const conn=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint);
  const source=`import json,pathlib,sys,tempfile,subprocess
payload=json.load(sys.stdin)
namespace={'__name__':'bundle_validation'}
exec(compile(payload['provision'],'provision.py','exec'),namespace)
workspace=pathlib.Path('/root/sorna vpn')
if workspace.is_symlink() or not workspace.is_dir():raise ValueError('Managed installation workspace required')
with tempfile.TemporaryDirectory(prefix='runtime-bundle-check-',dir=str(workspace)) as folder:
 destination=pathlib.Path(folder)/'runtime';destination.mkdir()
 original=destination/'tunnel_config.py';original.write_text('# previous installation fixture')
 worker="import json,os,signal,sys,pathlib;p=json.load(sys.stdin);n={'__name__':'interrupted_bundle'};exec(compile(p['provision'],'provision.py','exec'),n);n['run']=lambda *a,**k:os.kill(os.getpid(),signal.SIGKILL);n['install_runtime_modules'](p['modules'],pathlib.Path(p['destination']))"
 interrupted=subprocess.run(['python3','-c',worker],input=json.dumps(dict(payload,destination=str(destination))),text=True,capture_output=True,timeout=20)
 if interrupted.returncode!=-9 or not (destination/'.runtime-bundle-pending.json').is_file():raise ValueError('Crash injection did not reach durable journal')
 namespace['recover_runtime_modules'](destination)
 if original.read_text()!='# previous installation fixture' or sorted(p.name for p in destination.iterdir())!=['tunnel_config.py']:raise ValueError('Interrupted installation was not restored')
 namespace['install_runtime_modules'](payload['modules'],destination)
print(json.dumps({'status':'PASS','check':'isolated Ubuntu runtime bundle import','crashRecoveryVerified':True,'modules':sorted(payload['modules']),'installedServicesChanged':False}))
`;
  try{
    const modules=Object.fromEntries(['tunnel_config.py','tunnel_binary.py','tunnel_pki.py','tunnel_deploy.py','tunnel_firewall.py'].map(name=>[name,fs.readFileSync('remote/'+name,'utf8')]));
    const command=`${input.target.sshUsername==='root'?'':'sudo -n '}python3 -c "import base64;exec(base64.b64decode('${Buffer.from(source).toString('base64')}'))"`;
    const result=JSON.parse(await ssh.exec(conn,command,JSON.stringify({provision:fs.readFileSync('remote/provision.py','utf8'),modules}),()=>{},30000));
    fs.writeFileSync('artifacts/feature-validation/runtime-bundle-ubuntu.json',JSON.stringify({...result,checkedAt:new Date().toISOString()},null,2));
    console.log(JSON.stringify(result));
  }finally{conn.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
