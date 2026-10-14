import React, { useState, useMemo, useEffect } from 'react';
import { 
  XrayInbound, 
  XrayProtocolType, 
  XrayTransportType, 
  XraySecurityType, 
  XrayClient, 
  XrayFallback, 
  XrayValidationResult,
  XrayConfigDiff
} from '../../types/xray';
import { ServerNode, TunnelNode } from '../../types';
import { apiService } from '../../services/apiService';
import { tunnelReady } from '../../services/tunnelProtocolProfiles';
import { xrayInboundService } from '../../services/xrayInboundService';
import { liveServerDetected } from '../../services/liveMode';
import { 
  checkCombinationValidity, 
  getCompatibleTransports, 
  getCompatibleSecurity 
} from '../../services/xrayCapabilities';
import { XrayClientsSection } from './XrayClientsSection';
import { XrayTransportSection } from './XrayTransportSection';
import { XraySecuritySection } from './XraySecuritySection';
import { XrayConfigDiffModal } from './XrayConfigDiffModal';
import { 
  X, 
  Check, 
  Shield, 
  Server, 
  Lock, 
  Network, 
  Users, 
  Eye, 
  Radio, 
  Layers, 
  Clock, 
  HardDrive, 
  Sliders, 
  FileCode, 
  AlertTriangle, 
  CheckCircle2, 
  Copy, 
  RefreshCw, 
  Sparkles, 
  GitCompare, 
  ArrowRight,
  Plus,
  Trash2,
  AlertCircle
} from 'lucide-react';

interface Props {
  isOpen: boolean;
  editingInbound: XrayInbound | null;
  existingInbounds: XrayInbound[];
  servers: ServerNode[];
  language: 'en' | 'fa';
  onClose: () => void;
  onSave: (inboundData: Partial<XrayInbound>) => Promise<void>;
}

type SectionTab = 
  | 'general' 
  | 'protocol' 
  | 'clients' 
  | 'transport' 
  | 'security' 
  | 'sniffing' 
  | 'fallbacks' 
  | 'limits' 
  | 'advanced' 
  | 'review';

export const XrayInboundDrawer: React.FC<Props> = ({
  isOpen,
  editingInbound,
  existingInbounds,
  servers,
  language,
  onClose,
  onSave
}) => {
  // Working state
  const [activeTab, setActiveTab] = useState<SectionTab>('general');
  const [editorMode, setEditorMode] = useState<'visual' | 'json'>('visual');
  const [isSaving, setIsSaving] = useState(false);
  const [copiedJson, setCopiedJson] = useState(false);
  const [showDiffModal, setShowDiffModal] = useState(false);
  const [rawJsonDraft, setRawJsonDraft] = useState('');
  const [jsonParseError, setJsonParseError] = useState<string | null>(null);

  // Form Model State
  const [remark, setRemark] = useState('');
  const [serverId, setServerId] = useState('srv-de-01');
  const [listen, setListen] = useState('0.0.0.0');
  const [port, setPort] = useState<number | string>(443);
  const [tag, setTag] = useState('');
  const [enable, setEnable] = useState(true);
  const [tunnelId, setTunnelId] = useState('');
  const [tunnels, setTunnels] = useState<TunnelNode[]>([]);
  const [tunnelError, setTunnelError] = useState('');
  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    setTunnels([]); setTunnelError('');
    void apiService.getTunnels().then(rows => { if (active) setTunnels(rows); }).catch(error => { if (active) setTunnelError(String(error)); });
    return () => { active = false; };
  }, [isOpen]);

  const [protocol, setProtocol] = useState<XrayProtocolType>('vless');
  const [decryption, setDecryption] = useState<'none'>('none');
  const [ssCipher, setSsCipher] = useState('2022-blake3-aes-128-gcm');
  const [ssPassword, setSsPassword] = useState('');
  const [ssNetwork, setSsNetwork] = useState<'tcp,udp' | 'tcp' | 'udp'>('tcp,udp');
  const [socksAuthMode, setSocksAuthMode] = useState<'noauth' | 'password'>('noauth');
  const [socksUsername, setSocksUsername] = useState('');
  const [socksPassword, setSocksPassword] = useState('');
  const [dokodemoAddress, setDokodemoAddress] = useState('1.1.1.1');
  const [dokodemoPort, setDokodemoPort] = useState<number | string>(53);

  const [clients, setClients] = useState<XrayClient[]>([]);
  const [transportSettings, setTransportSettings] = useState<any>({
    type: 'tcp',
    tcp: { headerType: 'none' },
    ws: { path: '/stream', host: '' },
    grpc: { serviceName: 'vless-grpc', multiMode: true }
  });
  const [security, setSecurity] = useState<XraySecurityType>('reality');
  const [tlsSettings, setTlsSettings] = useState<any>({
    serverName: 'de.sorna-infra.net',
    certificateSource: 'acme',
    alpn: ['h2', 'http/1.1'],
    minVersion: '1.2',
    maxVersion: '1.3',
    rejectUnknownSni: true
  });
  const [realitySettings, setRealitySettings] = useState<any>({
    show: false,
    dest: 'gateway.icloud.com:443',
    serverNames: ['gateway.icloud.com', 'icloud.com'],
    privateKey: '',
    publicKey: '',
    shortIds: ['a1b2c3d4e5f60718'],
    fingerprint: 'chrome',
    spiderX: '/'
  });

  const [sniffing, setSniffing] = useState({
    enabled: true,
    destOverride: ['http', 'tls', 'quic'] as Array<'http' | 'tls' | 'quic' | 'fakedns'>,
    metadataOnly: false,
    routeOnly: false
  });

  const [fallbacks, setFallbacks] = useState<XrayFallback[]>([]);
  const [limits, setLimits] = useState({
    trafficLimitGB: 0,
    trafficUsedGB: 0,
    expiresAt: null as string | null,
    resetSchedule: 'never' as 'never' | 'hourly' | 'daily' | 'weekly' | 'monthly',
    policySource: 'sorna-client-policy-override' as const
  });

  const [sockopt, setSockopt] = useState({
    tcpFastOpen: true,
    tproxy: 'off' as 'off' | 'tproxy' | 'redirect',
    mark: 255,
    acceptProxyProtocol: 0 as 0 | 1 | 2
  });

  // Populate from editingInbound or default
  useEffect(() => {
    if (editingInbound) {
      setTunnelId(editingInbound.tunnelId || '');
      setRemark(editingInbound.remark);
      setServerId(editingInbound.serverId || 'srv-de-01');
      setListen(editingInbound.listen || '0.0.0.0');
      setPort(editingInbound.port);
      setTag(editingInbound.tag);
      setEnable(editingInbound.enable);
      setProtocol(editingInbound.protocol);
      setDecryption(editingInbound.decryption || 'none');
      setSsCipher(editingInbound.ssCipher || '2022-blake3-aes-128-gcm');
      setSsPassword(editingInbound.ssPassword || '');
      setSsNetwork(editingInbound.ssNetwork || 'tcp,udp');
      setSocksAuthMode(editingInbound.socksAuthMode || 'noauth');
      setSocksUsername(editingInbound.protocol === 'http' ? editingInbound.httpAccounts?.[0]?.user || '' : editingInbound.socksUsername || '');
      setSocksPassword(editingInbound.protocol === 'http' ? editingInbound.httpAccounts?.[0]?.pass || '' : editingInbound.socksPassword || '');
      setDokodemoAddress(editingInbound.dokodemoAddress || '1.1.1.1');
      setDokodemoPort(editingInbound.dokodemoPort || 53);
      setClients(editingInbound.clients || []);
      const ss = editingInbound.streamSettings || {
        network: 'tcp' as const,
        security: 'none' as const
      };
      setTransportSettings({
        type: ss.network || 'tcp',
        tcp: ss.tcpSettings || { headerType: 'none' },
        ws: ss.wsSettings || { path: '/stream', host: '' },
        grpc: ss.grpcSettings || { serviceName: `${editingInbound.protocol || 'vless'}-grpc`, multiMode: true },
        httpupgrade: ss.httpupgradeSettings,
        xhttp: ss.xhttpSettings,
        mkcp: ss.mkcpSettings
      });
      setSecurity(ss.security || 'none');
      setTlsSettings(ss.tlsSettings || {
        serverName: 'de.sorna-infra.net',
        certificateSource: 'acme',
        alpn: ['h2', 'http/1.1'],
        minVersion: '1.2',
        maxVersion: '1.3',
        rejectUnknownSni: true
      });
      setRealitySettings(ss.realitySettings || {
        show: false,
        dest: 'gateway.icloud.com:443',
        serverNames: ['gateway.icloud.com'],
        privateKey: '',
        publicKey: '',
        shortIds: ['a1b2c3d4e5f60718'],
        fingerprint: 'chrome',
        spiderX: '/'
      });
      setSniffing(editingInbound.sniffing || {
        enabled: true,
        destOverride: ['http', 'tls', 'quic'],
        metadataOnly: false,
        routeOnly: false
      });
      setFallbacks(editingInbound.fallbacks || []);
      setLimits(editingInbound.limits || {
        trafficLimitGB: 0,
        trafficUsedGB: 0,
        expiresAt: null,
        resetSchedule: 'never',
        policySource: 'sorna-client-policy-override'
      });
      setSockopt(ss.sockopt || {
        tcpFastOpen: true,
        tproxy: 'off',
        mark: 255,
        acceptProxyProtocol: 0
      });
    } else {
      // New inbound: generate safe default
      const defaultIb = xrayInboundService.createDefaultInbound('vless', servers[0]?.id || 'srv-de-01');
      setRemark(defaultIb.remark);
      setServerId(defaultIb.serverId);
      setTunnelId('');
      setListen(defaultIb.listen);
      setPort(defaultIb.port);
      setTag(defaultIb.tag);
      setEnable(true);
      setProtocol('vless');
      setClients(defaultIb.clients);
      setTransportSettings({
        type: 'tcp',
        tcp: { headerType: 'none' },
        ws: { path: '/stream', host: '' },
        grpc: { serviceName: 'vless-grpc', multiMode: true }
      });
      setSecurity('reality');
      setRealitySettings(defaultIb.streamSettings.realitySettings);
    }
  }, [editingInbound, servers, isOpen]);

  // Protocol change handler: adapts defaults gracefully
  const handleProtocolChange = (newProto: XrayProtocolType) => {
    setProtocol(newProto);
    const validTransports = getCompatibleTransports(newProto);
    const validSecurities = getCompatibleSecurity(newProto, validTransports[0] || 'tcp');

    const nextTransport = validTransports.includes(transportSettings.type) ? transportSettings.type : validTransports[0] || 'tcp';
    const nextSecurity = validSecurities.includes(security) ? security : validSecurities[0] || 'none';

    setTransportSettings((prev: any) => ({ ...prev, type: nextTransport }));
    setSecurity(nextSecurity);

    // Update remark default if user hasn't typed custom
    if (!remark || remark.includes('Inbound')) {
      setRemark(`${newProto.toUpperCase()} ${nextSecurity === 'reality' ? 'REALITY' : nextTransport.toUpperCase()} Inbound`);
    }

    // Adapt clients
    if (newProto === 'vless' || newProto === 'vmess') {
      if (clients.length === 0 || !clients[0].uuid) {
        setClients([{
          id: `c-${Date.now()}`,
          email: 'user1@sorna.local',
          uuid: xrayInboundService.generateUUID(),
          flow: nextSecurity === 'reality' ? 'xtls-rprx-vision' : '',
          enable: true,
          expiryTime: 0,
          totalGB: 0
        }]);
      }
    } else if (newProto === 'trojan') {
      if (clients.length === 0 || !clients[0].password) {
        setClients([{
          id: `c-${Date.now()}`,
          email: 'user1@sorna.local',
          password: xrayInboundService.generatePassword(),
          enable: true,
          expiryTime: 0,
          totalGB: 0
        }]);
      }
    } else if (newProto === 'shadowsocks') {
      if (!ssPassword) setSsPassword(xrayInboundService.generateShadowsocksKey(ssCipher));
    }
  };

  const handleRandomPort = () => {
    const existingPorts = existingInbounds.map(i => i.port);
    const newP = xrayInboundService.generateRandomPort(existingPorts);
    setPort(newP);
    setTag(`inbound-${protocol}-${newP}`);
  };

  // Compile current working object
  const currentInboundObject: XrayInbound = useMemo(() => {
    const portNum = Number(port) || 443;
    const selectedServer = servers.find(s => s.id === serverId);

    return {
      id: editingInbound?.id || `inbound-${protocol}-${Date.now()}`,
      serverId,
      tunnelId,
      serverName: selectedServer?.name || 'Germany-Frankfurt-Primary',
      remark: remark.trim() || `${protocol.toUpperCase()} Inbound`,
      enable,
      source: editingInbound?.source || 'custom',
      healthStatus: editingInbound?.healthStatus || 'pending-apply',
      listen,
      port: portNum,
      tag: tag.trim() || `inbound-${protocol}-${portNum}`,
      protocol,
      decryption,
      ssCipher,
      ssPassword,
      ssNetwork,
      socksAuthMode,
      socksUsername,
      socksPassword,
      httpAccounts: protocol === 'http' ? (socksUsername || socksPassword ? [{user:socksUsername,pass:socksPassword}] : []) : undefined,
      dokodemoAddress,
      dokodemoPort: Number(dokodemoPort) || 53,
      clients: !editingInbound && liveServerDetected() ? [] : clients,
      streamSettings: {
        network: transportSettings.type,
        security,
        tcpSettings: transportSettings.tcp,
        wsSettings: transportSettings.ws,
        grpcSettings: transportSettings.grpc,
        httpupgradeSettings: transportSettings.httpupgrade,
        xhttpSettings: transportSettings.xhttp,
        mkcpSettings: transportSettings.mkcp,
        tlsSettings: security === 'tls' ? tlsSettings : undefined,
        realitySettings: security === 'reality' ? realitySettings : undefined,
        sockopt
      },
      sniffing,
      fallbacks,
      limits,
      advanced: {
        tag: tag.trim() || `inbound-${protocol}-${portNum}`,
        listen,
        sockopt
      },
      createdAt: editingInbound?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };
  }, [
    editingInbound,
    serverId,
    tunnelId,
    servers,
    remark,
    enable,
    listen,
    port,
    tag,
    protocol,
    decryption,
    ssCipher,
    ssPassword,
    ssNetwork,
    socksAuthMode,
    socksUsername,
    socksPassword,
    dokodemoAddress,
    dokodemoPort,
    clients,
    transportSettings,
    security,
    tlsSettings,
    realitySettings,
    sniffing,
    fallbacks,
    limits,
    sockopt
  ]);

  // Validation
  const validationResult: XrayValidationResult = useMemo(() => {
    return xrayInboundService.validateInbound(currentInboundObject, existingInbounds);
  }, [currentInboundObject, existingInbounds]);

  // JSON preview
  const generatedJson = useMemo(() => {
    return xrayInboundService.inboundToJson(currentInboundObject);
  }, [currentInboundObject]);

  // Update raw JSON editor buffer
  useEffect(() => {
    if (editorMode === 'json') {
      setRawJsonDraft(generatedJson);
      setJsonParseError(null);
    }
  }, [editorMode, generatedJson]);

  const handleApplyJsonEditor = () => {
    const parsed = xrayInboundService.parseInboundJson(rawJsonDraft, serverId);
    if (parsed.error) {
      setJsonParseError(parsed.error);
      return;
    }
    if (parsed.inbound) {
      const ib = parsed.inbound;
      if (ib.port) setPort(ib.port);
      if (ib.protocol) setProtocol(ib.protocol);
      if (ib.listen) setListen(ib.listen);
      if (ib.tag) setTag(ib.tag);
      if (ib.clients) setClients(ib.clients);
      setSsCipher(ib.ssCipher || '2022-blake3-aes-128-gcm');
      setSsPassword(ib.ssPassword || '');
      setSsNetwork(ib.ssNetwork || 'tcp,udp');
      setSocksAuthMode(ib.socksAuthMode || 'noauth');
      setSocksUsername(ib.protocol === 'http' ? ib.httpAccounts?.[0]?.user || '' : ib.socksUsername || '');
      setSocksPassword(ib.protocol === 'http' ? ib.httpAccounts?.[0]?.pass || '' : ib.socksPassword || '');
      setDokodemoAddress(ib.dokodemoAddress || '1.1.1.1');
      setDokodemoPort(ib.dokodemoPort || 53);
      if (ib.streamSettings?.network) {
        setTransportSettings((prev: any) => ({ ...prev, type: ib.streamSettings!.network }));
      }
      if (ib.streamSettings?.security) setSecurity(ib.streamSettings.security);
      if (ib.streamSettings?.realitySettings) setRealitySettings(ib.streamSettings.realitySettings);
      if (ib.streamSettings?.tlsSettings) setTlsSettings(ib.streamSettings.tlsSettings);
      setEditorMode('visual');
      setJsonParseError(null);
    }
  };

  const copyConfigJson = () => {
    navigator.clipboard.writeText(generatedJson);
    setCopiedJson(true);
    setTimeout(() => setCopiedJson(false), 2000);
  };

  const handleFinalSave = async () => {
    if (!validationResult.isValid) {
      setActiveTab('general');
      return;
    }
    setIsSaving(true);
    try {
      await onSave(currentInboundObject);
      onClose();
    } finally {
      setIsSaving(false);
    }
  };

  // Diff computation for existing inbounds
  const computedDiff: XrayConfigDiff | null = useMemo(() => {
    if (!editingInbound) return null;
    return xrayInboundService.diffInbound(editingInbound, currentInboundObject);
  }, [editingInbound, currentInboundObject]);

  if (!isOpen) return null;

  const supportsClients = ['vless', 'vmess', 'trojan', 'shadowsocks'].includes(protocol) && !(liveServerDetected() && !editingInbound);
  const supportsFallbacks = (protocol === 'vless' || protocol === 'trojan') && transportSettings.type === 'tcp' && (security === 'tls' || security === 'reality');

  return (
    <div 
      className="fixed inset-0 z-50 overflow-y-auto bg-black/85 backdrop-blur-xl flex items-center justify-center p-3 sm:p-5 md:p-6 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div 
        className="w-full max-w-5xl bg-[#080C0F]/95 border border-white/[0.12] rounded-3xl h-[92vh] max-h-[900px] flex flex-col text-xs shadow-[0_25px_60px_-15px_rgba(0,0,0,0.9)] overflow-hidden relative backdrop-blur-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Drawer Header */}
        <div className="p-4 sm:p-5 border-b border-white/[0.08] flex items-center justify-between gap-4 bg-[#0A0F13]/90 shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 flex items-center justify-center font-bold shadow-[0_0_15px_-3px_rgba(59,242,130,0.25)]">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-black text-white tracking-tight">
                  {editingInbound 
                    ? (language === 'fa' ? `ویرایش اینباند: ${editingInbound.remark}` : `Edit Inbound: ${editingInbound.remark}`) 
                    : (language === 'fa' ? 'افزودن اینباند جدید به هسته Xray' : 'Add New Xray Core Inbound')}
                </h3>
                {editingInbound?.source === 'builtin' && (
                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-mono font-bold">
                    Built-in Preset
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {language === 'fa'
                  ? 'پیکربندی داینامیک و سازگار با معماری MHSanaei / 3x-ui با اعتبارسنجی زنده'
                  : 'Capability-driven configuration engine matching 3x-ui workflow with live safety checks.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            {/* View Changes Diff button if editing */}
            {editingInbound && computedDiff && computedDiff.changedFields.length > 0 && (
              <button
                type="button"
                onClick={() => setShowDiffModal(true)}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold transition-all"
              >
                <GitCompare className="w-3.5 h-3.5" />
                <span>{language === 'fa' ? 'مشاهده تفاوت‌ها' : 'View Changes'} ({computedDiff.changedFields.length})</span>
              </button>
            )}

            {/* Mode toggle: Visual / JSON */}
            <div className="flex bg-[#06090B] p-1 rounded-xl border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setEditorMode('visual')}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  editorMode === 'visual' ? 'btn-primary' : 'text-slate-400 hover:text-white'
                }`}
              >
                Visual Form
              </button>
              <button
                type="button"
                onClick={() => setEditorMode('json')}
                className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  editorMode === 'json' ? 'btn-primary' : 'text-slate-400 hover:text-white'
                }`}
              >
                Raw JSON
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Section Navigation Tabs (When Visual Mode) */}
        {editorMode === 'visual' && (
          <div 
            className="px-4 py-2 border-b border-white/[0.08] bg-[#06090B]/90 overflow-x-auto flex items-center gap-1.5 no-scrollbar shrink-0"
            style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
          >
            {[
              { id: 'general', label: language === 'fa' ? 'عمومی' : '1. General', icon: Sliders },
              { id: 'protocol', label: language === 'fa' ? 'پروتکل' : '2. Protocol', icon: Shield },
              ...(supportsClients ? [{ id: 'clients', label: language === 'fa' ? 'کاربران' : '3. Clients', icon: Users }] : []),
              { id: 'transport', label: language === 'fa' ? 'انتقال' : '4. Transport', icon: Network },
              { id: 'security', label: language === 'fa' ? 'امنیت' : '5. Security', icon: Lock },
              { id: 'sniffing', label: language === 'fa' ? 'اسنیفینگ' : '6. Sniffing', icon: Radio },
              ...(supportsFallbacks ? [{ id: 'fallbacks', label: language === 'fa' ? 'فال‌بک' : '7. Fallbacks', icon: Layers }] : []),
              { id: 'limits', label: language === 'fa' ? 'محدودیت‌ها' : '8. Limits', icon: HardDrive },
              { id: 'advanced', label: language === 'fa' ? 'پیشرفته' : '9. Advanced', icon: Sliders },
              { id: 'review', label: language === 'fa' ? 'بازبینی' : '10. Review & JSON', icon: FileCode }
            ].map(tabItem => {
              const Icon = tabItem.icon;
              const isActive = activeTab === tabItem.id;

              return (
                <button
                  key={tabItem.id}
                  type="button"
                  onClick={() => setActiveTab(tabItem.id as SectionTab)}
                  className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl whitespace-nowrap text-[11px] font-bold transition-all ${
                    isActive
                      ? 'bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 shadow-[0_0_12px_rgba(59,242,130,0.15)]'
                      : 'text-slate-400 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{tabItem.label}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Drawer Scrollable Content */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Validation Banner if errors exist */}
          {!validationResult.isValid && (
            <div className="p-3.5 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs space-y-1">
              <div className="font-bold flex items-center gap-2 text-rose-400">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{language === 'fa' ? 'خطاهای اعتبارسنجی کانفیگ اینباند:' : 'Inbound Validation Errors Detected:'}</span>
              </div>
              <ul className="list-disc list-inside space-y-0.5 pl-5 text-[11px] text-rose-200">
                {validationResult.errors.filter(e => e.level === 'error').map((err, i) => (
                  <li key={i}>{err.message}</li>
                ))}
              </ul>
            </div>
          )}

          {/* ========================================================================= */}
          {/* VISUAL EDITOR TABS */}
          {/* ========================================================================= */}
          {editorMode === 'visual' && (
            <>
              {/* TAB 1: GENERAL */}
              {activeTab === 'general' && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">
                        {language === 'fa' ? 'نام یا عنوان نمایشی (Remark)' : 'Inbound Remark / Friendly Name'}
                      </label>
                      <input
                        type="text"
                        value={remark}
                        onChange={(e) => setRemark(e.target.value)}
                        placeholder="e.g. Germany Reality 01"
                        className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">
                        {language === 'fa' ? 'سرور میزبان (Server Inventory)' : 'Host Server / Node Binding'}
                      </label>
                      <select
                        value={serverId}
                        onChange={(e) => setServerId(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none truncate"
                      >
                        {servers.map(s => (
                          <option key={s.id} value={s.id}>{s.name} ({s.ip}) — {s.country}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">{language === 'fa' ? 'مسیر اتصال اینباند / تانل' : 'Inbound Connection Route / Tunnel'}</label>
                    <select aria-label="Inbound Connection Route" value={tunnelId} onChange={event => setTunnelId(event.target.value)} className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white focus:border-[#3BF282] focus:outline-none">
                      <option value="">{language === 'fa' ? 'اتصال مستقیم به سرور اینباند' : 'Direct to inbound server'}</option>
                      {tunnels.filter(tunnelReady).map(tunnel => {
                        const compatible = ['vless', 'trojan', 'vmess'].includes(protocol) && tunnel.exitServerId === serverId && tunnel.targetPorts?.[tag] === Number(port) && !!tunnel.ports?.[tag];
                        return <option key={tunnel.id} value={tunnel.id} disabled={!compatible}>{tunnel.name} — {tunnel.entryServerName} → {tunnel.exitServerName}{compatible ? ` · TCP ${tunnel.ports?.[tag]}` : language === 'fa' ? ' (سرور یا پورت ناسازگار)' : ' (different server or port)'}</option>;
                      })}
                      {tunnelId && !tunnels.some(tunnel => tunnel.id === tunnelId && tunnelReady(tunnel)) && <option value={tunnelId} disabled>{language === 'fa' ? 'تانل در دسترس نیست' : 'Tunnel unavailable'} ({tunnelId})</option>}
                    </select>
                    <p className="mt-1 text-xs text-slate-400">{language === 'fa' ? 'لینک و QR این اینباند از ورودی تانل انتخاب‌شده استفاده می‌کنند. فقط تانل متصل به همین سرور و پورت قابل انتخاب است.' : 'Links and QR for this inbound use the selected tunnel entry. The tunnel must forward this server and port.'}</p>
                    {tunnelError && <p role="alert" className="text-xs text-amber-300">{tunnelError}</p>}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2 border-t border-white/10">
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">
                        {language === 'fa' ? 'آدرس شنود (Listen Address)' : 'Listen Interface'}
                      </label>
                      <select
                        value={listen}
                        onChange={(e) => setListen(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none truncate"
                      >
                        <option value="0.0.0.0">0.0.0.0 (All Interfaces)</option>
                        <option value="127.0.0.1">127.0.0.1 (Localhost)</option>
                        <option value="::">:: (IPv6 Any)</option>
                      </select>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <label className="font-semibold text-slate-300">
                          {language === 'fa' ? 'پورت شنود (Port)' : 'Listen Port'}
                        </label>
                        <button
                          type="button"
                          onClick={handleRandomPort}
                          className="flex items-center gap-1 text-[10px] text-[#3BF282] hover:underline"
                        >
                          <RefreshCw className="w-2.5 h-2.5" />
                          <span>{language === 'fa' ? 'پورت تصادفی' : 'Random Port'}</span>
                        </button>
                      </div>
                      <input
                        type="number"
                        min="1"
                        max="65535"
                        value={port}
                        onChange={(e) => {
                          setPort(e.target.value);
                          setTag(`inbound-${protocol}-${e.target.value}`);
                        }}
                        className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">Inbound Tag</label>
                      <input
                        type="text"
                        value={tag}
                        onChange={(e) => setTag(e.target.value)}
                        placeholder="inbound-vless-443"
                        className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between p-3.5 rounded-xl bg-black/40 border border-white/10">
                    <div>
                      <div className="font-bold text-white text-xs">
                        {language === 'fa' ? 'وضعیت فعال‌بودن اینباند (Enable Listener)' : 'Inbound Active Listener State'}
                      </div>
                      <div className="text-slate-400 text-[11px]">
                        {language === 'fa' ? 'در صورت خاموش بودن، سوکت پورت بسته خواهد ماند' : 'When disabled, Xray core socket will remain unallocated.'}
                      </div>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={enable}
                        onChange={(e) => setEnable(e.target.checked)}
                        className="sr-only"
                      />
                      <div className={`w-10 h-5 rounded-full transition-colors relative ${enable ? 'bg-[#3BF282]' : 'bg-slate-800'}`}>
                        <div className={`w-4 h-4 rounded-full bg-white transition-all absolute top-0.5 ${enable ? 'left-5' : 'left-0.5'}`} />
                      </div>
                    </label>
                  </div>
                </div>
              )}

              {/* TAB 2: PROTOCOL */}
              {activeTab === 'protocol' && (
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-bold text-white mb-1">
                      {language === 'fa' ? 'انتخاب پروتکل هسته Xray' : 'Select Core Xray Protocol'}
                    </h4>
                    <p className="text-slate-400 text-xs mb-3">
                      {language === 'fa'
                        ? 'هر پروتکل فرم‌ها و فیلدهای اختصاصی خود را به صورت هوشمند و داینامیک فعال می‌نماید.'
                        : 'Choose protocol. Form controls will dynamically adapt based on installed Xray capabilities.'}
                    </p>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                      {[
                        { id: 'vless', name: 'VLESS', sub: 'Next-Gen Stealth', tag: 'REALITY/Vision' },
                        { id: 'vmess', name: 'VMess', sub: 'Standard V2Ray', tag: 'AEAD Cipher' },
                        { id: 'trojan', name: 'Trojan', sub: 'HTTPS Camouflage', tag: 'TLS Mimic' },
                        { id: 'shadowsocks', name: 'Shadowsocks', sub: '2022 AEAD', tag: 'Low Overhead' },
                        { id: 'socks', name: 'SOCKS5', sub: 'Local Proxy', tag: 'No-Auth/Pass' },
                        { id: 'http', name: 'HTTP Proxy', sub: 'Standard Web Proxy', tag: 'Basic Auth' },
                        { id: 'dokodemo-door', name: 'Dokodemo', sub: 'Port Forwarder', tag: 'Transparent' }
                      ].map(protoItem => {
                        const isSelected = protocol === protoItem.id;
                        return (
                          <button
                            key={protoItem.id}
                            type="button"
                            onClick={() => handleProtocolChange(protoItem.id as XrayProtocolType)}
                            className={`p-3 rounded-xl border text-left transition-all ${
                              isSelected
                                ? 'bg-[#3BF282]/15 border-[#3BF282] text-white shadow-md'
                                : 'bg-black/30 border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                            }`}
                          >
                            <div className="flex items-center justify-between font-bold text-xs text-white">
                              <span>{protoItem.name}</span>
                              {isSelected && <Check className="w-3 h-3 text-[#3BF282]" />}
                            </div>
                            <div className="text-[10px] text-slate-400 mt-0.5">{protoItem.sub}</div>
                            <span className="inline-block text-[9px] px-1.5 py-0.2 rounded bg-white/5 border border-white/5 text-slate-400 font-mono mt-1.5">
                              {protoItem.tag}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Protocol-Specific Parameters Panel */}
                  {liveServerDetected() && !editingInbound && ['vless','vmess','trojan','shadowsocks'].includes(protocol) && <p className="text-xs text-slate-400">{language === 'fa' ? 'ابتدا اینباند را ذخیره و اعمال کنید؛ سپس از بخش کاربران، حساب را به آن متصل کنید.' : 'Save and apply this listener first, then assign managed accounts from Clients.'}</p>}
                  <div className="p-4 rounded-xl bg-black/40 border border-white/10 space-y-3">
                    {protocol === 'vless' && (
                      <div className="space-y-2">
                        <span className="font-bold text-white text-xs">VLESS Protocol Settings</span>
                        <p className="text-slate-400 text-[11px]">
                          VLESS is lightweight and uses zero redundant encryption. Security is delegated to the transport layer (REALITY or TLS 1.3).
                        </p>
                        <div className="grid grid-cols-2 gap-3 pt-2">
                          <div>
                            <label className="block text-slate-400 font-semibold mb-1">Decryption</label>
                            <input
                              type="text"
                              value={decryption}
                              disabled
                              className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-slate-400 font-mono text-[11px]"
                            />
                          </div>
                          <div>
                            <label className="block text-slate-400 font-semibold mb-1">Client Authorization</label>
                            <span className="inline-block px-3 py-1.5 rounded bg-white/5 text-white font-mono text-[11px]">
                              UUID Credential (Managed in Clients tab)
                            </span>
                          </div>
                        </div>
                      </div>
                    )}

                    {protocol === 'shadowsocks' && (
                      <div className="space-y-3">
                        <span className="font-bold text-white text-xs">Shadowsocks 2022 Parameters</span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="block text-slate-400 font-semibold mb-1">AEAD Cipher Method</label>
                            <select
                              value={ssCipher}
                              onChange={(e) => {setSsCipher(e.target.value);setSsPassword(xrayInboundService.generateShadowsocksKey(e.target.value));}}
                              className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                            >
                              <option value="2022-blake3-aes-128-gcm">2022-blake3-aes-128-gcm (Recommended)</option>
                              <option value="2022-blake3-aes-256-gcm">2022-blake3-aes-256-gcm</option>
                              <option value="2022-blake3-chacha20-poly1305">2022-blake3-chacha20-poly1305</option>
                              <option value="aes-128-gcm">aes-128-gcm (Legacy)</option>
                              <option value="chacha20-ietf-poly1305">chacha20-ietf-poly1305</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-slate-400 font-semibold mb-1">Network Transmission</label>
                            <select
                              value={ssNetwork}
                              onChange={(e) => setSsNetwork(e.target.value as any)}
                              className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                            >
                              <option value="tcp,udp">TCP + UDP Dual Mode</option>
                              <option value="tcp">TCP Stream Only</option>
                              <option value="udp">UDP Datagram Only</option>
                            </select>
                          </div>
                        </div>
                        <div>
                          <div className="flex items-center justify-between mb-1">
                            <label className="text-slate-400 font-semibold">Pre-Shared Key / Password</label>
                            <button
                              type="button"
                              onClick={() => setSsPassword(xrayInboundService.generateShadowsocksKey(ssCipher))}
                              className="text-[10px] text-[#3BF282] hover:underline"
                            >
                              Generate Key
                            </button>
                          </div>
                          <input
                            type="text"
                            value={ssPassword}
                            onChange={(e) => setSsPassword(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                          />
                        </div>
                      </div>
                    )}

                    {(protocol === 'socks' || protocol === 'http') && (
                      <div className="space-y-3">
                        <span className="font-bold text-white text-xs">{protocol === 'http' ? 'HTTP Proxy Authentication' : 'SOCKS5 Server Options'}</span>
                        {protocol === 'socks' && <div>
                          <label className="block text-slate-400 font-semibold mb-1">Authentication Mode</label>
                          <select
                            value={socksAuthMode}
                            onChange={(e) => setSocksAuthMode(e.target.value as any)}
                            className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                          >
                            <option value="noauth">No Authentication (Anonymous)</option>
                            <option value="password">Username / Password Authentication</option>
                          </select>
                        </div>}
                        {(protocol === 'http' || socksAuthMode === 'password') && (
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-slate-400 font-semibold mb-1">Username</label>
                              <input
                                type="text"
                                value={socksUsername}
                                onChange={(e) => setSocksUsername(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                              />
                            </div>
                            <div>
                              <label className="block text-slate-400 font-semibold mb-1">Password</label>
                              <input
                                type="text"
                                value={socksPassword}
                                onChange={(e) => setSocksPassword(e.target.value)}
                                className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {protocol === 'dokodemo-door' && (
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-slate-400 font-semibold mb-1">Target Address</label>
                          <input
                            type="text"
                            value={dokodemoAddress}
                            onChange={(e) => setDokodemoAddress(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                          />
                        </div>
                        <div>
                          <label className="block text-slate-400 font-semibold mb-1">Target Port</label>
                          <input
                            type="number"
                            value={dokodemoPort}
                            onChange={(e) => setDokodemoPort(e.target.value)}
                            className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 3: CLIENTS */}
              {activeTab === 'clients' && supportsClients && (
                <XrayClientsSection
                  clients={clients}
                  protocol={protocol}
                  transport={transportSettings.type}
                  security={security}
                  language={language}
                  onChange={setClients}
                />
              )}

              {/* TAB 4: TRANSPORT */}
              {activeTab === 'transport' && (
                <XrayTransportSection
                  protocol={protocol}
                  transportSettings={transportSettings}
                  language={language}
                  onChange={setTransportSettings}
                />
              )}

              {/* TAB 5: SECURITY */}
              {activeTab === 'security' && (
                <XraySecuritySection
                  protocol={protocol}
                  transport={transportSettings.type}
                  security={security}
                  tlsSettings={tlsSettings}
                  realitySettings={realitySettings}
                  language={language}
                  onChangeSecurity={setSecurity}
                  onChangeTls={setTlsSettings}
                  onChangeReality={setRealitySettings}
                />
              )}

              {/* TAB 6: SNIFFING */}
              {activeTab === 'sniffing' && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <Radio className="w-4 h-4 text-[#3BF282]" />
                        <span>{language === 'fa' ? 'استراق جریان و اسنیفینگ (Traffic Sniffing)' : 'Traffic Sniffing & Domain Resolution'}</span>
                      </h4>
                      <p className="text-slate-400 text-xs mt-0.5">
                        {language === 'fa'
                          ? 'شناسایی و تفکیک دامنه‌های واقعی از داخل جریان TLS و HTTP برای مسیریابی دقیق و دور زدن فیلترینگ'
                          : 'Extracts real domain names from TLS SNI and HTTP headers for accurate bypass routing and Anti-DPI protection.'}
                      </p>
                    </div>
                    <label className="relative inline-flex items-center cursor-pointer">
                      <input
                        type="checkbox"
                        checked={sniffing.enabled}
                        onChange={(e) => setSniffing({ ...sniffing, enabled: e.target.checked })}
                        className="sr-only peer"
                      />
                      <div className="w-10 h-5 bg-slate-800 rounded-full peer peer-checked:bg-[#3BF282] peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-4 after:w-4 after:transition-all"></div>
                    </label>
                  </div>

                  {sniffing.enabled && (
                    <div className="p-4 rounded-xl bg-black/40 border border-white/10 space-y-4 text-xs">
                      <div>
                        <label className="block text-slate-300 font-semibold mb-2">Destination Protocols to Sniff (destOverride)</label>
                        <div className="flex flex-wrap gap-2">
                          {(['http', 'tls', 'quic', 'fakedns'] as const).map(proto => (
                            <button
                              key={proto}
                              type="button"
                              onClick={() => {
                                const current = sniffing.destOverride;
                                const next = current.includes(proto) ? current.filter(x => x !== proto) : [...current, proto];
                                setSniffing({ ...sniffing, destOverride: next });
                              }}
                              className={`px-3 py-1.5 rounded-lg border font-mono text-[11px] font-bold transition-all ${
                                sniffing.destOverride.includes(proto)
                                  ? 'bg-[#3BF282]/15 border-[#3BF282] text-[#3BF282]'
                                  : 'bg-black/30 border-white/10 text-slate-400'
                              }`}
                            >
                              {proto.toUpperCase()}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                        <div className="flex items-center justify-between p-2.5 rounded-lg bg-black/30">
                          <div>
                            <div className="font-semibold text-white">Route Only</div>
                            <div className="text-[10px] text-slate-400">Route traffic without changing actual packet dest</div>
                          </div>
                          <input
                            type="checkbox"
                            checked={sniffing.routeOnly}
                            onChange={(e) => setSniffing({ ...sniffing, routeOnly: e.target.checked })}
                            className="accent-[#3BF282] w-4 h-4"
                          />
                        </div>

                        <div className="flex items-center justify-between p-2.5 rounded-lg bg-black/30">
                          <div>
                            <div className="font-semibold text-white">Metadata Only</div>
                            <div className="text-[10px] text-slate-400">Only extract metadata without payload buffering</div>
                          </div>
                          <input
                            type="checkbox"
                            checked={sniffing.metadataOnly}
                            onChange={(e) => setSniffing({ ...sniffing, metadataOnly: e.target.checked })}
                            className="accent-[#3BF282] w-4 h-4"
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* TAB 7: FALLBACKS */}
              {activeTab === 'fallbacks' && supportsFallbacks && (
                <div className="space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-sm font-bold text-white flex items-center gap-2">
                        <Layers className="w-4 h-4 text-[#3BF282]" />
                        <span>{language === 'fa' ? 'فال‌بک‌های استتار (Fallbacks & Decoy Routing)' : 'Fallbacks & Decoy Web Routing'}</span>
                      </h4>
                      <p className="text-slate-400 text-xs mt-0.5">
                        {language === 'fa'
                          ? 'ارسال درخواست‌های غیرمجاز و پروب‌های فعال سانسورچی به وب‌سرورهای قانونی داخلی یا خارجی'
                          : 'Forward unauthenticated probing requests to decoy web servers (Nginx/Apple). Order matters.'}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setFallbacks([
                          ...fallbacks,
                          { id: `fb-${Date.now()}`, name: 'Decoy Fallback', dest: '80', alpn: 'h2', xver: 0 }
                        ]);
                      }}
                      className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 text-xs font-bold"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>{language === 'fa' ? 'افزودن فال‌بک' : 'Add Fallback'}</span>
                    </button>
                  </div>

                  {fallbacks.length === 0 ? (
                    <div className="p-6 rounded-xl border border-dashed border-white/10 text-center bg-black/20 text-slate-400">
                      No fallbacks defined. Unauthenticated connections will be dropped or terminated cleanly.
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {fallbacks.map((fb, idx) => (
                        <div key={fb.id} className="p-3 rounded-xl bg-black/40 border border-white/10 grid grid-cols-1 sm:grid-cols-4 gap-2 items-center text-xs">
                          <div>
                            <label className="text-[10px] text-slate-400 block">Name / Label</label>
                            <input
                              type="text"
                              value={fb.name || ''}
                              onChange={(e) => {
                                const next = [...fallbacks];
                                next[idx].name = e.target.value;
                                setFallbacks(next);
                              }}
                              className="w-full px-2 py-1 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-400 block">Target Dest (Port or IP:Port)</label>
                            <input
                              type="text"
                              value={fb.dest}
                              onChange={(e) => {
                                const next = [...fallbacks];
                                next[idx].dest = e.target.value;
                                setFallbacks(next);
                              }}
                              placeholder="e.g. 80 or 127.0.0.1:8080"
                              className="w-full px-2 py-1 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                            />
                          </div>
                          <div>
                            <label className="text-[10px] text-slate-400 block">ALPN</label>
                            <input
                              type="text"
                              value={fb.alpn || ''}
                              onChange={(e) => {
                                const next = [...fallbacks];
                                next[idx].alpn = e.target.value;
                                setFallbacks(next);
                              }}
                              placeholder="h2 or http/1.1"
                              className="w-full px-2 py-1 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                            />
                          </div>
                          <div className="flex items-center justify-end gap-2 pt-3 sm:pt-0">
                            <button
                              type="button"
                              onClick={() => setFallbacks(fallbacks.filter((_, i) => i !== idx))}
                              className="p-1.5 rounded hover:bg-rose-500/20 text-slate-400 hover:text-rose-400"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* TAB 8: TRAFFIC & LIMITS */}
              {activeTab === 'limits' && (
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <HardDrive className="w-4 h-4 text-[#3BF282]" />
                      <span>{language === 'fa' ? 'سهمیه ترافیک و بازنشانی لیسنر' : 'Inbound Bandwidth Limits & Reset Cycles'}</span>
                    </h4>
                    <p className="text-slate-400 text-xs mt-0.5">
                      {language === 'fa'
                        ? 'محدودیت کلی حجم و دوره چرخش ترافیک روی پورت اینباند'
                        : 'Aggregate inbound port lifecycle quotas and automated reset intervals.'}
                    </p>
                  </div>

                  {/* Centralized Sorna Policy Notice Banner */}
                  <div className="p-3.5 rounded-xl bg-blue-500/10 border border-blue-500/20 text-blue-200 text-xs flex items-start gap-2.5">
                    <Shield className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold">{language === 'fa' ? 'اولویت پالیسی جامع سُرنا:' : 'Sorna Unified Policy Priority:'} </span>
                      <span>
                        {language === 'fa'
                          ? 'محدودیت‌های تعریف‌شده برای هر کاربر در بخش کلاینت‌ها، همواره بر محدودیت کلی اینباند اولویت دارد.'
                          : 'Centralized client-specific limits take precedence over inbound port defaults.'}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 p-4 rounded-xl bg-black/40 border border-white/10">
                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        {language === 'fa' ? 'سقف حجم ترافیک (GB)' : 'Total Inbound Quota (GB)'}
                      </label>
                      <input
                        type="number"
                        min="0"
                        value={limits.trafficLimitGB}
                        onChange={(e) => setLimits({ ...limits, trafficLimitGB: Number(e.target.value) })}
                        placeholder="0 = Unlimited"
                        className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                      />
                    </div>

                    <div>
                      <label className="block text-slate-300 font-semibold mb-1">
                        {language === 'fa' ? 'دوره بازنشانی سهمیه' : 'Quota Reset Schedule'}
                      </label>
                      <select
                        value={limits.resetSchedule}
                        onChange={(e) => setLimits({ ...limits, resetSchedule: e.target.value as any })}
                        className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                      >
                        <option value="never">Never (Manual Reset)</option>
                        <option value="daily">Daily</option>
                        <option value="weekly">Weekly</option>
                        <option value="monthly">Monthly</option>
                      </select>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 9: ADVANCED */}
              {activeTab === 'advanced' && (
                <div className="space-y-4">
                  <div>
                    <h4 className="text-sm font-bold text-white flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-[#3BF282]" />
                      <span>{language === 'fa' ? 'تنظیمات تخصصی سوکت و هسته (Sockopt)' : 'Advanced Kernel Socket Options (Sockopt)'}</span>
                    </h4>
                  </div>

                  <div className="p-4 rounded-xl bg-black/40 border border-white/10 space-y-4 text-xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="flex items-center justify-between p-3 rounded-lg bg-black/30">
                        <div>
                          <div className="font-semibold text-white">TCP Fast Open (TFO)</div>
                          <div className="text-[10px] text-slate-400">Zero round-trip latency on TCP SYN handshake</div>
                        </div>
                        <input
                          type="checkbox"
                          checked={sockopt.tcpFastOpen}
                          onChange={(e) => setSockopt({ ...sockopt, tcpFastOpen: e.target.checked })}
                          className="accent-[#3BF282] w-4 h-4"
                        />
                      </div>

                      <div className="flex items-center justify-between p-3 rounded-lg bg-black/30">
                        <div>
                          <div className="font-semibold text-white">Accept Proxy Protocol</div>
                          <div className="text-[10px] text-slate-400">For HAProxy / Nginx upstream proxy chaining</div>
                        </div>
                        <select
                          value={sockopt.acceptProxyProtocol}
                          onChange={(e) => setSockopt({ ...sockopt, acceptProxyProtocol: Number(e.target.value) as any })}
                          className="px-2 py-1 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                        >
                          <option value="0">Disabled (0)</option>
                          <option value="1">Version 1 (Text)</option>
                          <option value="2">Version 2 (Binary)</option>
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 pt-2 border-t border-white/10">
                      <div>
                        <label className="block text-slate-400 font-semibold mb-1">SO_MARK (Netfilter)</label>
                        <input
                          type="number"
                          value={sockopt.mark}
                          onChange={(e) => setSockopt({ ...sockopt, mark: Number(e.target.value) })}
                          className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                        />
                      </div>
                      <div>
                        <label className="block text-slate-400 font-semibold mb-1">TProxy Redirection</label>
                        <select
                          value={sockopt.tproxy}
                          onChange={(e) => setSockopt({ ...sockopt, tproxy: e.target.value as any })}
                          className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono text-[11px]"
                        >
                          <option value="off">Off (Standard Socket)</option>
                          <option value="tproxy">TProxy (Linux iptables/nftables)</option>
                          <option value="redirect">Redirect</option>
                        </select>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* TAB 10: REVIEW & LIVE CONFIG */}
              {activeTab === 'review' && (
                <div className="space-y-4">
                  {/* Summary Card */}
                  <div className="p-4 rounded-xl bg-black/40 border border-white/10 grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono text-[11px]">
                    <div>Server: <strong className="text-white">{servers.find(s => s.id === serverId)?.name}</strong></div>
                    <div>Port: <strong className="text-white">{port}</strong></div>
                    <div>Protocol: <strong className="text-white uppercase">{protocol}</strong></div>
                    <div>Transport: <strong className="text-white uppercase">{transportSettings.type}</strong></div>
                    <div>Security: <strong className="text-[#3BF282] uppercase">{security}</strong></div>
                    <div>Clients: <strong className="text-white">{clients.length} users</strong></div>
                    <div>Sniffing: <strong className="text-white">{sniffing.enabled ? 'ON' : 'OFF'}</strong></div>
                    <div>Status: <strong className="text-amber-400">Pending Apply</strong></div>
                  </div>

                  {/* Generated JSON Preview */}
                  <div>
                    <div className="flex items-center justify-between text-slate-400 font-bold mb-1.5">
                      <span>{language === 'fa' ? 'پیش‌نمایش نهایی شیء JSON در هسته Xray:' : 'Live Generated Xray Inbound JSON Object:'}</span>
                      <button
                        type="button"
                        onClick={copyConfigJson}
                        className="flex items-center gap-1 text-[11px] font-mono text-[#3BF282] hover:underline"
                      >
                        {copiedJson ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiedJson ? 'Copied' : 'Copy JSON'}</span>
                      </button>
                    </div>
                    <pre
                      dir="ltr"
                      className="p-3.5 rounded-xl bg-black/90 border border-white/10 text-emerald-400 font-mono text-[11px] max-h-80 overflow-y-auto"
                    >
                      {generatedJson}
                    </pre>
                  </div>
                </div>
              )}
            </>
          )}

          {/* ========================================================================= */}
          {/* RAW JSON EDITOR MODE */}
          {/* ========================================================================= */}
          {editorMode === 'json' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <p className="text-slate-400 text-xs">
                  Directly edit raw Xray inbound JSON. Unknown valid fields will be safely preserved:
                </p>
                <button
                  type="button"
                  onClick={handleApplyJsonEditor}
                  className="px-3 py-1.5 rounded-lg bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs flex items-center gap-1"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Parse & Synchronize</span>
                </button>
              </div>

              {jsonParseError && (
                <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                  <span>JSON Parse Error: {jsonParseError}</span>
                </div>
              )}

              <textarea
                dir="ltr"
                value={rawJsonDraft}
                onChange={(e) => setRawJsonDraft(e.target.value)}
                rows={18}
                className="w-full p-3.5 rounded-xl bg-black/90 border border-white/10 text-emerald-300 font-mono text-[11px] focus:border-[#3BF282] focus:outline-none"
              />
            </div>
          )}
        </div>

        {/* Drawer Footer Actions */}
        <div className="p-4 border-t border-white/10 bg-[#0D1216] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${validationResult.isValid ? 'bg-emerald-400' : 'bg-rose-500'}`}></span>
            <span className="text-[11px] font-mono text-slate-400">
              {validationResult.isValid 
                ? (language === 'fa' ? 'آماده راه‌اندازی (معتبر)' : 'Configuration Schema Valid') 
                : `${validationResult.errors.length} validation errors`}
            </span>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white font-medium transition-colors"
            >
              {language === 'fa' ? 'انصراف' : 'Cancel'}
            </button>
            <button
              type="button"
              disabled={isSaving || !validationResult.isValid}
              onClick={handleFinalSave}
              className="px-5 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold flex items-center gap-2 transition-colors disabled:opacity-40"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>
                {isSaving 
                  ? (language === 'fa' ? 'در حال ذخیره‌سازی...' : 'Saving...') 
                  : editingInbound 
                    ? (language === 'fa' ? 'ذخیره تغییرات اینباند' : 'Save Inbound Changes') 
                    : (language === 'fa' ? 'راه‌اندازی اینباند در هسته' : 'Deploy Inbound to Core')}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Diff Modal */}
      {showDiffModal && computedDiff && (
        <XrayConfigDiffModal
          isOpen={true}
          diff={computedDiff}
          language={language}
          onClose={() => setShowDiffModal(false)}
          onApply={handleFinalSave}
        />
      )}
    </div>
  );
};
