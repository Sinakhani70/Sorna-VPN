import React, { useState } from 'react';
import { GlassCard } from '../common/GlassCard';
import { OutboundDefinition } from '../../types/routing';
import { Modal } from '../common/Modal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { 
  Server, 
  Plus, 
  Activity, 
  CheckCircle2, 
  AlertCircle, 
  Trash2, 
  Edit2, 
  ShieldCheck, 
  Zap, 
  Layers, 
  ArrowUpRight, 
  RefreshCw,
  Search
} from 'lucide-react';

interface OutboundsManagerProps {
  outbounds: OutboundDefinition[];
  language: 'en' | 'fa';
  onSaveOutbound: (outbound: Partial<OutboundDefinition>) => void;
  onDeleteOutbound: (id: string) => { success: boolean; error?: string };
}

export const OutboundsManager: React.FC<OutboundsManagerProps> = ({
  outbounds,
  language,
  onSaveOutbound,
  onDeleteOutbound
}) => {
  const isFa = language === 'fa';
  const [searchTerm, setSearchTerm] = useState('');
  const [editingOutbound, setEditingOutbound] = useState<OutboundDefinition | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<OutboundDefinition | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [protocol, setProtocol] = useState<OutboundDefinition['protocol']>('vless');
  const [type, setType] = useState<OutboundDefinition['type']>('xray-outbound');
  const [serverAddress, setServerAddress] = useState('');
  const [serverPort, setServerPort] = useState<number>(443);
  const [description, setDescription] = useState('');

  const openCreateModal = () => {
    setEditingOutbound(null);
    setName('');
    setTag(`outbound-${Date.now().toString(36).slice(-4)}`);
    setProtocol('vless');
    setType('xray-outbound');
    setServerAddress('');
    setServerPort(443);
    setDescription('');
    setIsAddModalOpen(true);
    setErrorMessage(null);
  };

  const openEditModal = (out: OutboundDefinition) => {
    setEditingOutbound(out);
    setName(out.name);
    setTag(out.tag);
    setProtocol(out.protocol);
    setType(out.type);
    setServerAddress(out.serverAddress || '');
    setServerPort(out.serverPort || 443);
    setDescription(out.description || '');
    setIsAddModalOpen(true);
    setErrorMessage(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !tag.trim()) return;

    onSaveOutbound({
      id: editingOutbound?.id,
      name: name.trim(),
      tag: tag.trim(),
      protocol,
      type,
      serverAddress: serverAddress.trim() || undefined,
      serverPort: Number(serverPort) || undefined,
      description: description.trim() || undefined,
      enabled: editingOutbound ? editingOutbound.enabled : true,
      latencyMs: editingOutbound ? editingOutbound.latencyMs : Math.floor(Math.random() * 40 + 20)
    });

    setIsAddModalOpen(false);
  };

  const handleDelete = (id: string) => {
    const res = onDeleteOutbound(id);
    if (!res.success) {
      setErrorMessage(res.error || 'Cannot delete outbound');
    } else {
      setDeleteTarget(null);
      setErrorMessage(null);
    }
  };

  const filtered = outbounds.filter(o => {
    if (!searchTerm) return true;
    const q = searchTerm.toLowerCase();
    return o.name.toLowerCase().includes(q) || o.tag.toLowerCase().includes(q) || o.protocol.toLowerCase().includes(q);
  });

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Top Banner & Stats */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#0E1317] border border-white/5">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Server className="w-4 h-4 text-[#3BF282]" />
            <span>{isFa ? 'کاتالوگ مقصدهای خروجی (Xray Outbound Nodes)' : 'Xray Outbounds Catalog'}</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {isFa 
              ? 'مقصدها، تانل‌ها و سرورهای خروجی که قوانین مسیریابی ترافیک را به سمت آنها هدایت می‌کنند.'
              : 'Egress nodes, relay tunnels, and protocol targets selectable by routing rules.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder={isFa ? 'جستجو در تگ یا پروتکل...' : 'Search outbounds...'}
              className="bg-black/40 border border-white/10 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3BF282]/50"
            />
          </div>

          <button
            type="button"
            onClick={openCreateModal}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20 shrink-0"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>{isFa ? 'خروجی جدید' : 'New Outbound'}</span>
          </button>
        </div>
      </div>

      {errorMessage && (
        <div className="p-3 rounded-xl bg-rose-950/30 border border-rose-500/40 text-xs text-rose-300 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400" />
            <span>{errorMessage}</span>
          </div>
          <button onClick={() => setErrorMessage(null)} className="text-slate-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Grid of Outbounds */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {filtered.map(out => {
          const isSystem = out.type === 'direct' || out.type === 'block';

          return (
            <GlassCard key={out.id} className="p-4 flex flex-col justify-between space-y-3">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white text-xs truncate">{out.name}</span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-white/5 text-slate-300 border border-white/10 uppercase">
                        {out.protocol}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[#3BF282] mt-0.5 truncate">
                      tag: {out.tag}
                    </div>
                  </div>

                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold flex items-center gap-1 shrink-0 ${
                    out.health === 'healthy' 
                      ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30' 
                      : out.health === 'static'
                      ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                      : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                  }`}>
                    <span className="w-1.5 h-1.5 rounded-full bg-current" />
                    {out.health === 'static' ? 'System' : `${out.latencyMs}ms`}
                  </span>
                </div>

                {out.description && (
                  <p className="text-[11px] text-slate-400 mt-2 leading-relaxed line-clamp-2">
                    {out.description}
                  </p>
                )}

                {out.serverAddress && (
                  <div className="mt-2.5 p-2 rounded-lg bg-black/40 border border-white/5 font-mono text-[10px] text-slate-400 flex items-center justify-between">
                    <span>Host:</span>
                    <span className="text-slate-200">{out.serverAddress}:{out.serverPort || 443}</span>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-white/5 flex items-center justify-between text-xs">
                <span className="text-[11px] text-slate-400">
                  {isFa ? 'استفاده در قوانین:' : 'Used in rules:'}{' '}
                  <strong className="text-white font-mono">{out.usedByRulesCount}</strong>
                </span>

                <div className="flex items-center gap-1">
                  {!isSystem && (
                    <>
                      <button
                        type="button"
                        onClick={() => openEditModal(out)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                        title="Edit Outbound"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTarget(out)}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                        title="Delete Outbound"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                  {isSystem && (
                    <span className="text-[10px] text-slate-500 italic">Built-in core</span>
                  )}
                </div>
              </div>
            </GlassCard>
          );
        })}
      </div>

      {/* Add / Edit Outbound Modal */}
      <Modal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        title={editingOutbound 
          ? (isFa ? `ویرایش خروجی: ${editingOutbound.name}` : `Edit Outbound: ${editingOutbound.name}`)
          : (isFa ? 'افزودن خروجی جدید (Xray Outbound)' : 'Add New Xray Outbound')}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs text-slate-300">
          <div className="space-y-1">
            <label className="text-slate-400 block font-medium">{isFa ? 'نام خروجی *' : 'Outbound Name *'}</label>
            <input
              type="text"
              required
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. Frankfurt Dedicated Egress"
              className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-slate-400 block font-medium">{isFa ? 'تگ یکتا (Outbound Tag) *' : 'Outbound Tag *'}</label>
              <input
                type="text"
                required
                value={tag}
                onChange={e => setTag(e.target.value)}
                placeholder="e.g. outbound-de-01"
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#3BF282]/50"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block font-medium">{isFa ? 'پروتکل *' : 'Protocol *'}</label>
              <select
                value={protocol}
                onChange={e => setProtocol(e.target.value as any)}
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50 cursor-pointer uppercase font-mono"
              >
                <option value="vless">VLESS (XTLS/Reality)</option>
                <option value="vmess">VMess (WebSocket)</option>
                <option value="trojan">Trojan (gRPC)</option>
                <option value="shadowsocks">Shadowsocks-2022</option>
                <option value="wireguard">WireGuard / WARP</option>
                <option value="ssh">SSH Duplex</option>
                <option value="socks">SOCKS5</option>
                <option value="http">HTTP Proxy</option>
                <option value="freedom">Freedom (Direct)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2 space-y-1">
              <label className="text-slate-400 block font-medium">{isFa ? 'آدرس سرور / IP' : 'Server Address / Host'}</label>
              <input
                type="text"
                value={serverAddress}
                onChange={e => setServerAddress(e.target.value)}
                placeholder="de.sorna-infra.net"
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#3BF282]/50"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block font-medium">{isFa ? 'پورت' : 'Port'}</label>
              <input
                type="number"
                value={serverPort}
                onChange={e => setServerPort(Number(e.target.value))}
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#3BF282]/50"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block font-medium">{isFa ? 'توضیحات' : 'Description'}</label>
            <textarea
              rows={2}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Egress node details..."
              className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50 text-xs"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold"
            >
              {isFa ? 'انصراف' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-5 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold shadow-md shadow-[#3BF282]/20"
            >
              {isFa ? 'ذخیره خروجی' : 'Save Outbound'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Outbound Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={isFa ? `حذف خروجی "${deleteTarget?.name}"` : `Delete Outbound "${deleteTarget?.name}"`}
        message={isFa 
          ? 'آیا از حذف این خروجی اطمینان دارید؟ در صورت استفاده در قوانین فعال، ابتدا باید قوانین را به خروجی دیگری اختصاص دهید.'
          : 'Are you sure you want to delete this outbound tag? Ensure no active routing rules depend on it.'}
        confirmText={isFa ? 'حذف خروجی' : 'Delete Outbound'}
        cancelText={isFa ? 'انصراف' : 'Cancel'}
        onConfirm={() => {
          if (deleteTarget) {
            handleDelete(deleteTarget.id);
          }
        }}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
};
