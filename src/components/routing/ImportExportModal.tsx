import React, { useState } from 'react';
import { Modal } from '../common/Modal';
import { RoutingRule } from '../../types/routing';
import { routingService } from '../../services/routingService';
import { 
  Download, 
  Upload, 
  Copy, 
  Check, 
  FileText, 
  AlertTriangle, 
  CheckCircle2,
  RefreshCw
} from 'lucide-react';

interface ImportExportModalProps {
  isOpen: boolean;
  onClose: () => void;
  rules: RoutingRule[];
  language: 'en' | 'fa';
  onImportComplete: () => void;
}

export const ImportExportModal: React.FC<ImportExportModalProps> = ({
  isOpen,
  onClose,
  rules,
  language,
  onImportComplete
}) => {
  const isFa = language === 'fa';
  const [activeTab, setActiveTab] = useState<'export' | 'import'>('export');

  // Export State
  const [exportJson, setExportJson] = useState(() => routingService.exportRules());
  const [isCopied, setIsCopied] = useState(false);

  // Import State
  const [importJson, setImportJson] = useState('');
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [importResult, setImportResult] = useState<{
    success: boolean;
    importedCount: number;
    message: string;
    issues?: string[];
  } | null>(null);

  const handleCopyExport = () => {
    navigator.clipboard.writeText(exportJson);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  const handleDownloadExport = () => {
    const blob = new Blob([exportJson], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sorna-routing-rules-${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExecuteImport = () => {
    if (!importJson.trim()) return;
    const res = routingService.importRules(importJson, importMode);
    setImportResult(res);
    if (res.success) {
      onImportComplete();
      setTimeout(() => {
        onClose();
      }, 1500);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={isFa ? 'ورود و خروج قوانین مسیریابی (JSON Import / Export)' : 'Routing Rules Import & Export'}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4 text-xs text-slate-300">
        {/* Tab Switcher */}
        <div className="flex items-center rounded-xl bg-black/40 p-1 border border-white/5">
          <button
            type="button"
            onClick={() => setActiveTab('export')}
            className={`flex-1 py-2 rounded-lg font-bold flex items-center justify-center gap-2 transition-all ${
              activeTab === 'export' ? 'bg-[#3BF282] text-slate-950 shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Download className="w-3.5 h-3.5" />
            <span>{isFa ? 'دریافت خروجی (Export JSON)' : 'Export Rules'}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('import')}
            className={`flex-1 py-2 rounded-lg font-bold flex items-center justify-center gap-2 transition-all ${
              activeTab === 'import' ? 'bg-[#3BF282] text-slate-950 shadow' : 'text-slate-400 hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{isFa ? 'واردسازی قوانین (Import JSON)' : 'Import Rules'}</span>
          </button>
        </div>

        {/* TAB 1: EXPORT */}
        {activeTab === 'export' && (
          <div className="space-y-3 animate-fadeIn">
            <div className="flex items-center justify-between">
              <span className="text-slate-400 text-[11px]">
                {isFa 
                  ? `تعداد ${rules.length} قانون فعال و پیش‌نویس آماده استخراج است.`
                  : `${rules.length} rules formatted in Xray JSON schema.`}
              </span>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleCopyExport}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white font-semibold transition-colors"
                >
                  {isCopied ? <Check className="w-3.5 h-3.5 text-[#3BF282]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{isCopied ? (isFa ? 'کپی شد' : 'Copied') : (isFa ? 'کپی متن' : 'Copy')}</span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadExport}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold transition-all shadow-md shadow-[#3BF282]/20"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{isFa ? 'دانلود فایل JSON' : 'Download File'}</span>
                </button>
              </div>
            </div>

            <textarea
              readOnly
              rows={12}
              value={exportJson}
              className="w-full bg-black/60 border border-white/10 rounded-xl p-3 font-mono text-xs text-slate-300 focus:outline-none select-all"
            />
          </div>
        )}

        {/* TAB 2: IMPORT */}
        {activeTab === 'import' && (
          <div className="space-y-3 animate-fadeIn">
            <div className="space-y-2">
              <label className="text-slate-400 block font-medium">
                {isFa ? 'نحوه اعمال قوانین وارد شده:' : 'Import Strategy:'}
              </label>
              <div className="grid grid-cols-2 gap-2.5">
                <label className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  importMode === 'merge' ? 'bg-[#3BF282]/10 border-[#3BF282] text-white' : 'bg-black/40 border-white/5 text-slate-400'
                }`}>
                  <div className="flex items-center gap-2 font-bold text-xs">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'merge'}
                      onChange={() => setImportMode('merge')}
                      className="text-[#3BF282]"
                    />
                    <span>{isFa ? 'ادغام با قوانین فعلی (Merge)' : 'Merge with Existing'}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {isFa ? 'قوانین جدید اضافه شده و قوانین همنام آپدیت می‌شوند.' : 'Appends new rules while preserving existing ones.'}
                  </p>
                </label>

                <label className={`p-3 rounded-xl border cursor-pointer transition-all ${
                  importMode === 'replace' ? 'bg-rose-500/10 border-rose-500 text-white' : 'bg-black/40 border-white/5 text-slate-400'
                }`}>
                  <div className="flex items-center gap-2 font-bold text-xs">
                    <input
                      type="radio"
                      name="importMode"
                      checked={importMode === 'replace'}
                      onChange={() => setImportMode('replace')}
                      className="text-rose-500"
                    />
                    <span>{isFa ? 'جایگزینی کامل (Replace All)' : 'Replace All Rules'}</span>
                  </div>
                  <p className="text-[11px] text-slate-400 mt-1">
                    {isFa ? 'تمامی قوانین فعلی حذف و قوانین جدید جایگزین می‌گردند.' : 'Clears current table and replaces with imported JSON.'}
                  </p>
                </label>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 block font-medium">
                {isFa ? 'محتوای JSON قوانین:' : 'Paste Routing Rules JSON payload:'}
              </label>
              <textarea
                rows={9}
                value={importJson}
                onChange={e => setImportJson(e.target.value)}
                placeholder='[ { "name": "Bypass Example", "action": "DIRECT", "conditions": { "domains": ["geosite:ir"] } } ]'
                className="w-full bg-black/60 border border-white/10 rounded-xl p-3 font-mono text-xs text-white placeholder:text-slate-600 focus:outline-none focus:border-[#3BF282]/50"
              />
            </div>

            {importResult && (
              <div className={`p-3 rounded-xl border text-xs flex items-start gap-2.5 ${
                importResult.success 
                  ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200' 
                  : 'bg-rose-950/30 border-rose-500/40 text-rose-300'
              }`}>
                {importResult.success ? (
                  <CheckCircle2 className="w-4 h-4 text-[#3BF282] shrink-0 mt-0.5" />
                ) : (
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="font-bold">{importResult.message}</div>
                  {importResult.issues && importResult.issues.length > 0 && (
                    <ul className="list-disc list-inside mt-1 text-[11px] space-y-0.5 text-amber-300">
                      {importResult.issues.map((iss, i) => <li key={i}>{iss}</li>)}
                    </ul>
                  )}
                </div>
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 text-xs font-semibold"
              >
                {isFa ? 'انصراف' : 'Cancel'}
              </button>

              <button
                type="button"
                disabled={!importJson.trim()}
                onClick={handleExecuteImport}
                className="flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold shadow-md shadow-[#3BF282]/20 disabled:opacity-40"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>{isFa ? 'واردسازی به مرحله پیش‌نویس' : 'Import & Stage Rules'}</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
};
