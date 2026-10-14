import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { StatusBadge } from '../common/StatusBadge';
import { Modal } from '../common/Modal';
import { TechnicalValue } from '../common/TechnicalValue';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { 
  Server, 
  Plus, 
  RefreshCw, 
  Cpu, 
  Activity, 
  Shield, 
  Key, 
  RotateCcw, 
  Trash2, 
  CheckCircle2, 
  AlertCircle,
  ExternalLink,
  Zap,
  Globe
} from 'lucide-react';
import { ServerNode } from '../../types';

export const ServersScreen: React.FC = () => {
  const { servers, addServer, removeServer, rebootServer, testServer, setToast, language, isRtl } = useApp();
  const [isAddOpen, setIsAddOpen] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [inspectServer, setInspectServer] = useState<ServerNode | null>(null);

  // New server form state
  const [newServer, setNewServer] = useState({
    name: '',
    ip: '',
    location: '',
    countryCode: 'DE',
    role: 'multi-location' as const,
    sshPort: 22,
    sshUsername: 'root',
    authMethod: 'password' as const,
    sshPassword: ''
  });

  const handleCreateServer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newServer.name || !newServer.ip) return;

    try {
    await addServer({
      name: newServer.name,
      ip: newServer.ip,
      location: newServer.location || (language === 'fa' ? 'نود سفارشی' : 'Custom Node'),
      countryCode: newServer.countryCode,
      role: newServer.role,
      status: 'online',
      sshPort: newServer.sshPort,
      sshUsername: newServer.sshUsername,
      authMethod: newServer.authMethod,
      pingLatencyMs: 28,
      cpuUsagePercent: 12,
      ramUsagePercent: 24,
      protocols: ['VLESS-REALITY', 'WireGuard'],
      activeClientsCount: 0
    });

    setIsAddOpen(false);
    setToast(language === 'fa' ? `سرور ${newServer.name} با موفقیت ایجاد شد` : `Server node ${newServer.name} provisioned`);
    setNewServer({
      name: '',
      ip: '',
      location: '',
      countryCode: 'DE',
      role: 'multi-location',
      sshPort: 22,
      sshUsername: 'root',
      authMethod: 'password',
      sshPassword: ''
    });
    } catch(error) {
      setToast(error instanceof Error ? error.message : 'Server provisioning failed');
    }
  };

  const handleTest = async (id: string) => {
    setTestingId(id);
    await testServer(id);
    setTestingId(null);
  };

  const getNodeRoleLabel = (role?: string) => {
    if (language !== 'fa') return role || 'EXIT NODE';
    switch (role) {
      case 'MAIN':
        return 'سرور اصلی (Main Exit)';
      case 'ENTRY':
      case 'tunnel-relay':
        return 'رله تانل ورودی (Entry)';
      case 'multi-location':
      default:
        return 'نود خروجی کلاستر (Exit Node)';
    }
  };

  return (
    <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Server className="w-6 h-6 text-[#3BF282]" />
            <span>{language === 'fa' ? 'مدیریت سرورها و زیرساخت شبکه' : 'Infrastructure Nodes'}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {language === 'fa' 
              ? 'مدیریت نودهای لینوکس، نظارت بر هسته Xray، دسترسی SSH و بررسی پینگ و مصرف منابع سخت‌افزاری.'
              : 'Manage Linux VPS cluster endpoints, SSH supervisor agents, and Xray daemon telemetry.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsAddOpen(true)}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 text-xs font-bold transition-all shadow-md shadow-[#3BF282]/20 self-start sm:self-auto"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>{language === 'fa' ? 'افزودن سرور جدید' : 'Add Server Node'}</span>
        </button>
      </div>

      {/* Server Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {servers.map(server => (
          <GlassCard key={server.id} className="relative overflow-hidden flex flex-col justify-between">
            <div>
              {/* Header */}
              <div className="flex items-start justify-between gap-3 border-b border-white/5 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center text-white font-bold font-mono text-sm">
                    {server.countryCode}
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-white">{server.name}</h3>
                      <StatusBadge status={server.status} />
                    </div>
                    <span className="text-xs text-slate-400">
                      {server.city || server.country} • <span className="font-mono text-slate-300" dir="ltr">{server.ip}</span>
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleTest(server.id)}
                    disabled={testingId === server.id}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 transition-colors"
                    title={language === 'fa' ? 'بررسی وضعیت سرویس‌ها' : 'Check installed services'}
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${testingId === server.id ? 'animate-spin text-[#3BF282]' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => rebootServer(server.id)}
                    className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-amber-400 transition-colors"
                    title={language === 'fa' ? 'راه‌اندازی مجدد هسته سرویس' : 'Reboot Daemon'}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                  {server.role !== 'MAIN' && (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(server.id)}
                      className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-500 hover:text-red-400 transition-colors"
                      title={language === 'fa' ? 'خروج سرور از کلاستر' : 'Decommission Node'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Node Role & Hardware Meters */}
              <div className="grid grid-cols-3 gap-2 py-3 border-b border-white/5 text-xs">
                <div>
                  <span className="text-slate-500 block text-[10px]">
                    {language === 'fa' ? 'نقش سرور' : 'Node Role'}
                  </span>
                  <span className="font-bold text-white font-mono uppercase text-[11px] mt-0.5 block truncate" title={getNodeRoleLabel(server.role)}>
                    {getNodeRoleLabel(server.role)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">
                    {language === 'fa' ? 'پینگ / تاخیر' : 'Ping Latency'}
                  </span>
                  <span className="font-bold text-[#3BF282] font-mono text-[11px] mt-0.5 block" dir="ltr">
                    {server.latencyAvailable===false ? '—' : `${server.latencyMs} ms`}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block text-[10px]">
                    {language === 'fa' ? 'کاربران فعال' : 'Active Clients'}
                  </span>
                  <span className="font-bold text-sky-400 font-mono text-[11px] mt-0.5 block">
                    {server.activeClientsAvailable===false ? '—' : `${server.activeClients} ${language === 'fa' ? 'کاربر' : 'connected'}`}
                  </span>
                </div>
              </div>

              {/* CPU & RAM Bar */}
              <div className="py-3 space-y-2 text-xs">
                <div>
                  <div className="flex justify-between text-[11px] font-mono mb-1">
                    <span className="text-slate-400">{language === 'fa' ? 'مصرف پردازنده (CPU)' : 'CPU Usage'}</span>
                    <span className="text-white" dir="ltr">{server.cpuMetricsAvailable===false ? '—' : `${server.cpuUsage}%`}</span>
                  </div>
                  <div className="w-full h-1.5 bg-black/50 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[#3BF282] rounded-full transition-all duration-500"
                      style={{ width: `${server.cpuUsage}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-[11px] font-mono mb-1">
                    <span className="text-slate-400">{language === 'fa' ? 'مصرف حافظه (RAM)' : 'Memory (RAM)'}</span>
                    <span className="text-white" dir="ltr">{server.ramUsage}%</span>
                  </div>
                  <div className="w-full h-1.5 bg-black/50 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-sky-400 rounded-full transition-all duration-500"
                      style={{ width: `${server.ramUsage}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* Inbounds & Action */}
            <div className="pt-2 border-t border-white/5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-1.5">
                <Shield className="w-3.5 h-3.5 text-[#3BF282]" />
                <span className="text-slate-400 font-mono text-[11px]" dir="ltr">
                  SSH:{server.ssh?.port || 22} • {server.protocolsCount ?? 0} {language === 'fa' ? 'اینباند فعال' : 'Active Inbounds'}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setInspectServer(server)}
                className="text-[11px] text-[#3BF282] hover:underline font-semibold"
              >
                {language === 'fa' ? 'مشاهده تله‌متری و پورت‌ها ←' : 'Inspect Telemetry →'}
              </button>
            </div>
          </GlassCard>
        ))}
      </div>

      {/* Add Server Node Modal */}
      <Modal
        isOpen={isAddOpen}
        onClose={() => setIsAddOpen(false)}
        title={language === 'fa' ? 'افزودن و پیکربندی نود سرور جدید' : 'Provision New Cluster Node'}
        maxWidth="lg"
      >
        <form onSubmit={handleCreateServer} className="space-y-4 text-xs" dir={isRtl ? 'rtl' : 'ltr'}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'نام سرور' : 'Server Name'}
              </label>
              <input
                type="text"
                value={newServer.name}
                onChange={(e) => setNewServer({ ...newServer, name: e.target.value })}
                placeholder={language === 'fa' ? 'مثال: Germany-Frankfurt-02' : 'e.g. UK-London-02'}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                required
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'آدرس آی‌پی عمومی یا دامنه' : 'Public IP / Domain'}
              </label>
              <input
                type="text"
                value={newServer.ip}
                onChange={(e) => setNewServer({ ...newServer, ip: e.target.value })}
                placeholder="51.15.24.110"
                dir="ltr"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'موقعیت جغرافیایی' : 'Location'}
              </label>
              <input
                type="text"
                value={newServer.location}
                onChange={(e) => setNewServer({ ...newServer, location: e.target.value })}
                placeholder={language === 'fa' ? 'فرانکفورت، آلمان' : 'London, UK'}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white focus:border-[#3BF282] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'کد کشور (ISO)' : 'Country ISO'}
              </label>
              <input
                type="text"
                value={newServer.countryCode}
                onChange={(e) => setNewServer({ ...newServer, countryCode: e.target.value.toUpperCase() })}
                placeholder="DE"
                maxLength={2}
                dir="ltr"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'نقش نود در کلاستر' : 'Role'}
              </label>
              <select
                value={newServer.role}
                onChange={(e) => setNewServer({ ...newServer, role: e.target.value as any })}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white focus:border-[#3BF282] focus:outline-none"
              >
                <option value="multi-location">{language === 'fa' ? 'نود خروجی کلاستر (Multi-Location Exit)' : 'Multi-Location Exit'}</option>
                <option value="tunnel-relay">{language === 'fa' ? 'سرور رله تانل (Tunnel Relay Node)' : 'Tunnel Relay Node'}</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'نام کاربری SSH' : 'SSH User'}
              </label>
              <input
                type="text"
                value={newServer.sshUsername}
                onChange={(e) => setNewServer({ ...newServer, sshUsername: e.target.value })}
                dir="ltr"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'پورت مدیریتی SSH' : 'SSH Port'}
              </label>
              <input
                type="number"
                value={newServer.sshPort}
                onChange={(e) => setNewServer({ ...newServer, sshPort: parseInt(e.target.value) || 22 })}
                dir="ltr"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-300 mb-1">
                {language === 'fa' ? 'کلمه عبور SSH' : 'SSH Password'}
              </label>
              <input
                type="password"
                value={newServer.sshPassword}
                onChange={(e) => setNewServer({ ...newServer, sshPassword: e.target.value })}
                dir="ltr"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={() => setIsAddOpen(false)}
              className="px-3 py-2 rounded-lg bg-white/5 text-slate-300 hover:bg-white/10"
            >
              {language === 'fa' ? 'انصراف' : 'Cancel'}
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-[#3BF282] text-slate-950 font-bold hover:bg-[#32ce6f]"
            >
              {language === 'fa' ? 'افزودن و راه‌اندازی سرور' : 'Provision Node'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Inspect Node Telemetry Modal */}
      {inspectServer && (
        <Modal
          isOpen={true}
          onClose={() => setInspectServer(null)}
          title={language === 'fa' ? `اطلاعات و تله‌متری سرور: ${inspectServer.name}` : `Node Telemetry: ${inspectServer.name}`}
          maxWidth="lg"
        >
          <div className="space-y-4 text-xs" dir={isRtl ? 'rtl' : 'ltr'}>
            <div className="grid grid-cols-2 gap-3 p-3 bg-black/40 rounded-lg border border-white/5 font-mono">
              <div>{language === 'fa' ? 'آی‌پی عمومی:' : 'Public IP:'} <strong className="text-white" dir="ltr">{inspectServer.ip}</strong></div>
              <div>{language === 'fa' ? 'پورت SSH:' : 'SSH Port:'} <strong className="text-white" dir="ltr">{inspectServer.ssh?.port || 22}</strong></div>
              <div>{language === 'fa' ? 'کرنل لینوکس:' : 'Kernel:'} <strong className="text-white" dir="ltr">{inspectServer.kernelVersion || '—'}</strong></div>
              <div>{language === 'fa' ? 'وضعیت هسته Xray:' : 'Xray Daemon:'} <strong className="text-[#3BF282]">{inspectServer.serviceHealth?.['sorna-xray']===undefined ? '—' : inspectServer.serviceHealth['sorna-xray'] ? (language==='fa'?'فعال':'Active') : (language==='fa'?'غیرفعال':'Inactive')}</strong></div>
            </div>

            <div>
              <span className="font-bold text-slate-300 block mb-1">
                {language === 'fa' ? 'پورت‌ها و اینباندهای فعال شنود:' : 'Active Bound Inbounds:'}
              </span>
              <div className="space-y-1">
                {(inspectServer.inboundListeners || []).map(p => (
                  <div key={p.protocol} className="p-2 rounded bg-white/5 border border-white/5 font-mono text-[11px] flex justify-between">
                    <span className="text-white" dir="ltr">{p.protocol} ({p.transport}:{p.port})</span>
                    <span className={p.listening?'text-[#3BF282]':'text-slate-400'}>{p.listening ? 'LISTENING' : 'INACTIVE'}</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setInspectServer(null)}
                className="px-4 py-2 rounded-xl bg-white/10 text-white font-semibold text-xs"
              >
                {language === 'fa' ? 'بستن پنجره' : 'Close'}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* Delete Confirmation */}
      <ConfirmDialog
        isOpen={!!confirmDeleteId}
        onClose={() => setConfirmDeleteId(null)}
        onConfirm={async () => {
          if (confirmDeleteId) await removeServer(confirmDeleteId);
        }}
        title={language === 'fa' ? 'خروج سرور از کلاستر' : 'Decommission Server Node'}
        message={language === 'fa' 
          ? 'آیا درخواست خارج کردن این سرور از کلاستر ارسال شود؟'
          : 'Send a request to remove this node from the cluster?'}
        confirmLabel={language === 'fa' ? 'حذف و خروج سرور' : 'Remove Node'}
        isDestructive={true}
      />
    </div>
  );
};
