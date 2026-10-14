import {ProfileQr} from '../common/ProfileQr';
import {wireguardFilename,checkedWireguardProfile} from '../../services/profileExport';
import React, { useState, useEffect } from 'react';
import { 
  Shield, 
  Plus, 
  Download, 
  QrCode, 
  Copy, 
  Trash2, 
  Check, 
  RotateCcw, 
  Terminal, 
  Sliders, 
  Users, 
  Key, 
  Network, 
  Cpu, 
  CheckCircle2, 
  AlertCircle, 
  Settings2,
  ExternalLink,
  Smartphone,
  Laptop,
  Radio,
  Layers,
  Activity,
  Edit2,
  Lock,
  Zap,
  Globe,
  FileCode,
  Sparkles,
  Wifi
} from 'lucide-react';
import { 
  WireguardConfig, 
  WireguardPeer, 
  WireguardInboundListener, 
  WireguardActiveSession 
} from '../../types/wireguardAndSsh';
import { wireguardAndSshService } from '../../services/wireguardAndSshService';
import { liveServerDetected } from '../../services/liveMode';
import { GlassCard } from '../common/GlassCard';
import { Modal } from '../common/Modal';

interface WireguardSetupViewProps {
  language: 'en' | 'fa';
  onToast: (msg: string) => void;
  serverIp?: string;
  onNavigateToClients?: () => void;
}

export const WireguardSetupView: React.FC<WireguardSetupViewProps> = ({
  language,
  onToast,
  serverIp,
  onNavigateToClients
}) => {
  const [config, setConfig] = useState<WireguardConfig>(() => wireguardAndSshService.getWgConfig());
  const [activeTab, setActiveTab] = useState<'inbounds' | 'clients' | 'interface' | 'amnezia' | 'sessions'>('inbounds');
  
  // Modals state
  const [isAddInboundOpen, setIsAddInboundOpen] = useState(false);
  const [editingInbound, setEditingInbound] = useState<WireguardInboundListener | null>(null);
  const [isAddPeerOpen, setIsAddPeerOpen] = useState(false);
  const [qrPeer, setQrPeer] = useState<WireguardPeer | null>(null);
  const [serverConfOpen, setServerConfOpen] = useState(false);
  const [selectedInboundForConf, setSelectedInboundForConf] = useState<string>('inbound-wg-kernel');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Inbound Form State
  const [ibTag, setIbTag] = useState('');
  const [ibInterfaceName, setIbInterfaceName] = useState('wg0');
  const [ibProtocol, setIbProtocol] = useState<WireguardInboundListener['protocol']>('wireguard-kernel');
  const [ibName, setIbName] = useState('');
  const [ibPort, setIbPort] = useState<number>(51820);
  const [ibListenIp, setIbListenIp] = useState('0.0.0.0');
  const [ibIpv4, setIbIpv4] = useState('10.66.66.1/24');
  const [ibIpv6, setIbIpv6] = useState('fd42:42:42::1/64');
  const [ibMtu, setIbMtu] = useState<number>(1280);
  const [ibDns, setIbDns] = useState('1.1.1.1, 8.8.8.8');
  const [ibEndpointHost, setIbEndpointHost] = useState(serverIp || 'de.sorna-infra.net');
  const [ibDescription, setIbDescription] = useState('');
  
  // Amnezia Obfuscation parameters for Inbound
  const [ibObfsEnabled, setIbObfsEnabled] = useState(false);
  const [ibJc, setIbJc] = useState(4);
  const [ibJmin, setIbJmin] = useState(40);
  const [ibJmax, setIbJmax] = useState(70);
  const [ibS1, setIbS1] = useState(15);
  const [ibS2, setIbS2] = useState(45);
  const [ibH1, setIbH1] = useState('1');
  const [ibH2, setIbH2] = useState('2');
  const [ibH3, setIbH3] = useState('3');
  const [ibH4, setIbH4] = useState('4');

  // Peer Filter & Form State
  const [peerFilterInbound, setPeerFilterInbound] = useState<string>('all');
  const [peerSearch, setPeerSearch] = useState('');
  const [newPeerName, setNewPeerName] = useState('');
  const [newPeerInboundTag, setNewPeerInboundTag] = useState('inbound-wg-kernel');
  const [newPeerIp, setNewPeerIp] = useState('');
  const [newPeerPsk, setNewPeerPsk] = useState(true);
  const [newPeerKeepalive, setNewPeerKeepalive] = useState(25);
  const [newPeerMtu, setNewPeerMtu] = useState(1280);

  // Interface Master Tuning State
  const [editPort, setEditPort] = useState(config.listenPort);
  const [editIpv4, setEditIpv4] = useState(config.addressIpv4);
  const [editMtu, setEditMtu] = useState(config.mtu);
  const [editDns, setEditDns] = useState(config.dns);
  const [editEndpoint, setEditEndpoint] = useState(serverIp || config.endpointHost);
  const [editPostUp, setEditPostUp] = useState(config.postUp);
  const [editPostDown, setEditPostDown] = useState(config.postDown);

  useEffect(()=>{
    let cancelled=false;
    wireguardAndSshService.loadWgConfig().then(value=>{
      if(cancelled)return;setConfig(value);setEditPort(value.listenPort);setEditIpv4(value.addressIpv4);setEditMtu(value.mtu);setEditDns(value.dns);setEditEndpoint(value.endpointHost);setEditPostUp(value.postUp);setEditPostDown(value.postDown);
    }).catch(error=>{if(!cancelled)onToast(error instanceof Error?error.message:'WireGuard inventory failed');});
    return ()=>{cancelled=true;};
  },[]);
  const refreshConfig = () => {
    wireguardAndSshService.loadWgConfig().then(setConfig).catch(error=>onToast(error instanceof Error?error.message:'WireGuard inventory failed'));
  };
  const unsupportedLive=()=>{
    if(!liveServerDetected())return false;
    onToast('This WireGuard operation requires server migration and is not yet implemented');return true;
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 2000);
    onToast(language === 'fa' ? `${label} در کلیپ‌بورد کپی شد` : `${label} copied to clipboard`);
  };

  const downloadFile = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename.endsWith('.conf')?wireguardFilename(filename.replace(/\.conf$/,'')):filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    onToast(language === 'fa' ? `فایل ${filename} ذخیره شد` : `File ${filename} downloaded`);
  };

  // -------------------------------------------------------------
  // INBOUND MANAGEMENT HANDLERS
  // -------------------------------------------------------------
  const handleOpenAddInbound = () => {
    const existingCount = config.inboundListeners?.length || 0;
    const tag = `inbound-wg-custom-${existingCount + 1}`;
    setIbTag(tag);
    setIbInterfaceName(`wg${existingCount}`);
    setIbProtocol('wireguard-kernel');
    setIbName(`Custom WireGuard (${ibInterfaceName})`);
    setIbPort(51820 + existingCount);
    setIbListenIp('0.0.0.0');
    setIbIpv4(`10.${80 + existingCount}.${80 + existingCount}.1/24`);
    setIbIpv6(`fd42:${80 + existingCount}:${80 + existingCount}::1/64`);
    setIbMtu(1280);
    setIbDns('1.1.1.1, 8.8.8.8');
    setIbEndpointHost(serverIp || config.endpointHost);
    setIbDescription('Standard WireGuard inbound listener with Linux kernel fastpath acceleration.');
    setIbObfsEnabled(false);
    setIbJc(4);
    setIbJmin(40);
    setIbJmax(70);
    setIbS1(15);
    setIbS2(45);
    setIbH1('1');
    setIbH2('2');
    setIbH3('3');
    setIbH4('4');
    setEditingInbound(null);
    setIsAddInboundOpen(true);
  };

  const handleOpenEditInbound = (ib: WireguardInboundListener) => {
    setEditingInbound(ib);
    setIbTag(ib.tag);
    setIbInterfaceName(ib.interfaceName);
    setIbProtocol(ib.protocol);
    setIbName(ib.name);
    setIbPort(ib.listenPort);
    setIbListenIp(ib.listenIp);
    setIbIpv4(ib.addressIpv4);
    setIbIpv6(ib.addressIpv6);
    setIbMtu(ib.mtu);
    setIbDns(ib.dns);
    setIbEndpointHost(ib.endpointHost || serverIp || config.endpointHost);
    setIbDescription(ib.description);
    setIbObfsEnabled(ib.obfuscation?.enabled || ib.protocol === 'amnezia-wg');
    setIbJc(ib.obfuscation?.jc ?? 4);
    setIbJmin(ib.obfuscation?.jmin ?? 40);
    setIbJmax(ib.obfuscation?.jmax ?? 70);
    setIbS1(ib.obfuscation?.s1 ?? 15);
    setIbS2(ib.obfuscation?.s2 ?? 45);
    setIbH1(ib.obfuscation?.h1 ?? '1');
    setIbH2(ib.obfuscation?.h2 ?? '2');
    setIbH3(ib.obfuscation?.h3 ?? '3');
    setIbH4(ib.obfuscation?.h4 ?? '4');
    setIsAddInboundOpen(true);
  };

  const handleSaveInbound = async (e: React.FormEvent) => {
    e.preventDefault();
    if(liveServerDetected()){
      if(!editingInbound){unsupportedLive();return;}
      const unchanged = ibTag.trim()===editingInbound.tag && ibInterfaceName.trim()===editingInbound.interfaceName
        && ibProtocol===editingInbound.protocol && ibName.trim()===editingInbound.name
        && ibListenIp.trim()===editingInbound.listenIp && ibIpv4.trim()===editingInbound.addressIpv4
        && ibIpv6.trim()===editingInbound.addressIpv6 && ibDescription.trim()===editingInbound.description
        && !ibObfsEnabled && !editingInbound.obfuscation?.enabled;
      if(!unchanged){onToast('Only port, MTU, endpoint and DNS changes are supported for the installed WireGuard listener');return;}
      try{
        const saved=await wireguardAndSshService.applyWgInterface({listenPort:Number(ibPort),mtu:Number(ibMtu),endpointHost:ibEndpointHost.trim(),dns:ibDns.trim()});
        setConfig(saved);
        setIsAddInboundOpen(false);
        onToast('WireGuard listener updated on the server');
      }catch(error){onToast(error instanceof Error?error.message:'WireGuard listener update failed');}
      return;
    }
    if (!ibTag || !ibName) return;

    const keys = wireguardAndSshService.generateKeyPair();

    const payload: Omit<WireguardInboundListener, 'id'> = {
      tag: ibTag.trim(),
      interfaceName: ibInterfaceName.trim(),
      protocol: ibProtocol,
      name: ibName.trim(),
      listenPort: Number(ibPort),
      listenIp: ibListenIp.trim(),
      enable: true,
      addressIpv4: ibIpv4.trim(),
      addressIpv6: ibIpv6.trim(),
      mtu: Number(ibMtu),
      dns: ibDns.trim(),
      privateKey: editingInbound?.privateKey || keys.privateKey,
      publicKey: editingInbound?.publicKey || keys.publicKey,
      endpointHost: ibEndpointHost.trim(),
      description: ibDescription.trim(),
      obfuscation: ibObfsEnabled || ibProtocol === 'amnezia-wg' ? {
        enabled: true,
        type: 'amnezia',
        jc: Number(ibJc),
        jmin: Number(ibJmin),
        jmax: Number(ibJmax),
        s1: Number(ibS1),
        s2: Number(ibS2),
        h1: ibH1,
        h2: ibH2,
        h3: ibH3,
        h4: ibH4
      } : undefined
    };

    if (editingInbound) {
      wireguardAndSshService.updateWgInbound(editingInbound.id, payload);
      onToast(language === 'fa' ? `اینباند ${ibName} بروزرسانی شد` : `Inbound ${ibName} updated`);
    } else {
      wireguardAndSshService.addWgInbound(payload);
      onToast(language === 'fa' ? `اینباند جدید ${ibName} با موفقیت افزوده شد` : `New WireGuard inbound ${ibName} added`);
    }

    refreshConfig();
    setIsAddInboundOpen(false);
  };

  const handleToggleInbound = async (id:string) => {
    const inbound=config.inboundListeners?.find(item=>item.id===id);
    if(!inbound)return;
    try{setConfig(await wireguardAndSshService.setInstalledInboundEnabled(id,!inbound.enable));onToast('WireGuard service state updated on server');}
    catch(error){onToast(error instanceof Error?error.message:'WireGuard service update failed');}
  };

  const handleDeleteInbound = (id: string, name: string) => {
    if(unsupportedLive())return;
    wireguardAndSshService.deleteWgInbound(id);
    refreshConfig();
    onToast(language === 'fa' ? `اینباند ${name} حذف شد` : `Inbound ${name} deleted`);
  };

  // -------------------------------------------------------------
  // PEER / CLIENT MANAGEMENT HANDLERS
  // -------------------------------------------------------------
  const handleOpenAddPeer = () => {
    const defaultTag = config.inboundListeners?.[0]?.tag || 'inbound-wg-kernel';
    setNewPeerName(`client-${Date.now().toString().slice(-4)}`);
    setNewPeerInboundTag(defaultTag);
    setNewPeerIp(wireguardAndSshService.getNextPeerIp(defaultTag));
    setNewPeerPsk(true);
    setNewPeerKeepalive(25);
    setNewPeerMtu(config.mtu || 1280);
    setIsAddPeerOpen(true);
  };

  const handleInboundChangeForNewPeer = (tag: string) => {
    setNewPeerInboundTag(tag);
    setNewPeerIp(wireguardAndSshService.getNextPeerIp(tag));
    const matched = config.inboundListeners?.find(i => i.tag === tag);
    if (matched) {
      setNewPeerMtu(matched.mtu);
    }
  };

  const handleSavePeer = async (e: React.FormEvent) => {
    e.preventDefault();
    if(liveServerDetected()){
      try{
        const created=await wireguardAndSshService.createInstalledPeer({name:newPeerName.trim(),inboundTag:newPeerInboundTag,allowedIps:newPeerIp,keepalive:newPeerKeepalive,mtu:newPeerMtu,usePresharedKey:newPeerPsk});
        setConfig(wireguardAndSshService.getWgConfig());setIsAddPeerOpen(false);setQrPeer(created);onToast('WireGuard peer created on the server');
      }catch(error){onToast(error instanceof Error?error.message:'WireGuard peer creation failed');}
      return;
    }
    if (!newPeerName.trim()) return;

    const keys = wireguardAndSshService.generateKeyPair();
    const psk = newPeerPsk ? wireguardAndSshService.generatePresharedKey() : undefined;

    const created = wireguardAndSshService.addPeer({
      name: newPeerName.trim(),
      inboundTag: newPeerInboundTag,
      allowedIps: newPeerIp,
      publicKey: keys.publicKey,
      privateKey: keys.privateKey,
      presharedKey: psk,
      persistentKeepalive: newPeerKeepalive,
      enabled: true
    });

    refreshConfig();
    setIsAddPeerOpen(false);
    onToast(language === 'fa' ? `پیر ${created.name} با موفقیت ایجاد شد` : `WireGuard peer ${created.name} created`);
    setQrPeer(created);
  };

  const handleTogglePeer = async (id:string,current:boolean) => {
    try{setConfig(await wireguardAndSshService.setPeerEnabled(id,!current));onToast('WireGuard peer state updated on server');}
    catch(error){onToast(error instanceof Error?error.message:'WireGuard peer update failed');}
  };

  const handleDeletePeer = async (id:string,name:string) => {
    try{setConfig(await wireguardAndSshService.deleteInstalledPeer(id));onToast(`WireGuard peer ${name} removed; other account protocols are preserved`);}
    catch(error){onToast(error instanceof Error?error.message:'WireGuard peer removal failed');}
  };

  const handleKillSession = async (sessId:string,peerName:string) => {
    try{
      setConfig(await wireguardAndSshService.disconnectInstalledPeer(sessId));
      onToast(`WireGuard peer ${peerName} disabled; enable it from the peer list to reconnect`);
    }catch(error){onToast(error instanceof Error?error.message:'WireGuard disconnect failed');}
  };

  // -------------------------------------------------------------
  // INTERFACE MASTER SETTINGS
  // -------------------------------------------------------------
  const handleSaveInterfaceConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    try{
      const saved=await wireguardAndSshService.applyWgInterface({listenPort:Number(editPort),addressIpv4:editIpv4,mtu:Number(editMtu),dns:editDns,endpointHost:editEndpoint,postUp:editPostUp,postDown:editPostDown});
      setConfig(saved);onToast('Settings saved on server; download updated client profiles after endpoint or port changes');
    }catch(error){onToast(error instanceof Error?error.message:'WireGuard update failed');}
  };
  const handleRegenerateServerKeys = async () => {
    try{
      const saved=await wireguardAndSshService.rotateInstalledServerKey();setConfig(saved);
      onToast('Server key rotated; clients must download updated profiles');
    }catch(error){onToast(error instanceof Error?error.message:'WireGuard key rotation failed');}
  };

  // Filtered Peers
  const filteredPeers = (config.peers || []).filter(p => {
    const matchesInbound = peerFilterInbound === 'all' || (p.inboundTag || 'inbound-wg-kernel') === peerFilterInbound;
    const matchesSearch = !peerSearch || p.name.toLowerCase().includes(peerSearch.toLowerCase()) || p.allowedIps.includes(peerSearch);
    return matchesInbound && matchesSearch;
  });

  const activeSessions = wireguardAndSshService.getActiveWgSessions();

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* ========================================================================= */}
      {/* SUB-NAVIGATION TABS */}
      {/* ========================================================================= */}
      <div className="flex items-center gap-2 overflow-x-auto pb-1 border-b border-white/10">
        <button
          type="button"
          onClick={() => setActiveTab('inbounds')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            activeTab === 'inbounds'
              ? 'bg-[#3BF282] text-slate-950 shadow-md shadow-[#3BF282]/20'
              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Layers className="w-4 h-4" />
          <span>{language === 'fa' ? 'لیسنده‌ها و اینترفیس‌های پایه (Inbounds)' : 'Base Inbound Listeners'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-black/20 text-[10px] font-mono">
            {config.inboundListeners?.length || 0}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('clients')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            activeTab === 'clients'
              ? 'bg-[#3BF282] text-slate-950 shadow-md shadow-[#3BF282]/20'
              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Users className="w-4 h-4" />
          <span>{language === 'fa' ? 'پیرها و کاربران همگام‌شده (Peers)' : 'Synchronized Peers & Clients'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-black/20 text-[10px] font-mono">
            {config.peers?.length || 0}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('amnezia')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            activeTab === 'amnezia'
              ? 'bg-[#3BF282] text-slate-950 shadow-md shadow-[#3BF282]/20'
              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Shield className="w-4 h-4" />
          <span>{language === 'fa' ? 'تنظیمات AmneziaWG (ضد DPI ایران)' : 'AmneziaWG Anti-DPI Suite'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-mono">
            DPI Bypass
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('interface')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            activeTab === 'interface'
              ? 'bg-[#3BF282] text-slate-950 shadow-md shadow-[#3BF282]/20'
              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Sliders className="w-4 h-4" />
          <span>{language === 'fa' ? 'تیونینگ هسته لینوکس و فایروال' : 'Kernel & Firewall NAT'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sessions')}
          className={`flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-bold whitespace-nowrap transition-all ${
            activeTab === 'sessions'
              ? 'bg-[#3BF282] text-slate-950 shadow-md shadow-[#3BF282]/20'
              : 'bg-white/5 text-slate-400 hover:text-white hover:bg-white/10'
          }`}
        >
          <Activity className="w-4 h-4" />
          <span>{language === 'fa' ? 'نشست‌های زنده کرنل (Live Sessions)' : 'Live Kernel Sessions'}</span>
          {activeSessions.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-mono animate-pulse">
              {activeSessions.length}
            </span>
          )}
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: BASE INBOUND LISTENERS */}
      {/* ========================================================================= */}
      {activeTab === 'inbounds' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/5 p-4 rounded-2xl border border-white/5">
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <Network className="w-4 h-4 text-[#3BF282]" />
                <span>{language === 'fa' ? 'لیسنده‌های فعال WireGuard در سرور' : 'Active WireGuard Inbound Listeners'}</span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {language === 'fa'
                  ? 'هر لیسنده یک اینترفیس شبکه (مانند wg0 یا awg0)، پورت شنود اختصاصی و رنج آی‌پی ساب‌نت را مدیریت می‌کند.'
                  : 'Each inbound listener binds an interface (such as wg0 or awg0), UDP listening port, and dedicated subnet IP pool.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleOpenAddInbound}
              className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs transition-all shadow-md shadow-[#3BF282]/10"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'fa' ? 'افزودن اینباند جدید' : 'Add Inbound Listener'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {(config.inboundListeners || []).map((ib) => {
              const assignedPeers = (config.peers || []).filter(p => (p.inboundTag || 'inbound-wg-kernel') === ib.tag);
              const isAmnezia = ib.protocol === 'amnezia-wg' || ib.obfuscation?.enabled;
              const isWarp = ib.protocol === 'wireguard-warp';

              return (
                <GlassCard
                  key={ib.id}
                  className={`p-5 transition-all flex flex-col justify-between border ${
                    ib.enable ? 'border-white/10 hover:border-white/20' : 'border-white/5 opacity-60'
                  }`}
                >
                  <div className="space-y-3">
                    {/* Card Header */}
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold uppercase ${
                            isAmnezia
                              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                              : isWarp
                                ? 'bg-orange-500/20 text-orange-300 border border-orange-500/30'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                          }`}>
                            {ib.protocol}
                          </span>
                          <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-white/10 text-slate-300">
                            {ib.interfaceName}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-white tracking-tight">{ib.name}</h3>
                      </div>

                      {/* Enable Switch */}
                      <button
                        type="button"
                        onClick={() => handleToggleInbound(ib.id)}
                        className={`w-10 h-5 rounded-full transition-colors relative p-0.5 flex-shrink-0 ${
                          ib.enable ? 'bg-[#3BF282]' : 'bg-white/10'
                        }`}
                        title={ib.enable ? 'Disable' : 'Enable'}
                      >
                        <div
                          className={`w-4 h-4 rounded-full bg-slate-950 transition-transform ${
                            ib.enable ? 'translate-x-5' : 'translate-x-0'
                          }`}
                        />
                      </button>
                    </div>

                    {/* Description */}
                    <p className="text-[11px] text-slate-400 line-clamp-2 leading-relaxed">
                      {ib.description}
                    </p>

                    {/* Metadata Grid */}
                    <div className="grid grid-cols-2 gap-2 pt-2 border-t border-white/5 text-[11px] font-mono">
                      <div className="p-2 rounded-lg bg-black/40 border border-white/5">
                        <span className="text-[9px] text-slate-500 block uppercase font-sans">PORT & PROTOCOL</span>
                        <span className="text-[#3BF282] font-bold">UDP :{ib.listenPort}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-black/40 border border-white/5">
                        <span className="text-[9px] text-slate-500 block uppercase font-sans">SUBNET POOL</span>
                        <span className="text-white truncate block">{ib.addressIpv4}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-black/40 border border-white/5">
                        <span className="text-[9px] text-slate-500 block uppercase font-sans">MTU & DNS</span>
                        <span className="text-slate-300">MTU {ib.mtu}</span>
                      </div>
                      <div className="p-2 rounded-lg bg-black/40 border border-white/5">
                        <span className="text-[9px] text-slate-500 block uppercase font-sans">REGISTERED PEERS</span>
                        <span className="text-blue-300 font-bold">{assignedPeers.length} Peers</span>
                      </div>
                    </div>

                    {/* Amnezia Obfuscation parameters badge if applicable */}
                    {isAmnezia && ib.obfuscation && (
                      <div className="p-2 rounded-lg bg-amber-950/20 border border-amber-500/20 text-[10px] font-mono flex items-center justify-between text-amber-300">
                        <div className="flex items-center gap-1.5">
                          <Zap className="w-3.5 h-3.5" />
                          <span>DPI Obfs Active:</span>
                        </div>
                        <span>Jc={ib.obfuscation.jc} | S1={ib.obfuscation.s1} | H1={ib.obfuscation.h1}</span>
                      </div>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="flex items-center justify-between gap-2 pt-3 mt-3 border-t border-white/5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedInboundForConf(ib.tag);
                        setServerConfOpen(true);
                      }}
                      className="flex items-center gap-1 text-[11px] text-[#3BF282] hover:underline"
                    >
                      <FileCode className="w-3.5 h-3.5" />
                      <span>{language === 'fa' ? 'کانفیگ سرور' : 'Inspect Conf'}</span>
                    </button>

                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => handleOpenEditInbound(ib)}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                        title="Edit Inbound"
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>

                      {config.inboundListeners.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteInbound(ib.id, ib.name)}
                          className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 transition-colors"
                          title="Delete Inbound"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: PEERS & CLIENTS */}
      {/* ========================================================================= */}
      {activeTab === 'clients' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/5 p-4 rounded-2xl border border-white/5">
            <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
              {/* Inbound Tag Filter */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 whitespace-nowrap">{language === 'fa' ? 'اینترفیس:' : 'Filter Interface:'}</span>
                <select
                  value={peerFilterInbound}
                  onChange={(e) => setPeerFilterInbound(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-black/40 border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                >
                  <option value="all">{language === 'fa' ? 'تمام اینباندها' : 'All Interfaces'}</option>
                  {(config.inboundListeners || []).map(ib => (
                    <option key={ib.id} value={ib.tag}>{ib.name} ({ib.interfaceName})</option>
                  ))}
                </select>
              </div>

              {/* Search Box */}
              <input
                type="text"
                value={peerSearch}
                onChange={(e) => setPeerSearch(e.target.value)}
                placeholder={language === 'fa' ? 'جستجو پیر یا آی‌پی...' : 'Search peer name or IP...'}
                className="px-3 py-1.5 rounded-xl bg-black/40 border border-white/10 text-white text-xs placeholder:text-slate-500 focus:border-[#3BF282] focus:outline-none flex-1 max-w-xs font-mono"
              />
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleOpenAddPeer}
                className="flex items-center justify-center gap-2 px-4 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs transition-all shadow-md shadow-[#3BF282]/10"
              >
                <Plus className="w-4 h-4" />
                <span>{language === 'fa' ? 'افزودن پیر WireGuard' : 'Add WireGuard Peer'}</span>
              </button>
            </div>
          </div>

          {filteredPeers.length === 0 ? (
            <div className="p-12 text-center bg-white/5 rounded-2xl border border-white/5 space-y-3">
              <Users className="w-10 h-10 text-slate-500 mx-auto" />
              <div className="text-sm font-bold text-white">
                {language === 'fa' ? 'هیچ پیری با این فیلتر یافت نشد' : 'No WireGuard peers found'}
              </div>
              <p className="text-xs text-slate-400 max-w-md mx-auto">
                {language === 'fa'
                  ? 'می‌توانید با دکمه بالا یک پیر جدید ثبت کنید یا از بخش «کلاینت‌ها» اشتراک با پروتکل WireGuard بسازید.'
                  : 'Create a new peer above or provision a client with WireGuard enabled from the unified Clients tab.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {filteredPeers.map((peer) => {
                const matchedInbound = (config.inboundListeners || []).find(i => i.tag === peer.inboundTag) || config.inboundListeners?.[0];
                const isAmnezia = matchedInbound?.protocol === 'amnezia-wg';
                const isLive = peer.lastHandshake && (peer.lastHandshake.includes('Just') || peer.lastHandshake.includes('min') || peer.lastHandshake.includes('sec'));

                return (
                  <GlassCard
                    key={peer.id}
                    className={`p-5 transition-all flex flex-col justify-between border ${
                      peer.enabled ? 'border-white/10 hover:border-white/20' : 'border-white/5 opacity-50'
                    }`}
                  >
                    <div className="space-y-3">
                      {/* Peer Header */}
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="px-2 py-0.5 rounded-md text-[10px] font-mono bg-white/10 text-slate-300">
                              {matchedInbound?.interfaceName || 'wg0'}
                            </span>
                            {isAmnezia && (
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-mono bg-amber-500/20 text-amber-300">
                                AWG
                              </span>
                            )}
                            <span className={`px-2 py-0.5 rounded-md text-[10px] font-mono flex items-center gap-1 ${
                              isLive 
                                ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' 
                                : 'bg-slate-500/20 text-slate-400'
                            }`}>
                              <span className={`w-1.5 h-1.5 rounded-full ${isLive ? 'bg-emerald-400 animate-pulse' : 'bg-slate-500'}`} />
                              {peer.lastHandshake || 'Never'}
                            </span>
                          </div>
                          <h3 className="text-sm font-bold text-white tracking-tight font-mono truncate">{peer.name}</h3>
                        </div>

                        {/* Peer Enable Switch */}
                        <button
                          type="button"
                          onClick={() => handleTogglePeer(peer.id, peer.enabled)}
                          className={`w-10 h-5 rounded-full transition-colors relative p-0.5 flex-shrink-0 ${
                            peer.enabled ? 'bg-[#3BF282]' : 'bg-white/10'
                          }`}
                          title={peer.enabled ? 'Disable' : 'Enable'}
                        >
                          <div
                            className={`w-4 h-4 rounded-full bg-slate-950 transition-transform ${
                              peer.enabled ? 'translate-x-5' : 'translate-x-0'
                            }`}
                          />
                        </button>
                      </div>

                      {/* Peer Details */}
                      <div className="space-y-2 text-[11px] font-mono">
                        <div className="p-2 rounded-lg bg-black/40 border border-white/5 flex items-center justify-between">
                          <span className="text-slate-500 text-[9px] uppercase font-sans">TUNNEL IP</span>
                          <span className="text-[#3BF282] font-semibold">{peer.allowedIps}</span>
                        </div>

                        <div className="p-2 rounded-lg bg-black/40 border border-white/5 flex items-center justify-between">
                          <span className="text-slate-500 text-[9px] uppercase font-sans">PUBLIC KEY</span>
                          <span className="text-slate-300 truncate max-w-[160px]" title={peer.publicKey}>{peer.publicKey}</span>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[10px]">
                          <div className="p-1.5 rounded bg-black/40 border border-white/5">
                            <span className="text-slate-500 block text-[9px]">DOWNLOAD (RX)</span>
                            <span className="text-emerald-400 font-bold">{peer.transferRx}</span>
                          </div>
                          <div className="p-1.5 rounded bg-black/40 border border-white/5">
                            <span className="text-slate-500 block text-[9px]">UPLOAD (TX)</span>
                            <span className="text-blue-400 font-bold">{peer.transferTx}</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Peer Actions */}
                    <div className="flex items-center justify-between gap-1 pt-3 mt-3 border-t border-white/5">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setQrPeer(peer)}
                          className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#3BF282]/10 hover:bg-[#3BF282]/20 text-[#3BF282] font-semibold text-[11px] transition-colors"
                          title="Show QR Code & Config"
                        >
                          <QrCode className="w-3.5 h-3.5" />
                          <span>QR / Conf</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const conf = isAmnezia
                              ? wireguardAndSshService.generateAmneziaConf(peer)
                              : wireguardAndSshService.generateClientConf(peer);
                            downloadFile(conf, `${peer.name}.${isAmnezia ? 'awg.conf' : 'conf'}`);
                          }}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                          title="Download .conf file"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            const conf = isAmnezia
                              ? wireguardAndSshService.generateAmneziaConf(peer)
                              : wireguardAndSshService.generateClientConf(peer);
                            copyText(conf, `${peer.name} Config`);
                          }}
                          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                          title="Copy Configuration Text"
                        >
                          {copiedKey === `${peer.name} Config` ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                        </button>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleDeletePeer(peer.id, peer.name)}
                        className="p-1.5 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 hover:text-red-300 transition-colors"
                        title="Delete Peer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </GlassCard>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: AMNEZIAWG SUITE (ANTI-DPI) */}
      {/* ========================================================================= */}
      {activeTab === 'amnezia' && (
        <div className="space-y-6">
          <GlassCard className="p-6 border border-amber-500/20 bg-amber-950/10 space-y-4">
            <div className="flex items-start gap-4">
              <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-500/30 flex items-center justify-center flex-shrink-0 text-amber-400">
                <Shield className="w-6 h-6" />
              </div>
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-amber-500/20 text-amber-300 border border-amber-500/30">
                    ANTI-DPI OBFUSCATION
                  </span>
                  <span className="text-xs text-slate-400">Iran DPI Bypass Protocol</span>
                </div>
                <h3 className="text-base font-bold text-white tracking-tight">
                  {language === 'fa' ? 'معماری عبور از فیلترینگ و بازرسی عمیق بسته‌ها (AmneziaWG)' : 'AmneziaWG Protocol Obfuscation Architecture'}
                </h3>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  {language === 'fa'
                    ? 'پروتکل AmneziaWG هدرها و پکت‌های استاندارد WireGuard را با تزریق بسته‌های آشغال تصادفی (Junk Packets) و هدرهای جادویی سفارشی تغییر شکل می‌دهد تا سیستم‌های فیلترینگ (مانند سیستم DPI زیرساخت و همراه اول/ایرانسل) قادر به شناسایی و بلاک الگوی هندشیک وایرگارد نباشند.'
                    : 'AmneziaWG transforms standard WireGuard handshake headers with randomized junk payload injections (Jc/Jmin/Jmax) and custom magic bytes (H1-H4), completely blinding deep packet inspection (DPI) censorship filters.'}
                </p>
              </div>
            </div>

            {/* Architecture Steps */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-3 border-t border-amber-500/20 text-xs">
              <div className="p-3 rounded-xl bg-black/40 border border-amber-500/10 space-y-1">
                <span className="text-[10px] font-mono text-amber-400 block font-bold">1. JUNK PACKETS (Jc/Jmin/Jmax)</span>
                <p className="text-[11px] text-slate-400">
                  {language === 'fa' ? 'ارسال ۴ بسته آشغال با اندازه تصادفی قبل از هندشیک اصلی برای فریب هوش مصنوعی فیلترینگ.' : 'Emits 4 junk packets with random payload sizes before handshake to derail pattern recognition.'}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-black/40 border border-amber-500/10 space-y-1">
                <span className="text-[10px] font-mono text-amber-400 block font-bold">2. HEADER PADDING (S1/S2)</span>
                <p className="text-[11px] text-slate-400">
                  {language === 'fa' ? 'افزودن پدینگ تصادفی به سایز دقیق پیام درخواست و پاسخ اولیه برای تغییر طول پیام.' : 'Adds variable byte padding to handshake initiation & response packets to obscure exact byte sizes.'}
                </p>
              </div>

              <div className="p-3 rounded-xl bg-black/40 border border-amber-500/10 space-y-1">
                <span className="text-[10px] font-mono text-amber-400 block font-bold">3. MAGIC BYTES (H1 - H4)</span>
                <p className="text-[11px] text-slate-400">
                  {language === 'fa' ? 'تغییر بایت‌های شناسایی استاندارد پروتکل وایرگارد در هدر هر بسته IP.' : 'Customized 4-byte protocol identification header overrides standard 0x01/0x02/0x03 WG identifiers.'}
                </p>
              </div>
            </div>
          </GlassCard>

          {/* Quick Client Config Generator for Amnezia */}
          <GlassCard className="p-6 border border-white/10 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {language === 'fa' ? 'تولید کانفیگ Amnezia VPN کلاینت' : 'Generate Amnezia Client Configuration'}
                </h3>
                <p className="text-xs text-slate-400">
                  {language === 'fa' ? 'فایل .conf سازگار با نرم‌افزار رسمی Amnezia VPN برای اندروید، iOS و ویندوز.' : 'Download ready-to-import configuration for the official Amnezia VPN app.'}
                </p>
              </div>

              {config.peers?.[0] && (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      const conf = wireguardAndSshService.generateAmneziaConf(config.peers[0]);
                      downloadFile(conf, `${config.peers[0].name}.awg.conf`);
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-xs transition-colors"
                  >
                    <Download className="w-4 h-4" />
                    <span>Download Amnezia .conf</span>
                  </button>
                </div>
              )}
            </div>

            {config.peers?.[0] && (
              <pre className="p-4 rounded-xl bg-black/60 border border-white/10 font-mono text-xs text-amber-300 overflow-x-auto select-all leading-relaxed">
                {wireguardAndSshService.generateAmneziaConf(config.peers[0])}
              </pre>
            )}
          </GlassCard>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: KERNEL ROUTING & FIREWALL NAT */}
      {/* ========================================================================= */}
      {activeTab === 'interface' && (
        <div className="space-y-6">
          <GlassCard className="p-6 border border-white/10 space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/5 pb-4">
              <div>
                <h3 className="text-base font-bold text-white">
                  {language === 'fa' ? 'تنظیمات هسته لینوکس و روتینگ NAT سرور' : 'Linux Kernel Module & NAT Routing'}
                </h3>
                <p className="text-xs text-slate-400 mt-0.5">
                  {language === 'fa' ? 'پیکربندی ماژول هسته wireguard.ko، فوروارد پکت‌ها و قوانین iptables NAT.' : 'Global WireGuard kernel daemon parameters, sysctl packet forwarding, and iptables masquerade.'}
                </p>
              </div>

              <button
                type="button"
                onClick={handleRegenerateServerKeys}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white border border-white/10 text-xs transition-colors"
              >
                <RotateCcw className="w-3.5 h-3.5 text-blue-400" />
                <span>{language === 'fa' ? 'تولید مجدد کلیدهای سرور' : 'Regenerate Server Keys'}</span>
              </button>
            </div>

            {/* Server Keys Display */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1.5">
                <span className="text-[10px] font-mono text-slate-500 uppercase block font-sans">SERVER PUBLIC KEY (DISTRIBUTED TO CLIENTS)</span>
                <div className="flex items-center justify-between font-mono text-xs text-white">
                  <span className="truncate mr-2">{config.publicKey}</span>
                  <button
                    type="button"
                    onClick={() => copyText(config.publicKey, 'Server Public Key')}
                    className="text-slate-400 hover:text-[#3BF282]"
                  >
                    {copiedKey === 'Server Public Key' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1.5">
                <span className="text-[10px] font-mono text-slate-500 uppercase block font-sans">SERVER PRIVATE KEY (SECRET)</span>
                <div className="flex items-center justify-between font-mono text-xs text-white">
                  <span className="truncate mr-2 font-bold text-amber-400">••••••••••••••••••••••••••••••••••••••••••••</span>
                  <button
                    type="button"
                    onClick={() => copyText(config.privateKey, 'Server Private Key')}
                    className="text-slate-400 hover:text-[#3BF282]"
                  >
                    {copiedKey === 'Server Private Key' ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            {/* Interface Tuning Form */}
            <form onSubmit={handleSaveInterfaceConfig} className="space-y-4 pt-2">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {language === 'fa' ? 'پورت پیش‌فرض شنود (Port)' : 'Default Listen Port'}
                  </label>
                  <input
                    type="number"
                    value={editPort}
                    onChange={(e) => setEditPort(parseInt(e.target.value) || 51820)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {language === 'fa' ? 'آدرس ساب‌نت IPv4 سرور' : 'Server IPv4 Subnet'}
                  </label>
                  <input
                    type="text"
                    value={editIpv4}
                    onChange={(e) => setEditIpv4(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {language === 'fa' ? 'سایز MTU پکت‌ها' : 'MTU Packet Size'}
                  </label>
                  <input
                    type="number"
                    value={editMtu}
                    onChange={(e) => setEditMtu(parseInt(e.target.value) || 1280)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {language === 'fa' ? 'سرورهای DNS کلاینت' : 'Client DNS Servers'}
                  </label>
                  <input
                    type="text"
                    value={editDns}
                    onChange={(e) => setEditDns(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-300 mb-1">
                    {language === 'fa' ? 'دامنه یا آدرس اندپوینت سرور' : 'Server Endpoint Host / Domain'}
                  </label>
                  <input
                    type="text"
                    value={editEndpoint}
                    onChange={(e) => setEditEndpoint(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                    required
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'دستورات فایروال هنگام راه‌اندازی (PostUp)' : 'PostUp Firewall Rules (iptables)'}
                </label>
                <input
                  type="text"
                  value={editPostUp}
                  onChange={(e) => setEditPostUp(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'دستورات فایروال هنگام توقف (PostDown)' : 'PostDown Firewall Rules'}
                </label>
                <input
                  type="text"
                  value={editPostDown}
                  onChange={(e) => setEditPostDown(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                />
              </div>

              <div className="flex justify-end pt-2">
                <button
                  type="submit"
                  className="px-5 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs transition-colors shadow-md shadow-[#3BF282]/10"
                >
                  {language === 'fa' ? 'ذخیره تنظیمات اینترفیس' : 'Save Kernel Settings'}
                </button>
              </div>
            </form>
          </GlassCard>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: LIVE KERNEL SESSIONS */}
      {/* ========================================================================= */}
      {activeTab === 'sessions' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between bg-white/5 p-4 rounded-2xl border border-white/5">
            <div>
              <div className="text-sm font-bold text-white flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#3BF282]" />
                <span>{language === 'fa' ? 'نشست‌ها و هندشیک‌های زنده هسته لینوکس' : 'Live Kernel Active Sessions'}</span>
              </div>
              <p className="text-xs text-slate-400 mt-0.5">
                {language === 'fa'
                  ? 'دستگاه‌هایی که در حال حاضر تبادل ترافیک با هسته لینوکس (wireguard.ko) دارند.'
                  : 'Real-time peers actively communicating with the kernel module.'}
              </p>
            </div>

            <button
              type="button"
              onClick={refreshConfig}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 text-xs font-semibold"
            >
              <RotateCcw className="w-3.5 h-3.5 text-[#3BF282]" />
              <span>{language === 'fa' ? 'بروزرسانی وضعیت' : 'Refresh State'}</span>
            </button>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-white/5 bg-black/40">
            <table className="w-full text-left text-xs font-mono">
              <thead className="bg-white/5 text-slate-400 uppercase text-[10px] border-b border-white/5">
                <tr>
                  <th className="p-3.5">Peer Name</th>
                  <th className="p-3.5">Inbound Interface</th>
                  <th className="p-3.5">Public Endpoint</th>
                  <th className="p-3.5">Tunnel IP</th>
                  <th className="p-3.5">Latest Handshake</th>
                  <th className="p-3.5">Traffic (RX/TX)</th>
                  <th className="p-3.5">Latency</th>
                  <th className="p-3.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {activeSessions.map((sess) => (
                  <tr key={sess.id} className="hover:bg-white/5 transition-colors">
                    <td className="p-3.5 font-bold text-white flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span>{sess.peerName}</span>
                    </td>
                    <td className="p-3.5 text-slate-300">
                      <span className="px-2 py-0.5 rounded bg-white/10 text-[10px]">
                        {sess.inboundTag}
                      </span>
                    </td>
                    <td className="p-3.5 text-blue-300">{sess.endpoint}</td>
                    <td className="p-3.5 text-[#3BF282]">{sess.allowedIp}</td>
                    <td className="p-3.5 text-slate-300">{sess.latestHandshake}</td>
                    <td className="p-3.5 text-slate-300">
                      <span className="text-emerald-400">↓ {sess.transferRx}</span> / <span className="text-blue-400">↑ {sess.transferTx}</span>
                    </td>
                    <td className="p-3.5 text-amber-300">{liveServerDetected()?'—':`${sess.pingMs} ms`}</td>
                    <td className="p-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => handleKillSession(sess.id, sess.peerName)}
                        className="px-2.5 py-1 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 text-[11px] font-semibold transition-colors"
                      >
                        Disconnect
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD / EDIT INBOUND LISTENER */}
      {/* ========================================================================= */}
      {isAddInboundOpen && (
        <Modal
          isOpen={true}
          onClose={() => setIsAddInboundOpen(false)}
          title={editingInbound 
            ? (language === 'fa' ? `ویرایش اینباند: ${editingInbound.name}` : `Edit Inbound Listener: ${editingInbound.name}`)
            : (language === 'fa' ? 'افزودن لیسنده پایه جدید WireGuard' : 'Add New WireGuard Inbound Listener')}
          maxWidth="lg"
        >
          <form onSubmit={handleSaveInbound} className="space-y-4 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'نام نمایشی اینباند' : 'Inbound Display Name'}
                </label>
                <input
                  type="text"
                  value={ibName}
                  onChange={(e) => setIbName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  placeholder="Kernel WireGuard (wg0)"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'برچسب یکتا (Tag)' : 'Unique Inbound Tag'}
                </label>
                <input
                  type="text"
                  value={ibTag}
                  onChange={(e) => setIbTag(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  placeholder="inbound-wg-kernel"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'نوع پروتکل' : 'Protocol Engine'}
                </label>
                <select
                  value={ibProtocol}
                  onChange={(e) => {
                    const val = e.target.value as any;
                    setIbProtocol(val);
                    if (val === 'amnezia-wg') {
                      setIbObfsEnabled(true);
                      setIbMtu(1360);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                >
                  <option value="wireguard-kernel">Kernel WireGuard (wireguard.ko)</option>
                  <option value="amnezia-wg">AmneziaWG (Anti-DPI Obfuscated)</option>
                  <option value="wireguard-warp">Cloudflare WARP Anycast</option>
                  <option value="wireguard-go">WireGuard-Go Userspace</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'نام اینترفیس (wgX)' : 'Interface Name'}
                </label>
                <input
                  type="text"
                  value={ibInterfaceName}
                  onChange={(e) => setIbInterfaceName(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  placeholder="wg0"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'پورت شنود UDP' : 'Listen UDP Port'}
                </label>
                <input
                  type="number"
                  value={ibPort}
                  onChange={(e) => setIbPort(parseInt(e.target.value) || 51820)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'آدرس ساب‌نت IPv4' : 'IPv4 Address Subnet'}
                </label>
                <input
                  type="text"
                  value={ibIpv4}
                  onChange={(e) => setIbIpv4(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  placeholder="10.66.66.1/24"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'سایز MTU پکت‌ها' : 'MTU Size'}
                </label>
                <input
                  type="number"
                  value={ibMtu}
                  onChange={(e) => setIbMtu(parseInt(e.target.value) || 1280)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  required
                />
              </div>
            </div>

            {/* Amnezia Obfuscation parameters */}
            {(ibObfsEnabled || ibProtocol === 'amnezia-wg') && (
              <div className="p-3.5 rounded-xl bg-amber-950/20 border border-amber-500/20 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-amber-400" />
                    <span className="font-bold text-white text-xs">
                      {language === 'fa' ? 'پارامترهای مبهم‌سازی AmneziaWG (Anti-DPI)' : 'AmneziaWG Anti-DPI Tuning'}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-amber-300">Iran DPI Bypass</span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                  <div>
                    <label className="text-[9px] text-slate-400 block">JUNK COUNT (Jc)</label>
                    <input
                      type="number"
                      value={ibJc}
                      onChange={(e) => setIbJc(parseInt(e.target.value) || 4)}
                      className="w-full px-2 py-1 rounded bg-[#080D10] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-400 block">JMIN (Bytes)</label>
                    <input
                      type="number"
                      value={ibJmin}
                      onChange={(e) => setIbJmin(parseInt(e.target.value) || 40)}
                      className="w-full px-2 py-1 rounded bg-[#080D10] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-400 block">JMAX (Bytes)</label>
                    <input
                      type="number"
                      value={ibJmax}
                      onChange={(e) => setIbJmax(parseInt(e.target.value) || 70)}
                      className="w-full px-2 py-1 rounded bg-[#080D10] border border-white/10 text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-slate-400 block">PADDING (S1/S2)</label>
                    <div className="flex items-center gap-1">
                      <input
                        type="number"
                        value={ibS1}
                        onChange={(e) => setIbS1(parseInt(e.target.value) || 15)}
                        className="w-1/2 px-2 py-1 rounded bg-[#080D10] border border-white/10 text-white"
                      />
                      <input
                        type="number"
                        value={ibS2}
                        onChange={(e) => setIbS2(parseInt(e.target.value) || 45)}
                        className="w-1/2 px-2 py-1 rounded bg-[#080D10] border border-white/10 text-white"
                      />
                    </div>
                  </div>
                </div>
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'توضیحات لیسنده' : 'Description'}
              </label>
              <textarea
                value={ibDescription}
                onChange={(e) => setIbDescription(e.target.value)}
                rows={2}
                className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white text-xs focus:border-[#3BF282] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsAddInboundOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#3BF282] text-slate-950 font-bold hover:bg-[#32ce6f]"
              >
                {editingInbound ? 'Save Changes' : 'Create Inbound'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ========================================================================= */}
      {/* MODAL: ADD PEER / CLIENT */}
      {/* ========================================================================= */}
      {isAddPeerOpen && (
        <Modal
          isOpen={true}
          onClose={() => setIsAddPeerOpen(false)}
          title={language === 'fa' ? 'افزودن کلاینت / پیر جدید WireGuard' : 'Add New WireGuard Client / Peer'}
          maxWidth="md"
        >
          <form onSubmit={handleSavePeer} className="space-y-4 text-xs">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'نام کلاینت یا دستگاه' : 'Client / Device Name'}
              </label>
              <input
                type="text"
                value={newPeerName}
                onChange={(e) => setNewPeerName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                placeholder="iphone-sina"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'لیسنده اینباند هدف' : 'Target Inbound Interface'}
              </label>
              <select
                value={newPeerInboundTag}
                onChange={(e) => handleInboundChangeForNewPeer(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              >
                {(config.inboundListeners || []).map(ib => (
                  <option key={ib.id} value={ib.tag}>{ib.name} ({ib.interfaceName} - {ib.protocol})</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'آی‌پی اختصاصی کلاینت در تونل' : 'Assigned Tunnel IP Address'}
              </label>
              <input
                type="text"
                value={newPeerIp}
                onChange={(e) => setNewPeerIp(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                required
              />
            </div>

            <div className="flex items-center gap-2 p-3 rounded-xl bg-black/40 border border-white/5">
              <input
                type="checkbox"
                id="usePsk"
                checked={newPeerPsk}
                onChange={(e) => setNewPeerPsk(e.target.checked)}
                className="accent-[#3BF282] w-4 h-4"
              />
              <label htmlFor="usePsk" className="text-slate-300 text-xs cursor-pointer select-none">
                {language === 'fa' ? 'تولید کلید امنیتی پس-کوانتوم (Pre-Shared Key PSK)' : 'Generate Post-Quantum Pre-Shared Key (PSK)'}
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Persistent Keepalive
                </label>
                <input
                  type="number"
                  value={newPeerKeepalive}
                  onChange={(e) => setNewPeerKeepalive(parseInt(e.target.value) || 25)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Client MTU
                </label>
                <input
                  type="number"
                  value={newPeerMtu}
                  onChange={(e) => setNewPeerMtu(parseInt(e.target.value) || 1280)}
                  className="w-full px-3 py-2 rounded-xl bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsAddPeerOpen(false)}
                className="px-4 py-2 rounded-xl bg-white/5 text-slate-300 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-xl bg-[#3BF282] text-slate-950 font-bold hover:bg-[#32ce6f]"
              >
                Create Peer & Generate Keys
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ========================================================================= */}
      {/* MODAL: QR CODE & PEER CONFIG MODAL */}
      {/* ========================================================================= */}
      {qrPeer && (
        <Modal
          isOpen={true}
          onClose={() => setQrPeer(null)}
          title={`WireGuard Profile: ${qrPeer.name}`}
          maxWidth="md"
        >
          {(() => {
            const matchedInbound = (config.inboundListeners || []).find(i => i.tag === qrPeer.inboundTag) || config.inboundListeners?.[0];
            const isAmnezia = matchedInbound?.protocol === 'amnezia-wg';
            const clientConf = isAmnezia
              ? wireguardAndSshService.generateAmneziaConf(qrPeer)
              : wireguardAndSshService.generateClientConf(qrPeer);

            return (
              <div className="flex flex-col items-center text-center space-y-4">
                <div>
                  <div className="text-xs text-slate-400 mb-0.5">Peer Configuration Profile</div>
                  <div className="text-lg font-bold text-white tracking-tight flex items-center justify-center gap-2">
                    <span>{qrPeer.name}</span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-mono bg-[#3BF282]/20 text-[#3BF282] border border-[#3BF282]/30">
                      {matchedInbound?.interfaceName || 'wg0'}
                    </span>
                  </div>
                </div>

                {/* Stylized QR Code Box */}
                <div className="p-4 bg-white rounded-2xl shadow-lg flex flex-col items-center justify-center">
                  <ProfileQr value={clientConf} label="WireGuard configuration"/>
                  <span className="text-[10px] font-mono text-slate-700 mt-2 font-semibold">
                    Scan with WireGuard or Amnezia VPN App
                  </span>
                </div>

                {/* Raw Config Box */}
                <div className="w-full text-left">
                  <div className="flex items-center justify-between mb-1 text-xs">
                    <span className="text-slate-400 font-mono">
                      {isAmnezia ? 'amnezia_wireguard.conf' : 'wireguard.conf'}
                    </span>
                    <button
                      type="button"
                      onClick={() => copyText(clientConf, 'WireGuard Config')}
                      className="text-[#3BF282] hover:underline flex items-center gap-1 text-[11px]"
                    >
                      {copiedKey === 'WireGuard Config' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>Copy Text</span>
                    </button>
                  </div>
                  <pre className="p-3 rounded-xl bg-black/60 border border-white/10 text-[11px] font-mono text-emerald-300 overflow-x-auto max-h-40 leading-relaxed">
                    {clientConf}
                  </pre>
                </div>

                {/* Actions */}
                <div className="flex items-center gap-2 w-full pt-2">
                  <button
                    type="button"
                    onClick={() => downloadFile(clientConf, `${qrPeer.name}.${isAmnezia ? 'awg.conf' : 'conf'}`)}
                    className="flex-1 flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 text-white font-medium text-xs border border-white/10 transition-colors"
                  >
                    <Download className="w-4 h-4 text-slate-400" />
                    <span>Download .conf</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setQrPeer(null)}
                    className="flex-1 px-4 py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs transition-colors"
                  >
                    Done
                  </button>
                </div>
              </div>
            );
          })()}
        </Modal>
      )}

      {/* ========================================================================= */}
      {/* MODAL: SERVER WG0.CONF INSPECTOR */}
      {/* ========================================================================= */}
      {serverConfOpen && (
        <Modal
          isOpen={true}
          onClose={() => setServerConfOpen(false)}
          title={`Server Configuration (${selectedInboundForConf})`}
          maxWidth="lg"
        >
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400">Select Inbound:</span>
                <select
                  value={selectedInboundForConf}
                  onChange={(e) => setSelectedInboundForConf(e.target.value)}
                  className="px-3 py-1.5 rounded-xl bg-black/40 border border-white/10 text-white font-mono text-xs focus:border-[#3BF282] focus:outline-none"
                >
                  {(config.inboundListeners || []).map(ib => (
                    <option key={ib.id} value={ib.tag}>{ib.name} ({ib.interfaceName})</option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const conf = wireguardAndSshService.generateServerConf(selectedInboundForConf);
                    copyText(conf, 'Server Conf');
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 text-xs transition-colors border border-white/10"
                >
                  {copiedKey === 'Server Conf' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>Copy</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const conf = wireguardAndSshService.generateServerConf(selectedInboundForConf);
                    downloadFile(conf, `${selectedInboundForConf}.conf`);
                  }}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
              </div>
            </div>

            <pre className="p-4 rounded-xl bg-black/80 border border-white/10 font-mono text-xs text-emerald-400 overflow-x-auto max-h-96 select-all leading-relaxed">
              {wireguardAndSshService.generateServerConf(selectedInboundForConf)}
            </pre>
          </div>
        </Modal>
      )}
    </div>
  );
};
