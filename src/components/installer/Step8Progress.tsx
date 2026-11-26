import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { InstallerShell } from './InstallerShell';
import {desktopBridge,provisionPayload} from '../../services/desktopProvisioning';
import { InstallationTask } from '../../types';
import { 
  CheckCircle2, 
  Loader2, 
  Clock, 
  AlertTriangle, 
  XCircle, 
  Terminal, 
  ChevronDown, 
  ChevronUp, 
  RotateCcw, 
  Download, 
  Copy,
  Server,
  Play,
  RefreshCw
} from 'lucide-react';

export const Step8Progress: React.FC = () => {
  const { setInstallerStep, installerDraft, globalDns, language, isRtl, setToast } = useApp();
  const [tasks, setTasks] = useState<InstallationTask[]>([]);
  const [showLogStream, setShowLogStream] = useState(false);
  const [simulatedFailure, setSimulatedFailure] = useState(false);
  const [errorMessage,setErrorMessage]=useState('');
  const [elapsed,setElapsed]=useState(0);
  useEffect(()=>{
    const bridge=desktopBridge();
    if(!bridge){setSimulatedFailure(true);setErrorMessage('Real provisioning requires the Windows application.');return;}
    let stopped=false;
    const begin=Date.now();
    const refresh=async()=>{
      try{
        const job=await bridge.status();
        if(stopped || !job)return;
        const list=new Map<string,InstallationTask>();
        for(const event of job.events){
          if(event.id==='result')continue;
          const prior=list.get(event.id);
          list.set(event.id,{id:event.id,title:event.title,serverTarget:event.serverTarget,status:event.status,progressPercent:event.status==='completed'?100:0,logLines:[...(prior?.logLines||[]),event.message||`${event.status}: ${event.title}`]});
        }
        setTasks(Array.from(list.values()));
        setElapsed(Math.floor((Date.now()-begin)/1000));
        setSimulatedFailure(job.status==='failed');
        if(job.status==='failed')setErrorMessage(job.events.at(-1)?.message||'Installation failed; inspect the server before retrying.');
        if(job.status==='completed')setInstallerStep(9);
      }catch(error){if(!stopped){setSimulatedFailure(true);setErrorMessage(String(error));}}
    };
    void refresh();
    const timer=setInterval(refresh,1000);
    return ()=>{stopped=true;clearInterval(timer);};
  },[setInstallerStep]);
  const completedCount=tasks.filter(t=>t.status==='completed').length;
  const currentTaskIndex=Math.max(0,tasks.findIndex(t=>t.status==='running'||t.status==='failed'));
  const currentTask=tasks[currentTaskIndex];
  const overallPercent=tasks.length?Math.min(99,Math.round(completedCount/(tasks.length+1)*100)):0;
  const handleRetry=async()=>{
    try{await desktopBridge()?.install(provisionPayload(installerDraft,globalDns));setSimulatedFailure(false);setErrorMessage('');}catch(error){setErrorMessage(String(error));}
  };
  const [resettingLocks, setResettingLocks] = useState(false);
  const handleResetServerLocks = async () => {
    setResettingLocks(true);
    try {
      const bridge = desktopBridge();
      if (!bridge?.resetServerLocks) {
        setToast?.(language === 'fa' ? 'قابلیت ریست نیازمند برنامه دسکتاپ است' : 'Reset feature requires desktop application');
        setResettingLocks(false);
        return;
      }
      setToast?.(language === 'fa' ? 'در حال متوقف کردن پردازه‌ها و پاکسازی قفل‌های سرور...' : 'Stopping daemons and clearing server locks...');
      const res = await bridge.resetServerLocks(installerDraft.mainServer);
      if (res.success) {
        setToast?.(language === 'fa' ? 'پردازه‌های نصاب قبلی متوقف و قفل‌های استقرار سرور با موفقیت ریست شدند.' : 'Previous daemons stopped and server locks reset successfully.');
        setErrorMessage('');
        setSimulatedFailure(false);
      } else {
        setToast?.(res.message || (language === 'fa' ? 'خطا در ریست قفل‌های سرور' : 'Failed to reset server locks'));
      }
    } catch (err) {
      setToast?.(err instanceof Error ? err.message : String(err));
    } finally {
      setResettingLocks(false);
    }
  };
  const handleSimulateFailure=()=>setShowLogStream(true);

  // Persian translations for installation pipeline tasks
  const getTaskTitle = (task: InstallationTask, index: number) => {
    if (language !== 'fa') return task.title;
    const faTitles: Record<string, string> = {
      't1': 'برقراری اتصال امن SSH به سرور اصلی و پینینگ کلید میزبان',
      't2': 'تشخیص سیستم‌عامل و اعتبارسنجی محیط (Ubuntu 22.04 / 24.04 LTS)',
      't3': 'بررسی و نصب وابستگی‌های سیستمی (iptables, nftables, curl, jq, socat, openssl)',
      't4': 'آماده‌سازی سرویس سوپروایزر Sorna Server Agent با ژورنال دومرحله‌ای',
      't5': 'بهینه‌سازی شبکه کرنل لینوکس (BBR + tcp_fastopen)',
      't6': 'پیکربندی هسته اصلی Xray Core (نسخه رسمی v26.3.27)',
      't7': 'تنظیم پورت ورودی VLESS REALITY و تولید کلیدهای X25519',
      't8': 'تنظیم پورت ورودی VLESS WebSocket TLS و استتار مسیر',
      't9': 'پیکربندی Trojan TLS و سرور پوششی فریبنده (Decoy)',
      't10': 'راه‌اندازی ماژول کرنل WireGuard و تولید جفت‌کلیدهای رمزنگاری',
      't11': 'پیکربندی سرور اختصاصی OpenSSH VPN و اعمال محدودیت نشست پروسس',
      't12': 'تنظیم سرویس امن SSH over TLS با Stunnel',
      't13': 'صدور خودکار گواهینامه معتبر SSL/TLS با Let\'s Encrypt (ACME)',
      't14': 'تنظیم قوانین فایروال UFW/nftables و فورواردینگ پکت‌های NAT',
      't15': 'اعمال بانک داده روتینگ تفکیک ترافیک داخلی (GeoSite و GeoIP)',
      't16': 'همگام‌سازی نودهای کلاستر و فعال‌سازی سهمیه مشترک (Quota Pooling)',
      't17': 'استقرار تانل امن mTLS دوطرفه با استیجینگ دومرحله‌ای و رول‌بک اتمیک',
      't18': 'استقرار و راه‌اندازی وب‌پنل مدیریت HTTPS با سشن‌های امن و ژورنال بازیابی'
    };
    return faTitles[task.id] || task.title;
  };

  return (
    <InstallerShell
      title={language === 'fa' ? 'در حال نصب و استقرار زیرساخت' : 'Provisioning Infrastructure'}
      subtitle={language === 'fa'
        ? 'کامپایل خودکار بسته‌ها، تولید کلیدهای رمزنگاری و پیکربندی هسته‌های اجرایی در حال انجام است...'
        : 'Automated package compilation, cryptographic key generation, and daemon configuration in progress...'}
      hideControls={true}
    >
      <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
        {/* Overall Progress Box */}
        <div className="p-5 rounded-2xl bg-[#0D1216] border border-white/10 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-slate-400 uppercase tracking-wider block">
                {language === 'fa' ? 'وضعیت پیشرفت استقرار کلاستر' : 'Overall Deployment Status'}
              </span>
              <div className="text-lg font-bold text-white font-mono flex items-center gap-2 mt-0.5">
                {simulatedFailure ? (
                  <span className="text-red-400 flex items-center gap-1.5">
                    <XCircle className="w-5 h-5" />
                    {language === 'fa' ? 'خطا در اجرای مرحله - متوقف شد' : 'Task Stalled on Error'}
                  </span>
                ) : overallPercent < 100 ? (
                  <span className="text-[#3BF282] flex items-center gap-1.5">
                    <Loader2 className="w-5 h-5 animate-spin" />
                    {language === 'fa' ? 'در حال اجرا:' : 'Executing:'} {currentTask ? getTaskTitle(currentTask, currentTaskIndex) : ''}
                  </span>
                ) : (
                  <span className="text-[#3BF282] flex items-center gap-1.5">
                    <CheckCircle2 className="w-5 h-5" />
                    {language === 'fa' ? 'تمام سرویس‌ها و پورت‌ها با موفقیت مستقر شدند' : 'All Daemons Provisioned Successfully'}
                  </span>
                )}
              </div>
            </div>

            <div className="text-right">
              <span className="text-2xl font-black font-mono text-[#3BF282]" dir="ltr">{overallPercent}%</span>
              <span className="text-[11px] text-slate-400 block font-mono">
                {completedCount} / {tasks.length} {language === 'fa' ? 'عملیات' : 'Tasks'}
              </span>
            </div>
          </div>

          {/* Animated Progress Bar */}
          <div className="w-full h-2.5 bg-black/60 rounded-full overflow-hidden p-0.5 border border-white/5">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                simulatedFailure ? 'bg-red-500' : 'bg-gradient-to-r from-[#3BF282] to-emerald-400'
              }`}
              style={{ width: `${overallPercent}%` }}
            />
          </div>

          {/* Current Operation Target Server */}
          <div className="flex items-center justify-between text-xs text-slate-400 font-mono pt-1">
            <span className="flex items-center gap-1.5">
              <Server className="w-3.5 h-3.5 text-[#3BF282]" />
              {language === 'fa' ? 'سرور هدف:' : 'Target Node:'} <strong className="text-slate-200" dir="ltr">{currentTask?.serverTarget}</strong>
            </span>
            <span dir="ltr">{elapsed}s</span>
          </div>
        </div>

        {/* Task List (Scrollable human-readable checklist) */}
        <div className="rounded-xl border border-white/10 bg-[#0E1317] overflow-hidden">
          <div className="px-4 py-3 bg-black/40 border-b border-white/10 flex items-center justify-between">
            <span className="text-xs font-bold text-slate-300 uppercase tracking-wider">
              {language === 'fa' ? 'مراحل خط لوله استقرار' : 'Deployment Step Pipeline'}
            </span>
            <div className="flex items-center gap-2">
              {/* Test failure simulation button */}
              {!simulatedFailure ? (
                <button
                  type="button"
                  onClick={handleSimulateFailure}
                  className="text-[11px] text-slate-400 hover:text-amber-400 underline"
                >
                  {language === 'fa' ? 'نمایش گزارش واقعی' : 'Show live log'}
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleRetry}
                  className="text-[11px] bg-[#3BF282] text-slate-950 px-2 py-0.5 rounded font-bold"
                >
                  {language === 'fa' ? 'ادامه و تلاش مجدد' : 'Resume / Retry'}
                </button>
              )}
            </div>
          </div>

          <div className="max-h-64 overflow-y-auto divide-y divide-white/5 p-1 font-mono text-xs">
            {tasks.map((task, idx) => {
              return (
                <div
                  key={task.id}
                  className={`p-2.5 flex items-center justify-between rounded-lg transition-colors ${
                    task.status === 'running'
                      ? 'bg-[#3BF282]/10 border border-[#3BF282]/20'
                      : task.status === 'failed'
                      ? 'bg-red-500/10 border border-red-500/20'
                      : 'hover:bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    {task.status === 'completed' && (
                      <CheckCircle2 className="w-4 h-4 text-[#3BF282] shrink-0" />
                    )}
                    {task.status === 'running' && (
                      <Loader2 className="w-4 h-4 text-[#3BF282] animate-spin shrink-0" />
                    )}
                    {task.status === 'waiting' && (
                      <Clock className="w-4 h-4 text-slate-600 shrink-0" />
                    )}
                    {task.status === 'failed' && (
                      <XCircle className="w-4 h-4 text-red-400 shrink-0" />
                    )}

                    <span
                      className={`font-medium ${
                        task.status === 'completed'
                          ? 'text-slate-300'
                          : task.status === 'running'
                          ? 'text-[#3BF282] font-semibold'
                          : task.status === 'failed'
                          ? 'text-red-300 font-bold'
                          : 'text-slate-500'
                      }`}
                    >
                      {idx + 1}. {getTaskTitle(task, idx)}
                    </span>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] shrink-0">
                    <span className="text-slate-400 hidden sm:inline" dir="ltr">{task.serverTarget}</span>
                    {task.duration && (
                      <span className="text-slate-400" dir="ltr">{task.duration}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Expandable Technical Log Stream */}
        <div className="border border-white/10 rounded-xl overflow-hidden bg-black/60">
          <div className="w-full px-4 py-2.5 flex items-center justify-between text-xs text-slate-400 bg-white/[0.02] border-b border-white/5">
            <button
              type="button"
              onClick={() => setShowLogStream(!showLogStream)}
              className="flex items-center gap-2 font-mono hover:text-slate-200 transition-colors"
            >
              <Terminal className="w-4 h-4 text-[#3BF282]" />
              <span>{language === 'fa' ? 'مشاهده لاگ‌های زنده ترمینال و ژورنال لینوکس' : 'Technical Terminal Output & Provisioner Journal'}</span>
              {showLogStream ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={handleResetServerLocks}
              disabled={resettingLocks}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 text-xs font-semibold transition-colors disabled:opacity-50"
              title={language === 'fa' ? 'توقف پردازه‌های قبلی و پاکسازی قفل‌های موقت سرور' : 'Stop previous daemons and clear server locks'}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${resettingLocks ? 'animate-spin text-[#3BF282]' : 'text-[#3BF282]'}`} />
              <span>{resettingLocks ? (language === 'fa' ? 'در حال پاکسازی...' : 'Resetting...') : (language === 'fa' ? 'ریست قفل‌های سرور' : 'Reset Server Locks')}</span>
            </button>
          </div>

          {showLogStream && (
            <div
              dir="ltr"
              className="p-3 bg-black text-slate-300 font-mono text-[11px] leading-relaxed max-h-48 overflow-y-auto space-y-1"
            >
              {tasks.flatMap(t=>t.logLines||[]).map((line,index)=><div key={index}>{line}</div>)}
              {errorMessage && <div className="text-red-400">{errorMessage}</div>}
            </div>
          )}
        </div>

        {/* Failure Recovery Controls (Visible if simulated failure occurs) */}
        {simulatedFailure && (
          <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/25 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="text-red-300">
              <strong className="text-white block font-semibold">
                {language === 'fa' ? 'توقف موقت عملیات:' : 'Deployment Stalled:'}
              </strong>
              {language === 'fa'
                ? errorMessage
                : errorMessage}
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleResetServerLocks}
                disabled={resettingLocks}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 font-bold transition-colors disabled:opacity-50"
                title={language === 'fa' ? 'توقف پردازه‌های قبلی و پاکسازی قفل‌های موقت سرور' : 'Stop previous daemons and clear server locks'}
              >
                <RefreshCw className={`w-3.5 h-3.5 ${resettingLocks ? 'animate-spin' : ''}`} />
                <span>{resettingLocks ? (language === 'fa' ? 'در حال ریست...' : 'Resetting...') : (language === 'fa' ? 'ریست قفل‌های سرور' : 'Reset Server Locks')}</span>
              </button>
              <button
                type="button"
                onClick={handleRetry}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500 hover:bg-red-600 text-white font-bold transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{language === 'fa' ? 'تلاش مجدد' : 'Retry Step'}</span>
              </button>
              <button
                type="button"
                onClick={() => setInstallerStep(7)}
                className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10"
              >
                {language === 'fa' ? 'بازگشت به بازبینی' : 'Back to Review'}
              </button>
            </div>
          </div>
        )}

        {/* Quick jump to complete if operator doesn't want to wait */}
        <div className="text-center pt-1">
          <button
            type="button"
            onClick={() => setShowLogStream(true)}
            className="text-xs text-slate-400 hover:text-[#3BF282] underline transition-colors"
          >
            {language === 'fa' ? 'نمایش گزارش نصب' : 'Show installation log'}
          </button>
        </div>
      </div>
    </InstallerShell>
  );
};
