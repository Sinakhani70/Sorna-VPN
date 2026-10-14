const fs=require('node:fs');
const ts=require('typescript');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createPrivateKey,createPublicKey}=require('node:crypto');
const compiled=ts.transpileModule(fs.readFileSync('src/services/wireguardKeys.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,esModuleInterop:true}}).outputText;
const loaded={exports:{}};
new Function('require','module','exports',compiled)(require,loaded,loaded.exports);
const {generateWireguardKeyPair,generateWireguardPresharedKey}=loaded.exports;

test('WireGuard keys form a valid X25519 pair accepted by independent crypto',()=>{
  const keys=generateWireguardKeyPair();
  const privateBytes=Buffer.from(keys.privateKey,'base64');
  assert.equal(privateBytes.length,32);
  assert.equal(privateBytes[0]&7,0);
  assert.equal(privateBytes[31]&192,64);
  const der=Buffer.concat([Buffer.from('302e020100300506032b656e04220420','hex'),privateBytes]);
  const publicDer=createPublicKey(createPrivateKey({key:der,format:'der',type:'pkcs8'})).export({format:'der',type:'spki'});
  assert.deepEqual(Buffer.from(keys.publicKey,'base64'),publicDer.subarray(-32));
  assert.notEqual(generateWireguardKeyPair().privateKey,keys.privateKey);
});

test('WireGuard preshared keys encode 32 random bytes',()=>{
  const key=generateWireguardPresharedKey();
  assert.match(key,/^[A-Za-z0-9+/]{43}=$/);
  assert.equal(Buffer.from(key,'base64').length,32);
  assert.notEqual(generateWireguardPresharedKey(),key);
});
