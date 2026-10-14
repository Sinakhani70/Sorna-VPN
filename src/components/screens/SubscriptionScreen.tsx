import {liveServerDetected} from '../../services/liveMode';
import {xrayProfileExport} from '../../services/xrayProfileExport';
import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { TechnicalValue } from '../common/TechnicalValue';
import { QrModal } from '../common/QrModal';
import { 
  Link2, 
  QrCode, 
  Copy, 
  Download, 
  Check, 
  Smartphone,
  ShieldCheck,
  CheckCircle2,
  Sliders,
  Filter,
  Eye,
  Radio,
  Lock,
  Network,
  Zap,
  ChevronDown,
  ChevronUp
} from 'lucide-react';
import { ProtocolDefinition, VPNClient } from '../../types';

// Helper to normalize strings for 100% resilient comparison (ignores dashes, spaces, case)
const normalizeKey = (val?: string): string => {
  if (!val) return '';
  return val.toLowerCase().replace(/[^a-z0-9]/g, '');
};

export const SubscriptionScreen: React.FC = () => {
  const { clients, protocols, servers, updateClient, setToast, language } = useApp();
  const [selectedClientId, setSelectedClientId] = useState<string>(clients[0]?.id || '');
  const [format, setFormat] = useState<'b64' | 'clash' | 'singbox'>('b64');
  const [copied, setCopied] = useState(false);
  const [copiedFeed, setCopiedFeed] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(true);

  // Active client reference
  const activeClient: VPNClient | undefined = useMemo(() => {
    return clients.find(c => c.id === selectedClientId) || clients[0];
  }, [clients, selectedClientId]);

  // Synchronize selectedClientId if empty
  useEffect(() => {
    if (!selectedClientId && clients.length > 0) {
      setSelectedClientId(clients[0].id);
    }
  }, [clients, selectedClientId]);

  // Local state for active client's included inbounds (instant UI updates with zero lag)
  const [clientInbounds, setClientInbounds] = useState<string[]>([]);

  // When active client changes or initially loads, initialize local selected inbounds
  useEffect(() => {
    if (activeClient) {
      setClientInbounds(activeClient.protocols || []);
    }
  }, [activeClient?.id, activeClient?.protocols]);

  // Check if a given protocol is currently active in the subscription
  const isProtocolIncluded = (proto: ProtocolDefinition): boolean => {
    const pIdNorm = normalizeKey(proto.id);
    const pCodeNorm = normalizeKey(proto.code);
    const pNameNorm = normalizeKey(proto.name);

    return clientInbounds.some(item => {
      const itemNorm = normalizeKey(item);
      if (!itemNorm) return false;
      return (
        itemNorm === pIdNorm ||
        itemNorm === pCodeNorm ||
        itemNorm === pNameNorm ||
        (pCodeNorm && itemNorm.includes(pCodeNorm)) ||
        (itemNorm.length >= 4 && pCodeNorm && pCodeNorm.includes(itemNorm)) ||
        (itemNorm.length >= 5 && pNameNorm && pNameNorm.includes(itemNorm))
      );
    });
  };

  // Toggle protocol in/out of subscription
  const handleToggleProtocol = async (proto: ProtocolDefinition) => {
    if (!activeClient) return;
    const isCurrentlyChecked = isProtocolIncluded(proto);
    const pIdNorm = normalizeKey(proto.id);
    const pCodeNorm = normalizeKey(proto.code);
    const pNameNorm = normalizeKey(proto.name);

    let nextProtocols: string[];

    if (isCurrentlyChecked) {
      // Untick / Remove
      nextProtocols = clientInbounds.filter(item => {
        const itemNorm = normalizeKey(item);
        const matches = (
          itemNorm === pIdNorm ||
          itemNorm === pCodeNorm ||
          itemNorm === pNameNorm ||
          (pCodeNorm && itemNorm.includes(pCodeNorm)) ||
          (itemNorm.length >= 4 && pCodeNorm && pCodeNorm.includes(itemNorm)) ||
          (itemNorm.length >= 5 && pNameNorm && pNameNorm.includes(itemNorm))
        );
        return !matches;
      });
    } else {
      // Tick / Add
      const canonicalCode = proto.code || proto.name;
      nextProtocols = [...clientInbounds, canonicalCode];
    }

    // 1. Immediately update local state so checkmarks toggle instantly
    setClientInbounds(nextProtocols);

    // 2. Persist to API / AppContext
    try {
      await updateClient(activeClient.id, { protocols: nextProtocols });
    } catch (err) {
      console.error('Error updating client protocols', err);
    }

    setToast(
      language === 'fa'
        ? (isCurrentlyChecked 
            ? `اینباند «${proto.name}» از سابسکریپشن برداشته شد` 
            : `اینباند «${proto.name}» به سابسکریپشن اضافه شد`)
        : (isCurrentlyChecked 
            ? `Removed "${proto.name}" from subscription` 
            : `Added "${proto.name}" to subscription`)
    );
  };

  // Preset: Select All
  const handleSelectAll = async () => {
    if (!activeClient) return;
    const allCodes = protocols.map(p => p.code || p.name);
    setClientInbounds(allCodes);
    await updateClient(activeClient.id, { protocols: allCodes });
    setToast(language === 'fa' ? 'تمامی اینباندها انتخاب و تیک زده شدند' : 'All available inbounds checked');
  };

  // Preset: Anti-DPI (Reality & TLS)
  const handleSelectAntiDpiOnly = async () => {
    if (!activeClient) return;
    const antiDpiCodes = protocols
      .filter(p => p.security.toLowerCase().includes('reality') || p.security.toLowerCase().includes('tls'))
      .map(p => p.code || p.name);
    
    setClientInbounds(antiDpiCodes);
    await updateClient(activeClient.id, { protocols: antiDpiCodes });
    setToast(language === 'fa' ? 'فقط اینباندهای ضدسانسور (REALITY و TLS) انتخاب شدند' : 'Filtered to Anti-DPI & TLS inbounds');
  };

  // Preset: UDP & WireGuard
  const handleSelectUdpOnly = async () => {
    if (!activeClient) return;
    const udpCodes = protocols
      .filter(p => p.transport.toLowerCase().includes('quic') || p.category === 'other' || p.name.toLowerCase().includes('wireguard'))
      .map(p => p.code || p.name);
    
    setClientInbounds(udpCodes);
    await updateClient(activeClient.id, { protocols: udpCodes });
    setToast(language === 'fa' ? 'اینباندهای سریع UDP و WireGuard انتخاب شدند' : 'Filtered to UDP & WireGuard inbounds');
  };

  // Active inbounds list & count
  const activeInbounds = useMemo(() => {
    return protocols.filter(isProtocolIncluded);
  }, [protocols, clientInbounds]);

  const includedCount = activeInbounds.length;

  // Selected inbound codes string for subscription URL query
  const selectedInboundCodes = useMemo(() => {
    return activeInbounds
      .map(p => p.code || p.id)
      .join(',');
  }, [activeInbounds]);

  const baseSubUrl = activeClient?.subscriptionUrl || `https://de.sorna-infra.net:8443/sub/${activeClient?.uuid || 'default-user'}`;
  const subUrl = liveServerDetected()?baseSubUrl:selectedInboundCodes 
    ? `${baseSubUrl}?inbounds=${encodeURIComponent(selectedInboundCodes)}&format=${format}` 
    : `${baseSubUrl}?format=${format}`;

  // Live generated simulated configuration payload
  const generatedFeedPreview = useMemo(() => {
    if (!activeClient) return '';
    if(liveServerDetected())return xrayProfileExport(activeClient.inboundLinks||[],format);
    const mainServer = servers[0] || { ip: '142.250.180.206', domain: 'de.sorna-infra.net' };
    const host = mainServer.domain || mainServer.ip;

    if (activeInbounds.length === 0) {
      return language === 'fa'
        ? '# هیچ اینباندی انتخاب نشده است. لطفاً حداقل یک اینباند را از لیست بالا تیک بزنید.'
        : '# No inbounds selected. Please check at least one inbound listener above.';
    }

    if (format === 'b64') {
      const links = activeInbounds.map(proto => {
        const port = proto.defaultPort || 443;
        const remark = encodeURIComponent(`${activeClient.name} - ${proto.name}`);
        if (proto.name.toLowerCase().includes('reality')) {
          return `vless://${activeClient.uuid}@${host}:${port}?encryption=none&security=reality&sni=gateway.icloud.com&fp=chrome&pbk=SORNA_X25519_PUBLIC_KEY&type=tcp#${remark}`;
        } else if (proto.name.toLowerCase().includes('trojan')) {
          return `trojan://${activeClient.uuid}@${host}:${port}?security=tls&sni=${host}&type=tcp#${remark}`;
        } else if (proto.name.toLowerCase().includes('wireguard')) {
          return `wireguard://${activeClient.uuid}@${host}:${port}?publickey=SORNA_WG_PUBKEY&ip=10.0.0.2/32#${remark}`;
        } else if (proto.transport.toLowerCase().includes('ws')) {
          return `vless://${activeClient.uuid}@${host}:${port}?path=%2Fstream&security=tls&encryption=none&host=${host}&type=ws#${remark}`;
        } else {
          return `vless://${activeClient.uuid}@${host}:${port}?security=${proto.security.toLowerCase()}&type=${proto.transport.toLowerCase()}#${remark}`;
        }
      });
      return links.join('\n');
    }

    if (format === 'clash') {
      const proxies = activeInbounds.map(proto => {
        const port = proto.defaultPort || 443;
        return `  - name: "${activeClient.name} - ${proto.name}"\n    type: ${proto.name.toLowerCase().includes('trojan') ? 'trojan' : 'vless'}\n    server: ${host}\n    port: ${port}\n    uuid: ${activeClient.uuid}\n    network: ${proto.transport.toLowerCase().includes('ws') ? 'ws' : 'tcp'}\n    tls: true\n    udp: true`;
      }).join('\n');

      return `proxies:\n${proxies}\n\nproxy-groups:\n  - name: "Sorna-Auto"\n    type: url-test\n    proxies:\n${activeInbounds.map(p => `      - "${activeClient.name} - ${p.name}"`).join('\n')}\n    url: 'http://www.gstatic.com/generate_204'\n    interval: 300`;
    }

    if (format === 'singbox') {
      const outbounds = activeInbounds.map(proto => ({
        tag: `${proto.name} - ${proto.defaultPort}`,
        type: proto.name.toLowerCase().includes('trojan') ? 'trojan' : 'vless',
        server: host,
        server_port: proto.defaultPort || 443,
        uuid: activeClient.uuid,
        network: proto.transport.toLowerCase().includes('ws') ? 'ws' : 'tcp',
        tls: {
          enabled: true,
          server_name: host
        }
      }));

      return JSON.stringify({
        outbounds: outbounds
      }, null, 2);
    }

    return '';
  }, [activeClient, activeInbounds, format, servers, language]);

  const clientApps = [
    { name: 'v2rayN', os: 'Windows', icon: '🪟' },
    { name: 'v2rayNG', os: 'Android', icon: '🤖' },
    { name: 'Shadowrocket', os: 'iOS / macOS', icon: '🍎' },
    { name: 'Streisand', os: 'iOS', icon: '📱' },
    { name: 'Sing-Box', os: 'Multi-platform', icon: '📦' },
    { name: 'Clash Verge', os: 'Windows / Mac', icon: '⚡' },
    { name: 'NekoBox', os: 'Android / PC', icon: '🐱' },
  ];

  const handleCopySubUrl = () => {
    navigator.clipboard.writeText(subUrl);
    setCopied(true);
    setToast(language === 'fa' ? 'لینک سابسکریپشن با موفقیت کپی شد' : 'Subscription URL copied to clipboard');
    setTimeout(() => setCopied(false), 2000);
  };

  const handleCopyFeed = () => {
    navigator.clipboard.writeText(generatedFeedPreview);
    setCopiedFeed(true);
    setToast(language === 'fa' ? 'محتوای خام کانفیگ‌ها در کلیپ‌بورد کپی شد' : 'Raw feed payload copied to clipboard');
    setTimeout(() => setCopiedFeed(false), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
          <Link2 className="w-6 h-6 text-[#3BF282]" />
          <span>
            {language === 'fa' ? 'لینک‌های سابسکریپشن جامع و مدیریت اینباندها' : 'Universal Subscription & Inbound Profiles'}
          </span>
        </h1>
        <p className="text-xs text-slate-400 mt-1">
          {language === 'fa' 
            ? 'توزیع سابسکریپشن خودکار با قابلیت انتخاب دقیق اینباندهای رمزنگاری سازگار با کلاینت‌های اندروید، iOS، ویندوز و مکینتاش.'
            : 'Distribute auto-updating subscription feeds with precision inbound selection compatible with major VPN clients.'}
        </p>
      </div>

      {/* Subscription Selector Card */}
      <GlassCard className="space-y-5 p-5 sm:p-6">
        {/* Row 1: Profile Selector & Format Picker */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
          <div className="flex-1 max-w-md">
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              {language === 'fa' ? 'انتخاب پروفایل کاربر / کلاینت' : 'Select Client Profile'}
            </label>
            <select
              value={selectedClientId}
              onChange={(e) => setSelectedClientId(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-black/50 border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none cursor-pointer"
            >
              {clients.map(c => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.uuid.substring(0, 8)}...) — {c.trafficUsedGb}/{c.trafficLimitGb} GB
                </option>
              ))}
            </select>
          </div>

          {/* Feed Output Format */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1">
              {language === 'fa' ? 'فرمت خروجی فید سابسکریپشن' : 'Subscription Feed Format'}
            </label>
            <div className="flex bg-black/50 p-1 rounded-xl border border-white/10 text-xs">
              <button
                type="button"
                onClick={() => setFormat('b64')}
                className={`px-3 py-1.5 rounded-lg font-mono transition-colors ${
                  format === 'b64' ? 'bg-[#3BF282] text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Base64 V2Ray
              </button>
              <button
                type="button"
                onClick={() => setFormat('clash')}
                className={`px-3 py-1.5 rounded-lg font-mono transition-colors ${
                  format === 'clash' ? 'bg-[#3BF282] text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Clash YAML
              </button>
              <button
                type="button"
                onClick={() => setFormat('singbox')}
                className={`px-3 py-1.5 rounded-lg font-mono transition-colors ${
                  format === 'singbox' ? 'bg-[#3BF282] text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                Sing-Box JSON
              </button>
            </div>
          </div>
        </div>

        {/* ========================================================================= */}
        {/* INBOUND SELECTION SECTION: WHICH INBOUNDS GO INTO THIS SUBSCRIPTION */}
        {/* ========================================================================= */}
        <div className="p-4 rounded-xl bg-black/40 border border-white/10 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2 border-b border-white/10">
            <div>
              <div className="flex items-center gap-2">
                <Sliders className="w-4 h-4 text-[#3BF282]" />
                <span className="font-bold text-white text-xs">
                  {language === 'fa' 
                    ? 'اینباندهای مجاز در این سابسکریپشن' 
                    : 'Included Inbound Listeners in Subscription'}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#3BF282]/15 text-[#3BF282] text-[10px] font-mono font-bold">
                  {language === 'fa' 
                    ? `${includedCount} از ${protocols.length} تیک خورده` 
                    : `${includedCount} of ${protocols.length} active`}
                </span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {language === 'fa' 
                  ? 'برای اضافه یا حذف هر اینباند، روی آن کلیک کنید تا تیک مربوطه فعال یا غیرفعال شود:' 
                  : 'Click any inbound to toggle its checkbox and include or exclude it from the feed:'}
              </p>
            </div>

            {/* Presets */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={handleSelectAll}
                className="px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-[10px] font-medium border border-white/5 transition-colors"
              >
                {language === 'fa' ? 'انتخاب همه' : 'Select All'}
              </button>
              <button
                type="button"
                onClick={handleSelectAntiDpiOnly}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 text-[10px] font-medium border border-emerald-500/20 transition-colors"
              >
                {language === 'fa' ? 'فقط ضدسانسور (Reality/TLS)' : 'Anti-DPI / Reality Only'}
              </button>
              <button
                type="button"
                onClick={handleSelectUdpOnly}
                className="px-2.5 py-1 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-400 text-[10px] font-medium border border-sky-500/20 transition-colors"
              >
                {language === 'fa' ? 'فقط UDP و WireGuard' : 'UDP / WireGuard Only'}
              </button>
            </div>
          </div>

          {/* Interactive Inbounds Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
            {protocols.map(proto => {
              const active = isProtocolIncluded(proto);
              return (
                <label
                  key={proto.id}
                  onClick={(e) => {
                    // Prevent double-toggle if clicking directly on input
                    if ((e.target as HTMLElement).tagName.toLowerCase() === 'input') return;
                    e.preventDefault();
                    handleToggleProtocol(proto);
                  }}
                  className={`p-3 rounded-xl border transition-all flex items-start gap-3 cursor-pointer select-none ${
                    language === 'fa' ? 'text-right' : 'text-left'
                  } ${
                    active 
                      ? 'bg-[#3BF282]/10 border-[#3BF282] text-white shadow-md shadow-[#3BF282]/5' 
                      : 'bg-[#0D1216]/70 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-300'
                  }`}
                >
                  {/* Real Checkbox input */}
                  <div className="pt-0.5 shrink-0 flex items-center justify-center">
                    <input
                      type="checkbox"
                      checked={active}
                      onChange={() => handleToggleProtocol(proto)}
                      className="w-4 h-4 rounded border-white/20 accent-[#3BF282] cursor-pointer"
                    />
                  </div>

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1.5">
                      <span className={`text-xs font-bold truncate ${active ? 'text-white' : 'text-slate-300'}`}>
                        {proto.name}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-black/50 text-slate-300 shrink-0 border border-white/5">
                        :{proto.defaultPort}
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 mt-1.5 flex-wrap">
                      <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                        active ? 'bg-[#3BF282]/20 text-[#3BF282] font-semibold' : 'bg-white/5 text-slate-400'
                      }`}>
                        {proto.transport}
                      </span>
                      <span className={`text-[9px] px-1.5 py-0.5 rounded font-mono ${
                        active ? 'bg-white/10 text-slate-200' : 'bg-white/5 text-slate-400'
                      }`}>
                        {proto.security}
                      </span>
                      <span className="text-[9px] font-mono text-slate-400 uppercase">
                        {proto.category}
                      </span>
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        {/* Dynamic Subscription URL Display */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label className="block text-xs font-semibold text-slate-300">
              {language === 'fa' ? 'آدرس اندپوئینت سابسکریپشن خودکار' : 'Auto-Updating Subscription Endpoint'}
            </label>
            <span className="text-[11px] font-mono text-[#3BF282]">
              {includedCount} {language === 'fa' ? 'اینباند اعمال شده' : 'inbounds applied'}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch gap-2">
            <div className="flex-1">
              <TechnicalValue value={subUrl} canCopy={true} className="w-full justify-between py-2.5" />
            </div>

            <button
              type="button"
              onClick={handleCopySubUrl}
              className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs border border-white/10 transition-colors"
            >
              {copied ? <Check className="w-4 h-4 text-[#3BF282]" /> : <Copy className="w-4 h-4 text-slate-300" />}
              <span>{copied ? (language === 'fa' ? 'کپی شد' : 'Copied') : (language === 'fa' ? 'کپی لینک' : 'Copy Link')}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowQr(true)}
              className="flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#3BF282]/15 hover:bg-[#3BF282]/25 text-[#3BF282] font-semibold text-xs border border-[#3BF282]/30 transition-colors"
            >
              <QrCode className="w-4 h-4" />
              <span>{language === 'fa' ? 'نمایش کد QR' : 'Show QR Code'}</span>
            </button>
          </div>
        </div>

        {/* Live Generated Feed Preview (Expandable) */}
        <div className="border border-white/10 rounded-xl overflow-hidden bg-black/40">
          <button
            type="button"
            onClick={() => setShowLivePreview(!showLivePreview)}
            className="w-full p-3 flex items-center justify-between text-xs font-bold text-slate-300 hover:text-white transition-colors bg-white/5"
          >
            <div className="flex items-center gap-2">
              <Eye className="w-4 h-4 text-[#3BF282]" />
              <span>
                {language === 'fa' 
                  ? `پیش‌نمایش خروجی فید (${format.toUpperCase()}) — ${includedCount} کانفیگ تولید شده`
                  : `Live Feed Payload Preview (${format.toUpperCase()}) — ${includedCount} inbounds generated`}
              </span>
            </div>
            <div className="flex items-center gap-2 text-slate-400">
              <span className="text-[10px] font-mono font-normal">
                {showLivePreview ? (language === 'fa' ? 'بستن پیش‌نمایش' : 'Hide') : (language === 'fa' ? 'مشاهده پیش‌نمایش' : 'Expand')}
              </span>
              {showLivePreview ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </div>
          </button>

          {showLivePreview && (
            <div className="p-3.5 space-y-2 border-t border-white/5">
              <div className="flex items-center justify-between text-[11px] text-slate-400">
                <span>{language === 'fa' ? 'محتوای زنده فید که توسط کلاینت‌ها دریافت می‌شود:' : 'Export preview (subscription URL provides Base64 Xray links):'}</span>
                <button
                  type="button"
                  onClick={handleCopyFeed}
                  className="flex items-center gap-1 font-mono text-[#3BF282] hover:underline"
                >
                  {copiedFeed ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedFeed ? (language === 'fa' ? 'کپی شد' : 'Copied') : (language === 'fa' ? 'کپی متن کامل' : 'Copy Payload')}</span>
                </button>
              </div>
              <pre
                dir="ltr"
                className="p-3 rounded-lg bg-black/80 border border-white/10 text-emerald-400 font-mono text-[11px] max-h-48 overflow-y-auto whitespace-pre-wrap leading-relaxed"
              >
                {generatedFeedPreview}
              </pre>
            </div>
          )}
        </div>

        {/* Subscription Metadata Headers Preview */}
        <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1.5 text-xs font-mono">
          <span className="text-slate-400 font-sans font-bold uppercase tracking-wider text-[11px] block">
            {language === 'fa' ? 'هدرهای HTTP وضعیت کاربر (Subscription-Userinfo)' : 'Generated HTTP Headers (Subscription Userinfo)'}
          </span>
          <div className="text-slate-300 text-[11px] truncate">
            Subscription-Userinfo: upload={(activeClient?.trafficUsedGb || 0) * 1024 * 1024}; download={(activeClient?.trafficUsedGb || 0) * 1024 * 1024 * 3}; total={(activeClient?.trafficLimitGb || 50) * 1024 * 1024 * 1024}; expire=1789123200
          </div>
          <div className="text-slate-500 text-[10px]">
            {language === 'fa' 
              ? '# سازگار با بازه‌های زمانی رفرش خودکار کلاینت‌ها (پیش‌فرض ۲۴ ساعت)' 
              : '# Compatible with client auto-refresh intervals (default 24h)'}
          </div>
        </div>
      </GlassCard>

      {/* Supported Client Ecosystem Grid */}
      <div>
        <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
          {language === 'fa' ? 'نرم‌افزارهای کلاینت سازگار' : 'Compatible Client Applications'}
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          {clientApps.map(app => (
            <div key={app.name} className="p-3 rounded-xl bg-[#0E1317] border border-white/5 text-center">
              <div className="text-2xl mb-1">{app.icon}</div>
              <div className="text-xs font-bold text-white font-mono">{app.name}</div>
              <div className="text-[10px] text-slate-400 mt-0.5">{app.os}</div>
            </div>
          ))}
        </div>
      </div>

      {/* QR Code Modal */}
      {showQr && (
        <QrModal
          isOpen={true}
          onClose={() => setShowQr(false)}
          title={`Subscription Feed: ${activeClient?.name || 'Client'}`}
          client={activeClient}
          uri={subUrl}
          protocols={activeInbounds.map(p => p.name)}
          clientName={activeClient?.name || 'Client'}
        />
      )}
    </div>
  );
};
