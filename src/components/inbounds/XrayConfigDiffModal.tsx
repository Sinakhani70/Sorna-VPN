import React, { useState } from 'react';
import { XrayConfigDiff } from '../../types/xray';
import { Modal } from '../common/Modal';
import { 
  GitCompare, 
  ArrowRight, 
  Copy, 
  Check, 
  FileText, 
  CheckCircle2, 
  AlertCircle 
} from 'lucide-react';

interface Props {
  diff: XrayConfigDiff;
  isOpen: boolean;
  language: 'en' | 'fa';
  onClose: () => void;
  onApply: () => void;
}

export const XrayConfigDiffModal: React.FC<Props> = ({
  diff,
  isOpen,
  language,
  onClose,
  onApply
}) => {
  const [viewMode, setViewMode] = useState<'visual' | 'json'>('visual');
  const [copied, setCopied] = useState(false);

  const copyJson = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`${language === 'fa' ? 'مقایسه تغییرات کانفیگ:' : 'Config Changes Inspection:'} ${diff.remark}`}
      maxWidth="3xl"
    >
      <div className="space-y-4 text-xs">
        {/* Switcher & Notice */}
        <div className="flex items-center justify-between pb-2 border-b border-white/10">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('visual')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                viewMode === 'visual'
                  ? 'bg-[#3BF282] text-slate-950 font-bold'
                  : 'bg-white/5 text-slate-400 hover:text-white'
              }`}
            >
              {language === 'fa' ? 'خلاصه بصری تغییرات' : 'Visual Field Diff'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('json')}
              className={`px-3 py-1 rounded-lg font-semibold transition-all ${
                viewMode === 'json'
                  ? 'bg-[#3BF282] text-slate-950 font-bold'
                  : 'bg-white/5 text-slate-400 hover:text-white'
              }`}
            >
              {language === 'fa' ? 'تغییرات JSON هسته' : 'Xray Raw JSON Diff'}
            </button>
          </div>

          <span className="text-[11px] font-mono text-[#3BF282] flex items-center gap-1">
            <GitCompare className="w-3.5 h-3.5" />
            <span>{diff.changedFields.length} {language === 'fa' ? 'فیلد تغییر یافته' : 'fields changed'}</span>
          </span>
        </div>

        {/* Visual Diff Table */}
        {viewMode === 'visual' && (
          <div className="space-y-3">
            {diff.changedFields.length === 0 ? (
              <div className="p-6 text-center text-slate-400 bg-black/30 rounded-xl border border-white/5">
                <CheckCircle2 className="w-6 h-6 text-emerald-400 mx-auto mb-2" />
                <p>{language === 'fa' ? 'هیچ تغییری اعمال نشده است.' : 'No modifications detected between current and proposed configuration.'}</p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-xl border border-white/10 bg-black/30">
                <table className="w-full text-left">
                  <thead className="bg-white/5 text-slate-400 font-mono text-[11px] border-b border-white/10">
                    <tr>
                      <th className="p-2.5">Section</th>
                      <th className="p-2.5">Property</th>
                      <th className="p-2.5 text-rose-300">Previous Value</th>
                      <th className="p-2.5 text-emerald-300">New Proposed Value</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono text-[11px]">
                    {diff.changedFields.map((f, i) => (
                      <tr key={i} className="hover:bg-white/5 transition-colors">
                        <td className="p-2.5 text-slate-400">{f.section}</td>
                        <td className="p-2.5 font-bold text-white">{f.label}</td>
                        <td className="p-2.5 text-rose-400 bg-rose-500/5 line-through">
                          {f.oldValue}
                        </td>
                        <td className="p-2.5 text-emerald-400 bg-emerald-500/5 font-semibold">
                          {f.newValue}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* Side-by-side JSON Diff */}
        {viewMode === 'json' && (
          <div className="space-y-2">
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => copyJson(diff.newJson)}
                className="flex items-center gap-1 text-[11px] font-mono text-[#3BF282] hover:underline"
              >
                {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copied ? (language === 'fa' ? 'کپی شد' : 'Copied') : (language === 'fa' ? 'کپی کانفیگ جدید' : 'Copy New JSON')}</span>
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <div className="text-[11px] font-mono text-slate-400 mb-1">Previous Working JSON:</div>
                <pre
                  dir="ltr"
                  className="p-3 rounded-xl bg-black/80 border border-white/10 text-slate-400 font-mono text-[10px] max-h-72 overflow-y-auto"
                >
                  {diff.originalJson}
                </pre>
              </div>
              <div>
                <div className="text-[11px] font-mono text-emerald-400 mb-1">Proposed Update JSON:</div>
                <pre
                  dir="ltr"
                  className="p-3 rounded-xl bg-black/80 border border-emerald-500/30 text-emerald-300 font-mono text-[10px] max-h-72 overflow-y-auto"
                >
                  {diff.newJson}
                </pre>
              </div>
            </div>
          </div>
        )}

        {/* Safety Warning */}
        <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-200 text-xs flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold">{language === 'fa' ? 'پروتکل ایمنی هسته:' : 'Core Safety Contract:'} </span>
            <span>
              {language === 'fa' 
                ? 'اعمال تغییرات باعث بازنشانی پورت لیسنر می‌شود. کلاینت‌های متصل به صورت خودکار ظرف ۳ ثانیه مجدداً متصل خواهند شد.'
                : 'Applying will reload the listener socket. Active connections will seamlessly reconnect within 3 seconds.'}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex justify-end gap-2.5 pt-3 border-t border-white/10">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white font-medium transition-colors"
          >
            {language === 'fa' ? 'انصراف' : 'Close'}
          </button>
          <button
            type="button"
            onClick={() => {
              onApply();
              onClose();
            }}
            className="px-5 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold flex items-center gap-2 transition-colors"
          >
            <Check className="w-3.5 h-3.5 stroke-[3]" />
            <span>{language === 'fa' ? 'تایید و ذخیره تغییرات' : 'Confirm & Save Changes'}</span>
          </button>
        </div>
      </div>
    </Modal>
  );
};
