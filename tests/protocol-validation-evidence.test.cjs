const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const {spawnSync}=require('node:child_process');
const script=path.resolve('scripts/validate-fresh-protocols.cjs');

test('a failed protocol validation replaces stale PASS before connecting to any server',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sorna-evidence-'));
 try{
  const folder=path.join(root,'artifacts/feature-validation');fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'fresh-ubuntu-24-all-protocols.json'),JSON.stringify({result:'FAIL'}));
  const report=path.join(folder,'fresh-ubuntu-protocols-all-protocols.json');
  fs.writeFileSync(report,JSON.stringify({result:'PASS',checkedAt:'2000-01-01'}));
  const execution=spawnSync(process.execPath,[script],{cwd:root,input:JSON.stringify({labProfile:'all-protocols'}),encoding:'utf8',timeout:15000});
  assert.equal(execution.status,1);
  const saved=JSON.parse(fs.readFileSync(report,'utf8'));
  assert.equal(saved.result,'FAIL');assert.ok(saved.startedAt);assert.ok(saved.completedAt);
  assert.match(saved.error,/installation must finish/);
  assert.equal(saved.checkedAt,undefined);
 }finally{
  const resolved=fs.realpathSync(root),temporaryRoot=fs.realpathSync(os.tmpdir());
  assert.equal(path.dirname(resolved).toLowerCase(),temporaryRoot.toLowerCase());
  assert.ok(path.basename(resolved).startsWith('sorna-evidence-'));
  fs.rmSync(resolved,{recursive:true,force:true});
 }
});

test('an incomplete upgrade baseline replaces stale upgrade PASS without server access',()=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'sorna-upgrade-evidence-'));
 try{
  const folder=path.join(root,'artifacts/feature-validation');fs.mkdirSync(folder,{recursive:true});
  fs.writeFileSync(path.join(folder,'fresh-ubuntu-24-protocol-upgrade.json'),JSON.stringify({result:'RUNNING'}));
  const report=path.join(folder,'protocol-upgrade.json');
  fs.writeFileSync(report,JSON.stringify({result:'PASS',checkedAt:'2000-01-01'}));
  const execution=spawnSync(process.execPath,[path.resolve('scripts/validate-protocol-upgrade.cjs')],{cwd:root,input:JSON.stringify({labProfile:'protocol-upgrade'}),encoding:'utf8',timeout:15000});
  assert.equal(execution.status,1);
  const saved=JSON.parse(fs.readFileSync(report,'utf8'));
  assert.equal(saved.result,'FAIL');assert.match(saved.error,/six-protocol baseline required/);
  assert.ok(saved.startedAt);assert.ok(saved.completedAt);assert.equal(saved.checkedAt,undefined);
 }finally{
  const resolved=fs.realpathSync(root),temporaryRoot=fs.realpathSync(os.tmpdir());
  assert.equal(path.dirname(resolved).toLowerCase(),temporaryRoot.toLowerCase());
  assert.ok(path.basename(resolved).startsWith('sorna-upgrade-evidence-'));
  fs.rmSync(resolved,{recursive:true,force:true});
 }
});
