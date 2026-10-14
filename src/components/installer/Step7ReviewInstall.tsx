import React from 'react';
import { useApp } from '../../context/AppContext';
import { InstallerShell } from './InstallerShell';
import { INITIAL_PROTOCOLS } from '../../data/protocolsCatalog';
import { Server, Globe, Zap, Shield, Key, Edit2, AlertTriangle, Rocket } from 'lucide-react';
import { TechnicalValue } from '../common/TechnicalValue';
import {desktopBridge,provisionPayload,effectivePorts} from '../../services/desktopProvisioning';

export const Step7ReviewInstall: React.FC = () => {
  const { installerDraft, globalDns, setToast, setInstallerStep, language, isRtl } = useApp();
  const assignedPorts=effectivePorts(installerDraft);
  const start=async()=> {
    const bridge=desktopBridge();
    if(!bridge){setToast(language==='fa'?'نصب واقعی فقط در برنامه ویندوز قابل اجرا است':'Real installation requires the Windows application');return;}
    try{const plan=await bridge.plan(provisionPayload(installerDraft,globalDns));if(!plan.ok){setToast(plan.error || 'Invalid installation plan');return;}await bridge.install(provisionPayload(installerDraft,globalDns));setInstallerStep(8);}catch(e){setToast(String(e));}
  };

  const main = installerDraft.mainServer;
  const multi = installerDraft.additionalServers;
  const tunnel = installerDraft.tunnelServer;
  const selectedProtos = INITIAL_PROTOCOLS.filter(p => installerDraft.selectedProtocolIds.includes(p.id));
  const panel = installerDraft.webPanel;

  return (
    <InstallerShell
      title={language === 'fa' ? 'بررسی نهایی برنامه استقرار زیرساخت' : 'Review Infrastructure Deployment Plan'}
      subtitle={language === 'fa'
        ? 'مشخصات سرورهای مقصد، پورت‌ها و پروتکل‌های رمزنگاری را قبل از شروع کامپایل و راه‌اندازی سرویس‌ها بررسی و تایید کنید.'
        : 'Verify target nodes, port assignments, and cryptographic protocol inbounds before compiling and starting daemons.'}
      nextLabel={language === 'fa' ? 'شروع فرآیند نصب و راه‌اندازی' : 'START INSTALLATION'}
      onNext={start}
    >
      <div className="space-y-5" dir={isRtl ? 'rtl' : 'ltr'}>
        {/* Pre-flight Warnings */}
        <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-start gap-3 text-xs text-slate-300">
          <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
          <div className="leading-relaxed">
            <span className="font-bold text-white">
              {language === 'fa' ? 'بررسی پیش از نصب: ' : 'Pre-Deployment Verification: '}
            </span>
            {language === 'fa' ? (
              <>
                اطمینان حاصل کنید فایروال سرورها (مانند UFW یا Security Groups) ترافیک ورودی روی پورت SSH (<strong className="font-mono text-white">{main.sshPort}</strong>)، پورت پنل وب (<strong className="font-mono text-white">{panel.port}</strong>) و پورت پروتکل‌های انتخابی (<strong className="font-mono text-white">{selectedProtos.map(p => assignedPorts[p.id]).join(', ')}</strong>) را مسدود نکرده باشند.
              </>
            ) : (
              <>
                Ensure your server firewalls (UFW/Security Groups) permit inbound traffic on SSH port {main.sshPort}, Web Panel port {panel.port}, and the protocol ports ({selectedProtos.map(p => assignedPorts[p.id]).join(', ')}).
              </>
            )}
          </div>
        </div>

        {/* 1. Main Server Summary Card */}
        <div className="p-4 rounded-xl bg-[#0D1216] border border-white/10">
          <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
            <div className="flex items-center gap-2">
              <Server className="w-4 h-4 text-[#3BF282]" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                {language === 'fa' ? '۱. سرور اصلی خروج (Main Exit Server)' : '1. Main Exit Server'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setInstallerStep(2)}
              className="text-xs text-[#3BF282] hover:underline flex items-center gap-1 font-semibold"
            >
              <Edit2 className="w-3 h-3" />
              <span>{language === 'fa' ? 'ویرایش' : 'Edit'}</span>
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block text-[11px]">{language === 'fa' ? 'نام سرور' : 'Server Name'}</span>
              <span className="font-mono font-bold text-white mt-0.5 block">{main.name}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">{language === 'fa' ? 'آی‌پی عمومی' : 'Public IP'}</span>
              <span className="font-mono font-bold text-[#3BF282] mt-0.5 block" dir="ltr">{main.ip}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">{language === 'fa' ? 'دامنه اختصاصی متصل' : 'Bound Domain'}</span>
              <span className="font-mono text-sky-400 mt-0.5 block truncate" dir="ltr">
                {main.domain || (language === 'fa' ? 'ندارد (مستقیم IP)' : 'Direct IP')}
              </span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">{language === 'fa' ? 'کاربر و پورت SSH' : 'SSH User & Port'}</span>
              <span className="font-mono text-slate-200 mt-0.5 block" dir="ltr">{main.sshUsername} : {main.sshPort}</span>
            </div>
          </div>
        </div>

        {/* 2. Multi-Location Cluster Card */}
        <div className="p-4 rounded-xl bg-[#0D1216] border border-white/10">
          <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
            <div className="flex items-center gap-2">
              <Globe className="w-4 h-4 text-[#3BF282]" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                {language === 'fa' 
                  ? `۲. نودهای چند لوکیشن (${installerDraft.multiLocationEnabled ? `${multi.length} سرور فعال` : 'غیرفعال'})`
                  : `2. Multi-Location Nodes (${installerDraft.multiLocationEnabled ? multi.length : 'Disabled'})`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setInstallerStep(3)}
              className="text-xs text-[#3BF282] hover:underline flex items-center gap-1 font-semibold"
            >
              <Edit2 className="w-3 h-3" />
              <span>{language === 'fa' ? 'ویرایش' : 'Edit'}</span>
            </button>
          </div>

          {installerDraft.multiLocationEnabled && multi.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {multi.map((s) => (
                <div key={s.id} className="p-2.5 rounded-lg bg-black/40 border border-white/5 flex items-center justify-between font-mono">
                  <div>
                    <span className="font-bold text-white">{s.name}</span>
                    <span className="text-slate-400 text-[11px] block">{s.location || (language === 'fa' ? 'خارج' : 'Remote')}</span>
                  </div>
                  <span className="text-[#3BF282]" dir="ltr">{s.ip || 'Pending IP'}</span>
                </div>
              ))}
            </div>
          ) : (
            <span className="text-xs text-slate-500 italic">
              {language === 'fa' ? 'سرور کلاستر جانبی تنظیم نشده است.' : 'No secondary cluster nodes configured.'}
            </span>
          )}
        </div>

        {/* 3. Tunnel Relay Card */}
        <div className="p-4 rounded-xl bg-[#0D1216] border border-white/10">
          <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
            <div className="flex items-center gap-2">
              <Zap className="w-4 h-4 text-amber-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                {language === 'fa'
                  ? `۳. تانل معکوس ایران به خارج (${installerDraft.tunnelEnabled ? 'فعال' : 'غیرفعال'})`
                  : `3. Reverse Tunnel Relay (${installerDraft.tunnelEnabled ? 'Enabled' : 'Disabled'})`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setInstallerStep(4)}
              className="text-xs text-[#3BF282] hover:underline flex items-center gap-1 font-semibold"
            >
              <Edit2 className="w-3 h-3" />
              <span>{language === 'fa' ? 'ویرایش' : 'Edit'}</span>
            </button>
          </div>

          {installerDraft.tunnelEnabled ? (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-slate-400 block text-[11px]">{language === 'fa' ? 'سرور رله (ایران)' : 'Relay Node'}</span>
                <span className="font-mono font-bold text-white mt-0.5 block">{tunnel.name}</span>
                <span className="font-mono text-slate-400 text-[11px]" dir="ltr">{tunnel.ip}</span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">{language === 'fa' ? 'ساختار تانل' : 'Tunnel Topology'}</span>
                <span className="font-mono font-bold text-amber-400 mt-0.5 block uppercase">
                  {tunnel.tunnelType} {language === 'fa' ? 'تانل پل ارتباطی' : 'Tunnel Bridge'}
                </span>
              </div>
              <div>
                <span className="text-slate-400 block text-[11px]">{language === 'fa' ? 'خروجی نهایی' : 'Termination Exit'}</span>
                <span className="font-mono text-slate-200 mt-0.5 block">{language === 'fa' ? 'سرور اصلی (پیش‌فرض)' : 'Main Node (Default)'}</span>
              </div>
            </div>
          ) : (
            <span className="text-xs text-slate-500 italic">
              {language === 'fa' ? 'تانل معکوس غیرفعال است (کلاینت‌ها مستقیم به سرور خارج متصل می‌شوند).' : 'Tunnel relay disabled (Clients connect directly to Exit node).'}
            </span>
          )}
        </div>

        {/* 4. Protocols Card */}
        <div className="p-4 rounded-xl bg-[#0D1216] border border-white/10">
          <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#3BF282]" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                {language === 'fa' 
                  ? `۴. پروتکل‌های رمزنگاری فعال (${selectedProtos.length} مورد)`
                  : `4. Cryptographic Inbound Protocols (${selectedProtos.length})`}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setInstallerStep(5)}
              className="text-xs text-[#3BF282] hover:underline flex items-center gap-1 font-semibold"
            >
              <Edit2 className="w-3 h-3" />
              <span>{language === 'fa' ? 'ویرایش' : 'Edit'}</span>
            </button>
          </div>

          <div className="flex flex-wrap gap-2">
            {selectedProtos.map(p => (
              <span
                key={p.id}
                className="px-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs font-mono flex items-center gap-1.5"
              >
                <span className="text-white font-semibold">{p.name}</span>
                <span className="text-[#3BF282] text-[11px]" dir="ltr">:{assignedPorts[p.id]}</span>
              </span>
            ))}
          </div>
        </div>

        {/* 5. Web Panel Credentials Card */}
        <div className="p-4 rounded-xl bg-[#0D1216] border border-white/10">
          <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
            <div className="flex items-center gap-2">
              <Key className="w-4 h-4 text-sky-400" />
              <span className="text-xs font-bold text-white uppercase tracking-wider">
                {language === 'fa' ? '۵. دسترسی به پنل مدیریت تحت وب' : '5. Web Admin Panel Access'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setInstallerStep(6)}
              className="text-xs text-[#3BF282] hover:underline flex items-center gap-1 font-semibold"
            >
              <Edit2 className="w-3 h-3" />
              <span>{language === 'fa' ? 'ویرایش' : 'Edit'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <span className="text-slate-400 block text-[11px]">{language === 'fa' ? 'نام کاربری ادمین' : 'Admin Username'}</span>
              <span className="font-mono font-bold text-white mt-0.5 block">{panel.username}</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">{language === 'fa' ? 'رمز عبور ادمین' : 'Master Password'}</span>
              <span className="font-mono text-slate-400 mt-0.5 block">••••••••••••••</span>
            </div>
            <div>
              <span className="text-slate-400 block text-[11px]">{language === 'fa' ? 'آدرس اتصال به پنل' : 'Access URL'}</span>
              <span className="font-mono font-bold text-[#3BF282] mt-0.5 block" dir="ltr">
                https://{main.ip || 'your-ip'}:{panel.port}
              </span>
            </div>
          </div>
        </div>
      </div>
    </InstallerShell>
  );
};
