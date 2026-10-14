const {app}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const output=path.join(__dirname,'../artifacts/feature-validation/electron-runtime-baseline.json');
const report={checkedAt:new Date().toISOString(),processStarted:true,appReady:false,result:'INCOMPLETE',scope:'Minimal Electron runtime only; no Sorna modules, window or SSH'};
fs.writeFileSync(output,JSON.stringify(report,null,2));
app.whenReady().then(()=>{
  fs.writeFileSync(output,JSON.stringify({...report,checkedAt:new Date().toISOString(),appReady:true,result:'PASS'},null,2));
  app.exit(0);
}).catch(error=>{
  fs.writeFileSync(output,JSON.stringify({...report,result:'FAIL',errorCode:error.code||'UNKNOWN'},null,2));
  app.exit(1);
});
