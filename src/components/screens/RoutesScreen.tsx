import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { routingService } from '../../services/routingService';
import { 
  RoutingRule, 
  OutboundDefinition, 
  BalancerDefinition, 
  RoutingConfigDiff, 
  RoutingValidationResult 
} from '../../types/routing';
import { RoutingOverview } from '../routing/RoutingOverview';
import { RoutingRulesTable } from '../routing/RoutingRulesTable';
import { OutboundsManager } from '../routing/OutboundsManager';
import { BalancersManager } from '../routing/BalancersManager';
import { RouteSimulator } from '../routing/RouteSimulator';
import { RuleEditorModal } from '../routing/RuleEditorModal';
import { ConfigDiffModal } from '../routing/ConfigDiffModal';
import { ImportExportModal } from '../routing/ImportExportModal';
import { PresetsModal } from '../routing/PresetsModal';
import { 
  GitFork, 
  Layers, 
  Server, 
  Scale, 
  Play, 
  Upload, 
  Plus, 
  Sparkles, 
  FileCheck, 
  AlertTriangle, 
  Cpu, 
  ShieldCheck,
  RefreshCw
} from 'lucide-react';

type RoutingTab = 'overview' | 'rules' | 'outbounds' | 'balancers' | 'simulator' | 'import-export';

export const RoutesScreen: React.FC = () => {
  const { 
    servers, 
    tunnels, 
    clients, 
    language, 
    setToast,
    systemMode
  } = useApp();

  const isFa = language === 'fa';

  // Active Tab
  const [loadingInstalled, setLoadingInstalled] = useState(true);
  const [installedError, setInstalledError] = useState('');
  const [activeTab, setActiveTab] = useState<RoutingTab>('overview');

  // Core Service States
  const [rules, setRules] = useState<RoutingRule[]>(() => routingService.getRules());
  const [activeRules, setActiveRules] = useState<RoutingRule[]>(() => routingService.getActiveRules());
  const [outbounds, setOutbounds] = useState<OutboundDefinition[]>(() => routingService.getOutbounds());
  const [balancers, setBalancers] = useState<BalancerDefinition[]>(() => routingService.getBalancers());
  const [diff, setDiff] = useState<RoutingConfigDiff>(() => routingService.getDiff());
  const [validation, setValidation] = useState<RoutingValidationResult>(() => routingService.validateRules());
  const [lastAppliedAt, setLastAppliedAt] = useState<string>(() => routingService.getLastPolicyAppliedAt());

  // Modals
  const [isRuleEditorOpen, setIsRuleEditorOpen] = useState(false);
  const [editingRule, setEditingRule] = useState<RoutingRule | null>(null);
  const [isDiffModalOpen, setIsDiffModalOpen] = useState(false);
  const [isImportExportOpen, setIsImportExportOpen] = useState(false);
  const [isPresetsOpen, setIsPresetsOpen] = useState(false);

  const refreshState = () => {
    setRules(routingService.getRules());
    setActiveRules(routingService.getActiveRules());
    setOutbounds(routingService.getOutbounds());
    setBalancers(routingService.getBalancers());
    setDiff(routingService.getDiff());
    setValidation(routingService.validateRules());
    setLastAppliedAt(routingService.getLastPolicyAppliedAt());
  };

  useEffect(() => {
    let active=true;
    routingService.refreshInstalled().then(()=>{if(active)refreshState();}).catch(error=>{if(active){setInstalledError(String(error));setToast(String(error));}}).finally(()=>{if(active)setLoadingInstalled(false);});
    return ()=>{active=false;};
  }, []);

  // -------------------------------------------------------------------------
  // RULE ACTIONS
  // -------------------------------------------------------------------------

  const handleOpenAddRule = () => {
    setEditingRule(null);
    setIsRuleEditorOpen(true);
  };

  const handleOpenEditRule = (rule: RoutingRule) => {
    setEditingRule(rule);
    setIsRuleEditorOpen(true);
  };

  const handleSaveRule = (ruleData: Omit<RoutingRule, 'id' | 'status'>) => {
    if (editingRule) {
      routingService.updateRule(editingRule.id, ruleData);
      setToast(isFa ? `قانون "${ruleData.name}" ویرایش شد (پیش‌نویس)` : `Rule "${ruleData.name}" updated (Staged)`);
    } else {
      routingService.addRule(ruleData);
      setToast(isFa ? `قانون جدید "${ruleData.name}" افزوده شد (پیش‌نویس)` : `Rule "${ruleData.name}" added (Staged)`);
    }
    refreshState();
  };

  const handleDeleteRule = (id: string) => {
    const target = rules.find(r => r.id === id);
    routingService.deleteRule(id);
    setToast(isFa ? `قانون "${target?.name || id}" حذف شد` : `Rule deleted`);
    refreshState();
  };

  const handleDuplicateRule = (id: string) => {
    const copy = routingService.duplicateRule(id);
    if (copy) {
      setToast(isFa ? `قانون با موفقیت تکثیر شد` : `Rule duplicated successfully`);
      refreshState();
    }
  };

  const handleToggleRule = (id: string) => {
    const updated = routingService.toggleRule(id);
    if (updated) {
      setToast(isFa ? `وضعیت قانون تغییر کرد (${updated.enabled ? 'فعال' : 'غیرفعال'})` : `Rule ${updated.enabled ? 'enabled' : 'disabled'}`);
      refreshState();
    }
  };

  const handleMoveRule = (id: string, direction: 'up' | 'down') => {
    routingService.moveRule(id, direction);
    refreshState();
  };

  const handleReorderRules = (orderedIds: string[]) => {
    routingService.reorderRules(orderedIds);
    refreshState();
  };

  // Bulk Actions
  const handleBulkEnable = (ids: string[]) => {
    ids.forEach(id => routingService.updateRule(id, { enabled: true }));
    setToast(isFa ? `${ids.length} قانون فعال شد` : `${ids.length} rules enabled`);
    refreshState();
  };

  const handleBulkDisable = (ids: string[]) => {
    ids.forEach(id => routingService.updateRule(id, { enabled: false }));
    setToast(isFa ? `${ids.length} قانون غیرفعال شد` : `${ids.length} rules disabled`);
    refreshState();
  };

  const handleBulkDelete = (ids: string[]) => {
    ids.forEach(id => routingService.deleteRule(id));
    setToast(isFa ? `${ids.length} قانون حذف شد` : `${ids.length} rules deleted`);
    refreshState();
  };

  const handleBulkExport = (ids: string[]) => {
    const jsonStr = routingService.exportRules(ids);
    navigator.clipboard.writeText(jsonStr);
    setToast(isFa ? `کد JSON تعداد ${ids.length} قانون کپی شد` : `JSON for ${ids.length} rules copied to clipboard`);
  };

  // -------------------------------------------------------------------------
  // OUTBOUNDS & BALANCERS ACTIONS
  // -------------------------------------------------------------------------

  const handleSaveOutbound = (outboundData: Partial<OutboundDefinition>) => {
    routingService.saveOutbound(outboundData);
    setToast(isFa ? `خروجی ذخیره شد` : `Outbound saved`);
    refreshState();
  };

  const handleDeleteOutbound = (id: string) => {
    const res = routingService.deleteOutbound(id);
    if (res.success) {
      setToast(isFa ? `خروجی حذف شد` : `Outbound deleted`);
      refreshState();
    }
    return res;
  };

  const handleSaveBalancer = (balancerData: Partial<BalancerDefinition>) => {
    routingService.saveBalancer(balancerData);
    setToast(isFa ? `استخر بالانسر ذخیره شد` : `Balancer pool saved`);
    refreshState();
  };

  const handleDeleteBalancer = (id: string) => {
    const res = routingService.deleteBalancer(id);
    if (res.success) {
      setToast(isFa ? `استخر بالانسر حذف شد` : `Balancer pool deleted`);
      refreshState();
    }
    return res;
  };

  // -------------------------------------------------------------------------
  // STAGING & PRESETS
  // -------------------------------------------------------------------------

  const handleApplyChanges = async () => {
    const res = await routingService.applyChanges();
    if (res.success) {
      setToast(res.message);
      refreshState();
    } else {
      setToast(res.message);
    }
  };

  const handleDiscardChanges = () => {
    routingService.discardChanges();
    setToast(isFa ? `تغییرات پیش‌نویس لغو شد` : `Draft changes discarded`);
    refreshState();
  };

  const handleApplyPreset = (presetId: string) => {
    const res = routingService.applyPreset(presetId);
    if (res.success) {
      setToast(res.message);
      refreshState();
    }
  };

  if (loadingInstalled || installedError) return <GlassCard><p className="p-4 text-sm text-slate-300">{installedError || 'Loading installed routing configuration…'}</p></GlassCard>;

  return (
    <div className="space-y-6 animate-fadeIn pb-12">
      {/* Top Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 flex items-center justify-center shadow-lg shadow-[#3BF282]/10">
              <GitFork className="w-5 h-5 stroke-[2.5]" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2">
                <span>{isFa ? 'موتور و ماتریس مسیریابی ترافیک' : 'Traffic Routing Engine'}</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-white/5 text-slate-400 border border-white/10">
                  Xray v5
                </span>
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {isFa 
                  ? 'مدیریت حرفه‌ای قوانین هدایت ترافیک، مسدودسازی، تانل، خروجی‌های چندگانه و توزیع بار (مشابه ساختار پیشرفته 3x-ui)'
                  : 'Advanced routing rules, outbounds catalog, balancer pools, and route simulation pipeline.'}
              </p>
            </div>
          </div>
        </div>

        {/* Global Action Buttons in Header */}
        <div className="flex items-center gap-2.5 flex-wrap">
          <button
            type="button"
            onClick={() => setIsPresetsOpen(true)}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-amber-300 hover:text-amber-200 border border-white/10 text-xs font-semibold transition-colors"
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{isFa ? 'الگوهای آماده' : 'Presets'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('simulator')}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 text-xs font-semibold transition-colors"
          >
            <Play className="w-3.5 h-3.5 text-[#3BF282]" />
            <span>{isFa ? 'شبیه‌ساز مسیر' : 'Simulator'}</span>
          </button>

          {diff.hasPendingChanges && (
            <button
              type="button"
              onClick={() => setIsDiffModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-bold transition-all shadow-md shadow-amber-500/20 animate-pulse"
            >
              <FileCheck className="w-4 h-4 stroke-[2.5]" />
              <span>{isFa ? 'اعمال تغییرات (Apply)' : 'Apply Changes'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={handleOpenAddRule}
            className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>{isFa ? 'قانون جدید' : 'Add Rule'}</span>
          </button>
        </div>
      </div>

      {/* Navigation Tabs Bar */}
      <div className="flex items-center gap-1.5 p-1.5 rounded-2xl bg-[#080C0F]/90 border border-white/[0.08] backdrop-blur-xl overflow-x-auto">
        {[
          { id: 'overview', label: isFa ? 'نمای کلی و جریان' : 'Overview', icon: Cpu },
          { id: 'rules', label: isFa ? 'قوانین مسیریابی' : 'Routing Rules', icon: Layers, badge: rules.length },
          { id: 'outbounds', label: isFa ? 'کاتالوگ خروجی‌ها' : 'Outbounds', icon: Server, badge: outbounds.length },
          { id: 'balancers', label: isFa ? 'استخرهای بالانسر' : 'Balancers', icon: Scale, badge: balancers.length },
          { id: 'simulator', label: isFa ? 'شبیه‌ساز و تست' : 'Simulator', icon: Play },
          { id: 'import-export', label: isFa ? 'ورود / خروج JSON' : 'Import / Export', icon: Upload }
        ].map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                if (tab.id === 'import-export') {
                  setIsImportExportOpen(true);
                } else {
                  setActiveTab(tab.id as RoutingTab);
                }
              }}
              className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap ${
                isActive 
                  ? 'btn-primary shadow-lg shadow-[#3BF282]/20' 
                  : 'text-slate-400 hover:text-white hover:bg-white/[0.05]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.badge !== undefined && (
                <span className={`px-2 py-0.5 rounded-full font-mono text-[10px] ${
                  isActive ? 'bg-black/25 text-black font-extrabold' : 'bg-white/10 text-slate-300'
                }`}>
                  {tab.badge}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* Tab Content Display */}
      {activeTab === 'overview' && (
        <RoutingOverview
          rules={rules}
          activeRules={activeRules}
          outbounds={outbounds}
          balancers={balancers}
          validation={validation}
          hasPendingChanges={diff.hasPendingChanges}
          lastPolicyAppliedAt={lastAppliedAt}
          language={language}
          onOpenAddRule={handleOpenAddRule}
          onOpenSimulator={() => setActiveTab('simulator')}
          onOpenImport={() => setIsImportExportOpen(true)}
          onOpenPresets={() => setIsPresetsOpen(true)}
          onOpenDiffModal={() => setIsDiffModalOpen(true)}
          onDiscardChanges={handleDiscardChanges}
          onNavigateTab={(tab) => {
            if (tab === 'import-export') {
              setIsImportExportOpen(true);
            } else {
              setActiveTab(tab);
            }
          }}
        />
      )}

      {activeTab === 'rules' && (
        <RoutingRulesTable
          rules={rules}
          language={language}
          onAddRule={handleOpenAddRule}
          onEditRule={handleOpenEditRule}
          onDuplicateRule={handleDuplicateRule}
          onToggleRule={handleToggleRule}
          onDeleteRule={handleDeleteRule}
          onMoveRule={handleMoveRule}
          onReorderRules={handleReorderRules}
          onBulkEnable={handleBulkEnable}
          onBulkDisable={handleBulkDisable}
          onBulkDelete={handleBulkDelete}
          onBulkExport={handleBulkExport}
          onOpenPresets={() => setIsPresetsOpen(true)}
        />
      )}

      {activeTab === 'outbounds' && (
        <OutboundsManager
          outbounds={outbounds}
          language={language}
          onSaveOutbound={handleSaveOutbound}
          onDeleteOutbound={handleDeleteOutbound}
        />
      )}

      {activeTab === 'balancers' && (
        <BalancersManager
          balancers={balancers}
          outbounds={outbounds}
          language={language}
          onSaveBalancer={handleSaveBalancer}
          onDeleteBalancer={handleDeleteBalancer}
        />
      )}

      {activeTab === 'simulator' && (
        <RouteSimulator
          clients={clients}
          language={language}
        />
      )}

      {/* MODALS */}
      {/* Rule Editor Modal */}
      <RuleEditorModal
        isOpen={isRuleEditorOpen}
        onClose={() => setIsRuleEditorOpen(false)}
        onSave={handleSaveRule}
        initialRule={editingRule}
        outbounds={outbounds}
        balancers={balancers}
        servers={servers}
        tunnels={tunnels}
        clients={clients}
        language={language}
      />

      {/* Config Diff & Apply Modal */}
      <ConfigDiffModal
        isOpen={isDiffModalOpen}
        onClose={() => setIsDiffModalOpen(false)}
        diff={diff}
        validation={validation}
        language={language}
        onApply={handleApplyChanges}
        onDiscard={handleDiscardChanges}
      />

      {/* Import / Export Modal */}
      <ImportExportModal
        isOpen={isImportExportOpen}
        onClose={() => setIsImportExportOpen(false)}
        rules={rules}
        language={language}
        onImportComplete={refreshState}
      />

      {/* Presets Modal */}
      <PresetsModal
        isOpen={isPresetsOpen}
        onClose={() => setIsPresetsOpen(false)}
        language={language}
        onApplyPreset={handleApplyPreset}
      />
    </div>
  );
};
