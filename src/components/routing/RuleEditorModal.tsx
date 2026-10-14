import React, { useState, useEffect } from 'react';
import { Modal } from '../common/Modal';
import { 
  RoutingRule, 
  RoutingAction, 
  RoutingCondition, 
  OutboundDefinition, 
  BalancerDefinition 
} from '../../types/routing';
import { ServerNode, TunnelNode, VPNClient } from '../../types';
import { 
  Sliders, 
  Globe, 
  Network, 
  Shield, 
  Users, 
  ArrowRight, 
  Plus, 
  Trash2, 
  Check, 
  Info, 
  Layers, 
  Server, 
  Radio, 
  HelpCircle,
  Eye
} from 'lucide-react';

interface RuleEditorModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (ruleData: Omit<RoutingRule, 'id' | 'status'>) => void;
  initialRule: RoutingRule | null;
  outbounds: OutboundDefinition[];
  balancers: BalancerDefinition[];
  servers: ServerNode[];
  tunnels: TunnelNode[];
  clients: VPNClient[];
  language: 'en' | 'fa';
}

export const RuleEditorModal: React.FC<RuleEditorModalProps> = ({
  isOpen,
  onClose,
  onSave,
  initialRule,
  outbounds,
  balancers,
  servers,
  tunnels,
  clients,
  language
}) => {
  const isFa = language === 'fa';

  // Mode: Simple vs Advanced
  const [mode, setMode] = useState<'simple' | 'advanced'>('simple');

  // General State
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<number>(10);
  const [enabled, setEnabled] = useState(true);

  // Match Conditions
  const [domainsInput, setDomainsInput] = useState('');
  const [ipsInput, setIpsInput] = useState('');
  const [portInput, setPortInput] = useState('');
  const [sourcePortInput, setSourcePortInput] = useState('');
  const [network, setNetwork] = useState<'any' | 'tcp' | 'udp' | 'tcp,udp'>('any');
  const [inboundTagsInput, setInboundTagsInput] = useState('');
  const [sourceIpsInput, setSourceIpsInput] = useState('');
  const [selectedClients, setSelectedClients] = useState<string[]>([]);
  const [selectedProtocols, setSelectedProtocols] = useState<string[]>([]);

  // Action & Target
  const [action, setAction] = useState<RoutingAction>('DIRECT');
  const [targetOutboundTag, setTargetOutboundTag] = useState('');
  const [targetTunnelId, setTargetTunnelId] = useState('');
  const [targetServerId, setTargetServerId] = useState('');
  const [targetBalancerTag, setTargetBalancerTag] = useState('');

  // Quick chips
  const addDomainChip = (chip: string) => {
    const list = domainsInput.split(',').map(s => s.trim()).filter(Boolean);
    if (!list.includes(chip)) {
      list.push(chip);
      setDomainsInput(list.join(', '));
    }
  };

  const addIpChip = (chip: string) => {
    const list = ipsInput.split(',').map(s => s.trim()).filter(Boolean);
    if (!list.includes(chip)) {
      list.push(chip);
      setIpsInput(list.join(', '));
    }
  };

  useEffect(() => {
    if (initialRule) {
      setName(initialRule.name);
      setDescription(initialRule.description || '');
      setPriority(initialRule.priority);
      setEnabled(initialRule.enabled);

      const cond = initialRule.conditions || {};
      setDomainsInput((cond.domains || []).join(', '));
      setIpsInput((cond.ips || []).join(', '));
      setPortInput(cond.port || '');
      setSourcePortInput(cond.sourcePort || '');
      setNetwork(cond.network || 'any');
      setInboundTagsInput((cond.inboundTags || []).join(', '));
      setSourceIpsInput((cond.sourceIps || []).join(', '));
      setSelectedClients(cond.clientIds || []);
      setSelectedProtocols(cond.protocols || []);

      setAction(initialRule.action);
      setTargetOutboundTag(initialRule.targetOutboundTag || (outbounds[0]?.tag || 'direct'));
      setTargetTunnelId(initialRule.targetTunnelId || (tunnels[0]?.id || ''));
      setTargetServerId(initialRule.targetServerId || (servers[0]?.id || ''));
      setTargetBalancerTag(initialRule.targetBalancerTag || (balancers[0]?.tag || ''));
    } else {
      setName('');
      setDescription('');
      setPriority(10);
      setEnabled(true);
      setDomainsInput('');
      setIpsInput('');
      setPortInput('');
      setSourcePortInput('');
      setNetwork('any');
      setInboundTagsInput('');
      setSourceIpsInput('');
      setSelectedClients([]);
      setSelectedProtocols([]);
      setAction('DIRECT');
      setTargetOutboundTag(outbounds[0]?.tag || 'direct');
      setTargetTunnelId(tunnels[0]?.id || '');
      setTargetServerId(servers[0]?.id || '');
      setTargetBalancerTag(balancers[0]?.tag || '');
    }
  }, [initialRule, isOpen]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;

    const domains = domainsInput.split(',').map(d => d.trim()).filter(Boolean);
    const ips = ipsInput.split(',').map(ip => ip.trim()).filter(Boolean);
    const inboundTags = inboundTagsInput.split(',').map(ib => ib.trim()).filter(Boolean);
    const sourceIps = sourceIpsInput.split(',').map(s => s.trim()).filter(Boolean);

    const conditions: RoutingCondition = {
      domains: domains.length > 0 ? domains : undefined,
      ips: ips.length > 0 ? ips : undefined,
      port: portInput.trim() || undefined,
      sourcePort: sourcePortInput.trim() || undefined,
      network: network !== 'any' ? network : undefined,
      inboundTags: inboundTags.length > 0 ? inboundTags : undefined,
      sourceIps: sourceIps.length > 0 ? sourceIps : undefined,
      clientIds: selectedClients.length > 0 ? selectedClients : undefined,
      protocols: selectedProtocols.length > 0 ? selectedProtocols : undefined
    };

    onSave({
      name: name.trim(),
      description: description.trim() || undefined,
      priority: Number(priority) || 10,
      enabled,
      conditions,
      action,
      targetOutboundTag: action === 'OUTBOUND' ? targetOutboundTag : (action === 'DIRECT' ? 'direct' : (action === 'BLOCK' ? 'block' : undefined)),
      targetTunnelId: action === 'TUNNEL' ? targetTunnelId : undefined,
      targetServerId: action === 'EXIT SERVER' ? targetServerId : undefined,
      targetBalancerTag: action === 'BALANCER' ? targetBalancerTag : undefined
    });

    onClose();
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={initialRule 
        ? (isFa ? `ویرایش قانون: ${initialRule.name}` : `Edit Rule: ${initialRule.name}`) 
        : (isFa ? 'تعریف قانون مسیریابی جدید' : 'Create New Routing Rule')}
      maxWidth="max-w-3xl"
    >
      <form onSubmit={handleSubmit} className="space-y-6 text-xs text-slate-300">
        {/* Mode Switcher */}
        <div className="flex items-center justify-between p-2 rounded-xl bg-black/40 border border-white/5">
          <div className="flex items-center gap-2">
            <span className="text-slate-400 font-semibold">{isFa ? 'حالت ویرایشگر:' : 'Editor Mode:'}</span>
            <div className="flex items-center rounded-lg bg-black/60 p-0.5 border border-white/10">
              <button
                type="button"
                onClick={() => setMode('simple')}
                className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${
                  mode === 'simple' ? 'bg-[#3BF282] text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                {isFa ? 'ساده (Standard)' : 'Simple Mode'}
              </button>
              <button
                type="button"
                onClick={() => setMode('advanced')}
                className={`px-3 py-1 rounded-md text-xs font-bold transition-all ${
                  mode === 'advanced' ? 'bg-[#3BF282] text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                {isFa ? 'پیشرفته (Expert)' : 'Advanced Mode'}
              </button>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 hidden sm:block">
            {isFa ? 'سازگار با هسته Xray v5 و 3x-ui' : 'Xray v5 & 3x-ui Compatible'}
          </div>
        </div>

        {/* SECTION A: GENERAL */}
        <div className="space-y-3 p-4 rounded-2xl bg-black/30 border border-white/5">
          <h4 className="font-bold text-white text-xs flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-blue-500/20 text-blue-400 flex items-center justify-center font-mono text-[10px]">A</span>
            <span>{isFa ? 'مشخصات عمومی قانون' : 'General Rule Settings'}</span>
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-slate-400 text-[11px] block font-medium">
                {isFa ? 'نام قانون *' : 'Rule Name *'}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={e => setName(e.target.value)}
                placeholder={isFa ? 'مثال: هدایت استریمینگ به آمریکا' : 'e.g., Bypass Iran Banks & Gov'}
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white placeholder:text-slate-600 focus:outline-none focus:border-[#3BF282]/50"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 text-[11px] block font-medium">
                {isFa ? 'اولویت ترتیبی (Priority) *' : 'Evaluation Priority *'}
              </label>
              <input
                type="number"
                min="1"
                max="9999"
                required
                value={priority}
                onChange={e => setPriority(Number(e.target.value))}
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#3BF282]/50"
              />
            </div>

            <div className="sm:col-span-2 space-y-1">
              <label className="text-slate-400 text-[11px] block font-medium">
                {isFa ? 'توضیحات و یادداشت (اختیاری)' : 'Description / Notes'}
              </label>
              <input
                type="text"
                value={description}
                onChange={e => setDescription(e.target.value)}
                placeholder={isFa ? 'یادداشت عملکردی یا علت ایجاد این مسیر...' : 'Optional comment on rule intent...'}
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white placeholder:text-slate-600 focus:outline-none focus:border-[#3BF282]/50"
              />
            </div>

            <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/50 border border-white/10 self-end">
              <span className="text-slate-300 font-medium">{isFa ? 'وضعیت فعال:' : 'Enabled:'}</span>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={enabled}
                  onChange={e => setEnabled(e.target.checked)}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#3BF282]"></div>
              </label>
            </div>
          </div>
        </div>

        {/* SECTION B: MATCH CONDITIONS */}
        <div className="space-y-4 p-4 rounded-2xl bg-black/30 border border-white/5">
          <div className="flex items-center justify-between">
            <h4 className="font-bold text-white text-xs flex items-center gap-2">
              <span className="w-5 h-5 rounded-md bg-amber-500/20 text-amber-400 flex items-center justify-center font-mono text-[10px]">B</span>
              <span>{isFa ? 'شروط تطبیق ترافیک (Match Conditions)' : 'Traffic Match Criteria'}</span>
            </h4>
            <span className="text-[11px] text-slate-500">
              {isFa ? 'یک یا چند شرط را پر کنید' : 'Leave blank to match all'}
            </span>
          </div>

          {/* Domain Matching */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-slate-400 text-[11px] flex items-center gap-1 font-medium">
                <Globe className="w-3.5 h-3.5 text-sky-400" />
                <span>{isFa ? 'دامنه‌ها و لیست‌های GeoSite (با کاما جدا کنید)' : 'Domains & GeoSite Lists (comma-separated)'}</span>
              </label>
              <div className="flex items-center gap-1 text-[10px]">
                <button type="button" onClick={() => addDomainChip('geosite:ir')} className="px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-300 hover:bg-sky-500/20 font-mono">
                  + geosite:ir
                </button>
                <button type="button" onClick={() => addDomainChip('geosite:category-ads-all')} className="px-1.5 py-0.5 rounded bg-rose-500/10 text-rose-300 hover:bg-rose-500/20 font-mono">
                  + geosite:ads
                </button>
                <button type="button" onClick={() => addDomainChip('geosite:netflix')} className="px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-300 hover:bg-purple-500/20 font-mono">
                  + geosite:netflix
                </button>
              </div>
            </div>
            <textarea
              rows={2}
              value={domainsInput}
              onChange={e => setDomainsInput(e.target.value)}
              placeholder="e.g. geosite:ir, suffix:.ir, domain:example.com, keyword:torrent"
              className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-[#3BF282]/50 text-xs"
            />
          </div>

          {/* IP / CIDR / GeoIP Matching */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-slate-400 text-[11px] flex items-center gap-1 font-medium">
                <Network className="w-3.5 h-3.5 text-emerald-400" />
                <span>{isFa ? 'آدرس‌های IP، رنج CIDR و GeoIP (با کاما جدا کنید)' : 'IPs, CIDRs & GeoIP Lists (comma-separated)'}</span>
              </label>
              <div className="flex items-center gap-1 text-[10px]">
                <button type="button" onClick={() => addIpChip('geoip:ir')} className="px-1.5 py-0.5 rounded bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/20 font-mono">
                  + geoip:ir
                </button>
                <button type="button" onClick={() => addIpChip('geoip:private')} className="px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-300 hover:bg-blue-500/20 font-mono">
                  + geoip:private
                </button>
                <button type="button" onClick={() => addIpChip('0.0.0.0/0')} className="px-1.5 py-0.5 rounded bg-white/10 text-slate-300 hover:bg-white/20 font-mono">
                  + 0.0.0.0/0
                </button>
              </div>
            </div>
            <textarea
              rows={2}
              value={ipsInput}
              onChange={e => setIpsInput(e.target.value)}
              placeholder="e.g. geoip:ir, geoip:private, 192.168.1.0/24, 8.8.8.8"
              className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-[#3BF282]/50 text-xs"
            />
          </div>

          {/* Port & Network */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-slate-400 text-[11px] block font-medium">
                {isFa ? 'پورت مقصد (Destination Port)' : 'Destination Port'}
              </label>
              <input
                type="text"
                value={portInput}
                onChange={e => setPortInput(e.target.value)}
                placeholder="e.g. 443, 80, 1000-2000"
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-[#3BF282]/50"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 text-[11px] block font-medium">
                {isFa ? 'شبکه انتقال (Network)' : 'Network Transport'}
              </label>
              <select
                value={network}
                onChange={e => setNetwork(e.target.value as any)}
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50 cursor-pointer"
              >
                <option value="any">Any (TCP + UDP)</option>
                <option value="tcp">TCP Only</option>
                <option value="udp">UDP Only</option>
                <option value="tcp,udp">TCP and UDP explicitly</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 text-[11px] block font-medium">
                {isFa ? 'کلاینت / کاربر خاص' : 'Target Client / User'}
              </label>
              <select
                value={selectedClients[0] || 'all'}
                onChange={e => {
                  const val = e.target.value;
                  setSelectedClients(val === 'all' ? [] : [val]);
                }}
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50 cursor-pointer"
              >
                <option value="all">{isFa ? 'همه کاربران (All Clients)' : 'All Clients'}</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.name} ({c.email || c.id})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Advanced Fields (Visible in Advanced Mode) */}
          {mode === 'advanced' && (
            <div className="pt-3 border-t border-white/5 space-y-3 animate-fadeIn">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-slate-400 text-[11px] block font-medium">
                    {isFa ? 'پورت مبدأ (Source Port)' : 'Source Port'}
                  </label>
                  <input
                    type="text"
                    value={sourcePortInput}
                    onChange={e => setSourcePortInput(e.target.value)}
                    placeholder="e.g. 1024-65535"
                    className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-[#3BF282]/50"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-slate-400 text-[11px] block font-medium">
                    {isFa ? 'آدرس مبدأ (Source IP/CIDR)' : 'Source IP / CIDR'}
                  </label>
                  <input
                    type="text"
                    value={sourceIpsInput}
                    onChange={e => setSourceIpsInput(e.target.value)}
                    placeholder="e.g. 10.0.0.0/24"
                    className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-[#3BF282]/50"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-slate-400 text-[11px] block font-medium">
                    {isFa ? 'تگ اینباند ورودی (Inbound Tag)' : 'Inbound Tag Filter'}
                  </label>
                  <input
                    type="text"
                    value={inboundTagsInput}
                    onChange={e => setInboundTagsInput(e.target.value)}
                    placeholder="e.g. inbound-vless-reality"
                    className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono placeholder:text-slate-600 focus:outline-none focus:border-[#3BF282]/50"
                  />
                </div>
              </div>

              {/* Protocol Sniffing Filter */}
              <div className="space-y-1.5">
                <label className="text-slate-400 text-[11px] block font-medium">
                  {isFa ? 'پروتکل‌های شناسایی شده (Sniffed Protocols)' : 'Sniffed Traffic Protocols'}
                </label>
                <div className="flex flex-wrap gap-2">
                  {['http', 'tls', 'bittorrent', 'quic', 'dns'].map(p => {
                    const isChecked = selectedProtocols.includes(p);
                    return (
                      <button
                        key={p}
                        type="button"
                        onClick={() => {
                          setSelectedProtocols(prev => 
                            prev.includes(p) ? prev.filter(x => x !== p) : [...prev, p]
                          );
                        }}
                        className={`px-2.5 py-1 rounded-lg text-xs font-mono font-semibold transition-all ${
                          isChecked 
                            ? 'bg-[#3BF282]/20 text-[#3BF282] border border-[#3BF282]/40' 
                            : 'bg-black/50 text-slate-400 border border-white/10 hover:text-white'
                        }`}
                      >
                        {p.toUpperCase()}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* SECTION C: ACTION & TARGET */}
        <div className="space-y-4 p-4 rounded-2xl bg-black/30 border border-white/5">
          <h4 className="font-bold text-white text-xs flex items-center gap-2">
            <span className="w-5 h-5 rounded-md bg-purple-500/20 text-purple-400 flex items-center justify-center font-mono text-[10px]">C</span>
            <span>{isFa ? 'اکشن و مسیر خروج (Action & Egress Target)' : 'Routing Action & Egress Target'}</span>
          </h4>

          {/* Action Select Grid */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { id: 'DIRECT', label: 'DIRECT', desc: 'Local Freedom Egress', color: 'sky' },
              { id: 'BLOCK', label: 'BLOCK', desc: 'Blackhole Reject', color: 'rose' },
              { id: 'OUTBOUND', label: 'OUTBOUND', desc: 'Specific Xray Outbound', color: 'emerald' },
              { id: 'TUNNEL', label: 'TUNNEL', desc: 'Duplex Relay Tunnel', color: 'blue' },
              { id: 'EXIT SERVER', label: 'EXIT SERVER', desc: 'Direct Node Egress', color: 'emerald' },
              { id: 'BALANCER', label: 'BALANCER', desc: 'Multi-Exit Pool Group', color: 'purple' },
              { id: 'INHERIT', label: 'INHERIT', desc: 'Parent Rule Fallback', color: 'slate' }
            ].map(act => {
              const isSelected = action === act.id;
              return (
                <button
                  key={act.id}
                  type="button"
                  onClick={() => setAction(act.id as RoutingAction)}
                  className={`p-3 rounded-xl text-left border transition-all ${
                    isSelected 
                      ? 'bg-[#3BF282]/15 border-[#3BF282] shadow-md shadow-[#3BF282]/10' 
                      : 'bg-black/40 border-white/5 hover:border-white/20'
                  }`}
                >
                  <div className="font-bold text-white text-xs flex items-center justify-between">
                    <span>{act.label}</span>
                    {isSelected && <Check className="w-3.5 h-3.5 text-[#3BF282]" />}
                  </div>
                  <div className="text-[10px] text-slate-400 mt-1">{act.desc}</div>
                </button>
              );
            })}
          </div>

          {/* Dynamic Target Selector */}
          {action === 'OUTBOUND' && (
            <div className="space-y-1.5 p-3 rounded-xl bg-emerald-950/20 border border-emerald-500/20 animate-fadeIn">
              <label className="text-emerald-300 text-[11px] block font-medium">
                {isFa ? 'انتخاب تگ خروجی Xray (Outbound Tag):' : 'Select Target Xray Outbound:'}
              </label>
              <select
                value={targetOutboundTag}
                onChange={e => setTargetOutboundTag(e.target.value)}
                className="w-full bg-black/60 border border-emerald-500/30 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-emerald-400 cursor-pointer text-xs"
              >
                {outbounds.map(o => (
                  <option key={o.id} value={o.tag}>
                    {o.name} ({o.tag}) [{o.protocol}]
                  </option>
                ))}
              </select>
            </div>
          )}

          {action === 'TUNNEL' && (
            <div className="space-y-1.5 p-3 rounded-xl bg-blue-950/20 border border-blue-500/20 animate-fadeIn">
              <label className="text-blue-300 text-[11px] block font-medium">
                {isFa ? 'انتخاب تانل رله اختصاصی (Sorna Tunnel):' : 'Select Relay Tunnel Target:'}
              </label>
              <select
                value={targetTunnelId}
                onChange={e => setTargetTunnelId(e.target.value)}
                className="w-full bg-black/60 border border-blue-500/30 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-blue-400 cursor-pointer text-xs"
              >
                {tunnels.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name} ({t.entryServerName} → {t.exitServerName}) [{t.type}]
                  </option>
                ))}
              </select>
            </div>
          )}

          {action === 'EXIT SERVER' && (
            <div className="space-y-1.5 p-3 rounded-xl bg-emerald-950/20 border border-emerald-500/20 animate-fadeIn">
              <label className="text-emerald-300 text-[11px] block font-medium">
                {isFa ? 'انتخاب نود سرور خروجی (Exit Server Node):' : 'Select Exit Server Node:'}
              </label>
              <select
                value={targetServerId}
                onChange={e => setTargetServerId(e.target.value)}
                className="w-full bg-black/60 border border-emerald-500/30 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-emerald-400 cursor-pointer text-xs"
              >
                {servers.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.location}) - {s.ip}
                  </option>
                ))}
              </select>
            </div>
          )}

          {action === 'BALANCER' && (
            <div className="space-y-1.5 p-3 rounded-xl bg-purple-950/20 border border-purple-500/20 animate-fadeIn">
              <label className="text-purple-300 text-[11px] block font-medium">
                {isFa ? 'انتخاب استخر توزیع بار (Balancer Pool Group):' : 'Select Target Balancer Pool:'}
              </label>
              <select
                value={targetBalancerTag}
                onChange={e => setTargetBalancerTag(e.target.value)}
                className="w-full bg-black/60 border border-purple-500/30 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-purple-400 cursor-pointer text-xs"
              >
                {balancers.map(b => (
                  <option key={b.id} value={b.tag}>
                    {b.name} ({b.tag}) [{b.strategy}] - {b.members.length} members
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-4 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-colors"
          >
            {isFa ? 'انصراف' : 'Cancel'}
          </button>

          <button
            type="submit"
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20"
          >
            <Check className="w-4 h-4 stroke-[3]" />
            <span>{isFa ? 'ذخیره در مرحله پیش‌نویس (Stage Rule)' : 'Save Rule to Staging'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
};
