import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { InstallerShell } from './InstallerShell';
import { INITIAL_PROTOCOLS } from '../../data/protocolsCatalog';
import { ProtocolDefinition } from '../../types';
import { Modal } from '../common/Modal';
import { TechnicalValue } from '../common/TechnicalValue';
import { 
  ShieldCheck, 
  Layers, 
  Terminal, 
  Sliders, 
  Check, 
  Info, 
  CheckCircle2, 
  Cpu, 
  Network,
  Lock
} from 'lucide-react';

export const Step5ProtocolSelection: React.FC = () => {
  const { installerDraft, updateInstallerDraft, setInstallerStep, language, isRtl } = useApp();
  const [inspectingProtocol, setInspectingProtocol] = useState<ProtocolDefinition | null>(null);

  const selectedIds = installerDraft.selectedProtocolIds;

  const toggleProtocol = (id: string) => {
    updateInstallerDraft(prev => {
      const exists = prev.selectedProtocolIds.includes(id);
      const updated = exists
        ? prev.selectedProtocolIds.filter(item => item !== id)
        : [...prev.selectedProtocolIds, id];
      return { ...prev, selectedProtocolIds: updated };
    });
  };

  // Group dynamic catalog by category
  const xrayProtocols = INITIAL_PROTOCOLS.filter(p => p.category === 'xray');
  const otherProtocols = INITIAL_PROTOCOLS.filter(p => p.category !== 'xray');

  const renderProtocolCard = (proto: ProtocolDefinition) => {
    const isSelected = selectedIds.includes(proto.id);

    return (
      <div
        key={proto.id}
        onClick={() => toggleProtocol(proto.id)}
        className={`p-4 rounded-xl border transition-all cursor-pointer relative flex flex-col justify-between ${
          isSelected
            ? 'bg-[#131B20] border-[#3BF282]/40 shadow-[0_0_18px_-4px_rgba(59,242,130,0.12)]'
            : 'bg-[#0E1317] border-white/5 opacity-70 hover:opacity-100 hover:border-white/15'
        }`}
      >
        <div>
          {/* Top row: Name & Checkbox */}
          <div className="flex items-start justify-between gap-2 mb-2">
            <div className="flex items-center gap-2">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center ${
                  isSelected ? 'bg-[#3BF282]/15 text-[#3BF282]' : 'bg-white/5 text-slate-400'
                }`}
              >
                {proto.category === 'xray' ? <Lock className="w-4 h-4" /> : <Network className="w-4 h-4" />}
              </div>
              <div>
                <h4 className="text-sm font-bold text-white tracking-tight">{proto.name}</h4>
                <span className="text-[10px] font-mono text-slate-400">
                  {language === 'fa' ? 'پورت: ' : 'Port: '}<strong className="text-slate-200">{proto.defaultPort}</strong> • {proto.transport}
                </span>
              </div>
            </div>

            <div
              className={`w-5 h-5 rounded flex items-center justify-center border transition-all ${
                isSelected
                  ? 'bg-[#3BF282] border-[#3BF282] text-slate-950'
                  : 'border-white/20 bg-transparent'
              }`}
            >
              {isSelected && <Check className="w-3.5 h-3.5 stroke-[3]" />}
            </div>
          </div>

          {/* Description */}
          <p className="text-xs text-slate-400 leading-relaxed mb-3">
            {proto.description}
          </p>

          {/* Capability badges */}
          <div className="flex flex-wrap gap-1.5 mb-3">
            {proto.capabilities.map((cap, i) => (
              <span
                key={i}
                className="text-[10px] px-2 py-0.5 rounded-full bg-white/5 text-slate-300 border border-white/5 font-sans"
              >
                {cap}
              </span>
            ))}
          </div>
        </div>

        {/* Card Footer */}
        <div className="pt-2 border-t border-white/5 flex items-center justify-between text-xs">
          <span className="text-[11px] font-mono text-slate-400">
            {proto.security}
          </span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setInspectingProtocol(proto);
            }}
            className="text-[11px] text-[#3BF282] hover:underline flex items-center gap-1 font-medium"
          >
            <Sliders className="w-3 h-3" />
            <span>{language === 'fa' ? 'مشاهده کانفیگ' : 'Inspect Config'}</span>
          </button>
        </div>
      </div>
    );
  };

  return (
    <InstallerShell
      title={language === 'fa' ? 'انتخاب پروتکل‌ها و روش‌های ارتباطی (Protocols)' : 'Protocol & Transport Selection'}
      subtitle={language === 'fa'
        ? 'پروتکل‌های رمزنگاری VPN مورد نیاز را برای کامپایل و راه‌اندازی خودکار روی سرورها انتخاب کنید. تمام پروتکل‌های استاندارد از پیش فعال شده‌اند.'
        : 'Select the VPN cryptographic protocols to automatically compile and bind on your server nodes. All six standard protocols are pre-selected for maximum client compatibility.'}
      nextDisabled={selectedIds.length === 0}
      onNext={() => setInstallerStep(6)}
    >
      <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
        {/* Banner */}
        <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-slate-300">
            <CheckCircle2 className="w-4 h-4 text-[#3BF282]" />
            <span>
              {language === 'fa' ? (
                <>
                  <strong className="text-white font-mono">{selectedIds.length}</strong> از <strong className="text-white font-mono">{INITIAL_PROTOCOLS.length}</strong> پروتکل فعال است
                </>
              ) : (
                <>
                  <strong className="text-white">{selectedIds.length} of {INITIAL_PROTOCOLS.length}</strong> protocols enabled
                </>
              )}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => updateInstallerDraft(prev => ({ ...prev, selectedProtocolIds: INITIAL_PROTOCOLS.map(p => p.id) }))}
              className="text-xs text-[#3BF282] hover:underline font-semibold"
            >
              {language === 'fa' ? 'انتخاب همه' : 'Select All'}
            </button>
            <span className="text-slate-600">|</span>
            <button
              type="button"
              onClick={() => updateInstallerDraft(prev => ({ ...prev, selectedProtocolIds: ['vless-reality'] }))}
              className="text-xs text-slate-400 hover:text-white"
            >
              {language === 'fa' ? 'فقط REALITY' : 'REALITY Only'}
            </button>
          </div>
        </div>

        {/* Group 1: XRAY Core Inbounds */}
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-white uppercase tracking-wider">
              {language === 'fa' ? 'پروتکل‌های هسته Xray (ضد فیلترینگ و استتار ترافیک)' : 'Xray Core Transports (Anti-Censorship)'}
            </span>
            <span className="text-[10px] bg-[#3BF282]/10 text-[#3BF282] px-2 py-0.5 rounded font-mono">
              Xray v1.8+
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {xrayProtocols.map(proto => renderProtocolCard(proto))}
          </div>
        </div>

        {/* Group 2: Kernel & Standard Transports */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-white uppercase tracking-wider">
              {language === 'fa' ? 'پروتکل‌های هسته لینوکس و تانل استاندارد' : 'Kernel & Tunnel Transports'}
            </span>
            <span className="text-[10px] bg-slate-800 text-slate-300 px-2 py-0.5 rounded font-mono">
              Universal Standards
            </span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {otherProtocols.map(proto => renderProtocolCard(proto))}
          </div>
        </div>
      </div>

      {/* Protocol Inspection Modal */}
      {inspectingProtocol && (
        <Modal
          isOpen={true}
          onClose={() => setInspectingProtocol(null)}
          title={language === 'fa' ? `پیکربندی پروتکل: ${inspectingProtocol.name}` : `Protocol Configuration: ${inspectingProtocol.name}`}
          maxWidth="lg"
        >
          <div className="space-y-4 text-xs" dir={isRtl ? 'rtl' : 'ltr'}>
            <p className="text-slate-300 leading-relaxed">
              {inspectingProtocol.description}
            </p>

            <div className="grid grid-cols-2 gap-2 p-3 bg-black/40 rounded-lg border border-white/5 font-mono">
              <div>{language === 'fa' ? 'پورت پیش‌فرض: ' : 'Default Port: '}<strong className="text-white">{inspectingProtocol.defaultPort}</strong></div>
              <div>{language === 'fa' ? 'نوع انتقال: ' : 'Transport: '}<strong className="text-white">{inspectingProtocol.transport}</strong></div>
              <div>{language === 'fa' ? 'امنیت و استتار: ' : 'Security: '}<strong className="text-[#3BF282]">{inspectingProtocol.security}</strong></div>
              <div>{language === 'fa' ? 'دسته‌بندی: ' : 'Category: '}<strong className="text-white uppercase">{inspectingProtocol.category}</strong></div>
            </div>

            <div>
              <span className="font-bold text-slate-400 block mb-1">
                {language === 'fa' ? 'ساختار تولید شده اینباند سرور (Xray Schema):' : 'Generated Server Inbound Schema Template:'}
              </span>
              <pre
                dir="ltr"
                className="p-3 bg-black/60 rounded-lg border border-white/10 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-48 scrollbar-thin text-left"
              >
                {inspectingProtocol.rawConfigTemplate}
              </pre>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setInspectingProtocol(null)}
                className="px-4 py-2 rounded-xl bg-[#3BF282] text-slate-950 font-bold text-xs"
              >
                {language === 'fa' ? 'بستن پنجره' : 'Close Inspector'}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </InstallerShell>
  );
};
