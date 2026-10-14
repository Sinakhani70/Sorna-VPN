const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
const compiled=ts.transpileModule(fs.readFileSync('src/services/secureCredentials.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
function load(crypto){
 const module={exports:{}};
 vm.runInNewContext(compiled,{module,exports:module.exports,crypto,Math:{floor:Math.floor,min:Math.min,random(){throw Error('Insecure randomness was used');}}});
 return module.exports;
}
test('credentials work with getRandomValues alone and preserve UUID version and variant',()=>{
 const {webcrypto}=require('node:crypto');
 const api=load({getRandomValues:bytes=>webcrypto.getRandomValues(bytes)});
 assert.match(api.secureUuid(),/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
 assert.match(api.secureShortId(),/^[0-9a-f]{16}$/);
 const first=api.securePassword(),second=api.securePassword();
 assert.equal(first.length,18);assert.notEqual(first,second);
});
test('missing secure randomness fails closed for every credential type',()=>{
 for(const provider of [undefined,{}, {getRandomValues:null}]){
  const api=load(provider);
  for(const name of ['secureUuid','secureShortId','securePassword'])assert.throws(()=>api[name](),/Secure credential generation is unavailable/);
 }
});
test('password sampling rejects biased values and invalid lengths before entropy access',()=>{
 let calls=0;
 const api=load({getRandomValues(bytes){calls++;bytes.fill(calls===1?255:0);return bytes;}});
 assert.equal(api.securePassword(4,'abc'),'aaaa');assert.equal(calls,2);
 for(const length of [-1,0,1.5,1025,NaN])assert.throws(()=>api.securePassword(length),/Invalid password length/);
 assert.equal(calls,2);
});
