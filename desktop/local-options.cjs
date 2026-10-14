const path=require('node:path');
const fs=require('node:fs');

function managementLoginItem(app,executable=process.execPath){
  if(!app.isPackaged)return {name:'Sorna Manager',path:executable,args:[app.getAppPath(),'--sorna-management']};
  const manager=path.join(path.dirname(executable),'Sorna Manager.exe');
  return fs.existsSync(manager)?{name:'Sorna Manager',path:manager,args:[]}:{name:'Sorna Manager',path:executable,args:['--sorna-management']};
}

function localInfo(app,executable=process.execPath){
  return {installPath:path.dirname(executable),autoStart:app.getLoginItemSettings(managementLoginItem(app,executable)).openAtLogin};
}

function applyLocalOptions(app,shell,options,executable=process.execPath){
  const target=managementLoginItem(app,executable);
  if(options.createShortcut&&process.platform==='win32'){
    if(!shell.writeShortcutLink(path.join(app.getPath('desktop'),'Sorna Manager.lnk'),'create',{target:target.path,args:target.args.map(arg=>'"'+arg.replace(/"/g,'\\"')+'"').join(' '),description:'Sorna VPN management'}))throw Error('Could not create management desktop shortcut');
  }
  app.setLoginItemSettings({...target,openAtLogin:options.autoStart});
  // Remove only the legacy entry owned by this application when the user saves.
  if(app.getName()!==target.name)app.setLoginItemSettings({name:app.getName(),path:executable,args:[],openAtLogin:false});
  return {success:true};
}
module.exports={managementLoginItem,localInfo,applyLocalOptions};
