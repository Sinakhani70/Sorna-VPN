import {ProfileQr} from './ProfileQr';
import {wireguardFilename,checkedWireguardProfile} from '../../services/profileExport';
import React, { useState, useEffect } from 'react';
import { Modal } from './Modal';
import { TechnicalValue } from './TechnicalValue';
import { 
  QrCode, 
  Download, 
  Copy, 
  Check, 
  Terminal, 
  Lock, 
  Key, 
  Shield, 
  Globe, 
  Layers, 
  Radio, 
  ExternalLink,
  ChevronRight,
  Server
} from 'lucide-react';
import { apiService } from '../../services/apiService';
import { liveServerDetected } from '../../services/liveMode';
import { VPNClient } from '../../types';
import { xrayInboundService } from '../../services/xrayInboundService';
import { wireguardAndSshService } from '../../services/wireguardAndSshService';

interface QrModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  clientName: string;
  client?: VPNClient | null;
  configUrl?: string;
  uri?: string;
  protocol?: string;
  protocols?: string[];
  sshUsername?: string;
  sshPassword?: string;
  wgPublicKey?: string;
  wgPrivateKey?: string;
  wgPresharedKey?: string;
  wgAllowedIps?: string;
  wgInboundTag?: string;
  serverIp?: string;
}

export const QrModal: React.FC<QrModalProps> = ({
  isOpen,
  onClose,
  title,
  clientName,
  client,
  configUrl,
  uri,
  protocol,
  protocols,
  sshUsername,
  sshPassword,
  wgPublicKey,
  wgPrivateKey,
  wgPresharedKey,
  wgAllowedIps,
  wgInboundTag,
  serverIp = 'de.sorna-infra.net'
}) => {
  const [freshClient,setFreshClient]=useState<VPNClient|null>(null);
  useEffect(()=>{let active=true;setFreshClient(null);setSelectedInboundUri(null);setActiveTab('universal');if(isOpen&&client?.id&&liveServerDetected())void apiService.getClients().then(rows=>{if(active)setFreshClient(rows.find(row=>row.id===client.id)||null);}).catch(()=>{});return ()=>{active=false;};},[isOpen,client?.id]);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [exportState,setExportState]=useState<'idle'|'loading'|'failed'>('idle');
  const [showPassword, setShowPassword] = useState(false);
  const [activeTab, setActiveTab] = useState<'universal' | 'xray_inbounds' | 'wireguard' | 'ssh'>('universal');
  const [selectedInboundUri, setSelectedInboundUri] = useState<string | null>(null);

  // Derive client object for inbounds generator
  const activeClient: VPNClient = freshClient || client || {
    id: 'temp-client',
    name: clientName,
    status: 'ACTIVE',
    uuid: (uri || configUrl || '').includes('vless://') ? (uri || configUrl || '').split('vless://')[1]?.split('@')[0] : 'c84a7e2b-4921-4f18-bb92-9118e9a112df',
    assignedServerIds: ['srv-de-01'],
    protocols: protocols || (protocol ? [protocol] : ['VLESS-REALITY']),
    trafficUsedGb: 0,
    trafficLimitGb: 50,
    expiresAt: '',
    createdAt: new Date().toISOString(),
    onlineNow: false,
    activeDevicesCount: 0,
    maxDevices: 2,
    maxSessions: 2,
    currentSessions: [],
    devices: [],
    subscriptionUrl: configUrl || uri || `https://${serverIp}/sub/${clientName}`,
    sshUsername,
    sshPassword,
    sshInboundTag: (client as VPNClient)?.sshInboundTag || 'inbound-ssh-dropbear',
    wgPublicKey,
    wgPrivateKey,
    wgPresharedKey,
    wgAllowedIps,
    wgInboundTag
  };

  serverIp=activeClient.serverIp || serverIp;

  // Find matching SSH inbound listener
  const allSshInbounds = wireguardAndSshService.getSshInbounds();
  const matchedSshInbound = allSshInbounds.find(ib => ib.tag === activeClient.sshInboundTag) || allSshInbounds[0];
  const sshPort = activeClient.sshPort || matchedSshInbound?.port || 2222;

  // Generate dynamic inbound URIs
  const dynamicInboundLinks = activeClient.inboundLinks || (liveServerDetected()?[]:xrayInboundService.generateClientInboundLinks(activeClient, serverIp));

  const effectiveProtocols = activeClient.protocols || (protocol ? [protocol] : ['VLESS-REALITY']);
  const displayProtocols = effectiveProtocols.join(', ');
  const hasSsh = Boolean(activeClient.sshUsername && activeClient.sshPassword);
  const hasWg = Boolean(activeClient.wgPublicKey || activeClient.wgPrivateKey || effectiveProtocols.some(p => p.toUpperCase().includes('WIREGUARD') || p.toUpperCase().includes('AMNEZIA')));
  
  const finalSubUrl = activeClient.subscriptionUrl || configUrl || uri || `https://${serverIp}/sub/${activeClient.uuid?.replace(/-/g, '') || 'default'}`;

  const sshCliCommand = activeClient.sshTransport==='tls' ? `Use an SSH-over-TLS client for ${serverIp}:${sshPort}; SNI: ${activeClient.sshSni}. Plain OpenSSH cannot connect directly to this TLS port.` : `ssh -l ${activeClient.sshUsername} -p ${sshPort} -D 1080 -N ${JSON.stringify(serverIp)}`;

  const wireguardConf = activeClient.wireguardConfig || (liveServerDetected()?'':`[Interface]
PrivateKey = ${activeClient.wgPrivateKey || 'aB1C2D3E4F5G6H7I8J9K0L1M2N3O4P5Q6R7S8T9U0V1='}
Address = ${activeClient.wgAllowedIps || '10.66.66.5/32, fd42:42:42::5/128'}
DNS = 1.1.1.1, 8.8.8.8
MTU = 1280

[Peer]
PublicKey = yLn7K8wX9P+mZ4Q1R2S3T4U5V6W7X8Y9Z0a1b2c3d4E=
${activeClient.wgPresharedKey ? `PresharedKey = ${activeClient.wgPresharedKey}\n` : ''}Endpoint = ${serverIp}:51820
AllowedIPs = 0.0.0.0/0, ::/0
PersistentKeepalive = 25
`);
  const sshUri=hasSsh?`ssh://${encodeURIComponent(activeClient.sshUsername!)}:${encodeURIComponent(activeClient.sshPassword!)}@${serverIp.includes(':')?'['+serverIp+']':serverIp}:${sshPort}`:'';
  const currentQrContent=activeTab==='wireguard'?wireguardConf:activeTab==='ssh'?sshUri:activeTab==='universal'?finalSubUrl:selectedInboundUri||dynamicInboundLinks[0]?.uri||'';

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const copyAllConfigs = () => {
    const allText = dynamicInboundLinks.map(l => l.uri).join('\n\n');
    copyText(allText, 'All Inbounds URIs');
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={title} maxWidth="lg">
      <div className="flex flex-col items-center text-center space-y-4">
        <div>
          <div className="text-xs text-slate-400 mb-0.5">Unified Multi-Inbound Profile for</div>
          <div className="text-lg font-bold text-white tracking-tight">{clientName}</div>
        </div>

        {/* Tab Navigation */}
        <div className="flex items-center justify-center gap-1.5 p-1 bg-black/40 rounded-xl border border-white/10 w-full max-w-md">
          <button
            type="button"
            onClick={() => { setActiveTab('universal'); setSelectedInboundUri(null); }}
            className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
              activeTab === 'universal'
                ? 'bg-[#3BF282] text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Universal Sub</span>
          </button>

          {dynamicInboundLinks.length > 0 && (
            <button
              type="button"
              onClick={() => { setActiveTab('xray_inbounds'); }}
              className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                activeTab === 'xray_inbounds'
                  ? 'bg-[#3BF282] text-slate-950 font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>Inbounds ({dynamicInboundLinks.length})</span>
            </button>
          )}

          {hasWg && (
            <button
              type="button"
              onClick={() => { setActiveTab('wireguard'); setSelectedInboundUri(null); }}
              className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                activeTab === 'wireguard'
                  ? 'bg-purple-500 text-white font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Shield className="w-3.5 h-3.5" />
              <span>WireGuard</span>
            </button>
          )}

          {hasSsh && (
            <button
              type="button"
              onClick={() => { setActiveTab('ssh'); setSelectedInboundUri(null); }}
              className={`flex-1 py-1.5 px-2.5 rounded-lg text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                activeTab === 'ssh'
                  ? 'bg-blue-500 text-white font-bold'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>SSH</span>
            </button>
          )}
        </div>

        {/* High Contrast Simulated QR Box */}
        <div className="p-3.5 bg-white rounded-xl shadow-lg flex flex-col items-center justify-center">
          <ProfileQr value={currentQrContent} label={activeTab==='wireguard'?'WireGuard configuration':'Connection profile'} />
          <span className="text-[10px] text-slate-700 font-mono mt-1.5 font-semibold truncate max-w-[260px]">
            {activeTab==='wireguard'?'WireGuard configuration':activeTab==='ssh'?'SSH account URI':selectedInboundUri?'Selected inbound':activeTab==='universal'?'Subscription URL':displayProtocols}
          </span>
        </div>

        <p className="text-[11px] text-slate-400 leading-relaxed max-w-md">
          VLESS links require a compatible Xray client. WireGuard QR contains the complete .conf profile. SSH URI import depends on your SSH app.
        </p>

        {/* TAB CONTENT 1: UNIVERSAL SUBSCRIPTION */}
        {activeTab === 'universal' && (
          <div className="w-full text-left space-y-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-slate-300">
                  Universal Subscription URL:
                </label>
                <button
                  type="button"
                  onClick={() => copyText(finalSubUrl, 'Subscription URL')}
                  className="text-[11px] text-[#3BF282] hover:underline flex items-center gap-1"
                >
                  {copiedKey === 'Subscription URL' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  <span>Copy Link</span>
                </button>
              </div>
              <TechnicalValue value={finalSubUrl} canCopy={true} className="w-full justify-between" />
            </div>

            {dynamicInboundLinks.length > 0 && (
              <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">Synchronized Cluster Inbounds:</span>
                  <button
                    type="button"
                    onClick={copyAllConfigs}
                    className="text-[#3BF282] hover:underline flex items-center gap-1 text-[11px]"
                  >
                    {copiedKey === 'All Inbounds URIs' ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>Copy All Configs</span>
                  </button>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {dynamicInboundLinks.map(ib => (
                    <button
                      key={ib.id}
                      type="button"
                      onClick={() => { setSelectedInboundUri(ib.uri); copyText(ib.uri, ib.tag); }}
                      className={`px-2 py-1 rounded-md text-[10px] font-mono border flex items-center gap-1.5 transition-colors ${
                        selectedInboundUri === ib.uri
                          ? 'bg-[#3BF282]/20 border-[#3BF282]/40 text-[#3BF282]'
                          : 'bg-white/5 border-white/10 text-slate-300 hover:text-white hover:bg-white/10'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282]"></span>
                      <span>{ib.protocol}</span>
                      <span className="text-slate-500">:{ib.port}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB CONTENT 2: DETAILED INBOUNDS BREAKDOWN */}
        {activeTab === 'xray_inbounds' && (
          <div className="w-full text-left space-y-2 max-h-60 overflow-y-auto pr-1">
            {dynamicInboundLinks.map(ib => {
              const isSelected = selectedInboundUri === ib.uri;
              return (
                <div 
                  key={ib.id}
                  className={`p-2.5 rounded-xl border transition-all ${
                    isSelected
                      ? 'bg-[#3BF282]/10 border-[#3BF282]/40'
                      : 'bg-black/40 border-white/5 hover:border-white/15'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-1.5 py-0.5 rounded bg-white/10 text-white font-mono text-[10px] font-bold">
                        {ib.protocol}
                      </span>
                      <span className="text-xs font-semibold text-white truncate max-w-[180px]">
                        {ib.remark || ib.tag}
                      </span>
                      <span className="text-[10px] font-mono text-slate-400">
                        Port {ib.port} • {ib.network}/{ib.security}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setSelectedInboundUri(ib.uri)}
                        className={`p-1 rounded hover:bg-white/10 text-xs ${isSelected ? 'text-[#3BF282]' : 'text-slate-400'}`}
                        title="Show QR code for this inbound"
                      >
                        <QrCode className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => copyText(ib.uri, ib.tag)}
                        className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-[10px] font-mono text-[#3BF282] border border-white/10 flex items-center gap-1"
                      >
                        {copiedKey === ib.tag ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                        <span>Copy URI</span>
                      </button>
                    </div>
                  </div>
                  <div className="mt-1.5 text-[10px] font-mono text-slate-400 truncate bg-black/60 p-1.5 rounded border border-white/5 select-all">
                    {ib.uri}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB CONTENT 3: WIREGUARD / AMNEZIA */}
        {activeTab === 'wireguard' && (
          <div className="w-full p-3.5 rounded-xl bg-black/50 border border-purple-500/20 text-left space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Shield className="w-4 h-4 text-purple-400" />
                <span>WireGuard Dedicated Tunnel</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-purple-500/15 text-purple-300 border border-purple-500/30">
                {wireguardConf.match(/^Endpoint\s*=\s*(.+)$/m)?.[1] || 'Endpoint unavailable'}
              </span>
            </div>

            {activeClient.wgTunnelId&&<p className="text-xs text-purple-300">Route: {activeClient.wgTunnelHost||activeClient.wgTunnelId}</p>}
            {activeClient.wireguardRouteError&&<p role="alert" className="text-xs text-red-400">{activeClient.wireguardRouteError}</p>}
            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="p-2 rounded bg-black/40 border border-white/5">
                <span className="text-[9px] text-slate-500 block">TUNNEL IP</span>
                <span className="text-purple-300 font-bold">{activeClient.wgAllowedIps || '10.66.66.5/32'}</span>
              </div>
              <div className="p-2 rounded bg-black/40 border border-white/5">
                <span className="text-[9px] text-slate-500 block">INBOUND LISTENER</span>
                <span className="text-white font-bold">{activeClient.wgInboundTag || 'inbound-wg-kernel'}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
              <button
                type="button"
                disabled={!wireguardConf}
                onClick={() => copyText(wireguardConf, 'WireGuard Config')}
                className="flex items-center gap-1 text-[11px] text-purple-400 hover:underline"
              >
                {copiedKey === 'WireGuard Config' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy .conf Content</span>
              </button>

              <button
                type="button"
                disabled={!wireguardConf}
                onClick={() => {
                  if(!wireguardConf)return;
                  const blob = new Blob([checkedWireguardProfile(wireguardConf)], { type: 'text/plain;charset=utf-8' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = wireguardFilename(clientName,activeClient.id);
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                }}
                className="flex items-center gap-1 text-[11px] text-emerald-400 hover:underline"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download .conf</span>
              </button>
            </div>
          </div>
        )}

        {/* TAB CONTENT 4: SSH PROXY */}
        {activeTab === 'ssh' && (
          <div className="w-full p-3.5 rounded-xl bg-black/50 border border-blue-500/20 text-left space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <Terminal className="w-4 h-4 text-blue-400" />
                <span>SSH Account & Proxy Tunnel</span>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30">
                {matchedSshInbound?.name || 'Dropbear Direct'} • Port {sshPort}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
              <div className="p-2 rounded bg-black/40 border border-white/5">
                <span className="text-[9px] text-slate-500 block">USERNAME</span>
                <span className="text-white font-bold">{activeClient.sshUsername}</span>
              </div>
              <div className="p-2 rounded bg-black/40 border border-white/5 flex items-center justify-between">
                <div>
                  <span className="text-[9px] text-slate-500 block">PASSWORD</span>
                  <span className="text-white font-bold">{showPassword ? activeClient.sshPassword : '••••••••'}</span>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="text-slate-400 hover:text-white text-[10px] underline ml-1"
                >
                  {showPassword ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div className="p-2 rounded bg-black/40 border border-white/5 flex items-center justify-between text-[11px] font-mono">
              <div>
                <span className="text-[9px] text-slate-500 block">INBOUND LISTENER</span>
                <span className="text-blue-300 font-bold">{activeClient.sshTransport ? `ssh-${activeClient.sshTransport==='tls'?'tls':'direct'}` : matchedSshInbound?.tag || 'inbound-ssh-dropbear'}</span>
              </div>
              <div className="text-right">
                <span className="text-[9px] text-slate-500 block">TRANSPORT & PORT</span>
                <span className="text-white font-bold">{(activeClient.sshTransport || matchedSshInbound?.transport)?.toUpperCase()} : {sshPort}</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 border-t border-white/5">
              <button
                type="button"
                onClick={() => copyText(`Host: ${serverIp}\nPort: ${sshPort}\nUser: ${activeClient.sshUsername}\nPass: ${activeClient.sshPassword}\nUDPGW: ${activeClient.sshTransport?'not installed':'7300'}\nTransport: ${activeClient.sshTransport || matchedSshInbound?.transport || 'tcp'}`, 'SSH Details')}
                className="flex items-center gap-1 text-[11px] text-[#3BF282] hover:underline"
              >
                {copiedKey === 'SSH Details' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>Copy Credentials</span>
              </button>

              <button
                type="button"
                onClick={() => copyText(sshCliCommand, 'CLI Command')}
                className="flex items-center gap-1 text-[11px] text-blue-400 hover:underline"
              >
                {copiedKey === 'CLI Command' ? <Check className="w-3.5 h-3.5" /> : <Terminal className="w-3.5 h-3.5" />}
                <span>Copy SOCKS5 CLI</span>
              </button>
            </div>
          </div>
        )}

        {/* Actions Footer */}
        <div className="flex items-center gap-3 w-full pt-2">
          <button
            onClick={async () => {
              if(exportState==='loading')return;
              setExportState('loading');
              try{
              const nodeProfiles = activeClient.nodeProfiles?.map(profile =>
                `# Server ${profile.serverId} (${profile.serverIp})\n`+
                (profile.inboundLinks || []).map(link => link.uri).join('\n')+
                (profile.wireguardConfig ? `\n\n# WireGuard Config\n${profile.wireguardConfig}` : '')+
                (profile.sshUsername ? `\n\n# SSH\nHost: ${profile.serverIp}\nPort: ${profile.sshPort}\nUser: ${profile.sshUsername}\nPassword: ${profile.sshPassword}\nTransport: ${profile.sshTransport}\nSNI: ${profile.sshSni || ''}` : '')
              ).join('\n\n');
              let fullSubscriptionExport = nodeProfiles || (dynamicInboundLinks.map(l => l.uri).join('\n') + (hasWg ? `\n\n# WireGuard Config\n${wireguardConf}` : ''));
              if(liveServerDetected()){
                const bundle=await apiService.getClientProfileBundle(activeClient.id);
                if(bundle.clientId!==activeClient.id||!Array.isArray(bundle.profiles)||!bundle.profiles.length)throw Error('Profile bundle is unavailable');
                fullSubscriptionExport=bundle.profiles.map(profile=>`# Server ${profile.serverId} (${profile.serverHost})\n`+profile.links.map(link=>link.uri).join('\n')+(profile.wireguardConfig?`\n\n# WireGuard\n${profile.wireguardConfig}`:'')+(profile.ssh?`\n\n# SSH\nHost: ${profile.serverHost}\n`+Object.entries(profile.ssh).map(([key,value])=>`${key}: ${value}`).join('\n'):'')).join('\n\n');
              }
              const blob = new Blob([fullSubscriptionExport], { type: 'text/plain;charset=utf-8' });
              const url = URL.createObjectURL(blob);
              const a = document.createElement('a');
              a.href = url;
              a.download = `${clientName.replace(/\s+/g, '_')}_all_inbounds_config.txt`;
              a.click();

              URL.revokeObjectURL(url);
              setExportState('idle');
              }catch{setExportState('failed');}
            }}
            className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white font-medium text-xs border border-white/10 transition-colors"
          >
            <Download className="w-4 h-4 text-slate-400" />
            <span>{exportState==='loading'?'Receiving Profiles�':exportState==='failed'?'Export Failed � Retry':'Export All Profiles'}</span>
          </button>
          <button
            onClick={onClose}
            className="flex-1 px-4 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-semibold text-xs transition-colors"
          >
            Done
          </button>
        </div>
      </div>
    </Modal>
  );
};
