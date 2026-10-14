// Fixed profiles keep a new installation separate from historical guest evidence.
function labProfile(name = 'historical') {
  const profiles={historical:{suffix:'',sshPort:22024},'current-release':{suffix:'-current-release',sshPort:22026},'all-protocols':{suffix:'-all-protocols',sshPort:22028},'protocol-upgrade':{suffix:'-protocol-upgrade',sshPort:22030},'input-framing':{suffix:'-input-framing',sshPort:22032},'release-all-protocols':{suffix:'-release-all-protocols',sshPort:22034}};
  if (!Object.hasOwn(profiles,name)) throw Error('Unknown validation lab profile');
  const {suffix,sshPort}=profiles[name];
  return {
    name,
    root: '/root/sorna vpn/validation-vm' + suffix,
    unit: 'sorna-validation-vm' + suffix,
    sshPort,
    reportSuffix: suffix,
  };
}
module.exports = { labProfile };
