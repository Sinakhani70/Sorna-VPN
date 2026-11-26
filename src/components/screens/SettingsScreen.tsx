import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { TechnicalValue } from '../common/TechnicalValue';
import { Modal } from '../common/Modal';
import { 
  Settings, 
  Save, 
  Globe, 
  ShieldCheck, 
  Lock, 
  Server, 
  Sliders, 
  Key, 
  RefreshCw, 
  Eye, 
  EyeOff, 
  AlertTriangle, 
  CheckCircle2, 
  Layers, 
  Sparkles, 
  Languages, 
  Activity, 
  Info,
  Check,
  Zap,
  ArrowRight,
  Database
} from 'lucide-react';
import { DnsPresetId } from '../../types';
import {liveRpc} from '../../services/liveRpc';
import {liveServerDetected} from '../../services/liveMode';

export const SettingsScreen: React.FC = () => {
  const { 
    globalDns, 
    updateGlobalDns, 
    testGlobalDns, 
    panelAccess, 
    updatePanelAccess, 
    language, 
    setLanguage, 
    mode, 
    setMode, 
    setToast,
    t,
    isRtl
  } = useApp();

  const [activeTab, setActiveTab] = useState<'dns' | 'panel' | 'general' | 'network' | 'api'>('dns');

  // DNS State
  const [dnsPreset, setDnsPreset] = useState<DnsPresetId>(globalDns.preset);
  const [primaryDns, setPrimaryDns] = useState(globalDns.primaryDns);
  const [secondaryDns, setSecondaryDns] = useState(globalDns.secondaryDns);
  const [enableDoh, setEnableDoh] = useState(globalDns.enableDoh);
  const [enableDot, setEnableDot] = useState(globalDns.enableDot);
  const [dohUrl,setDohUrl]=useState(globalDns.dohUrl || '');
  const [dotServer,setDotServer]=useState(globalDns.dotServer || '');
  const [isSavingDns,setIsSavingDns]=useState(false);
  const dnsDirty=dnsPreset!==globalDns.preset || primaryDns!==globalDns.primaryDns || secondaryDns!==globalDns.secondaryDns || enableDoh!==globalDns.enableDoh || enableDot!==globalDns.enableDot || dohUrl!==(globalDns.dohUrl || '') || dotServer!==(globalDns.dotServer || '');
  const [isTestingDns, setIsTestingDns] = useState(false);
  const [dnsTestResult, setDnsTestResult] = useState<{ success: boolean; latency: number } | null>(null);
  useEffect(() => {
    setDnsPreset(globalDns.preset);setPrimaryDns(globalDns.primaryDns);setSecondaryDns(globalDns.secondaryDns);
    setEnableDoh(globalDns.enableDoh);setEnableDot(globalDns.enableDot);
    setDohUrl(globalDns.dohUrl || '');setDotServer(globalDns.dotServer || '');
    setDnsTestResult(null);
  }, [globalDns.preset,globalDns.primaryDns,globalDns.secondaryDns,globalDns.enableDoh,globalDns.enableDot,globalDns.dohUrl,globalDns.dotServer]);

  // Panel Access State
  const [panelUsername, setPanelUsername] = useState(panelAccess.username);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [panelPort, setPanelPort] = useState(panelAccess.port);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  useEffect(() => {
    setPanelUsername(panelAccess.username);
    setPanelPort(panelAccess.port);
  }, [panelAccess.username, panelAccess.port]);

  // General & Network State
  const [clusterName, setClusterName] = useState('Sorna Primary Production');
  const [bbrEnabled, setBbrEnabled] = useState(true);
  const [autoBackup, setAutoBackup] = useState(true);
  const [apiToken, setApiToken] = useState('');
  const [apiAccess,setApiAccess]=useState<{enabled:boolean;createdAt:number|null;expiresAt:number|null;methods:string[]}|null>(null);
  const [apiBusy,setApiBusy]=useState(false);
  const [apiError,setApiError]=useState('');
  useEffect(()=>{
    if(activeTab!=='api')return;
    let active=true;
    setApiToken('');setApiError('');setApiAccess(null);
    if(!liveServerDetected()){setApiError(isRtl?'سرور متصل لازم است':'A connected server is required');return;}
    setApiBusy(true);
    liveRpc<typeof apiAccess>('getApiAccess').then(value=>{if(active)setApiAccess(value);})
      .catch(error=>{if(active)setApiError(String(error));}).finally(()=>{if(active)setApiBusy(false);});
    return()=>{active=false;};
  },[activeTab]);

  // DNS Preset Mapper
  const handleSelectPreset = (preset: DnsPresetId) => {
    if(isSavingDns || isTestingDns)return;
    setDnsPreset(preset);
    setDnsTestResult(null);
    if(preset==='system' || preset==='nextdns'){setEnableDoh(false);setEnableDot(false);}
    if (preset === 'system') {
      setPrimaryDns('127.0.0.53');
      setSecondaryDns('');
    } else if (preset === 'google') {
      setPrimaryDns('8.8.8.8');
      setSecondaryDns('8.8.4.4');
    } else if (preset === 'cloudflare') {
      setPrimaryDns('1.1.1.1');
      setSecondaryDns('1.0.0.1');
    } else if (preset === 'nextdns') {
      setPrimaryDns('45.90.28.0');
      setSecondaryDns('45.90.30.0');
    } else if (preset === 'adguard') {
      setPrimaryDns('94.140.14.14');
      setSecondaryDns('94.140.15.15');
    }
  };

  const handleSaveDns = async () => {
    if(isSavingDns || isTestingDns)return;
    setIsSavingDns(true);setDnsTestResult(null);
    try{await updateGlobalDns({
      preset: dnsPreset,
      primaryDns,
      secondaryDns,
      enableDoh,
      enableDot,
      customServers:[],dohUrl,dotServer
    });}catch(error){setToast(error instanceof Error?error.message:'DNS update failed');}
    finally{setIsSavingDns(false);}
  };

  const handleRunDnsTest = async () => {
    if(isTestingDns || isSavingDns || dnsDirty)return;
    setIsTestingDns(true);
    setDnsTestResult(null);
    try {
      const res = await testGlobalDns();
      setDnsTestResult({ success: res.success, latency: res.latencyMs });
    } catch (error) {
      setDnsTestResult({success: false, latency: 0});
      setToast(error instanceof Error ? error.message : 'DNS test failed');
    } finally {
      setIsTestingDns(false);
    }
  };

  // Password Strength Calculation
  const getPasswordStrength = (pass: string): { score: number; label: string; color: string } => {
    if (!pass) return { score: 0, label: '', color: 'bg-slate-700' };
    let score = 0;
    if (pass.length >= 8) score += 1;
    if (pass.length >= 12) score += 1;
    if (/[A-Z]/.test(pass) && /[a-z]/.test(pass)) score += 1;
    if (/[0-9]/.test(pass)) score += 1;
    if (/[^A-Za-z0-9]/.test(pass)) score += 1;

    if (score <= 1) return { score: 1, label: t('panel.strWeak'), color: 'bg-red-500' };
    if (score <= 2) return { score: 2, label: t('panel.strFair'), color: 'bg-amber-500' };
    if (score <= 4) return { score: 3, label: t('panel.strStrong'), color: 'bg-[#3BF282]' };
    return { score: 4, label: t('panel.strVeryStrong'), color: 'bg-emerald-400' };
  };

  const passStrength = getPasswordStrength(newPassword);
  const passwordMismatch = newPassword && confirmPassword && newPassword !== confirmPassword;
  
  // Port conflict check (standard reserved ports)
  const reservedPorts = [22, 80, 443, 53, 51820, 1194];
  const isPortConflict = reservedPorts.includes(panelPort);

  const handleConfirmPanelSave = async () => {
    setIsConfirmModalOpen(false);
    const result = await updatePanelAccess({
      username: panelUsername,
      port: panelPort
    }, newPassword || undefined);
    setToast(result.message);
    if (!result.success) return;
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
  };

  const handleGenerateNewToken = async () => {
    if(apiBusy)return;
    setApiBusy(true);setApiError('');setApiToken('');
    try{
      const value=await liveRpc<NonNullable<typeof apiAccess>&{token:string}>('rotateApiToken');
      setApiToken(value.token);setApiAccess(value);
      setToast(isRtl?'توکن جدید صادر و توکن قبلی باطل شد':'New token issued; previous token revoked');
    }catch(error){setApiError(String(error));}
    finally{setApiBusy(false);}
  };
  const handleRevokeToken = async () => {
    if(apiBusy)return;
    setApiBusy(true);setApiError('');
    try{setApiAccess(await liveRpc<NonNullable<typeof apiAccess>>('revokeApiToken'));setApiToken('');}
    catch(error){setApiError(String(error));}
    finally{setApiBusy(false);}
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Settings className="w-6 h-6 text-[#3BF282]" />
            <span>{t('settings.title')}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1 max-w-3xl">
            {t('settings.subtitle')}
          </p>
        </div>

        {/* Tab Navigator */}
        <div className="flex items-center bg-black/40 p-1 rounded-xl border border-white/10 text-xs overflow-x-auto no-scrollbar">
          <button
            onClick={() => setActiveTab('dns')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all whitespace-nowrap ${
              activeTab === 'dns'
                ? 'bg-[#3BF282] text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{t('settings.tabDns')}</span>
          </button>

          <button
            onClick={() => setActiveTab('panel')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all whitespace-nowrap ${
              activeTab === 'panel'
                ? 'bg-[#3BF282] text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{t('settings.tabPanelAccess')}</span>
          </button>

          <button
            onClick={() => setActiveTab('general')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all whitespace-nowrap ${
              activeTab === 'general'
                ? 'bg-[#3BF282] text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            <span>{t('settings.tabGeneral')}</span>
          </button>

          <button
            onClick={() => setActiveTab('network')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all whitespace-nowrap ${
              activeTab === 'network'
                ? 'bg-[#3BF282] text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>{t('settings.tabNetwork')}</span>
          </button>

          <button
            onClick={() => setActiveTab('api')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all whitespace-nowrap ${
              activeTab === 'api'
                ? 'bg-[#3BF282] text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            <span>{t('settings.tabApi')}</span>
          </button>
        </div>
      </div>

      {/* TAB 1: GLOBAL DNS & INHERITANCE */}
      {activeTab === 'dns' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* DNS Main Settings */}
            <div className="lg:col-span-2 space-y-6">
              <GlassCard className="p-6 space-y-5">
                <div className="border-b border-white/5 pb-3 flex items-center justify-between">
                  <div>
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <Globe className="w-4 h-4 text-[#3BF282]" />
                      <span>{t('dns.title')}</span>
                    </h2>
                    <p className="text-xs text-slate-400 mt-1">
                      {t('dns.subtitle')}
                    </p>
                  </div>
                </div>

                {/* DNS Preset Selection */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-2">
                    {t('dns.presetLabel')}
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {[
                      { id: 'cloudflare', label: 'Cloudflare (1.1.1.1, 1.0.0.1)', desc: 'Fast & Private' },
                      { id: 'google', label: 'Google (8.8.8.8, 8.8.4.4)', desc: 'High Reliability' },
                      { id: 'nextdns', label: 'NextDNS (45.90.28.0, 45.90.30.0)', desc: 'Smart Anti-Filter' },
                      { id: 'adguard', label: 'AdGuard (94.140.14.14)', desc: 'Ad & Tracker Block' },
                      { id: 'system', label: 'Host System (/etc/resolv.conf)', desc: 'Local Node Default' },
                      { id: 'custom', label: 'Custom DNS Resolvers', desc: 'Manual IP Configuration' }
                    ].map(p => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectPreset(p.id as DnsPresetId)}
                        className={`p-3 rounded-xl text-left border transition-all flex items-start justify-between ${
                          dnsPreset === p.id
                            ? 'bg-[#3BF282]/15 border-[#3BF282] text-white shadow-sm'
                            : 'bg-[#0D1216] border-white/10 text-slate-300 hover:bg-white/5'
                        }`}
                      >
                        <div>
                          <div className="font-semibold text-xs text-white">{p.label}</div>
                          <div className="text-[10px] text-slate-400 mt-0.5">{p.desc}</div>
                        </div>
                        {dnsPreset === p.id && <Check className="w-4 h-4 text-[#3BF282] shrink-0" />}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Primary & Secondary DNS Inputs */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {t('dns.primaryDns')}
                    </label>
                    <input
                      type="text"
                      value={primaryDns}
                      onChange={(e) => {
                        setPrimaryDns(e.target.value);
                        setDnsPreset('custom');
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                      dir="ltr"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {t('dns.secondaryDns')}
                    </label>
                    <input
                      type="text"
                      value={secondaryDns}
                      onChange={(e) => {
                        setSecondaryDns(e.target.value);
                        setDnsPreset('custom');
                      }}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                      dir="ltr"
                    />
                  </div>
                </div>

                {/* Encrypted DNS Toggles */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/40 border border-white/5">
                    <div>
                      <div className="text-xs font-semibold text-white">{t('dns.dohTitle')}</div>
                      <div className="text-[10px] text-slate-400">{t('dns.dohDesc')}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={enableDoh}
                      disabled={dnsPreset==='system' || dnsPreset==='nextdns'}
                      onChange={(e) => setEnableDoh(e.target.checked)}
                      className="accent-[#3BF282] w-4 h-4 cursor-pointer"
                    />
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/40 border border-white/5">
                    <div>
                      <div className="text-xs font-semibold text-white">{t('dns.dotTitle')}</div>
                      <div className="text-[10px] text-slate-400">{t('dns.dotDesc')}</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={enableDot}
                      disabled={dnsPreset==='system' || dnsPreset==='nextdns'}
                      onChange={(e) => setEnableDot(e.target.checked)}
                      className="accent-[#3BF282] w-4 h-4 cursor-pointer"
                    />
                  </div>
                </div>

                {dnsPreset==='custom' && (enableDoh || enableDot) && <div className="space-y-3">
                  {enableDoh && <label className="block text-xs text-slate-300">DoH URL<input aria-label="DoH URL" value={dohUrl} onChange={event=>setDohUrl(event.target.value)} placeholder="https://resolver.example/dns-query" className="w-full mt-1 px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10" dir="ltr" /></label>}
                  {enableDot && <label className="block text-xs text-slate-300">DoT Host<input aria-label="DoT Host" value={dotServer} onChange={event=>setDotServer(event.target.value)} placeholder="resolver.example:853" className="w-full mt-1 px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10" dir="ltr" /></label>}
                </div>}
                <p className="text-xs text-slate-400">{dnsDirty ? (isRtl?'برای آزمون، ابتدا تغییرات را ذخیره کنید.':'Save changes before testing.') : (isRtl?'آزمون DNS روی سرور متصل و با تنظیمات ذخیره‌شده اجرا می‌شود.':'DNS is tested on the connected server using saved settings.')}</p>
                {/* Actions: Save DNS & Run Resolver Test */}
                <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-white/5">
                  <button
                    type="button"
                    onClick={handleSaveDns}
                    disabled={isSavingDns || isTestingDns}
                    className="px-4 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs flex items-center gap-2 transition-all shadow-md shadow-[#3BF282]/20"
                  >
                    <Save className="w-4 h-4" />
                    <span>{isSavingDns?t('common.loading'):t('common.save')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleRunDnsTest}
                    disabled={isTestingDns || isSavingDns || dnsDirty}
                    className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white font-medium text-xs flex items-center gap-2 border border-white/10 transition-colors"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isTestingDns ? 'animate-spin text-[#3BF282]' : ''}`} />
                    <span>{isTestingDns ? t('common.loading') : t('dns.testDnsBtn')}</span>
                  </button>

                  {dnsTestResult && (
                    <div role="status" className={`flex items-center gap-2 text-xs font-mono px-3 py-1.5 rounded-lg border ${dnsTestResult.success?'text-[#3BF282] bg-[#3BF282]/10 border-[#3BF282]/20':'text-red-400 bg-red-500/10 border-red-500/20'}`}>
                      {dnsTestResult.success?<CheckCircle2 className="w-4 h-4" />:<AlertTriangle className="w-4 h-4" />}
                      <span>{dnsTestResult.success?`${t('dns.testSuccess')} (${dnsTestResult.latency}ms)`:(isRtl?'آزمون DNS ناموفق بود؛ اتصال و تنظیمات سرور را بررسی کنید.':'DNS test failed; check the server connection and resolver settings.')}</span>
                    </div>
                  )}
                </div>
              </GlassCard>
            </div>

            {/* DNS Inheritance Hierarchy Visualizer */}
            <div className="space-y-4">
              <GlassCard className="p-5 space-y-4">
                <div className="flex items-center gap-2 text-[#3BF282] border-b border-white/5 pb-2">
                  <Layers className="w-4 h-4" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                    {t('dns.inheritanceTitle')}
                  </h3>
                </div>

                <p className="text-xs text-slate-400">
                  {t('dns.inheritanceDesc')}
                </p>

                {/* Precedence Levels */}
                <div className="space-y-2.5">
                  <div className="p-2.5 rounded-xl bg-[#0D1216] border border-white/5 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-sky-400">{t('dns.level1')}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/10 text-sky-400 font-mono font-semibold">Priority 1</span>
                    </div>
                    <div className="text-[11px] text-slate-400">{t('dns.level1Desc')}</div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-[#0D1216] border border-white/5 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-purple-400">{t('dns.level2')}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/10 text-purple-400 font-mono font-semibold">Priority 2</span>
                    </div>
                    <div className="text-[11px] text-slate-400">{t('dns.level2Desc')}</div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-[#0D1216] border border-white/5 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-amber-400">{t('dns.level3')}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/10 text-amber-400 font-mono font-semibold">Priority 3</span>
                    </div>
                    <div className="text-[11px] text-slate-400">{t('dns.level3Desc')}</div>
                  </div>

                  <div className="p-2.5 rounded-xl bg-[#0D1216] border border-[#3BF282]/30 bg-[#3BF282]/5 space-y-1">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[#3BF282]">{t('dns.level4')}</span>
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#3BF282]/20 text-[#3BF282] font-mono font-bold">Fallback</span>
                    </div>
                    <div className="text-[11px] text-slate-300">{t('dns.level4Desc')}</div>
                    <div className="text-[10px] text-[#3BF282] font-mono pt-1" dir="ltr">
                      Saved: {globalDns.preset==='system'?'Host system resolver':globalDns.enableDoh?(globalDns.dohUrl || `${globalDns.preset} DoH`):globalDns.enableDot?(globalDns.dotServer || `${globalDns.preset} DoT`):globalDns.primaryDns || globalDns.customServers?.join(', ') || 'Unavailable'}
                    </div>
                  </div>
                </div>
              </GlassCard>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PANEL ACCESS & CREDENTIALS */}
      {activeTab === 'panel' && (
        <div className="max-w-3xl space-y-6">
          <GlassCard className="p-6 space-y-5">
            <div className="border-b border-white/5 pb-3">
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <Lock className="w-4 h-4 text-[#3BF282]" />
                <span>{t('panel.title')}</span>
              </h2>
              <p className="text-xs text-slate-400 mt-1">
                {t('panel.subtitle')}
              </p>
            </div>

            {/* Warning Banner */}
            <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
              <span>{t('panel.sensitiveWarning')}</span>
            </div>

            <div className="space-y-4">
              {/* Username */}
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {t('panel.username')}
                </label>
                <input
                  type="text"
                  value={panelUsername}
                  onChange={(e) => setPanelUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                  dir="ltr"
                />
              </div>

              {/* Password Fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {t('panel.newPassword')}
                  </label>
                  <div className="relative">
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="••••••••••••"
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none pr-10"
                      dir="ltr"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-3 text-slate-500 hover:text-slate-300"
                    >
                      {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {t('panel.confirmPassword')}
                  </label>
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="••••••••••••"
                    className={`w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border text-white font-mono text-xs focus:outline-none ${
                      passwordMismatch ? 'border-red-500 focus:border-red-500' : 'border-white/10 focus:border-[#3BF282]'
                    }`}
                    dir="ltr"
                  />
                </div>
              </div>

              {/* Password Strength Bar */}
              {newPassword && (
                <div className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-400">{t('panel.passwordStrength')}: <strong className="text-white">{passStrength.label}</strong></span>
                  </div>
                  <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full ${passStrength.color} transition-all duration-300`}
                      style={{ width: `${(passStrength.score / 4) * 100}%` }}
                    />
                  </div>
                </div>
              )}

              {passwordMismatch && (
                <div className="text-xs text-red-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  <span>{t('panel.passwordMismatch')}</span>
                </div>
              )}

              {/* Panel Port */}
              <div className="pt-2">
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {t('panel.newPort')}
                </label>
                <div className="flex gap-3 items-center">
                  <input
                    type="number"
                    value={panelPort}
                    onChange={(e) => setPanelPort(parseInt(e.target.value) || 2055)}
                    min={1024}
                    max={65535}
                    className={`w-40 px-3.5 py-2.5 rounded-xl bg-[#0D1216] border font-mono text-xs text-white focus:outline-none ${
                      isPortConflict ? 'border-amber-500 focus:border-amber-500' : 'border-white/10 focus:border-[#3BF282]'
                    }`}
                    dir="ltr"
                  />
                  <div className="text-xs text-slate-400">
                    {isPortConflict ? (
                      <span className="text-amber-400">{t('panel.portConflict')}</span>
                    ) : (
                      <span className="text-[#3BF282]">{t('panel.portSafe')}</span>
                    )}
                  </div>
                </div>
              </div>

              {/* Submit */}
              <div className="pt-4">
                <button
                  type="button"
                  onClick={() => setIsConfirmModalOpen(true)}
                  disabled={Boolean(passwordMismatch)}
                  className="px-5 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs flex items-center gap-2 transition-all shadow-md shadow-[#3BF282]/20 disabled:opacity-50"
                >
                  <Save className="w-4 h-4" />
                  <span>{t('panel.saveBtn')}</span>
                </button>
              </div>
            </div>
          </GlassCard>
        </div>
      )}

      {/* TAB 3: GENERAL & CLUSTER */}
      {activeTab === 'general' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <GlassCard className="p-6 space-y-4">
            <div className="border-b border-white/5 pb-2">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                Cluster Identity & Display
              </h2>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Cluster Display Name
              </label>
              <input
                type="text"
                value={clusterName}
                onChange={(e) => setClusterName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Interface Language
                </label>
                <button
                  type="button"
                  onClick={() => setLanguage(language === 'en' ? 'fa' : 'en')}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs hover:bg-white/5 transition-colors flex items-center justify-between"
                >
                  <span>{language === 'en' ? 'English (LTR)' : 'فارسی (RTL)'}</span>
                  <Languages className="w-3.5 h-3.5 text-[#3BF282]" />
                </button>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  Interface Mode
                </label>
                <button
                  type="button"
                  onClick={() => setMode(mode === 'simple' ? 'advanced' : 'simple')}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs hover:bg-white/5 transition-colors flex items-center justify-between"
                >
                  <span>{mode === 'simple' ? 'Simple Mode' : 'Advanced Mode'}</span>
                  {mode === 'simple' ? <Sparkles className="w-3.5 h-3.5 text-amber-400" /> : <Layers className="w-3.5 h-3.5 text-sky-400" />}
                </button>
              </div>
            </div>

            {/* Daily Backups */}
            <div className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5 mt-4">
              <div>
                <div className="text-xs font-semibold text-white">Daily Encrypted Snapshot Backups</div>
                <div className="text-[10px] text-slate-400">Stores config states to /var/backups/sorna/</div>
              </div>
              <input
                type="checkbox"
                checked={autoBackup}
                onChange={(e) => setAutoBackup(e.target.checked)}
                className="accent-[#3BF282] w-4 h-4 cursor-pointer"
              />
            </div>
          </GlassCard>
        </div>
      )}

      {/* TAB 4: NETWORK & KERNEL */}
      {activeTab === 'network' && (
        <div className="max-w-2xl space-y-6">
          <GlassCard className="p-6 space-y-4">
            <div className="border-b border-white/5 pb-2">
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                Linux Kernel & Network Tuning
              </h2>
            </div>

            <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/40 border border-white/5">
              <div>
                <div className="text-xs font-semibold text-white">Google BBR TCP Congestion Control</div>
                <div className="text-[10px] text-slate-400">Improves high-loss bandwidth throughput significantly on long-distance tunnels</div>
              </div>
              <input
                type="checkbox"
                checked={bbrEnabled}
                onChange={(e) => setBbrEnabled(e.target.checked)}
                className="accent-[#3BF282] w-4 h-4 cursor-pointer"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-300 mb-1">
                Sysctl Storage
              </label>
              <TechnicalValue value="/etc/sysctl.d/99-sorna-tuning.conf" canCopy={true} className="w-full text-xs" />
            </div>
          </GlassCard>
        </div>
      )}

      {/* TAB 5: REST API TOKENS */}
      {activeTab === 'api' && (
        <div className="max-w-2xl space-y-6">
          <GlassCard className="p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-white/5 pb-2">
              <div>
                <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                  REST API Automation Token
                </h2>
                <p className="text-xs text-slate-400 mt-0.5">
                  {isRtl?'دسترسی به موجودی و مدیریت حساب‌ها؛ توکن ۳۰ روز اعتبار دارد و فقط یک بار نمایش داده می‌شود.':'Inventory and account management access. Valid for 30 days; shown only once.'}
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateNewToken}
                disabled={apiBusy || !apiAccess}
                className="text-xs text-[#3BF282] hover:underline flex items-center gap-1 font-semibold"
              >
                <RefreshCw className="w-3 h-3" />
                <span>Rotate Token</span>
              </button>
            </div>

            <div>
              {apiError && <p role="alert" className="text-sm text-red-400">{apiError}</p>}
              <p className="text-xs text-slate-400">{apiBusy?'…':apiAccess?.enabled?(isRtl?'توکن فعال است':'Token active'):(isRtl?'توکن فعالی وجود ندارد':'No active token')}</p>
              {apiAccess?.enabled && apiAccess.expiresAt && <p className="text-xs text-slate-400">{isRtl?'انقضا: ':'Expires: '}{new Date(apiAccess.expiresAt*1000).toLocaleString()}</p>}
              {apiToken && <TechnicalValue value={apiToken} canCopy={true} masked={true} className="w-full justify-between" />}
              <p className="text-xs text-slate-400 mt-3">{isRtl?'فقط HTTPS؛ هدر Authorization: Bearer و درخواست POST به /api/rpc. توکن را در نشانی URL قرار ندهید.':'HTTPS only. Send Authorization: Bearer with POST /api/rpc. Never place tokens in URLs.'}</p>
              {apiAccess && <details className="text-xs text-slate-400 mt-3"><summary>{isRtl?'عملیات مجاز':'Allowed operations'}</summary><p className="font-mono break-all mt-2">{apiAccess.methods.join(', ')}</p></details>}
              <button type="button" disabled={apiBusy || !apiAccess?.enabled} onClick={handleRevokeToken} className="text-xs text-red-400 mt-4 disabled:opacity-40">{isRtl?'ابطال توکن':'Revoke Token'}</button>
            </div>
          </GlassCard>
        </div>
      )}

      {/* Panel Access Confirmation Modal */}
      {isConfirmModalOpen && (
        <Modal
          isOpen={true}
          onClose={() => setIsConfirmModalOpen(false)}
          title={t('panel.confirmModalTitle')}
        >
          <div className="space-y-4 text-xs">
            <p className="text-slate-300">
              {t('panel.confirmModalDesc')}
            </p>

            <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-1 font-mono">
              <div>Username: <strong className="text-white">{panelUsername}</strong></div>
              <div>Web HTTPS Port: <strong className="text-[#3BF282]">{panelPort}</strong></div>
              {newPassword && <div>Password: <strong className="text-amber-400">[Updated]</strong></div>}
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsConfirmModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white font-medium text-xs transition-colors"
              >
                {t('common.cancel')}
              </button>
              <button
                type="button"
                onClick={handleConfirmPanelSave}
                className="px-4 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs transition-all shadow-md shadow-[#3BF282]/20"
              >
                {t('common.confirm')}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
