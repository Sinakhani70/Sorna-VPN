const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const mod={exports:{}};
new Function('module','exports',ts.transpileModule(fs.readFileSync('src/utils/sshUsername.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(mod,mod.exports);
const {defaultSshUsername}=mod.exports;
const accepted=/^[a-z_][a-z0-9_-]{0,31}$/;

test('default SSH usernames always satisfy the control plane username rule',()=>{
  for(const name of ['Ali','test-client-01','A very long account name that exceeds thirty two characters','',' ','!!!','مشتری تست','Ünïcode Näme 42'])
    assert.match(defaultSshUsername(name,()=>'a1b2c3d4'),accepted,JSON.stringify(name));
});

test('latin names keep a readable username and long names are truncated',()=>{
  assert.equal(defaultSshUsername('Test Client 01'),'usr_testclient01');
  assert.equal(defaultSshUsername('x'.repeat(80)).length,24);
});

test('names without latin characters get distinct random usernames instead of colliding',()=>{
  assert.equal(defaultSshUsername('مشتری',()=>'0a1b2c'),'usr_0a1b2c');
  const first=defaultSshUsername('مشتری'),second=defaultSshUsername('مشتری');
  assert.match(first,/^usr_[a-f0-9]{6}$/);
  assert.notEqual(first,'usr_');
  assert.equal(defaultSshUsername('مشتری',()=>'zz').length,10);
});
