const test=require('node:test');
const assert=require('node:assert/strict');
const {labProfile}=require('../scripts/validation-lab-profile.cjs');
test('fresh validation cannot reuse historical guest identity or evidence',()=>{
  const old=labProfile(),fresh=labProfile('current-release');
  for(const key of ['root','unit','sshPort','reportSuffix'])assert.notEqual(old[key],fresh[key]);
  assert.equal(old.root,'/root/sorna vpn/validation-vm');
  assert.equal(fresh.sshPort,22026);
});
test('lab profile rejects arbitrary paths, ports and unit names',()=>{
  for(const value of ['../../other','',null,{},'current-release; reboot'])assert.throws(()=>labProfile(value),/Unknown validation lab profile/);
});
test('protocol upgrade has a separate disk, unit, port and evidence path',()=>{
 const profiles=['historical','current-release','all-protocols','protocol-upgrade'].map(labProfile);
 for(const key of ['root','unit','sshPort','reportSuffix'])assert.equal(new Set(profiles.map(row=>row[key])).size,4);
 assert.equal(profiles[3].sshPort,22030);
});
test('input framing validation uses a fresh disk and cannot overwrite older evidence',()=>{
 const profiles=['historical','current-release','all-protocols','protocol-upgrade','input-framing'].map(labProfile);
 for(const key of ['root','unit','sshPort','reportSuffix'])assert.equal(new Set(profiles.map(row=>row[key])).size,5);
 assert.equal(profiles[4].sshPort,22032);
});
test('all-protocol installation preserves both existing lab disks and reports',()=>{
 const profiles=['historical','current-release','all-protocols'].map(labProfile);
 for(const key of ['root','unit','sshPort','reportSuffix'])assert.equal(new Set(profiles.map(row=>row[key])).size,3);
 assert.equal(profiles[2].sshPort,22028);
});
test('release all-protocol validation cannot reuse any previous guest or evidence',()=>{
 const profiles=['historical','current-release','all-protocols','protocol-upgrade','input-framing','release-all-protocols'].map(labProfile);
 for(const key of ['root','unit','sshPort','reportSuffix'])assert.equal(new Set(profiles.map(row=>row[key])).size,6);
 assert.equal(profiles[5].sshPort,22034);
});
