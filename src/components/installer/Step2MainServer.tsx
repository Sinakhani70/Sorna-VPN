import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { InstallerShell } from './InstallerShell';
import { desktopBridge } from '../../services/desktopProvisioning';
import { apiService } from '../../services/apiService';
import { Server, Key, Lock, AlertCircle, CheckCircle2, Loader2, Info, Globe, Sparkles, RefreshCw, Copy, Check, ShieldCheck, ChevronDown, ChevronUp } from 'lucide-react';
import { TechnicalValue } from '../common/TechnicalValue';
import { copyToClipboard } from '../../utils/clipboard';
import { ManagedDomainWorkflowState, ManagedDomainError, AcmeChallengeType } from '../../types/managedDomain';

export const Step2MainServer: React.FC = () => {
  const { installerDraft, updateInstallerDraft, setInstallerStep, createManagedDomain, language, isRtl } = useApp();
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<string | null>(null);

  // Free Domain Generator State in Installer
  const [showDomainDrawer, setShowDomainDrawer] = useState(false);
  const [domainWorkflowState, setDomainWorkflowState] = useState<ManagedDomainWorkflowState>('IDLE');
  const [domainLogs, setDomainLogs] = useState<string[]>([]);
  const [acquiredDomain, setAcquiredDomain] = useState<string>(installerDraft.mainServer.domain || '');
  const [domainError, setDomainError] = useState<ManagedDomainError | null>(null);
  const [challengeType, setChallengeType] = useState<AcmeChallengeType>('HTTP-01');
  const [copiedDomain, setCopiedDomain] = useState(false);
  const [enableFreeDomain, setEnableFreeDomain] = useState<boolean>(Boolean(installerDraft.mainServer.domain));
  const [freeDomainProvider, setFreeDomainProvider] = useState<'a-i.sh' | 'nip.io' | 'traefik.me'>(
    (installerDraft.mainServer.provider && installerDraft.mainServer.provider !== 'sslip.io' ? installerDraft.mainServer.provider : 'a-i.sh') as any
  );

  const main = installerDraft.mainServer;

  const isManagedOrPlaceholderDomain = (d?: string) =>
    !d ||
    d === 'vpn.mydomain.com' ||
    d.endsWith('.a-i.sh') ||
    d.endsWith('.nip.io') ||
    d.endsWith('.traefik.me') ||
    d.endsWith('.sslip.io');

  const handleSelectProvider = (prov: 'a-i.sh' | 'nip.io' | 'traefik.me') => {
    setFreeDomainProvider(prov);
    const ip = main.ip.trim();
    const dashed = ip.replaceAll('.', '-');
    const newDomain = ip ? `sorna-${dashed}.${prov}` : '';
    if (newDomain) {
      setAcquiredDomain(newDomain);
    }
    updateInstallerDraft(prev => ({
      ...prev,
      mainServer: {
        ...prev.mainServer,
        provider: prov,
        ...(newDomain ? { domain: newDomain } : {})
      },
      ...(newDomain ? { webPanel: { ...prev.webPanel, domain: isManagedOrPlaceholderDomain(prev.webPanel.domain) ? newDomain : prev.webPanel.domain } } : {})
    }));
  };

  const handleTestConnection = async () => {
    setTesting(true);
    setTestResult(null);
    const bridge=desktopBridge();
    if(bridge && enableFreeDomain){
      try{
        const payload = { ip: main.ip.trim(), provider: freeDomainProvider };
        const domain=await bridge.freeDomain(payload);
        setAcquiredDomain(domain.hostname);
        updateInstallerDraft(prev=>({...prev,mainServer:{...prev.mainServer,domain:domain.hostname,provider:freeDomainProvider},webPanel:{...prev.webPanel,domain:isManagedOrPlaceholderDomain(prev.webPanel.domain)?domain.hostname:prev.webPanel.domain}}));
      }catch(error){
        setTesting(false);
        setTestResult(error instanceof Error?error.message:'Domain verification failed');
        return;
      }
    }
    updateInstallerDraft(prev => ({
      ...prev,
      mainServer: { ...prev.mainServer, testStatus: 'testing' }
    }));

    const res = await apiService.testSSHConnection(main.ip, main.sshPort, main.sshUsername, main.authMethod, { ...main, provider: freeDomainProvider }, true);
    setTesting(false);

    if (res.success) {
      updateInstallerDraft(prev => ({
        ...prev,
        mainServer: { ...prev.mainServer, connectionTested: true, testStatus: 'connected' }
      }));
      setTestResult(
        language === 'fa' 
          ? `اتصال تایید شد: ${res.osInfo} (پینگ: ${res.latencyMs} میلی‌ثانیه)`
          : `Connection verified: ${res.osInfo} (Ping: ${res.latencyMs}ms)`
      );
    } else {
      updateInstallerDraft(prev => ({
        ...prev,
        mainServer: { ...prev.mainServer, connectionTested: false, testStatus: res.status as any }
      }));
      setTestResult(res.errorMessage || (language === 'fa' ? 'برقراری اتصال ناموفق بود.' : 'Connection failed.'));
    }
  };

  const handleAcquireFreeDomain = async () => {
    if (!main.ip) return;
    setDomainWorkflowState('GENERATING_HOSTNAME');
    setDomainError(null);
    setDomainLogs([]);

    const addLog = (state: ManagedDomainWorkflowState, log: string) => {
      const time = new Date().toTimeString().split(' ')[0];
      setDomainLogs(prev => [...prev, `[${time}] ${log}`]);
      setDomainWorkflowState(state);
    };

    try {
      const bridge = desktopBridge();
      const payload = { ip: main.ip.trim(), provider: freeDomainProvider };

      if (bridge) {
        addLog('GENERATING_HOSTNAME', language === 'fa' ? `در حال استعلام و اختصاص دامنه ${freeDomainProvider}...` : `Connecting & verifying DNS via ${freeDomainProvider}...`);
        const dom = await bridge.freeDomain(payload);
        setAcquiredDomain(dom.hostname);
        addLog('DNS_VERIFIED', language === 'fa' ? `دامنه ${dom.hostname} با موفقیت به آی‌پی متصل و DNS تأیید شد.` : `DNS verified for ${dom.hostname}; TLS will be issued during install.`);
        updateInstallerDraft(prev => ({
          ...prev,
          mainServer: { ...prev.mainServer, domain: dom.hostname, provider: freeDomainProvider },
          webPanel: { ...prev.webPanel, domain: dom.hostname }
        }));
        return;
      }

      // Browser fallback (dev mode without bridge):
      const dashed = main.ip.trim().replaceAll('.', '-');
      let dom = `sorna-${dashed}.a-i.sh`;
      if (freeDomainProvider === 'nip.io') {
        dom = `sorna-${dashed}.nip.io`;
      } else if (freeDomainProvider === 'traefik.me') {
        dom = `sorna-${dashed}.traefik.me`;
      } else if (freeDomainProvider === 'a-i.sh') {
        dom = `sorna-${dashed}.a-i.sh`;
      }
      setAcquiredDomain(dom);
      setDomainWorkflowState('ACTIVE');
      addLog('DNS_VERIFIED', `${freeDomainProvider}: ${dom}`);
      updateInstallerDraft(prev => ({
        ...prev,
        mainServer: { ...prev.mainServer, domain: dom, provider: freeDomainProvider },
        webPanel: { ...prev.webPanel, domain: dom }
      }));
    } catch (err: any) {
      const errorObj: ManagedDomainError = {
        state: 'ACME_FAILED',
        humanReason: 'Domain allocation or DNS update failed.',
        humanReasonFa: 'تخصیص یا اعتبارسنجی دامنه با خطا مواجه شد.',
        technicalDetails: String(err?.message || err),
        timestamp: new Date().toISOString()
      };
      setDomainError(errorObj);
      setDomainWorkflowState(errorObj.state);
    }
  };

  const isConnected = main.testStatus === 'connected';

  return (
    <InstallerShell
      title={language === 'fa' ? 'پیکربندی سرور اصلی (خارج)' : 'Configure Main Exit Server'}
      subtitle={language === 'fa' 
        ? 'مشخصات سرور اوبونتو (22.04/24.04) را وارد کنید؛ پینینگ کلید میزبان SSH و بررسی سازگاری هسته کنترل‌پلین به‌صورت خودکار انجام می‌شود.'
        : 'Connect the primary Ubuntu (22.04/24.04) VPS; SSH host key pinning and control plane compatibility pre-flights run automatically.'}
      nextDisabled={!main.ip || main.testStatus === 'testing'}
      onNext={() => setInstallerStep(3)}
    >
      <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
        {/* Important Distinction Banner: Management SSH Port vs VPN ports */}
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3 text-xs text-slate-300 leading-relaxed">
          <Info className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <span className="font-bold text-white">
              {language === 'fa' ? 'نکته مهم معماری شبکه: ' : 'Network Architecture Note: '}
            </span>
            {language === 'fa' ? (
              <>
                پورت <strong className="text-amber-300 font-mono">SSH مدیریتی (مثلاً ۲۲)</strong> منحصراً توسط سورنا برای نصب بسته‌ها و راه‌اندازی هسته لینوکس استفاده می‌شود. پورت‌های سرویس VPN کلاینت‌ها (مانند ۴۴۳، ۸۴۴۳، ۵۱۸۲۰) در مرحله ۵ پیکربندی می‌شوند و کاملاً مستقل عمل می‌کنند.
              </>
            ) : (
              <>
                The <strong className="text-amber-300">Management SSH Port (e.g. 22)</strong> configured below is used exclusively by Sorna Provisioner to install system packages and agents. VPN client service ports (e.g. 443, 8443, 51820) will be configured in Step 5 and will run independently.
              </>
            )}
          </div>
        </div>

        {/* Server Details Grid */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Server Friendly Name */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              {language === 'fa' ? 'نام توصیفی سرور' : 'Server Descriptive Name'}
            </label>
            <input
              type="text"
              value={main.name}
              onChange={(e) => updateInstallerDraft(prev => ({
                ...prev,
                mainServer: { ...prev.mainServer, name: e.target.value }
              }))}
              placeholder={language === 'fa' ? 'مثال: آلمان-فرانکفورت-اصلی' : 'e.g. Germany-Frankfurt-Primary'}
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none"
            />
          </div>

          {/* IP Address or Hostname */}
          <div>
            <label className="block text-xs font-semibold text-slate-300 mb-1.5">
              {language === 'fa' ? 'آدرس آی‌پی عمومی سرور' : 'Public IPv4 / IPv6 Address'} <span className="text-red-400">*</span>
            </label>
            <input
              type="text"
              dir="ltr"
              value={main.ip}
              onChange={(e) => {
                const val = e.target.value;
                const dashed = val.trim().replaceAll('.', '-');
                const autoDomain = (enableFreeDomain && val.trim().split('.').length === 4)
                  ? `sorna-${dashed}.${freeDomainProvider}`
                  : undefined;
                updateInstallerDraft(prev => ({
                  ...prev,
                  mainServer: {
                    ...prev.mainServer,
                    ip: val,
                    testStatus: 'idle',
                    connectionTested: false,
                    provider: freeDomainProvider,
                    ...(autoDomain ? { domain: autoDomain } : {})
                  },
                  ...(autoDomain ? { webPanel: { ...prev.webPanel, domain: isManagedOrPlaceholderDomain(prev.webPanel.domain) ? autoDomain : prev.webPanel.domain } } : {})
                }));
                if (autoDomain) setAcquiredDomain(autoDomain);
              }}
              placeholder="185.194.218.42"
              className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
            />
          </div>
        </div>

        {/* FREE MANAGED DOMAIN PROVISIONER CARD FOR IP */}
        <div className="p-4 rounded-xl bg-gradient-to-b from-[#0E171D] to-[#0A1014] border border-sky-500/30 space-y-3.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/10">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-lg bg-sky-500/15 border border-sky-500/30 flex items-center justify-center text-sky-400">
                <Globe className="w-4 h-4" />
              </div>
              <div>
                <div className="text-xs font-bold text-white flex items-center gap-2">
                  <span>{language === 'fa' ? `دریافت زیردامنه رایگان برای آی‌پی (${freeDomainProvider})` : `Free Dedicated Domain Allocation for Server IP (${freeDomainProvider})`}</span>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30">
                    {language === 'fa' ? 'رایگان / TLS دستی' : 'FREE / MANUAL TLS'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-400">
                  {language === 'fa' 
                    ? `زیردامنه رایگان ${freeDomainProvider}؛ دریافت گواهی TLS به صورت دستی پس از نصب از بخش گواهینامه‌ها انجام می‌شود.`
                    : `Free ${freeDomainProvider} hostname; TLS certificate is obtained manually after installation from the Certificates panel.`}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setShowDomainDrawer(!showDomainDrawer)}
              className="text-xs text-sky-400 hover:text-sky-300 flex items-center gap-1 font-semibold self-start sm:self-auto"
            >
              <span>{showDomainDrawer ? (language === 'fa' ? 'بستن تنظیمات' : 'Hide Details') : (language === 'fa' ? 'تنظیمات پیشرفته' : 'Advanced')}</span>
              {showDomainDrawer ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            </button>
          </div>

          {/* Free Domain Allocation Mode Toggle */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-black/40 border border-white/5">
            <div className="flex items-center gap-2.5">
              <input
                type="checkbox"
                id="enableFreeDomainToggle"
                checked={enableFreeDomain}
                onChange={(e) => {
                  const val = e.target.checked;
                  setEnableFreeDomain(val);
                  if (!val) {
                    setAcquiredDomain('');
                    updateInstallerDraft(prev => ({
                      ...prev,
                      mainServer: { ...prev.mainServer, domain: '' },
                      webPanel: { ...prev.webPanel, domain: '' }
                    }));
                  }
                }}
                className="rounded accent-sky-400 w-4 h-4 cursor-pointer"
              />
              <label htmlFor="enableFreeDomainToggle" className="cursor-pointer text-xs font-semibold text-slate-200">
                {language === 'fa' ? 'تخصیص خودکار دامنه رایگان (Free Managed Domain)' : 'Auto-allocate Free Domain for IP'}
              </label>
            </div>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-semibold ${enableFreeDomain ? 'bg-sky-500/15 text-sky-300 border border-sky-500/30' : 'bg-white/5 text-slate-400'}`}>
              {enableFreeDomain ? (language === 'fa' ? 'فعال (خودکار)' : 'Auto Enabled') : (language === 'fa' ? 'غیرفعال (دستی / بدون دامنه)' : 'Disabled (Manual)')}
            </span>
          </div>

          {/* Provider Selection Tabs (Visible when free domain is enabled) */}
          {enableFreeDomain && (
            <div className="space-y-3 p-3 rounded-lg bg-black/40 border border-white/5">
              <div className="flex items-center justify-between">
                <label className="text-xs font-semibold text-slate-300 block">
                  {language === 'fa' ? 'ارائه‌دهنده سرویس دامنه رایگان (DNS Provider):' : 'Select Free DNS Provider:'}
                </label>
                <span className="text-[10px] text-slate-500 font-mono">
                  {freeDomainProvider === 'a-i.sh' ? 'a-i.sh (Open-Domain)' : freeDomainProvider === 'nip.io' ? 'nip.io (Wildcard)' : freeDomainProvider === 'traefik.me' ? 'traefik.me (Wildcard)' : `${freeDomainProvider}`}
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => handleSelectProvider('a-i.sh')}
                  className={`p-2.5 rounded-lg border text-xs font-bold transition-all flex flex-col items-center gap-1 ${
                    freeDomainProvider === 'a-i.sh'
                      ? 'bg-sky-500/20 border-sky-400 text-sky-300 shadow-sm'
                      : 'bg-black/30 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200'
                  }`}
                >
                  <span>a-i.sh</span>
                  <span className="text-[10px] font-normal text-slate-400">{language === 'fa' ? 'بدون توکن / Open-Domain' : 'No Token / Open-Domain'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectProvider('nip.io')}
                  className={`p-2.5 rounded-lg border text-xs font-bold transition-all flex flex-col items-center gap-1 ${
                    freeDomainProvider === 'nip.io'
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 shadow-sm'
                      : 'bg-black/30 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200'
                  }`}
                >
                  <span>nip.io</span>
                  <span className="text-[10px] font-normal text-slate-400">{language === 'fa' ? 'بدون توکن / Wildcard' : 'No Token / Wildcard'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleSelectProvider('traefik.me')}
                  className={`p-2.5 rounded-lg border text-xs font-bold transition-all flex flex-col items-center gap-1 ${
                    freeDomainProvider === 'traefik.me'
                      ? 'bg-indigo-500/20 border-indigo-400 text-indigo-300 shadow-sm'
                      : 'bg-black/30 border-white/10 text-slate-400 hover:border-white/20 hover:text-slate-200'
                  }`}
                >
                  <span>traefik.me</span>
                  <span className="text-[10px] font-normal text-slate-400">{language === 'fa' ? 'بدون توکن / Traefik' : 'No Token / Traefik'}</span>
                </button>
              </div>

              {freeDomainProvider === 'a-i.sh' && (
                <div className="text-[11px] text-sky-300/80 p-2.5 rounded-lg bg-sky-500/10 border border-sky-500/20 leading-relaxed">
                  {language === 'fa'
                    ? `زیردامنه اختصاصی sorna-${main.ip ? main.ip.replaceAll('.', '-') : 'IP'}.a-i.sh متصل به آی‌پی سرور.`
                    : `Dedicated hostname sorna-${main.ip ? main.ip.replaceAll('.', '-') : 'IP'}.a-i.sh linked to server IP.`}
                </div>
              )}

              {freeDomainProvider === 'nip.io' && (
                <div className="text-[11px] text-emerald-300/80 p-2.5 rounded-lg bg-emerald-500/10 border border-emerald-500/20 leading-relaxed">
                  {language === 'fa'
                    ? `زیردامنه اختصاصی sorna-${main.ip ? main.ip.replaceAll('.', '-') : 'IP'}.nip.io به صورت ۱۰۰٪ خودکار و بدون نیاز به توکن به آی‌پی سرور متصل است.`
                    : `Dedicated hostname sorna-${main.ip ? main.ip.replaceAll('.', '-') : 'IP'}.nip.io automatically resolves to your server IP without credentials.`}
                </div>
              )}

              {freeDomainProvider === 'traefik.me' && (
                <div className="text-[11px] text-indigo-300/80 p-2.5 rounded-lg bg-indigo-500/10 border border-indigo-500/20 leading-relaxed">
                  {language === 'fa'
                    ? `زیردامنه اختصاصی sorna-${main.ip ? main.ip.replaceAll('.', '-') : 'IP'}.traefik.me به صورت ۱۰۰٪ خودکار و بدون نیاز به توکن به آی‌پی سرور متصل است.`
                    : `Dedicated hostname sorna-${main.ip ? main.ip.replaceAll('.', '-') : 'IP'}.traefik.me automatically resolves to your server IP without credentials.`}
                </div>
              )}
            </div>
          )}

          {/* Current Domain Status / Acquired Domain Display */}
          {acquiredDomain ? (
            <div className="p-3 rounded-lg bg-black/50 border border-[#3BF282]/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="text-[11px] text-slate-400 flex items-center gap-1.5 font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5 text-[#3BF282]" />
                  <span>{language === 'fa' ? 'دامنه اختصاصی با موفقیت ثبت و به آی‌پی متصل شد:' : 'Dedicated Domain allocated & bound to IP:'}</span>
                </div>
                <div className="font-mono text-sm font-bold text-[#3BF282] flex items-center gap-2" dir="ltr">
                  <span>{acquiredDomain}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      await copyToClipboard(acquiredDomain);
                      setCopiedDomain(true);
                      setTimeout(() => setCopiedDomain(false), 2000);
                    }}
                    className="p-1 rounded bg-white/10 hover:bg-white/20 text-slate-300 transition-colors"
                    title={language === 'fa' ? 'کپی دامنه' : 'Copy'}
                  >
                    {copiedDomain ? <Check className="w-3.5 h-3.5 text-[#3BF282]" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleAcquireFreeDomain}
                  disabled={['GENERATING_HOSTNAME', 'CREATING_DNS', 'WAITING_FOR_DNS', 'REQUESTING_CERTIFICATE', 'INSTALLING_CERTIFICATE', 'VALIDATING_TLS'].includes(domainWorkflowState)}
                  className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${['GENERATING_HOSTNAME', 'CREATING_DNS', 'WAITING_FOR_DNS', 'REQUESTING_CERTIFICATE', 'INSTALLING_CERTIFICATE', 'VALIDATING_TLS'].includes(domainWorkflowState) ? 'animate-spin text-sky-400' : ''}`} />
                  <span>{language === 'fa' ? 'تولید مجدد' : 'Regenerate'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAcquiredDomain('');
                    updateInstallerDraft(prev => ({
                      ...prev,
                      mainServer: { ...prev.mainServer, domain: '' },
                      webPanel: { ...prev.webPanel, domain: '' }
                    }));
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/20 text-xs font-semibold transition-colors"
                >
                  {language === 'fa' ? 'حذف دامنه' : 'Remove'}
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-lg bg-black/40 border border-white/5">
              <div className="text-xs text-slate-300 leading-relaxed">
                {enableFreeDomain
                  ? (language === 'fa'
                    ? `ارائه‌دهنده را انتخاب و روی دکمه دریافت و اعتبارسنجی کلیک کنید تا دامنه اختصاصی به سرور شما متصل گردد.`
                    : `Select your provider and click the button to bind and verify your free domain to the server.`)
                  : (language === 'fa'
                    ? `تخصیص خودکار غیرفعال است. می‌توانید سرور را بدون دامنه راه‌اندازی کنید، یا دامنه شخصی خود را در تنظیمات پیشرفته وارد نمایید، یا با دکمه روبرو دستی دامنه بگیرید.`
                    : `Free domain auto-allocation is disabled. You can run domainless, set a custom domain in Advanced, or acquire one manually.`)}
              </div>

              <button
                type="button"
                onClick={handleAcquireFreeDomain}
                disabled={!main.ip || ['GENERATING_HOSTNAME', 'CREATING_DNS', 'WAITING_FOR_DNS', 'REQUESTING_CERTIFICATE', 'INSTALLING_CERTIFICATE', 'VALIDATING_TLS'].includes(domainWorkflowState)}
                className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-sky-500/20 disabled:opacity-40 shrink-0"
              >
                {['GENERATING_HOSTNAME', 'CREATING_DNS', 'WAITING_FOR_DNS', 'REQUESTING_CERTIFICATE', 'INSTALLING_CERTIFICATE', 'VALIDATING_TLS'].includes(domainWorkflowState) ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-slate-950" />
                    <span>{language === 'fa' ? 'در حال تخصیص و اعتبارسنجی...' : 'Provisioning...'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{language === 'fa' ? 'دریافت و اعتبارسنجی دامنه' : 'Get & Verify Free Domain'}</span>
                  </>
                )}
              </button>
            </div>
          )}

          {/* Web Panel TLS Toggle */}
          <div className="flex items-center justify-between p-3 rounded-lg bg-black/40 border border-white/5">
            <div className="flex items-center gap-2">
              <input
                type="checkbox"
                id="step2EnableTlsCheckbox"
                checked={installerDraft.webPanel.enableTls}
                onChange={(e) => updateInstallerDraft(prev => ({
                  ...prev,
                  webPanel: { ...prev.webPanel, enableTls: e.target.checked }
                }))}
                className="rounded accent-[#3BF282] w-4 h-4 cursor-pointer"
              />
              <label htmlFor="step2EnableTlsCheckbox" className="cursor-pointer text-xs font-semibold text-slate-200">
                {language === 'fa'
                  ? 'دریافت خودکار گواهی امنیتی SSL/TLS هنگام نصب (پیش‌فرض: غیرفعال / دریافت دستی)'
                  : 'Auto-issue SSL/TLS during installation (Default: Disabled / Manual)'}
              </label>
            </div>
            <span className={`text-[10px] font-mono px-2 py-0.5 rounded font-bold ${installerDraft.webPanel.enableTls ? 'bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30' : 'bg-white/5 text-slate-400'}`}>
              {installerDraft.webPanel.enableTls ? (language === 'fa' ? 'دریافت خودکار TLS' : 'Auto TLS') : (language === 'fa' ? 'دریافت دستی TLS (پیش‌فرض)' : 'Manual TLS (Default)')}
            </span>
          </div>

          {/* Workflow logs & pipeline indicators */}
          {domainLogs.length > 0 && (
            <div className="p-3 rounded-lg bg-black/60 border border-white/10 font-mono text-[11px] space-y-1 max-h-32 overflow-y-auto" dir="ltr">
              <div className="text-slate-500 text-[10px] uppercase font-bold mb-1 flex items-center justify-between">
                <span>DNS & ACME Pipeline Log Stream</span>
                <span className="text-[#3BF282]">{domainWorkflowState}</span>
              </div>
              {domainLogs.map((log, idx) => (
                <div key={idx} className="text-slate-300 leading-tight">
                  {log}
                </div>
              ))}
            </div>
          )}

          {/* Error notice */}
          {domainError && (
            <div className="p-3 rounded-lg bg-red-500/10 border border-red-500/20 text-xs flex items-start gap-2 text-red-300">
              <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
              <div>
                <strong className="text-white font-bold block">{language === 'fa' ? domainError.humanReasonFa : domainError.humanReason}</strong>
                <span className="text-slate-400 text-[11px] block mt-0.5 font-mono">{domainError.technicalDetails}</span>
              </div>
            </div>
          )}

          {/* Optional Advanced Settings Drawer */}
          {showDomainDrawer && (
            <div className="pt-3 border-t border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">
                  {language === 'fa' ? 'روش اعتبارسنجی گواهی امنیتی' : 'ACME Challenge Type'}
                </label>
                <select
                  value={challengeType}
                  onChange={(e) => setChallengeType(e.target.value as AcmeChallengeType)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs focus:border-sky-400 focus:outline-none"
                >
                  <option value="DNS-01" disabled>DNS-01 (requires a configured DNS provider)</option>
                  <option value="HTTP-01">HTTP-01 (Port 80 Standalone)</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-400 mb-1 font-medium">
                  {language === 'fa' ? 'دامنه اختصاصی دستی (اختیاری)' : 'Custom Domain (Optional Manual Override)'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={main.domain || ''}
                  onChange={(e) => {
                    const val = e.target.value;
                    setAcquiredDomain(val);
                    updateInstallerDraft(prev => ({
                      ...prev,
                      mainServer: { ...prev.mainServer, domain: val },
                      webPanel: { ...prev.webPanel, domain: val }
                    }));
                  }}
                  placeholder="vpn.yourcustomdomain.com"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-sky-400 focus:outline-none text-left"
                />
              </div>
            </div>
          )}
        </div>

        {/* SSH Credentials Card */}
        <div className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-4">
          <div className="flex items-center justify-between border-b border-white/10 pb-2">
            <span className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-1.5">
              <Key className="w-3.5 h-3.5 text-[#3BF282]" />
              {language === 'fa' ? 'دسترسی مدیریتی SSH لینوکس' : 'SSH Administrative Access'}
            </span>
            <span className="text-[11px] text-slate-400">
              {language === 'fa' ? 'دسترسی کاربر root یا sudo الزامی است' : 'Root or sudo privilege required'}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {/* Username */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {language === 'fa' ? 'نام کاربری SSH' : 'SSH Username'}
              </label>
              <input
                type="text"
                dir="ltr"
                value={main.sshUsername}
                onChange={(e) => updateInstallerDraft(prev => ({
                  ...prev,
                  mainServer: { ...prev.mainServer, sshUsername: e.target.value }
                }))}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
              />
            </div>

            {/* Management SSH Port */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {language === 'fa' ? 'پورت SSH سرور' : 'Management SSH Port'}
              </label>
              <input
                type="number"
                dir="ltr"
                value={main.sshPort}
                onChange={(e) => updateInstallerDraft(prev => ({
                  ...prev,
                  mainServer: { ...prev.mainServer, sshPort: parseInt(e.target.value) || 22 }
                }))}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
              />
            </div>

            {/* Auth Method */}
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {language === 'fa' ? 'روش احراز هویت' : 'Authentication Method'}
              </label>
              <select
                value={main.authMethod}
                onChange={(e) => updateInstallerDraft(prev => ({
                  ...prev,
                  mainServer: { ...prev.mainServer, authMethod: e.target.value as any }
                }))}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs focus:border-[#3BF282] focus:outline-none cursor-pointer"
              >
                <option value="password">{language === 'fa' ? 'کلمه عبور (Password)' : 'Password Authentication'}</option>
                <option value="private_key">{language === 'fa' ? 'کلید خصوصی SSH (RSA / Ed25519)' : 'SSH Private Key (RSA / Ed25519)'}</option>
              </select>
            </div>
          </div>

          {/* Password or Private Key field */}
          {main.authMethod === 'password' ? (
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {language === 'fa' ? 'کلمه عبور SSH (رمز root)' : 'SSH Password'}
              </label>
              <input
                type="password"
                dir="ltr"
                value={main.sshPassword || ''}
                onChange={(e) => updateInstallerDraft(prev => ({
                  ...prev,
                  mainServer: { ...prev.mainServer, sshPassword: e.target.value }
                }))}
                placeholder={language === 'fa' ? 'رمز عبور سرور را وارد نمایید' : 'Enter root/sudo password'}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
              />
            </div>
          ) : (
            <div>
              <label className="block text-xs font-medium text-slate-400 mb-1">
                {language === 'fa' ? 'کلید خصوصی SSH (فرمت PEM)' : 'OpenSSH Private Key (PEM format)'}
              </label>
              <textarea
                rows={3}
                dir="ltr"
                value={main.privateKey || ''}
                onChange={(e) => updateInstallerDraft(prev => ({
                  ...prev,
                  mainServer: { ...prev.mainServer, privateKey: e.target.value }
                }))}
                placeholder="-----BEGIN OPENSSH PRIVATE KEY-----&#10;...&#10;-----END OPENSSH PRIVATE KEY-----"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
              />
            </div>
          )}
        </div>

        {/* Connection Testing Feedback Row */}
        <div className="p-4 rounded-xl bg-[#0D1216] border border-white/10 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={handleTestConnection}
              disabled={testing || !main.ip}
              className="flex items-center gap-2 px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold text-xs border border-white/10 transition-colors disabled:opacity-40"
            >
              {testing ? (
                <>
                  <Loader2 className="w-4 h-4 text-[#3BF282] animate-spin" />
                  <span>{language === 'fa' ? 'در حال تست اتصال...' : 'Probing Server...'}</span>
                </>
              ) : (
                <>
                  <Server className="w-4 h-4 text-[#3BF282]" />
                  <span>{language === 'fa' ? 'تست اتصال SSH' : 'Test Connection'}</span>
                </>
              )}
            </button>

            {/* Test Status Indicators */}
            {main.testStatus === 'connected' && (
              <div className="flex items-center gap-1.5 text-xs text-[#3BF282] font-semibold">
                <CheckCircle2 className="w-4 h-4" />
                <span>{language === 'fa' ? 'اتصال برقرار شد و تایید گردید' : 'Connected & Verified'}</span>
              </div>
            )}
            {main.testStatus === 'auth_failed' && (
              <div className="flex items-center gap-1.5 text-xs text-red-400 font-semibold">
                <AlertCircle className="w-4 h-4" />
                <span>{language === 'fa' ? 'احراز هویت ناموفق بود (رمز اشتباه)' : 'Authentication Failed'}</span>
              </div>
            )}
            {main.testStatus === 'unreachable' && (
              <div className="flex items-center gap-1.5 text-xs text-amber-400 font-semibold">
                <AlertCircle className="w-4 h-4" />
                <span>
                  {testResult?.includes('Fingerprint') || testResult?.includes('کلید امنیتی') || testResult?.includes('verification failed')
                    ? (language === 'fa' ? 'عدم تایید کلید امنیتی سرور (SSH Key)' : 'SSH Host Key Verification Failed')
                    : (language === 'fa' ? 'سرور در دسترس نیست یا پورت بسته است' : 'Host Unreachable / Port Closed')}
                </span>
              </div>
            )}
            {main.testStatus === 'timeout' && (
              <div className="flex items-center gap-1.5 text-xs text-amber-400 font-semibold">
                <AlertCircle className="w-4 h-4" />
                <span>{language === 'fa' ? 'مهلت زمان اتصال به پایان رسید (Timeout)' : 'Connection Timed Out'}</span>
              </div>
            )}
          </div>

          {testResult && (
            <span className="text-xs text-slate-400 font-mono" dir={isRtl ? 'rtl' : 'ltr'}>
              {testResult}
            </span>
          )}
        </div>
      </div>
    </InstallerShell>
  );
};

