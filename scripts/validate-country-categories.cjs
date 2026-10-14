// Validate candidate country rules against installed data and the actual Xray binary.
// No production configuration is written or service restarted.
const fs=require('node:fs'),crypto=require('node:crypto'),ssh=require('../desktop/ssh.cjs');
(async()=>{
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 if(!/^SHA256:[A-Za-z0-9+/]{43}$/.test(input.fingerprint||''))throw Error('Verified SSH identity required');
 const source=fs.readFileSync('remote/control_plane.py','utf8');
 const code=`import sys,json,pathlib,tempfile,os,subprocess,hashlib
d=json.loads(sys.stdin.readline());sys.path.insert(0,'/usr/local/lib/sorna')
scope={'__name__':'country_validation'};exec(compile(d['source'],'candidate-control-plane.py','exec'),scope)
root=pathlib.Path('/etc/sorna');names=['settings.json','clients.json','xray.json','country-routing.json']
def hashes():return {name:hashlib.sha256((root/name).read_bytes()).hexdigest() if (root/name).exists() else None for name in names}
before=hashes();cfg=scope['load']('xray.json');settings=scope['load']('settings.json')
state={'ir':{'mode':'direct','dnsMode':'split'},'ru':{'mode':'block','dnsMode':'local'}}
rules=scope['country_rules'](state,cfg);scope['configure_country_dns'](cfg,state,settings)
patterns=[row['domain'] for row in rules if 'domain' in row]
if patterns!=[['geosite:category-ir'],['geosite:category-ru']]:raise ValueError('Expected installed community categories')
cfg.setdefault('routing',{})['rules']=rules+cfg.get('routing',{}).get('rules',[])
with tempfile.TemporaryDirectory(prefix='sorna-country-validation-',dir='/run') as folder:
 path=pathlib.Path(folder)/'xray.json'
 descriptor=os.open(path,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
 with os.fdopen(descriptor,'w') as handle:json.dump(cfg,handle)
 result=subprocess.run(['/usr/local/bin/xray','run','-test','-config',str(path)],capture_output=True,timeout=45,env={**os.environ,'XRAY_LOCATION_ASSET':str(root)})
 if result.returncode:raise ValueError('Actual Xray rejected candidate country routing/DNS configuration')
after=hashes()
if before!=after:raise ValueError('Production state changed during validation')
profiles=scope['country_profiles']()
print(json.dumps({'result':'PASS','sourceHash':hashlib.sha256(d['source'].encode()).hexdigest(),'counts':{row['countryCode']:row['domainCount'] for row in profiles},'patterns':patterns,'xrayConfigurationAccepted':True,'productionStatePreserved':True,'scope':'Actual installed data and Xray configuration validation; no traffic routing changes or client routing proof'}))
`;
 const connection=await ssh.connect(input.target,(_,pin)=>pin===input.fingerprint);
 try{
  const result=JSON.parse(await ssh.exec(connection,`python3 -c "import base64;exec(base64.b64decode('${Buffer.from(code).toString('base64')}'))"`,JSON.stringify({source})+'\n',()=>{},90000));
  const hostId=crypto.createHash('sha256').update(input.target.ip).digest('hex').slice(0,12);
  fs.writeFileSync(`artifacts/feature-validation/country-categories-${hostId}.json`,JSON.stringify({checkedAt:new Date().toISOString(),host:input.target.ip,...result},null,2));
  console.log(JSON.stringify(result));
 }finally{connection.end();}
})().catch(error=>{console.error(error.message);process.exitCode=1;});
