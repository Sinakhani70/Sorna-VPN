import React from 'react';
import { Modal } from '../common/Modal';
import { RoutingConfigDiff, RoutingValidationResult } from '../../types/routing';
import { 
  FileCheck, 
  Plus, 
  Trash2, 
  Edit3, 
  AlertTriangle, 
  ShieldCheck, 
  CheckCircle2, 
  X, 
  ArrowRight,
  Cpu
} from 'lucide-react';

interface ConfigDiffModalProps {
  isOpen: boolean;
  onClose: () => void;
  diff: RoutingConfigDiff;
  validation: RoutingValidationResult;
  language: 'en' | 'fa';
  onApply: () => void;
  onDiscard: () => void;
}

export const ConfigDiffModal: React.FC<ConfigDiffModalProps> = ({
  isOpen,
  onClose,
  diff,
  validation,
  language,
  onApply,
  onDiscard
}) => {
  const isFa = language === 'fa';
  const hasErrors = !validation.isValid;

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isFa ? 'بررسی تفاوت و اعمال تغییرات (Review & Apply Diff)' : 'Review Routing Diff & Apply'}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4 text-xs text-slate-300">
        {/* Validation Status Notice */}
        {hasErrors ? (
          <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 flex items-start gap-3">
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5 animate-bounce" />
            <div>
              <div className="font-bold text-sm">
                {isFa ? 'امکان اعمال تغییرات به دلیل وجود خطا وجود ندارد:' : 'Cannot Apply Changes (Validation Errors):'}
              </div>
              <ul className="list-disc list-inside mt-1.5 space-y-1 text-xs">
                {validation.issues.filter(i => i.type === 'error').map((err, idx) => (
                  <li key={idx}>
                    <strong className="text-white">{err.ruleName || 'Rule'}:</strong> {err.message}
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-emerald-950/30 border border-emerald-500/30 text-emerald-300 flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <ShieldCheck className="w-5 h-5 text-[#3BF282]" />
              <div>
                <span className="font-bold text-white block">
                  {isFa ? 'قوانین اعتبارسنجی شده و آماده همگام‌سازی هستند' : 'All Rules Validated & Ready for Core Sync'}
                </span>
                <span className="text-[11px] text-emerald-300/80">
                  {isFa ? 'ساختار Xray Routing بدون تعارض اولویت تایید شد.' : 'No priority collisions or missing outbound references.'}
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full text-[10px] font-mono font-bold bg-[#3BF282]/20 text-[#3BF282]">
              PASS
            </span>
          </div>
        )}

        {/* Change Statistics Summary */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="p-3 rounded-xl bg-emerald-950/20 border border-emerald-500/20 text-center">
            <span className="text-[10px] text-slate-400 block">{isFa ? 'قوانین افزوده' : 'Added Rules'}</span>
            <span className="text-lg font-black text-emerald-400 font-mono">+{diff.addedRules.length}</span>
          </div>

          <div className="p-3 rounded-xl bg-amber-950/20 border border-amber-500/20 text-center">
            <span className="text-[10px] text-slate-400 block">{isFa ? 'قوانین ویرایش‌شده' : 'Modified'}</span>
            <span className="text-lg font-black text-amber-400 font-mono">~{diff.modifiedRules.length}</span>
          </div>

          <div className="p-3 rounded-xl bg-rose-950/20 border border-rose-500/20 text-center">
            <span className="text-[10px] text-slate-400 block">{isFa ? 'قوانین حذفی' : 'Removed'}</span>
            <span className="text-lg font-black text-rose-400 font-mono">-{diff.removedRules.length}</span>
          </div>
        </div>

        {/* Detailed Changes List */}
        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
          {/* Added */}
          {diff.addedRules.map(rule => (
            <div key={rule.id} className="p-2.5 rounded-xl bg-emerald-950/20 border border-emerald-500/30 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Plus className="w-4 h-4 text-emerald-400 shrink-0" />
                <span className="font-bold text-white">{rule.name}</span>
                <span className="text-[10px] font-mono text-emerald-400">({rule.action})</span>
              </div>
              <span className="text-[10px] font-mono text-slate-400">Priority #{rule.priority}</span>
            </div>
          ))}

          {/* Modified */}
          {diff.modifiedRules.map(mod => (
            <div key={mod.ruleId} className="p-2.5 rounded-xl bg-amber-950/20 border border-amber-500/30 space-y-1.5">
              <div className="flex items-center justify-between font-bold text-white">
                <div className="flex items-center gap-2">
                  <Edit3 className="w-4 h-4 text-amber-400" />
                  <span>{mod.ruleName}</span>
                </div>
                <span className="text-[10px] text-amber-300 font-mono">{mod.changes.length} fields modified</span>
              </div>
              <div className="space-y-1 text-[11px] font-mono">
                {mod.changes.map((c, cIdx) => (
                  <div key={cIdx} className="text-slate-400 flex items-center gap-1.5">
                    <span className="text-amber-400 font-semibold">{c.field}:</span>
                    <span className="line-through text-rose-400">{JSON.stringify(c.oldVal)}</span>
                    <ArrowRight className="w-3 h-3 text-slate-500" />
                    <span className="text-emerald-400 font-bold">{JSON.stringify(c.newVal)}</span>
                  </div>
                ))}
              </div>
            </div>
          ))}

          {/* Removed */}
          {diff.removedRules.map(rule => (
            <div key={rule.id} className="p-2.5 rounded-xl bg-rose-950/20 border border-rose-500/30 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Trash2 className="w-4 h-4 text-rose-400 shrink-0" />
                <span className="font-bold text-white line-through">{rule.name}</span>
              </div>
              <span className="text-[10px] font-mono text-rose-400">Deleted</span>
            </div>
          ))}

          {!diff.hasPendingChanges && (
            <div className="p-6 text-center text-slate-500 italic">
              {isFa ? 'هیچ تغییری در مرحله پیش‌نویس ثبت نشده است.' : 'No staged changes to apply.'}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="flex items-center justify-between pt-4 border-t border-white/10">
          <button
            type="button"
            onClick={() => {
              onDiscard();
              onClose();
            }}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold transition-colors"
          >
            {isFa ? 'لغو و بازگشت به قبل' : 'Discard Staged Changes'}
          </button>

          <button
            type="button"
            disabled={hasErrors || !diff.hasPendingChanges}
            onClick={() => {
              onApply();
              onClose();
            }}
            className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20 disabled:opacity-40 disabled:pointer-events-none"
          >
            <Cpu className="w-4 h-4 stroke-[2.5]" />
            <span>{isFa ? 'تأیید و اعمال روی هسته Xray' : 'Apply to Live Xray Core'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
