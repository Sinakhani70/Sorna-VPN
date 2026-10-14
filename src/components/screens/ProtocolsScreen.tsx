import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { ProtocolDefinition } from '../../types';
import { XrayInbound } from '../../types/xray';
import { Modal } from '../common/Modal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { xrayInboundService } from '../../services/xrayInboundService';
import {isLiveServer} from '../../services/liveMode';
import {liveRpc} from '../../services/liveRpc';
import { XrayInboundList } from '../inbounds/XrayInboundList';
import { XrayTemplatesView } from '../inbounds/XrayTemplatesView';
import { XrayInboundDrawer } from '../inbounds/XrayInboundDrawer';
import { WireguardSetupView } from '../protocols/WireguardSetupView';
import { SshSetupView } from '../protocols/SshSetupView';
import {TunnelProtocolRoutes} from '../protocols/TunnelProtocolRoutes';
import {liveServerDetected} from '../../services/liveMode';
import { 
  Shield, 
  Lock, 
  Network, 
  RotateCcw, 
  Eye, 
  Trash2, 
  Copy, 
  Check, 
  Server, 
  Zap, 
  Layers, 
  Sparkles, 
  Sliders, 
  CheckCircle2, 
  Radio, 
  FileCode, 
  ArrowRight, 
  Terminal, 
  Settings
} from 'lucide-react';

export const ProtocolsScreen: React.FC = () => {
  const { 
    protocols, 
    toggleProtocol, 
    addProtocol, 
    deleteProtocol, 
    servers, 
    language, 
    setToast,
    experience,
    setWebScreen,
    setWindowsScreen
  } = useApp();

  // Active Screen Sub-tab
  const [activeSubTab, setActiveSubTab] = useState<'inbounds' | 'templates' | 'wireguard' | 'ssh' | 'presets'>('inbounds');

  // Inbounds State (Driven by xrayInboundService)
  const [inbounds, setInbounds] = useState<XrayInbound[]>(() => xrayInboundService.getInbounds());
  useEffect(()=>{
    let active=true;
    xrayInboundService.listInbounds().then(rows=>{if(active)setInbounds(rows);}).catch(error=>{if(active){setInbounds([]);setToast(String(error.message || error));}});
    return ()=>{active=false;};
  },[protocols]);

  // Inbound Drawer State
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [editingInbound, setEditingInbound] = useState<XrayInbound | null>(null);

  // Inspector & Delete Modals for System Presets
  const [inspectingProto, setInspectingProto] = useState<ProtocolDefinition | null>(null);
  const [deleteTargetId, setDeleteTargetId] = useState<string | null>(null);
  const [copiedPreview, setCopiedPreview] = useState(false);

  const handleUpdateInbounds = (nextInbounds: XrayInbound[]) => {
    setInbounds(nextInbounds);
  };

  const handleOpenCreateDrawer = () => {
    setEditingInbound(null);
    setIsDrawerOpen(true);
  };

  const handleOpenEditDrawer = (ib: XrayInbound) => {
    setEditingInbound(ib);
    setIsDrawerOpen(true);
  };

  const handleSaveInbound = (saved: XrayInbound) => {
    setInbounds(xrayInboundService.getInbounds());
    setToast(language === 'fa' ? `اینباند ${saved.tag} با موفقیت ذخیره شد` : `Inbound ${saved.tag} saved successfully`);
  };

  const handleUseTemplate = (inbound: XrayInbound) => {
    setEditingInbound(inbound);
    setIsDrawerOpen(true);
    setToast(language === 'fa' ? `قالب ${inbound.tag} بارگذاری شد - آماده ذخیره` : `Template loaded for ${inbound.tag}`);
  };

  const handleRestartCore = async () => {
    if(await isLiveServer()) {
      try {
        await liveRpc('restartXrayServices');setInbounds(await xrayInboundService.listInbounds());
        setToast(language==='fa'?'سرویس نصب‌شده Xray راه‌اندازی شد':'Installed Xray service restarted');
      }catch(error){setToast(error instanceof Error?error.message:String(error));}
      return;
    }
    setToast(language === 'fa' ? 'تنظیمات اینباندهای هسته Xray مجدداً بارگذاری شدند' : 'Reloaded Xray Core with updated inbounds config');
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedPreview(true);
    setTimeout(() => setCopiedPreview(false), 2000);
    setToast(language === 'fa' ? 'کانفیگ JSON در کلیپ‌بورد کپی شد' : 'JSON config copied to clipboard');
  };

  const handleNavigateToClients = () => {
    if (experience === 'web-admin') {
      setWebScreen('clients');
    } else {
      setWindowsScreen('clients');
    }
  };

  const pendingCount = inbounds.filter(i => i.healthStatus === 'pending-apply').length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Shield className="w-6 h-6 text-[#3BF282]" />
            <span>
              {language === 'fa' ? 'مدیریت پیشرفته اینباندهای Xray و پروتکل‌ها' : 'Xray Inbound Manager & Protocols'}
            </span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {language === 'fa' 
              ? 'پیکربندی داینامیک لیسنرهای Xray، استتار REALITY، مدیریت کاربران و تانل‌های Dropbear بر اساس معماری MHSanaei/3x-ui'
              : 'Capability-driven Xray inbound listeners, REALITY camouflage, multi-client quotas, and kernel transports.'}
          </p>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap self-start sm:self-auto">
          <button
            type="button"
            onClick={handleRestartCore}
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/10 transition-colors"
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#3BF282]" />
            <span>{language === 'fa' ? 'بارگذاری مجدد سرویس‌ها' : 'Reload Inbound Daemons'}</span>
          </button>
        </div>
      </div>

      {/* Navigation Sub-Tabs */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-3 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveSubTab('inbounds')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            activeSubTab === 'inbounds'
              ? 'bg-[#3BF282] text-slate-950 shadow-md shadow-[#3BF282]/10'
              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>{language === 'fa' ? 'لیسنده‌های فعال Xray (اینباندها)' : 'Xray Inbound Listeners'}</span>
          {pendingCount > 0 && (
            <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-mono font-bold ${
              activeSubTab === 'inbounds' ? 'bg-black/20 text-slate-950' : 'bg-amber-500/20 text-amber-300'
            }`}>
              {pendingCount}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('templates')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            activeSubTab === 'templates'
              ? 'bg-[#3BF282] text-slate-950 shadow-md shadow-[#3BF282]/10'
              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>{language === 'fa' ? 'قالب‌های آماده اینباند (Templates)' : 'Inbound Templates'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('wireguard')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            activeSubTab === 'wireguard'
              ? 'bg-[#3BF282] text-slate-950 shadow-md shadow-[#3BF282]/10'
              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Radio className="w-4 h-4" />
          <span>{language === 'fa' ? 'پیکربندی WireGuard' : 'WireGuard Setup'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('ssh')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            activeSubTab === 'ssh'
              ? 'bg-blue-600 text-white shadow-md shadow-blue-600/20'
              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Terminal className="w-4 h-4" />
          <span>{language === 'fa' ? 'اینباندهای SSH & BadVPN' : 'SSH Inbounds & BadVPN'}</span>
          <span className="px-1.5 py-0.2 rounded-full text-[10px] font-mono bg-white/20">
            :7300
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab('presets')}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            activeSubTab === 'presets'
              ? 'bg-[#3BF282] text-slate-950 shadow-md shadow-[#3BF282]/10'
              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>{language === 'fa' ? 'معماری پروتکل‌های سیستم (Sorna)' : 'System Protocol Catalog'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-white/10 text-[10px] font-mono">
            {protocols.length}
          </span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: XRAY INBOUND MANAGER */}
      {/* ========================================================================= */}
      {liveServerDetected()&&(activeSubTab==='inbounds'||activeSubTab==='wireguard')&&<TunnelProtocolRoutes key={activeSubTab} kind={activeSubTab==='wireguard'?'wireguard':'xray'} language={language}/>}
      {liveServerDetected()&&activeSubTab==='presets'&&protocols.some(protocol=>protocol.id==='hysteria2')&&<TunnelProtocolRoutes kind="hysteria2" language={language}/>}
      {activeSubTab === 'inbounds' && (
        <XrayInboundList
          inbounds={inbounds}
          servers={servers}
          language={language}
          onUpdateInbounds={handleUpdateInbounds}
          onSelectTemplate={(tplId) => {
            const tpl = xrayInboundService.getTemplates().find(t => t.id === tplId);
            if (tpl) {
              const ib = xrayInboundService.instantiateTemplate(tpl, servers[0]?.id || 'srv-de-01');
              handleUseTemplate(ib);
            }
          }}
        />
      )}

      {/* ========================================================================= */}
      {/* TAB 2: TEMPLATES & PRESETS */}
      {/* ========================================================================= */}
      {activeSubTab === 'templates' && (
        <XrayTemplatesView
          language={language}
          onUseTemplate={handleUseTemplate}
        />
      )}

      {/* ========================================================================= */}
      {/* TAB 3: WIREGUARD SERVER & CLIENT SETUP */}
      {/* ========================================================================= */}
      {activeSubTab === 'wireguard' && (
        <WireguardSetupView
          language={language}
          onToast={setToast}
          serverIp={servers[0]?.ip}
          onNavigateToClients={handleNavigateToClients}
        />
      )}

      {/* ========================================================================= */}
      {/* TAB 4: SSH & BADVPN UDPGW SETUP (BASE INBOUNDS & SYNCED CLIENTS) */}
      {/* ========================================================================= */}
      {activeSubTab === 'ssh' && (
        <SshSetupView
          language={language}
          onToast={setToast}
          serverIp={servers[0]?.ip}
          onNavigateToClients={handleNavigateToClients}
        />
      )}

      {/* ========================================================================= */}
      {/* TAB 5: SYSTEM PROTOCOL CATALOG (PRESERVES EXISTING SORNA ARCHITECTURE) */}
      {/* ========================================================================= */}
      {activeSubTab === 'presets' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <p>
              {language === 'fa'
                ? 'کاتالوگ و سرویس‌های پایه‌ای نصب‌شده روی سیستم شامل Xray، WireGuard کرنل لینوکس و تانل Dropbear SSH + BadVPN.'
                : 'Foundational protocol modules registered within the Sorna cluster architecture.'}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {protocols.map(proto => (
              <GlassCard key={proto.id} className="flex flex-col justify-between p-4 relative group">
                <div>
                  {/* Card Header */}
                  <div className="flex items-start justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2.5">
                      <div className={`w-9 h-9 rounded-xl flex items-center justify-center ${
                        proto.enabled ? 'bg-[#3BF282]/15 text-[#3BF282]' : 'bg-white/5 text-slate-500'
                      }`}>
                        {proto.category === 'xray' ? <Lock className="w-4 h-4" /> : <Network className="w-4 h-4" />}
                      </div>
                      <div>
                        <h3 className="text-sm font-bold text-white leading-snug">{proto.name}</h3>
                        <span className="text-[11px] font-mono text-slate-400">
                          Port: <strong className="text-white">{proto.defaultPort}</strong>
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="relative inline-flex items-center cursor-pointer">
                        <input
                          type="checkbox"
                          checked={proto.enabled}
                          onChange={() => toggleProtocol(proto.id)}
                          className="sr-only peer"
                        />
                        <div className="w-9 h-5 bg-slate-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-[#3BF282]"></div>
                      </label>
                    </div>
                  </div>

                  {/* Description */}
                  <p className="text-xs text-slate-400 leading-relaxed mb-3">
                    {proto.description}
                  </p>

                  {/* Badges */}
                  <div className="flex flex-wrap gap-1.5 mb-3 font-mono text-[10px]">
                    <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300">
                      {proto.transport}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[#3BF282]">
                      {proto.security}
                    </span>
                    <span className="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-blue-400">
                      {proto.category.toUpperCase()}
                    </span>
                  </div>
                </div>

                {/* Footer specs & Actions */}
                <div className="pt-3 border-t border-white/10 flex items-center justify-between text-xs">
                  <span className={`flex items-center gap-1 font-mono text-[11px] ${
                    proto.enabled ? 'text-[#3BF282]' : 'text-slate-500'
                  }`}>
                    <span className={`w-1.5 h-1.5 rounded-full ${
                      proto.enabled ? 'bg-[#3BF282]' : 'bg-slate-600'
                    }`} />
                    {proto.enabled 
                      ? (language === 'fa' ? 'سرویس فعال' : 'Listening') 
                      : (language === 'fa' ? 'غیرفعال' : 'Disabled')}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setInspectingProto(proto)}
                      className="text-slate-400 hover:text-white p-1 rounded transition-colors"
                      title={language === 'fa' ? 'مشاهده مشخصات JSON' : 'Inspect JSON Spec'}
                    >
                      <Eye className="w-3.5 h-3.5" />
                    </button>

                    {protocols.length > 3 && (
                      <button
                        type="button"
                        onClick={() => setDeleteTargetId(proto.id)}
                        className="text-slate-500 hover:text-rose-400 p-1 rounded transition-colors"
                        title={language === 'fa' ? 'حذف اینباند' : 'Delete Inbound'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </GlassCard>
            ))}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* SHARED ADVANCED INBOUND DRAWER (MODAL / SLIDE-OVER) */}
      {/* ========================================================================= */}
      {isDrawerOpen && (
        <XrayInboundDrawer
          isOpen={isDrawerOpen}
          editingInbound={editingInbound}
          existingInbounds={inbounds}
          servers={servers}
          language={language}
          onClose={() => {
            setIsDrawerOpen(false);
            setEditingInbound(null);
          }}
          onSave={handleSaveInbound}
        />
      )}

      {/* ========================================================================= */}
      {/* PROTOCOL INSPECTOR MODAL */}
      {/* ========================================================================= */}
      {inspectingProto && (
        <Modal
          isOpen={true}
          onClose={() => setInspectingProto(null)}
          title={`${language === 'fa' ? 'مشخصات فنی اینباند:' : 'Protocol Inbound Specification:'} ${inspectingProto.name}`}
          maxWidth="lg"
        >
          <div className="space-y-4 text-xs">
            <div className="p-3 bg-black/50 rounded-xl border border-white/5 grid grid-cols-2 gap-3 font-mono">
              <div>Bound Port: <strong className="text-white">{inspectingProto.defaultPort}</strong></div>
              <div>Transport Layer: <strong className="text-white">{inspectingProto.transport}</strong></div>
              <div>Encryption: <strong className="text-[#3BF282]">{inspectingProto.security}</strong></div>
              <div>Core Subsystem: <strong className="text-white uppercase">{inspectingProto.category}</strong></div>
            </div>

            <div>
              <div className="flex items-center justify-between text-slate-400 font-bold mb-1">
                <span>{language === 'fa' ? 'بلوک پیکربندی Xray Inbound:' : 'Xray Inbounds Runtime JSON Block:'}</span>
                <button
                  type="button"
                  onClick={() => copyToClipboard(inspectingProto.rawConfigTemplate || '')}
                  className="flex items-center gap-1 text-[11px] font-mono text-[#3BF282] hover:underline"
                >
                  <Copy className="w-3 h-3" />
                  <span>{language === 'fa' ? 'کپی پیکربندی' : 'Copy Config'}</span>
                </button>
              </div>
              <pre
                dir="ltr"
                className="p-3 rounded-xl bg-black/80 border border-white/10 text-emerald-400 font-mono text-[11px] max-h-60 overflow-y-auto"
              >
                {inspectingProto.rawConfigTemplate}
              </pre>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setInspectingProto(null)}
                className="px-4 py-2 rounded-xl bg-[#3BF282] text-slate-950 font-bold text-xs"
              >
                {language === 'fa' ? 'بستن' : 'Done'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete Confirmation */}
      {deleteTargetId && (
        <ConfirmDialog
          isOpen={true}
          title={language === 'fa' ? 'حذف اینباند پروتکل' : 'Decommission Inbound Listener'}
          message={language === 'fa' 
            ? 'آیا از حذف این لیسنر پروتکل از هسته Xray اطمینان دارید؟ تمامی ارتباطات متصل به این پورت قطع خواهند شد.'
            : 'Are you sure you want to remove this inbound daemon listener from the core config? Active clients connected to this port will be disconnected.'}
          confirmLabel={language === 'fa' ? 'حذف اینباند' : 'Delete Inbound'}
          isDestructive={true}
          onConfirm={async () => {
            await deleteProtocol(deleteTargetId);
            setDeleteTargetId(null);
          }}
          onClose={() => setDeleteTargetId(null)}
        />
      )}
    </div>
  );
};
