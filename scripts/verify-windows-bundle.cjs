const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const asar=require('@electron/asar');

const root=path.resolve(__dirname,'..');
const archive=path.join(root,'artifacts/windows/win-unpacked/resources/app.asar');
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const files=[];
function collect(directory){
  for(const entry of fs.readdirSync(path.join(root,directory),{withFileTypes:true})){
    if(entry.name==='__pycache__'||entry.name.endsWith('.pyc'))continue;
    const name=path.posix.join(directory,entry.name);
    if(entry.isDirectory())collect(name);
    else if(entry.isFile())files.push(name);
    else throw Error('Unexpected non-regular source entry: '+name);
  }
}
for(const directory of ['desktop','remote','dist'])collect(directory);
const checks=files.map(name=>{
  const local=fs.readFileSync(path.join(root,name));
  const embedded=asar.extractFile(archive,path.normalize(name));
  if(!local.equals(embedded))throw Error('Packaged source differs: '+name);
  return {file:name,sha256:sha(embedded)};
});
const sourceManifest=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'));
const packagedManifest=JSON.parse(asar.extractFile(archive,'package.json'));
for(const key of ['name','version','main','type','dependencies'])require('node:assert/strict').deepEqual(packagedManifest[key],sourceManifest[key],'Packaged runtime manifest differs: '+key);
const setup=path.join(root,'artifacts/windows/Sorna VPN Setup 0.0.0.exe');
const report={checkedAt:new Date().toISOString(),status:'PASS',scope:'Packaged source bytes and runtime manifest only; Windows execution and fresh Ubuntu installation are separate gates',checkedFiles:checks.length,manifestFields:['name','version','main','type','dependencies'],installerSha256:sha(fs.readFileSync(setup)),checks};
fs.writeFileSync(path.join(root,'artifacts/feature-validation/windows-bundle-integrity.json'),JSON.stringify(report,null,2));
console.log(JSON.stringify({status:report.status,checkedFiles:report.checkedFiles,installerSha256:report.installerSha256,scope:report.scope}));
