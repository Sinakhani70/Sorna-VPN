import React from 'react';
import { liveServerDetected } from '../../services/liveMode';
import { GlassCard } from '../common/GlassCard';
import { RoutingRule, OutboundDefinition, BalancerDefinition, RoutingValidationResult } from '../../types/routing';
import { 
  GitFork, 
  Plus, 
  Play, 
  Upload, 
  Sparkles, 
  CheckCircle2, 
  XCircle, 
  AlertTriangle, 
  Radio, 
  ShieldCheck, 
  Zap, 
  Layers, 
  ArrowRight, 
  Server, 
  Cpu, 
  RefreshCw,
  Globe,
  Sliders,
  FileCheck
} from 'lucide-react';

interface RoutingOverviewProps {
  rules: RoutingRule[];
  activeRules: RoutingRule[];
  outbounds: OutboundDefinition[];
  balancers: BalancerDefinition[];
  validation: RoutingValidationResult;
  hasPendingChanges: boolean;
  lastPolicyAppliedAt: string;
  language: 'en' | 'fa';
  onOpenAddRule: () => void;
  onOpenSimulator: () => void;
  onOpenImport: () => void;
  onOpenPresets: () => void;
  onOpenDiffModal: () => void;
  onDiscardChanges: () => void;
  onNavigateTab: (tab: 'rules' | 'outbounds' | 'balancers' | 'simulator' | 'import-export') => void;
}

export const RoutingOverview: React.FC<RoutingOverviewProps> = ({
  rules,
  activeRules,
  outbounds,
  balancers,
  validation,
  hasPendingChanges,
  lastPolicyAppliedAt,
  language,
  onOpenAddRule,
  onOpenSimulator,
  onOpenImport,
  onOpenPresets,
  onOpenDiffModal,
  onDiscardChanges,
  onNavigateTab
}) => {
  const isFa = language === 'fa';

  const totalCount = rules.length;
  const enabledCount = rules.filter(r => r.enabled).length;
  const disabledCount = totalCount - enabledCount;
  const directCount = rules.filter(r => r.enabled && r.action === 'DIRECT').length;
  const tunnelCount = rules.filter(r => r.enabled && (r.action === 'TUNNEL' || r.action === 'EXIT SERVER')).length;
  const blockCount = rules.filter(r => r.enabled && r.action === 'BLOCK').length;
  const balancerCount = rules.filter(r => r.enabled && r.action === 'BALANCER').length;
  const errorCount = validation.errorsCount;

  // Active strategies summary
  const installedDefault = outbounds.find(o => o.enabled);
  const exitStrategies = [...new Set(balancers.filter(b => b.enabled).map(b => b.strategy))].join(', ');
  const activeTunnelsCount = outbounds.filter(o => o.type === 'tunnel' && o.enabled).length;
  const activeBalancersCount = balancers.filter(b => b.enabled).length;

  return (
    <div className="space-y-6">
      {/* Pending Staging Alert Bar */}
      {hasPendingChanges && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/15 via-amber-600/10 to-transparent border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-4 animate-fadeIn">
          <div className="flex items-center gap-3.5">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0 border border-amber-500/30">
              <AlertTriangle className="w-5 h-5 animate-pulse" />
            </div>
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <span>{isFa ? 'تغییرات پیکربندی در مرحله پیش‌نویس (Pending Staging)' : 'Routing Changes Staged in Draft'}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300">
                  {isFa ? 'نیاز به اعمال' : 'Pending Apply'}
                </span>
              </div>
              <p className="text-xs text-amber-200/70 mt-0.5">
                {isFa 
                  ? 'قوانین ویرایش یا جابجا شده‌اند اما هنوز روی هسته Xray اعمال نشده‌اند. می‌توانید تفاوت‌ها را بررسی و سپس تأیید نمایید.'
                  : 'Rules have been modified or reordered. Review visual diff and apply to live Xray routing core.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onDiscardChanges}
              className="px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs font-semibold border border-white/10 transition-colors"
            >
              {isFa ? 'لغو تغییرات' : 'Discard Draft'}
            </button>

            <button
              type="button"
              onClick={onOpenDiffModal}
              className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20"
            >
              <FileCheck className="w-4 h-4 stroke-[2.5]" />
              <span>{isFa ? 'مشاهده تفاوت و اعمال (Apply)' : 'Review Diff & Apply'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Primary KPI Metrics Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        <GlassCard className="p-3.5 flex flex-col justify-between">
          <span className="text-[11px] text-slate-400 font-medium">{isFa ? 'کل قوانین' : 'Total Rules'}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-xl font-black text-white font-mono">{totalCount}</span>
            <span className="text-[10px] text-slate-500 font-mono">Xray v5</span>
          </div>
        </GlassCard>

        <GlassCard className="p-3.5 flex flex-col justify-between border-l-2 border-l-[#3BF282]">
          <span className="text-[11px] text-slate-400 font-medium">{isFa ? 'قوانین فعال' : 'Enabled Rules'}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-xl font-black text-[#3BF282] font-mono">{enabledCount}</span>
            <CheckCircle2 className="w-3.5 h-3.5 text-[#3BF282]" />
          </div>
        </GlassCard>

        <GlassCard className="p-3.5 flex flex-col justify-between">
          <span className="text-[11px] text-slate-400 font-medium">{isFa ? 'غیرفعال' : 'Disabled'}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-xl font-black text-slate-400 font-mono">{disabledCount}</span>
            <XCircle className="w-3.5 h-3.5 text-slate-500" />
          </div>
        </GlassCard>

        <GlassCard className="p-3.5 flex flex-col justify-between border-l-2 border-l-sky-400">
          <span className="text-[11px] text-slate-400 font-medium">{isFa ? 'مستقیم (Direct)' : 'Direct Rules'}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-xl font-black text-sky-400 font-mono">{directCount}</span>
            <span className="text-[10px] font-mono px-1 rounded bg-sky-500/10 text-sky-300">Freedom</span>
          </div>
        </GlassCard>

        <GlassCard className="p-3.5 flex flex-col justify-between border-l-2 border-l-blue-400">
          <span className="text-[11px] text-slate-400 font-medium">{isFa ? 'تانل / خروجی' : 'Tunnel / Node'}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-xl font-black text-blue-400 font-mono">{tunnelCount}</span>
            <span className="text-[10px] font-mono px-1 rounded bg-blue-500/10 text-blue-300">Relay</span>
          </div>
        </GlassCard>

        <GlassCard className="p-3.5 flex flex-col justify-between border-l-2 border-l-rose-500">
          <span className="text-[11px] text-slate-400 font-medium">{isFa ? 'مسدود (Block)' : 'Block Rules'}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-xl font-black text-rose-400 font-mono">{blockCount}</span>
            <span className="text-[10px] font-mono px-1 rounded bg-rose-500/10 text-rose-300">Blackhole</span>
          </div>
        </GlassCard>

        <GlassCard className="p-3.5 flex flex-col justify-between border-l-2 border-l-purple-400">
          <span className="text-[11px] text-slate-400 font-medium">{isFa ? 'توزیع بار (Balancer)' : 'Balancer Rules'}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className="text-xl font-black text-purple-400 font-mono">{balancerCount}</span>
            <span className="text-[10px] font-mono px-1 rounded bg-purple-500/10 text-purple-300">Pools</span>
          </div>
        </GlassCard>

        <GlassCard className={`p-3.5 flex flex-col justify-between ${errorCount > 0 ? 'border border-rose-500/40 bg-rose-950/20' : ''}`}>
          <span className="text-[11px] text-slate-400 font-medium">{isFa ? 'خطا / تعارض' : 'Rule Errors'}</span>
          <div className="flex items-baseline justify-between mt-2">
            <span className={`text-xl font-black font-mono ${errorCount > 0 ? 'text-rose-400' : 'text-slate-500'}`}>
              {errorCount}
            </span>
            {errorCount > 0 ? (
              <AlertTriangle className="w-3.5 h-3.5 text-rose-400 animate-bounce" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5 text-[#3BF282]" />
            )}
          </div>
        </GlassCard>
      </div>

      {/* Architecture & Live Routing State Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Active Policy Status */}
        <GlassCard className="p-5 flex flex-col justify-between space-y-4">
          <div>
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <Cpu className="w-4 h-4 text-[#3BF282]" />
                <span>{isFa ? 'وضعیت زنده مسیریابی Xray Core' : 'Active Routing State & Policy'}</span>
              </h3>
              <span className="flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] animate-ping" />
                Live Matrix
              </span>
            </div>

            <div className="mt-4 space-y-2.5 font-mono text-xs">
              <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-slate-400">{isFa ? 'مسیر پیش‌فرض (Default Route):' : 'Default Route:'}</span>
                <span className="text-white font-bold">{installedDefault?.name || '—'}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-slate-400">{isFa ? 'استراتژی خروج فعال:' : 'Active Exit Strategy:'}</span>
                <span className="text-blue-400 font-bold">{exitStrategies || (isFa ? 'بدون بالانسر' : 'No balancer')}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-slate-400">{isFa ? 'تانل‌های آماده رله:' : 'Active Tunnel Relays:'}</span>
                <span className="text-[#3BF282] font-bold">{activeTunnelsCount} {isFa ? 'تانل متصل' : 'Configured'}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-slate-400">{isFa ? 'حالت توزیع بار (Balancers):' : 'Active Balancer Pools:'}</span>
                <span className="text-purple-400 font-bold">{activeBalancersCount} {isFa ? 'استخر فعال' : 'Pools'}</span>
              </div>

              <div className="flex items-center justify-between p-2.5 rounded-xl bg-black/40 border border-white/5">
                <span className="text-slate-400">{isFa ? 'آخرین به‌روزرسانی قوانین:' : 'Last Policy Update:'}</span>
                <span className="text-slate-300 text-[11px]">{liveServerDetected() ? '—' : new Date(lastPolicyAppliedAt).toLocaleTimeString()}</span>
              </div>
            </div>
          </div>

          <div className="pt-3 border-t border-white/10 flex items-center justify-between">
            <span className="text-[11px] text-slate-400">{isFa ? 'قوانین به ترتیب اولویت ارزیابی می‌شوند.' : 'Priority sequence is top-down.'}</span>
            <button
              type="button"
              onClick={() => onNavigateTab('rules')}
              className="text-xs font-bold text-[#3BF282] hover:underline flex items-center gap-1"
            >
              <span>{isFa ? 'مدیریت اولویت‌ها' : 'Manage Priority'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>
        </GlassCard>

        {/* Traffic Flow Pipeline Visualization */}
        <GlassCard className="p-5 lg:col-span-2 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-white flex items-center gap-2">
                <GitFork className="w-4 h-4 text-[#3BF282]" />
                <span>{isFa ? 'جریان تصمیم‌گیری ترافیک (Traffic Flow Pipeline)' : 'Traffic Decision Pipeline'}</span>
              </h3>
              <span className="text-xs text-slate-400">
                {isFa ? 'ارزیابی ترتیبی اولویت‌ها (First Matching Rule Wins)' : 'First Match Rule Wins'}
              </span>
            </div>

            {/* Visual Pipeline Stages */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                  <span className="w-5 h-5 rounded-full bg-blue-500/20 text-blue-400 flex items-center justify-center font-mono text-[10px]">1</span>
                  <span>{isFa ? 'اینباند و کلاینت' : 'Inbound & Client'}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {isFa ? 'این قواعد برای ترافیک Xray هستند؛ SSH و WireGuard بومی مسیریابی جدا دارند.' : 'Applies to traffic handled by Xray; native SSH and WireGuard use separate routing.'}
                </p>
                <div className="pt-2 text-[10px] font-mono text-blue-400 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                  Sniffing: TLS/HTTP/DNS
                </div>
              </div>

              <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                  <span className="w-5 h-5 rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center font-mono text-[10px]">2</span>
                  <span>{isFa ? 'تطبیق شروط و Geo' : 'Pattern & Geo Match'}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {isFa ? 'بررسی آدرس با دیتابیس‌های GeoIP، GeoSite، دامنه‌ها، پورت‌ها و پروتکل.' : 'Checks GeoIP, GeoSite, domains, ports, and protocols.'}
                </p>
                <div className="pt-2 text-[10px] font-mono text-amber-400 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-amber-400" />
                  Priority 10 → 100
                </div>
              </div>

              <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                  <span className="w-5 h-5 rounded-full bg-purple-500/20 text-purple-400 flex items-center justify-center font-mono text-[10px]">3</span>
                  <span>{isFa ? 'انتخاب اکشن و بالانسر' : 'Action / Balancer'}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {isFa ? 'هدایت مستقیم، مسدودسازی، اتصال به تانل یا انتخاب کمترین پینگ استخر.' : 'Selects direct egress, blackhole, tunnel, or balancer pool.'}
                </p>
                <div className="pt-2 text-[10px] font-mono text-purple-400 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
                  Least Ping / RR
                </div>
              </div>

              <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-300">
                  <span className="w-5 h-5 rounded-full bg-[#3BF282]/20 text-[#3BF282] flex items-center justify-center font-mono text-[10px]">4</span>
                  <span>{isFa ? 'خروج (Outbound)' : 'Egress Target'}</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  {isFa ? 'بسته‌ها از خروجی نصب‌شده و انتخاب‌شده خارج می‌شوند.' : 'Packets use the selected authenticated and installed outbound.'}
                </p>
                <div className="pt-2 text-[10px] font-mono text-[#3BF282] flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282]" />
                  Configured Egress
                </div>
              </div>
            </div>
          </div>

          {/* Quick Actions Footer */}
          <div className="mt-4 pt-4 border-t border-white/10 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onOpenAddRule}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20"
              >
                <Plus className="w-4 h-4 stroke-[3]" />
                <span>{isFa ? 'افزودن قانون مسیریابی' : 'Add Rule'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenSimulator}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/10 transition-colors"
              >
                <Play className="w-3.5 h-3.5 text-[#3BF282]" />
                <span>{isFa ? 'تست و شبیه‌ساز مسیر' : 'Test Route'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenPresets}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs font-semibold border border-white/10 transition-colors"
              >
                <Sparkles className="w-3.5 h-3.5 text-amber-400" />
                <span>{isFa ? 'الگوهای آماده (Presets)' : 'Routing Presets'}</span>
              </button>
            </div>

            <button
              type="button"
              onClick={onOpenImport}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 text-xs font-medium transition-colors"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isFa ? 'ورود / خروج JSON' : 'Import / Export'}</span>
            </button>
          </div>
        </GlassCard>
      </div>
    </div>
  );
};
