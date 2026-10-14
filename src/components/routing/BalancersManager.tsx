import React, { useState } from 'react';
import {liveServerDetected} from '../../services/liveMode';
import { GlassCard } from '../common/GlassCard';
import { BalancerDefinition, BalancerStrategy, OutboundDefinition } from '../../types/routing';
import { Modal } from '../common/Modal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { 
  Scale, 
  Plus, 
  Zap, 
  Activity, 
  CheckCircle2, 
  AlertCircle, 
  Trash2, 
  Edit2, 
  Layers, 
  Server, 
  TrendingUp, 
  Gauge, 
  RefreshCw 
} from 'lucide-react';

interface BalancersManagerProps {
  balancers: BalancerDefinition[];
  outbounds: OutboundDefinition[];
  language: 'en' | 'fa';
  onSaveBalancer: (balancer: Partial<BalancerDefinition>) => void;
  onDeleteBalancer: (id: string) => { success: boolean; error?: string };
}

export const BalancersManager: React.FC<BalancersManagerProps> = ({
  balancers,
  outbounds,
  language,
  onSaveBalancer,
  onDeleteBalancer
}) => {
  const isFa = language === 'fa';
  const [editingBalancer, setEditingBalancer] = useState<BalancerDefinition | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<BalancerDefinition | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [tag, setTag] = useState('');
  const [strategy, setStrategy] = useState<BalancerStrategy>('leastPing');
  const [selectedOutbounds, setSelectedOutbounds] = useState<string[]>([]);
  const [fallbackTag, setFallbackTag] = useState('direct');
  const [description, setDescription] = useState('');

  const openCreateModal = () => {
    setEditingBalancer(null);
    setName('');
    setTag(`balancer-${Date.now().toString(36).slice(-4)}`);
    setStrategy('leastPing');
    setSelectedOutbounds(outbounds.filter(o => o.type !== 'direct' && o.type !== 'block').map(o => o.tag).slice(0, 2));
    setFallbackTag('direct');
    setDescription('');
    setIsModalOpen(true);
    setErrorMessage(null);
  };

  const openEditModal = (bal: BalancerDefinition) => {
    setEditingBalancer(bal);
    setName(bal.name);
    setTag(bal.tag);
    setStrategy(bal.strategy);
    setSelectedOutbounds(bal.members.map(m => m.tag));
    setFallbackTag(bal.fallbackTag || 'direct');
    setDescription(bal.description || '');
    setIsModalOpen(true);
    setErrorMessage(null);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !tag.trim() || selectedOutbounds.length === 0) return;

    const members = selectedOutbounds.map(oTag => {
      const out = outbounds.find(o => o.tag === oTag);
      return {
        tag: oTag,
        name: out ? out.name : oTag,
        type: (out?.type === 'tunnel' ? 'tunnel' : 'exit-server') as any,
        health: (out?.health === 'healthy' ? 'healthy' : 'healthy') as any,
        latencyMs: out?.latencyMs || 40,
        loadPercent: Math.floor(Math.random() * 40 + 20),
        weight: 10
      };
    });

    onSaveBalancer({
      id: editingBalancer?.id,
      name: name.trim(),
      tag: tag.trim(),
      strategy,
      selector: selectedOutbounds,
      members,
      fallbackTag,
      description: description.trim() || undefined,
      enabled: editingBalancer ? editingBalancer.enabled : true
    });

    setIsModalOpen(false);
  };

  const handleDelete = (id: string) => {
    const res = onDeleteBalancer(id);
    if (!res.success) {
      setErrorMessage(res.error || 'Cannot delete balancer pool');
    } else {
      setDeleteTarget(null);
      setErrorMessage(null);
    }
  };

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Top Banner */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-[#0E1317] border border-white/5">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Scale className="w-4 h-4 text-purple-400" />
            <span>{isFa ? 'مدیریت استخرهای توزیع بار (Load Balancer Pools)' : 'Balancer Pools Management'}</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {isFa 
              ? 'توزیع خودکار ترافیک بین چندین سرور یا تانل بر اساس کمترین پینگ (Least Ping) یا نوبت‌بندی (Round Robin).'
              : 'Dynamic multi-egress load balancing with health checking and automatic failover.'}
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20 shrink-0 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>{isFa ? 'استخر بالانسر جدید' : 'New Balancer Pool'}</span>
        </button>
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

      {/* Grid of Balancers */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {balancers.map(bal => {
          return (
            <GlassCard key={bal.id} className="p-4 flex flex-col justify-between space-y-4 border-l-2 border-l-purple-500">
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-white text-sm">{bal.name}</span>
                      <span className="px-2 py-0.5 rounded-md text-[10px] font-mono font-bold bg-purple-500/15 text-purple-300 border border-purple-500/30 uppercase">
                        {bal.strategy}
                      </span>
                    </div>
                    <div className="text-[11px] font-mono text-[#3BF282] mt-0.5">
                      tag: {bal.tag}
                    </div>
                  </div>

                  <span className="flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    Active Pool
                  </span>
                </div>

                {bal.description && (
                  <p className="text-xs text-slate-400 mt-2 leading-relaxed">
                    {bal.description}
                  </p>
                )}

                {/* Pool Members Breakdown */}
                <div className="mt-3 space-y-1.5">
                  <div className="text-[11px] font-semibold text-slate-400 flex items-center justify-between">
                    <span>{isFa ? 'نودهای عضو استخر:' : 'Pool Members & Live Load:'}</span>
                    <span className="font-mono text-slate-500">{bal.members.length} nodes</span>
                  </div>

                  <div className="space-y-1.5">
                    {bal.members.map((m, mIdx) => (
                      <div key={mIdx} className="p-2 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className={`w-2 h-2 rounded-full ${liveServerDetected() ? 'bg-slate-500' : 'bg-[#3BF282]'}`} />
                          <span className="text-white font-medium truncate">{m.name}</span>
                          <span className="text-[10px] font-mono text-slate-500">({m.tag})</span>
                        </div>

                        <div className="flex items-center gap-3 font-mono text-[11px] shrink-0">
                          <span className="text-slate-400">{liveServerDetected() ? '—' : `${m.latencyMs}ms`}</span>
                          <span className="px-1.5 py-0.2 rounded bg-white/5 text-purple-300 text-[10px]">
                            Load: {liveServerDetected() ? '—' : `${m.loadPercent}%`}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {bal.fallbackTag && (
                  <div className="mt-2 text-[10px] text-slate-500 font-mono">
                    Fallback: <span className="text-slate-300">{bal.fallbackTag}</span>
                  </div>
                )}
              </div>

              <div className="pt-3 border-t border-white/5 flex items-center justify-between text-xs">
                <span className="text-[11px] text-slate-400">
                  {isFa ? 'استفاده در قوانین:' : 'Used in rules:'}{' '}
                  <strong className="text-white font-mono">{bal.usedByRulesCount}</strong>
                </span>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openEditModal(bal)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                    title="Edit Balancer"
                  >
                    <Edit2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(bal)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    title="Delete Balancer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </GlassCard>
          );
        })}
      </div>

      {/* Add / Edit Balancer Modal */}
      <Modal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        title={editingBalancer 
          ? (isFa ? `ویرایش استخر بالانسر: ${editingBalancer.name}` : `Edit Balancer: ${editingBalancer.name}`)
          : (isFa ? 'ایجاد استخر بالانسر جدید' : 'Create New Balancer Pool')}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4 text-xs text-slate-300">
          <div className="space-y-1">
            <label className="text-slate-400 block font-medium">{isFa ? 'نام استخر *' : 'Pool Name *'}</label>
            <input
              type="text"
              required
              value={name}
              onChange={e => setName(e.target.value)}
              placeholder="e.g. EU Low-Latency Multi-Exit"
              className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-slate-400 block font-medium">{isFa ? 'تگ یکتای بالانسر *' : 'Balancer Tag *'}</label>
              <input
                type="text"
                required
                value={tag}
                onChange={e => setTag(e.target.value)}
                placeholder="e.g. bal-eu-low-ping"
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#3BF282]/50"
              />
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block font-medium">{isFa ? 'استراتژی توزیع *' : 'Balancing Strategy *'}</label>
              <select
                value={strategy}
                onChange={e => setStrategy(e.target.value as any)}
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50 cursor-pointer font-mono"
              >
                <option value="leastPing">leastPing (Lowest Latency Node)</option>
                <option value="roundRobin">roundRobin (Even Distribution)</option>
                <option value="random">random (Pure Random Distribution)</option>
                <option value="leastLoad">leastLoad (Lowest CPU/Bandwidth)</option>
              </select>
            </div>
          </div>

          {/* Member Selection */}
          <div className="space-y-2">
            <label className="text-slate-400 block font-medium">
              {isFa ? 'انتخاب خروجی‌های عضو استخر (Outbound Nodes) *' : 'Select Pool Outbound Members *'}
            </label>
            <div className="max-h-44 overflow-y-auto space-y-1.5 p-2 rounded-xl bg-black/50 border border-white/10">
              {outbounds.filter(o => o.type !== 'direct' && o.type !== 'block').map(out => {
                const isSelected = selectedOutbounds.includes(out.tag);
                return (
                  <label
                    key={out.id}
                    className={`flex items-center justify-between p-2 rounded-lg cursor-pointer transition-colors ${
                      isSelected ? 'bg-purple-950/30 border border-purple-500/30' : 'hover:bg-white/5 border border-transparent'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {
                          setSelectedOutbounds(prev => 
                            prev.includes(out.tag) ? prev.filter(t => t !== out.tag) : [...prev, out.tag]
                          );
                        }}
                        className="rounded bg-black/60 border-white/20 text-purple-400 focus:ring-purple-400"
                      />
                      <span className="text-white font-medium">{out.name}</span>
                      <span className="text-[10px] font-mono text-slate-500">({out.tag})</span>
                    </div>

                    <span className="text-[10px] font-mono text-slate-400">{out.protocol}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block font-medium">{isFa ? 'تگ رزرو (Fallback Tag)' : 'Fallback Outbound Tag'}</label>
            <select
              value={fallbackTag}
              onChange={e => setFallbackTag(e.target.value)}
              className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#3BF282]/50 cursor-pointer"
            >
              {outbounds.map(o => (
                <option key={o.id} value={o.tag}>{o.name} ({o.tag})</option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label className="text-slate-400 block font-medium">{isFa ? 'توضیحات' : 'Description'}</label>
            <textarea
              rows={2}
              value={description}
              onChange={e => setDescription(e.target.value)}
              placeholder="Load balancer purpose and notes..."
              className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50 text-xs"
            />
          </div>

          <div className="flex items-center justify-between pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold"
            >
              {isFa ? 'انصراف' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={selectedOutbounds.length === 0}
              className="px-5 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold shadow-md shadow-[#3BF282]/20 disabled:opacity-40"
            >
              {isFa ? 'ذخیره بالانسر' : 'Save Balancer'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Balancer Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={isFa ? `حذف استخر "${deleteTarget?.name}"` : `Delete Balancer "${deleteTarget?.name}"`}
        message={isFa 
          ? 'آیا از حذف این استخر بالانسر اطمینان دارید؟ در صورت ارجاع در قوانین فعال، ابتدا باید قوانین را بروزرسانی نمایید.'
          : 'Are you sure you want to delete this balancer pool? Ensure no active routing rules reference it.'}
        confirmText={isFa ? 'حذف بالانسر' : 'Delete Balancer'}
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
