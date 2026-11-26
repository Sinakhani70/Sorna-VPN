import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { InstallerShell } from './InstallerShell';
import { Lock, Eye, EyeOff, ShieldCheck, AlertCircle, Info, Check } from 'lucide-react';

export const Step6WebPanelConfig: React.FC = () => {
  const { installerDraft, updateInstallerDraft, setInstallerStep, language, isRtl } = useApp();
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const panel = installerDraft.webPanel;

  // Password strength calculation
  const getPasswordStrength = (pass: string) => {
    if (!pass) return { score: 0, label: language === 'fa' ? 'خالی' : 'Empty', color: 'bg-slate-700' };
    let score = 0;
    if (pass.length >= 8) score++;
    if (pass.length >= 12) score++;
    if (/[A-Z]/.test(pass)) score++;
    if (/[0-9]/.test(pass)) score++;
    if (/[^A-Za-z0-9]/.test(pass)) score++;

    if (score <= 2) return { score: 1, label: language === 'fa' ? 'ضعیف' : 'Weak', color: 'bg-red-500' };
    if (score <= 3) return { score: 2, label: language === 'fa' ? 'متوسط' : 'Moderate', color: 'bg-amber-500' };
    if (score <= 4) return { score: 3, label: language === 'fa' ? 'قوی' : 'Strong', color: 'bg-emerald-400' };
    return { score: 4, label: language === 'fa' ? 'بسیار قوی' : 'Very Strong', color: 'bg-[#3BF282]' };
  };

  const strength = getPasswordStrength(panel.password);
  const isMismatch = panel.confirmPassword && panel.password !== panel.confirmPassword;
  const isPortValid = panel.port > 1024 && panel.port <= 65535;
  const isPortCollision = panel.port === installerDraft.mainServer.sshPort || panel.port === 22 || panel.port === 443;

  const canProceed = 
    panel.username.trim().length >= 3 &&
    panel.password.length >= 12 &&
    !isMismatch &&
    isPortValid &&
    !isPortCollision;

  return (
    <InstallerShell
      title={language === 'fa' ? 'اطلاعات ورود به پنل مدیریت تحت وب (Web Panel)' : 'Web Administration Panel Credentials'}
      subtitle={language === 'fa'
        ? 'مشخصات حساب کاربری مدیر پنل وب را تعیین کنید تا بتوانید وضعیت سرورها، مصرف ترافیک و ساخت کانفیگ کلاینت‌ها را از مرورگر مدیریت نمایید.'
        : 'Configure secure web access to manage your servers, monitor live bandwidth, and issue client configuration profiles from any browser.'}
      nextDisabled={!canProceed}
      onNext={() => setInstallerStep(7)}
    >
      <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
        {/* Important Clarification Banner */}
        <div className="p-3.5 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-start gap-3 text-xs text-slate-300 leading-relaxed">
          <Info className="w-5 h-5 text-sky-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-white">
              {language === 'fa' ? 'توضیح محدوده دسترسی حساب کاربری: ' : 'Credential Scope Clarification: '}
            </span>
            {language === 'fa' ? (
              <>
                نام کاربری و رمز عبوری که در این بخش تنظیم می‌کنید صرفاً جهت ورود به <strong className="text-sky-300">پنل وب سورنا</strong> در مرورگر شماست. این اطلاعات هیچ ارتباطی با رمز SSH لینوکس سرور اصلی ندارد و با کاربران VPN نیز به اشتراک گذاشته نمی‌شود.
              </>
            ) : (
              <>
                The username and password set here are strictly for logging into the <strong className="text-sky-300">Sorna Web Admin Panel</strong> in your browser. They do NOT replace or alter your Linux root SSH password, nor are they shared with your VPN clients.
              </>
            )}
          </div>
        </div>

        {/* Credentials Form */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Username */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              {language === 'fa' ? 'نام کاربری مدیر پنل' : 'Panel Administrator Username'} <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              dir="ltr"
              value={panel.username}
              onChange={(e) => updateInstallerDraft(prev => ({
                ...prev,
                webPanel: { ...prev.webPanel, username: e.target.value }
              }))}
              placeholder="e.g. admin"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
            />
            <span className="text-[11px] text-slate-500 mt-1 block">
              {language === 'fa' ? 'حداقل ۳ کاراکتر' : 'Minimum 3 characters'}
            </span>
          </div>

          {/* Panel Web Port */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              {language === 'fa' ? 'پورت دسترسی امن پنل (HTTPS Port)' : 'Web Panel HTTPS Port'} <span className="text-red-400">*</span>
            </label>
            <input
              type="number"
              dir="ltr"
              value={panel.port}
              onChange={(e) => updateInstallerDraft(prev => ({
                ...prev,
                webPanel: { ...prev.webPanel, port: parseInt(e.target.value) || 2055 }
              }))}
              placeholder="2055"
              className={`w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border text-white text-xs font-mono focus:outline-none text-left ${
                isPortCollision ? 'border-red-500' : 'border-white/10 focus:border-[#3BF282]'
              }`}
            />
            {isPortCollision ? (
              <span className="text-[11px] text-red-400 mt-1 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                {language === 'fa' 
                  ? `تداخل پورت: امکان استفاده از پورت SSH (${installerDraft.mainServer.sshPort}) یا پورت استاندارد VPN (443) وجود ندارد.`
                  : `Port collision: cannot use SSH port (${installerDraft.mainServer.sshPort}) or standard VPN port (443).`}
              </span>
            ) : (
              <span className="text-[11px] text-slate-500 mt-1 block">
                {language === 'fa' ? 'پیشنهادی: 2055 یا 2053 (پورت‌های بالای غیر دسترسی ویژه)' : 'Recommended: 2055 or 2053 (High non-privileged TLS port)'}
              </span>
            )}
          </div>
        </div>

        {/* Password & Confirm */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {/* Password */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              {language === 'fa' ? 'رمز عبور اصلی مدیر پنل (حداقل ۱۲ کاراکتر)' : 'Administrator Master Password (min 12 chars)'} <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                dir="ltr"
                value={panel.password}
                onChange={(e) => updateInstallerDraft(prev => ({
                  ...prev,
                  webPanel: { ...prev.webPanel, password: e.target.value }
                }))}
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none pr-10 text-left"
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className={`absolute ${isRtl ? 'left-3' : 'right-3'} top-2.5 text-slate-400 hover:text-white`}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {/* Password strength bar */}
            <div className="mt-2 flex items-center gap-2">
              <div className="flex-1 h-1.5 bg-black/40 rounded-full overflow-hidden flex gap-1">
                <div className={`h-full flex-1 rounded-full ${strength.score >= 1 ? strength.color : 'bg-transparent'}`} />
                <div className={`h-full flex-1 rounded-full ${strength.score >= 2 ? strength.color : 'bg-transparent'}`} />
                <div className={`h-full flex-1 rounded-full ${strength.score >= 3 ? strength.color : 'bg-transparent'}`} />
                <div className={`h-full flex-1 rounded-full ${strength.score >= 4 ? strength.color : 'bg-transparent'}`} />
              </div>
              <span className="text-[11px] font-mono text-slate-400">{strength.label}</span>
            </div>

            {panel.password && panel.password.length < 12 && (
              <span className="text-[11px] text-amber-400 mt-1.5 flex items-center gap-1">
                <AlertCircle className="w-3 h-3 shrink-0" />
                {language === 'fa' 
                  ? `رمز عبور باید حداقل ۱۲ کاراکتر باشد (وارد شده: ${panel.password.length})` 
                  : `Password must be at least 12 characters (${panel.password.length}/12)`}
              </span>
            )}
          </div>

          {/* Confirm Password */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              {language === 'fa' ? 'تکرار رمز عبور مدیر' : 'Confirm Master Password'} <span className="text-red-400">*</span>
            </label>
            <div className="relative">
              <input
                type={showConfirm ? 'text' : 'password'}
                dir="ltr"
                value={panel.confirmPassword}
                onChange={(e) => updateInstallerDraft(prev => ({
                  ...prev,
                  webPanel: { ...prev.webPanel, confirmPassword: e.target.value }
                }))}
                className={`w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border text-white text-xs font-mono focus:outline-none pr-10 text-left ${
                  isMismatch ? 'border-red-500' : 'border-white/10 focus:border-[#3BF282]'
                }`}
              />
              <button
                type="button"
                onClick={() => setShowConfirm(!showConfirm)}
                className={`absolute ${isRtl ? 'left-3' : 'right-3'} top-2.5 text-slate-400 hover:text-white`}
              >
                {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>

            {isMismatch ? (
              <span className="text-[11px] text-red-400 mt-1 flex items-center gap-1">
                <AlertCircle className="w-3 h-3" />
                {language === 'fa' ? 'رمزهای وارد شده همخوانی ندارند.' : 'Passwords do not match.'}
              </span>
            ) : (
              panel.password && panel.confirmPassword && (
                <span className="text-[11px] text-[#3BF282] mt-1 flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  {language === 'fa' ? 'رمزهای عبور مطابقت دارند' : 'Passwords match'}
                </span>
              )
            )}
          </div>
        </div>

        {/* Security Options */}
        <div className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-white uppercase tracking-wider block">
              {language === 'fa' ? 'تنظیمات امنیتی و دامنه دسترسی به پنل' : 'TLS Security & Domain Access'}
            </span>
            {installerDraft.mainServer.domain && (
              <span className="text-[11px] font-mono text-[#3BF282] px-2 py-0.5 rounded bg-[#3BF282]/10 border border-[#3BF282]/30" dir="ltr">
                https://{installerDraft.mainServer.domain}:{panel.port}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-300">
            <input
              type="checkbox"
              id="enableTlsCheckbox"
              checked={panel.enableTls}
              onChange={(e) => updateInstallerDraft(prev => ({
                ...prev,
                webPanel: { ...prev.webPanel, enableTls: e.target.checked }
              }))}
              className="rounded accent-[#3BF282] w-4 h-4 cursor-pointer"
            />
            <label htmlFor="enableTlsCheckbox" className="cursor-pointer">
              {language === 'fa'
                ? 'صدور و فعال‌سازی خودکار گواهی SSL/TLS هنگام نصب (در صورت عدم انتخاب، به صورت دستی از پنل وب فعال می‌شود)'
                : 'Automatically issue and bind SSL/TLS Certificate during install (if unchecked, obtain manually later)'}
            </label>
          </div>
          {!panel.enableTls && (
            <p role="alert" className="text-[11px] text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded px-2 py-1.5">
              {language === 'fa'
                ? 'هشدار: با غیرفعال بودن TLS، ورود به پنل وب (نام کاربری و رمز عبور) بدون رمزگذاری و روی HTTP ارسال می‌شود. پس از نصب هرچه زودتر TLS را فعال کنید و تا آن زمان از شبکه‌های نامطمئن وارد پنل نشوید.'
                : 'Warning: with TLS off, web panel sign-in (username and password) is sent unencrypted over HTTP. Enable TLS right after installation and avoid signing in from untrusted networks until then.'}
            </p>
          )}
        </div>
      </div>
    </InstallerShell>
  );
};
