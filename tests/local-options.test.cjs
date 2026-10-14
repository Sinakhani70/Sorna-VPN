const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {managementLoginItem,localInfo,applyLocalOptions}=require('../desktop/local-options.cjs');

test('installed autostart targets the separate manager and reads the same arguments',()=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'sorna-launch-'));
  try{
    const installer=path.join(dir,'Sorna VPN.exe'),manager=path.join(dir,'Sorna Manager.exe');
    fs.writeFileSync(manager,'fixture');
    const writes=[];let read;
    const app={isPackaged:true,getName:()=> 'Sorna VPN',setLoginItemSettings:x=>writes.push(x),getLoginItemSettings:x=>{read=x;return {openAtLogin:true};}};
    applyLocalOptions(app,{}, {autoStart:true,createShortcut:false},installer);
    assert.equal(writes[0].path,manager);assert.equal(writes[0].openAtLogin,true);assert.deepEqual(writes[0].args,[]);
    assert.equal(writes[1].name,'Sorna VPN');assert.equal(writes[1].openAtLogin,false);
    assert.equal(localInfo(app,installer).autoStart,true);
    assert.deepEqual(read,managementLoginItem(app,installer));
  }finally{assert.equal(path.dirname(path.resolve(dir)),path.resolve(os.tmpdir()));fs.rmSync(dir,{recursive:true,force:true});}
});

test('unpacked and development autostart explicitly select management mode',()=>{
  const executable=path.join(os.tmpdir(),'missing-manager-fixture','Sorna VPN.exe');
  assert.deepEqual(managementLoginItem({isPackaged:true},executable).args,['--sorna-management']);
  const development=managementLoginItem({isPackaged:false,getAppPath:()=> 'C:\\project folder'},executable);
  assert.deepEqual(development.args,['C:\\project folder','--sorna-management']);
});

test('saving disabled autostart never creates an enabled entry or erases the manager entry by name',()=>{
  const writes=[];
  const app={isPackaged:false,getAppPath:()=> 'fixture',getName:()=> 'Sorna Manager',setLoginItemSettings:x=>writes.push(x)};
  applyLocalOptions(app,{}, {autoStart:false,createShortcut:false},'electron.exe');
  assert.equal(writes.length,1);assert.equal(writes[0].openAtLogin,false);
});

test('shortcut failure leaves startup preferences unchanged',()=>{
  if(process.platform!=='win32')return;
  const writes=[];let shortcut;
  const app={isPackaged:false,getAppPath:()=> 'C:\\project folder',getName:()=> 'Sorna VPN',getPath:()=> os.tmpdir(),setLoginItemSettings:x=>writes.push(x)};
  const shell={writeShortcutLink:(file,mode,options)=>{shortcut={file,mode,options};return false;}};
  assert.throws(()=>applyLocalOptions(app,shell,{autoStart:true,createShortcut:true},'electron.exe'),/Could not create/);
  assert.match(shortcut.file,/Sorna Manager\.lnk$/);assert.match(shortcut.options.args,/--sorna-management/);
  assert.equal(writes.length,0);
});
