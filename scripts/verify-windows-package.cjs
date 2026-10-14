const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
async function main(){
 const asar=await import('@electron/asar');
 const archive=path.resolve('artifacts/windows/win-unpacked/resources/app.asar');
 let matched=0;
 function verify(file){
  const stat=fs.statSync(file);
  if(stat.isDirectory()){
   for(const name of fs.readdirSync(file))if(name!=='__pycache__')verify(path.join(file,name));
  }else if(!file.endsWith('.pyc')){
   const embedded=asar.extractFile(archive,file);
   if(!embedded.equals(fs.readFileSync(file)))throw Error('Packaged source differs: '+file);
   matched++;
  }
 }
 for(const directory of ['desktop','remote','dist'])verify(directory);
 // Electron Builder normalizes package metadata and removes build-only fields.
 const metadata=JSON.parse(asar.extractFile(archive,'package.json'));
 const original=JSON.parse(fs.readFileSync('package.json','utf8'));
 if(!['main','name','version'].every(key=>metadata[key]===original[key]))throw Error('Packaged runtime metadata differs');
 const setup=path.resolve('artifacts/windows/Sorna VPN Setup 0.0.0.exe');
 // This verifier checks archive fidelity, not test execution or live servers.
 // Historical test counts and external PASS values must not be manufactured
 // for each new build. Their evidence belongs in separate validation reports.
 const report={checkedAt:new Date().toISOString(),sourceFilesMatched:matched,sha256:crypto.createHash('sha256').update(fs.readFileSync(setup)).digest('hex'),installedSetupTested:false,nativeModesVerifiedThisBuild:false,freshMultiHostInstallationTested:false};
 if(process.argv.includes('--native')){
  const checks={};
  for(const mode of ['installer','management']){
   const file=path.resolve('artifacts/windows/win-unpacked/artifacts',mode+'-smoke/smoke-result.json');
   if(fs.statSync(file).mtimeMs<fs.statSync(setup).mtimeMs)throw Error('Native smoke predates Setup: '+mode);
   const value=JSON.parse(fs.readFileSync(file,'utf8'));
   if(value.product!==mode||value.nodeExposed!==false||value.visibleProductTabs!==0||value.rootChildren<1||(mode==='management'&&value.passwordFields<2))throw Error('Native smoke failed: '+mode);
   checks[mode]={rendered:true,product:value.product,nodeExposed:false,adminLoginShown:mode==='management'};
  }
  report.nativeModesVerifiedThisBuild=true;
  report.nativeModeScope='Packaged win-unpacked execution; NSIS installation and UI login submission are separate checks';
  report.nativeChecks=checks;
 }
 fs.writeFileSync('artifacts/feature-validation/latest-windows-package.json',JSON.stringify(report,null,2));
 console.log(JSON.stringify(report,null,2));
}
main().catch(error=>{console.error(error.message);process.exitCode=1;});



