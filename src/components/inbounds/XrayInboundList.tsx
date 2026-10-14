import React, { useState, useMemo } from 'react';
import { 
  XrayInbound, 
  XrayProtocolType, 
  XrayTransportType, 
  XraySecurityType 
} from '../../types/xray';
import { ServerNode } from '../../types';
import { xrayInboundService } from '../../services/xrayInboundService';
import { XrayInboundDrawer } from './XrayInboundDrawer';
import { XrayImportModal } from './XrayImportModal';
import { Modal } from '../common/Modal';
import { 
  Shield, 
  Plus, 
  Upload, 
  RefreshCw, 
  Search, 
  Filter, 
  Check, 
  Copy, 
  Edit, 
  Trash2, 
  FileCode, 
  Layers, 
  Network, 
  Lock, 
  Users, 
  AlertCircle, 
  CheckCircle2, 
  Sparkles, 
  ExternalLink,
  ChevronRight,
  Server,
  Key
} from 'lucide-react';

interface Props {
  inbounds: XrayInbound[];
  servers: ServerNode[];
  language: 'en' | 'fa';
  onUpdateInbounds: (updated: XrayInbound[]) => void;
  onSelectTemplate?: (templateId: string) => void;
}

export const XrayInboundList: React.FC<Props> = ({
  inbounds,
  servers,
  language,
  onUpdateInbounds,
  onSelectTemplate
}) => {
  // Drawer & Modals state
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingInbound, setEditingInbound] = useState<XrayInbound | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [viewJsonInbound, setViewJsonInbound] = useState<XrayInbound | null>(null);
  const [inspectClientsInbound, setInspectClientsInbound] = useState<XrayInbound | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isApplying, setIsApplying] = useState(false);
  const [applySuccessMessage, setApplySuccessMessage] = useState<string | null>(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [serverFilter, setServerFilter] = useState('all');
  const [protocolFilter, setProtocolFilter] = useState('all');
  const [securityFilter, setSecurityFilter] = useState('all');

  // Stats calculation
  const pendingCount = inbounds.filter(i => i.healthStatus === 'pending-apply').length;
  const activeCount = inbounds.filter(i => i.enable).length;
  const totalClients = inbounds.reduce((acc, i) => acc + (i.clients?.length || 0), 0);

  // Filtered inbounds
  const filteredInbounds = useMemo(() => {
    return inbounds.filter(ib => {
      if (serverFilter !== 'all' && ib.serverId !== serverFilter) return false;
      if (protocolFilter !== 'all' && ib.protocol !== protocolFilter) return false;
      if (securityFilter !== 'all' && (ib.streamSettings?.security || 'none') !== securityFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const matchesRemark = ib.remark.toLowerCase().includes(q);
        const matchesPort = String(ib.port).includes(q);
        const matchesTag = ib.tag.toLowerCase().includes(q);
        const matchesClient = ib.clients?.some(c => c.email.toLowerCase().includes(q) || c.uuid?.includes(q));
        if (!matchesRemark && !matchesPort && !matchesTag && !matchesClient) return false;
      }
      return true;
    });
  }, [inbounds, serverFilter, protocolFilter, securityFilter, searchQuery]);

  // Actions
  const handleToggleEnable = (id: string, current: boolean) => {
    const updated = inbounds.map(i => i.id === id ? { 
      ...i, 
      enable: !current,
      healthStatus: 'pending-apply' as const,
      updatedAt: new Date().toISOString()
    } : i);
    onUpdateInbounds(updated);
  };

  const handleDuplicate = (ib: XrayInbound) => {
    const existingPorts = inbounds.map(i => i.port);
    const newPort = xrayInboundService.generateRandomPort(existingPorts);
    const duplicated: XrayInbound = {
      ...ib,
      id: `inbound-${ib.protocol}-${Date.now()}`,
      remark: `${ib.remark} (Copy)`,
      port: newPort,
      tag: `inbound-${ib.protocol}-${newPort}`,
      source: 'custom',
      healthStatus: 'pending-apply',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
    onUpdateInbounds([...inbounds, duplicated]);
  };

  const handleDelete = (id: string) => {
    const target = inbounds.find(i => i.id === id);
    if (target?.source === 'builtin') {
      alert(language === 'fa' 
        ? 'اینباند پیش‌فرض سیستم محافظت شده است. برای تغییر، می‌توانید آن را ویرایش یا یک نسخه کپی ایجاد کنید.'
        : 'This is a protected system preset inbound. You can edit its configuration or duplicate it as a custom inbound.');
      return;
    }
    if (window.confirm(language === 'fa' ? 'آیا از حذف این اینباند اطمینان دارید؟' : 'Are you sure you want to delete this inbound listener?')) {
      onUpdateInbounds(inbounds.filter(i => i.id !== id));
    }
  };

  const handleSaveInbound = async (inboundData: Partial<XrayInbound>) => {
    if (editingInbound) {
      // Update
      const updated = inbounds.map(i => i.id === editingInbound.id ? {
        ...i,
        ...inboundData,
        healthStatus: 'pending-apply' as const,
        updatedAt: new Date().toISOString()
      } as XrayInbound : i);
      onUpdateInbounds(updated);
    } else {
      // Add
      const newInbound: XrayInbound = {
        ...inboundData,
        id: inboundData.id || `inbound-${Date.now()}`,
        healthStatus: 'pending-apply',
        source: 'custom',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      } as XrayInbound;
      onUpdateInbounds([...inbounds, newInbound]);
    }
    setEditingInbound(null);
  };

  const handleApplyPendingChanges = async () => {
    setIsApplying(true);
    try {
      const res = await xrayInboundService.applyPendingChanges(inbounds);
      if (res.success) {
        const synced = await xrayInboundService.listInbounds();
        onUpdateInbounds(synced);
        setApplySuccessMessage(res.message);
        setTimeout(() => setApplySuccessMessage(null), 4000);
      }
    } catch(error) {
      alert(error instanceof Error ? error.message : String(error));
    } finally {
      setIsApplying(false);
    }
  };

  const copyText = (key: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 2000);
  };

  return (
    <div className="space-y-6">
      {/* Metrics Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400 font-medium">{language === 'fa' ? 'کل اینباندها' : 'Total Inbounds'}</div>
            <div className="text-xl font-black text-white mt-1">{inbounds.length}</div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-[#3BF282]/10 text-[#3BF282] flex items-center justify-center font-bold">
            <Layers className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400 font-medium">{language === 'fa' ? 'لیسنده‌های فعال' : 'Active Listeners'}</div>
            <div className="text-xl font-black text-white mt-1">{activeCount}</div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 text-emerald-400 flex items-center justify-center font-bold">
            <CheckCircle2 className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400 font-medium">{language === 'fa' ? 'کاربران متصل' : 'Registered Clients'}</div>
            <div className="text-xl font-black text-white mt-1">{totalClients}</div>
          </div>
          <div className="w-8 h-8 rounded-lg bg-blue-500/10 text-blue-400 flex items-center justify-center font-bold">
            <Users className="w-4 h-4" />
          </div>
        </div>

        <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
          <div>
            <div className="text-[11px] text-slate-400 font-medium">{language === 'fa' ? 'تغییرات معلق' : 'Pending Core Apply'}</div>
            <div className={`text-xl font-black mt-1 ${pendingCount > 0 ? 'text-amber-400' : 'text-slate-400'}`}>
              {pendingCount}
            </div>
          </div>
          <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${
            pendingCount > 0 ? 'bg-amber-500/15 text-amber-400 animate-pulse' : 'bg-white/5 text-slate-500'
          }`}>
            <RefreshCw className="w-4 h-4" />
          </div>
        </div>
      </div>

      {/* Success Notification */}
      {applySuccessMessage && (
        <div className="p-3.5 rounded-xl bg-[#3BF282]/15 border border-[#3BF282]/30 text-[#3BF282] text-xs font-semibold flex items-center justify-between animate-in fade-in">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4" />
            <span>{applySuccessMessage}</span>
          </div>
          <button type="button" onClick={() => setApplySuccessMessage(null)} className="text-slate-400 hover:text-white">
            ×
          </button>
        </div>
      )}

      {/* Action Bar & Primary Controls */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-[#0D1216] p-4 rounded-2xl border border-white/10">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => {
              setEditingInbound(null);
              setIsDrawerOpen(true);
            }}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs shadow-lg transition-all"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>{language === 'fa' ? 'افزودن اینباند جدید' : 'Add Inbound'}</span>
          </button>

          <button
            type="button"
            onClick={() => setIsImportOpen(true)}
            className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 text-xs font-semibold transition-all"
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{language === 'fa' ? 'ورود از JSON' : 'Import JSON'}</span>
          </button>
        </div>

        {/* Apply Pending Changes Button */}
        {pendingCount > 0 && (
          <button
            type="button"
            disabled={isApplying}
            onClick={handleApplyPendingChanges}
            className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs shadow-lg transition-all animate-pulse"
          >
            <RefreshCw className={`w-3.5 h-3.5 stroke-[3] ${isApplying ? 'animate-spin' : ''}`} />
            <span>
              {isApplying 
                ? (language === 'fa' ? 'در حال بارگذاری هسته...' : 'Reloading Core...') 
                : (language === 'fa' ? `اعمال ${pendingCount} تغییر در هسته Xray` : `Apply ${pendingCount} Pending Changes`)}
            </span>
          </button>
        )}
      </div>

      {/* Filter and Search Bar */}
      <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 flex flex-wrap items-center gap-3 text-xs">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={language === 'fa' ? 'جستجو بر اساس عنوان، پورت، تگ یا ایمیل کاربر...' : 'Filter by remark, port, tag, protocol, or client...'}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-white placeholder-slate-500 font-mono focus:border-[#3BF282] focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {/* Server Filter */}
          <select
            value={serverFilter}
            onChange={(e) => setServerFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-slate-300 font-mono"
          >
            <option value="all">{language === 'fa' ? 'تمام سرورها' : 'All Servers'}</option>
            {servers.map(s => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>

          {/* Protocol Filter */}
          <select
            value={protocolFilter}
            onChange={(e) => setProtocolFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-slate-300 font-mono"
          >
            <option value="all">{language === 'fa' ? 'تمام پروتکل‌ها' : 'All Protocols'}</option>
            <option value="vless">VLESS</option>
            <option value="vmess">VMess</option>
            <option value="trojan">Trojan</option>
            <option value="shadowsocks">Shadowsocks</option>
            <option value="socks">SOCKS5</option>
            <option value="http">HTTP</option>
            <option value="dokodemo-door">Dokodemo</option>
          </select>

          {/* Security Filter */}
          <select
            value={securityFilter}
            onChange={(e) => setSecurityFilter(e.target.value)}
            className="px-2.5 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-slate-300 font-mono"
          >
            <option value="all">{language === 'fa' ? 'تمام امنیت‌ها' : 'All Securities'}</option>
            <option value="reality">REALITY</option>
            <option value="tls">TLS</option>
            <option value="none">None</option>
          </select>
        </div>
      </div>

      {/* Inbounds Table / Card List */}
      <div className="space-y-3">
        {filteredInbounds.length === 0 ? (
          <div className="p-8 text-center bg-black/30 rounded-2xl border border-dashed border-white/10 text-slate-400 text-xs">
            <Layers className="w-8 h-8 text-slate-600 mx-auto mb-2" />
            <p>{language === 'fa' ? 'هیچ اینباندی با فیلترهای انتخابی یافت نشد.' : 'No Xray inbounds matched the specified filters.'}</p>
          </div>
        ) : (
          filteredInbounds.map((ib) => {
            const isReality = ib.streamSettings?.security === 'reality';
            const isTls = ib.streamSettings?.security === 'tls';
            const isPending = ib.healthStatus === 'pending-apply';

            return (
              <div
                key={ib.id}
                className={`p-4 rounded-2xl border transition-all ${
                  isPending
                    ? 'bg-[#0D1216]/90 border-amber-500/40 hover:border-amber-500/60'
                    : ib.enable
                      ? 'bg-[#0D1216] border-white/10 hover:border-white/20'
                      : 'bg-black/40 border-white/5 opacity-60'
                }`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                  {/* Left: Info & Badges */}
                  <div className="flex items-start sm:items-center gap-3.5 flex-1 min-w-0">
                    {/* Toggle */}
                    <label className="relative inline-flex items-center cursor-pointer shrink-0 mt-0.5 sm:mt-0">
                      <input
                        type="checkbox"
                        checked={ib.enable}
                        onChange={() => handleToggleEnable(ib.id, ib.enable)}
                        className="sr-only peer"
                      />
                      <div className="w-9 h-5 bg-slate-800 rounded-full peer peer-checked:bg-[#3BF282] peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all"></div>
                    </label>

                    {/* Meta */}
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-bold text-white text-sm tracking-tight">{ib.remark}</span>
                        {ib.source === 'builtin' && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono font-semibold">
                            Built-in
                          </span>
                        )}
                        {isPending && (
                          <span className="text-[10px] px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/40 font-mono font-bold animate-pulse">
                            Pending Apply
                          </span>
                        )}
                        <span className="text-[10px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-400 font-mono">
                          {ib.serverName}
                        </span>
                      </div>

                      {/* Badges row */}
                      <div className="flex items-center gap-2 mt-2 flex-wrap text-[11px] font-mono">
                        {/* Protocol badge */}
                        <span className="px-2 py-0.5 rounded bg-white/5 text-white font-bold uppercase border border-white/10">
                          {ib.protocol}
                        </span>

                        {/* Transport badge */}
                        <span className="px-2 py-0.5 rounded bg-white/5 text-slate-300 border border-white/10 flex items-center gap-1">
                          <Network className="w-3 h-3 text-slate-400" />
                          <span>{(ib.streamSettings?.network || 'tcp').toUpperCase()}</span>
                        </span>

                        {/* Security badge */}
                        <span className={`px-2 py-0.5 rounded border flex items-center gap-1 ${
                          isReality
                            ? 'bg-[#3BF282]/15 text-[#3BF282] border-[#3BF282]/30 font-bold'
                            : isTls
                              ? 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                              : 'bg-white/5 text-slate-500 border-white/10'
                        }`}>
                          <Lock className="w-3 h-3" />
                          <span>{(ib.streamSettings?.security || 'none').toUpperCase()}</span>
                        </span>

                        {/* Port */}
                        <span className="text-slate-300 font-bold">
                          {ib.listen}:{ib.port}
                        </span>

                        {/* SNI / Target preview */}
                        {isReality && ib.streamSettings.realitySettings?.serverNames?.[0] && (
                          <span className="text-slate-500 text-[10px] truncate max-w-[140px]">
                            SNI: {ib.streamSettings.realitySettings.serverNames[0]}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right: Clients count, Traffic & Actions */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-white/5">
                    {/* Clients button */}
                    <button
                      type="button"
                      onClick={() => setInspectClientsInbound(ib)}
                      className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 text-xs font-mono transition-colors"
                    >
                      <Users className="w-3.5 h-3.5 text-[#3BF282]" />
                      <span>{ib.clients?.length || 0} clients</span>
                    </button>

                    {/* Action buttons */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingInbound(ib);
                          setIsDrawerOpen(true);
                        }}
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                        title="Edit Inbound"
                      >
                        <Edit className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDuplicate(ib)}
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                        title="Duplicate Inbound"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setViewJsonInbound(ib)}
                        className="p-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                        title="View Raw Xray JSON"
                      >
                        <FileCode className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(ib.id)}
                        className="p-2 rounded-xl bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors"
                        title="Delete Inbound"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Inbound Drawer (Add / Edit) */}
      {isDrawerOpen && (
        <XrayInboundDrawer
          isOpen={isDrawerOpen}
          editingInbound={editingInbound}
          existingInbounds={inbounds}
          servers={servers}
          language={language}
          onClose={() => {
            setIsDrawerOpen(false);
            setEditingInbound(null);
          }}
          onSave={handleSaveInbound}
        />
      )}

      {/* Import Modal */}
      {isImportOpen && (
        <XrayImportModal
          isOpen={isImportOpen}
          language={language}
          onClose={() => setIsImportOpen(false)}
          onImport={(importedPartial) => {
            const serverId = servers[0]?.id || 'srv-de-01';
            const defaultIb = xrayInboundService.createDefaultInbound(
              importedPartial.protocol || 'vless',
              serverId
            );
            const merged: XrayInbound = {
              ...defaultIb,
              ...importedPartial,
              id: `inbound-${Date.now()}`,
              serverId,
              serverName: servers[0]?.name || 'Germany-Frankfurt-Primary',
              source: 'custom',
              healthStatus: 'pending-apply'
            } as XrayInbound;

            setEditingInbound(merged);
            setIsDrawerOpen(true);
          }}
        />
      )}

      {/* Raw JSON View Modal */}
      {viewJsonInbound && (
        <Modal
          isOpen={true}
          onClose={() => setViewJsonInbound(null)}
          title={`Xray JSON: ${viewJsonInbound.remark}`}
          maxWidth="2xl"
        >
          <div className="space-y-3 text-xs">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => copyText('modal-json', xrayInboundService.inboundToJson(viewJsonInbound))}
                className="flex items-center gap-1 text-[11px] font-mono text-[#3BF282] hover:underline"
              >
                {copiedId === 'modal-json' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedId === 'modal-json' ? 'Copied' : 'Copy JSON'}</span>
              </button>
            </div>
            <pre
              dir="ltr"
              className="p-4 rounded-xl bg-black/90 border border-white/10 text-emerald-400 font-mono text-[11px] max-h-96 overflow-y-auto"
            >
              {xrayInboundService.inboundToJson(viewJsonInbound)}
            </pre>
          </div>
        </Modal>
      )}

      {/* Inspect Clients Modal */}
      {inspectClientsInbound && (
        <Modal
          isOpen={true}
          onClose={() => setInspectClientsInbound(null)}
          title={`${language === 'fa' ? 'کاربران و شناسه‌های اینباند:' : 'Clients of Inbound:'} ${inspectClientsInbound.remark}`}
          maxWidth="2xl"
        >
          <div className="space-y-3 text-xs">
            {(!inspectClientsInbound.clients || inspectClientsInbound.clients.length === 0) ? (
              <div className="p-6 text-center text-slate-400">
                No individual user credentials assigned to this listener.
              </div>
            ) : (
              <div className="space-y-2">
                {inspectClientsInbound.clients.map((c, i) => {
                  const secret = c.uuid || c.password || '';
                  return (
                    <div key={c.id} className="p-3 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white">{c.email}</span>
                          {c.flow && (
                            <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 font-mono">
                              {c.flow}
                            </span>
                          )}
                        </div>
                        <div className="font-mono text-slate-400 text-[11px] mt-1 flex items-center gap-2">
                          <span>{secret}</span>
                          <button
                            type="button"
                            onClick={() => copyText(c.id, secret)}
                            className="hover:text-[#3BF282]"
                          >
                            {copiedId === c.id ? <Check className="w-3 h-3 text-[#3BF282]" /> : <Copy className="w-3 h-3" />}
                          </button>
                        </div>
                      </div>
                      <div className="text-right font-mono text-[11px] text-slate-400">
                        <div>Quota: {c.totalGB ? `${c.totalGB} GB` : 'Unlimited'}</div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
};
