import React, { useState, useMemo } from 'react';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { getHelpArticles } from '../../data/helpDocs';
import { 
  HelpCircle, 
  BookOpen, 
  ShieldAlert, 
  ChevronRight, 
  ChevronLeft,
  CheckCircle2, 
  AlertTriangle,
  Zap,
  RotateCcw,
  Search,
  Check,
  Globe,
  Radio,
  Sparkles,
  Terminal,
  ExternalLink,
  Laptop,
  Smartphone,
  Server,
  Layers,
  ArrowRight,
  Wifi,
  XCircle
} from 'lucide-react';
import { apiService } from '../../services/apiService';
import { DiagnosticReport, DiagnosticItem } from '../../types';

export const HelpCenterScreen: React.FC = () => {
  const { language, isRtl, setToast } = useApp();
  const [activeTab, setActiveTab] = useState<'guides' | 'troubleshooter'>('guides');
  const [searchQuery, setSearchQuery] = useState('');

  const articles = useMemo(() => getHelpArticles(language), [language]);
  const [selectedDocId, setSelectedDocId] = useState(articles[0]?.id || 'getting-started');

  // Filtered articles
  const filteredArticles = useMemo(() => {
    if (!searchQuery.trim()) return articles;
    const q = searchQuery.toLowerCase();
    return articles.filter(a => 
      a.title.toLowerCase().includes(q) ||
      a.summary.toLowerCase().includes(q) ||
      a.category.toLowerCase().includes(q) ||
      a.tags.some(t => t.toLowerCase().includes(q))
    );
  }, [articles, searchQuery]);

  // Ensure valid selection
  const selectedDoc = articles.find(d => d.id === selectedDocId) || filteredArticles[0] || articles[0];

  // Troubleshooting Wizard State
  const [diagnosing, setDiagnosing] = useState(false);
  const [diagnosticReport, setDiagnosticReport] = useState<DiagnosticReport | null>(null);
  const [diagnosisLog, setDiagnosisLog] = useState<string[]>([]);

  const handleRunDiagnostic = async () => {
    setDiagnosing(true);
    setDiagnosticReport(null);
    setDiagnosisLog([
      isRtl ? 'در حال اجرای آزمون‌های تشخیصی شبکه و سرویس‌ها...' : 'Initiating live network and handshake diagnostics...'
    ]);

    try {
      const report = await apiService.runDiagnostics();
      setDiagnosticReport(report);
      setDiagnosisLog(report.logs && report.logs.length > 0 ? report.logs : [
        isRtl ? 'آزمون‌های تشخیصی به پایان رسید.' : 'Diagnostic probes finished.'
      ]);

      if (report.overallStatus === 'pass') {
        setToast(isRtl ? 'تمام آزمون‌های تشخیصی شبکه با موفقیت انجام شد' : 'Network diagnostics completed successfully');
      } else if (report.overallStatus === 'unavailable') {
        setToast(isRtl ? 'سرور متصل در این نشست یافت نشد (حالت پیش‌نمایش آفلاین)' : 'Diagnostics notice: Live server not connected in this session');
      } else {
        setToast(isRtl ? 'برخی از آزمون‌های تشخیصی شبکه با خطا مواجه شدند' : 'Some diagnostic checks reported warnings or failures');
      }
    } catch (err: any) {
      const msg = err?.message || String(err);
      setDiagnosisLog(prev => [
        ...prev,
        isRtl ? `خطا در ارتباط تشخیصی: ${msg}` : `Diagnostic error: ${msg}`
      ]);
      setToast(isRtl ? 'خطا در اجرای تست تشخیصی' : 'Diagnostic probe failed');
    } finally {
      setDiagnosing(false);
    }
  };

  const handleResetDiagnostic = () => {
    setDiagnosticReport(null);
    setDiagnosisLog([]);
  };

  const tcpItem = diagnosticReport?.items.find(i => i.id === 'tcp-inbound');
  const wgItem = diagnosticReport?.items.find(i => i.id === 'udp-wireguard');
  const sniItem = diagnosticReport?.items.find(i => i.id === 'sni-fallback');
  const dnsItem = diagnosticReport?.items.find(i => i.id === 'dns-resolution');

  const renderBadge = (item?: DiagnosticItem) => {
    if (diagnosing && !item) {
      return (
        <span className="text-sky-400 flex items-center gap-1.5 font-bold font-mono text-[11px] bg-sky-500/10 px-2.5 py-1 rounded border border-sky-500/20">
          <RotateCcw className="w-3.5 h-3.5 animate-spin" />
          <span>{isRtl ? 'در حال تست...' : 'Testing...'}</span>
        </span>
      );
    }
    if (!item || item.status === 'pending') {
      return <span className="text-slate-600 font-mono text-[11px]">{isRtl ? 'در انتظار تست' : 'Pending'}</span>;
    }
    if (item.status === 'pass') {
      return (
        <span className="text-[#3BF282] flex items-center gap-1.5 font-bold font-mono text-[11px] bg-[#3BF282]/10 px-2.5 py-1 rounded border border-[#3BF282]/20">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>{isRtl ? `موفق (${item.latencyMs !== undefined ? item.latencyMs + ' میلی‌ثانیه' : 'تأیید شد'})` : `PASS (${item.latencyMs !== undefined ? item.latencyMs + 'ms' : 'Verified'})`}</span>
        </span>
      );
    }
    if (item.status === 'fail') {
      return (
        <span className="text-rose-400 flex items-center gap-1.5 font-bold font-mono text-[11px] bg-rose-500/10 px-2.5 py-1 rounded border border-rose-500/20" title={item.explanation}>
          <XCircle className="w-3.5 h-3.5" />
          <span>{isRtl ? 'ناموفق' : 'FAIL'}</span>
        </span>
      );
    }
    return (
      <span className="text-amber-400 flex items-center gap-1.5 font-bold font-mono text-[11px] bg-amber-500/10 px-2.5 py-1 rounded border border-amber-500/20" title={item.explanation}>
        <AlertTriangle className="w-3.5 h-3.5" />
        <span>{isRtl ? 'غیرقابل دسترس' : 'UNAVAILABLE'}</span>
      </span>
    );
  };

  return (
    <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-[#3BF282]/15 border border-[#3BF282]/30 flex items-center justify-center text-[#3BF282] shadow-[0_0_15px_rgba(59,242,130,0.2)]">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                {isRtl ? 'مرکز راهنما، آموزش و عیب‌یابی شبکه' : 'Help Center & Diagnostic Toolkit'}
              </h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {isRtl 
                  ? 'مستندات جامع راه‌اندازی، روش‌های عبور از فیلترینگ، اتصال کلاینت‌ها و ابزار پایش آنلاین'
                  : 'Client configuration tutorials, DPI censorship evasion playbooks, and automated connectivity testing.'
                }
              </p>
            </div>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex bg-black/50 p-1 rounded-xl border border-white/10 text-xs">
          <button
            type="button"
            onClick={() => setActiveTab('guides')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all ${
              activeTab === 'guides' 
                ? 'bg-[#3BF282] text-slate-950 font-bold shadow-md' 
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>{isRtl ? 'راهنماها و مقالات' : 'Connection Guides'}</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('troubleshooter')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg transition-all ${
              activeTab === 'troubleshooter' 
                ? 'bg-amber-400 text-slate-950 font-bold shadow-md' 
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>{isRtl ? 'ویزارد عیب‌یابی DPI' : 'DPI Diagnostics Wizard'}</span>
          </button>
        </div>
      </div>

      {activeTab === 'guides' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Docs Sidebar (4 cols) */}
          <div className="lg:col-span-4 space-y-3">
            {/* Search Input */}
            <div className="relative">
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={isRtl ? 'جستجو در مقالات و راهنماها...' : 'Search documentation...'}
                className={`w-full py-2.5 rounded-xl bg-[#0E1317] border border-white/10 text-xs text-white placeholder:text-slate-500 focus:border-[#3BF282] focus:outline-none transition-colors ${
                  isRtl ? 'pr-9 pl-3' : 'pl-9 pr-3'
                }`}
              />
              <Search className={`w-4 h-4 text-slate-400 absolute top-3 ${isRtl ? 'right-3' : 'left-3'}`} />
            </div>

            {/* List of articles */}
            <div className="space-y-1.5 max-h-[calc(100vh-280px)] overflow-y-auto pr-0.5 scrollbar-thin">
              {filteredArticles.length === 0 ? (
                <div className="p-6 text-center rounded-xl bg-white/[0.02] border border-white/5 text-slate-500 text-xs">
                  {isRtl ? 'مقاله‌ای مطابق با عبارت جستجو یافت نشد.' : 'No articles found matching your query.'}
                </div>
              ) : (
                filteredArticles.map(doc => {
                  const isActive = doc.id === selectedDoc?.id;
                  return (
                    <button
                      key={doc.id}
                      onClick={() => setSelectedDocId(doc.id)}
                      className={`w-full text-start p-3 rounded-xl border transition-all flex items-center justify-between group ${
                        isActive
                          ? 'bg-[#3BF282]/15 border-[#3BF282]/40 text-white font-bold shadow-[0_0_15px_rgba(59,242,130,0.1)]'
                          : 'bg-[#0E1317] border-white/5 text-slate-400 hover:text-slate-200 hover:bg-white/[0.04]'
                      }`}
                    >
                      <div className="flex items-start gap-2.5 min-w-0">
                        <div className={`p-1 rounded-lg shrink-0 mt-0.5 ${
                          isActive ? 'bg-[#3BF282]/20 text-[#3BF282]' : 'bg-white/5 text-slate-500'
                        }`}>
                          <BookOpen className="w-3.5 h-3.5" />
                        </div>
                        <div className="min-w-0">
                          <span className="text-[10px] text-slate-500 block truncate font-medium">
                            {doc.category}
                          </span>
                          <span className="text-xs truncate block leading-snug">
                            {doc.title}
                          </span>
                        </div>
                      </div>

                      {isRtl ? (
                        <ChevronLeft className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                          isActive ? 'text-[#3BF282]' : 'opacity-40 group-hover:opacity-100'
                        }`} />
                      ) : (
                        <ChevronRight className={`w-3.5 h-3.5 shrink-0 transition-transform ${
                          isActive ? 'text-[#3BF282]' : 'opacity-40 group-hover:opacity-100'
                        }`} />
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {/* Quick Links Card */}
            <div className="p-3.5 rounded-xl bg-[#0E1317] border border-white/5 space-y-2 text-xs">
              <div className="font-semibold text-white flex items-center gap-1.5 text-[11px]">
                <Zap className="w-3.5 h-3.5 text-amber-400" />
                <span>{isRtl ? 'راهنمای سریع اپراتورها' : 'Quick Carrier Tips'}</span>
              </div>
              <p className="text-[11px] text-slate-400 leading-relaxed">
                {isRtl 
                  ? 'در اپراتورهای همراه اول و ایرانسل، استفاده از پروتکل VLESS REALITY با پورت ۴۴۳ بیشترین پایداری را فراهم می‌کند.'
                  : 'For restricted ISPs, VLESS REALITY on port 443 provides maximum stability against active probing.'
                }
              </p>
            </div>
          </div>

          {/* Doc Content View (8 cols) */}
          <div className="lg:col-span-8">
            {selectedDoc ? (
              <GlassCard className="p-6 space-y-5">
                {/* Article Header */}
                <div className="border-b border-white/10 pb-4">
                  <div className="flex items-center gap-2">
                    <span className="text-[10px] uppercase font-mono font-bold text-[#3BF282] px-2 py-0.5 rounded bg-[#3BF282]/10 border border-[#3BF282]/20">
                      {selectedDoc.category}
                    </span>
                  </div>
                  <h2 className="text-lg sm:text-xl font-bold text-white mt-2 leading-tight">
                    {selectedDoc.title}
                  </h2>
                  <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
                    {selectedDoc.summary}
                  </p>
                </div>

                {/* Article Content Paragraphs */}
                <div className="text-xs text-slate-300 leading-relaxed space-y-3.5">
                  {selectedDoc.content.map((p, idx) => (
                    <div 
                      key={idx} 
                      className="p-3.5 rounded-xl bg-black/30 border border-white/5 flex items-start gap-3"
                    >
                      <span className="w-5 h-5 rounded-full bg-white/5 text-[#3BF282] font-mono text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 border border-white/5">
                        {idx + 1}
                      </span>
                      <p className="flex-1 leading-relaxed text-slate-200">
                        {p}
                      </p>
                    </div>
                  ))}
                </div>

                {/* Tags */}
                <div className="flex flex-wrap items-center gap-1.5 pt-4 border-t border-white/5">
                  <span className="text-[10px] text-slate-500 font-medium">
                    {isRtl ? 'برچسب‌ها:' : 'Tags:'}
                  </span>
                  {selectedDoc.tags.map(tag => (
                    <span 
                      key={tag} 
                      className="text-[10px] px-2.5 py-1 rounded-lg bg-white/5 text-slate-300 font-mono border border-white/5 hover:border-[#3BF282]/30 transition-colors"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              </GlassCard>
            ) : null}
          </div>
        </div>
      ) : (
        /* DPI & Connection Diagnostics Wizard */
        <div className="max-w-3xl mx-auto space-y-5">
          <GlassCard className="p-6 space-y-5">
            <div className="border-b border-white/10 pb-4">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <ShieldAlert className="w-5 h-5 text-amber-400" />
                  <span>
                    {isRtl 
                      ? 'آزمایشگر عمیق بسته‌ها (DPI) و سنجش اختلالات ارتباطی'
                      : 'Deep Packet Inspection (DPI) & Handshake Diagnostics'
                    }
                  </span>
                </h2>
                {diagnosticReport && (
                  <button
                    type="button"
                    onClick={handleResetDiagnostic}
                    className="text-xs text-slate-400 hover:text-white flex items-center gap-1 transition-colors"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{isRtl ? 'ریست نتایج' : 'Reset'}</span>
                  </button>
                )}
              </div>
              <p className="text-xs text-slate-400 mt-1 leading-relaxed">
                {isRtl 
                  ? 'سنجش زنده و واقعی سلامت هندشیک TCP پورت ۴۴۳، سوکت وایرگارد، استتار SNI دامنه‌ها و تفکیک نام دامنه.'
                  : 'Bounded, honest diagnostic probes testing live TCP handshakes, WireGuard UDP sockets, SNI camouflage, and DNS resolution.'
                }
              </p>
            </div>

            {/* Checklist of checkpoints */}
            <div className="p-4 rounded-xl bg-black/50 border border-white/5 space-y-3.5 text-xs">
              {/* Checkpoint 1: TCP Handshake */}
              <div className="flex flex-col p-2.5 rounded-lg bg-white/[0.02] border border-white/5 gap-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Wifi className="w-4 h-4 text-[#3BF282]" />
                    <div>
                      <span className="font-semibold text-white block">
                        {isRtl ? '۱. بررسی هندشیک پورت ۴۴۳ TCP (پروتکل REALITY)' : '1. Port 443 TCP Handshake (REALITY)'}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">TCP Handshake SYN/ACK Test</span>
                    </div>
                  </div>
                  <div>
                    {renderBadge(tcpItem)}
                  </div>
                </div>
                {tcpItem?.explanation && (
                  <span className="text-[10px] text-slate-400 font-mono px-1">
                    {tcpItem.explanation}
                  </span>
                )}
              </div>

              {/* Checkpoint 2: WireGuard UDP */}
              <div className="flex flex-col p-2.5 rounded-lg bg-white/[0.02] border border-white/5 gap-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Radio className="w-4 h-4 text-sky-400" />
                    <div>
                      <span className="font-semibold text-white block">
                        {isRtl ? '۲. بررسی رفت‌وبرگشت پکت‌های UDP پروتکل WireGuard' : '2. WireGuard UDP Port 51820 Roundtrip'}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">Port 51820 UDP Keepalive</span>
                    </div>
                  </div>
                  <div>
                    {renderBadge(wgItem)}
                  </div>
                </div>
                {wgItem?.explanation && (
                  <span className="text-[10px] text-slate-400 font-mono px-1">
                    {wgItem.explanation}
                  </span>
                )}
              </div>

              {/* Checkpoint 3: SNI Fallback */}
              <div className="flex flex-col p-2.5 rounded-lg bg-white/[0.02] border border-white/5 gap-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Globe className="w-4 h-4 text-emerald-400" />
                    <div>
                      <span className="font-semibold text-white block">
                        {isRtl ? '۳. سنجش استتار دامنه کمکی (SNI Fallback / Anti-Probing)' : '3. SNI Fallback Camouflage (Anti-Probing)'}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">Anti-Probing & TLS Emulation</span>
                    </div>
                  </div>
                  <div>
                    {renderBadge(sniItem)}
                  </div>
                </div>
                {sniItem?.explanation && (
                  <span className="text-[10px] text-slate-400 font-mono px-1">
                    {sniItem.explanation}
                  </span>
                )}
              </div>

              {/* Checkpoint 4: DNS Resolution */}
              <div className="flex flex-col p-2.5 rounded-lg bg-white/[0.02] border border-white/5 gap-1.5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <Zap className="w-4 h-4 text-cyan-400" />
                    <div>
                      <span className="font-semibold text-white block">
                        {isRtl ? '۴. بررسی تفکیک نام دامنه (DNS Resolution)' : '4. DNS Resolution Check'}
                      </span>
                      <span className="text-[10px] text-slate-500 font-mono">System Resolver & Query Verification</span>
                    </div>
                  </div>
                  <div>
                    {renderBadge(dnsItem)}
                  </div>
                </div>
                {dnsItem?.explanation && (
                  <span className="text-[10px] text-slate-400 font-mono px-1">
                    {dnsItem.explanation}
                  </span>
                )}
              </div>
            </div>

            {/* Live Terminal Output Log */}
            {diagnosisLog.length > 0 && (
              <div className="p-3.5 rounded-xl bg-black/70 border border-white/10 font-mono text-[11px] space-y-1.5">
                <div className="text-[10px] text-slate-500 flex items-center gap-1 border-b border-white/5 pb-1">
                  <Terminal className="w-3 h-3 text-[#3BF282]" />
                  <span>{isRtl ? 'لاگ اجرای تست تشخیصی' : 'Diagnostics Execution Output'}</span>
                </div>
                {diagnosisLog.map((log, i) => (
                  <div key={i} className="text-slate-300 flex items-start gap-2">
                    <span className="text-[#3BF282] shrink-0">{'>'}</span>
                    <span>{log}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Action buttons */}
            <div className="flex items-center justify-between pt-2">
              <span className="text-[11px] text-slate-500">
                {isRtl ? 'پایش روی تمامی اینباندهای فعال انجام می‌شود' : 'Probes executed against all configured inbounds'}
              </span>

              <button
                type="button"
                onClick={handleRunDiagnostic}
                disabled={diagnosing}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs shadow-lg shadow-[#3BF282]/20 transition-all active:scale-[0.98] disabled:opacity-50"
              >
                <RotateCcw className={`w-3.5 h-3.5 ${diagnosing ? 'animate-spin' : ''}`} />
                <span>
                  {diagnosing 
                    ? (isRtl ? 'در حال پایش شبکه و تست سرورها...' : 'Probing ISP Network...') 
                    : (isRtl ? 'اجرای تست تشخیصی خودکار' : 'Run Automated Diagnostics')
                  }
                </span>
              </button>
            </div>
          </GlassCard>
        </div>
      )}
    </div>
  );
};
