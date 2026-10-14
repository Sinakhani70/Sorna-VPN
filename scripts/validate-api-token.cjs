const fs=require('node:fs');
const ssh=require('../desktop/ssh.cjs');
async function main(){
  const input=JSON.parse(fs.readFileSync(0,'utf8'));
  const url=new URL(input.apiBase);
  if(url.protocol!=='https:'||url.username||url.password||url.pathname!=='/'||url.search||url.hash)throw Error('HTTPS panel origin required');
  const connection=await ssh.connect(input.target,(_,fingerprint)=>fingerprint===input.fingerprint);
  const code=`import importlib.util,json,pathlib,sys,urllib.request,urllib.error
spec=importlib.util.spec_from_file_location('installed_plane','/usr/local/lib/sorna/control_plane.py')
p=importlib.util.module_from_spec(spec);sys.modules[spec.name]=p;spec.loader.exec_module(p)
base=json.load(sys.stdin)['apiBase'].rstrip('/')
if p.rpc('getApiAccess',[])['enabled']:raise ValueError('An existing API token is active; refusing to rotate it for a smoke test')
checks=[]
def request(token,method):
 data=json.dumps({'method':method,'args':[]}).encode()
 req=urllib.request.Request(base+'/api/rpc',data=data,headers={'Content-Type':'application/json','Authorization':'Bearer '+token})
 try:
  with urllib.request.urlopen(req,timeout=30) as response:return response.status,json.load(response)
 except urllib.error.HTTPError as error:return error.code,json.load(error)
try:
 token=p.rpc('rotateApiToken',[])['token']
 if token in (p.ROOT/'api-token.json').read_text():raise ValueError('Plaintext token persisted')
 status,result=request(token,'getServers')
 if status!=200 or not isinstance(result.get('result'),list):raise ValueError('HTTPS bearer inventory failed')
 checks.append({'check':'HTTPS bearer inventory','status':'PASS','serverCount':len(result['result'])})
 status,_=request(token,'rotateApiToken')
 if status!=403:raise ValueError('Token scope escape was not rejected')
 checks.append({'check':'Token scope isolation','status':'PASS'})
 previous=token;token=p.rpc('rotateApiToken',[])['token']
 if request(previous,'getServers')[0]!=401:raise ValueError('Rotated token remained valid')
 if request(token,'getServers')[0]!=200:raise ValueError('Replacement token failed')
 checks.append({'check':'Rotation rejects previous token','status':'PASS'})
 p.rpc('revokeApiToken',[])
 if request(token,'getServers')[0]!=401:raise ValueError('Revoked token remained valid')
 checks.append({'check':'Revocation','status':'PASS'})
finally:p.rpc('revokeApiToken',[])
print(json.dumps({'checks':checks,'tokenLeftActive':p.rpc('getApiAccess',[])['enabled']}))
`;
  try{
    const quotedCode="'"+code.replace(/'/g,"'\\''")+"'";
    const result=JSON.parse(await ssh.exec(connection,'python3 -c '+quotedCode,JSON.stringify({apiBase:url.origin}),()=>{},180000));
    const report={checkedAt:new Date().toISOString(),...result};
    fs.mkdirSync('artifacts/feature-validation',{recursive:true});
    fs.writeFileSync('artifacts/feature-validation/api-token-live.json',JSON.stringify(report,null,2));
    console.log(JSON.stringify(report));
  }finally{connection.end();}
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});
