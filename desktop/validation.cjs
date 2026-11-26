const { z } = require('zod');
const { isIP } = require('node:net');
const PROTOCOLS = ['vless-reality', 'vless-ws-tls', 'trojan-tls', 'wireguard', 'ssh-direct', 'ssh-tls', 'shadowsocks-2022', 'hysteria2'];
const target = z.object({
  sshHost: z.string().regex(/^(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?$/).optional(),
  ip: z.string().trim().min(1).max(253).refine(v => !!isIP(v) || /^(?=.{1,253}$)[a-zA-Z0-9](?:[a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(v)),
  sshPort: z.number().int().min(1).max(65535),
  sshUsername: z.string().regex(/^[a-z_][a-z0-9_-]{0,31}$/i),
  authMethod: z.enum(['password', 'private_key']),
  sshPassword: z.string().max(8192).optional(),
  privateKey: z.string().max(65536).optional(),
  name: z.string().max(120).optional()
}).superRefine((v, ctx) => {
  const credential = v.authMethod === 'password' ? v.sshPassword : v.privateKey;
  if (!credential || /[•●]/.test(credential)) ctx.addIssue({code:'custom',message:'Enter real SSH credentials; example values cannot be used.'});
  if (/^(192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/.test(v.ip)) ctx.addIssue({code:'custom',message:'Documentation IP addresses cannot be provisioned.'});
});
const domain = z.string().regex(/^(?=.{1,253}$)(?:[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?\.)+[a-zA-Z]{2,63}$/);
const dns = z.object({
  preset: z.enum(['system','google','cloudflare','nextdns','adguard','custom']),
  primaryDns: z.string(), secondaryDns: z.string(),
  customServers: z.array(z.string()).max(8), enableDoh: z.boolean(),
  enableDot: z.boolean(), dohUrl: z.string().optional(), dotServer: z.string().optional()
}).superRefine((v,ctx) => {
  if(v.enableDoh && v.preset==='custom' && !v.dohUrl)ctx.addIssue({code:'custom',message:'Custom DoH requires an HTTPS resolver URL.'});
  if(v.enableDot && v.preset==='custom' && !v.dotServer)ctx.addIssue({code:'custom',message:'Custom DoT requires a resolver hostname.'});
  if((v.enableDot||v.enableDoh) && ['system','nextdns'].includes(v.preset))ctx.addIssue({code:'custom',message:'Choose a named encrypted resolver or configure an explicit custom endpoint.'});
  if(v.dohUrl){try{const u=new URL(v.dohUrl);if(v.dohUrl.length>2048||u.protocol!=='https:'||u.username||u.password||u.hash||/[\s"'\\\x7f]/.test(v.dohUrl))throw 0;}catch{ctx.addIssue({code:'custom',message:'Invalid DoH HTTPS endpoint.'});}}
  if(v.dotServer){
    const parts=v.dotServer.split(':');
    const host=parts[0],port=parts[1];
    if(!/^[a-zA-Z0-9.-]+$/.test(host)||parts.length>2||(port!==undefined&&(!/^\d+$/.test(port)||Number(port)<1||Number(port)>65535)))ctx.addIssue({code:'custom',message:'DoT server must be a DNS hostname.'});
  }
  if (v.preset !== 'system') {
    for (const ip of [...v.customServers,v.primaryDns,v.secondaryDns].filter(Boolean)) {
      if (!isIP(ip)) ctx.addIssue({code:'custom',message:'DNS resolver must be an IPv4 or IPv6 address.'});
    }
  }
});
const location=target.and(z.object({
  id:z.string().regex(/^[A-Za-z0-9_-]{1,80}$/),
  location:z.string().max(120).optional(),countryCode:z.string().regex(/^[A-Za-z]{2}$/).optional()
}));
const tunnel=target.and(z.object({tunnelType:z.enum(['standard','reverse']),exitServerId:z.string().regex(/^[A-Za-z0-9_-]{1,80}$/)}));
const installation = z.object({
  preferredRealityPort:z.number().int().min(1).max(65535).optional(),
  mainServer: target, multiLocationEnabled: z.boolean(),
  additionalServers: z.array(z.unknown()).max(12), tunnelEnabled: z.boolean(),
  tunnelServer: z.unknown().optional(),
  selectedProtocolIds: z.array(z.enum(PROTOCOLS)).min(1),
  webPanel: z.object({username:z.string().regex(/^[a-zA-Z0-9_-]{1,32}$/),password:z.string().min(12,'Web panel password must be at least 12 characters.').max(256),confirmPassword:z.string(),port:z.number().int().min(1024).max(65535),enableTls:z.boolean(),domain:z.string().max(253)}),
  dns: dns.optional()
}).superRefine((v,ctx) => {
  if([8091,8093].includes(v.webPanel.port))ctx.addIssue({code:'custom',message:'Panel port is reserved for internal services.'});
  const active=[{id:'main',target:v.mainServer}],identifiers=new Set(['main','tunnel-entry']);
  if(v.multiLocationEnabled){
    if(!v.additionalServers.length)ctx.addIssue({code:'custom',path:['additionalServers'],message:'Add at least one location or disable multi-location.'});
    v.additionalServers.forEach((node,index)=>{
      const parsed=location.safeParse(node);
      if(!parsed.success){for(const issue of parsed.error.issues)ctx.addIssue({...issue,path:['additionalServers',index,...issue.path]});return;}
      if(identifiers.has(parsed.data.id))ctx.addIssue({code:'custom',path:['additionalServers',index,'id'],message:'Location identifiers must be unique and cannot use reserved names.'});
      identifiers.add(parsed.data.id);active.push({id:parsed.data.id,target:parsed.data});
    });
  }
  if(v.tunnelEnabled){
    const parsed=tunnel.safeParse(v.tunnelServer);
    if(!parsed.success){for(const issue of parsed.error.issues)ctx.addIssue({...issue,path:['tunnelServer',...issue.path]});}
    else{
      if(!active.some(node=>node.id===parsed.data.exitServerId))ctx.addIssue({code:'custom',path:['tunnelServer','exitServerId'],message:'Select an enabled installed location as the tunnel exit.'});
      active.push({id:'tunnel-entry',target:parsed.data});
    }
  }
  const hosts=new Set();
  for(const node of active){
    const host=node.target.ip.toLowerCase();
    if(hosts.has(host))ctx.addIssue({code:'custom',message:'Each location and tunnel entry must use a distinct host.'});
    hosts.add(host);
    if(node.id!=='tunnel-entry'&&node.target.sshPort===v.webPanel.port)ctx.addIssue({code:'custom',message:'Panel port cannot share any location management SSH port.'});
  }
  if(v.webPanel.password !== v.webPanel.confirmPassword) ctx.addIssue({code:'custom',message:'Panel passwords do not match.'});
  if(v.webPanel.port===v.mainServer.sshPort)ctx.addIssue({code:'custom',message:'Panel port cannot share the management SSH port.'});
  if(v.webPanel.domain&&!domain.safeParse(v.webPanel.domain).success)ctx.addIssue({code:'custom',path:['webPanel','domain'],message:'Panel domain must be empty or a valid DNS hostname.'});
  const tls=v.selectedProtocolIds.some(p=>['vless-ws-tls','trojan-tls','ssh-tls','hysteria2'].includes(p)) || v.webPanel.enableTls;
  if(tls && !domain.safeParse(v.webPanel.domain).success) ctx.addIssue({code:'custom',message:'TLS requires a real public domain pointing at the main server.'});
  if(tls && ['vpn.mydomain.com','example.com'].includes(v.webPanel.domain))ctx.addIssue({code:'custom',message:'Replace the example domain with your own domain.'});
}).transform(v=>({...v,additionalServers:v.multiLocationEnabled?v.additionalServers.map(node=>location.parse(node)):[],tunnelServer:v.tunnelEnabled?tunnel.parse(v.tunnelServer):undefined}));
function ports(draft) {
  const used = new Set([draft.mainServer.sshPort,draft.webPanel.port,8091,8093]);
  const result = {};
  const defaults = {'vless-reality':draft.preferredRealityPort||443,'vless-ws-tls':8443,'trojan-tls':2053,'wireguard':51820,'ssh-direct':2222,'ssh-tls':4443,'shadowsocks-2022':8388,'hysteria2':8444};
  const protocols=[...draft.selectedProtocolIds];
  if(protocols.includes('ssh-tls')&&!protocols.includes('ssh-direct'))protocols.push('ssh-direct');
  for(const id of protocols) {
    let port=defaults[id];
    while(used.has(port)) port++;
    if(port>65535) throw new Error('No available protocol port');
    used.add(port); result[id]=port;
  }
  return result;
}
module.exports={target,installation,ports,PROTOCOLS};
