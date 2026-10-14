const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const hashes={x86_64:'907ba8c9693edb104b20582681fb7dc15639d5b64a9cbb616a7b539190a86691',aarch64:'a68a61a84452ca250ce0368202521965ca9cc9d801a404f1dc9008ac6cf677a7'};
function hysteriaArtifacts(directory=path.join(__dirname,'../remote/assets')){
 const artifacts={};
 for(const [machine,name] of [['x86_64','amd64'],['aarch64','arm64']]){
  const file=path.join(directory,'hysteria-linux-'+name);
  if(!fs.existsSync(file))continue;
  const stat=fs.lstatSync(file);if(!stat.isFile()||stat.isSymbolicLink()||stat.size>100*1024*1024)throw Error('Invalid bundled Hysteria file');
  const bytes=fs.readFileSync(file);
  if(crypto.createHash('sha256').update(bytes).digest('hex')!==hashes[machine])throw Error('Bundled Hysteria checksum mismatch');
  artifacts[machine]={encoding:'gzip-base64',data:require('node:zlib').gzipSync(bytes,{level:9}).toString('base64')};
 }
 return artifacts;
}
module.exports={hysteriaArtifacts};
