import React, { useState } from 'react';
import { ClientWireguardTunnelSelect } from '../protocols/ClientWireguardTunnelSelect';
import { protocolIdentity } from '../../services/protocolIdentity';
import { defaultSshUsername } from '../../utils/sshUsername';
import { isLiveServer, liveServerDetected } from '../../services/liveMode';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { StatusBadge } from '../common/StatusBadge';
import { Modal } from '../common/Modal';
import { QrModal } from '../common/QrModal';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { TechnicalValue } from '../common/TechnicalValue';
import { ExpiryCountdownBadge, calculateDaysRemaining } from '../common/ExpiryCountdown';
import { 
  Users, 
  Plus, 
  Search, 
  QrCode, 
  Copy, 
  RotateCcw, 
  Trash2, 
  ShieldCheck, 
  Calendar, 
  Activity,
  Filter,
  Check,
  PauseCircle,
  PlayCircle,
  Pencil,
  Timer,
  Clock,
  Hourglass,
  CalendarDays,
  Terminal,
  Lock,
  Key,
  Eye,
  EyeOff,
  Sparkles,
  Shield,
  Layers,
  Radio,
  Download
} from 'lucide-react';
import { VPNClient, TunnelNode } from '../../types';
import { apiService } from '../../services/apiService';
import { wireguardAndSshService } from '../../services/wireguardAndSshService';
import { xrayInboundService } from '../../services/xrayInboundService';

export const ClientsScreen: React.FC = () => {
  const { protocols: installedProtocols, clients, createClient, updateClient, deleteClient, resetClientTraffic, setToast, language } = useApp();

  const protocolAvailable = (value: string) => !liveServerDetected() || installedProtocols.some(protocol => protocol.enabled && (value === 'SSH' ? protocol.id.startsWith('ssh') : protocol.id === protocolIdentity(value)));

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'suspended'>('all');
  const [selectedQrClient, setSelectedQrClient] = useState<VPNClient | null>(null);
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingClient, setEditingClient] = useState<VPNClient | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  // New client form
  const [newClientName, setNewClientName] = useState('');
  const [newClientQuota, setNewClientQuota] = useState(100);
  const [newClientDays, setNewClientDays] = useState(30);
  const [newClientProtocols, setNewClientProtocols] = useState<string[]>([
    'VLESS-REALITY',
    'WireGuard',
    'Trojan-TLS',
    'SSH'
  ]);
  const [newSelectedInboundTags, setNewSelectedInboundTags] = useState<string[]>([]);
  const [newTrojanPassword, setNewTrojanPassword] = useState('');
  const [newSsPassword, setNewSsPassword] = useState('');
  const [newEnableSsh, setNewEnableSsh] = useState(true);
  const [newSshUsername, setNewSshUsername] = useState('');
  const [newSshPassword, setNewSshPassword] = useState('');
  const [newSshInboundTag, setNewSshInboundTag] = useState('inbound-ssh-dropbear');
  const [showNewSshPassword, setShowNewSshPassword] = useState(false);

  // WireGuard State for New Client
  const [newEnableWg, setNewEnableWg] = useState(true);
  const [newWgInboundTag, setNewWgInboundTag] = useState('inbound-wg-kernel');
  const [newWgAllowedIps, setNewWgAllowedIps] = useState('10.66.66.5/32');
  const [newWgPublicKey, setNewWgPublicKey] = useState('');
  const [newWgPrivateKey, setNewWgPrivateKey] = useState('');
  const [newWgPresharedKey, setNewWgPresharedKey] = useState('');

  // Edit client form state
  const [editName, setEditName] = useState('');
  const [editQuota, setEditQuota] = useState(50);
  const [editStatus, setEditStatus] = useState<VPNClient['status']>('ACTIVE');
  const [editProtocols, setEditProtocols] = useState<string[]>([]);
  const [editSelectedInboundTags, setEditSelectedInboundTags] = useState<string[]>([]);
  const [editTrojanPassword, setEditTrojanPassword] = useState('');
  const [editSsPassword, setEditSsPassword] = useState('');
  const [editMaxDevices, setEditMaxDevices] = useState(2);
  const [editDays, setEditDays] = useState(30);
  const [editExpiry, setEditExpiry] = useState('');
  const [editIsUnlimited, setEditIsUnlimited] = useState(false);
  const [editNotes, setEditNotes] = useState('');
  const [editSshUsername, setEditSshUsername] = useState('');
  const [editSshPassword, setEditSshPassword] = useState('');
  const [editSshInboundTag, setEditSshInboundTag] = useState('inbound-ssh-dropbear');
  const [showEditSshPassword, setShowEditSshPassword] = useState(false);

  // WireGuard State for Edit Client
  const [editRotateWgKeys,setEditRotateWgKeys]=useState(false);
  const [editEnableWg, setEditEnableWg] = useState(false);
  const [editWgInboundTag, setEditWgInboundTag] = useState('inbound-wg-kernel');
  const [editWgAllowedIps, setEditWgAllowedIps] = useState('');
  const [editWgPublicKey, setEditWgPublicKey] = useState('');
  const [editWgPrivateKey, setEditWgPrivateKey] = useState('');
  const [editWgPresharedKey, setEditWgPresharedKey] = useState('');

  const [clientTunnels,setClientTunnels]=useState<TunnelNode[]>([]);
  const [newWgTunnelId,setNewWgTunnelId]=useState('');
  const [editWgTunnelId,setEditWgTunnelId]=useState('');
  const [newBusy,setNewBusy]=useState(false);

  // Generate passwords using the browser's cryptographic random source.
  const generateRandomPassword = () => {
    const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789!@#$';
    let res = '';
    const ceiling=Math.floor(256/chars.length)*chars.length;
    while(res.length<20){
      const bytes=crypto.getRandomValues(new Uint8Array(32));
      for(const byte of bytes){if(byte<ceiling&&res.length<20)res+=chars[byte%chars.length];}
    }
    return res;
  };

  const handleOpenAdd = async () => {
    if(newBusy)return;
    setNewBusy(true);
    try{
    const live=await isLiveServer();
    const installed=live?await apiService.getProtocols():[];
    setClientTunnels(live?await apiService.getTunnels():[]);
    setNewWgTunnelId('');
    if(live){
      await Promise.all([xrayInboundService.listInbounds(),wireguardAndSshService.loadWgConfig(),wireguardAndSshService.loadSshConfig()]);
      if(!installed.some(protocol=>protocol.enabled))throw Error('Enable an installed protocol before creating a client');
    }
    const enabled=installed.filter(protocol=>protocol.enabled).map(protocol=>protocol.id);
    const defaultUser=live?'sv'+Array.from(crypto.getRandomValues(new Uint8Array(6)),byte=>byte.toString(16).padStart(2,'0')).join(''):`user_${Date.now().toString().slice(-4)}`;
    const wgKeys=live?{publicKey:'',privateKey:''}:wireguardAndSshService.generateKeyPair();
    const psk=live?'':wireguardAndSshService.generatePresharedKey();
    const nextIp=live?'':wireguardAndSshService.getNextPeerIp('inbound-wg-kernel');
    const allXrayInbounds = xrayInboundService.getInbounds();
    const sshInbounds = wireguardAndSshService.getSshInbounds();

    setNewClientName('');
    setNewClientQuota(live?0:100);
    setNewClientDays(30);
    setNewClientProtocols(live?enabled:['VLESS-REALITY', 'WireGuard', 'Trojan-TLS', 'SSH']);
    setNewSelectedInboundTags(allXrayInbounds.map(ib => ib.tag));
    setNewTrojanPassword(generateRandomPassword());
    setNewSsPassword(liveServerDetected()?xrayInboundService.generateShadowsocksKey():generateRandomPassword());
    setNewEnableSsh(live?enabled.some(protocol=>protocol.startsWith('ssh')):true);
    setNewSshUsername(defaultUser);
    setNewSshPassword(generateRandomPassword());
    setNewSshInboundTag(sshInbounds[0]?.tag || 'inbound-ssh-dropbear');

    setNewEnableWg(live?enabled.includes('wireguard'):true);
    setNewWgInboundTag(live?'wireguard':'inbound-wg-kernel');
    setNewWgAllowedIps(nextIp);
    setNewWgPublicKey(wgKeys.publicKey);
    setNewWgPrivateKey(wgKeys.privateKey);
    setNewWgPresharedKey(psk);

    setIsAddOpen(true);
    }catch(error){setToast(error instanceof Error?error.message:'Could not load installed account settings');}
    finally{setNewBusy(false);}
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newClientName||newBusy) return;
    setNewBusy(true);
    try{

    let initialExpiry = '';
    if (newClientDays > 0) {
      const target = new Date();
      target.setDate(target.getDate() + Number(newClientDays));
      initialExpiry = target.toISOString();
    }

    const protocolsToSave = [...newClientProtocols];
    if (newEnableSsh && !protocolsToSave.includes('SSH')) {
      protocolsToSave.push('SSH');
    }
    if (newEnableWg && !protocolsToSave.includes('WireGuard')) {
      protocolsToSave.push('WireGuard');
    }

    if(liveServerDetected()){
      for(let index=protocolsToSave.length-1;index>=0;index--)if(['ssh-direct','ssh-tls'].includes(protocolIdentity(protocolsToSave[index])))protocolsToSave.splice(index,1);
      for(let index=protocolsToSave.length-1;index>=0;index--)if(protocolIdentity(protocolsToSave[index])==='wireguard')protocolsToSave.splice(index,1);
      if(newEnableWg)protocolsToSave.push('wireguard');
      if(newEnableSsh)protocolsToSave.push(newSshInboundTag==='ssh-tls'?'ssh-tls':'ssh-direct');
    }
    if(liveServerDetected()){
      const unavailable=protocolsToSave.filter(protocol=>!protocolAvailable(protocol));
      if(unavailable.length)throw Error((language==='fa'?'این پروتکل‌ها نصب یا فعال نیستند: ':'These protocols are not installed or enabled: ')+unavailable.join(', '));
    }
    await createClient({
      name: newClientName,
      trafficLimitGb: newClientQuota,
      protocols: liveServerDetected()?[...new Set(protocolsToSave.map(protocolIdentity))]:protocolsToSave,
      inboundTags: liveServerDetected()?newSelectedInboundTags:newSelectedInboundTags.length > 0 ? newSelectedInboundTags : undefined,
      trojanPassword: newTrojanPassword || undefined,
      ssPassword: newSsPassword || undefined,
      expiresAt: initialExpiry,
      sshUsername: newEnableSsh ? (newSshUsername || defaultSshUsername(newClientName)) : undefined,
      sshPassword: newEnableSsh ? (newSshPassword || generateRandomPassword()) : undefined,
      sshInboundTag: newEnableSsh ? newSshInboundTag : undefined,
      wgPublicKey: newEnableWg&&!liveServerDetected() ? newWgPublicKey : undefined,
      wgPrivateKey: newEnableWg&&!liveServerDetected() ? newWgPrivateKey : undefined,
      wgPresharedKey: newEnableWg&&!liveServerDetected() ? newWgPresharedKey : undefined,
      wgAllowedIps: newEnableWg ? newWgAllowedIps : undefined,
      wgTunnelId: newEnableWg ? newWgTunnelId : undefined,
      wgInboundTag: newEnableWg ? newWgInboundTag : undefined
    });

    setIsAddOpen(false);
    setNewClientName('');
    setNewClientDays(30);
    setToast(language === 'fa' ? 'حساب ایجاد شد؛ پروفایل‌های ثبت‌شده را دریافت کنید' : 'Account created; download the installed profiles');
    }catch(error){setToast(error instanceof Error?error.message:'Account creation failed');}
    finally{setNewBusy(false);}
  };

  const handleOpenEdit = async (client: VPNClient) => {
    try{setClientTunnels(await isLiveServer()?await apiService.getTunnels():[]);}catch(error){setToast(String(error));return;}
    setEditWgTunnelId(client.wgTunnelId||'');
    setEditingClient(client);setEditRotateWgKeys(false);
    setEditName(client.name);
    setEditQuota(client.trafficLimitGb);
    setEditStatus(client.status);
    setEditProtocols(client.protocols ? (liveServerDetected()?client.protocols.map(protocolIdentity):[...client.protocols]) : ['VLESS-REALITY']);
    setEditSelectedInboundTags(liveServerDetected()?xrayInboundService.getInbounds().filter(inbound=>client.protocols?.includes(inbound.tag)).map(inbound=>inbound.tag):client.inboundTags && client.inboundTags.length > 0 
      ? client.inboundTags 
      : xrayInboundService.getInbounds().map(i => i.tag)
    );
    setEditTrojanPassword(client.trojanPassword || generateRandomPassword());
    setEditSsPassword(client.ssPassword || (liveServerDetected()?xrayInboundService.generateShadowsocksKey():generateRandomPassword()));
    setEditMaxDevices(client.maxDevices ?? 0);
    setEditNotes(client.notes || '');
    const sshInbounds = wireguardAndSshService.getSshInbounds();
    setEditSshUsername(client.sshUsername || `usr_${client.name.toLowerCase().replace(/[^a-z0-9]/g, '')}`);
    setEditSshPassword(client.sshPassword || generateRandomPassword());
    setEditSshInboundTag(client.sshInboundTag || sshInbounds[0]?.tag || 'inbound-ssh-dropbear');

    const hasWg = Boolean(client.wgPublicKey || (client.protocols && client.protocols.includes('WireGuard')));
    setEditEnableWg(hasWg);
    setEditWgInboundTag(client.wgInboundTag || (liveServerDetected()?'wireguard':'inbound-wg-kernel'));
    setEditWgAllowedIps(client.wgAllowedIps || (liveServerDetected()?'':'10.66.66.5/32'));
    setEditWgPublicKey(client.wgPublicKey || '');
    setEditWgPrivateKey(client.wgPrivateKey || '');
    setEditWgPresharedKey(client.wgPresharedKey || '');

    const isUnlim = !client.expiresAt;
    setEditIsUnlimited(isUnlim);
    if (isUnlim) {
      setEditDays(30);
      setEditExpiry('');
    } else {
      const daysObj = calculateDaysRemaining(client.expiresAt);
      setEditDays(daysObj.days > 0 ? daysObj.days : 0);
      try {
        const d = new Date(client.expiresAt);
        if (!isNaN(d.getTime())) {
          setEditExpiry(d.toISOString().split('T')[0]);
        }
      } catch (err) {
        setEditExpiry('');
      }
    }
  };

  const handleEditDaysChange = (days: number) => {
    const validDays = Math.max(0, days);
    setEditDays(validDays);
    const target = new Date();
    target.setDate(target.getDate() + validDays);
    setEditExpiry(target.toISOString().split('T')[0]);
  };

  const handleEditExpiryDateChange = (dateStr: string) => {
    setEditExpiry(dateStr);
    if (!dateStr) return;
    const target = new Date(dateStr);
    const now = new Date();
    const diffMs = target.getTime() - now.getTime();
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
    setEditDays(diffDays > 0 ? diffDays : 0);
  };

  const addEditDays = (extraDays: number) => {
    const nextDays = (editDays || 0) + extraDays;
    handleEditDaysChange(nextDays);
  };

  const toggleUnlimited = () => {
    if (!editIsUnlimited) {
      setEditIsUnlimited(true);
      setEditDays(0);
      setEditExpiry('');
    } else {
      setEditIsUnlimited(false);
      handleEditDaysChange(30);
    }
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingClient) return;

    if(liveServerDetected()){
      try{
        const sameList=(left:string[],right:string[])=>JSON.stringify([...left].sort())===JSON.stringify([...right].sort());
        const xrayTags=new Set(xrayInboundService.getInbounds().map(inbound=>inbound.tag));
        if(editSelectedInboundTags.some(tag=>!xrayTags.has(tag)))throw Error('Refresh installed Xray listeners before saving');
        const installedProtocols=editProtocols.map(protocolIdentity).filter(protocol=>!['ssh-direct','ssh-tls'].includes(protocol)&&!xrayTags.has(protocol));
        installedProtocols.push(...editSelectedInboundTags);
        if(editProtocols.some(protocol=>['ssh-direct','ssh-tls'].includes(protocolIdentity(protocol))))installedProtocols.push(editSshInboundTag==='ssh-tls'?'ssh-tls':'ssh-direct');
        const protocolsChanged=!sameList(installedProtocols,(editingClient.protocols||[]).map(protocolIdentity));
        const expiryChanged=editIsUnlimited!==!editingClient.expiresAt||(!editIsUnlimited&&editExpiry!==(editingClient.expiresAt||'').slice(0,10));



        if(editEnableWg&&editWgInboundTag!==(editingClient.wgInboundTag||'wireguard'))throw Error('WireGuard listener migration is not yet implemented');
        const changes:Partial<VPNClient>={name:editName,notes:editNotes};
        if(editMaxDevices!==(editingClient.maxDevices??0))changes.maxDevices=editMaxDevices;
        if(editQuota!==editingClient.trafficLimitGb)changes.trafficLimitGb=editQuota;
        if(editStatus!==editingClient.status)changes.status=editStatus;
        if(protocolsChanged)changes.protocols=installedProtocols;
        if(editingClient.sshUsername&&installedProtocols.some(protocol=>['ssh-direct','ssh-tls'].includes(protocol))){
          if(editSshUsername!==editingClient.sshUsername)changes.sshUsername=editSshUsername;
          if(editSshPassword!==editingClient.sshPassword)changes.sshPassword=editSshPassword;
        }
        if(installedProtocols.some(protocol=>['trojan-tls','hysteria2'].includes(protocol))&&editTrojanPassword!==editingClient.trojanPassword)changes.trojanPassword=editTrojanPassword;
        if(installedProtocols.includes('shadowsocks-2022')&&editSsPassword!==editingClient.ssPassword)changes.ssPassword=editSsPassword;
        if(expiryChanged){
          if(editIsUnlimited)changes.expiresAt='';
          else{
            if(!editExpiry)throw Error('Choose the account expiration date');
            changes.expiresAt=new Date(`${editExpiry}T23:59:59Z`).toISOString();
          }
        }
        if(editEnableWg&&editWgAllowedIps&&editWgAllowedIps!==editingClient.wgAllowedIps)changes.wgAllowedIps=editWgAllowedIps;
        if(editWgTunnelId!==(editingClient.wgTunnelId||''))changes.wgTunnelId=editWgTunnelId;
        if(editRotateWgKeys&&editingClient.wgPublicKey&&editEnableWg)changes.wgRotateKeys=true;
        await updateClient(editingClient.id,changes);setEditingClient(null);setToast('Account changes saved on installed locations; download updated profiles after WireGuard changes');
      }catch(error){setToast(error instanceof Error?error.message:'Account update failed');}
      return;
    }

    let finalExpiresAt = '';
    if (!editIsUnlimited) {
      if (editExpiry) {
        finalExpiresAt = new Date(`${editExpiry}T23:59:59Z`).toISOString();
      } else if (editDays > 0) {
        const target = new Date();
        target.setDate(target.getDate() + editDays);
        finalExpiresAt = target.toISOString();
      }
    }

    await updateClient(editingClient.id, {
      name: editName,
      trafficLimitGb: editQuota,
      status: editStatus,
      protocols: editProtocols,
      inboundTags: editSelectedInboundTags,
      trojanPassword: editTrojanPassword,
      ssPassword: editSsPassword,
      maxDevices: editMaxDevices,
      expiresAt: finalExpiresAt,
      notes: editNotes,
      sshUsername: editSshUsername,
      sshPassword: editSshPassword,
      sshInboundTag: editSshInboundTag,
      wgPublicKey: editEnableWg ? editWgPublicKey : undefined,
      wgPrivateKey: editEnableWg ? editWgPrivateKey : undefined,
      wgPresharedKey: editEnableWg ? editWgPresharedKey : undefined,
      wgAllowedIps: editEnableWg ? editWgAllowedIps : undefined,
      wgTunnelId: editEnableWg ? editWgTunnelId : undefined,
      wgInboundTag: editEnableWg ? editWgInboundTag : undefined
    });

    setEditingClient(null);
    setToast(language === 'fa' ? `تغییرات حساب ${editName} ذخیره و با تمام اینباندهای کلاستر همگام شد` : `Client ${editName} updated and synchronized with all inbounds`);
  };

  const handleToggleStatus = async (client: VPNClient) => {
    const nextStatus = client.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
    await updateClient(client.id, { status: nextStatus });
    setToast(`Client ${client.name} is now ${nextStatus}`);
  };

  const filteredClients = clients.filter(c => {
    const matchesSearch = c.name.toLowerCase().includes(search.toLowerCase()) || 
      c.uuid.includes(search) || 
      (c.sshUsername && c.sshUsername.toLowerCase().includes(search.toLowerCase()));
    const matchesStatus = statusFilter === 'all' || c.status.toLowerCase() === statusFilter.toLowerCase();
    return matchesSearch && matchesStatus;
  });

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Users className="w-6 h-6 text-[#3BF282]" />
            <span>{language === 'fa' ? 'مدیریت مشترکین و کلاینت‌ها (Xray, SSH, WireGuard)' : 'VPN Clients & Unified Subscriptions'}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {language === 'fa'
              ? 'صدور اکانت‌های چند پروتکله، تعریف حساب‌های SSH، مانیتورینگ حجم مصرفی و روزشمار انقضا.'
              : 'Provision subscriber credentials, configure SSH accounts, monitor quota consumption, and distribute configurations.'}
          </p>
        </div>

        <button
          type="button"
          onClick={handleOpenAdd}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>{language === 'fa' ? 'افزودن مشترک جدید' : 'Issue New Client'}</span>
        </button>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-3.5 rounded-xl bg-[#0E1317] border border-white/5 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={language === 'fa' ? 'جستجو بر اساس نام، UUID یا یوزر SSH...' : 'Search by client name, UUID or SSH user...'}
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-[#3BF282]"
          />
        </div>

        <div className="flex items-center gap-2 self-end sm:self-auto text-xs">
          <span className="text-slate-400">{language === 'fa' ? 'فیلتر وضعیت:' : 'Filter Status:'}</span>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as any)}
            className="px-2.5 py-1.5 rounded-lg bg-black/40 border border-white/10 text-white text-xs focus:outline-none"
          >
            <option value="all">{language === 'fa' ? `همه (${clients.length})` : `All (${clients.length})`}</option>
            <option value="active">{language === 'fa' ? 'فقط فعال' : 'Active Only'}</option>
            <option value="suspended">{language === 'fa' ? 'فقط معلق' : 'Suspended Only'}</option>
          </select>
        </div>
      </div>

      {/* Clients Table / Cards */}
      <div className="space-y-3">
        {filteredClients.map(client => {
          const quotaPercent = client.trafficLimitGb>0?Math.min(100, Math.round((client.trafficUsedGb / client.trafficLimitGb) * 100)):0;
          const isNearQuota = quotaPercent >= 85;
          const hasSshAccount = Boolean(client.sshUsername);

          return (
            <GlassCard key={client.id} className="p-4">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                {/* Client Identifiers */}
                <div className="space-y-1">
                  <div className="flex items-center gap-2.5 flex-wrap">
                    <h3 className="text-sm font-bold text-white tracking-tight">{client.name}</h3>
                    <StatusBadge status={client.status} />
                    {hasSshAccount && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-blue-500/15 border border-blue-500/30 text-blue-300 font-mono text-[10px]">
                        <Terminal className="w-3 h-3 text-blue-400" />
                        <span>SSH: <strong>{client.sshUsername}</strong></span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2 text-slate-400 text-xs font-mono">
                    <span className="text-slate-500">UUID:</span>
                    <TechnicalValue value={client.uuid} canCopy={true} />
                  </div>
                </div>

                {/* Quota Progress Bar */}
                <div className="w-full lg:w-64 space-y-1.5">
                  <div className="flex justify-between text-xs font-mono">
                    <span className="text-slate-400">Data Used:</span>
                    <span className="text-white font-bold">
                      {liveServerDetected()&&client.trafficMetricsAvailable!==true?'—':client.trafficUsedGb} / {client.trafficLimitGb>0?client.trafficLimitGb:'∞'} GB
                    </span>
                  </div>
                  <div className="w-full h-2 bg-black/60 rounded-full overflow-hidden border border-white/5">
                    <div
                      className={`h-full rounded-full transition-all ${
                        isNearQuota ? 'bg-amber-400' : 'bg-[#3BF282]'
                      }`}
                      style={{ width: `${quotaPercent}%` }}
                    />
                  </div>
                  <div className="flex items-center justify-between text-[10px] font-mono">
                    <span className="text-slate-500">{quotaPercent}% consumed</span>
                    <div className="flex items-center gap-1.5">
                      <span className="text-slate-400 hidden sm:inline">
                        {language === 'fa' ? 'اعتبار باقی‌مانده:' : 'Remaining:'}
                      </span>
                      <ExpiryCountdownBadge expiresAt={client.expiresAt} language={language} />
                    </div>
                  </div>
                </div>

                {/* Protocols Available */}
                <div className="hidden xl:flex items-center gap-1.5 flex-wrap">
                  {client.protocols.map(proto => (
                    <span
                      key={proto}
                      className="text-[10px] px-2 py-0.5 rounded bg-white/5 border border-white/10 text-slate-300 font-mono"
                    >
                      {proto}
                    </span>
                  ))}
                </div>

                {/* Action Controls */}
                <div className="flex items-center gap-2 self-end lg:self-center">
                  <button
                    type="button"
                    onClick={() => setSelectedQrClient(client)}
                    className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white text-xs font-medium border border-white/10 transition-colors"
                    title="Generate QR code and export links"
                  >
                    <QrCode className="w-3.5 h-3.5 text-[#3BF282]" />
                    <span>QR Profile</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleOpenEdit(client)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-[#3BF282] transition-colors border border-white/5 hover:border-[#3BF282]/30"
                    title={language === 'fa' ? 'ویرایش اطلاعات اکانت' : 'Edit Client Account'}
                  >
                    <Pencil className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleToggleStatus(client)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 transition-colors"
                    title={client.status === 'ACTIVE' ? 'Suspend Client' : 'Activate Client'}
                  >
                    {client.status === 'ACTIVE' ? (
                      <PauseCircle className="w-4 h-4 text-amber-400" />
                    ) : (
                      <PlayCircle className="w-4 h-4 text-[#3BF282]" />
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => resetClientTraffic(client.id)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
                    title="Reset Traffic Quota Counter"
                  >
                    <RotateCcw className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(client.id)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-500 hover:text-red-400 transition-colors"
                    title="Revoke & Delete Client"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </GlassCard>
          );
        })}
      </div>

      {/* ========================================================================= */}
      {/* MODAL: ADD CLIENT (WITH SSH INTEGRATION) */}
      {/* ========================================================================= */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title={language === 'fa' ? 'صدور اشتراک کلاینت جدید' : 'Issue New Subscriber Credentials'}
        maxWidth="lg"
      >
        <form onSubmit={handleCreate} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'نام مشترک / شناسه کاربری' : 'Client Subscriber Name'}
              </label>
              <input
                type="text"
                value={newClientName}
                onChange={(e) => {
                  const val = e.target.value;
                  setNewClientName(val);
                  if (val && (!newSshUsername || newSshUsername.startsWith('user_'))) {
                    setNewSshUsername(`usr_${val.toLowerCase().replace(/[^a-z0-9]/g, '')}`);
                  }
                }}
                placeholder="e.g. Ali Rezaei"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'سقف ترافیک (GB)' : 'Traffic Quota (GB)'}
              </label>
              <input
                type="number"
                min="0"
                value={newClientQuota}
                onChange={(e) => setNewClientQuota(parseInt(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                required
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'مدت اعتبار (روز)' : 'Validity (Days)'}
              </label>
              <input
                type="number"
                min="0"
                max="3650"
                value={newClientDays}
                onChange={(e) => setNewClientDays(parseInt(e.target.value) || 0)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                placeholder="30"
              />
            </div>
          </div>

          {/* SSH User Credentials Provisioning Section */}
          <div className="p-3.5 rounded-xl bg-blue-950/20 border border-blue-500/20 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Terminal className="w-4 h-4 text-blue-400" />
                <span className="font-bold text-white text-xs">
                  {language === 'fa' ? 'ایجاد حساب کاربری SSH برای این مشترک' : 'SSH User Account Provisioning'}
                </span>
              </div>
              <label className="flex items-center gap-2 cursor-pointer text-slate-300">
                <input
                  type="checkbox"
                  checked={newEnableSsh}
                  onChange={(e) => setNewEnableSsh(e.target.checked)}
                  className="accent-blue-500 w-4 h-4 rounded"
                />
                <span>{language === 'fa' ? 'فعال‌سازی SSH' : 'Enable SSH'}</span>
              </label>
            </div>

            {newEnableSsh && (
              <div className="space-y-3 pt-2 border-t border-blue-500/10">
                {/* Target SSH Inbound Listener Selection */}
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    {language === 'fa' ? 'انتخاب اینباند SSH سرور (SSH Inbound Listener)' : 'Target SSH Inbound Listener'}
                  </label>
                  <select
                    value={newSshInboundTag}
                    onChange={(e) => setNewSshInboundTag(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white font-mono focus:border-blue-400 focus:outline-none"
                  >
                    {wireguardAndSshService.getSshInbounds().map(ib => (
                      <option key={ib.id} value={ib.tag}>
                        {ib.name} (Port {ib.port} • {ib.protocol} • {ib.transport.toUpperCase()})
                      </option>
                    ))}
                  </select>

                  {/* Selected Inbound Details Badge */}
                  {(() => {
                    const selectedIb = wireguardAndSshService.getSshInbounds().find(ib => ib.tag === newSshInboundTag);
                    if (!selectedIb) return null;
                    return (
                      <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-slate-400 bg-black/40 px-2.5 py-1.5 rounded-lg border border-blue-500/20">
                        <span className="flex items-center gap-1.5 text-blue-300 font-semibold">
                          <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse"></span>
                          <span>{selectedIb.name}</span>
                        </span>
                        <span className="text-slate-400">
                          Port <strong className="text-white">{selectedIb.port}</strong>
                          {selectedIb.path ? ` | Path: ${selectedIb.path}` : ''}
                          {selectedIb.sni ? ` | SNI: ${selectedIb.sni}` : ''}
                        </span>
                      </div>
                    );
                  })()}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">
                      {language === 'fa' ? 'نام کاربری SSH' : 'SSH Username'}
                    </label>
                    <input
                      type="text"
                      value={newSshUsername}
                      onChange={(e) => setNewSshUsername(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white font-mono focus:border-blue-400 focus:outline-none"
                      placeholder={liveServerDetected()?'sv_ali':'usr_ali'}
                      pattern={liveServerDetected()?'sv[a-z0-9_]{1,28}':undefined}
                      maxLength={liveServerDetected()?30:undefined}
                      required={newEnableSsh}
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1">
                      <label className="font-semibold text-slate-300">
                        {language === 'fa' ? 'رمز عبور SSH' : 'SSH Password'}
                      </label>
                      <button
                        type="button"
                        onClick={() => setNewSshPassword(generateRandomPassword())}
                        className="text-[10px] text-blue-400 hover:underline font-mono"
                      >
                        {language === 'fa' ? 'تولید تصادفی' : 'Randomize'}
                      </button>
                    </div>
                    <div className="relative">
                      <input
                        type={showNewSshPassword ? 'text' : 'password'}
                        value={newSshPassword}
                        onChange={(e) => setNewSshPassword(e.target.value)}
                        className="w-full pl-3 pr-8 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white font-mono focus:border-blue-400 focus:outline-none"
                        required={newEnableSsh}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewSshPassword(!showNewSshPassword)}
                        className="absolute right-2 top-2 text-slate-400 hover:text-white"
                      >
                        {showNewSshPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* WireGuard & AmneziaWG Configuration */}
          <div className="p-3.5 rounded-xl bg-purple-950/20 border border-purple-500/20 space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newEnableWg}
                  onChange={(e) => setNewEnableWg(e.target.checked)}
                  className="accent-purple-400 w-4 h-4"
                />
                <span className="font-bold text-white text-xs flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-purple-400" />
                  {language === 'fa' ? 'صدور تونل اختصاصی WireGuard / AmneziaWG' : 'Enable WireGuard & Amnezia Peer'}
                </span>
              </label>
              <span className="text-[10px] font-mono text-purple-300">Kernel Synced</span>
            </div>

            {newEnableWg && (
              <div className="space-y-3 pt-2 border-t border-purple-500/10">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block font-semibold text-slate-300 mb-1">
                      {language === 'fa' ? 'لیسنده اینباند هدف' : 'Target Inbound Listener'}
                    </label>
                    <select
                      value={newWgInboundTag}
                      onChange={(e) => {
                        const tag = e.target.value;
                        setNewWgInboundTag(tag);
                        setNewWgAllowedIps(wireguardAndSshService.getNextPeerIp(tag));
                      }}
                      className="w-full px-3 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white font-mono focus:border-purple-400 focus:outline-none"
                    >
                      {wireguardAndSshService.getWgConfig().inboundListeners.map(ib => (
                        <option key={ib.id} value={ib.tag}>{ib.name} ({ib.interfaceName} - {ib.protocol})</option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <ClientWireguardTunnelSelect value={newWgTunnelId} onChange={setNewWgTunnelId} tunnels={clientTunnels} serverIds={['main']} language={language}/>
                      <label className="block font-semibold text-slate-300 mb-1">
                      {language === 'fa' ? 'آی‌پی داخلی کلاینت (خودکار)' : 'Client Private IP (automatic)'}
                    </label>
                    <input
                      type="text"
                      value={newWgAllowedIps}
                      placeholder="Automatic on server"
                      onChange={(e) => setNewWgAllowedIps(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white font-mono focus:border-purple-400 focus:outline-none"
                      required={newEnableWg&&!liveServerDetected()}
                    />
                  </div>
                </div>

                <div className="p-2 rounded-lg bg-black/40 border border-white/5 flex items-center justify-between text-[11px] font-mono">
                  <div className="flex items-center gap-1.5 text-slate-300 truncate max-w-[280px]">
                    <Key className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                    <span className="text-slate-500 text-[10px]">PUBKEY:</span>
                    <span className="truncate">{newWgPublicKey || 'Auto-generated'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      if(liveServerDetected()){setNewWgPublicKey('');setNewWgPrivateKey('');setNewWgPresharedKey('');setToast('WireGuard keys will be generated on the server when this account is saved');return;}
                      const keys = wireguardAndSshService.generateKeyPair();
                      const psk = wireguardAndSshService.generatePresharedKey();
                      setNewWgPublicKey(keys.publicKey);
                      setNewWgPrivateKey(keys.privateKey);
                      setNewWgPresharedKey(psk);
                    }}
                    className="text-[10px] text-purple-400 hover:underline flex-shrink-0 ml-2"
                  >
                    {language === 'fa' ? 'تولید مجدد کلیدها' : 'Regenerate Keys'}
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Xray Cluster Inbound Synchronization */}
          <div className="p-3.5 rounded-xl bg-black/40 border border-[#3BF282]/20 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-[#3BF282]" />
                <span className="font-bold text-white text-xs">
                  {language === 'fa' ? 'اتصال خودکار به اینباندهای فعال سرور (Xray Inbounds)' : 'Active Xray Inbounds Synchronization'}
                </span>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const allTags = xrayInboundService.getInbounds().map(i => i.tag);
                    setNewSelectedInboundTags(allTags);
                    setNewClientProtocols(['VLESS-REALITY', 'Trojan-TLS', 'Shadowsocks-2022', 'VMess-WS', 'SSH', 'WireGuard']);
                  }}
                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] text-[#3BF282] border border-[#3BF282]/30"
                >
                  {language === 'fa' ? 'انتخاب همه' : 'Select All'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const realityTags = xrayInboundService.getInbounds().filter(i => i.streamSettings?.security === 'reality').map(i => i.tag);
                    setNewSelectedInboundTags(realityTags);
                    setNewClientProtocols(['VLESS-REALITY']);
                  }}
                  className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] text-slate-300 hover:text-white border border-white/10"
                >
                  Reality
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              {xrayInboundService.getInbounds().map(ib => {
                const isSelected = newSelectedInboundTags.includes(ib.tag);
                const protoName = ib.protocol.toUpperCase();
                return (
                  <label
                    key={ib.id}
                    className={`p-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSelected ? 'bg-[#3BF282]/10 border-[#3BF282]/30 text-white' : 'bg-black/40 border-white/5 text-slate-400'
                    }`}
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => {
                          setNewSelectedInboundTags(prev => 
                            isSelected ? prev.filter(t => t !== ib.tag) : [...prev, ib.tag]
                          );
                        }}
                        className="accent-[#3BF282]"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-bold text-[11px] text-white">{protoName}</span>
                          <span className="text-[10px] text-[#3BF282] font-mono">:{ib.port}</span>
                        </div>
                        <div className="text-[9px] text-slate-400 truncate">
                          {ib.remark || ib.tag} ({ib.streamSettings?.network || 'tcp'}/{ib.streamSettings?.security || 'none'})
                        </div>
                      </div>
                    </div>
                    <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] flex-shrink-0"></span>
                  </label>
                );
              })}
            </div>
          </div>

          {/* Fallback & Additional Protocols */}
          <div>
            <label className="block font-semibold text-slate-300 mb-1.5">
              {language === 'fa' ? 'سایر پروتکل‌های دسترسی' : 'Additional Direct Tunnel Protocols'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {['VLESS-REALITY', 'WireGuard', 'Trojan-TLS', 'SSH', 'Shadowsocks-2022', 'Hysteria2'].map(proto => {
                const matchesProtocol=(value:string)=>liveServerDetected()&&proto==='SSH'?protocolIdentity(value).startsWith('ssh'):protocolIdentity(value)===protocolIdentity(proto);
                const isChecked=proto==='WireGuard'?newEnableWg:proto==='SSH'?newEnableSsh:newClientProtocols.some(matchesProtocol);
                return (
                  <label
                    key={proto}
                    className={`p-2 rounded-lg border flex items-center gap-2 cursor-pointer transition-colors ${
                      isChecked ? 'bg-[#3BF282]/10 border-[#3BF282]/30 text-white' : 'bg-black/40 border-white/5 text-slate-400'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      disabled={!protocolAvailable(proto)}
                      onChange={() => {
                        if(proto==='WireGuard')setNewEnableWg(!isChecked);
                        if(proto==='SSH')setNewEnableSsh(!isChecked);
                        setNewClientProtocols(prev =>
                          isChecked 
                            ? prev.filter(p => !matchesProtocol(p)) 
                            : [...prev, proto]
                        );
                      }}
                      className="accent-[#3BF282]"
                    />
                    <span className="font-mono text-xs">{proto}{!protocolAvailable(proto) && <span className="block text-[10px] text-slate-500">{language === 'fa' ? 'نصب یا فعال نیست' : 'Not installed or enabled'}</span>}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="px-3 py-2 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={newBusy}
              className="px-4 py-2 rounded-lg bg-[#3BF282] text-slate-950 font-bold hover:bg-[#32ce6f]"
            >
              Generate Subscription
            </button>
          </div>
        </form>
      </Modal>

      {/* ========================================================================= */}
      {/* MODAL: QR CODE & PROFILE VIEW */}
      {/* ========================================================================= */}
      {selectedQrClient && (
        <QrModal
          isOpen={true}
          onClose={() => setSelectedQrClient(null)}
          title={`Subscription Profile: ${selectedQrClient.name}`}
          client={selectedQrClient}
          uri={selectedQrClient.subscriptionUrl}
          protocols={selectedQrClient.protocols}
          clientName={selectedQrClient.name}
          sshUsername={selectedQrClient.sshUsername}
          sshPassword={selectedQrClient.sshPassword}
          wgPublicKey={selectedQrClient.wgPublicKey}
          wgPrivateKey={selectedQrClient.wgPrivateKey}
          wgPresharedKey={selectedQrClient.wgPresharedKey}
          wgAllowedIps={selectedQrClient.wgAllowedIps}
          wgInboundTag={selectedQrClient.wgInboundTag}
        />
      )}

      {/* ========================================================================= */}
      {/* MODAL: EDIT CLIENT */}
      {/* ========================================================================= */}
      {editingClient && (
        <Modal
          isOpen={true}
          onClose={() => setEditingClient(null)}
          title={language === 'fa' ? `ویرایش حساب کاربری: ${editingClient.name}` : `Edit Client Account: ${editingClient.name}`}
          maxWidth="lg"
        >
          <form onSubmit={handleSaveEdit} className="space-y-4 text-xs">
            {/* Read-only UUID preview */}
            <div className="p-3 rounded-lg bg-black/40 border border-white/5 font-mono text-[11px] flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <span className="text-slate-400">Cryptographic Client UUID:</span>
              <span className="text-[#3BF282] font-semibold select-all break-all">{editingClient.uuid}</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'نام کاربر یا شناسه اکانت' : 'Client Account Name'}
                </label>
                <input
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'وضعیت دسترسی' : 'Account Status'}
                </label>
                <select
                  value={editStatus}
                  onChange={(e) => setEditStatus(e.target.value as any)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                >
                  <option value="ACTIVE">{language === 'fa' ? '🟢 فعال (ACTIVE)' : '🟢 Active (ACTIVE)'}</option>
                  <option value="SUSPENDED">{language === 'fa' ? '🟡 معلق (SUSPENDED)' : '🟡 Suspended (SUSPENDED)'}</option>
                  <option value="DISABLED">{language === 'fa' ? '⚪ غیرفعال (DISABLED)' : '⚪ Disabled (DISABLED)'}</option>
                  <option value="EXPIRED">{language === 'fa' ? '🔴 منقضی شده (EXPIRED)' : '🔴 Expired (EXPIRED)'}</option>
                </select>
              </div>
            </div>

            {/* SSH Credentials section inside Edit */}
            <div className="p-3.5 rounded-xl bg-blue-950/20 border border-blue-500/20 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-blue-400" />
                  <span className="font-bold text-white text-xs">
                    {language === 'fa' ? 'حساب کاربری SSH همگام‌شده' : 'Synchronized SSH Credentials'}
                  </span>
                </div>
                <span className="text-[10px] font-mono text-blue-300">Daemon Synced</span>
              </div>

              {/* Target SSH Inbound Listener Selection */}
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'انتخاب اینباند SSH سرور (SSH Inbound Listener)' : 'Target SSH Inbound Listener'}
                </label>
                <select
                  value={editSshInboundTag}
                  onChange={(e) => setEditSshInboundTag(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white font-mono focus:border-blue-400 focus:outline-none"
                >
                  {wireguardAndSshService.getSshInbounds().map(ib => (
                    <option key={ib.id} value={ib.tag}>
                      {ib.name} (Port {ib.port} • {ib.protocol} • {ib.transport.toUpperCase()})
                    </option>
                  ))}
                </select>

                {/* Selected Inbound Details Badge */}
                {(() => {
                  const selectedIb = wireguardAndSshService.getSshInbounds().find(ib => ib.tag === editSshInboundTag);
                  if (!selectedIb) return null;
                  return (
                    <div className="mt-1.5 flex items-center justify-between text-[11px] font-mono text-slate-400 bg-black/40 px-2.5 py-1.5 rounded-lg border border-blue-500/20">
                      <span className="flex items-center gap-1.5 text-blue-300 font-semibold">
                        <span className="w-2 h-2 rounded-full bg-blue-400 animate-pulse"></span>
                        <span>{selectedIb.name}</span>
                      </span>
                      <span className="text-slate-400">
                        Port <strong className="text-white">{selectedIb.port}</strong>
                        {selectedIb.path ? ` | Path: ${selectedIb.path}` : ''}
                        {selectedIb.sni ? ` | SNI: ${selectedIb.sni}` : ''}
                      </span>
                    </div>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block font-semibold text-slate-300 mb-1">
                    {language === 'fa' ? 'نام کاربری SSH' : 'SSH Username'}
                  </label>
                  <input
                    type="text"
                    value={editSshUsername}
                    onChange={(e) => setEditSshUsername(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white font-mono focus:border-blue-400 focus:outline-none"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="font-semibold text-slate-300">
                      {language === 'fa' ? 'رمز عبور SSH' : 'SSH Password'}
                    </label>
                    <button
                      type="button"
                      onClick={() => setEditSshPassword(generateRandomPassword())}
                      className="text-[10px] text-blue-400 hover:underline font-mono"
                    >
                      {language === 'fa' ? 'تولید تصادفی' : 'Randomize'}
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      type={showEditSshPassword ? 'text' : 'password'}
                      value={editSshPassword}
                      onChange={(e) => setEditSshPassword(e.target.value)}
                      className="w-full pl-3 pr-8 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white font-mono focus:border-blue-400 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowEditSshPassword(!showEditSshPassword)}
                      className="absolute right-2 top-2 text-slate-400 hover:text-white"
                    >
                      {showEditSshPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* WireGuard & AmneziaWG Section inside Edit */}
            <div className="p-3.5 rounded-xl bg-purple-950/20 border border-purple-500/20 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={editEnableWg}
                    onChange={(e) => {setEditEnableWg(e.target.checked);if(liveServerDetected())setEditProtocols(prev=>e.target.checked?[...prev.filter(value=>protocolIdentity(value)!=='wireguard'),'wireguard']:prev.filter(value=>protocolIdentity(value)!=='wireguard'));}}
                    className="accent-purple-400 w-4 h-4"
                  />
                  <span className="font-bold text-white text-xs flex items-center gap-1.5">
                    <Shield className="w-4 h-4 text-purple-400" />
                    {language === 'fa' ? 'تونل اختصاصی WireGuard / AmneziaWG' : 'WireGuard & Amnezia Peer Profile'}
                  </span>
                </label>
                <span className="text-[10px] font-mono text-purple-300">Kernel Synced</span>
              </div>

              {editEnableWg && (
                <div className="space-y-3 pt-2 border-t border-purple-500/10">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block font-semibold text-slate-300 mb-1">
                        {language === 'fa' ? 'لیسنده اینباند هدف' : 'Target Inbound Listener'}
                      </label>
                      <select
                        value={editWgInboundTag}
                        onChange={(e) => setEditWgInboundTag(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white font-mono focus:border-purple-400 focus:outline-none"
                      >
                        {wireguardAndSshService.getWgConfig().inboundListeners.map(ib => (
                          <option key={ib.id} value={ib.tag}>{ib.name} ({ib.interfaceName} - {ib.protocol})</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <ClientWireguardTunnelSelect value={editWgTunnelId} onChange={setEditWgTunnelId} tunnels={clientTunnels} serverIds={editingClient?.assignedServerIds||['main']} language={language}/>
                      <label className="block font-semibold text-slate-300 mb-1">
                        {language === 'fa' ? 'آی‌پی داخلی کلاینت (خودکار)' : 'Client Private IP (automatic)'}
                      </label>
                      <input
                        type="text"
                        value={editWgAllowedIps}
                      placeholder="Automatic on server"
                        onChange={(e) => setEditWgAllowedIps(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#080D10] border border-white/10 text-white font-mono focus:border-purple-400 focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="p-2 rounded-lg bg-black/40 border border-white/5 flex items-center justify-between text-[11px] font-mono">
                    <div className="flex items-center gap-1.5 text-slate-300 truncate max-w-[280px]">
                      <Key className="w-3.5 h-3.5 text-purple-400 flex-shrink-0" />
                      <span className="text-slate-500 text-[10px]">PUBKEY:</span>
                      <span className="truncate">{editWgPublicKey || 'None'}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        if(liveServerDetected()){setEditRotateWgKeys(true);setToast('New WireGuard keys will be generated on each node when you save');return;}
                        const keys = wireguardAndSshService.generateKeyPair();
                        const psk = wireguardAndSshService.generatePresharedKey();
                        setEditWgPublicKey(keys.publicKey);
                        setEditWgPrivateKey(keys.privateKey);
                        setEditWgPresharedKey(psk);
                      }}
                      className="text-[10px] text-purple-400 hover:underline flex-shrink-0 ml-2"
                    >
                      {language === 'fa' ? 'تولید مجدد کلیدها' : 'Regenerate Keys'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'سقف ترافیک ماهانه (GB)' : 'Traffic Quota (GB)'}
                </label>
                <input
                  type="number"
                  min="0"
                  value={editQuota}
                  onChange={(e) => setEditQuota(parseInt(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'حداکثر دستگاه مجاز' : 'Max Concurrent Devices'}
                </label>
                <input
                  type="number"
                  min="0"
                  max="20"
                  value={editMaxDevices}
                  onChange={(e) => setEditMaxDevices(parseInt(e.target.value) || 0)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  required
                />
              </div>
            </div>

            {/* Reverse Days Countdown & Expiry Configuration */}
            <div className="p-3.5 rounded-xl bg-black/40 border border-white/10 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/5 pb-2.5">
                <div className="flex items-center gap-2">
                  <Hourglass className="w-4 h-4 text-[#3BF282]" />
                  <span className="font-bold text-white text-xs">
                    {language === 'fa' ? 'روز شمار معکوس اعتبار (Countdown Timer)' : 'Validity Days Countdown Timer'}
                  </span>
                </div>

                {/* Live Countdown Badge */}
                <div className="flex items-center gap-2">
                  {editIsUnlimited ? (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-500/20 border border-slate-500/30 text-slate-300 font-mono text-[11px]">
                      {language === 'fa' ? '∞ بدون محدودیت زمانی' : '∞ Unlimited'}
                    </span>
                  ) : (
                    <span className={`px-2.5 py-0.5 rounded-full font-mono text-[11px] font-bold border flex items-center gap-1.5 ${
                      editDays <= 0 
                        ? 'bg-red-500/20 border-red-500/30 text-red-400'
                        : editDays <= 3
                          ? 'bg-amber-500/20 border-amber-500/30 text-amber-300 animate-pulse'
                          : 'bg-[#3BF282]/15 border-[#3BF282]/30 text-[#3BF282]'
                    }`}>
                      <Timer className="w-3.5 h-3.5" />
                      <span>
                        {editDays <= 0
                          ? (language === 'fa' ? 'منقضی شده' : 'Expired')
                          : (language === 'fa' ? `${editDays} روز مانده` : `${editDays} days remaining`)}
                      </span>
                    </span>
                  )}
                </div>
              </div>

              {!editIsUnlimited ? (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {/* Days input */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        {language === 'fa' ? 'تعداد روز اعتبار باقی‌مانده (روز شمار)' : 'Days Remaining (Countdown)'}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          type="number"
                          min="0"
                          max="3650"
                          value={editDays}
                          onChange={(e) => handleEditDaysChange(parseInt(e.target.value) || 0)}
                          className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none text-xs"
                          placeholder="30"
                        />
                        <span className="text-slate-400 font-mono text-xs whitespace-nowrap">
                          {language === 'fa' ? 'روز' : 'days'}
                        </span>
                      </div>
                    </div>

                    {/* Exact calendar date */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-300 mb-1">
                        {language === 'fa' ? 'تاریخ دقیق انقضا' : 'Target Expiry Date'}
                      </label>
                      <input
                        type="date"
                        value={editExpiry}
                        onChange={(e) => handleEditExpiryDateChange(e.target.value)}
                        className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none text-xs"
                      />
                    </div>
                  </div>

                  {/* Quick extension buttons */}
                  <div>
                    <span className="block text-[10px] text-slate-400 mb-1.5 font-medium">
                      {language === 'fa' ? 'افزودن و تمدید سریع روزهای اعتبار:' : 'Quick Extend Validity Days:'}
                    </span>
                    <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                      <button
                        type="button"
                        onClick={() => addEditDays(15)}
                        className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-colors"
                      >
                        +15 {language === 'fa' ? 'روز' : 'days'}
                      </button>
                      <button
                        type="button"
                        onClick={() => addEditDays(30)}
                        className="px-2.5 py-1 rounded-md bg-[#3BF282]/15 hover:bg-[#3BF282]/25 border border-[#3BF282]/30 text-[#3BF282] font-semibold transition-colors"
                      >
                        +30 {language === 'fa' ? 'روز (۱ ماه)' : 'days (1m)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => addEditDays(60)}
                        className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-colors"
                      >
                        +60 {language === 'fa' ? 'روز (۲ ماه)' : 'days (2m)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => addEditDays(90)}
                        className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-colors"
                      >
                        +90 {language === 'fa' ? 'روز (۳ ماه)' : 'days (3m)'}
                      </button>
                      <button
                        type="button"
                        onClick={() => addEditDays(365)}
                        className="px-2.5 py-1 rounded-md bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white transition-colors"
                      >
                        +365 {language === 'fa' ? 'روز (۱ سال)' : 'days (1y)'}
                      </button>
                      <button
                        type="button"
                        onClick={toggleUnlimited}
                        className="px-2.5 py-1 rounded-md bg-slate-800 border border-white/10 text-slate-400 hover:text-white transition-colors ml-auto"
                      >
                        {language === 'fa' ? 'تنظیم نامحدود' : 'Set Unlimited'}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="py-2 flex items-center justify-between">
                  <span className="text-slate-400 text-xs">
                    {language === 'fa' ? 'این اکانت انقضای زمانی ندارد (اعتبار نامحدود).' : 'This account has no expiration date (unlimited validity).'}
                  </span>
                  <button
                    type="button"
                    onClick={toggleUnlimited}
                    className="px-3 py-1.5 rounded-lg bg-[#3BF282]/20 border border-[#3BF282]/40 text-[#3BF282] font-semibold text-xs hover:bg-[#3BF282]/30 transition-colors"
                  >
                    {language === 'fa' ? 'فعال‌سازی روز شمار معکوس' : 'Enable Countdown Timer'}
                  </button>
                </div>
              )}
            </div>

            {/* Xray Cluster Inbound Synchronization */}
            <div className="p-3.5 rounded-xl bg-black/40 border border-[#3BF282]/20 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Layers className="w-4 h-4 text-[#3BF282]" />
                  <span className="font-bold text-white text-xs">
                    {language === 'fa' ? 'اتصال خودکار به اینباندهای فعال سرور (Xray Inbounds)' : 'Active Xray Inbounds Synchronization'}
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const allTags = xrayInboundService.getInbounds().map(i => i.tag);
                      setEditSelectedInboundTags(allTags);
                      setEditProtocols(['VLESS-REALITY', 'Trojan-TLS', 'Shadowsocks-2022', 'VMess-WS', 'SSH', 'WireGuard']);
                    }}
                    className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] text-[#3BF282] border border-[#3BF282]/30"
                  >
                    {language === 'fa' ? 'انتخاب همه' : 'Select All'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const realityTags = xrayInboundService.getInbounds().filter(i => i.streamSettings?.security === 'reality').map(i => i.tag);
                      setEditSelectedInboundTags(realityTags);
                      setEditProtocols(['VLESS-REALITY']);
                    }}
                    className="px-2 py-0.5 rounded bg-white/5 hover:bg-white/10 text-[10px] text-slate-300 hover:text-white border border-white/10"
                  >
                    Reality
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                {xrayInboundService.getInbounds().map(ib => {
                  const isSelected = editSelectedInboundTags.includes(ib.tag);
                  const protoName = ib.protocol.toUpperCase();
                  return (
                    <label
                      key={ib.id}
                      className={`p-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                        isSelected ? 'bg-[#3BF282]/10 border-[#3BF282]/30 text-white' : 'bg-black/40 border-white/5 text-slate-400'
                      }`}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => {
                            setEditSelectedInboundTags(prev => 
                              isSelected ? prev.filter(t => t !== ib.tag) : [...prev, ib.tag]
                            );
                          }}
                          className="accent-[#3BF282]"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="font-mono font-bold text-[11px] text-white">{protoName}</span>
                            <span className="text-[10px] text-[#3BF282] font-mono">:{ib.port}</span>
                          </div>
                          <div className="text-[9px] text-slate-400 truncate">
                            {ib.remark || ib.tag} ({ib.streamSettings?.network || 'tcp'}/{ib.streamSettings?.security || 'none'})
                          </div>
                        </div>
                      </div>
                      <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] flex-shrink-0"></span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1.5">
                {language === 'fa' ? 'سایر پروتکل‌های دسترسی فعال' : 'Additional Direct Tunnel Protocols'}
              </label>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {['VLESS-REALITY', 'WireGuard', 'Trojan-TLS', 'SSH', 'Shadowsocks-2022', 'Hysteria2'].map(proto => {
                  const matchesProtocol=(value:string)=>liveServerDetected()&&proto==='SSH'?protocolIdentity(value).startsWith('ssh'):protocolIdentity(value)===protocolIdentity(proto);
                  const isChecked=editProtocols.some(matchesProtocol);
                  return (
                    <label
                      key={proto}
                      className={`p-2 rounded-lg border flex items-center gap-2 cursor-pointer transition-colors ${
                        isChecked ? 'bg-[#3BF282]/10 border-[#3BF282]/30 text-white' : 'bg-black/40 border-white/5 text-slate-400'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={isChecked}
                        disabled={!protocolAvailable(proto)}
                        onChange={() => {
                          if(liveServerDetected()&&protocolIdentity(proto)==='wireguard')setEditEnableWg(!isChecked);
                          setEditProtocols(prev =>
                            isChecked 
                              ? prev.filter(p=>!matchesProtocol(p))
                              : [...prev,liveServerDetected()?protocolIdentity(proto):proto]
                          );
                        }}
                        className="accent-[#3BF282]"
                      />
                      <span className="font-mono text-xs">{proto}{!protocolAvailable(proto) && <span className="block text-[10px] text-slate-500">{language === 'fa' ? 'نصب یا فعال نیست' : 'Not installed or enabled'}</span>}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'توضیحات و یادداشت ادمین' : 'Admin Remarks & Notes'}
              </label>
              <textarea
                rows={2}
                value={editNotes}
                onChange={(e) => setEditNotes(e.target.value)}
                placeholder={language === 'fa' ? 'یادداشت، نام مشتری، آیدی تلگرام...' : 'e.g. Finance department or telegram handle...'}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none resize-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setEditingClient(null)}
                className="px-3.5 py-2 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10 transition-colors font-medium"
              >
                {language === 'fa' ? 'انصراف' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#3BF282] text-slate-950 font-bold hover:bg-[#32ce6f] transition-all shadow-md shadow-[#3BF282]/20"
              >
                {language === 'fa' ? 'ذخیره تغییرات' : 'Save Changes'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Confirm Delete */}
      <ConfirmDialog
        isOpen={!!confirmDeleteId}
        onClose={() => setConfirmDeleteId(null)}
        onConfirm={async () => {
          if (confirmDeleteId) await deleteClient(confirmDeleteId);
        }}
        title="Revoke Client Credentials"
        message="Are you sure you want to permanently revoke this client? Their cryptographic keys and SSH accounts will be removed from all cluster inbounds immediately."
        confirmLabel="Revoke Client"
        isDestructive={true}
      />
    </div>
  );
};
