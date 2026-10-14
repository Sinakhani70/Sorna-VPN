import React, { createContext, useContext, useState, useEffect } from 'react';
import { 
  AppExperience, 
  Language, 
  SystemMode, 
  ServerNode, 
  VPNClient, 
  ProtocolDefinition, 
  TunnelNode, 
  RoutingRule, 
  SSLCertificate, 
  SystemLogEntry, 
  CountryRoutingProfile,
  InstallationDraft,
  GlobalDnsSettings,
  PanelAccessSettings,
  DnsValidationStatus,
  ManagedDomain,
  CreateManagedDomainParams,
  DnsPropagationCheckResult,
  DeleteManagedDomainOptions,
  DnsResolverDiagnostic,
  ManagedDomainWorkflowState
} from '../types';
import { 
  DEFAULT_INSTALLATION_DRAFT, 
  INITIAL_GLOBAL_DNS, 
  INITIAL_PANEL_ACCESS 
} from '../data/initialState';
import { apiService, managedDomainService } from '../services/apiService';
import {isLiveServer,liveServerDetected} from '../services/liveMode';
import {desktopBridge} from '../services/desktopProvisioning';
import {saveInstalledDns,testInstalledDns,readInstalledDns} from '../services/globalDnsService';
import {startServerPolling} from '../services/serverPolling';
import { translations, I18nContext } from '../i18n';

export type WindowsScreenId = 
  | 'dashboard' 
  | 'servers' 
  | 'clients' 
  | 'protocols' 
  | 'subscription' 
  | 'routes' 
  | 'country-routing' 
  | 'tunnels' 
  | 'traffic' 
  | 'certificates' 
  | 'logs' 
  | 'settings' 
  | 'help';

export type WebScreenId = 
  | 'login' 
  | 'dashboard' 
  | 'servers' 
  | 'clients' 
  | 'multi-location' 
  | 'tunnels' 
  | 'protocols' 
  | 'subscription' 
  | 'routes' 
  | 'country-routing' 
  | 'traffic' 
  | 'certificates' 
  | 'logs' 
  | 'settings' 
  | 'help';

interface AppContextType {
  experience: AppExperience;
  setExperience: (exp: AppExperience) => void;
  language: Language;
  setLanguage: (lang: Language) => void;
  mode: SystemMode;
  setMode: (mode: SystemMode) => void;
  t: (key: string, fallback?: string) => string;
  isRtl: boolean;
  dir: 'rtl' | 'ltr';
  
  // Installer state
  installerStep: number;
  setInstallerStep: (step: number) => void;
  installerDraft: InstallationDraft;
  updateInstallerDraft: (updater: (prev: InstallationDraft) => InstallationDraft) => void;
  resetInstaller: () => void;

  // Windows App state
  windowsScreen: WindowsScreenId;
  setWindowsScreen: (screen: WindowsScreenId) => void;
  vpnConnected: boolean;
  setVpnConnected: (c: boolean) => void;

  // Web Admin state
  webScreen: WebScreenId;
  setWebScreen: (screen: WebScreenId) => void;
  webAuthenticated: boolean;
  setWebAuthenticated: (auth: boolean) => void;

  // Domain state
  servers: ServerNode[];
  clients: VPNClient[];
  protocols: ProtocolDefinition[];
  tunnels: TunnelNode[];
  routes: RoutingRule[];
  certificates: SSLCertificate[];
  logs: SystemLogEntry[];
  countryProfiles: CountryRoutingProfile[];
  
  // Global DNS & Panel Access
  globalDns: GlobalDnsSettings;
  updateGlobalDns: (updates: Partial<GlobalDnsSettings>) => Promise<void>;
  testGlobalDns: () => Promise<{ success: boolean; latencyMs: number }>;
  panelAccess: PanelAccessSettings;
  updatePanelAccess: (updates: Partial<PanelAccessSettings>, newPassword?: string) => Promise<{ success: boolean; message: string }>;

  // Mutations
  reloadDomainData: () => Promise<void>;
  addServer: (srv: Partial<ServerNode>) => Promise<ServerNode>;
  provisionServer: (srv: Partial<ServerNode>) => Promise<ServerNode>;
  removeServer: (id: string) => Promise<void>;
  rebootServer: (id: string) => Promise<void>;
  testServer: (id: string) => Promise<void>;
  createClient: (cli: Partial<VPNClient>) => Promise<void>;
  updateClient: (id: string, updates: Partial<VPNClient>) => Promise<void>;
  resetClientTraffic: (id: string) => Promise<void>;
  deleteClient: (id: string) => Promise<void>;
  toggleProtocol: (id: string) => Promise<void>;
  addProtocol: (proto: Partial<ProtocolDefinition>) => Promise<ProtocolDefinition>;
  deleteProtocol: (id: string) => Promise<void>;
  addRoute: (route: Partial<RoutingRule>) => Promise<void>;
  updateRoute: (id: string, updates: Partial<RoutingRule>) => void;
  deleteRoute: (id: string) => void;
  addTunnel: (tun: Partial<TunnelNode>) => void;
  updateTunnel: (id: string, updates: Partial<TunnelNode>) => Promise<void>;
  removeTunnel: (id: string) => Promise<void>;
  testTunnel: (id: string) => Promise<void>;
  
  // Certificate & Managed Domain management (Mode A & Mode B)
  managedDomains: ManagedDomain[];
  createManagedDomain: (
    params: CreateManagedDomainParams, 
    onProgress?: (state: ManagedDomainWorkflowState, log: string, domain?: ManagedDomain) => void
  ) => Promise<ManagedDomain>;
  checkManagedDomainDns: (id: string) => Promise<DnsPropagationCheckResult>;
  renewManagedDomain: (id: string) => Promise<ManagedDomain>;
  regenerateManagedDomain: (
    id: string,
    onProgress?: (state: ManagedDomainWorkflowState, log: string, domain?: ManagedDomain) => void
  ) => Promise<ManagedDomain>;
  deleteManagedDomain: (id: string, options?: DeleteManagedDomainOptions) => Promise<{ success: boolean; unboundProtocolsCount: number }>;
  getManagedDomainDiagnostics: (hostname: string, targetIp: string) => Promise<DnsResolverDiagnostic[]>;
  getDependentProtocols: (id: string) => Promise<string[]>;

  issueUserDomainCert: (params: { domain: string; serverId: string; email?: string; autoRenew?: boolean; keyType?: 'RSA-2048' | 'ECC-P256' | 'ECC-P384' }) => Promise<SSLCertificate>;
  issueManagedFreeDomainCert: (params: { serverId: string; serverIp?: string; autoRenew?: boolean }) => Promise<SSLCertificate>;
  renewCertificate: (id: string) => Promise<void>;
  revokeCertificate: (id: string) => Promise<void>;
  validateCertDns: (domain: string, serverIp?: string) => Promise<DnsValidationStatus>;
  toggleCertAutoRenew: (id: string) => Promise<void>;

  clearLogs: () => Promise<void>;

  // Handoff & Toast
  showHandoffModal: boolean;
  setShowHandoffModal: (show: boolean) => void;
  toast: string | null;
  setToast: (msg: string | null) => void;
}

const AppContext = createContext<AppContextType | undefined>(undefined);

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [experience, setExperienceState] = useState<AppExperience>(window.sornaDesktop?(window.sornaDesktop.product==='management'?'windows-app':'installer'):'web-admin');
  
  const setExperience = (_next:AppExperience) => {
    const fixed:AppExperience=window.sornaDesktop?(window.sornaDesktop.product==='management'?'windows-app':'installer'):'web-admin';
    setExperienceState(fixed);
  };

  // Persistent language and mode
  const [language, setLanguageState] = useState<Language>(() => {
    return (localStorage.getItem('sorna_language') as Language) || 'en';
  });
  
  const [mode, setModeState] = useState<SystemMode>(() => {
    return (localStorage.getItem('sorna_system_mode') as SystemMode) || 'simple';
  });

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem('sorna_language', lang);
  };

  const setMode = (m: SystemMode) => {
    setModeState(m);
    localStorage.setItem('sorna_system_mode', m);
  };

  // Installer
  const [installerStep, setInstallerStep] = useState<number>(1);
  const makeInstallerDraft=():InstallationDraft=>window.sornaDesktop?{
    ...DEFAULT_INSTALLATION_DRAFT,
    mainServer:{...DEFAULT_INSTALLATION_DRAFT.mainServer,ip:'',domain:'',sshPassword:'',privateKey:'',connectionTested:false,testStatus:'idle'},
    additionalServers:[],multiLocationEnabled:false,tunnelEnabled:false,
    tunnelServer:{...DEFAULT_INSTALLATION_DRAFT.tunnelServer,ip:'',sshPassword:'',privateKey:'',testStatus:'idle'},
    webPanel:{...DEFAULT_INSTALLATION_DRAFT.webPanel,password:'',confirmPassword:'',domain:''}
  }:DEFAULT_INSTALLATION_DRAFT;
  const [installerDraft, setInstallerDraft] = useState<InstallationDraft>(makeInstallerDraft);

  // Windows App
  const [windowsScreen, setWindowsScreen] = useState<WindowsScreenId>('dashboard');
  const [vpnConnected, setVpnConnected] = useState<boolean>(!window.sornaDesktop);

  // Web Admin
  const [webScreen, setWebScreen] = useState<WebScreenId>('dashboard');
  const [webAuthenticated, setWebAuthenticated] = useState<boolean>(false);
  const [runtimeReady, setRuntimeReady] = useState<boolean>(!!window.sornaDesktop);

  useEffect(()=>{
    const expired=()=>{setWebAuthenticated(false);setWebScreen('login');setExperience(window.sornaDesktop?.product==='management'?'windows-app':'web-admin');};
    const stop=window.sornaDesktop?.onSessionExpired(expired);
    window.addEventListener('sorna-session-expired',expired);
    return ()=>{stop?.();window.removeEventListener('sorna-session-expired',expired);};
  },[]);

  useEffect(() => {
    if(window.sornaDesktop)return;
    let active=true;
    void isLiveServer().then(live=>{
      if(active&&live){setWebAuthenticated(false);setWebScreen('login');setExperience('web-admin');}
      if(active)setRuntimeReady(true);
    });
    return ()=>{active=false;};
  },[]);

  // Domain data
  const [servers, setServers] = useState<ServerNode[]>([]);
  const [clients, setClients] = useState<VPNClient[]>([]);
  const [protocols, setProtocols] = useState<ProtocolDefinition[]>([]);
  const [tunnels, setTunnels] = useState<TunnelNode[]>([]);
  const [routes, setRoutes] = useState<RoutingRule[]>([]);
  const [certificates, setCertificates] = useState<SSLCertificate[]>([]);
  const [managedDomains, setManagedDomains] = useState<ManagedDomain[]>([]);
  const [logs, setLogs] = useState<SystemLogEntry[]>([]);
  const [countryProfiles, setCountryProfiles] = useState<CountryRoutingProfile[]>([]);

  // Global DNS & Panel Access State (with localStorage persistence)
  const [globalDns, setGlobalDns] = useState<GlobalDnsSettings>(() => {
    const saved = localStorage.getItem('sorna_global_dns_settings');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { /* ignore */ }
    }
    return INITIAL_GLOBAL_DNS;
  });

  const [panelAccess, setPanelAccess] = useState<PanelAccessSettings>(() => {
    const saved = localStorage.getItem('sorna_panel_access_settings');
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { /* ignore */ }
    }
    return INITIAL_PANEL_ACCESS;
  });

  // UI helpers
  const [showHandoffModal, setShowHandoffModal] = useState<boolean>(false);
  const [toast, setToast] = useState<string | null>(null);

  // i18n Translation helper
  const isRtl = language === 'fa';
  const dir = isRtl ? 'rtl' : 'ltr';

  const t = (key: string, fallback?: string): string => {
    if (translations[language] && translations[language][key]) {
      return translations[language][key];
    }
    if (translations.en && translations.en[key]) {
      return translations.en[key];
    }
    return fallback || key;
  };

  // Sync RTL / LTR document attributes
  useEffect(() => {
    document.documentElement.setAttribute('dir', dir);
    document.documentElement.setAttribute('lang', language);
    document.body.setAttribute('dir', dir);
  }, [language, dir]);

  // Load initial data from apiService
  const reloadDomainData = async () => {
    const results=await Promise.allSettled([
      apiService.getServers().then(setServers),
      apiService.getClients().then(setClients),
      apiService.getProtocols().then(setProtocols),
      apiService.getTunnels().then(setTunnels),
      apiService.getRoutes().then(setRoutes),
      apiService.getCertificates().then(setCertificates),
      apiService.getLogs().then(setLogs),
      apiService.getCountryProfiles().then(setCountryProfiles),
      apiService.getManagedDomains().then(setManagedDomains),
      apiService.getPanelAccess().then(access=>{if(access&&!Array.isArray(access))setPanelAccess(access);}),
      apiService.getGlobalDns().then(dns=>{if(dns&&!Array.isArray(dns))setGlobalDns(dns);})
    ]);
    const failed=results.filter((result):result is PromiseRejectedResult=>result.status==='rejected');
    if(failed.length)throw new Error(failed.map(result=>String(result.reason)).join('; '));
  };

  useEffect(() => {
    if(!runtimeReady || experience==='installer' || !webAuthenticated)return;
    reloadDomainData().catch(error=>setToast(String(error)));
  }, [runtimeReady, webAuthenticated, experience]);

  useEffect(() => {
    if(!runtimeReady || experience==='installer' || !webAuthenticated)return;
    let disposed = false;
    let stop: (() => void) | undefined;
    isLiveServer().then(live => {
      if (!live || disposed) return;
      stop = startServerPolling(
        () => apiService.getServers(),
        setServers,
        () => setServers(current => current.map(server => ({...server, status: 'degraded', networkMetricsAvailable: false, cpuMetricsAvailable: false}))),
        () => document.visibilityState !== 'hidden'
      );
    });
    return () => { disposed = true; stop?.(); };
  }, [runtimeReady, webAuthenticated, experience]);

  const updateInstallerDraft = (updater: (prev: InstallationDraft) => InstallationDraft) => {
    setInstallerDraft(prev => updater(prev));
  };

  const resetInstaller = () => {
    setInstallerDraft(makeInstallerDraft());
    setInstallerStep(1);
  };

  const showToastMsg = (msg: string) => {
    setToast(msg);
    setTimeout(() => {
      setToast(null);
    }, 3500);
  };

  // DNS Management
  const updateGlobalDns = async (updates: Partial<GlobalDnsSettings>) => {
    if(await isLiveServer()) {
      const request={...globalDns,...updates};
      setGlobalDns(await saveInstalledDns(request));
      showToastMsg(t('dns.title') + ': ' + t('common.save'));
      return;
    }
    setGlobalDns(prev => {
      const next = { ...prev, ...updates };
      localStorage.setItem('sorna_global_dns_settings', JSON.stringify(next));
      return next;
    });
    showToastMsg(t('dns.title') + ': ' + t('common.save'));
  };

  const testGlobalDns = async (): Promise<{ success: boolean; latencyMs: number }> => {
    if(await isLiveServer()) {
      const result=await testInstalledDns();
      setGlobalDns(await readInstalledDns());
      return result;
    }
    throw new Error('Connect to a server before testing DNS.');
  };

  // Panel Access Management
  const updatePanelAccess = async (updates: Partial<PanelAccessSettings>, newPassword?: string): Promise<{ success: boolean; message: string }> => {
    if(await isLiveServer()) {
      try{
        let result;
        if(desktopBridge()) result=await desktopBridge()!.rpc('updatePanelAccess',[updates,newPassword]);
        else {
          const r=await fetch('/api/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method:'updatePanelAccess',args:[updates,newPassword]})});const data=await r.json();if(!r.ok)throw new Error(data.error);result=data.result;
        }
        if(result.success) setPanelAccess(previous=>({...previous,...updates}));
        return result;
      }catch(error){return {success:false,message:String(error)};}
    }
    setPanelAccess(prev => {
      const next = { ...prev, ...updates };
      localStorage.setItem('sorna_panel_access_settings', JSON.stringify(next));
      return next;
    });
    const msg = isRtl 
      ? 'مشخصات امنیتی پنل بروزرسانی شد. دسترسی روی پورت ' + (updates.port || panelAccess.port) + ' فعال است.'
      : 'Panel security updated. Management port configured to :' + (updates.port || panelAccess.port);
    showToastMsg(msg);
    return { success: true, message: msg };
  };

  // Server actions
  const addServer = async (srv: Partial<ServerNode>): Promise<ServerNode> => {
    const created = await apiService.addServer(srv);
    await reloadDomainData();
    showToastMsg(`Server "${srv.name || 'Node'}" added successfully`);
    return created;
  };

  const removeServer = async (id: string) => {
    await apiService.removeServer(id);
    await reloadDomainData();
    showToastMsg('Server node decommissioned from cluster');
  };

  const rebootServer = async (id: string) => {
    showToastMsg('Restarting installed VPN services...');
    try {
      await apiService.restartServer(id);
      await reloadDomainData();
      showToastMsg('Installed VPN services restarted');
    }catch(error){showToastMsg(error instanceof Error?error.message:String(error));}
  };

  const testServer = async (id:string) => {
    try {
      const current=await apiService.getServers();
      const server=current.find(item=>item.id===id);
      if(!server)throw new Error('Server is not connected');
      setServers(current);
      showToastMsg(server.status==='healthy'?'Installed services are active; client connectivity still requires testing':'One or more installed services are inactive');
    }catch(error){showToastMsg(error instanceof Error?error.message:String(error));}
  };

  // Client actions
  const createClient = async (cli: Partial<VPNClient>) => {
    const created = await apiService.createClient(cli);
    await reloadDomainData();
    showToastMsg(isRtl ? `حساب "${created.name}" ایجاد گردید` : `Client "${created.name}" created`);
  };

  const updateClient = async (id: string, updates: Partial<VPNClient>) => {
    await apiService.updateClient(id, updates);
    await reloadDomainData();
  };

  const resetClientTraffic = async (id: string) => {
    await apiService.resetClientTraffic(id);
    await reloadDomainData();
    showToastMsg(isRtl ? 'حجم ترافیک مصرفی صفر شد' : 'Client traffic quota counter reset');
  };

  const deleteClient = async (id: string) => {
    await apiService.deleteClient(id);
    await reloadDomainData();
    showToastMsg(isRtl ? 'حساب کاربری حذف گردید' : 'Client profile removed');
  };

  // Protocol actions
  const toggleProtocol = async (id: string) => {
    await apiService.toggleProtocol(id);
    await reloadDomainData();
    showToastMsg('Protocol configuration updated');
  };

  const addProtocol = async (proto: Partial<ProtocolDefinition>): Promise<ProtocolDefinition> => {
    const created = await apiService.addProtocol(proto);
    await reloadDomainData();
    return created;
  };

  const deleteProtocol = async (id: string) => {
    await apiService.deleteProtocol(id);
    await reloadDomainData();
  };

  // Route actions
  const addRoute = async (route: Partial<RoutingRule>) => {
    await apiService.addRoute(route);
    await reloadDomainData();
  };

  const updateRoute = (id: string, updates: Partial<RoutingRule>) => {
    setRoutes(prev => prev.map(r => r.id === id ? { ...r, ...updates } : r));
  };

  const deleteRoute = (id: string) => {
    setRoutes(prev => prev.filter(r => r.id !== id));
  };

  // Tunnel actions
  const addTunnel = (tun: Partial<TunnelNode>) => {
    if(liveServerDetected()) {showToastMsg(isRtl ? 'افزودن تانل از این فرم هنوز به سرورها متصل نشده است' : 'Adding tunnels from this form is not connected to the servers yet');return;}
    const exitIds = tun.exitServerIds || (tun.exitServerId ? [tun.exitServerId] : ['srv-de-01']);
    const exitNames = tun.exitServerNames || (tun.exitServerName ? [tun.exitServerName] : ['DE-Frankfurt-Main']);
    
    const newTun: TunnelNode = {
      id: `tun-${Date.now().toString().slice(-4)}`,
      name: tun.name || 'Anti-Filter Tunnel',
      type: tun.type || 'reverse',
      status: 'healthy',
      entryServerId: tun.entryServerId || 'srv-ir-relay',
      exitServerId: exitIds[0],
      entryServerName: tun.entryServerName || 'IR-Tehran-Relay',
      exitServerName: exitNames.join(', '),
      exitServerIds: exitIds,
      exitServerNames: exitNames,
      multiExitStrategy: tun.multiExitStrategy || 'round-robin',
      latencyMs: tun.latencyMs || 42,
      jitterMs: tun.jitterMs || 3,
      packetLossPercent: tun.packetLossPercent || 0,
      rxThroughputMbps: 18.5,
      txThroughputMbps: 4.2,
      uptime: '1m',
      lastHandshake: 'Just now',
      reconnectState: 'connected',
      failoverActive: false
    };
    setTunnels(prev => [...prev, newTun]);
    showToastMsg(isRtl ? `تانل "${newTun.name}" با موفقیت برقرار شد` : `Tunnel "${newTun.name}" established`);
  };

  const updateTunnel = async (id: string, updates: Partial<TunnelNode>) => {
    if(liveServerDetected()) {
      await apiService.updateTunnel(id,{name:updates.name,type:updates.type,entryServerId:updates.entryServerId,exitServerIds:updates.exitServerIds,multiExitStrategy:updates.multiExitStrategy});
      await reloadDomainData();return;
    }
    setTunnels(prev => prev.map(t => {
      if (t.id !== id) return t;

      const exitNames = updates.exitServerNames && updates.exitServerNames.length > 0
        ? updates.exitServerNames
        : (updates.exitServerName ? [updates.exitServerName] : (t.exitServerNames || [t.exitServerName]));
      const exitIds = updates.exitServerIds && updates.exitServerIds.length > 0
        ? updates.exitServerIds
        : (updates.exitServerId ? [updates.exitServerId] : (t.exitServerIds || [t.exitServerId]));

      return {
        ...t,
        ...updates,
        exitServerId: exitIds[0] || t.exitServerId,
        exitServerName: exitNames.join(', '),
        exitServerIds: exitIds,
        exitServerNames: exitNames,
      };
    }));
    showToastMsg(isRtl ? 'پیکربندی تانل بروزرسانی شد' : 'Tunnel configuration updated');
  };

  const removeTunnel = async (id: string) => {
    if(liveServerDetected()) {
      if(await apiService.removeTunnel(id)!==true)throw new Error('Tunnel removal was not acknowledged');
      setTunnels(current=>current.filter(tunnel=>tunnel.id!==id));
      try{await reloadDomainData();}
      catch(error){showToastMsg((isRtl?'تانل حذف شد؛ تازه‌سازی برخی اطلاعات ناموفق بود: ':'Tunnel removed; some inventory refreshes failed: ')+String(error));return;}
      showToastMsg(isRtl?'تانل از هر دو سرور حذف شد':'Tunnel removed from both servers');return;
    }
    setTunnels(prev => prev.filter(t => t.id !== id));
    showToastMsg(isRtl ? 'اتصال تانل قطع شد' : 'Tunnel bridge torn down');
  };

  const testTunnel = async (id: string) => {
    await apiService.testTunnel(id);
    await reloadDomainData();
    showToastMsg(isRtl ? 'بررسی سرویس‌ها و اتصال TLS تانل موفق بود' : 'Tunnel service and TLS checks passed');
  };

  // Certificate operations (Mode A: User Domain & Mode B: Managed Free Domain)
  const validateCertDns = async (domain: string, serverIp?: string): Promise<DnsValidationStatus> => {
    if (await isLiveServer()) return apiService.validateCertDns(domain, serverIp);
    await new Promise(r => setTimeout(r, 600));
    return 'verified';
  };

  const issueUserDomainCert = async (params: {
    domain: string;
    serverId: string;
    email?: string;
    autoRenew?: boolean;
    keyType?: 'RSA-2048' | 'ECC-P256' | 'ECC-P384';
  }): Promise<SSLCertificate> => {
    if (await isLiveServer()) {
      try {
        const certificate = await apiService.issueUserDomainCert(params);
        setCertificates(await apiService.getCertificates());
        showToastMsg(isRtl ? 'گواهینامه روی سرور صادر و بررسی شد' : 'Certificate issued and checked on server');
        return certificate;
      } catch (error) {
        // Certbot can issue a certificate before a later service check fails.
        try { setCertificates(await apiService.getCertificates()); } catch { /* Preserve the original error when reconnection fails. */ }
        throw error;
      }
    }
    const targetServer = servers.find(s => s.id === params.serverId) || servers[0];
    const newCert: SSLCertificate = {
      id: `cert-${Date.now().toString().slice(-4)}`,
      domain: params.domain.toLowerCase().trim(),
      type: 'user_domain',
      provider: "Let's Encrypt",
      status: 'Healthy',
      dnsStatus: 'verified',
      issuedAt: new Date().toISOString().split('T')[0],
      expiresAt: new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0],
      daysRemaining: 90,
      renewalState: 'automatic',
      serverId: targetServer ? targetServer.id : 'srv-de-01',
      serverName: targetServer ? targetServer.name : 'DE-Frankfurt-Main',
      serverIp: targetServer ? targetServer.ip : '185.143.232.10',
      usedByProtocols: ['VLESS-WS-TLS', 'TROJAN-TLS'],
      autoRenew: params.autoRenew !== false,
      lastRenewal: new Date().toISOString().split('T')[0],
      nextRenewal: new Date(Date.now() + 60 * 86400000).toISOString().split('T')[0],
      acmeEmail: params.email || 'admin@sorna-infra.net',
      keyType: params.keyType || 'ECC-P256'
    };

    setCertificates(prev => [newCert, ...prev]);
    showToastMsg(isRtl 
      ? `گواهینامه ACME برای دامنه ${newCert.domain} با موفقیت صادر گردید` 
      : `Issued ACME TLS certificate for ${newCert.domain}`);
    return newCert;
  };

  // Managed Free Domain Workflow Engine
  const createManagedDomain = async (
    params: CreateManagedDomainParams,
    onProgress?: (state: ManagedDomainWorkflowState, log: string, domain?: ManagedDomain) => void
  ): Promise<ManagedDomain> => {
    const created = await managedDomainService.createManagedDomain(params, onProgress);
    
    // Update local state
    setManagedDomains(prev => [created, ...prev.filter(d => d.id !== created.id)]);
    
    // Synchronize with unified SSL certificates catalog
    const sslCert = managedDomainService.toSSLCertificate(created);
    setCertificates(prev => [sslCert, ...prev.filter(c => c.id !== sslCert.id)]);

    showToastMsg(isRtl
      ? `هاست‌نیم مدیریت‌شده ${created.hostname} با موفقیت فعال و گواهینامه TLS نصب شد`
      : `Managed hostname ${created.hostname} is active with Let's Encrypt TLS`);
    
    return created;
  };

  const checkManagedDomainDns = async (id: string): Promise<DnsPropagationCheckResult> => {
    const res = await managedDomainService.checkDnsPropagation(id);
    setManagedDomains(prev => prev.map(d => d.id === id ? { ...d, dnsStatus: res.verified ? 'verified' : 'failed', lastCheckedAt: res.lastCheckedAt } : d));
    return res;
  };

  const renewManagedDomain = async (id: string): Promise<ManagedDomain> => {
    const renewed = await managedDomainService.renewCertificate(id);
    setManagedDomains(prev => prev.map(d => d.id === id ? renewed : d));
    const sslCert = managedDomainService.toSSLCertificate(renewed);
    setCertificates(prev => prev.map(c => c.id === id ? sslCert : c));
    showToastMsg(isRtl ? 'تمدید گواهینامه هاست‌نیم مدیریت‌شده با موفقیت انجام شد' : 'Managed hostname TLS renewed');
    return renewed;
  };

  const regenerateManagedDomain = async (
    id: string,
    onProgress?: (state: ManagedDomainWorkflowState, log: string, domain?: ManagedDomain) => void
  ): Promise<ManagedDomain> => {
    const regenerated = await managedDomainService.regenerateHostname(id, onProgress);
    setManagedDomains(prev => prev.map(d => d.id === id ? regenerated : d));
    const sslCert = managedDomainService.toSSLCertificate(regenerated);
    setCertificates(prev => prev.map(c => c.id === id ? sslCert : c));
    showToastMsg(isRtl 
      ? `مهاجرت امن به هاست‌نیم جدید ${regenerated.hostname} با موفقیت پایان یافت` 
      : `Safe migration to new hostname ${regenerated.hostname} completed`);
    return regenerated;
  };

  const deleteManagedDomain = async (
    id: string,
    options?: DeleteManagedDomainOptions
  ): Promise<{ success: boolean; unboundProtocolsCount: number }> => {
    const res = await managedDomainService.deleteManagedDomain(id, options);
    setManagedDomains(prev => prev.filter(d => d.id !== id));
    setCertificates(prev => prev.filter(c => c.id !== id));
    showToastMsg(isRtl ? 'هاست‌نیم مدیریت‌شده و رکورد DNS با موفقیت حذف شدند' : 'Managed hostname and DNS record deleted');
    return res;
  };

  const getManagedDomainDiagnostics = async (hostname: string, targetIp: string): Promise<DnsResolverDiagnostic[]> => {
    return managedDomainService.getResolverDiagnostics(hostname, targetIp);
  };

  const getDependentProtocols = async (id: string): Promise<string[]> => {
    return managedDomainService.getDependentProtocols(id);
  };

  const issueManagedFreeDomainCert = async (params: {
    serverId: string;
    serverIp?: string;
    autoRenew?: boolean;
  }): Promise<SSLCertificate> => {
    const targetServer = servers.find(s => s.id === params.serverId) || servers[0];
    const ip = params.serverIp || (targetServer ? targetServer.ip : '185.143.232.10');
    
    const created = await createManagedDomain({
      serverId: targetServer ? targetServer.id : 'srv-de-01',
      publicIp: ip,
      serverSlug: targetServer ? targetServer.name : 'Managed Node',
      autoRenew: params.autoRenew !== false
    });

    return managedDomainService.toSSLCertificate(created);
  };

  const renewCertificate = async (id: string) => {
    if (await isLiveServer()) {
      await apiService.renewCertificate(id);
      setCertificates(await apiService.getCertificates());
      showToastMsg(isRtl ? 'وضعیت تمدید از سرور دریافت شد' : 'Certificate renewal status received from server');
      return;
    }
    const isManaged = managedDomains.some(d => d.id === id);
    if (isManaged) {
      await renewManagedDomain(id);
      return;
    }

    setCertificates(prev => prev.map(c => {
      if (c.id !== id) return c;
      return {
        ...c,
        status: 'Healthy',
        daysRemaining: 90,
        expiresAt: new Date(Date.now() + 90 * 86400000).toISOString().split('T')[0],
        lastRenewal: new Date().toISOString().split('T')[0],
        nextRenewal: new Date(Date.now() + 60 * 86400000).toISOString().split('T')[0],
        renewalState: 'automatic'
      };
    }));
    showToastMsg(isRtl ? 'گواهینامه با موفقیت تمدید شد' : 'Certificate renewed via ACME challenge');
  };

  const revokeCertificate = async (id: string) => {
    if(await isLiveServer()){
      showToastMsg(isRtl ? 'ابطال گواهی نصب‌شده هنوز پیاده‌سازی نشده است؛ گواهی سرور تغییری نکرد.' : 'Installed certificate revocation is not implemented; the server certificate was not changed.');
      return;
    }
    const isManaged = managedDomains.some(d => d.id === id);
    if (isManaged) {
      await deleteManagedDomain(id, { force: true, unbindProtocols: true });
      return;
    }
    setCertificates(prev => prev.filter(c => c.id !== id));
    showToastMsg(isRtl ? 'گواهینامه حذف / ابطال گردید' : 'Certificate revoked & unbound');
  };

  const toggleCertAutoRenew = async (id: string) => {
    if (await isLiveServer()) {
      try {
        await apiService.toggleCertAutoRenew(id);
        setCertificates(await apiService.getCertificates());
        showToastMsg(isRtl ? 'تنظیم تمدید خودکار روی سرور ذخیره شد' : 'Automatic renewal setting saved on server');
      } catch (error) {
        showToastMsg(error instanceof Error ? error.message : 'Certificate renewal setting failed');
      }
      return;
    }
    setCertificates(prev => prev.map(c => {
      if (c.id !== id) return c;
      const nextVal = !c.autoRenew;
      return {
        ...c,
        autoRenew: nextVal,
        renewalState: nextVal ? 'automatic' : 'manual'
      };
    }));
    setManagedDomains(prev => prev.map(d => {
      if (d.id !== id) return d;
      return { ...d, autoRenew: !d.autoRenew };
    }));
  };

  const clearLogs = async () => {
    if (await isLiveServer()) {
      try {
        setLogs(await apiService.clearLogs());
        showToastMsg(isRtl ? 'رویدادهای مدیریتی پنل پاک شدند؛ گزارش سرویس‌ها حفظ شد' : 'Panel audit events cleared; service journal retained');
      } catch (error) {
        showToastMsg(error instanceof Error ? error.message : 'Log clearing failed');
      }
      return;
    }
    setLogs([]);
    showToastMsg('Log buffer cleared');
  };

  return (
    <I18nContext.Provider value={{ language, t, isRtl, dir }}>
      <AppContext.Provider
        value={{
          experience,
          setExperience,
          language,
          setLanguage,
          mode,
          setMode,
          t,
          isRtl,
          dir,
          installerStep,
          setInstallerStep,
          installerDraft,
          updateInstallerDraft,
          resetInstaller,
          windowsScreen,
          setWindowsScreen,
          vpnConnected,
          setVpnConnected,
          webScreen,
          setWebScreen,
          webAuthenticated,
          setWebAuthenticated,
          servers,
          clients,
          protocols,
          tunnels,
          routes,
          certificates,
          managedDomains,
          logs,
          countryProfiles,
          globalDns,
          updateGlobalDns,
          testGlobalDns,
          panelAccess,
          updatePanelAccess,
          reloadDomainData,
          addServer,
          provisionServer: addServer,
          removeServer,
          rebootServer,
          testServer,
          createClient,
          updateClient,
          resetClientTraffic,
          deleteClient,
          toggleProtocol,
          addProtocol,
          deleteProtocol,
          addRoute,
          updateRoute,
          deleteRoute,
          addTunnel,
          updateTunnel,
          removeTunnel,
          testTunnel,
          createManagedDomain,
          checkManagedDomainDns,
          renewManagedDomain,
          regenerateManagedDomain,
          deleteManagedDomain,
          getManagedDomainDiagnostics,
          getDependentProtocols,
          issueUserDomainCert,
          issueManagedFreeDomainCert,
          renewCertificate,
          revokeCertificate,
          validateCertDns,
          toggleCertAutoRenew,
          clearLogs,
          showHandoffModal,
          setShowHandoffModal,
          toast,
          setToast: showToastMsg
        }}
      >
        {runtimeReady ? children : null}
      </AppContext.Provider>
    </I18nContext.Provider>
  );
};

export const useApp = () => {
  const context = useContext(AppContext);
  if (!context) {
    throw new Error('useApp must be used within an AppProvider');
  }
  return context;
};
