import React, { useState } from 'react';
import { 
  XraySecurityType, 
  XrayTLSSettings, 
  XrayRealitySettings, 
  XrayProtocolType, 
  XrayTransportType 
} from '../../types/xray';
import { getCompatibleSecurity } from '../../services/xrayCapabilities';
import { xrayInboundService } from '../../services/xrayInboundService';
import { 
  Lock, 
  Shield, 
  Check, 
  RefreshCw, 
  Eye, 
  EyeOff, 
  Plus, 
  Trash2, 
  ExternalLink,
  HelpCircle,
  Copy,
  AlertTriangle
} from 'lucide-react';

interface Props {
  protocol: XrayProtocolType;
  transport: XrayTransportType;
  security: XraySecurityType;
  tlsSettings?: XrayTLSSettings;
  realitySettings?: XrayRealitySettings;
  language: 'en' | 'fa';
  onChangeSecurity: (sec: XraySecurityType) => void;
  onChangeTls: (tls: XrayTLSSettings) => void;
  onChangeReality: (reality: XrayRealitySettings) => void;
}

export const XraySecuritySection: React.FC<Props> = ({
  protocol,
  transport,
  security,
  tlsSettings,
  realitySettings,
  language,
  onChangeSecurity,
  onChangeTls,
  onChangeReality
}) => {
  const [showPrivateKey, setShowPrivateKey] = useState(false);
  const [newSniInput, setNewSniInput] = useState('');
  const [newShortIdInput, setNewShortIdInput] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const compatibleSecurities = getCompatibleSecurity(protocol, transport);

  const copyVal = (keyName: string, val: string) => {
    navigator.clipboard.writeText(val);
    setCopiedKey(keyName);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  const currentTls: XrayTLSSettings = tlsSettings || {
    serverName: 'de.sorna-infra.net',
    certificateSource: 'acme',
    alpn: ['h2', 'http/1.1'],
    minVersion: '1.2',
    maxVersion: '1.3',
    rejectUnknownSni: true
  };

  const currentReality: XrayRealitySettings = realitySettings || {
    show: false,
    dest: 'gateway.icloud.com:443',
    serverNames: ['gateway.icloud.com', 'icloud.com'],
    privateKey: '',
    publicKey: '',
    shortIds: ['a1b2c3d4e5f60718'],
    fingerprint: 'chrome',
    spiderX: '/'
  };

  const handleGenerateRealityKeys = () => {
    const keys = xrayInboundService.generateRealityKeys();
    onChangeReality({
      ...currentReality,
      privateKey: keys.privateKey,
      publicKey: keys.publicKey
    });
  };

  const handleAddShortId = () => {
    const generated = xrayInboundService.generateShortId();
    const existing = currentReality.shortIds || [];
    if (!existing.includes(generated)) {
      onChangeReality({
        ...currentReality,
        shortIds: [...existing, generated]
      });
    }
  };

  const handleRemoveShortId = (idx: number) => {
    onChangeReality({
      ...currentReality,
      shortIds: currentReality.shortIds.filter((_, i) => i !== idx)
    });
  };

  const handleAddSni = () => {
    if (!newSniInput.trim()) return;
    const clean = newSniInput.trim().toLowerCase();
    if (!currentReality.serverNames.includes(clean)) {
      onChangeReality({
        ...currentReality,
        serverNames: [...currentReality.serverNames, clean]
      });
      setNewSniInput('');
    }
  };

  const handleRemoveSni = (name: string) => {
    onChangeReality({
      ...currentReality,
      serverNames: currentReality.serverNames.filter(s => s !== name)
    });
  };

  const toggleAlpn = (val: string) => {
    const current = currentTls.alpn || [];
    const next = current.includes(val) ? current.filter(x => x !== val) : [...current, val];
    onChangeTls({ ...currentTls, alpn: next });
  };

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#3BF282]" />
          <span>{language === 'fa' ? 'امنیت و استتار ارتباط (Stream Security & Encryption)' : 'Stream Security & Encryption'}</span>
        </h4>
        <p className="text-xs text-slate-400 mt-0.5">
          {language === 'fa'
            ? 'انتخاب استتار REALITY (بدون نیاز به دامنه)، استاندارد TLS با گواهی یا بدون رمزگذاری لایه انتقال'
            : 'Select REALITY camouflage (anti-DPI without custom domain), TLS 1.3 encryption, or cleartext.'}
        </p>
      </div>

      {/* Security Selector Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {[
          {
            id: 'reality',
            name: 'REALITY',
            sub: 'Camouflage / Zero-Domain',
            badge: 'Anti-DPI',
            desc: 'Mimics real foreign web servers (Apple/Google). Immune to active probing.'
          },
          {
            id: 'tls',
            name: 'TLS 1.3',
            sub: 'Standard Certificate',
            badge: 'Verified',
            desc: 'Standard TLS encryption using Let\'s Encrypt ACME domain certificates.'
          },
          {
            id: 'none',
            name: 'None',
            sub: 'Cleartext / AEAD',
            badge: 'Direct',
            desc: 'No stream encryption. Suitable for Shadowsocks or local reverse proxies.'
          }
        ].map(item => {
          const isCompatible = compatibleSecurities.includes(item.id as XraySecurityType);
          const isSelected = security === item.id;

          return (
            <button
              key={item.id}
              type="button"
              disabled={!isCompatible}
              onClick={() => onChangeSecurity(item.id as XraySecurityType)}
              className={`p-3 rounded-xl border text-left transition-all ${
                isSelected 
                  ? 'bg-[#3BF282]/15 border-[#3BF282] text-white shadow-sm' 
                  : isCompatible
                    ? 'bg-black/30 border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                    : 'bg-black/10 border-white/5 text-slate-600 opacity-40 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between font-bold text-xs text-white">
                <span>{item.name}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#3BF282]" />}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 font-medium">{item.sub}</div>
              <div className="text-[9px] text-slate-500 mt-1 line-clamp-1">{item.desc}</div>
            </button>
          );
        })}
      </div>

      {/* REALITY Settings Panel */}
      {security === 'reality' && (
        <div className="p-4 rounded-xl bg-black/40 border border-white/10 text-xs space-y-4">
          <div className="flex items-center justify-between pb-2 border-b border-white/10">
            <span className="font-bold text-white text-xs flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#3BF282]" />
              <span>{language === 'fa' ? 'تنظیمات اختصاصی پروتکل REALITY' : 'REALITY Camouflage Configuration'}</span>
            </span>
            <button
              type="button"
              onClick={handleGenerateRealityKeys}
              className="flex items-center gap-1 px-2.5 py-1 rounded bg-[#3BF282]/15 hover:bg-[#3BF282]/25 text-[#3BF282] border border-[#3BF282]/30 text-[11px] font-bold transition-colors"
            >
              <RefreshCw className="w-3 h-3" />
              <span>{language === 'fa' ? 'تولید کلیدهای REALITY' : 'Generate REALITY Keys'}</span>
            </button>
          </div>

          {/* Dest Target */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-slate-300 font-semibold">
                {language === 'fa' ? 'سرور مقصد استتار (Dest / Target)' : 'Camouflage Target (Dest / Fallback Host:Port)'}
              </label>
              <span className="text-[10px] text-slate-500 font-mono">Format: host:port</span>
            </div>
            <input
              type="text"
              value={currentReality.dest}
              onChange={(e) => onChangeReality({ ...currentReality, dest: e.target.value })}
              placeholder="e.g. gateway.icloud.com:443 or dl.google.com:443"
              className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
            />
          </div>

          {/* Server Names (SNI) */}
          <div>
            <label className="block text-slate-300 font-semibold mb-1">
              {language === 'fa' ? 'نام‌های سرور مجاز (Server Names / SNI)' : 'Server Names (SNI Multi-Domain)'}
            </label>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {currentReality.serverNames.map((sni) => (
                <span 
                  key={sni}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 border border-white/10 font-mono text-[11px] text-slate-300"
                >
                  <span>{sni}</span>
                  {currentReality.serverNames.length > 1 && (
                    <button
                      type="button"
                      onClick={() => handleRemoveSni(sni)}
                      className="text-slate-500 hover:text-rose-400"
                    >
                      ×
                    </button>
                  )}
                </span>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={newSniInput}
                onChange={(e) => setNewSniInput(e.target.value)}
                onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddSni(); } }}
                placeholder="Add SNI (e.g. icloud.com) and press Enter"
                className="flex-1 px-2.5 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
              />
              <button
                type="button"
                onClick={handleAddSni}
                className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-semibold"
              >
                {language === 'fa' ? 'افزودن' : 'Add'}
              </button>
            </div>
          </div>

          {/* Cryptographic Keys: Server Secret vs Client Distributable */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
            {/* Private Key (Server Secret) */}
            <div className="p-3 rounded-lg bg-rose-500/5 border border-rose-500/20">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-rose-300 text-[11px] flex items-center gap-1">
                  <Lock className="w-3 h-3 text-rose-400" />
                  <span>Server Secret (Private Key)</span>
                </span>
                <button
                  type="button"
                  onClick={() => setShowPrivateKey(!showPrivateKey)}
                  className="text-slate-400 hover:text-white"
                  title="Toggle visibility"
                >
                  {showPrivateKey ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                </button>
              </div>
              <input
                type={showPrivateKey ? 'text' : 'password'}
                value={currentReality.privateKey || ''}
                onChange={(e) => onChangeReality({ ...currentReality, privateKey: e.target.value })}
                placeholder="Server x25519 Private Key"
                className="w-full px-2 py-1 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[10px]"
              />
            </div>

            {/* Public Key (Client Distributable) */}
            <div className="p-3 rounded-lg bg-[#3BF282]/5 border border-[#3BF282]/20">
              <div className="flex items-center justify-between mb-1">
                <span className="font-bold text-[#3BF282] text-[11px] flex items-center gap-1">
                  <Shield className="w-3 h-3 text-[#3BF282]" />
                  <span>Client Public Key (Distributable)</span>
                </span>
                {currentReality.publicKey && (
                  <button
                    type="button"
                    onClick={() => copyVal('pub', currentReality.publicKey)}
                    className="text-slate-400 hover:text-[#3BF282]"
                    title="Copy Public Key"
                  >
                    {copiedKey === 'pub' ? <Check className="w-3 h-3 text-[#3BF282]" /> : <Copy className="w-3 h-3" />}
                  </button>
                )}
              </div>
              <input
                type="text"
                value={currentReality.publicKey || ''}
                onChange={(e) => onChangeReality({ ...currentReality, publicKey: e.target.value })}
                placeholder="Client x25519 Public Key"
                className="w-full px-2 py-1 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[10px]"
              />
            </div>
          </div>

          {/* Short IDs & Fingerprint */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-slate-300 font-semibold">Short IDs</label>
                <button
                  type="button"
                  onClick={handleAddShortId}
                  className="text-[10px] text-[#3BF282] hover:underline flex items-center gap-1"
                >
                  <Plus className="w-2.5 h-2.5" />
                  <span>{language === 'fa' ? 'تولید شناسه جدید' : 'Generate Short ID'}</span>
                </button>
              </div>
              <div className="space-y-1">
                {currentReality.shortIds.map((sid, idx) => (
                  <div key={idx} className="flex items-center gap-1.5">
                    <input
                      type="text"
                      value={sid}
                      readOnly
                      className="flex-1 px-2 py-1 rounded bg-[#0D1216] border border-white/10 text-slate-300 font-mono text-[11px]"
                    />
                    {currentReality.shortIds.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveShortId(idx)}
                        className="p-1 rounded text-slate-500 hover:text-rose-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">Client uTLS Fingerprint</label>
              <select
                value={currentReality.fingerprint || 'chrome'}
                onChange={(e) => onChangeReality({ ...currentReality, fingerprint: e.target.value as any })}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              >
                <option value="chrome">chrome (Google Chrome TLS stack)</option>
                <option value="firefox">firefox (Mozilla Firefox)</option>
                <option value="safari">safari (Apple Safari WebKit)</option>
                <option value="ios">ios (Apple iOS Native)</option>
                <option value="android">android (Android Native TLS)</option>
                <option value="edge">edge (Microsoft Edge)</option>
                <option value="random">random (Randomized Profile)</option>
              </select>
            </div>
          </div>
        </div>
      )}

      {/* TLS Settings Panel */}
      {security === 'tls' && (
        <div className="p-4 rounded-xl bg-black/40 border border-white/10 text-xs space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                {language === 'fa' ? 'نام سرور / دامنه (Server Name / SNI)' : 'Server Name (SNI Domain)'}
              </label>
              <input
                type="text"
                value={currentTls.serverName}
                onChange={(e) => onChangeTls({ ...currentTls, serverName: e.target.value })}
                placeholder="de.sorna-infra.net"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-slate-300 font-semibold mb-1">
                {language === 'fa' ? 'منبع گواهی SSL' : 'Certificate Authority / Source'}
              </label>
              <select
                value={currentTls.certificateSource}
                onChange={(e) => onChangeTls({ ...currentTls, certificateSource: e.target.value as any })}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              >
                <option value="acme">Let's Encrypt ACME (Auto-Renewing)</option>
                <option value="sorna-managed">Sorna Managed Cluster Certificate</option>
                <option value="custom">Custom Uploaded Certificate</option>
                <option value="self-signed">Self-Signed (Testing Only)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
            <div>
              <label className="block text-slate-300 font-semibold mb-1.5">ALPN Protocols</label>
              <div className="flex gap-2">
                {['h2', 'http/1.1'].map(proto => (
                  <button
                    key={proto}
                    type="button"
                    onClick={() => toggleAlpn(proto)}
                    className={`px-3 py-1 rounded-lg border font-mono text-[11px] font-bold transition-all ${
                      currentTls.alpn?.includes(proto)
                        ? 'bg-[#3BF282]/15 border-[#3BF282] text-[#3BF282]'
                        : 'bg-black/30 border-white/10 text-slate-400'
                    }`}
                  >
                    {proto}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div>
                <div className="font-semibold text-white">Reject Unknown SNI</div>
                <div className="text-[10px] text-slate-400">Close connection if client SNI doesn't match</div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={currentTls.rejectUnknownSni}
                  onChange={(e) => onChangeTls({ ...currentTls, rejectUnknownSni: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-8 h-4 bg-slate-800 rounded-full peer peer-checked:bg-[#3BF282] peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all"></div>
              </label>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
