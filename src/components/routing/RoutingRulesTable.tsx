import React, { useState, useMemo } from 'react';
import { GlassCard } from '../common/GlassCard';
import { RoutingRule, RoutingAction, RoutingRuleStatus } from '../../types/routing';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { 
  ArrowUp, 
  ArrowDown, 
  Edit2, 
  Copy, 
  Trash2, 
  Plus, 
  Search, 
  Filter, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  ShieldAlert, 
  ArrowRight, 
  GripVertical, 
  Globe, 
  Shield, 
  Users, 
  Server, 
  Network, 
  Layers, 
  Sparkles,
  Download,
  SlidersHorizontal,
  ChevronDown
} from 'lucide-react';

interface RoutingRulesTableProps {
  rules: RoutingRule[];
  language: 'en' | 'fa';
  onAddRule: () => void;
  onEditRule: (rule: RoutingRule) => void;
  onDuplicateRule: (id: string) => void;
  onToggleRule: (id: string) => void;
  onDeleteRule: (id: string) => void;
  onMoveRule: (id: string, direction: 'up' | 'down') => void;
  onReorderRules: (orderedIds: string[]) => void;
  onBulkEnable: (ids: string[]) => void;
  onBulkDisable: (ids: string[]) => void;
  onBulkDelete: (ids: string[]) => void;
  onBulkExport: (ids: string[]) => void;
  onOpenPresets: () => void;
}

export const RoutingRulesTable: React.FC<RoutingRulesTableProps> = ({
  rules,
  language,
  onAddRule,
  onEditRule,
  onDuplicateRule,
  onToggleRule,
  onDeleteRule,
  onMoveRule,
  onBulkEnable,
  onBulkDisable,
  onBulkDelete,
  onBulkExport,
  onOpenPresets
}) => {
  const isFa = language === 'fa';

  // Filters and search state
  const [searchTerm, setSearchTerm] = useState('');
  const [actionFilter, setActionFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [matchTypeFilter, setMatchTypeFilter] = useState<string>('all');

  // Selection state
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [deleteTargetRule, setDeleteTargetRule] = useState<RoutingRule | null>(null);
  const [bulkDeleteConfirmOpen, setBulkDeleteConfirmOpen] = useState(false);

  // Drag and Drop state
  const [draggedId, setDraggedId] = useState<string | null>(null);

  // Filtered Rules
  const filteredRules = useMemo(() => {
    return rules.filter(r => {
      // Search
      if (searchTerm) {
        const q = searchTerm.toLowerCase();
        const cond = r.conditions || {};
        const domainMatch = (cond.domains || []).some(d => d.toLowerCase().includes(q));
        const ipMatch = (cond.ips || []).some(ip => ip.toLowerCase().includes(q));
        const nameMatch = r.name.toLowerCase().includes(q);
        const descMatch = (r.description || '').toLowerCase().includes(q);
        const clientMatch = (cond.clientIds || []).some(c => c.toLowerCase().includes(q));
        const portMatch = (cond.port || '').includes(q);
        if (!nameMatch && !domainMatch && !ipMatch && !descMatch && !clientMatch && !portMatch) {
          return false;
        }
      }

      // Action Filter
      if (actionFilter !== 'all' && r.action !== actionFilter) {
        return false;
      }

      // Status Filter
      if (statusFilter === 'enabled' && !r.enabled) return false;
      if (statusFilter === 'disabled' && r.enabled) return false;
      if (statusFilter === 'pending' && r.status !== 'pending') return false;

      // Match Type Filter
      if (matchTypeFilter !== 'all') {
        const cond = r.conditions || {};
        if (matchTypeFilter === 'domain' && (!cond.domains || cond.domains.length === 0)) return false;
        if (matchTypeFilter === 'ip' && (!cond.ips || cond.ips.length === 0)) return false;
        if (matchTypeFilter === 'port' && !cond.port) return false;
        if (matchTypeFilter === 'client' && (!cond.clientIds || cond.clientIds.length === 0)) return false;
      }

      return true;
    });
  }, [rules, searchTerm, actionFilter, statusFilter, matchTypeFilter]);

  // Bulk selection helpers
  const isAllSelected = filteredRules.length > 0 && selectedIds.length === filteredRules.length;
  const toggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredRules.map(r => r.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  // Drag handlers
  const handleDragStart = (e: React.DragEvent, id: string) => {
    e.dataTransfer.setData('text/plain', id);
    setDraggedId(id);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent, targetId: string) => {
    e.preventDefault();
    if (!draggedId || draggedId === targetId) return;

    const currentOrder = rules.map(r => r.id);
    const sourceIdx = currentOrder.indexOf(draggedId);
    const targetIdx = currentOrder.indexOf(targetId);

    if (sourceIdx !== -1 && targetIdx !== -1) {
      const newOrder = [...currentOrder];
      newOrder.splice(sourceIdx, 1);
      newOrder.splice(targetIdx, 0, draggedId);
      // Let parent handle reordering
      onMoveRule(draggedId, targetIdx < sourceIdx ? 'up' : 'down');
    }
    setDraggedId(null);
  };

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Rule Priority & Evaluation Explanation Banner */}
      <div className="p-3.5 rounded-xl bg-gradient-to-r from-blue-950/40 via-blue-900/20 to-black/30 border border-blue-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-blue-500/20 text-blue-400 flex items-center justify-center shrink-0 font-mono font-bold">
            #1
          </div>
          <div className="text-slate-300">
            <strong className="text-white font-bold block sm:inline mr-1">
              {isFa ? 'قانون تقدم در ارزیابی اولویت‌ها:' : 'Sequential Priority Evaluation:'}
            </strong>
            <span>
              {isFa 
                ? 'قوانین از بالاترین اولویت به پایین‌ترین اولویت (از بالا به پایین) پردازش می‌شوند. اولین قانونی که با ترافیک مطابقت داشته باشد فوراً اعمال می‌گردد.'
                : 'Rules are evaluated from highest priority to lowest priority / top to bottom. The first matching rule wins.'}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenPresets}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-amber-300 hover:text-amber-200 border border-white/10 font-semibold transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isFa ? 'الگوهای امن (Presets)' : 'Safe Presets'}</span>
          </button>
        </div>
      </div>

      {/* Toolbar & Search Filters */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 p-3 rounded-2xl bg-[#0E1317] border border-white/5">
        {/* Search */}
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={e => setSearchTerm(e.target.value)}
            placeholder={isFa ? 'جستجو در نام، دامنه، IP، پورت یا کلاینت...' : 'Search rules by name, domain, IP, port, client...'}
            className="w-full bg-black/40 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#3BF282]/50 transition-colors"
          />
          {searchTerm && (
            <button 
              onClick={() => setSearchTerm('')} 
              className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white text-xs"
            >
              ×
            </button>
          )}
        </div>

        {/* Filters */}
        <div className="flex items-center gap-2 flex-wrap">
          {/* Action Filter */}
          <select
            value={actionFilter}
            onChange={e => setActionFilter(e.target.value)}
            className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-[#3BF282]/50 cursor-pointer"
          >
            <option value="all">{isFa ? 'همه اکشن‌ها' : 'All Actions'}</option>
            <option value="DIRECT">DIRECT</option>
            <option value="BLOCK">BLOCK</option>
            <option value="OUTBOUND">OUTBOUND</option>
            <option value="TUNNEL">TUNNEL</option>
            <option value="EXIT SERVER">EXIT SERVER</option>
            <option value="BALANCER">BALANCER</option>
          </select>

          {/* Match Type Filter */}
          <select
            value={matchTypeFilter}
            onChange={e => setMatchTypeFilter(e.target.value)}
            className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-[#3BF282]/50 cursor-pointer"
          >
            <option value="all">{isFa ? 'همه شروط تطبیق' : 'All Match Types'}</option>
            <option value="domain">{isFa ? 'دامنه / GeoSite' : 'Domain / GeoSite'}</option>
            <option value="ip">{isFa ? 'آدرس IP / GeoIP' : 'IP / GeoIP'}</option>
            <option value="port">{isFa ? 'پورت شبکه' : 'Port Filter'}</option>
            <option value="client">{isFa ? 'کلاینت / کاربر' : 'Client / User'}</option>
          </select>

          {/* Status Filter */}
          <select
            value={statusFilter}
            onChange={e => setStatusFilter(e.target.value)}
            className="bg-black/40 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-300 focus:outline-none focus:border-[#3BF282]/50 cursor-pointer"
          >
            <option value="all">{isFa ? 'همه وضعیت‌ها' : 'All Statuses'}</option>
            <option value="enabled">{isFa ? 'فقط فعال' : 'Enabled Only'}</option>
            <option value="disabled">{isFa ? 'فقط غیرفعال' : 'Disabled Only'}</option>
            <option value="pending">{isFa ? 'در انتظار اعمال' : 'Pending Staged'}</option>
          </select>

          <button
            type="button"
            onClick={onAddRule}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>{isFa ? 'قانون جدید' : 'Add Rule'}</span>
          </button>
        </div>
      </div>

      {/* Floating / Inline Bulk Action Bar (Visible when rows selected) */}
      {selectedIds.length > 0 && (
        <div className="p-3 rounded-xl bg-gradient-to-r from-blue-900/40 via-blue-950/60 to-black/50 border border-blue-500/30 flex flex-wrap items-center justify-between gap-3 text-xs animate-fadeIn">
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-mono font-bold">
              {selectedIds.length} {isFa ? 'مورد انتخاب‌شده' : 'selected'}
            </span>
            <button
              onClick={() => setSelectedIds([])}
              className="text-slate-400 hover:text-white underline text-[11px]"
            >
              {isFa ? 'لغو انتخاب' : 'Deselect All'}
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onBulkEnable(selectedIds)}
              className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 font-semibold transition-colors"
            >
              {isFa ? 'فعال‌سازی انتخاب‌شده‌ها' : 'Enable Selected'}
            </button>

            <button
              type="button"
              onClick={() => onBulkDisable(selectedIds)}
              className="px-2.5 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 font-semibold transition-colors"
            >
              {isFa ? 'غیرفعال‌سازی' : 'Disable Selected'}
            </button>

            <button
              type="button"
              onClick={() => onBulkExport(selectedIds)}
              className="px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white border border-white/10 font-semibold transition-colors flex items-center gap-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isFa ? 'خروجی JSON' : 'Export'}</span>
            </button>

            <button
              type="button"
              onClick={() => setBulkDeleteConfirmOpen(true)}
              className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 font-semibold transition-colors flex items-center gap-1"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{isFa ? 'حذف' : 'Delete'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Rules Table */}
      {filteredRules.length === 0 ? (
        <GlassCard className="p-8 text-center space-y-3 border-dashed border-white/10">
          <div className="w-12 h-12 rounded-2xl bg-white/5 text-slate-400 flex items-center justify-center mx-auto">
            <SlidersHorizontal className="w-6 h-6" />
          </div>
          <div className="text-sm font-bold text-white">
            {isFa ? 'هیچ قانونی با این مشخصات یافت نشد' : 'No Routing Rules Found'}
          </div>
          <p className="text-xs text-slate-400 max-w-sm mx-auto">
            {isFa ? 'می‌توانید فیلترها را ریست کنید یا با دکمه زیر قانون جدیدی تعریف نمایید.' : 'Try adjusting your search criteria or add a new rule.'}
          </p>
          <button
            type="button"
            onClick={onAddRule}
            className="px-4 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all"
          >
            {isFa ? 'افزودن اولین قانون' : 'Add Rule'}
          </button>
        </GlassCard>
      ) : (
        <div className="space-y-2">
          {filteredRules.map((rule, idx) => {
            const cond = rule.conditions || {};
            const isSelected = selectedIds.includes(rule.id);
            const isPending = rule.status === 'pending';

            return (
              <div
                key={rule.id}
                draggable
                onDragStart={(e) => handleDragStart(e, rule.id)}
                onDragOver={handleDragOver}
                onDrop={(e) => handleDrop(e, rule.id)}
                className={`transition-all rounded-2xl border ${
                  isSelected 
                    ? 'border-[#3BF282]/40 bg-emerald-950/15' 
                    : isPending
                    ? 'border-amber-500/30 bg-[#0c1218]/90'
                    : 'border-white/10 bg-[#0E1317]/80 hover:bg-[#0E1317]'
                } p-3.5`}
              >
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs">
                  {/* Left: Drag Handle, Checkbox, Priority Badge, Name */}
                  <div className="flex items-start lg:items-center gap-3 min-w-0">
                    {/* Drag Handle */}
                    <button
                      type="button"
                      title={isFa ? 'برای تغییر اولویت بکشید و رها کنید (Drag & Drop)' : 'Drag to reorder rule priority'}
                      className="cursor-grab active:cursor-grabbing text-slate-600 hover:text-slate-300 p-1 shrink-0"
                    >
                      <GripVertical className="w-4 h-4" />
                    </button>

                    {/* Selection Checkbox */}
                    <input
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => toggleSelectOne(rule.id)}
                      className="mt-1 lg:mt-0 rounded bg-black/40 border-white/20 text-[#3BF282] focus:ring-[#3BF282]/50 cursor-pointer"
                    />

                    {/* Priority Badge */}
                    <div className="flex flex-col items-center shrink-0">
                      <div className="w-8 h-8 rounded-xl bg-black/50 border border-white/10 flex items-center justify-center font-mono font-black text-white text-xs shadow-inner">
                        {rule.priority}
                      </div>
                      <span className="text-[9px] text-slate-500 font-mono">PRIO</span>
                    </div>

                    {/* Rule Name, Description & Status */}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className={`font-bold text-sm tracking-tight ${rule.enabled ? 'text-white' : 'text-slate-400 line-through'}`}>
                          {rule.name}
                        </span>

                        {isPending && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                            Pending
                          </span>
                        )}

                        {!rule.enabled && (
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-white/5 text-slate-500">
                            Disabled
                          </span>
                        )}
                      </div>

                      {rule.description && (
                        <p className="text-[11px] text-slate-400 mt-0.5 truncate max-w-xl">
                          {rule.description}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Middle: Conditions & Match Badges */}
                  <div className="flex items-center gap-1.5 flex-wrap my-1 lg:my-0">
                    {/* Domains / GeoSite */}
                    {cond.domains && cond.domains.length > 0 && (
                      <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-sky-500/10 text-sky-300 border border-sky-500/20 text-[11px] font-mono">
                        <Globe className="w-3 h-3" />
                        <span className="truncate max-w-[180px]">{cond.domains.join(', ')}</span>
                      </div>
                    )}

                    {/* IPs / GeoIP */}
                    {cond.ips && cond.ips.length > 0 && (
                      <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-emerald-500/10 text-emerald-300 border border-emerald-500/20 text-[11px] font-mono">
                        <Network className="w-3 h-3" />
                        <span className="truncate max-w-[160px]">{cond.ips.join(', ')}</span>
                      </div>
                    )}

                    {/* Ports */}
                    {cond.port && (
                      <div className="px-2 py-1 rounded-lg bg-purple-500/10 text-purple-300 border border-purple-500/20 text-[11px] font-mono">
                        Port: {cond.port}
                      </div>
                    )}

                    {/* Network */}
                    {cond.network && cond.network !== 'any' && (
                      <div className="px-1.5 py-0.5 rounded bg-white/5 text-slate-300 text-[10px] font-mono uppercase">
                        {cond.network}
                      </div>
                    )}

                    {/* Client matching */}
                    {cond.clientIds && cond.clientIds.length > 0 && (
                      <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-amber-500/10 text-amber-300 border border-amber-500/20 text-[11px] font-mono">
                        <Users className="w-3 h-3" />
                        <span>{cond.clientIds.join(', ')}</span>
                      </div>
                    )}

                    {/* Inbound Tag */}
                    {cond.inboundTags && cond.inboundTags.length > 0 && (
                      <div className="flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-800 text-slate-300 text-[10px] font-mono">
                        <Layers className="w-3 h-3 text-slate-400" />
                        <span>{cond.inboundTags.join(', ')}</span>
                      </div>
                    )}
                  </div>

                  {/* Right: Action Badge, Target & Action Buttons */}
                  <div className="flex items-center justify-between lg:justify-end gap-3 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-white/5">
                    {/* Action & Target */}
                    <div className="flex items-center gap-1.5 font-mono">
                      <ArrowRight className="w-3.5 h-3.5 text-slate-500" />
                      <span className={`px-2.5 py-1 rounded-full text-[11px] font-bold uppercase ${
                        rule.action === 'DIRECT'
                          ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30'
                          : rule.action === 'BLOCK'
                          ? 'bg-rose-500/15 text-rose-400 border border-rose-500/30'
                          : rule.action === 'TUNNEL'
                          ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                          : rule.action === 'EXIT SERVER'
                          ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
                          : rule.action === 'BALANCER'
                          ? 'bg-purple-500/15 text-purple-400 border border-purple-500/30'
                          : 'bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30'
                      }`}>
                        {rule.action}
                      </span>

                      {(rule.targetOutboundTag || rule.targetServerId || rule.targetTunnelId || rule.targetBalancerTag) && (
                        <span className="text-[10px] text-slate-400 max-w-[120px] truncate" title={rule.targetOutboundTag || rule.targetServerId || rule.targetTunnelId || rule.targetBalancerTag}>
                          ({rule.targetOutboundTag || rule.targetServerId || rule.targetTunnelId || rule.targetBalancerTag})
                        </span>
                      )}
                    </div>

                    {/* Toggle Switch */}
                    <button
                      type="button"
                      onClick={() => onToggleRule(rule.id)}
                      className={`w-9 h-5 rounded-full p-0.5 transition-colors relative cursor-pointer ${
                        rule.enabled ? 'bg-[#3BF282]' : 'bg-slate-800'
                      }`}
                      title={rule.enabled ? 'Disable rule' : 'Enable rule'}
                    >
                      <div className={`w-4 h-4 rounded-full bg-slate-950 transition-transform ${
                        rule.enabled ? (isFa ? '-translate-x-4' : 'translate-x-4') : 'translate-x-0'
                      }`} />
                    </button>

                    {/* Actions Menu / Buttons */}
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onMoveRule(rule.id, 'up')}
                        disabled={idx === 0}
                        title={isFa ? 'افزایش اولویت' : 'Move Up (Higher Priority)'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onMoveRule(rule.id, 'down')}
                        disabled={idx === filteredRules.length - 1}
                        title={isFa ? 'کاهش اولویت' : 'Move Down (Lower Priority)'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onEditRule(rule)}
                        title={isFa ? 'ویرایش قانون' : 'Edit Rule'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => onDuplicateRule(rule.id)}
                        title={isFa ? 'تکثیر قانون' : 'Duplicate Rule'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>

                      <button
                        type="button"
                        onClick={() => setDeleteTargetRule(rule)}
                        title={isFa ? 'حذف قانون' : 'Delete Rule'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Single Rule Dialog */}
      <ConfirmDialog
        isOpen={Boolean(deleteTargetRule)}
        title={isFa ? `حذف قانون "${deleteTargetRule?.name}"` : `Delete Rule "${deleteTargetRule?.name}"`}
        message={isFa 
          ? 'آیا از حذف این قانون مسیریابی اطمینان دارید؟ در صورت فعال بودن، حذف این قانون ممکن است مسیر ترافیک زنده کاربران را تغییر دهد.'
          : 'Are you sure you want to delete this routing rule? Deleting an active rule may alter live traffic egress paths.'}
        confirmText={isFa ? 'حذف قطعی قانون' : 'Delete Rule'}
        cancelText={isFa ? 'انصراف' : 'Cancel'}
        onConfirm={() => {
          if (deleteTargetRule) {
            onDeleteRule(deleteTargetRule.id);
            setDeleteTargetRule(null);
          }
        }}
        onCancel={() => setDeleteTargetRule(null)}
      />

      {/* Bulk Delete Confirm Dialog */}
      <ConfirmDialog
        isOpen={bulkDeleteConfirmOpen}
        title={isFa ? `حذف گروهی ${selectedIds.length} قانون` : `Delete ${selectedIds.length} Selected Rules`}
        message={isFa 
          ? 'آیا از حذف تمامی قوانین انتخاب شده اطمینان دارید؟ این عملیات در مرحله پیش‌نویس ذخیره خواهد شد.'
          : 'Are you sure you want to delete all selected routing rules from the staged configuration?'}
        confirmText={isFa ? 'حذف گروهی' : 'Delete Selected'}
        cancelText={isFa ? 'انصراف' : 'Cancel'}
        onConfirm={() => {
          onBulkDelete(selectedIds);
          setSelectedIds([]);
          setBulkDeleteConfirmOpen(false);
        }}
        onCancel={() => setBulkDeleteConfirmOpen(false)}
      />
    </div>
  );
};
