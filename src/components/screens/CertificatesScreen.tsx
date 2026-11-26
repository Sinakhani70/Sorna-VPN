import React, { useState, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { Modal } from '../common/Modal';
import { TechnicalValue } from '../common/TechnicalValue';
import { 
  Lock, 
  Plus, 
  RefreshCw, 
  CheckCircle2, 
  AlertTriangle, 
  Globe, 
  Server, 
  Mail, 
  Key, 
  Sparkles, 
  ShieldCheck, 
  Calendar, 
  Clock, 
  ArrowRight, 
  ExternalLink,
  Trash2,
  Sliders,
  Radio,
  FileCode,
  Info,
  Copy,
  Check,
  Zap,
  Activity,
  AlertCircle,
  Cpu,
  Layers,
  Edit3
} from 'lucide-react';
import { 
  SSLCertificate, 
  DnsValidationStatus, 
  ManagedDomain, 
  ManagedDomainWorkflowState, 
  ManagedDomainError, 
  DnsResolverDiagnostic,
  AcmeChallengeType
} from '../../types';

export const CertificatesScreen: React.FC = () => {
  const { 
    certificates, 
    managedDomains,
    servers, 
    mode,
    issueUserDomainCert, 
    createManagedDomain,
    checkManagedDomainDns,
    renewManagedDomain,
    regenerateManagedDomain,
    deleteManagedDomain,
    getManagedDomainDiagnostics,
    renewCertificate, 
    revokeCertificate,
    validateCertDns,
    toggleCertAutoRenew,
    setToast,
    t,
    isRtl
  } = useApp();

  const [activeTab, setActiveTab] = useState<'managed-free-domain' | 'user-domain' | 'catalog'>('managed-free-domain');
  const [provisionMode, setProvisionMode] = useState<'simple' | 'advanced'>('simple');
  
  // Mode A Form State
  const [userDomain, setUserDomain] = useState('');
  const [userServerId, setUserServerId] = useState(servers[0]?.id || 'srv-de-01');
  const [userEmail, setUserEmail] = useState('admin@sorna-infra.net');
  const [userKeyType, setUserKeyType] = useState<'ECC-P256' | 'RSA-2048' | 'ECC-P384'>('ECC-P256');
  const [userAutoRenew, setUserAutoRenew] = useState(true);
  const [isValidatingDns, setIsValidatingDns] = useState(false);
  const [dnsValidationResult, setDnsValidationResult] = useState<DnsValidationStatus | null>(null);
  const [isIssuingUserCert, setIsIssuingUserCert] = useState(false);

  // Mode B Form State
  const [managedServerId, setManagedServerId] = useState(servers[0]?.id || 'srv-de-01');
  const [customServerIp, setCustomServerIp] = useState('');
  const [managedChallengeType, setManagedChallengeType] = useState<AcmeChallengeType>('HTTP-01');
  const [managedKeyType, setManagedKeyType] = useState<'ECC-P256' | 'RSA-2048' | 'ECC-P384'>('ECC-P256');
  const [managedAutoRenew, setManagedAutoRenew] = useState(true);
  const [customManagedDomain, setCustomManagedDomain] = useState('');
  const [isEditingDomain, setIsEditingDomain] = useState(false);

  // Mode B Interactive State Machine Execution State
  const [workflowState, setWorkflowState] = useState<ManagedDomainWorkflowState>('IDLE');
  const [workflowLogs, setWorkflowLogs] = useState<Array<{ time: string; text: string; state: ManagedDomainWorkflowState }>>([]);
  const [workflowError, setWorkflowError] = useState<ManagedDomainError | null>(null);
  const [showTechnicalError, setShowTechnicalError] = useState(false);
  const [isCopiedError, setIsCopiedError] = useState(false);
  const [managedBusy,setManagedBusy] = useState(false);
  const [provisionedDomain,setProvisionedDomain] = useState<ManagedDomain|null>(null);

  useEffect(()=>{
    if(servers.length && !servers.some(server=>server.id===managedServerId))setManagedServerId(servers[0].id);
  },[servers,managedServerId]);

  // Modals & Action States
  const [renewingId, setRenewingId] = useState<string | null>(null);
  const [checkingDnsId, setCheckingDnsId] = useState<string | null>(null);
  const [inspectCert, setInspectCert] = useState<SSLCertificate | null>(null);
  
  // Safe Migration / Regenerate Modal
  const [regenerateTargetDomain, setRegenerateTargetDomain] = useState<ManagedDomain | null>(null);
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [regenerateLogs, setRegenerateLogs] = useState<string[]>([]);

  // Safe Deletion & Dependency Check Modal
  const [deleteTargetDomain, setDeleteTargetDomain] = useState<ManagedDomain | null>(null);
  const [isDeletingDomain, setIsDeletingDomain] = useState(false);
  const [confirmUnbindCheckbox, setConfirmUnbindCheckbox] = useState(false);

  // Resolver Diagnostics Modal
  const [diagnosticsDomain, setDiagnosticsDomain] = useState<ManagedDomain | null>(null);
  const [diagnosticsList, setDiagnosticsList] = useState<DnsResolverDiagnostic[]>([]);
  const [isLoadingDiagnostics, setIsLoadingDiagnostics] = useState(false);

  const selectedUserServer = servers.find(s => s.id === userServerId) || servers[0];
  const selectedManagedServer = servers.find(s => s.id === managedServerId) || servers[0];
  const effectiveManagedIp = customServerIp || selectedManagedServer?.ip || '';

  const serverConfiguredDomain = certificates.find(c => c.serverId === managedServerId || c.serverId === 'main' || (effectiveManagedIp && c.serverIp === effectiveManagedIp))?.domain
    || selectedManagedServer?.domain
    || '';
  const defaultAutoDomain = serverConfiguredDomain || (effectiveManagedIp ? `sorna-${effectiveManagedIp.replaceAll('.', '-')}.traefik.me` : '');
  const effectiveDomain = customManagedDomain.trim() || defaultAutoDomain;

  // Mode A: DNS Validation
  const handleValidateDns = async () => {
    if (!userDomain) {
      setToast(isRtl ? 'لطفاً ابتدا نام دامنه را وارد نمایید' : 'Please enter a domain name first');
      return;
    }
    setIsValidatingDns(true);
    setDnsValidationResult(null);
    try {
      const res = await validateCertDns(userDomain, selectedUserServer?.ip);
      setDnsValidationResult(res);
      setToast(res === 'verified'
        ? (isRtl ? 'آدرس‌های دامنه با آدرس سرور مطابقت دارند' : 'Domain addresses match the server address')
        : (isRtl ? 'DNS دامنه هنوز با سرور مطابقت ندارد یا قابل بررسی نیست' : 'Domain DNS does not match the server or could not be resolved'));
    } catch (error) {
      setDnsValidationResult('failed');
      setToast(error instanceof Error ? error.message : 'DNS validation failed');
    } finally { setIsValidatingDns(false); }
  };

  // Mode A: Issue User Domain Certificate
  const handleIssueUserCert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userDomain) return;

    setIsIssuingUserCert(true);
    try {
      await issueUserDomainCert({
        domain: userDomain,
        serverId: userServerId,
        email: userEmail,
        autoRenew: userAutoRenew,
        keyType: userKeyType
      });
      setUserDomain('');
      setDnsValidationResult(null);
      setActiveTab('catalog');
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Certificate issuance failed');
    } finally {
      setIsIssuingUserCert(false);
    }
  };

  // Mode B: Interactive State Machine Runner for Managed Free Hostname
  const handleStartManagedProvisioning = async () => {
    if(managedBusy)return;
    setManagedBusy(true);
    setWorkflowState('GENERATING_HOSTNAME');
    setWorkflowError(null);
    setShowTechnicalError(false);
    setWorkflowLogs([]);
    setProvisionedDomain(null);

    const addLog = (state: ManagedDomainWorkflowState, text: string) => {
      const time = new Date().toTimeString().split(' ')[0];
      setWorkflowLogs(prev => [...prev, { time, text, state }]);
      setWorkflowState(state);
    };

    try {
      const serverSlug = selectedManagedServer?.name || 'Node';
      const locationCode = selectedManagedServer?.countryCode?.toLowerCase() || 'de';

      const created = await createManagedDomain(
        {
          serverId: managedServerId,
          publicIp: effectiveManagedIp,
          serverSlug,
          locationCode,
          challengeType: managedChallengeType,
          keyType: managedKeyType,
          autoRenew: managedAutoRenew,
          domain: effectiveDomain
        },
        (state, log, domain) => {
          if(domain)setProvisionedDomain(domain);
          addLog(state, log);
        }
      );
      setProvisionedDomain(created);
      setWorkflowState('ACTIVE');
    } catch (err: any) {
      const errorObj: ManagedDomainError = err.state ? err : {
        state: 'ACME_FAILED',
        humanReason: String(err?.message || err),
        humanReasonFa: String(err?.message || err),
        technicalDetails: String(err?.message || err),
        timestamp: new Date().toISOString(),
        suggestedAction: 'retry'
      };
      setWorkflowError(errorObj);
      setWorkflowState(errorObj.state);
    } finally {setManagedBusy(false);}
  };

  // Obtain Missing Certificate (from Existing Certificates list)
  const handleObtainMissingCert = async (cert: SSLCertificate) => {
    setRenewingId(cert.id);
    try {
      const isFree = cert.domain.endsWith('.sslip.io') || cert.domain.endsWith('.nip.io') || cert.domain.endsWith('.traefik.me') || cert.domain.endsWith('.a-i.sh') || cert.domain.endsWith('.a-i.st');
      if (isFree) {
        await createManagedDomain({
          serverId: cert.serverId || 'main',
          domain: cert.domain,
          publicIp: cert.serverIp,
          challengeType: 'HTTP-01',
          autoRenew: cert.autoRenew
        });
      } else {
        await issueUserDomainCert({
          domain: cert.domain,
          serverId: cert.serverId || 'main',
          autoRenew: cert.autoRenew,
          keyType: cert.keyType || 'ECC-P256'
        });
      }
      setToast(isRtl ? `گواهی TLS با موفقیت برای دامنه ${cert.domain} صادر شد` : `TLS certificate issued for ${cert.domain}`);
    } catch (error) {
      setToast(error instanceof Error ? error.message : String(error));
    } finally {
      setRenewingId(null);
    }
  };

  // Mode B: On-Demand DNS Check
  const handleCheckManagedDns = async (dom: ManagedDomain) => {
    setCheckingDnsId(dom.id);
    try {
      const res = await checkManagedDomainDns(dom.id);
      setToast(res.verified
        ? (isRtl ? `DNS تأیید شد — ${res.expectedIp}` : `DNS verified → ${res.expectedIp}`)
        : (isRtl ? 'DNS هنوز با سرور مطابقت ندارد' : 'DNS does not match the server yet'));
    } catch(error) {
      setToast(error instanceof Error ? error.message : 'DNS check failed');
    } finally {
      setCheckingDnsId(null);
    }
  };

  // Mode B: Open Safe Migration Modal
  const handleOpenRegenerateModal = (dom: ManagedDomain) => {
    setRegenerateTargetDomain(dom);
    setRegenerateLogs([]);
  };

  // Mode B: Run Safe Migration
  const handleExecuteSafeMigration = async () => {
    if (!regenerateTargetDomain) return;
    setIsRegenerating(true);
    setRegenerateLogs([]);

    try {
      await regenerateManagedDomain(regenerateTargetDomain.id, (_state, log) => {
        setRegenerateLogs(prev => [...prev, `[${new Date().toTimeString().split(' ')[0]}] ${log}`]);
      });
      setTimeout(() => {
        setRegenerateTargetDomain(null);
        setIsRegenerating(false);
      }, 1000);
    } catch (e: any) {
      setToast(isRtl ? 'خطا در مهاجرت هاست‌نیم' : 'Error during hostname migration');
      setIsRegenerating(false);
    }
  };

  // Mode B: Open Safe Deletion Modal
  const handleOpenDeleteModal = (dom: ManagedDomain) => {
    setDeleteTargetDomain(dom);
    setConfirmUnbindCheckbox(false);
  };

  // Mode B: Execute Safe Deletion
  const handleExecuteDeleteDomain = async () => {
    if (!deleteTargetDomain) return;
    setIsDeletingDomain(true);
    try {
      await deleteManagedDomain(deleteTargetDomain.id, { force: true, unbindProtocols: true });
      setDeleteTargetDomain(null);
    } finally {
      setIsDeletingDomain(false);
    }
  };

  // Open Resolver Diagnostics
  const handleOpenDiagnostics = async (dom: ManagedDomain) => {
    setDiagnosticsDomain(dom);
    setIsLoadingDiagnostics(true);
    try {
      const list = await getManagedDomainDiagnostics(dom.hostname, dom.publicIp);
      setDiagnosticsList(list);
    } finally {
      setIsLoadingDiagnostics(false);
    }
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    setToast(isRtl ? 'در حافظه کپی شد' : 'Copied to clipboard');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Lock className="w-6 h-6 text-[#3BF282]" />
            <span>{t('certs.title')}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1 max-w-3xl">
            {t('certs.subtitle')}
          </p>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center bg-black/40 p-1 rounded-xl border border-white/10 text-xs">
          <button
            onClick={() => setActiveTab('managed-free-domain')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all ${
              activeTab === 'managed-free-domain'
                ? 'bg-[#3BF282] text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('certs.tabManagedDomain')}</span>
          </button>

          <button
            onClick={() => setActiveTab('user-domain')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all ${
              activeTab === 'user-domain'
                ? 'bg-[#3BF282] text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>{t('certs.tabUserDomain')}</span>
          </button>

          <button
            onClick={() => setActiveTab('catalog')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-medium transition-all ${
              activeTab === 'catalog'
                ? 'bg-[#3BF282] text-slate-950 font-bold shadow-sm'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>{t('certs.tabExistingCerts')} ({certificates.length})</span>
          </button>
        </div>
      </div>

      {/* ======================================================== */}
      {/* MODE B: MANAGED FREE DOMAIN (PRODUCTION WORKFLOW)         */}
      {/* ======================================================== */}
      {activeTab === 'managed-free-domain' && (
        <div className="space-y-6">
          {/* Main Provisioning GlassCard */}
          <GlassCard className="p-6 space-y-6">
            <div className="border-b border-white/5 pb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <span>{t('certs.managedDomainTitle')}</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  {t('certs.managedDomainDesc')}
                </p>
              </div>

              {/* Simple vs Advanced Mode Toggle */}
              <div className="flex items-center gap-2 bg-[#0D1216] p-1 rounded-xl border border-white/10 text-xs">
                <button
                  type="button"
                  onClick={() => setProvisionMode('simple')}
                  className={`px-3 py-1 rounded-lg transition-all ${
                    provisionMode === 'simple'
                      ? 'bg-amber-400 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t('mode.simple')}
                </button>
                <button
                  type="button"
                  onClick={() => setProvisionMode('advanced')}
                  className={`px-3 py-1 rounded-lg transition-all ${
                    provisionMode === 'advanced'
                      ? 'bg-amber-400 text-slate-950 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {t('mode.advanced')}
                </button>
              </div>
            </div>

            {/* Mode Banner */}
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/20 text-xs text-amber-300 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{provisionMode === 'simple' ? t('certs.simpleModeBanner') : t('certs.advancedModeBanner')}</span>
            </div>

            {/* Form Fields: Server Selection & Public IP */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {t('certs.selectServerToAssign')}
                </label>
                <select
                  value={managedServerId}
                  disabled={managedBusy}
                  onChange={(e) => {
                    setManagedServerId(e.target.value);setProvisionedDomain(null);setWorkflowState('IDLE');setWorkflowError(null);setWorkflowLogs([]);
                    setCustomServerIp('');setCustomManagedDomain('');setIsEditingDomain(false);
                  }}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs focus:border-[#3BF282] focus:outline-none"
                >
                  {servers.map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.location} — {s.ip})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {t('certs.serverPublicIp')}
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={customServerIp || selectedManagedServer?.ip || ''}
                    disabled={managedBusy}
                    onChange={(e) => setCustomServerIp(e.target.value)}
                    placeholder="e.g. 185.194.218.42"
                    className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                    dir="ltr"
                  />
                  {customServerIp && (
                    <button
                      type="button"
                      onClick={() => setCustomServerIp('')}
                      className="px-2.5 py-1 text-xs bg-white/5 hover:bg-white/10 text-slate-400 rounded-lg border border-white/10"
                    >
                      Reset
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Advanced Controls Accordion / Panel */}
            {provisionMode === 'advanced' && (
              <div className="p-4 rounded-xl bg-[#0D1216] border border-white/10 space-y-4">
                <div className="text-xs font-bold text-white uppercase tracking-wider flex items-center gap-2">
                  <Sliders className="w-3.5 h-3.5 text-amber-400" />
                  <span>DNS & Certificate Parameters</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="text-slate-400 font-semibold">{isRtl ? 'دامنه هاست‌نیم / دامنه سفارشی' : 'Managed Domain / Hostname'}</label>
                      {customManagedDomain && (
                        <button
                          type="button"
                          onClick={() => setCustomManagedDomain('')}
                          className="text-[10px] text-slate-400 hover:text-white"
                        >
                          Reset
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={customManagedDomain}
                      onChange={(e) => setCustomManagedDomain(e.target.value)}
                      placeholder={defaultAutoDomain}
                      className="w-full px-3 py-2 rounded-lg bg-black/40 border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                      dir="ltr"
                    />
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">ACME Challenge Type</label>
                    <select
                      value={managedChallengeType}
                      onChange={(e) => setManagedChallengeType(e.target.value as AcmeChallengeType)}
                      className="w-full px-3 py-2 rounded-lg bg-[#141B22] border border-white/10 text-white text-xs"
                    >
                      
                      <option value="HTTP-01">HTTP-01 (Webroot / Port 80)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-slate-400 mb-1 font-semibold">{t('certs.keyType')}</label>
                    <select
                      value={managedKeyType}
                      onChange={(e) => setManagedKeyType(e.target.value as any)}
                      className="w-full px-3 py-2 rounded-lg bg-[#141B22] border border-white/10 text-white text-xs"
                    >
                      <option value="ECC-P256">ECC-P256 (Fastest ECDSA Handshake)</option>
                      <option value="ECC-P384">ECC-P384 (NSA Suite B High Security)</option>
                      <option value="RSA-2048">RSA-2048 (Legacy Compatibility)</option>
                    </select>
                  </div>
                </div>

                {/* Cloudflare Proxy Grey Cloud Explanation */}
                <div className="p-3 rounded-lg bg-black/30 border border-white/5 text-[11px] text-slate-300 space-y-1">
                  <div className="font-semibold text-white flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-slate-400"></span>
                    <span>{t('certs.cfProxyGrey')}</span>
                  </div>
                  <p className="text-slate-400">{t('certs.cfProxyDesc')}</p>
                </div>
              </div>
            )}

            {/* Interactive 5-Step Visual Pipeline */}
            <div className="p-4 rounded-xl bg-black/40 border border-white/10">
              <div className="text-xs font-bold text-white mb-3 uppercase tracking-wider flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Zap className="w-3.5 h-3.5 text-[#3BF282]" />
                  <span>Automated ACME Provisioning Pipeline</span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">Status: {workflowState}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-5 gap-3 text-xs">
                {/* Step 1: Public IP */}
                <div className={`p-3 rounded-lg border transition-all ${
                  workflowState !== 'IDLE' ? 'bg-[#3BF282]/5 border-[#3BF282]/30' : 'bg-[#0D1216] border-white/5'
                }`}>
                  <div className="text-[10px] text-slate-500 uppercase font-mono">{t('certs.pipelineStep1')}</div>
                  <div className="font-mono text-white text-xs font-semibold truncate" dir="ltr">{effectiveManagedIp}</div>
                  <div className="text-[10px] text-[#3BF282] flex items-center gap-1 font-semibold mt-1">
                    <CheckCircle2 className="w-3 h-3" />
                    <span>Selected server IP</span>
                  </div>
                </div>

                {/* Step 2: Auto Hostname */}
                <div className={`p-3 rounded-lg border transition-all ${
                  ['CREATING_DNS', 'WAITING_FOR_DNS', 'DNS_VERIFIED', 'REQUESTING_CERTIFICATE', 'INSTALLING_CERTIFICATE', 'VALIDATING_TLS', 'ACTIVE'].includes(workflowState)
                    ? 'bg-[#3BF282]/5 border-[#3BF282]/30'
                    : workflowState === 'GENERATING_HOSTNAME'
                    ? 'bg-sky-500/10 border-sky-500/30'
                    : 'bg-[#0D1216] border-white/5'
                }`}>
                  <div className="flex items-center justify-between">
                    <div className="text-[10px] text-slate-500 uppercase font-mono">{t('certs.pipelineStep2')}</div>
                    {workflowState === 'IDLE' && (
                      <button
                        type="button"
                        onClick={() => setIsEditingDomain(!isEditingDomain)}
                        className="text-[10px] text-amber-400 hover:text-amber-300 flex items-center gap-1 font-mono"
                        title={isRtl ? 'ویرایش دامنه' : 'Edit domain'}
                      >
                        <Edit3 className="w-2.5 h-2.5" />
                        <span>{isEditingDomain ? (isRtl ? 'ثبت' : 'Done') : (isRtl ? 'ویرایش دامنه' : 'Edit')}</span>
                      </button>
                    )}
                  </div>
                  {isEditingDomain ? (
                    <div className="mt-1 space-y-1.5" dir="ltr">
                      <input
                        type="text"
                        value={customManagedDomain}
                        onChange={(e) => setCustomManagedDomain(e.target.value)}
                        placeholder={defaultAutoDomain}
                        className="w-full px-2 py-1 rounded bg-black/60 border border-amber-400/40 text-white font-mono text-[11px] focus:outline-none focus:border-[#3BF282]"
                      />
                      <div className="flex flex-wrap gap-1">
                        {['a-i.sh', 'nip.io', 'traefik.me'].map(prov => {
                          const option = effectiveManagedIp ? `sorna-${effectiveManagedIp.replaceAll('.', '-')}.${prov}` : '';
                          return (
                            <button
                              key={prov}
                              type="button"
                              onClick={() => setCustomManagedDomain(option)}
                              className="text-[9px] px-1.5 py-0.5 rounded bg-white/5 hover:bg-white/10 text-slate-300 font-mono border border-white/10"
                            >
                              {prov}
                            </button>
                          );
                        })}
                        {serverConfiguredDomain && (
                          <button
                            type="button"
                            onClick={() => setCustomManagedDomain(serverConfiguredDomain)}
                            className="text-[9px] px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 font-mono border border-sky-500/30"
                          >
                            Configured: {serverConfiguredDomain}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <div className="font-mono text-white text-[11px] font-semibold truncate mt-0.5" dir="ltr" title={provisionedDomain?.hostname || effectiveDomain}>
                      {provisionedDomain?.hostname || effectiveDomain}
                    </div>
                  )}
                  <div className="text-[10px] text-sky-400 flex items-center gap-1 font-semibold mt-1">
                    <Sparkles className="w-3 h-3" />
                    <span>{workflowState === 'GENERATING_HOSTNAME' ? 'Checking...' : provisionedDomain ? 'Verified hostname' : customManagedDomain ? 'Custom domain specified' : 'Awaiting verification'}</span>
                  </div>
                </div>

                {/* Step 3: Anycast DNS */}
                <div className={`p-3 rounded-lg border transition-all ${
                  ['DNS_VERIFIED', 'REQUESTING_CERTIFICATE', 'INSTALLING_CERTIFICATE', 'VALIDATING_TLS', 'ACTIVE'].includes(workflowState)
                    ? 'bg-[#3BF282]/5 border-[#3BF282]/30'
                    : ['CREATING_DNS', 'WAITING_FOR_DNS'].includes(workflowState)
                    ? 'bg-amber-400/10 border-amber-400/30'
                    : 'bg-[#0D1216] border-white/5'
                }`}>
                  <div className="text-[10px] text-slate-500 uppercase font-mono">{t('certs.pipelineStep3')}</div>
                  <div className="font-semibold text-white truncate">{provisionedDomain?.baseDomain || (effectiveDomain.split('.').slice(-2).join('.')) || 'traefik.me'} DNS</div>
                  <div className="text-[10px] text-[#3BF282] flex items-center gap-1 font-semibold mt-1">
                    {['CREATING_DNS', 'WAITING_FOR_DNS'].includes(workflowState) ? (
                      <RefreshCw className="w-3 h-3 animate-spin text-amber-400" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    <span>{provisionedDomain?.dnsStatus === 'verified' ? 'DNS verified / HTTP-01' : 'Awaiting verification'}</span>
                  </div>
                </div>

                {/* Step 4: ACME TLS */}
                <div className={`p-3 rounded-lg border transition-all ${
                  ['INSTALLING_CERTIFICATE', 'VALIDATING_TLS', 'ACTIVE'].includes(workflowState)
                    ? 'bg-[#3BF282]/5 border-[#3BF282]/30'
                    : workflowState === 'REQUESTING_CERTIFICATE'
                    ? 'bg-amber-400/10 border-amber-400/30'
                    : 'bg-[#0D1216] border-white/5'
                }`}>
                  <div className="text-[10px] text-slate-500 uppercase font-mono">{t('certs.pipelineStep4')}</div>
                  <div className="font-semibold text-white">Let's Encrypt CA</div>
                  <div className="text-[10px] text-[#3BF282] flex items-center gap-1 font-semibold mt-1">
                    {workflowState === 'REQUESTING_CERTIFICATE' ? (
                      <RefreshCw className="w-3 h-3 animate-spin text-amber-400" />
                    ) : (
                      <CheckCircle2 className="w-3 h-3" />
                    )}
                    <span>{provisionedDomain ? `${provisionedDomain.keyType} TLS` : 'Awaiting certificate'}</span>
                  </div>
                </div>

                {/* Step 5: Active Inbound */}
                <div className={`p-3 rounded-lg border transition-all ${
                  workflowState === 'ACTIVE'
                    ? 'bg-[#3BF282]/10 border-[#3BF282]/40 text-[#3BF282]'
                    : 'bg-[#0D1216] border-white/5 text-slate-400'
                }`}>
                  <div className="text-[10px] text-slate-500 uppercase font-mono">{t('certs.pipelineStep5')}</div>
                  <div className="font-semibold text-white">{provisionedDomain?.tlsListenersActive ? 'Installed TLS listeners' : 'Certificate storage'}</div>
                  <div className="text-[10px] flex items-center gap-1 font-semibold mt-1">
                    <CheckCircle2 className="w-3 h-3 text-[#3BF282]" />
                    <span>{workflowState === 'ACTIVE' ? provisionedDomain?.tlsListenersActive ? 'Active & Ready' : 'Certificate ready; configure TLS inbound' : 'Standby'}</span>
                  </div>
                </div>
              </div>
            </div>

            {/* Error Display Card */}
            {workflowError && (
              <div className="p-4 rounded-xl bg-red-500/10 border border-red-500/20 text-xs space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <strong className="text-white font-bold block">{isRtl ? workflowError.humanReasonFa : workflowError.humanReason}</strong>
                      <span className="text-slate-400 text-[11px] block mt-0.5">Failed at state: <code className="text-red-300 font-mono">{workflowError.state}</code></span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowTechnicalError(!showTechnicalError)}
                      className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-[11px]"
                    >
                      {showTechnicalError ? 'Hide Logs' : t('certs.technicalDetails')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        copyToClipboard(`${workflowError.state}: ${workflowError.technicalDetails}`);
                        setIsCopiedError(true);
                        setTimeout(() => setIsCopiedError(false), 2000);
                      }}
                      className="px-2 py-1 rounded bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 text-[11px] flex items-center gap-1"
                    >
                      {isCopiedError ? <Check className="w-3 h-3 text-[#3BF282]" /> : <Copy className="w-3 h-3" />}
                      <span>{t('certs.copyError')}</span>
                    </button>
                  </div>
                </div>

                {showTechnicalError && (
                  <div className="p-3 rounded-lg bg-black/60 border border-white/10 font-mono text-[11px] text-red-300 whitespace-pre-wrap overflow-x-auto" dir="ltr">
                    {workflowError.technicalDetails}
                  </div>
                )}

                <div className="flex items-center gap-2 pt-1 border-t border-red-500/20">
                  <button
                    type="button"
                    onClick={handleStartManagedProvisioning}
                    className="px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-white font-semibold flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{t('certs.retryStep')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setWorkflowState('IDLE');
                      setWorkflowError(null);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
                  >
                    <span>{t('certs.startOver')}</span>
                  </button>
                </div>
              </div>
            )}

            {/* Live Progress Logs */}
            {workflowLogs.length > 0 && workflowState !== 'IDLE' && (
              <div className="p-3.5 rounded-xl bg-black/50 border border-white/10 font-mono text-[11px] space-y-1 max-h-36 overflow-y-auto" dir="ltr">
                <div className="text-slate-500 text-[10px] uppercase font-bold mb-1">Server Operation Status</div>
                {workflowLogs.map((log, idx) => (
                  <div key={idx} className="flex items-center gap-2">
                    <span className="text-slate-500">[{log.time}]</span>
                    <span className={log.state === 'ACTIVE' ? 'text-[#3BF282] font-bold' : 'text-slate-300'}>{log.text}</span>
                  </div>
                ))}
              </div>
            )}

            {/* Main Action Trigger */}
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={handleStartManagedProvisioning}
                disabled={managedBusy || !selectedManagedServer}
                className="px-5 py-3 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs flex items-center gap-2 transition-all shadow-lg shadow-[#3BF282]/20 disabled:opacity-50"
              >
                <Sparkles className="w-4 h-4" />
                <span>
                  {['GENERATING_HOSTNAME', 'CREATING_DNS', 'WAITING_FOR_DNS', 'REQUESTING_CERTIFICATE', 'INSTALLING_CERTIFICATE', 'VALIDATING_TLS'].includes(workflowState)
                    ? t('common.loading')
                    : t('certs.generateManagedHostBtn')}
                </span>
              </button>

              {workflowState === 'ACTIVE' && (
                <div className="text-xs text-[#3BF282] flex items-center gap-1.5 font-semibold bg-[#3BF282]/10 px-3 py-2 rounded-xl border border-[#3BF282]/20">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>{t('certs.stateActive')}</span>
                </div>
              )}
            </div>
          </GlassCard>

          {/* ACTIVE MANAGED DOMAINS DIRECTORY */}
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-sky-400" />
                  <span>Active Managed Free Hostnames ({managedDomains.length})</span>
                </h3>
                <p className="text-xs text-slate-400">
                  Project-managed subdomains with automated Anycast DNS and zero-touch Let's Encrypt TLS renewal.
                </p>
              </div>
            </div>

            {managedDomains.length === 0 ? (
              <GlassCard className="p-8 text-center text-slate-400 text-xs">
                No managed free hostnames provisioned yet. Use the tool above to allocate your first hostname.
              </GlassCard>
            ) : (
              <div className="space-y-3">
                {managedDomains.map(dom => (
                  <GlassCard key={dom.id} className="p-4 sm:p-5">
                    <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
                      {/* Hostname & Badges */}
                      <div className="space-y-1.5 min-w-[280px]">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <Globe className="w-4 h-4 text-sky-400 shrink-0" />
                          <span className="text-sm font-bold text-white font-mono" dir="ltr">
                            {dom.hostname}
                          </span>
                          <button
                            type="button"
                            onClick={() => copyToClipboard(dom.hostname)}
                            className="p-1 rounded bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white"
                            title="Copy Hostname"
                          >
                            <Copy className="w-3 h-3" />
                          </button>

                          <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-sky-500/15 text-sky-400 border border-sky-500/30 font-semibold">
                            Managed Anycast
                          </span>

                          <span className={`text-[10px] px-2 py-0.5 rounded font-mono font-bold border uppercase ${
                            dom.certificateStatus === 'Healthy'
                              ? 'bg-[#3BF282]/15 text-[#3BF282] border-[#3BF282]/30'
                              : 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                          }`}>
                            {dom.certificateStatus}
                          </span>
                        </div>

                        <div className="flex items-center gap-3 text-[11px] text-slate-400 flex-wrap">
                          <span>Node: <strong className="text-slate-200">{dom.serverName}</strong></span>
                          <span>•</span>
                          <span>IP: <strong className="text-slate-200 font-mono" dir="ltr">{dom.publicIp}</strong></span>
                          <span>•</span>
                          <span>Provider: <strong className="text-slate-200">{dom.dnsProvider}</strong></span>
                          <span>•</span>
                          <span>Key: <strong className="text-slate-200 font-mono">{dom.keyType}</strong></span>
                        </div>

                        {/* Bound Protocols */}
                        <div className="flex items-center gap-1.5 pt-1">
                          <span className="text-[10px] text-slate-500 uppercase font-semibold">Bound Services:</span>
                          {dom.usedByProtocols.map(p => (
                            <span key={p} className="px-1.5 py-0.5 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300">
                              {p}
                            </span>
                          ))}
                        </div>
                      </div>

                      {/* Expiration & Schedule */}
                      <div className="grid grid-cols-3 gap-4 font-mono text-center lg:text-left bg-black/30 p-2.5 rounded-xl border border-white/5">
                        <div>
                          <span className="text-slate-500 block text-[10px]">{t('certs.expiresIn')}</span>
                          <span className={`font-bold ${dom.daysRemaining < 10 ? 'text-amber-400' : 'text-[#3BF282]'}`}>
                            {dom.daysRemaining} {t('common.days')}
                          </span>
                        </div>

                        <div>
                          <span className="text-slate-500 block text-[10px]">Auto-Renew</span>
                          <button
                            type="button"
                            onClick={() => toggleCertAutoRenew(dom.id)}
                            className={`text-[11px] font-semibold ${dom.autoRenew ? 'text-white' : 'text-slate-500'}`}
                          >
                            {dom.autoRenew ? 'ACTIVE' : 'MANUAL'}
                          </button>
                        </div>

                        <div>
                          <span className="text-slate-500 block text-[10px]">{t('certs.nextRenewalDate')}</span>
                          <span className="text-slate-300 text-[11px]" dir="ltr">
                            {dom.nextRenewalAt || dom.expiresAt}
                          </span>
                        </div>
                      </div>

                      {/* Actions */}
                      <div className="flex items-center gap-2 self-end lg:self-center flex-wrap">
                        {/* On-Demand DNS Check */}
                        <button
                          type="button"
                          onClick={() => handleCheckManagedDns(dom)}
                          disabled={checkingDnsId === dom.id}
                          className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 transition-colors font-medium flex items-center gap-1"
                          title="Check DNS Propagation"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${checkingDnsId === dom.id ? 'animate-spin text-[#3BF282]' : 'text-slate-400'}`} />
                          <span>Check DNS</span>
                        </button>

                        {/* Force ACME Renewal */}
                        <button
                          type="button"
                          onClick={async () => {
                            setRenewingId(dom.id);
                            await renewManagedDomain(dom.id);
                            setRenewingId(null);
                          }}
                          disabled={renewingId === dom.id}
                          className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white font-medium border border-white/10 transition-colors flex items-center gap-1"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${renewingId === dom.id ? 'animate-spin text-[#3BF282]' : ''}`} />
                          <span>{t('certs.renewNow')}</span>
                        </button>

                        {/* Safe Migration / Regenerate */}
                        <button
                          type="button"
                          onClick={() => handleOpenRegenerateModal(dom)}
                          className="px-2.5 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/20 transition-colors font-medium flex items-center gap-1"
                          title="Zero-downtime hostname regeneration"
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Regenerate</span>
                        </button>

                        {/* Inspect Diagnostics */}
                        <button
                          type="button"
                          onClick={() => handleOpenDiagnostics(dom)}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
                          title="View Technical Diagnostics"
                        >
                          <FileCode className="w-3.5 h-3.5" />
                        </button>

                        {/* Safe Delete */}
                        <button
                          type="button"
                          onClick={() => handleOpenDeleteModal(dom)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                          title={t('certs.revoke')}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </GlassCard>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* MODE A: CUSTOM USER DOMAIN / SUBDOMAIN                   */}
      {/* ======================================================== */}
      {activeTab === 'user-domain' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <GlassCard className="p-6 space-y-5">
              <div className="border-b border-white/5 pb-3">
                <h2 className="text-base font-bold text-white flex items-center gap-2">
                  <Globe className="w-4 h-4 text-[#3BF282]" />
                  <span>{t('certs.userDomainTitle')}</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  {t('certs.userDomainDesc')}
                </p>
              </div>

              <form onSubmit={handleIssueUserCert} className="space-y-4">
                {/* Domain input */}
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {t('certs.domainInput')} <span className="text-red-400">*</span>
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      value={userDomain}
                      onChange={(e) => {
                        setUserDomain(e.target.value);
                        setDnsValidationResult(null);
                      }}
                      placeholder={t('certs.domainInputPlaceholder')}
                      className="flex-1 px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                      dir="ltr"
                    />
                    <button
                      type="button"
                      onClick={handleValidateDns}
                      disabled={isValidatingDns || !userDomain}
                      className="px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white font-medium text-xs flex items-center gap-2 border border-white/10 transition-colors disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isValidatingDns ? 'animate-spin text-[#3BF282]' : ''}`} />
                      <span>{t('certs.validateDnsBtn')}</span>
                    </button>
                  </div>
                </div>

                {/* DNS Validation Banner */}
                {dnsValidationResult && (
                  <div className="p-3 rounded-xl bg-[#3BF282]/10 border border-[#3BF282]/20 text-xs text-[#3BF282] flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                    <span>{dnsValidationResult === 'verified' ? t('certs.dnsStatusVerified') : (isRtl ? 'DNS تأیید نشد' : 'DNS not verified')}</span>
                  </div>
                )}

                {/* Server and Email Selection */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {t('certs.targetServer')}
                    </label>
                    <select
                      value={userServerId}
                      onChange={(e) => setUserServerId(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs focus:border-[#3BF282] focus:outline-none"
                    >
                      {servers.map(s => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.location} — {s.ip})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {t('certs.acmeEmail')}
                    </label>
                    <input
                      type="email"
                      value={userEmail}
                      onChange={(e) => setUserEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                      dir="ltr"
                    />
                  </div>
                </div>

                {/* Cryptographic Key Algorithm & Auto-Renew */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                  <div>
                    <label className="block text-xs font-semibold text-slate-300 mb-1">
                      {t('certs.keyType')}
                    </label>
                    <select
                      value={userKeyType}
                      onChange={(e) => setUserKeyType(e.target.value as any)}
                      className="w-full px-3.5 py-2.5 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs focus:border-[#3BF282] focus:outline-none"
                    >
                      <option value="ECC-P256">ECC-P256 (Fastest ECDSA)</option>
                      <option value="ECC-P384">ECC-P384 (High Security)</option>
                      <option value="RSA-2048">RSA-2048 (Legacy)</option>
                    </select>
                  </div>

                  <div className="flex items-center justify-between p-3 rounded-xl bg-[#0D1216] border border-white/10 mt-auto">
                    <div>
                      <div className="text-xs font-semibold text-white">{t('certs.autoRenewActive')}</div>
                      <div className="text-[10px] text-slate-400">Renews at 30 days remaining</div>
                    </div>
                    <input
                      type="checkbox"
                      checked={userAutoRenew}
                      onChange={(e) => setUserAutoRenew(e.target.checked)}
                      className="accent-[#3BF282] w-4 h-4 cursor-pointer"
                    />
                  </div>
                </div>

                {/* Submit button */}
                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={isIssuingUserCert || !userDomain}
                    className="w-full py-3 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-lg shadow-[#3BF282]/20 disabled:opacity-50"
                  >
                    <Plus className="w-4 h-4 stroke-[3]" />
                    <span>{isIssuingUserCert ? t('common.loading') : t('certs.issueCertBtn')}</span>
                  </button>
                </div>
              </form>
            </GlassCard>
          </div>

          {/* Mode A Info Card & Lifecycle */}
          <div className="space-y-4">
            <GlassCard className="p-5 space-y-4">
              <div className="flex items-center gap-2 text-[#3BF282]">
                <ShieldCheck className="w-5 h-5" />
                <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                  ACME Automated Lifecycle
                </h3>
              </div>

              <div className="space-y-3 text-xs text-slate-300">
                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-[11px] font-bold text-[#3BF282] shrink-0">1</span>
                  <div>
                    <strong className="text-white block">DNS Validation</strong>
                    <span>Validates that your Domain points to target server's Public IP before request.</span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-[11px] font-bold text-[#3BF282] shrink-0">2</span>
                  <div>
                    <strong className="text-white block">Automated Challenge</strong>
                    <span>Executes HTTP-01 or TLS-ALPN-01 challenge with Let's Encrypt / ZeroSSL.</span>
                  </div>
                </div>

                <div className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-[11px] font-bold text-[#3BF282] shrink-0">3</span>
                  <div>
                    <strong className="text-white block">Daemon Auto-Reload</strong>
                    <span>Seamlessly binds new certificates to Xray Inbounds and Web Panel with zero client downtime.</span>
                  </div>
                </div>
              </div>

              <div className="pt-2 border-t border-white/5 text-[11px] text-slate-400">
                {t('certs.autoRenewNotice')}
              </div>
            </GlassCard>
          </div>
        </div>
      )}

      {/* ======================================================== */}
      {/* UNIFIED CERTIFICATES CATALOG                             */}
      {/* ======================================================== */}
      {activeTab === 'catalog' && (
        <div className="space-y-4 pt-2">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-base font-bold text-white flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-[#3BF282]" />
                <span>{t('certs.catalogTitle')}</span>
              </h2>
              <p className="text-xs text-slate-400">
                {t('certs.catalogSubtitle')}
              </p>
            </div>
          </div>

          {certificates.length === 0 ? (
            <GlassCard className="p-8 text-center text-slate-400 text-xs">
              {t('certs.noCerts')}
            </GlassCard>
          ) : (
            <div className="space-y-3">
              {certificates.map(cert => (
                <GlassCard key={cert.id} className="p-4 sm:p-5">
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 text-xs">
                    {/* Domain Name & Badges */}
                    <div className="space-y-1.5 min-w-[280px]">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <Globe className="w-4 h-4 text-[#3BF282] shrink-0" />
                        <span className="text-sm font-bold text-white font-mono" dir="ltr">
                          {cert.domain}
                        </span>

                        {cert.type === 'managed_free_domain' ? (
                          <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-sky-500/15 text-sky-400 border border-sky-500/30 font-semibold">
                            Managed Free Hostname
                          </span>
                        ) : (
                          <span className="text-[10px] px-2 py-0.5 rounded font-mono bg-purple-500/15 text-purple-400 border border-purple-500/30 font-semibold">
                            Custom User Domain
                          </span>
                        )}

                        <span className={`text-[10px] px-2 py-0.5 rounded font-mono font-bold border uppercase ${
                          cert.status === 'Healthy'
                            ? 'bg-[#3BF282]/15 text-[#3BF282] border-[#3BF282]/30'
                            : 'bg-amber-400/15 text-amber-300 border-amber-400/30'
                        }`}>
                          {cert.status}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-[11px] text-slate-400">
                        <span>Node: <strong className="text-slate-200">{cert.serverName}</strong></span>
                        <span>•</span>
                        <span>Issuer: <strong className="text-slate-200">{cert.provider}</strong></span>
                        <span>•</span>
                        <span>Key: <strong className="text-slate-200">{cert.keyType || (isRtl ? 'نامشخص' : 'Unknown')}</strong></span>
                      </div>
                    </div>

                    {/* Expiration & Renewal Schedule */}
                    <div className="grid grid-cols-3 gap-4 font-mono text-center lg:text-left bg-black/30 p-2.5 rounded-xl border border-white/5">
                      <div>
                        <span className="text-slate-500 block text-[10px]">{t('certs.expiresIn')}</span>
                        <span className={`font-bold ${cert.daysRemaining < 10 ? 'text-amber-400' : 'text-[#3BF282]'}`}>
                          {cert.daysRemaining} {t('common.days')}
                        </span>
                      </div>

                      <div>
                        <span className="text-slate-500 block text-[10px]">Auto-Renew</span>
                        <button
                          type="button"
                          onClick={() => toggleCertAutoRenew(cert.id)}
                          className={`text-[11px] font-semibold ${cert.autoRenew ? 'text-white' : 'text-slate-500'}`}
                        >
                          {cert.autoRenew ? 'ACTIVE' : 'MANUAL'}
                        </button>
                      </div>

                      <div>
                        <span className="text-slate-500 block text-[10px]">{t('certs.nextRenewalDate')}</span>
                        <span className="text-slate-300 text-[11px]" dir="ltr">
                          {cert.nextRenewal || cert.expiresAt}
                        </span>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 self-end lg:self-center">
                      <button
                        type="button"
                        onClick={() => setInspectCert(cert)}
                        className="px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 transition-colors font-medium flex items-center gap-1"
                        title="View TLS details"
                      >
                        <FileCode className="w-3.5 h-3.5 text-slate-400" />
                        <span>{t('common.details')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => cert.status === 'Missing' ? handleObtainMissingCert(cert) : renewCertificate(cert.id)}
                        disabled={renewingId === cert.id}
                        className={`px-3 py-1.5 rounded-lg font-medium border transition-colors flex items-center gap-1.5 ${
                          cert.status === 'Missing'
                            ? 'bg-[#3BF282]/20 text-[#3BF282] border-[#3BF282]/40 hover:bg-[#3BF282]/30 font-bold'
                            : 'bg-white/5 hover:bg-white/10 text-white border-white/10'
                        }`}
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${renewingId === cert.id ? 'animate-spin text-[#3BF282]' : ''}`} />
                        <span>{cert.status === 'Missing' ? (isRtl ? 'دریافت گواهی TLS' : 'Get TLS Cert') : t('certs.renewNow')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => revokeCertificate(cert.id)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors"
                        title={t('certs.revoke')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </GlassCard>
              ))}
            </div>
          )}
        </div>
      )}

      {/* ======================================================== */}
      {/* MODAL 1: SAFE ZERO-DOWNTIME MIGRATION / REGENERATE       */}
      {/* ======================================================== */}
      {regenerateTargetDomain && (
        <Modal
          isOpen={true}
          onClose={() => !isRegenerating && setRegenerateTargetDomain(null)}
          title={t('certs.safeMigrationTitle')}
        >
          <div className="space-y-4 text-xs">
            <div className="p-3 rounded-xl bg-sky-500/10 border border-sky-500/20 text-sky-300 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
              <div>
                <strong className="text-white block font-semibold">{t('certs.safeMigrationTitle')}</strong>
                <p className="mt-0.5">{t('certs.safeMigrationNotice')}</p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Current Active Hostname:</span>
                <span className="font-mono text-white font-bold" dir="ltr">{regenerateTargetDomain.hostname}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Target Server:</span>
                <span className="text-slate-200">{regenerateTargetDomain.serverName} ({regenerateTargetDomain.publicIp})</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Affected Inbounds:</span>
                <span className="text-[#3BF282] font-mono">{regenerateTargetDomain.usedByProtocols.join(', ')}</span>
              </div>
            </div>

            {regenerateLogs.length > 0 && (
              <div className="p-3 rounded-lg bg-black/60 border border-white/10 font-mono text-[11px] text-sky-300 space-y-1 max-h-32 overflow-y-auto" dir="ltr">
                {regenerateLogs.map((log, i) => (
                  <div key={i}>{log}</div>
                ))}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-white/5">
              <button
                type="button"
                disabled={isRegenerating}
                onClick={() => setRegenerateTargetDomain(null)}
                className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
              >
                {t('common.cancel')}
              </button>

              <button
                type="button"
                disabled={isRegenerating}
                onClick={handleExecuteSafeMigration}
                className="px-4 py-2 rounded-lg bg-sky-500 hover:bg-sky-400 text-slate-950 font-bold flex items-center gap-2 disabled:opacity-50"
              >
                <Sparkles className={`w-3.5 h-3.5 ${isRegenerating ? 'animate-spin' : ''}`} />
                <span>{isRegenerating ? t('common.loading') : t('certs.confirmRegenerateBtn')}</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ======================================================== */}
      {/* MODAL 2: SAFE DELETION & DEPENDENCY CONFIRMATION         */}
      {/* ======================================================== */}
      {deleteTargetDomain && (
        <Modal
          isOpen={true}
          onClose={() => !isDeletingDomain && setDeleteTargetDomain(null)}
          title={t('certs.deleteSafetyTitle')}
        >
          <div className="space-y-4 text-xs">
            <div className="p-3.5 rounded-xl bg-red-500/10 border border-red-500/20 text-red-300 flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <strong className="text-white block font-bold">{t('certs.deleteSafetyTitle')}</strong>
                <p className="mt-1">{t('certs.deleteSafetyWarning')}</p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-black/40 border border-white/5 space-y-2">
              <div className="flex justify-between">
                <span className="text-slate-400">Target Hostname:</span>
                <span className="font-mono text-white font-bold" dir="ltr">{deleteTargetDomain.hostname}</span>
              </div>
              <div>
                <span className="text-slate-400 block mb-1">{t('certs.dependentProtocolsLabel')}:</span>
                <div className="flex flex-wrap gap-1.5">
                  {deleteTargetDomain.usedByProtocols.map(p => (
                    <span key={p} className="px-2 py-0.5 rounded bg-red-500/15 border border-red-500/30 text-red-300 font-mono text-[11px]">
                      {p}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#0D1216] border border-white/10 cursor-pointer">
              <input
                type="checkbox"
                checked={confirmUnbindCheckbox}
                onChange={(e) => setConfirmUnbindCheckbox(e.target.checked)}
                className="accent-red-500 w-4 h-4 mt-0.5"
              />
              <span className="text-slate-300 text-[11px] leading-relaxed">
                {t('certs.forceDeleteCheckbox')}
              </span>
            </label>

            <div className="flex justify-end gap-2 pt-2 border-t border-white/5">
              <button
                type="button"
                disabled={isDeletingDomain}
                onClick={() => setDeleteTargetDomain(null)}
                className="px-3 py-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300"
              >
                {t('common.cancel')}
              </button>

              <button
                type="button"
                disabled={isDeletingDomain || !confirmUnbindCheckbox}
                onClick={handleExecuteDeleteDomain}
                className="px-4 py-2 rounded-lg bg-red-500 hover:bg-red-400 text-white font-bold flex items-center gap-2 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{isDeletingDomain ? t('common.loading') : t('certs.confirmDeleteBtn')}</span>
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* ======================================================== */}
      {/* MODAL 3: ANYCAST DNS & RESOLVER DIAGNOSTICS INSPECTOR    */}
      {/* ======================================================== */}
      {diagnosticsDomain && (
        <Modal
          isOpen={true}
          onClose={() => setDiagnosticsDomain(null)}
          title={`${t('certs.inspectDnsTitle')} — ${diagnosticsDomain.hostname}`}
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-black/40 border border-white/5">
              <div>
                <span className="text-slate-500 block text-[10px]">Cloudflare Zone ID</span>
                <span className="font-mono text-slate-200" dir="ltr">{diagnosticsDomain.dnsZone}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">DNS Record ID</span>
                <span className="font-mono text-slate-200" dir="ltr">{diagnosticsDomain.dnsRecordId}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">Proxy Status</span>
                <span className="font-mono text-amber-400 font-semibold">DNS ONLY (Grey Cloud)</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">TTL</span>
                <span className="font-mono text-slate-200">{diagnosticsDomain.dnsTtl}s (Auto Anycast)</span>
              </div>
            </div>

            <div>
              <label className="block text-slate-400 text-[10px] uppercase font-semibold mb-2">
                {t('certs.resolverMatrix')}
              </label>
              {isLoadingDiagnostics ? (
                <div className="p-4 text-center text-slate-400 flex items-center justify-center gap-2">
                  <RefreshCw className="w-4 h-4 animate-spin text-[#3BF282]" />
                  <span>Polling Anycast Resolvers...</span>
                </div>
              ) : (
                <div className="space-y-1.5">
                  {diagnosticsList.map(item => (
                    <div key={item.address} className="p-2.5 rounded-lg bg-[#0D1216] border border-white/5 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <CheckCircle2 className="w-3.5 h-3.5 text-[#3BF282]" />
                        <div>
                          <span className="font-semibold text-white block">{item.name}</span>
                          <span className="text-[10px] font-mono text-slate-400" dir="ltr">{item.address}</span>
                        </div>
                      </div>

                      <div className="text-right">
                        <span className="font-mono text-white text-[11px]" dir="ltr">{item.resolvedIp}</span>
                        <span className="text-[10px] text-[#3BF282] block">{item.latencyMs}ms</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="block text-slate-400 text-[10px] uppercase font-semibold mb-1">
                Local Daemon Storage Path
              </label>
              <TechnicalValue
                value={`/etc/sorna/certs/${diagnosticsDomain.hostname}/fullchain.pem`}
                canCopy={true}
                className="w-full text-[11px]"
              />
            </div>
          </div>
        </Modal>
      )}

      {/* ======================================================== */}
      {/* MODAL 4: CERTIFICATE INSPECT MODAL                       */}
      {/* ======================================================== */}
      {inspectCert && (
        <Modal
          isOpen={true}
          onClose={() => setInspectCert(null)}
          title={`TLS Certificate Details — ${inspectCert.domain}`}
        >
          <div className="space-y-4 text-xs">
            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-black/40 border border-white/5">
              <div>
                <span className="text-slate-500 block text-[10px]">Domain / CN</span>
                <span className="font-mono text-white font-bold" dir="ltr">{inspectCert.domain}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">Issuer Authority</span>
                <span className="text-slate-200">{inspectCert.provider}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">Signature / Key Algorithm</span>
                <span className="font-mono text-slate-200">{inspectCert.keyType || (isRtl ? 'نامشخص' : 'Unknown')}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px]">Valid Until</span>
                <span className="font-mono text-[#3BF282]" dir="ltr">{inspectCert.expiresAt} ({inspectCert.daysRemaining} days remaining)</span>
              </div>
            </div>

            <div>
              <label className="block text-slate-400 text-[10px] uppercase font-semibold mb-1">
                Bound Services & Inbounds
              </label>
              <div className="flex flex-wrap gap-1.5">
                {inspectCert.usedByProtocols.map(p => (
                  <span key={p} className="px-2 py-0.5 rounded bg-white/5 border border-white/10 font-mono text-[11px] text-white">
                    {p}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-slate-400 text-[10px] uppercase font-semibold mb-1">
                Certificate Storage Path
              </label>
              <TechnicalValue
                value={`/etc/sorna/certs/${inspectCert.domain}/fullchain.pem`}
                canCopy={true}
                className="w-full text-[11px]"
              />
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
};
