import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { MetricCard } from '../common/MetricCard';
import { StatusBadge } from '../common/StatusBadge';
import { NetworkMap } from '../common/NetworkMap';
import { TrafficChart } from '../common/TrafficChart';
import { TunnelTopology } from '../common/TunnelTopology';
import { AtmosphericMountainCard, ServerCubeVisual } from '../common/Infrastructure3D';
import { QrModal } from '../common/QrModal';
import { ExpiryCountdownBadge } from '../common/ExpiryCountdown';
import {liveServerDetected} from '../../services/liveMode';
import { 
  Users, 
  Server, 
  Activity, 
  Zap, 
  RefreshCw,
  Plus,
  QrCode,
  Shield,
  Layers,
  TrendingUp,
  Cpu,
  HardDrive,
  Clock,
  ChevronRight,
  ArrowUpRight,
  ArrowDownRight,
  Lock,
  MoreVertical,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';

export const DashboardScreen: React.FC = () => {
  const live=liveServerDetected();
  const { 
    servers, 
    clients, 
    tunnels, 
    trafficHistory,
    certificates,
    reloadDomainData,
    setToast,
    setWindowsScreen,
    setWebScreen,
    experience,
    language,
    t,
    isRtl
  } = useApp();

  const [refreshing, setRefreshing] = useState(false);
  const [selectedClientQr, setSelectedClientQr] = useState<any | null>(null);
  const [timeRange, setTimeRange] = useState('24h');

  const activeClients = clients.filter(c => c.status === 'ACTIVE').length;
  const totalBandwidthUsed = clients.reduce((acc, c) => acc + c.trafficUsedGb, 0);
  const validCertificates=certificates.filter(c=>c.status==='Healthy').length;
  const expiringCertificates=certificates.filter(c=>c.status==='Expiring').length;
  const recentClients=[...clients].sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt)).slice(0,3);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await reloadDomainData();
      setToast(isRtl ? 'شاخص‌های شبکه با سرورهای کلاستر همگام‌سازی شد' : 'Network metrics synchronized with server cluster');
    }catch(error){setToast(String(error));}
    finally{setRefreshing(false);}
  };

  const navigateTo = (screen: any) => {
    if (experience === 'windows-app') {
      setWindowsScreen(screen);
    } else {
      setWebScreen(screen);
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Top Title & Metadata Bar matching Reference Image */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-white/[0.06] pb-4">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight font-sans">
              {isRtl ? 'داشبورد مدیریت' : 'Dashboard'}
            </h1>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 shadow-[0_0_12px_rgba(59,242,130,0.2)]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] animate-ping" />
              <span>{isRtl ? 'سیستم آنلاین' : 'System Online'}</span>
            </span>
          </div>
          <p className="text-xs sm:text-sm text-slate-400 mt-0.5 font-sans">
            {isRtl ? 'نمای کلی وضعیت زیرساخت شبکه و سرورهای کلاستر' : 'Overview of your VPN infrastructure'}
          </p>
        </div>

        <div className="flex items-center flex-wrap gap-2.5">
          {/* Timestamp Badge */}
          <div className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#090E12] border border-white/[0.08] text-xs text-slate-400 font-mono">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span>{new Date().toLocaleString()}</span>
          </div>

          {/* Timeframe selector dropdown */}
          <select
            value={timeRange}
            onChange={(e) => setTimeRange(e.target.value)}
            className="bg-[#090E12] border border-white/[0.1] text-xs text-slate-200 rounded-xl px-3 py-1.5 focus:outline-none focus:border-[#3BF282]/60 cursor-pointer font-medium"
          >
            <option value="24h">{isRtl ? '۲۴ ساعت گذشته' : 'Last 24 hours'}</option>
            <option value="7d">{isRtl ? '۷ روز گذشته' : 'Last 7 days'}</option>
            <option value="30d">{isRtl ? '۳۰ روز گذشته' : 'Last 30 days'}</option>
          </select>

          {/* Quick sync & add client buttons */}
          <button
            type="button"
            onClick={handleRefresh}
            disabled={refreshing}
            className="p-2 rounded-xl btn-secondary text-xs font-bold transition-all"
            title={t('dash.syncCluster')}
          >
            <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin text-[#3BF282]' : 'text-slate-400'}`} />
          </button>

          <button
            type="button"
            onClick={() => navigateTo('clients')}
            className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl btn-primary text-xs font-bold transition-all"
          >
            <Plus className="w-4 h-4 stroke-[3]" />
            <span>{isRtl ? 'کاربر جدید' : '+ Client'}</span>
          </button>
        </div>
      </div>

      {/* Futuristic Live Telemetry Stream Ticker */}
      <div className="relative overflow-hidden rounded-xl border border-white/[0.08] bg-[#080C0F]/90 p-2.5 shadow-inner">
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 text-[10px] font-mono font-bold shrink-0">
            <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] animate-ping" />
            <span>{live?'TELEMETRY UNAVAILABLE':'DEMO TELEMETRY'}</span>
          </div>

          <div className="overflow-hidden relative w-full mask-linear-fade">
            <div className="animate-ticker text-xs font-mono flex items-center gap-8 text-slate-300">
              {live ? <span>{isRtl ? 'رویدادهای زنده اتصال هنوز در دسترس نیستند' : 'Live connection events are not available'}</span> : <>
              <span className="flex items-center gap-2">
                <span className="text-[#3BF282]">⚡ [VLESS-Reality]</span> Handshake OK (12ms) • Tehran Relay &rarr; Frankfurt Core
              </span>
              <span className="flex items-center gap-2">
                <span className="text-sky-400">🛡️ [TLS 1.3]</span> 0-RTT Session Resumed • 0 packet drops
              </span>
              <span className="flex items-center gap-2">
                <span className="text-amber-400">🔄 [Reverse Bridge]</span> Active • Throughput: 142.6 Mbps
              </span>
              <span className="flex items-center gap-2">
                <span className="text-purple-400">🌐 [WireGuard Tunnel]</span> Frankfurt &rarr; US Ashburn Active
              </span>
              <span className="flex items-center gap-2">
                <span className="text-[#3BF282]">⚡ [VLESS-Reality]</span> Handshake OK (12ms) • Tehran Relay &rarr; Frankfurt Core
              </span>
              <span className="flex items-center gap-2">
                <span className="text-sky-400">🛡️ [TLS 1.3]</span> 0-RTT Session Resumed • 0 packet drops
              </span>
              <span className="flex items-center gap-2">
                <span className="text-amber-400">🔄 [Reverse Bridge]</span> Active • Throughput: 142.6 Mbps
              </span>
              </>}
            </div>
          </div>
        </div>
      </div>

      {/* 4 KPI Metric Cards matching Reference Image */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* 1. Servers */}
        <div className="p-4 rounded-2xl bg-[#0A0F13] border border-white/[0.08] hover:border-[#3BF282]/40 transition-all shadow-lg flex flex-col justify-between cyber-card group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">{isRtl ? 'سرورها' : 'Servers'}</span>
            <div className="w-8 h-8 rounded-xl bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Server className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-white font-mono flex items-center justify-between">
              <span>{servers.length}</span>
              <div className="flex items-end gap-0.5 h-4">
                <span className="w-1 bg-[#3BF282] rounded-full animate-eq-1" />
                <span className="w-1 bg-[#3BF282] rounded-full animate-eq-2" />
                <span className="w-1 bg-[#3BF282] rounded-full animate-eq-3" />
              </div>
            </div>
            <div className="text-xs text-slate-400 mt-1 flex items-center gap-1.5">
              <span className="text-[#3BF282] font-semibold">{servers.filter(s => ['online','healthy'].includes(s.status)).length} {isRtl ? 'آنلاین' : 'online'}</span>
              <span>•</span>
              <span className="text-amber-400">{servers.filter(s => !['online','healthy'].includes(s.status)).length} {isRtl ? 'آماده‌باش' : 'standby'}</span>
            </div>
          </div>
        </div>

        {/* 2. Total Clients */}
        <div className="p-4 rounded-2xl bg-[#0A0F13] border border-white/[0.08] hover:border-[#3BF282]/40 transition-all shadow-lg flex flex-col justify-between cyber-card group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">{isRtl ? 'کل کاربران' : 'Total Clients'}</span>
            <div className="w-8 h-8 rounded-xl bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-white font-mono">{clients.length}</div>
            <div className="text-xs text-[#3BF282] mt-1 font-semibold flex items-center gap-1" dir="ltr">
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{live?'—':'+12%'} {isRtl ? 'نسبت به دیروز' : 'from yesterday'}</span>
            </div>
          </div>
        </div>

        {/* 3. Active Tunnels */}
        <div className="p-4 rounded-2xl bg-[#0A0F13] border border-white/[0.08] hover:border-[#3BF282]/40 transition-all shadow-lg flex flex-col justify-between cyber-card group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">{isRtl ? 'تانل‌های فعال' : 'Active Tunnels'}</span>
            <div className="w-8 h-8 rounded-xl bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Zap className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-white font-mono">{tunnels.length}</div>
            <div className="text-xs text-[#3BF282] mt-1 font-semibold flex items-center gap-1" dir="ltr">
              <ArrowUpRight className="w-3.5 h-3.5" />
              <span>{live?'—':'+8%'}</span>
            </div>
          </div>
        </div>

        {/* 4. Total Traffic */}
        <div className="p-4 rounded-2xl bg-[#0A0F13] border border-white/[0.08] hover:border-amber-500/40 transition-all shadow-lg flex flex-col justify-between cyber-card group">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-400">{isRtl ? 'کل ترافیک مصرفی' : 'Total Traffic'}</span>
            <div className="w-8 h-8 rounded-xl bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center justify-center group-hover:scale-110 transition-transform">
              <Activity className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-2">
            <div className="text-2xl font-black text-white font-mono">{live?'—':totalBandwidthUsed.toFixed(1)+' GB'}</div>
            <div className="text-xs text-amber-400 mt-1 font-semibold flex items-center gap-1" dir="ltr">
              <ArrowDownRight className="w-3.5 h-3.5" />
              <span>{live?'—':'+18%'}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Center Section: Traffic Overview & Server Health */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Traffic Overview Chart (8 cols) */}
        <div className="lg:col-span-8 bg-[#0A0F13] border border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col justify-between relative overflow-hidden cyber-card">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-3 border-b border-white/[0.06] pb-3 relative z-10">
            <div>
              <h3 className="text-sm font-bold text-white tracking-tight">
                {isRtl ? 'نمای کلی ترافیک مصرفی' : 'Traffic Overview'}
              </h3>
              <div className="flex items-center gap-4 mt-1 text-xs">
                {/* Download with Live Equalizer */}
                <span className="flex items-center gap-2 text-sky-400 font-mono">
                  <div className="flex items-end gap-0.5 h-3 w-3">
                    <span className="w-0.5 bg-sky-400 rounded-full animate-eq-1" />
                    <span className="w-0.5 bg-sky-400 rounded-full animate-eq-2" />
                    <span className="w-0.5 bg-sky-400 rounded-full animate-eq-3" />
                  </div>
                  ↓ {isRtl ? 'دانلود:' : 'Download'} {live?'—':'182.4 GB'}
                </span>

                {/* Upload with Live Equalizer */}
                <span className="flex items-center gap-2 text-amber-400 font-mono">
                  <div className="flex items-end gap-0.5 h-3 w-3">
                    <span className="w-0.5 bg-amber-400 rounded-full animate-eq-3" />
                    <span className="w-0.5 bg-amber-400 rounded-full animate-eq-4" />
                    <span className="w-0.5 bg-amber-400 rounded-full animate-eq-1" />
                  </div>
                  ↑ {isRtl ? 'آپلود:' : 'Upload'} {live?'—':'101.9 GB'}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[#3BF282] animate-ping" />
              <span className="text-xs text-slate-400 font-mono px-2.5 py-1 rounded-lg bg-white/5 border border-white/[0.06]">
                {isRtl ? '۲۴ ساعت گذشته' : 'Last 24 hours'}
              </span>
            </div>
          </div>

          {/* Traffic Wave SVG Chart */}
          <div className="relative w-full h-44 sm:h-52 pt-2">
            {/* Subtle Laser Scanline sweeping across the chart */}
            <div className="absolute inset-y-0 w-1 bg-gradient-to-b from-transparent via-[#3BF282]/40 to-transparent animate-laser-h pointer-events-none z-10" />

            <svg viewBox="0 0 500 160" className="w-full h-full overflow-visible" preserveAspectRatio="none">
              <defs>
                <linearGradient id="downloadGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#38BDF8" stopOpacity="0.45" />
                  <stop offset="100%" stopColor="#38BDF8" stopOpacity="0.0" />
                </linearGradient>
                <linearGradient id="uploadGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.4" />
                  <stop offset="100%" stopColor="#F59E0B" stopOpacity="0.0" />
                </linearGradient>
              </defs>

              {/* Grid Lines */}
              <line x1="0" y1="30" x2="500" y2="30" stroke="#1A242C" strokeWidth="0.8" strokeDasharray="3 3" />
              <line x1="0" y1="70" x2="500" y2="70" stroke="#1A242C" strokeWidth="0.8" strokeDasharray="3 3" />
              <line x1="0" y1="110" x2="500" y2="110" stroke="#1A242C" strokeWidth="0.8" strokeDasharray="3 3" />
              <line x1="0" y1="150" x2="500" y2="150" stroke="#1A242C" strokeWidth="1" />

              {live ? <text x="250" y="80" textAnchor="middle" fill="#94A3B8" fontSize="12">{isRtl?'تاریخچه ترافیک در دسترس نیست':'Traffic history unavailable'}</text> : <>
              {/* Download Wave (Blue/Cyan) */}
              <path
                d="M 0 120 Q 80 50, 160 95 T 320 60 T 420 85 T 500 40 L 500 150 L 0 150 Z"
                fill="url(#downloadGrad)"
              />
              <path
                d="M 0 120 Q 80 50, 160 95 T 320 60 T 420 85 T 500 40"
                fill="none"
                stroke="#38BDF8"
                strokeWidth="2.5"
                strokeLinecap="round"
              />

              {/* Upload Wave (Orange/Amber) */}
              <path
                d="M 0 135 Q 70 95, 150 115 T 310 90 T 410 105 T 500 80 L 500 150 L 0 150 Z"
                fill="url(#uploadGrad)"
              />
              <path
                d="M 0 135 Q 70 95, 150 115 T 310 90 T 410 105 T 500 80"
                fill="none"
                stroke="#F59E0B"
                strokeWidth="2"
                strokeLinecap="round"
              />
              </>}
            </svg>

            {/* Time labels below chart */}
            <div className="flex items-center justify-between text-[10px] text-slate-500 font-mono mt-2" dir="ltr">
              <span>00:00</span>
              <span>04:00</span>
              <span>08:00</span>
              <span>12:00</span>
              <span>16:00</span>
              <span>20:00</span>
            </div>
          </div>
        </div>

        {/* Server Health Card (4 cols) matching Reference */}
        <div className="lg:col-span-4 bg-[#0A0F13] border border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col justify-between cyber-card">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
            <h3 className="text-sm font-bold text-white">
              {isRtl ? 'وضعیت سلامت سرورها' : 'Server Health'}
            </h3>
            <button
              onClick={() => navigateTo('servers')}
              className="text-xs text-[#3BF282] hover:underline font-bold"
            >
              {isRtl ? 'مشاهده همه ←' : 'View All →'}
            </button>
          </div>

          <div className="space-y-3.5 my-3 divide-y divide-white/[0.05]">
            {live ? servers.map(server=>(
              <div key={server.id} className="pt-2 flex items-center justify-between text-xs hover:bg-white/[0.02] p-1 rounded-lg transition-colors">
                <div><div className="font-bold text-white">{server.name}</div><span className="text-[11px] text-slate-400 font-mono">{server.status}</span></div>
                <div className="text-right font-mono text-[11px] text-slate-400" dir="ltr">CPU {server.cpuMetricsAvailable===true?server.cpuUsage+'%':'—'} • RAM {Number.isFinite(server.ramUsage)?server.ramUsage+'%':'—'}</div>
              </div>
            )) : <>
            {/* Server 1: Tehran-1 */}
            <div className="pt-2 flex items-center justify-between text-xs hover:bg-white/[0.02] p-1 rounded-lg transition-colors">
              <div>
                <div className="font-bold text-white flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#3BF282] animate-pulse" />
                  <span>Tehran-1</span>
                </div>
                <span className="text-[11px] text-[#3BF282] font-mono">Healthy</span>
              </div>
              <div className="text-right font-mono text-[11px] text-slate-400 space-y-0.5" dir="ltr">
                <div className="text-slate-300">CPU 12% • RAM 48%</div>
                <div className="text-[#3BF282] font-bold">12ms</div>
              </div>
            </div>

            {/* Server 2: Frankfurt */}
            <div className="pt-2 flex items-center justify-between text-xs hover:bg-white/[0.02] p-1 rounded-lg transition-colors">
              <div>
                <div className="font-bold text-white flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-[#3BF282] animate-pulse" />
                  <span>Frankfurt</span>
                </div>
                <span className="text-[11px] text-[#3BF282] font-mono">Healthy</span>
              </div>
              <div className="text-right font-mono text-[11px] text-slate-400 space-y-0.5" dir="ltr">
                <div className="text-slate-300">CPU 18% • RAM 52%</div>
                <div className="text-[#3BF282] font-bold">88ms</div>
              </div>
            </div>

            {/* Server 3: Istanbul */}
            <div className="pt-2 flex items-center justify-between text-xs hover:bg-white/[0.02] p-1 rounded-lg transition-colors">
              <div>
                <div className="font-bold text-white flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-amber-400 animate-ping" />
                  <span>Istanbul</span>
                </div>
                <span className="text-[11px] text-amber-400 font-mono">Standby</span>
              </div>
              <div className="text-right font-mono text-[11px] text-slate-400 space-y-0.5" dir="ltr">
                <div className="text-slate-300">CPU 6% • RAM 32%</div>
                <div className="text-amber-400 font-bold">102ms</div>
              </div>
            </div>
            </>}
          </div>

          <div className="pt-2 border-t border-white/[0.06] flex items-center justify-between text-[11px] text-slate-400">
            <span>{isRtl ? 'میانگین پینگ کلاستر:' : 'Avg Cluster Latency:'}</span>
            <span className="text-[#3BF282] font-mono font-bold" dir="ltr">{live?'—':'28 ms'}</span>
          </div>
        </div>
      </div>

      {/* Bottom 3-Card Row matching Reference Image */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {/* 1. Certificates Card */}
        <div className="bg-[#0A0F13] border border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-lg bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 flex items-center justify-center">
                <Shield className="w-4 h-4" />
              </div>
              <h3 className="text-sm font-bold text-white">
                {isRtl ? 'گواهی‌های امنیتی SSL/TLS' : 'Certificates'}
              </h3>
            </div>
            <span className="text-lg font-black text-white font-mono">{live?certificates.length:3}</span>
          </div>

          <div className="my-3 space-y-2">
            <div className="text-xs text-slate-400">
              <span className="text-[#3BF282] font-bold">{live?validCertificates:2} valid</span> • <span className="text-amber-400 font-bold">{live?expiringCertificates:1} expiring</span>
            </div>

            {/* Warning Pill */}
            <div className="p-2 rounded-xl bg-amber-500/10 border border-amber-500/25 flex items-center gap-2 text-[11px] text-amber-300">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
              <span>{live?(isRtl?`${expiringCertificates} گواهی نزدیک انقضا`:`${expiringCertificates} certificates expiring`):(isRtl ? '۱ گواهی در ۱۲ روز آینده منقضی می‌شود' : '1 certificate expires in 12 days')}</span>
            </div>
          </div>

          <button
            onClick={() => navigateTo('certificates')}
            className="text-xs text-[#3BF282] hover:underline font-bold flex items-center gap-1 justify-end pt-2 border-t border-white/[0.06]"
          >
            <span>{isRtl ? 'مدیریت گواهی‌ها ←' : 'Manage →'}</span>
          </button>
        </div>

        {/* 2. Recent Clients Card */}
        <div className="bg-[#0A0F13] border border-white/[0.08] rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col justify-between">
          <div className="flex items-center justify-between border-b border-white/[0.06] pb-3">
            <h3 className="text-sm font-bold text-white">
              {isRtl ? 'کاربران اخیر' : 'Recent Clients'}
            </h3>
            <button
              onClick={() => navigateTo('clients')}
              className="text-xs text-[#3BF282] hover:underline font-bold"
            >
              {isRtl ? 'مشاهده همه ←' : 'View All →'}
            </button>
          </div>

          <div className="space-y-2.5 my-2">
            {live ? recentClients.map(client=>(
              <div key={client.id} className="flex items-center justify-between text-xs">
                <span className="font-semibold text-white">{client.name}</span>
                <span className="text-slate-400 font-mono text-[11px]">{client.status}</span>
              </div>
            )) : <>
            {/* User 1: Mohamad */}
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center font-bold text-[10px]">
                  M
                </div>
                <span className="font-semibold text-white">mohamad</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className="text-slate-400">2 min ago</span>
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-slate-300 text-[10px]">IR</span>
              </div>
            </div>

            {/* User 2: Sara */}
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-purple-500/20 border border-purple-500/40 text-purple-400 flex items-center justify-center font-bold text-[10px]">
                  S
                </div>
                <span className="font-semibold text-white">sara</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className="text-slate-400">14 min ago</span>
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-slate-300 text-[10px]">DE</span>
              </div>
            </div>

            {/* User 3: Reza */}
            <div className="flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <div className="w-6 h-6 rounded-full bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center font-bold text-[10px]">
                  R
                </div>
                <span className="font-semibold text-white">reza</span>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px]">
                <span className="text-slate-400">1 hour ago</span>
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-slate-300 text-[10px]">TR</span>
              </div>
            </div>
            </>}
          </div>

          <div className="pt-2 border-t border-white/[0.06] text-right">
            <span className="text-[11px] text-slate-500">{clients.length} {isRtl ? 'کاربر ثبت‌شده در سیستم' : 'clients provisioned'}</span>
          </div>
        </div>

        {/* 3. Atmospheric Mountain Quote Card */}
        <AtmosphericMountainCard 
          onActionClick={() => navigateTo('servers')}
          quoteEn="Secure today. A more open tomorrow."
          quoteFa="امن‌تر امروز، دنیای بازتر فردا."
        />
      </div>

      {/* Global Interactive Vector Mesh Map */}
      <div className="mt-6">
        <NetworkMap servers={servers} />
      </div>

      {/* Active Tunnels Topology */}
      <div>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-xs font-black uppercase tracking-wider text-slate-400 flex items-center gap-2 font-mono">
            <Zap className="w-4 h-4 text-amber-400" />
            <span>{t('dash.topology')}</span>
          </h3>
          <button
            type="button"
            onClick={() => navigateTo('tunnels')}
            className="text-xs text-[#3BF282] hover:underline font-bold"
          >
            {isRtl ? 'مدیریت و پیکربندی تانل‌ها ←' : 'Configure Tunnels & Relays →'}
          </button>
        </div>

        <TunnelTopology tunnels={tunnels} />
      </div>

      {/* QR Code Modal for Selected Client */}
      {selectedClientQr && (
        <QrModal
          isOpen={true}
          onClose={() => setSelectedClientQr(null)}
          title={isRtl ? `پروفایل اتصال: ${selectedClientQr.name}` : `Connection Profile: ${selectedClientQr.name}`}
          uri={selectedClientQr.subscriptionUrl}
          protocols={selectedClientQr.protocols}
          clientName={selectedClientQr.name}
        />
      )}
    </div>
  );
};
