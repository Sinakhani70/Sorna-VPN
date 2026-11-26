import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { InstallerShell } from './InstallerShell';
import { ServerCubeVisual } from '../common/Infrastructure3D';
import { Shield, Globe, Zap, Server, Lock, ArrowRight, CheckCircle2, Folder, Check } from 'lucide-react';
import {desktopBridge} from '../../services/desktopProvisioning';

export const Step1Welcome: React.FC = () => {
  const { setInstallerStep, updateInstallerDraft,setToast, language, setLanguage, mode, setMode, isRtl } = useApp();

  const [serverName, setServerName] = useState('Sorna-Node-01');
  const [installPath, setInstallPath] = useState('C:\\Program Files\\SornaVPN');
  const [servicePort, setServicePort] = useState('443');
  const [autoStart, setAutoStart] = useState(true);
  const [installTun, setInstallTun] = useState(false);
  const [createShortcut, setCreateShortcut] = useState(true);
  const [panelTls, setPanelTls] = useState(false);
  useEffect(()=>{desktopBridge()?.localInfo().then(info=>{setInstallPath(info.installPath);setAutoStart(info.autoStart);}).catch(error=>setToast(String(error)));},[]);
  const next=async()=>{
    const port=Number(servicePort);if(!Number.isInteger(port)||port<1||port>65535){setToast('Enter a valid service port');return;}
    try{await desktopBridge()?.localOptions({autoStart,createShortcut});updateInstallerDraft(prev=>({...prev,mainServer:{...prev.mainServer,name:serverName},preferredRealityPort:port,webPanel:{...prev.webPanel,enableTls:panelTls}}));setInstallerStep(2);}catch(error){setToast(String(error));}
  };

  return (
    <InstallerShell
      title={isRtl ? 'نصب و پیکربندی سامانه سورنا وی‌پی‌ان' : 'Sorna VPN Provisioning Wizard'}
      subtitle={isRtl ? 'نصب پروتکل‌های انتخابی با ژورنال دومرحله‌ای، رول‌بک اتمیک، تجمیع سهمیه کلاستر (Quota Pooling) و تست‌های شبکه واقعی روی اوبونتو از طریق SSH.' : 'Install selected protocols with 2-phase transactional journal, atomic rollback, cluster quota pooling, and real network diagnostics on Ubuntu via SSH.'}
      nextLabel={isRtl ? 'مرحله بعد ←' : 'Next →'}
      onNext={next}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center py-2">
        {/* Center/Left Form Details matching Reference Image */}
        <div className="lg:col-span-7 space-y-5">
          {/* Top Badge */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#3BF282]/10 border border-[#3BF282]/25 text-[#3BF282] text-xs font-semibold">
            <Shield className="w-3.5 h-3.5" />
            <span>{isRtl ? 'سامانه مستقل کلاسترینگ و مدیریت نودها' : 'Autonomous Server Provisioning & Node Orchestration'}</span>
          </div>

          <div className="space-y-1">
            <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight leading-snug">
              {isRtl ? 'راه‌اندازی زیرساخت امنیتی اختصاصی' : 'Deploy Your Private VPN'} <br />
              <span className="text-[#3BF282]">
                {isRtl ? 'بدون محدودیت و بدون ردیابی' : 'Without Limits or Tracking'}
              </span>
            </h2>
            <p className="text-slate-400 text-xs sm:text-sm leading-relaxed">
              {isRtl 
                ? 'استقرار امن هسته Xray v26.3.27، WireGuard کرنل، OpenSSH اختصاصی، تلمتری واقعی سخت‌افزار و ژورنال رول‌بک تراکنشی در برابر کرش.'
                : 'Deploy official Xray v26.3.27, kernel WireGuard, dedicated OpenSSH, real hardware telemetry, and crash-resilient 2-phase rollback.'}
            </p>
          </div>

          {/* Form Fields matching the reference window */}
          <div className="space-y-3.5 p-4 rounded-2xl bg-black/40 border border-white/[0.08]">
            {/* Server Name */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                {isRtl ? 'نام نود سرور (Server Name)' : 'Server Name'}
              </label>
              <input
                type="text"
                value={serverName}
                onChange={(e) => setServerName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#090E12] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none transition-colors"
              />
            </div>

            {/* Installation Path */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                {isRtl ? 'مسیر نصب (Installation Path)' : 'Installation Path'}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={installPath}
                  readOnly={!!desktopBridge()}
                  onChange={(e) => setInstallPath(e.target.value)}
                  className="flex-1 px-3 py-2 rounded-xl bg-[#090E12] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setToast(isRtl?'مسیر برنامه هنگام نصب ویندوز انتخاب می‌شود':'Choose the installation directory in the Windows setup wizard')}
                  className="px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-xs font-bold transition-colors flex items-center gap-1.5"
                >
                  <Folder className="w-3.5 h-3.5 text-[#3BF282]" />
                  <span>Browse</span>
                </button>
              </div>
            </div>

            {/* Service Port */}
            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                {isRtl ? 'پورت سرویس (Service Port)' : 'Service Port'}
              </label>
              <input
                type="text"
                value={servicePort}
                onChange={(e) => setServicePort(e.target.value)}
                className="w-32 px-3 py-2 rounded-xl bg-[#090E12] border border-white/10 text-white text-xs font-mono focus:border-[#3BF282] focus:outline-none transition-colors"
              />
            </div>

            {/* Options Checkboxes matching Reference */}
            <div className="pt-2 border-t border-white/[0.06] space-y-2 text-xs">
              <label className="flex items-center gap-2.5 cursor-pointer text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={autoStart}
                  onChange={(e) => setAutoStart(e.target.checked)}
                  className="rounded bg-[#090E12] border-white/20 text-[#3BF282] focus:ring-0 focus:ring-offset-0 w-4 h-4 cursor-pointer accent-[#3BF282]"
                />
                <span>Enable Auto-start on boot</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={installTun}
                  disabled={!!desktopBridge()}
                  onChange={(e) => setInstallTun(e.target.checked)}
                  className="rounded bg-[#090E12] border-white/20 text-[#3BF282] focus:ring-0 focus:ring-offset-0 w-4 h-4 cursor-pointer accent-[#3BF282]"
                />
                <span>{desktopBridge()?'TUN driver is not needed for SSH provisioning':'Install TUN device driver'}</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={createShortcut}
                  onChange={(e) => setCreateShortcut(e.target.checked)}
                  className="rounded bg-[#090E12] border-white/20 text-[#3BF282] focus:ring-0 focus:ring-offset-0 w-4 h-4 cursor-pointer accent-[#3BF282]"
                />
                <span>Create desktop shortcut</span>
              </label>

              <label className="flex items-center gap-2.5 cursor-pointer text-slate-300 hover:text-white">
                <input
                  type="checkbox"
                  checked={panelTls}
                  onChange={(e) => setPanelTls(e.target.checked)}
                  className="rounded bg-[#090E12] border-white/20 text-[#3BF282] focus:ring-0 focus:ring-offset-0 w-4 h-4 cursor-pointer accent-[#3BF282]"
                />
                <span>{isRtl ? 'فعال‌سازی خودکار گواهی SSL/TLS در نصب (پیش‌فرض: غیرفعال؛ دریافت دستی پس از نصب)' : 'Auto-enable Web Admin SSL/TLS (Default: Disabled; obtain manually later)'}</span>
              </label>
            </div>
          </div>
        </div>

        {/* Right 3D Visual Artwork / Holographic Server Cube with Checklist */}
        <div className="lg:col-span-5 flex flex-col items-center justify-center">
          <div className="relative w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#0F161C] to-[#070B0E] border border-[#3BF282]/25 p-6 flex flex-col items-center justify-center shadow-2xl overflow-hidden group">
            {/* Ambient emerald glow */}
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(59,242,130,0.18),transparent_70%)] pointer-events-none" />

            {/* 3D Holographic Server Cube with Sorna "S" emblem */}
            <ServerCubeVisual size={200} />

            {/* Feature Checklist matching Reference Image */}
            <div className="w-full mt-4 space-y-2 border-t border-white/[0.08] pt-4 relative z-10 text-xs">
              <div className="flex items-center gap-2 text-white font-medium">
                <div className="w-4 h-4 rounded-full bg-[#3BF282]/20 border border-[#3BF282] flex items-center justify-center text-[#3BF282]">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </div>
                <span>{isRtl ? 'ژورنال رول‌بک ۲ مرحله‌ای (Crash-Resilient)' : '2-Phase Journal Rollback'}</span>
              </div>

              <div className="flex items-center gap-2 text-white font-medium">
                <div className="w-4 h-4 rounded-full bg-[#3BF282]/20 border border-[#3BF282] flex items-center justify-center text-[#3BF282]">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </div>
                <span>{isRtl ? 'تجمیع ترافیک کلاستر (Quota Pooling)' : 'Multi-Node Quota Pooling'}</span>
              </div>

              <div className="flex items-center gap-2 text-white font-medium">
                <div className="w-4 h-4 rounded-full bg-[#3BF282]/20 border border-[#3BF282] flex items-center justify-center text-[#3BF282]">
                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                </div>
                <span>{isRtl ? 'تلمتری و تست‌های شبکه واقعی' : 'Truthful Network Diagnostics'}</span>
              </div>
            </div>

            {/* Subtitle */}
            <div className="mt-3 text-[11px] text-center text-slate-400 font-mono">
              Enterprise-Grade Privacy for a More Open World
            </div>
          </div>
        </div>
      </div>
    </InstallerShell>
  );
};
