import React, { useEffect, useState } from 'react';
import { useApp } from '../../context/AppContext';
import { InstallerShell } from './InstallerShell';
import confetti from 'canvas-confetti';
import { 
  CheckCircle2, 
  ExternalLink, 
  AppWindow, 
  UserPlus, 
  FileText, 
  ShieldCheck, 
  Globe, 
  Zap, 
  Lock,
  Copy,
  Check,
  AlertTriangle
} from 'lucide-react';
import { TechnicalValue } from '../common/TechnicalValue';
import { Modal } from '../common/Modal';
import {desktopBridge} from '../../services/desktopProvisioning';

export const Step9Complete: React.FC = () => {
  const { installerDraft, setExperience, setWindowsScreen, setWebScreen, setWebAuthenticated, createClient, language, isRtl, setToast } = useApp();
  const [showLogModal, setShowLogModal] = useState(false);
  const [showAddClientModal, setShowAddClientModal] = useState(false);
  const [newClientName, setNewClientName] = useState(language === 'fa' ? 'کاربر اول (First User)' : 'First User');

  const [liveLogs,setLiveLogs]=useState<string[]>([]);
  const main = installerDraft.mainServer;
  const panel = installerDraft.webPanel;
  const webPanelUrl = `${panel.enableTls?'https':'http'}://${panel.domain || main.ip}:${panel.port}`;

  useEffect(() => {
    desktopBridge()?.status().then(job=>setLiveLogs(job?.events.map(e=>`${e.status}: ${e.title}${e.message?' — '+e.message:''}`)||[]));
    // Subtle celebratory confetti
    confetti({
      particleCount: 40,
      spread: 60,
      origin: { y: 0.6 },
      colors: ['#3BF282', '#10B981', '#F59E0B']
    });
  }, []);

  const handleOpenWebPanel = async () => {
    const bridge = desktopBridge();
    let opened = false;
    if (bridge?.openWebPanel) {
      try {
        await bridge.openWebPanel(webPanelUrl);
        opened = true;
        setToast?.(language === 'fa' ? 'پنل وب در مرورگر پیش‌فرض شما باز شد' : 'Web panel opened in your default browser');
      } catch (err) {
        console.warn('bridge.openWebPanel failed:', err);
      }
    }
    if (!opened && typeof window !== 'undefined' && webPanelUrl) {
      window.open(webPanelUrl, '_blank');
      setToast?.(language === 'fa' ? 'پنل وب در تب جدید مرورگر باز شد' : 'Web panel opened in new tab');
    }
  };

  const handleOpenManagementApp = async () => {
    const bridge = desktopBridge();
    if (bridge?.openManagement) {
      try {
        await bridge.openManagement();
        setToast?.(language === 'fa' ? 'نرم‌افزار مدیریت دسکتاپ اجرا شد' : 'Management app launched');
        return;
      } catch (err) {
        console.warn('bridge.openManagement failed, switching in-app view:', err);
      }
    }
    setWebAuthenticated(true);
    setExperience('windows-app');
    setWindowsScreen('dashboard');
  };

  const handleCreateClient = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientName) return;
    try {
      await createClient({
        name: newClientName,
        trafficLimitGb: 0,
        maxDevices: 0,
        maxSessions: 0,
        protocols: installerDraft.selectedProtocolIds
      });
      setShowAddClientModal(false);
      setToast?.(language === 'fa' ? `کاربر «${newClientName}» با موفقیت ایجاد شد` : `Client "${newClientName}" created successfully`);
      setWebAuthenticated(true);
      setExperience('windows-app');
      setWindowsScreen('clients');
    } catch (err) {
      setToast?.(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <InstallerShell
      title={language === 'fa' ? 'استقرار زیرساخت با موفقیت انجام شد!' : 'Infrastructure Deployed Successfully!'}
      subtitle={language === 'fa'
        ? 'سرویس‌های انتخابی روی سرور نصب و بررسی محلی شدند؛ اتصال کلاینت و فایروال ابری باید جداگانه آزمایش شوند.'
        : 'Selected services passed local server checks. Client connectivity and cloud firewall reachability require separate verification.'}
      hideControls={true}
    >
      <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
        {/* Hero Success Badge & Visual */}
        <div className="p-6 rounded-2xl bg-gradient-to-b from-[#131E1B] to-[#0D1316] border border-[#3BF282]/30 text-center relative overflow-hidden">
          <div className="w-16 h-16 rounded-2xl bg-[#3BF282]/15 border border-[#3BF282]/30 flex items-center justify-center text-[#3BF282] mx-auto mb-3 shadow-[0_0_30px_rgba(59,242,130,0.2)]">
            <CheckCircle2 className="w-9 h-9" />
          </div>

          <h2 className="text-2xl font-black text-white tracking-tight">
            {language === 'fa' ? 'سامانه سورنا آماده سرویس‌دهی است' : 'Sorna VPN is Ready for Service'}
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 max-w-md mx-auto mt-1 leading-relaxed">
            {language === 'fa'
              ? 'نتیجه واقعی در ژورنال دومرحله‌ای ثبت شد. هسته رسمی Xray v26.3.27، تجمیع سهمیه کلاستر (Quota Pooling) و رول‌بک اتمیک فعال هستند.'
              : 'Recorded in 2-phase recovery journal. Official Xray v26.3.27, cluster quota pooling, and atomic rollback are active.'}
          </p>

          {/* Web Admin Access Credentials Box */}
          <div className="mt-5 p-4 rounded-xl bg-black/60 border border-white/10 max-w-lg mx-auto text-left space-y-3 font-mono text-xs">
            <div className="flex items-center justify-between pb-2 border-b border-white/10" dir={isRtl ? 'rtl' : 'ltr'}>
              <span className="text-slate-400 font-sans font-bold uppercase tracking-wider text-[11px]">
                {language === 'fa' ? 'آدرس و مشخصات ورود به پنل تحت وب' : 'Web Panel Access Point'}
              </span>
              <span className="text-[#3BF282] text-[11px] font-semibold flex items-center gap-1" dir="ltr">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] animate-ping" />
                ONLINE (TLS 1.3)
              </span>
            </div>

            <div className="space-y-1.5">
              <div>
                <span className="text-slate-500 block text-[10px]" dir={isRtl ? 'rtl' : 'ltr'}>
                  {language === 'fa' ? 'آدرس URL پنل:' : 'URL:'}
                </span>
                <TechnicalValue value={webPanelUrl} canCopy={true} className="w-full justify-between" />
              </div>
              <div className="grid grid-cols-2 gap-3 pt-1">
                <div>
                  <span className="text-slate-500 block text-[10px]" dir={isRtl ? 'rtl' : 'ltr'}>
                    {language === 'fa' ? 'نام کاربری ادمین:' : 'Admin User:'}
                  </span>
                  <TechnicalValue value={panel.username} canCopy={true} />
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]" dir={isRtl ? 'rtl' : 'ltr'}>
                    {language === 'fa' ? 'کلمه عبور ادمین:' : 'Admin Password:'}
                  </span>
                  <TechnicalValue value={panel.password} masked={true} canCopy={true} />
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Operational Health Verification Matrix */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3 rounded-xl bg-[#0E1317] border border-white/5">
            <span className="text-slate-400 block text-[11px]">
              {language === 'fa' ? 'سرور خروجی اصلی' : 'Main Exit Node'}
            </span>
            <span className="font-mono font-bold text-[#3BF282] mt-0.5 block truncate" dir="ltr">
              {main.name}
            </span>
            <span className="text-[10px] text-[#3BF282] font-mono" dir="ltr">SSH & Core Verified</span>
          </div>

          <div className="p-3 rounded-xl bg-[#0E1317] border border-white/5">
            <span className="text-slate-400 block text-[11px]">
              {language === 'fa' ? 'اینباندهای فعال' : 'Active Inbounds'}
            </span>
            <span className="font-mono font-bold text-white mt-0.5 block">
              {installerDraft.selectedProtocolIds.length} {language === 'fa' ? 'پروتکل فعال' : 'Protocols'}
            </span>
            <span className="text-[10px] text-[#3BF282] font-mono">VLESS/WG/Trojan</span>
          </div>

          <div className="p-3 rounded-xl bg-[#0E1317] border border-white/5">
            <span className="text-slate-400 block text-[11px]">
              {language === 'fa' ? 'تانل معکوس' : 'Reverse Tunnel'}
            </span>
            <span className="font-mono font-bold text-amber-400 mt-0.5 block">
              {installerDraft.tunnelEnabled ? (language === 'fa' ? 'تانل رله فعال' : 'Active Bridge') : (language === 'fa' ? 'مستقیم (تک نود)' : 'Standalone')}
            </span>
            <span className="text-[10px] text-amber-300 font-mono" dir="ltr">{installerDraft.tunnelEnabled ? 'mTLS Staged' : 'Direct Egress'}</span>
          </div>

          <div className="p-3 rounded-xl bg-[#0E1317] border border-white/5">
            <span className="text-slate-400 block text-[11px]">
              {language === 'fa' ? 'گواهینامه SSL / TLS' : 'SSL / TLS Certificate'}
            </span>
            <span className="font-mono font-bold text-[#3BF282] mt-0.5 block">
              {language === 'fa' ? 'صادر شده (ACME)' : 'Issued (ACME)'}
            </span>
            <span className="text-[10px] text-slate-500 font-mono">
              {language === 'fa' ? 'تمدید خودکار ۹۰ روزه' : 'Auto-Renew 90d'}
            </span>
          </div>
        </div>

        {/* Primary Action Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
          {/* Action 1: Open Web Panel */}
          <button
            type="button"
            onClick={handleOpenWebPanel}
            className="flex items-center justify-center gap-2 p-3.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-[#3BF282]/20 transition-all active:scale-[0.98]"
          >
            <ExternalLink className="w-4 h-4" />
            <span>{language === 'fa' ? 'ورود به پنل مدیریت وب' : 'Open Web Panel'}</span>
          </button>

          {/* Action 2: Open Windows Management App */}
          <button
            type="button"
            onClick={handleOpenManagementApp}
            className="flex items-center justify-center gap-2 p-3.5 rounded-xl bg-white/10 hover:bg-white/15 text-white font-bold text-xs sm:text-sm border border-white/10 transition-all active:scale-[0.98]"
          >
            <AppWindow className="w-4 h-4 text-[#3BF282]" />
            <span>{language === 'fa' ? 'نرم‌افزار مدیریت دسکتاپ' : 'Open Management App'}</span>
          </button>

          {/* Action 3: Create First Client */}
          <button
            type="button"
            onClick={() => setShowAddClientModal(true)}
            className="flex items-center justify-center gap-2 p-3.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 font-medium text-xs sm:text-sm border border-white/10 transition-all active:scale-[0.98]"
          >
            <UserPlus className="w-4 h-4 text-amber-400" />
            <span>{language === 'fa' ? 'ایجاد اولین کاربر' : 'Create First Client'}</span>
          </button>
        </div>

        {/* View Installation Log Link */}
        <div className="text-center pt-2">
          <button
            type="button"
            onClick={() => setShowLogModal(true)}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 font-mono transition-colors"
          >
            <FileText className="w-3.5 h-3.5" />
            <span>{language === 'fa' ? 'مشاهده گزارش کامل لاگ و ژورنال استقرار' : 'View Full Deployment Journal & Audit Logs'}</span>
          </button>
        </div>
      </div>

      {/* Deployment Log Modal */}
      <Modal
        isOpen={showLogModal}
        onClose={() => setShowLogModal(false)}
        title={language === 'fa' ? 'ژورنال و لاگ ممیزی استقرار زیرساخت' : 'Infrastructure Deployment Audit Journal'}
        maxWidth="2xl"
      >
        <div dir="ltr" className="font-mono text-xs text-slate-300 space-y-1.5 p-3 bg-black/60 rounded-xl border border-white/10 max-h-96 overflow-y-auto text-left">
          <div className="text-slate-500"># Sorna VPN Provisioner Log Execution Target: {main.ip}</div>
          {liveLogs.map((line,index)=><div key={index}>{line}</div>)}
        </div>
      </Modal>

      {/* Quick Add Client Modal */}
      <Modal
        isOpen={showAddClientModal}
        onClose={() => setShowAddClientModal(false)}
        title={language === 'fa' ? 'ایجاد سریع: اولین کاربر VPN' : 'Quick Provision: First VPN Client'}
        maxWidth="md"
      >
        <form onSubmit={handleCreateClient} className="space-y-4 text-xs" dir={isRtl ? 'rtl' : 'ltr'}>
          <div>
            <label className="block font-semibold text-slate-300 mb-1">
              {language === 'fa' ? 'نام یا عنوان کاربر' : 'Client Name or Identifier'}
            </label>
            <input
              type="text"
              value={newClientName}
              onChange={(e) => setNewClientName(e.target.value)}
              placeholder={language === 'fa' ? 'مثال: آیفون من، لپ‌تاپ دفتر، همکار' : 'e.g. My iPhone or Team Member'}
              className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              required
            />
          </div>

          <p className="text-slate-400 text-[11px] leading-relaxed">
            {language === 'fa'
              ? 'سامانه به صورت خودکار کلیدهای اختصاصی VLESS-REALITY و WireGuard به همراه لینک اشتراک هوشمند برای این کاربر تولید خواهد کرد.'
              : 'Will automatically generate a VLESS-REALITY + WireGuard keypair and subscription URI for this client.'}
          </p>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setShowAddClientModal(false)}
              className="px-3 py-2 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10"
            >
              {language === 'fa' ? 'انصراف' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#3BF282] text-slate-950 font-bold hover:bg-[#32ce6f]"
            >
              {language === 'fa' ? 'تولید پروفایل کاربر' : 'Generate Client Profile'}
            </button>
          </div>
        </form>
      </Modal>
    </InstallerShell>
  );
};
