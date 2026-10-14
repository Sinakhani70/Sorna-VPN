import React, { useState, useEffect } from 'react';
import {liveServerDetected} from '../../services/liveMode';
import {isLiveServer} from '../../services/liveMode';
import {liveRpc} from '../../services/liveRpc';
import {securePassword} from '../../services/secureCredentials';
import { 
  Terminal, 
  Plus, 
  Copy, 
  Trash2, 
  Check, 
  RotateCcw, 
  Eye, 
  EyeOff, 
  Users, 
  Sliders, 
  Radio, 
  Gamepad2, 
  Globe, 
  Shield, 
  Zap, 
  CheckCircle2, 
  AlertTriangle,
  Lock,
  Wifi,
  Activity,
  UserX,
  Layers,
  Network,
  ExternalLink,
  Edit2,
  Server,
  FileCode,
  Key
} from 'lucide-react';
import { SshDaemonConfig, SshUserAccount, SshActiveSession, SshInboundListener } from '../../types/wireguardAndSsh';
import { wireguardAndSshService } from '../../services/wireguardAndSshService';
import { GlassCard } from '../common/GlassCard';
import { Modal } from '../common/Modal';

interface SshSetupViewProps {
  language: 'en' | 'fa';
  onToast: (msg: string) => void;
  serverIp?: string;
  onNavigateToClients?: () => void;
}

export const SshSetupView: React.FC<SshSetupViewProps> = ({
  language,
  onToast,
  serverIp,
  onNavigateToClients
}) => {
  const [config, setConfig] = useState<SshDaemonConfig>(() => wireguardAndSshService.getSshConfig());
  useEffect(()=>{wireguardAndSshService.loadSshConfig().then(setConfig).catch(error=>onToast(String(error.message || error)));},[]);
  const [activeTab, setActiveTab] = useState<'inbounds' | 'clients' | 'daemon' | 'payloads' | 'sessions'>('inbounds');
  
  // Modals state
  const [isAddInboundOpen, setIsAddInboundOpen] = useState(false);
  const [editingInbound, setEditingInbound] = useState<SshInboundListener | null>(null);
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [showPasswordId, setShowPasswordId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  // Inbound modal form state
  const [ibTag, setIbTag] = useState('');
  const [ibName, setIbName] = useState('');
  const [ibProtocol, setIbProtocol] = useState<SshInboundListener['protocol']>('ssh-direct');
  const [ibPort, setIbPort] = useState<number>(2222);
  const [ibListen, setIbListen] = useState('0.0.0.0');
  const [ibTransport, setIbTransport] = useState<SshInboundListener['transport']>('tcp');
  const [ibPath, setIbPath] = useState('/ssh-ws');
  const [ibSni, setIbSni] = useState('de.sorna-infra.net');
  const [ibDescription, setIbDescription] = useState('');

  // Quick user form state
  const [newUsername, setNewUsername] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [newExpiryDays, setNewExpiryDays] = useState(30);
  const [newMaxLogins, setNewMaxLogins] = useState(2);

  // Daemon settings form state
  const [dropbearPort, setDropbearPort] = useState((liveServerDetected()?config.opensshPort:config.dropbearPort));
  const [badvpnPort, setBadvpnPort] = useState(config.badvpnPort);
  const [badvpnEnabled, setBadvpnEnabled] = useState(config.badvpnEnabled);
  const [wsProxyPort, setWsProxyPort] = useState(config.wsProxyPort);
  const [wsProxyEnabled, setWsProxyEnabled] = useState(config.wsProxyEnabled);
  const [tlsProxyPort, setTlsProxyPort] = useState(config.tlsProxyPort);
  const [tlsProxyEnabled, setTlsProxyEnabled] = useState(config.tlsProxyEnabled);
  const [maxSessions, setMaxSessions] = useState(config.maxSessionsPerUser);
  const [bannerText, setBannerText] = useState(config.banner);
  useEffect(()=>{
    setDropbearPort(liveServerDetected()?config.opensshPort:config.dropbearPort);setBadvpnPort(config.badvpnPort);setBadvpnEnabled(config.badvpnEnabled);
    setWsProxyPort(config.wsProxyPort);setWsProxyEnabled(config.wsProxyEnabled);setTlsProxyPort(config.tlsProxyPort);setTlsProxyEnabled(config.tlsProxyEnabled);
    setMaxSessions(config.maxSessionsPerUser);setBannerText(config.banner);
  },[config]);

  // Payload generator
  const [payloadSni, setPayloadSni] = useState(serverIp || 'de.sorna-infra.net');

  const refreshConfig = () => {
    wireguardAndSshService.loadSshConfig().then(setConfig).catch(error=>onToast(String(error.message || error)));
  };
  const unsupportedLive=()=>{
    if(!liveServerDetected())return false;
    onToast(language==='fa'?'این ویرایش هنوز به سرور متصل نیست؛ کاربران را از بخش Clients مدیریت کنید.':'This editor is not yet connected to the server. Manage accounts in Clients.');
    return true;
  };

  const copyText = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(label);
    setTimeout(() => setCopiedKey(null), 2000);
    onToast(language === 'fa' ? `${label} در کلیپ‌بورد کپی شد` : `${label} copied to clipboard`);
  };

  const generateRandomPassword = () => {
    try { setNewPassword(securePassword(20)); }
    catch(error) { onToast(error instanceof Error ? error.message : 'Secure credential generation is unavailable'); }
  };

  // Open Add Inbound Modal
  const handleOpenAddInbound = () => {
    setEditingInbound(null);
    setIbTag(`inbound-ssh-${Date.now().toString().slice(-4)}`);
    setIbName('New SSH Inbound');
    setIbProtocol('ssh-direct');
    setIbPort(2222);
    setIbListen('0.0.0.0');
    setIbTransport('tcp');
    setIbPath('/ssh-ws');
    setIbSni(serverIp || 'de.sorna-infra.net');
    setIbDescription('Custom SSH Inbound Listener');
    setIsAddInboundOpen(true);
  };

  // Open Edit Inbound Modal
  const handleOpenEditInbound = (ib: SshInboundListener) => {
    setEditingInbound(ib);
    setIbTag(ib.tag);
    setIbName(ib.name);
    setIbProtocol(ib.protocol);
    setIbPort(ib.port);
    setIbListen(ib.listen);
    setIbTransport(ib.transport);
    setIbPath(ib.path || '/ssh-ws');
    setIbSni(ib.sni || (serverIp || 'de.sorna-infra.net'));
    setIbDescription(ib.description);
    setIsAddInboundOpen(true);
  };

  // Save Inbound Listener
  const handleSaveInbound = (e: React.FormEvent) => {
    e.preventDefault();
    if(unsupportedLive())return;
    if (!ibName.trim() || !ibPort) return;

    if (editingInbound) {
      wireguardAndSshService.updateSshInbound(editingInbound.id, {
        tag: ibTag.trim(),
        name: ibName.trim(),
        protocol: ibProtocol,
        port: Number(ibPort),
        listen: ibListen.trim(),
        transport: ibTransport,
        path: ibTransport === 'ws' ? ibPath : undefined,
        sni: ibTransport === 'tls' ? ibSni : undefined,
        description: ibDescription.trim()
      });
      onToast(language === 'fa' ? `اینباند ${ibName} با موفقیت ویرایش شد` : `Inbound ${ibName} updated successfully`);
    } else {
      wireguardAndSshService.addSshInbound({
        tag: ibTag.trim(),
        name: ibName.trim(),
        protocol: ibProtocol,
        port: Number(ibPort),
        listen: ibListen.trim(),
        transport: ibTransport,
        enable: true,
        path: ibTransport === 'ws' ? ibPath : undefined,
        sni: ibTransport === 'tls' ? ibSni : undefined,
        description: ibDescription.trim()
      });
      onToast(language === 'fa' ? `اینباند جدید ${ibName} ایجاد شد` : `New SSH inbound ${ibName} created`);
    }

    refreshConfig();
    setIsAddInboundOpen(false);
  };

  // Toggle Inbound
  const handleToggleInbound = (id: string) => {
    if(unsupportedLive())return;
    wireguardAndSshService.toggleSshInbound(id);
    refreshConfig();
    onToast(language === 'fa' ? 'وضعیت شنونده اینباند تغییر کرد' : 'Inbound listener state toggled');
  };

  // Delete Inbound
  const handleDeleteInbound = (id: string, name: string) => {
    if(unsupportedLive())return;
    wireguardAndSshService.deleteSshInbound(id);
    refreshConfig();
    onToast(language === 'fa' ? `اینباند ${name} حذف شد` : `Inbound ${name} removed`);
  };

  // Handle Quick User creation
  const handleOpenAddUser = () => {
    setNewUsername(`usr_${Date.now().toString().slice(-4)}`);
    generateRandomPassword();
    setNewExpiryDays(30);
    setNewMaxLogins(2);
    setIsAddUserOpen(true);
  };

  const handleSaveUser = (e: React.FormEvent) => {
    e.preventDefault();
    if(unsupportedLive())return;
    if (!newUsername.trim() || !newPassword.trim()) return;

    const expiryDate = new Date();
    expiryDate.setDate(expiryDate.getDate() + newExpiryDays);

    const created = wireguardAndSshService.addUser({
      username: newUsername.trim(),
      password: newPassword.trim(),
      expiresAt: expiryDate.toISOString().split('T')[0],
      maxLogins: newMaxLogins,
      enabled: true,
      trafficLimitGb: 50
    });

    refreshConfig();
    setIsAddUserOpen(false);
    onToast(language === 'fa' ? `کاربر SSH با نام ${created.username} ساخته شد` : `SSH user ${created.username} created`);
  };

  const handleToggleUser = (id: string, current: boolean) => {
    if(unsupportedLive())return;
    wireguardAndSshService.updateUser(id, { enabled: !current });
    refreshConfig();
    onToast(language === 'fa' ? 'وضعیت دسترسی کاربر تغییر کرد' : 'User state toggled');
  };

  const handleDeleteUser = (id: string, username: string) => {
    if(unsupportedLive())return;
    wireguardAndSshService.deleteUser(id);
    refreshConfig();
    onToast(language === 'fa' ? `کاربر ${username} حذف شد` : `User ${username} deleted`);
  };

  const handleKillSession = async (sessionId: string, username: string) => {
    if(await isLiveServer()) {
      try {
        await liveRpc('killSshSession',[sessionId]);
        setConfig(await wireguardAndSshService.loadSshConfig());
        onToast(language==='fa'?`درخواست قطع نشست ${username} ارسال شد`:`Termination requested for ${username}`);
      }catch(error){onToast(error instanceof Error?error.message:String(error));}
      return;
    }
    wireguardAndSshService.killSession(sessionId);
    refreshConfig();
    onToast(language === 'fa' ? `نشست فعال کاربر ${username} قطع شد (Killed)` : `Session for ${username} killed`);
  };

  const handleSaveDaemonConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if(await isLiveServer()){
      try{
        if(Number(dropbearPort)!==config.dropbearPort || Number(badvpnPort)!==config.badvpnPort || badvpnEnabled!==config.badvpnEnabled || Number(wsProxyPort)!==config.wsProxyPort || wsProxyEnabled!==config.wsProxyEnabled || Number(tlsProxyPort)!==config.tlsProxyPort || tlsProxyEnabled!==config.tlsProxyEnabled)throw new Error('Apply the SSH banner and session limit separately. Other daemon changes are not implemented.');
        await liveRpc('setSshDaemonOptions',[{banner:bannerText,maxSessionsPerUser:Number(maxSessions)}]);
        setConfig(await wireguardAndSshService.loadSshConfig());
        onToast(language==='fa'?'حد نشست‌های SSH ذخیره شد؛ اتصال‌های اضافی در بررسی دوره‌ای قطع می‌شوند.':'SSH connection limit saved; excess connections are closed during periodic checks.');
      }catch(error){onToast(error instanceof Error?error.message:String(error));}
      return;
    }
    const updated = wireguardAndSshService.updateSshConfig({
      dropbearPort: Number(dropbearPort),
      badvpnPort: Number(badvpnPort),
      badvpnEnabled,
      wsProxyPort: Number(wsProxyPort),
      wsProxyEnabled,
      tlsProxyPort: Number(tlsProxyPort),
      tlsProxyEnabled,
      maxSessionsPerUser: Number(maxSessions),
      banner: bannerText
    });
    setConfig(updated);
    onToast(language === 'fa' ? 'تنظیمات دیمن Dropbear و BadVPN ذخیره و اعمال شدند' : 'SSH & BadVPN daemon settings applied');
  };

  const handleRestartServices = async () => {
    if(await isLiveServer()) {
      try {
        await liveRpc('restartSshServices');setConfig(await wireguardAndSshService.loadSshConfig());
        onToast(language==='fa'?'سرویس‌های SSH نصب‌شده راه‌اندازی شدند':'Installed SSH services restarted');
      }catch(error){onToast(error instanceof Error?error.message:String(error));}
      return;
    }
    onToast(language === 'fa' ? 'سرویس‌های dropbear، badvpn-udpgw و ssh-ws با موفقیت ریستارت شدند' : 'Restarted dropbear, badvpn-udpgw, and ssh-ws services');
  };

  const payloads = wireguardAndSshService.generateSshPayload(serverIp || 'de.sorna-infra.net', payloadSni);
  const inboundListeners = config.inboundListeners || [];

  return (
    <div className="space-y-5">
      {/* Sub-tabs Navigation */}
      <div className="flex items-center gap-2 border-b border-white/10 pb-2 overflow-x-auto">
        <button
          type="button"
          onClick={() => setActiveTab('inbounds')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'inbounds'
              ? 'bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Layers className="w-3.5 h-3.5" />
          <span>{language === 'fa' ? 'اینباندهای پایه SSH' : 'Base SSH Inbounds'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-white/10 text-[10px] font-mono">
            {inboundListeners.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('clients')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'clients'
              ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          <span>{language === 'fa' ? 'کاربران و کلاینت‌ها' : 'Provisioned Clients'}</span>
          <span className="px-1.5 py-0.2 rounded-full bg-white/10 text-[10px] font-mono">
            {config.users.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('daemon')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'daemon'
              ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Sliders className="w-3.5 h-3.5" />
          <span>{language === 'fa' ? 'تنظیمات دیمن و پورت‌ها' : 'Daemon & Port Policies'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('payloads')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'payloads'
              ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Radio className="w-3.5 h-3.5" />
          <span>{language === 'fa' ? 'پی‌لودها و اتصال کلاینت' : 'Payloads & CLI Commands'}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('sessions')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
            activeTab === 'sessions'
              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
              : 'text-slate-400 hover:text-white hover:bg-white/5'
          }`}
        >
          <Activity className="w-3.5 h-3.5" />
          <span>{language === 'fa' ? 'نشست‌های فعال آنلاین' : 'Active Sessions'}</span>
          {config.activeSessions.length > 0 && (
            <span className="px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-mono">
              {config.activeSessions.length}
            </span>
          )}
        </button>
      </div>

      {/* ========================================================================= */}
      {/* TAB 1: BASE SSH INBOUNDS LIST (CORE PROTOCOL DEFINITION) */}
      {/* ========================================================================= */}
      {activeTab === 'inbounds' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 rounded-xl bg-black/40 border border-white/5">
            <div>
              <h3 className="text-xs font-bold text-white flex items-center gap-2">
                <Network className="w-4 h-4 text-[#3BF282]" />
                <span>{language === 'fa' ? 'فهرست شنوندگان و اینباندهای پایه دیمن' : 'Configured SSH Inbound Listeners'}</span>
              </h3>
              <p className="text-[11px] text-slate-400 mt-0.5">
                {language === 'fa'
                  ? 'هر اینباند یک پورت و لایه انتقال مجزا را شنود می‌کند. کلاینت‌ها با یوزرنیم و پسورد به هرکدام از این اینباندها وصل می‌شوند.'
                  : 'Each inbound listener binds to a port and transport layer. Clients authenticate against these inbounds.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleOpenAddInbound}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 hover:bg-[#3BF282]/25 text-xs font-bold transition-colors"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span>{language === 'fa' ? 'افزودن اینباند جدید' : 'New Inbound'}</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {inboundListeners.map((ib) => {
              const isWs = ib.transport === 'ws' || ib.protocol === 'ssh-ws';
              const isTls = ib.transport === 'tls' || ib.protocol === 'ssh-tls';
              const isUdp = ib.transport === 'udp' || ib.protocol === 'badvpn-udpgw';

              return (
                <GlassCard key={ib.id} className="p-4 flex flex-col justify-between border-white/10 relative overflow-hidden group">
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2.5">
                        <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                          isUdp 
                            ? 'bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30' 
                            : isWs 
                              ? 'bg-blue-500/15 text-blue-400 border border-blue-500/30'
                              : isTls
                                ? 'bg-purple-500/15 text-purple-400 border border-purple-500/30'
                                : 'bg-slate-800 text-slate-300 border border-white/10'
                        }`}>
                          {isUdp ? <Gamepad2 className="w-4 h-4" /> : isWs ? <Radio className="w-4 h-4" /> : isTls ? <Lock className="w-4 h-4" /> : <Terminal className="w-4 h-4" />}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4 className="font-bold text-white text-xs">{ib.name}</h4>
                            <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-white/5 text-slate-400 border border-white/10">
                              {ib.tag}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-400">{ib.description}</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => handleToggleInbound(ib.id)}
                        className={`px-2 py-0.5 rounded-full text-[10px] font-bold font-mono transition-colors shrink-0 ${
                          ib.enable
                            ? 'bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 hover:bg-[#3BF282]/25'
                            : 'bg-slate-800 text-slate-500 border border-white/5 hover:text-slate-300'
                        }`}
                      >
                        {ib.enable ? (language === 'fa' ? 'فعال (Listening)' : 'ACTIVE') : (language === 'fa' ? 'غیرفعال' : 'DISABLED')}
                      </button>
                    </div>

                    {/* Port & Protocol details */}
                    <div className="grid grid-cols-3 gap-2 pt-2 border-t border-white/5 text-[11px] font-mono">
                      <div className="p-2 rounded bg-black/40 border border-white/5">
                        <span className="text-[9px] text-slate-500 block">LISTEN PORT</span>
                        <span className="text-white font-bold">{ib.port} / {ib.transport.toUpperCase()}</span>
                      </div>
                      <div className="p-2 rounded bg-black/40 border border-white/5">
                        <span className="text-[9px] text-slate-500 block">BIND IP</span>
                        <span className="text-slate-300">{ib.listen}</span>
                      </div>
                      <div className="p-2 rounded bg-black/40 border border-white/5">
                        <span className="text-[9px] text-slate-500 block">PROTOCOL</span>
                        <span className="text-blue-400 font-bold uppercase">{ib.protocol}</span>
                      </div>
                    </div>

                    {/* Optional WS path or TLS SNI */}
                    {(ib.path || ib.sni) && (
                      <div className="p-2 rounded bg-[#080D10] border border-white/5 text-[10px] font-mono text-slate-400 flex items-center justify-between">
                        <span>{ib.path ? `WS Path: ${ib.path}` : `TLS SNI: ${ib.sni}`}</span>
                        <span className="text-slate-600">Cloudflare Ready</span>
                      </div>
                    )}
                  </div>

                  {/* Inbound actions */}
                  <div className="flex items-center justify-between pt-3 mt-3 border-t border-white/5">
                    <button
                      type="button"
                      onClick={() => copyText(
                        `ssh user@${serverIp || 'de.sorna-infra.net'} -p ${ib.port} -D 1080 -N`,
                        `CLI Command (${ib.name})`
                      )}
                      className="flex items-center gap-1 text-[11px] text-blue-400 hover:text-blue-300"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{language === 'fa' ? 'کپی کانکشن نمونه' : 'Copy Sample Connection'}</span>
                    </button>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleOpenEditInbound(ib)}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white transition-colors"
                        title={language === 'fa' ? 'ویرایش اینباند' : 'Edit Inbound'}
                      >
                        <Edit2 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteInbound(ib.id, ib.name)}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors"
                        title={language === 'fa' ? 'حذف اینباند' : 'Delete Inbound'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </GlassCard>
              );
            })}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 2: PROVISIONED SSH CLIENTS */}
      {/* ========================================================================= */}
      {activeTab === 'clients' && (
        <div className="space-y-4">
          {/* Notification Info banner */}
          <div className="p-4 rounded-xl bg-blue-500/10 border border-blue-500/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <Users className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs font-bold text-white">
                  {language === 'fa' ? 'مدیریت یکپارچه اکانت‌ها از بخش کلاینت‌ها' : 'Unified Client Account Management'}
                </div>
                <div className="text-[11px] text-slate-300 mt-0.5">
                  {liveServerDetected() ? (language==='fa'?'کاربران واقعی OpenSSH از بخش Clients مدیریت می‌شوند. محدودیت حجم و تعداد نشست هنوز پیاده‌سازی نشده است.':'Manage installed OpenSSH users in Clients. Traffic and session limits are not implemented.') : language === 'fa'
                    ? 'کاربران و یوزرهای SSH همراه با سقف ترافیک، محدودیت نشست و روزشمار انقضا در صفحه «مدیریت کلاینت‌ها» ایجاد می‌شوند و به‌صورت خودکار در دیمن Dropbear و SSH-WS همگام می‌گردند.'
                    : 'SSH users with bandwidth quotas, device limits, and expiry dates are provisioned in the Clients screen and synchronized with the SSH daemon.'}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {onNavigateToClients && (
                <button
                  type="button"
                  onClick={onNavigateToClients}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors shadow-md shadow-blue-600/20"
                >
                  <span>{language === 'fa' ? 'ورود به صفحه کلاینت‌ها' : 'Go to Clients Screen'}</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={handleOpenAddUser}
                className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-white text-xs font-semibold border border-white/10"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{language === 'fa' ? 'ساخت سریع کاربر' : 'Quick Add User'}</span>
              </button>
            </div>
          </div>

          {/* Users List */}
          <div className="space-y-3">
            {config.users.length === 0 ? (
              <div className="p-8 text-center bg-black/30 rounded-2xl border border-white/5">
                <Users className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                <div className="text-sm font-bold text-white mb-1">
                  {language === 'fa' ? 'هیچ حساب کاربری SSH ثبت نشده است' : 'No SSH Accounts Provisioned'}
                </div>
                <p className="text-xs text-slate-400 max-w-md mx-auto mb-4">
                  {language === 'fa'
                    ? 'برای ایجاد کاربر جدید، از بخش مدیریت کلاینت‌ها یک کلاینت با پروتکل SSH ایجاد کنید یا دکمه ساخت سریع کاربر را بزنید.'
                    : 'Create a client with SSH protocol in the Clients section or use Quick Add.'}
                </p>
                <button
                  type="button"
                  onClick={handleOpenAddUser}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold"
                >
                  {language === 'fa' ? 'ساخت اولین کاربر SSH' : 'Create First Account'}
                </button>
              </div>
            ) : (
              config.users.map((user) => {
                const isPasswordShown = showPasswordId === user.id;
                const userPort=liveServerDetected()?(user.inboundTag==='ssh-tls'?config.tlsProxyPort:config.opensshPort):config.dropbearPort;
                const cliCommand = liveServerDetected() && user.inboundTag==='ssh-tls' ? `SSH-over-TLS client required: ${serverIp}:${userPort}; SNI ${config.tlsSni}` : `ssh -l ${user.username} -p ${userPort} -D 1080 -N ${JSON.stringify(serverIp || 'de.sorna-infra.net')}`;

                return (
                  <GlassCard key={user.id} className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-start gap-3.5">
                      <div className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                        user.enabled ? 'bg-blue-500/15 text-blue-400 border border-blue-500/20' : 'bg-white/5 text-slate-500'
                      }`}>
                        <Lock className="w-5 h-5" />
                      </div>

                      <div className="space-y-1">
                        <div className="flex items-center gap-2.5 flex-wrap">
                          <span className="font-bold text-white text-sm">{user.username}</span>
                          <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded bg-black/50 border border-white/10 font-mono text-[11px] text-slate-300">
                            <span>Pass:</span>
                            <span className="text-white font-bold">
                              {isPasswordShown ? user.password : '••••••••'}
                            </span>
                            <button
                              type="button"
                              onClick={() => setShowPasswordId(isPasswordShown ? null : user.id)}
                              className="text-slate-400 hover:text-white"
                            >
                              {isPasswordShown ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                            </button>
                          </div>

                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-white/5 text-slate-400 border border-white/10">
                            Expires: <strong className="text-slate-200">{user.expiresAt}</strong>
                          </span>

                          <span className="px-2 py-0.5 rounded text-[10px] font-mono bg-amber-500/10 text-amber-300 border border-amber-500/20">
                            Max: {user.maxLogins} Login
                          </span>
                        </div>

                        <div className="flex items-center gap-3 text-[11px] font-mono text-slate-400 flex-wrap">
                          <span>Traffic Used: <strong className="text-white">{user.trafficUsedGb} GB</strong> / {user.trafficLimitGb} GB</span>
                          <span>•</span>
                          <span>{liveServerDetected()?'SSH Port:':'Dropbear Port:'} <strong className="text-blue-400">{userPort}</strong></span>
                          <span>•</span>
                          <span>UDPGW Port: <strong className="text-[#3BF282]">{config.badvpnPort}</strong></span>
                        </div>
                      </div>
                    </div>

                    {/* Actions */}
                    <div className="flex items-center gap-2 shrink-0 self-end md:self-center">
                      <button
                        type="button"
                        onClick={() => copyText(cliCommand, `SSH Command (${user.username})`)}
                        className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-white text-xs font-semibold border border-white/10 transition-colors"
                        title={language === 'fa' ? 'کپی دستور ترمینال SSH SOCKS5' : 'Copy CLI command'}
                      >
                        <Terminal className="w-3.5 h-3.5 text-blue-400" />
                        <span>CLI</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => copyText(
                          `Host: ${serverIp || 'de.sorna-infra.net'}\nPort: ${userPort}\nUser: ${user.username}\nPassword: ${user.password}\n${liveServerDetected()?`Transport: ${user.inboundTag==='ssh-tls'?'TLS':'TCP'}\nSNI: ${config.tlsSni || ''}`:`UDPGW Port: ${config.badvpnPort}`}`,
                          `Credentials (${user.username})`
                        )}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white transition-colors"
                        title={language === 'fa' ? 'کپی مشخصات کامل' : 'Copy credentials'}
                      >
                        {copiedKey === `Credentials (${user.username})` ? <Check className="w-4 h-4 text-[#3BF282]" /> : <Copy className="w-4 h-4" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleToggleUser(user.id, user.enabled)}
                        className={`px-2.5 py-1 rounded-lg text-xs font-bold transition-colors ${
                          user.enabled
                            ? 'bg-[#3BF282]/15 text-[#3BF282] hover:bg-[#3BF282]/20'
                            : 'bg-slate-800 text-slate-400 hover:text-white'
                        }`}
                      >
                        {user.enabled ? (language === 'fa' ? 'فعال' : 'Active') : (language === 'fa' ? 'مسدود' : 'Disabled')}
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDeleteUser(user.id, user.username)}
                        className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 transition-colors"
                        title={language === 'fa' ? 'حذف کاربر' : 'Delete user'}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </GlassCard>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 3: DAEMON & PORT SETTINGS */}
      {/* ========================================================================= */}
      {activeTab === 'daemon' && (
        <form onSubmit={handleSaveDaemonConfig} className="space-y-4">
          <GlassCard className="p-5 space-y-4">
            <div className="pb-3 border-b border-white/10">
              <h3 className="text-sm font-bold text-white">
                {liveServerDetected() ? (language==='fa'?'سرویس نصب‌شده OpenSSH و TLS':'Installed OpenSSH & TLS Proxy') : language === 'fa' ? 'پیکربندی دیمن‌های Dropbear، BadVPN و پروکسی WebSocket' : 'Dropbear Daemon, BadVPN & Proxy Settings'}
              </h3>
              <p className="text-xs text-slate-400">
                {liveServerDetected() ? (language==='fa'?'ویرایش این تنظیمات هنوز متصل نیست؛ BadVPN و WebSocket نصب نشده‌اند.':'Configuration editing is not yet connected; BadVPN and WebSocket are not installed.') : language === 'fa' ? 'تنظیم پورت‌های پیش‌فرض، سرویس فورواردینگ ترافیک UDP و محدودیت نشست‌ها' : 'Configure default listening ports, UDPGW gateway, and concurrent user sessions.'}
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {language === 'fa' ? 'پورت اصلی Dropbear SSH' : (liveServerDetected()?'OpenSSH Port':'Dropbear SSH Port')}
                </label>
                <input
                  type="number"
                  value={dropbearPort}
                  onChange={(e) => setDropbearPort(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono text-xs focus:border-blue-400 focus:outline-none"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">Default Anti-DPI port: 2222 (or 443 / 80)</span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {language === 'fa' ? 'پورت BadVPN UDPGW (تماس اینترنتی و گیمینگ)' : 'BadVPN UDPGW Port (VOIP & Gaming)'}
                </label>
                <input
                  type="number"
                  value={badvpnPort}
                  onChange={(e) => setBadvpnPort(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono text-xs focus:border-blue-400 focus:outline-none"
                />
                <span className="text-[10px] text-[#3BF282] mt-1 block">Standard UDPGW port: 7300 (Routes UDP packets)</span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {language === 'fa' ? 'پورت پروکسی WebSocket (عبور از CDN)' : 'SSH WebSocket Proxy Port'}
                </label>
                <input
                  type="number"
                  value={wsProxyPort}
                  onChange={(e) => setWsProxyPort(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono text-xs focus:border-blue-400 focus:outline-none"
                />
                <span className="text-[10px] text-slate-500 mt-1 block">Recommended: 80, 8080, 2052, 2082</span>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {language === 'fa' ? 'سقف لاگین همزمان هر کاربر (Multi-Login)' : 'Max Concurrent Sessions Per Account'}
                </label>
                <select
                  value={maxSessions}
                  onChange={(e) => setMaxSessions(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono text-xs focus:border-blue-400 focus:outline-none"
                >
                  <option value={1}>1 Session (Strict Single-User)</option>
                  <option value={2}>2 Sessions (Standard Phone + Laptop)</option>
                  <option value={3}>3 Sessions</option>
                  <option value={5}>5 Sessions (Family / Small Team)</option>
                </select>
              </div>

              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  {language === 'fa' ? 'پیام خوش‌آمدگویی بنر ورود (Banner MOTD)' : 'Login Welcome Banner (MOTD)'}
                </label>
                <input
                  type="text"
                  value={bannerText}
                  onChange={(e) => setBannerText(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono text-xs focus:border-blue-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Feature Toggles */}
            <div className="space-y-2 pt-2">
              <div className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                <div>
                  <div className="font-bold text-white text-xs">BadVPN UDPGW Daemon</div>
                  <div className="text-[11px] text-slate-400">
                    {language === 'fa' ? 'فعال بودن انتقال بسته‌های UDP برای برقراری تماس صوتی/تصویری و بازی‌های آنلاین' : 'Enables UDP forwarding for voice/video calls and low-jitter gaming'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={badvpnEnabled}
                  onChange={(e) => setBadvpnEnabled(e.target.checked)}
                  className="w-4 h-4 accent-blue-500 rounded"
                />
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                <div>
                  <div className="font-bold text-white text-xs">SSH-over-WebSocket CDN Wrapper</div>
                  <div className="text-[11px] text-slate-400">
                    {language === 'fa' ? 'پشتیبانی از کلاینت‌های HTTP Custom، NapsternetV و NetMod از طریق شبکه کلودفلر/آروان' : 'Allows routing SSH payload through Cloudflare / ArvanCloud CDN proxies'}
                  </div>
                </div>
                <input
                  type="checkbox"
                  checked={wsProxyEnabled}
                  onChange={(e) => setWsProxyEnabled(e.target.checked)}
                  className="w-4 h-4 accent-blue-500 rounded"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="submit"
                className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition-colors shadow-md shadow-blue-600/20"
              >
                {language === 'fa' ? 'ذخیره و اعمال تنظیمات سرویس' : 'Save Daemon Settings'}
              </button>
            </div>
          </GlassCard>
        </form>
      )}

      {/* ========================================================================= */}
      {/* TAB 4: CDN PAYLOADS & INJECTION */}
      {/* ========================================================================= */}
      {activeTab === 'payloads' && (
        <div className="space-y-4">
          <GlassCard className="p-5 space-y-4">
            <div className="pb-3 border-b border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {language === 'fa' ? 'فرمت‌های استاندارد پی‌لود برای برنامه‌های اندروید و آیفون' : 'Standard SSH & CDN Injection Payloads'}
                </h3>
                <p className="text-xs text-slate-400">
                  {language === 'fa' ? 'سازگار با HTTP Custom، NapsternetV، OpenTunnel، NetMod Syna و v2rayNG' : 'Compatible with HTTP Custom, NapsternetV, NetMod, and OpenTunnel.'}
                </p>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 whitespace-nowrap">SNI / Host:</span>
                <input
                  type="text"
                  value={payloadSni}
                  onChange={(e) => setPayloadSni(e.target.value)}
                  className="px-2.5 py-1 rounded-lg bg-[#080C0E] border border-white/10 text-white font-mono text-xs focus:border-blue-400 focus:outline-none"
                />
              </div>
            </div>

            {/* Payload 1: HTTP Custom */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Radio className="w-3.5 h-3.5 text-blue-400" />
                  <span>HTTP Custom / NapsternetV WebSocket Payload</span>
                </span>
                <button
                  type="button"
                  onClick={() => copyText(payloads.httpCustomPayload, 'HTTP Custom Payload')}
                  className="flex items-center gap-1 text-[11px] text-[#3BF282] hover:underline"
                >
                  <Copy className="w-3 h-3" />
                  <span>{language === 'fa' ? 'کپی پی‌لود' : 'Copy Payload'}</span>
                </button>
              </div>
              <div className="p-3 rounded-lg bg-black/60 border border-white/5 font-mono text-[11px] text-slate-300 break-all select-all">
                {payloads.httpCustomPayload}
              </div>
            </div>

            {/* Payload 2: OpenSSH CLI Direct Command */}
            <div className="space-y-1.5 pt-2">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-white flex items-center gap-1.5">
                  <Terminal className="w-3.5 h-3.5 text-blue-400" />
                  <span>{language === 'fa' ? 'دستور مستقیم اتصال لینوکس / مک / ترمینال (SOCKS5 Proxy)' : 'Linux/macOS Direct CLI Command'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => copyText(payloads.directCli, 'Direct CLI Command')}
                  className="flex items-center gap-1 text-[11px] text-[#3BF282] hover:underline"
                >
                  <Copy className="w-3 h-3" />
                  <span>{language === 'fa' ? 'کپی دستور' : 'Copy Command'}</span>
                </button>
              </div>
              <div className="p-3 rounded-lg bg-black/60 border border-white/5 font-mono text-[11px] text-[#3BF282] break-all select-all">
                {payloads.directCli}
              </div>
            </div>
          </GlassCard>
        </div>
      )}

      {/* ========================================================================= */}
      {/* TAB 5: ACTIVE SESSIONS */}
      {/* ========================================================================= */}
      {activeTab === 'sessions' && (
        <div className="space-y-4">
          <GlassCard className="p-5 space-y-4">
            <div className="pb-3 border-b border-white/10 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-white">
                  {language === 'fa' ? 'اتصالات فعال لحظه‌ای Dropbear و BadVPN UDPGW' : 'Live Connected Sessions'}
                </h3>
                <p className="text-xs text-slate-400">
                  {language === 'fa' ? 'نظارت بر آی‌پی کلاینت‌ها، زمان اتصال و امکان بستن اجباری نشست (Kill)' : 'Real-time monitoring of active sockets and instant session termination.'}
                </p>
              </div>
              <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs font-mono font-bold">
                {config.activeSessions.length} Online Sockets
              </span>
            </div>

            {config.activeSessions.length === 0 ? (
              <div className="p-8 text-center bg-black/30 rounded-xl border border-white/5">
                <Wifi className="w-8 h-8 text-slate-600 mx-auto mb-2" />
                <div className="text-xs text-slate-400">
                  {language === 'fa' ? 'هیچ کاربری در حال حاضر متصل نیست' : 'No active client connections at the moment.'}
                </div>
              </div>
            ) : (
              <div className="space-y-2">
                {config.activeSessions.map((sess) => (
                  <div key={sess.id} className="p-3 rounded-xl bg-black/40 border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3">
                      <div className="w-8 h-8 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center justify-center shrink-0">
                        <Activity className="w-4 h-4 animate-pulse" />
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-white">{sess.username}</span>
                          <span className="px-1.5 py-0.2 rounded text-[10px] font-mono bg-white/5 text-slate-400">
                            PID: {sess.pid}
                          </span>
                        </div>
                        <div className="text-[11px] font-mono text-slate-400">
                          IP: <strong className="text-slate-300">{sess.clientIp}</strong> • Port: {sess.port} • {sess.connectedAt}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => handleKillSession(sess.id, sess.username)}
                      className="flex items-center gap-1 px-2.5 py-1 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 border border-rose-500/30 text-xs font-semibold self-end sm:self-auto transition-colors"
                    >
                      <UserX className="w-3.5 h-3.5" />
                      <span>{language === 'fa' ? 'قطع اتصال (Kill)' : 'Kill Session'}</span>
                    </button>
                  </div>
                ))}
              </div>
            )}
          </GlassCard>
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
            ? (language === 'fa' ? `ویرایش اینباند پایه: ${editingInbound.name}` : `Edit Inbound: ${editingInbound.name}`)
            : (language === 'fa' ? 'افزودن اینباند پایه SSH / UDPGW' : 'Add Base SSH / UDPGW Inbound')
          }
          maxWidth="md"
        >
          <form onSubmit={handleSaveInbound} className="space-y-3.5 text-xs">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'نام اینباند (Label)' : 'Inbound Name'}
                </label>
                <input
                  type="text"
                  value={ibName}
                  onChange={(e) => setIbName(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'تگ سیستمی (Tag)' : 'Inbound Tag'}
                </label>
                <input
                  type="text"
                  value={ibTag}
                  onChange={(e) => setIbTag(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'پروتکل پایه' : 'Protocol Type'}
                </label>
                <select
                  value={ibProtocol}
                  onChange={(e) => {
                    const proto = e.target.value as SshInboundListener['protocol'];
                    setIbProtocol(proto);
                    if (proto === 'ssh-direct') {
                      setIbTransport('tcp');
                      setIbPort(2222);
                    } else if (proto === 'ssh-ws') {
                      setIbTransport('ws');
                      setIbPort(8080);
                    } else if (proto === 'ssh-tls') {
                      setIbTransport('tls');
                      setIbPort(4443);
                    } else if (proto === 'badvpn-udpgw') {
                      setIbTransport('udp');
                      setIbPort(7300);
                      setIbListen('127.0.0.1');
                    }
                  }}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                >
                  <option value="ssh-direct">Direct Dropbear / OpenSSH</option>
                  <option value="ssh-ws">WebSocket CDN Proxy</option>
                  <option value="ssh-tls">TLS / Stunnel Wrapper</option>
                  <option value="badvpn-udpgw">BadVPN UDPGW Forwarder</option>
                </select>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'پورت شنود (Port)' : 'Listen Port'}
                </label>
                <input
                  type="number"
                  value={ibPort}
                  onChange={(e) => setIbPort(parseInt(e.target.value) || 22)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  required
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'آدرس Bind IP' : 'Listen Address'}
                </label>
                <input
                  type="text"
                  value={ibListen}
                  onChange={(e) => setIbListen(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  required
                />
              </div>
            </div>

            {ibTransport === 'ws' && (
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'مسیر WebSocket (WS Path)' : 'WebSocket Path'}
                </label>
                <input
                  type="text"
                  value={ibPath}
                  onChange={(e) => setIbPath(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  placeholder="/ssh-ws"
                />
              </div>
            )}

            {ibTransport === 'tls' && (
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'دامنه TLS SNI' : 'TLS SNI Domain'}
                </label>
                <input
                  type="text"
                  value={ibSni}
                  onChange={(e) => setIbSni(e.target.value)}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                  placeholder="de.sorna-infra.net"
                />
              </div>
            )}

            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'توضیحات اینباند' : 'Description'}
              </label>
              <input
                type="text"
                value={ibDescription}
                onChange={(e) => setIbDescription(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                placeholder="High performance anti-censorship SSH listener"
              />
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsAddInboundOpen(false)}
                className="px-3.5 py-2 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10 transition-colors"
              >
                {language === 'fa' ? 'انصراف' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#3BF282] text-slate-950 font-bold hover:bg-[#32ce6f] transition-all shadow-md shadow-[#3BF282]/20"
              >
                {editingInbound ? (language === 'fa' ? 'ذخیره تغییرات' : 'Save Changes') : (language === 'fa' ? 'ایجاد اینباند' : 'Create Inbound')}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* ========================================================================= */}
      {/* MODAL: QUICK ADD SSH USER */}
      {/* ========================================================================= */}
      {isAddUserOpen && (
        <Modal
          isOpen={true}
          onClose={() => setIsAddUserOpen(false)}
          title={language === 'fa' ? 'ساخت سریع کاربر SSH' : 'Quick Provision SSH User'}
          maxWidth="md"
        >
          <form onSubmit={handleSaveUser} className="space-y-3.5 text-xs">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'نام کاربری (Username)' : 'Username'}
              </label>
              <input
                type="text"
                value={newUsername}
                onChange={(e) => setNewUsername(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                placeholder="sorna_vip"
                required
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold text-slate-300">
                  {language === 'fa' ? 'رمز عبور (Password)' : 'Password'}
                </label>
                <button
                  type="button"
                  onClick={generateRandomPassword}
                  className="text-[11px] text-[#3BF282] hover:underline font-mono"
                >
                  {language === 'fa' ? 'تولید خودکار' : 'Generate'}
                </button>
              </div>
              <input
                type="text"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'مدت اعتبار (روز)' : 'Validity (Days)'}
                </label>
                <input
                  type="number"
                  min="1"
                  max="365"
                  value={newExpiryDays}
                  onChange={(e) => setNewExpiryDays(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  {language === 'fa' ? 'حداکثر لاگین همزمان' : 'Max Concurrent Logins'}
                </label>
                <input
                  type="number"
                  min="1"
                  max="10"
                  value={newMaxLogins}
                  onChange={(e) => setNewMaxLogins(Number(e.target.value))}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
              <button
                type="button"
                onClick={() => setIsAddUserOpen(false)}
                className="px-3.5 py-2 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10 transition-colors"
              >
                {language === 'fa' ? 'انصراف' : 'Cancel'}
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-[#3BF282] text-slate-950 font-bold hover:bg-[#32ce6f] transition-all shadow-md shadow-[#3BF282]/20"
              >
                {language === 'fa' ? 'ساخت اکانت' : 'Create Account'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
};


