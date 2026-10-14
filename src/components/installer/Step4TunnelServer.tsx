import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { InstallerShell } from './InstallerShell';
import { apiService } from '../../services/apiService';
import { Zap, Server, ArrowRight, ShieldCheck, CheckCircle2, AlertCircle, Loader2, Info } from 'lucide-react';

export const Step4TunnelServer: React.FC = () => {
  const { installerDraft, updateInstallerDraft, setInstallerStep, language, isRtl } = useApp();
  const [testing, setTesting] = useState(false);

  const enabled = installerDraft.tunnelEnabled;
  const tunnel = installerDraft.tunnelServer;
  const mainServer = installerDraft.mainServer;
  const multiServers = installerDraft.additionalServers;

  const handleToggle = () => {
    updateInstallerDraft(prev => ({
      ...prev,
      tunnelEnabled: !prev.tunnelEnabled
    }));
  };

  const handleTestTunnel = async () => {
    setTesting(true);
    updateInstallerDraft(prev => ({
      ...prev,
      tunnelServer: { ...prev.tunnelServer, testStatus: 'testing' }
    }));

    const res = await apiService.testSSHConnection(tunnel.ip, tunnel.sshPort, tunnel.sshUsername, tunnel.authMethod, tunnel);
    setTesting(false);

    updateInstallerDraft(prev => ({
      ...prev,
      tunnelServer: { ...prev.tunnelServer, testStatus: res.success ? 'connected' : (res.status as any) }
    }));
  };

  const exitOptions = [
    { id: 'main', name: `${mainServer.name || (language === 'fa' ? 'سرور اصلی' : 'Main Server')} (${mainServer.ip || 'Main IP'})` },
    ...multiServers.map(s => ({ id: s.id, name: `${s.name} (${s.ip})` }))
  ];

  const selectedExitName = exitOptions.find(o => o.id === tunnel.exitServerId)?.name || exitOptions[0]?.name;

  return (
    <InstallerShell
      title={language === 'fa' ? 'پل تانل دوگانه ایران ⇄ خارج (Dual-Node Bridge)' : 'Dual-Node Tunnel Bridge'}
      subtitle={language === 'fa'
        ? 'انتقال امن ترافیک TCP/UDP با گواهینامه‌های mTLS دوطرفه، استیجینگ دومرحله‌ای و رول‌بک خودکار در صورت عدم سلامت یکی از نودها.'
        : 'Forward TCP and UDP traffic using mutual TLS with generation pinning, 2-phase staging, and atomic rollback on peer failure.'}
      onNext={() => setInstallerStep(5)}
    >
      <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
        {/* Enable Tunnel Toggle */}
        <div className="p-4 rounded-xl bg-black/40 border border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#F59E0B]/10 border border-[#F59E0B]/20 flex items-center justify-center text-amber-400">
              <Zap className="w-5 h-5" />
            </div>
            <div>
              <div className="text-sm font-bold text-white">
                {language === 'fa' ? 'فعال‌سازی ساختار تانل رله امن (mTLS Staging)' : 'Enable Tunnel Relay Architecture (mTLS Staging)'}
              </div>
              <div className="text-xs text-slate-400">
                {language === 'fa'
                  ? 'تفکیک سرور ورودی از خروجی با ریست همگام Relay-First و بازگردانی خودکار در صورت بروز خطای اتصال.'
                  : 'Separates entry and exit nodes with relay-first sequencing and automatic rollback on disconnect.'}
              </div>
            </div>
          </div>

          <label className="relative inline-flex items-center cursor-pointer">
            <input
              type="checkbox"
              checked={enabled}
              onChange={handleToggle}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-[#3BF282]"></div>
          </label>
        </div>

        {enabled && (
          <div className="space-y-6">
            {/* Compact Visual Topology Card (Entry -> Tunnel -> Exit) */}
            <div className="p-4 rounded-xl bg-[#0D1216] border border-white/10" dir="ltr">
              <div className="text-xs font-bold text-slate-400 uppercase tracking-wider mb-3">
                {language === 'fa' ? 'توپولوژی مسیریابی تانل' : 'Tunnel Routing Topology'}
              </div>
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-black/50 p-4 rounded-lg border border-white/5">
                {/* 1. Entry Server */}
                <div className="flex-1 text-center p-2.5 rounded-lg bg-white/5 border border-white/10">
                  <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block">
                    {language === 'fa' ? 'نود ورودی ایران' : 'Domestic Entry Node'}
                  </span>
                  <span className="text-xs font-mono font-bold text-white mt-1 block">
                    {tunnel.name || (language === 'fa' ? 'نود رله تانل' : 'Tunnel Relay Node')}
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {tunnel.ip || '10.x.x.x (Local)'}
                  </span>
                </div>

                {/* Tunnel Bridge */}
                <div className="flex flex-col items-center px-3">
                  <div className="flex items-center gap-1.5 text-[#3BF282]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] animate-ping" />
                    <ArrowRight className="w-4 h-4" />
                    <ShieldCheck className="w-4 h-4" />
                    <ArrowRight className="w-4 h-4" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] animate-ping" />
                  </div>
                  <span className="text-[10px] font-mono text-[#3BF282] mt-0.5 uppercase">
                    {tunnel.tunnelType === 'reverse' ? (language === 'fa' ? 'Reverse TLS Bridge' : 'Reverse TLS Bridge') : 'Direct Multiplex'}
                  </span>
                </div>

                {/* 2. Exit Server */}
                <div className="flex-1 text-center p-2.5 rounded-lg bg-white/5 border border-white/10">
                  <span className="text-[10px] font-bold text-[#3BF282] uppercase tracking-wider block">
                    {language === 'fa' ? 'نود خروجی خارج' : 'Foreign Exit Node'}
                  </span>
                  <span className="text-xs font-mono font-bold text-white mt-1 block">
                    {selectedExitName.split('(')[0]}
                  </span>
                  <span className="text-[10px] text-slate-400 font-mono">
                    {language === 'fa' ? 'اینترنت آزاد و بدون سانسور' : 'Uncensored Internet Egress'}
                  </span>
                </div>
              </div>
            </div>

            {/* Tunnel Configuration Fields */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {language === 'fa' ? 'نام توصیفی سرور رله' : 'Tunnel Relay Name'}
                </label>
                <input
                  type="text"
                  value={tunnel.name}
                  onChange={(e) => updateInstallerDraft(prev => ({
                    ...prev,
                    tunnelServer: { ...prev.tunnelServer, name: e.target.value }
                  }))}
                  placeholder={language === 'fa' ? 'مثال: سرور-ایران-تهران' : 'e.g. Iran-Tehran-Entry-Node'}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {language === 'fa' ? 'آدرس آی‌پی / دامنه سرور رله' : 'Tunnel Relay IP / Domain'}
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={tunnel.ip}
                  onChange={(e) => updateInstallerDraft(prev => ({
                    ...prev,
                    tunnelServer: { ...prev.tunnelServer, ip: e.target.value, testStatus: 'idle' }
                  }))}
                  placeholder="91.92.241.102"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
                />
              </div>
            </div>

            {/* Architecture Controls: Tunnel Type & Exit Server */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {language === 'fa' ? 'نوع معماری تانل' : 'Tunnel Architecture Type'}
                </label>
                <select
                  value={tunnel.tunnelType}
                  onChange={(e) => updateInstallerDraft(prev => ({
                    ...prev,
                    tunnelServer: { ...prev.tunnelServer, tunnelType: e.target.value as any }
                  }))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs focus:border-[#3BF282] focus:outline-none cursor-pointer"
                >
                  <option value="reverse">
                    {language === 'fa' ? 'تانل معکوس — اتصال خروجی به ورودی' : 'Reverse Tunnel — Exit Connects to Entry'}
                  </option>
                  <option value="standard">
                    {language === 'fa' ? 'تانل استاندارد — اتصال ورودی به خروجی' : 'Standard Tunnel — Entry Connects to Exit'}
                  </option>
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  {language === 'fa'
                    ? (tunnel.tunnelType === 'reverse' ? 'سرور خروجی به سرور ورودی متصل می‌شود و پورت‌های ورودی را به سرویس‌های خروجی انتقال می‌دهد. پورت رله در سرور ورودی باید قابل دسترس باشد.' : 'سرور ورودی به سرور خروجی متصل می‌شود و ترافیک پورت‌های ورودی را انتقال می‌دهد. پورت رله در سرور خروجی باید قابل دسترس باشد.')
                    : (tunnel.tunnelType === 'reverse' ? 'The exit connects to the entry and forwards entry ports to exit services. The entry relay port must be reachable.' : 'The entry connects to the exit and forwards traffic from entry ports. The exit relay port must be reachable.')}
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1.5">
                  {language === 'fa' ? 'سرور خروجی مقصد (Exit Server)' : 'Designated Exit Server'}
                </label>
                <select
                  value={tunnel.exitServerId}
                  onChange={(e) => updateInstallerDraft(prev => ({
                    ...prev,
                    tunnelServer: { ...prev.tunnelServer, exitServerId: e.target.value }
                  }))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs focus:border-[#3BF282] focus:outline-none cursor-pointer"
                >
                  {exitOptions.map(opt => (
                    <option key={opt.id} value={opt.id}>{opt.name}</option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-400 mt-1">
                  {language === 'fa'
                    ? 'ترافیک عبوری از این سرور رله پس از رمزنگاری نهایتاً از این نود خارج به اینترنت آزاد متصل می‌شود.'
                    : 'Traffic from this relay will terminate at this foreign exit node before reaching the internet.'}
                </p>
              </div>
            </div>

            {/* SSH Credentials for Tunnel Server */}
            <div className="p-4 rounded-xl bg-black/40 border border-white/5 space-y-4">
              <span className="text-xs font-bold text-white uppercase tracking-wider block">
                {language === 'fa' ? 'دسترسی مدیریتی SSH سرور رله' : 'Relay Server SSH Access'}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    {language === 'fa' ? 'نام کاربری SSH' : 'Username'}
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={tunnel.sshUsername}
                    onChange={(e) => updateInstallerDraft(prev => ({
                      ...prev,
                      tunnelServer: { ...prev.tunnelServer, sshUsername: e.target.value }
                    }))}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    {language === 'fa' ? 'پورت SSH' : 'SSH Port'}
                  </label>
                  <input
                    type="number"
                    dir="ltr"
                    value={tunnel.sshPort}
                    onChange={(e) => updateInstallerDraft(prev => ({
                      ...prev,
                      tunnelServer: { ...prev.tunnelServer, sshPort: parseInt(e.target.value) || 22 }
                    }))}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    {language === 'fa' ? 'روش احراز هویت' : 'Auth Method'}
                  </label>
                  <select
                    value={tunnel.authMethod}
                    onChange={(e) => updateInstallerDraft(prev => ({
                      ...prev,
                      tunnelServer: { ...prev.tunnelServer, authMethod: e.target.value as any }
                    }))}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs focus:border-[#3BF282] focus:outline-none"
                  >
                    <option value="password">{language === 'fa' ? 'کلمه عبور (Password)' : 'Password'}</option>
                    <option value="private_key">{language === 'fa' ? 'کلید خصوصی' : 'Private Key'}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-400 mb-1">
                    {language === 'fa' ? 'رمز عبور / کلید SSH' : 'Password / Key'}
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    value={tunnel.sshPassword || ''}
                    onChange={(e) => updateInstallerDraft(prev => ({
                      ...prev,
                      tunnelServer: { ...prev.tunnelServer, sshPassword: e.target.value }
                    }))}
                    placeholder={language === 'fa' ? 'رمز سرور رله' : 'SSH password'}
                    className="w-full px-3 py-1.5 rounded-lg bg-[#0D1216] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none text-left"
                  />
                </div>
              </div>

              {/* Test Button */}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={handleTestTunnel}
                  disabled={testing || !tunnel.ip}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-xs text-slate-200 border border-white/10 transition-colors disabled:opacity-40"
                >
                  {testing ? (
                    <>
                      <Loader2 className="w-3.5 h-3.5 text-[#3BF282] animate-spin" />
                      <span>{language === 'fa' ? 'در حال تست سرور رله...' : 'Testing Relay...'}</span>
                    </>
                  ) : (
                    <>
                      <Server className="w-3.5 h-3.5 text-[#3BF282]" />
                      <span>{language === 'fa' ? 'تست ارتباط SSH رله' : 'Test Relay SSH'}</span>
                    </>
                  )}
                </button>

                {tunnel.testStatus === 'connected' && (
                  <div className="flex items-center gap-1 text-xs text-[#3BF282]">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{language === 'fa' ? 'اتصال تایید گردید' : 'Relay Verified'}</span>
                  </div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </InstallerShell>
  );
};
