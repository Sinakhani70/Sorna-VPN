import React, { useState } from 'react';
import { useApp, WindowsScreenId } from '../../context/AppContext';
import { 
  LayoutDashboard, 
  Server, 
  Users, 
  Shield, 
  Link2, 
  GitFork, 
  Globe2, 
  Zap, 
  Activity, 
  Lock, 
  FileText, 
  Settings, 
  HelpCircle,
  Search,
  Power,
  Minus,
  Square,
  X,
  Sparkles,
  Layers
} from 'lucide-react';

interface WindowsAppShellProps {
  children: React.ReactNode;
}

export const WindowsAppShell: React.FC<WindowsAppShellProps> = ({ children }) => {
  const { 
    windowsScreen, 
    setWindowsScreen, 
    servers, 
    clients, 
    tunnels, 
    vpnConnected, 
    setVpnConnected,
    mode,
    setMode,
    t,
    isRtl
  } = useApp();

  const [searchQuery, setSearchQuery] = useState('');

  const allNavigationItems: Array<{
    id: WindowsScreenId;
    translationKey: string;
    icon: React.ReactNode;
    badge?: string | number;
    simpleAllowed: boolean;
  }> = [
    { id: 'dashboard', translationKey: 'nav.dashboard', icon: <LayoutDashboard className="w-4 h-4" />, simpleAllowed: true },
    { id: 'clients', translationKey: 'nav.clients', icon: <Users className="w-4 h-4" />, badge: clients.length, simpleAllowed: true },
    { id: 'servers', translationKey: 'nav.servers', icon: <Server className="w-4 h-4" />, badge: servers.length, simpleAllowed: true },
    { id: 'tunnels', translationKey: 'nav.tunnels', icon: <Zap className="w-4 h-4" />, badge: tunnels.length, simpleAllowed: true },
    { id: 'protocols', translationKey: 'nav.protocols', icon: <Shield className="w-4 h-4" />, simpleAllowed: false },
    { id: 'subscription', translationKey: 'nav.subscription', icon: <Link2 className="w-4 h-4" />, simpleAllowed: false },
    { id: 'routes', translationKey: 'nav.routes', icon: <GitFork className="w-4 h-4" />, simpleAllowed: false },
    { id: 'country-routing', translationKey: 'nav.countryRouting', icon: <Globe2 className="w-4 h-4" />, simpleAllowed: true },
    { id: 'traffic', translationKey: 'nav.traffic', icon: <Activity className="w-4 h-4" />, simpleAllowed: false },
    { id: 'certificates', translationKey: 'nav.certificates', icon: <Lock className="w-4 h-4" />, simpleAllowed: false },
    { id: 'logs', translationKey: 'nav.logs', icon: <FileText className="w-4 h-4" />, simpleAllowed: false },
    { id: 'settings', translationKey: 'nav.settings', icon: <Settings className="w-4 h-4" />, simpleAllowed: true },
    { id: 'help', translationKey: 'nav.help', icon: <HelpCircle className="w-4 h-4" />, simpleAllowed: true }
  ];

  const visibleNavItems = allNavigationItems.filter(item => {
    if (mode === 'simple' && !item.simpleAllowed) return false;
    return true;
  });

  return (
    <div className="min-h-[calc(100vh-45px)] bg-[#080C0F] text-slate-200 flex flex-col font-sans select-none">
      {/* Windows Window Titlebar */}
      <div className="h-10 bg-[#090D10]/95 border-b border-white/[0.08] flex items-center justify-between px-3 text-xs" dir="ltr">
        {/* Left: Window Brand */}
        <div className="flex items-center gap-2.5">
          <div className="w-5 h-5 rounded-lg bg-[#3BF282]/20 border border-[#3BF282]/40 flex items-center justify-center text-[#3BF282] font-black text-[11px] shadow-[0_0_10px_rgba(59,242,130,0.2)]">
            S
          </div>
          <span className="font-bold text-white tracking-tight text-xs">
            {isRtl ? 'مرکز مدیریت سورنا VPN — نسخه دسکتاپ' : 'Sorna VPN Control Center — Windows Client'}
          </span>
          <span className="text-[10px] text-slate-500 font-mono hidden sm:inline px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/[0.06]">
            {window.sornaDesktop?'Windows App':'UI Preview'}
          </span>
        </div>

        {/* Center: Quick Connection State Pill */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setMode(mode === 'simple' ? 'advanced' : 'simple')}
            className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-semibold bg-white/5 hover:bg-white/10 text-slate-300 border border-white/10 transition-colors"
          >
            {mode === 'simple' ? <Sparkles className="w-3.5 h-3.5 text-amber-400" /> : <Layers className="w-3.5 h-3.5 text-sky-400" />}
            <span>{mode === 'simple' ? 'Simple' : 'Advanced'}</span>
          </button>

          <button
            onClick={() => setVpnConnected(!vpnConnected)}
            className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border transition-all ${
              vpnConnected
                ? 'bg-[#3BF282]/20 text-[#3BF282] border-[#3BF282]/40 shadow-[0_0_15px_-3px_rgba(59,242,130,0.3)] hover:bg-[#3BF282]/30'
                : 'bg-slate-800/80 text-slate-400 border-white/10 hover:text-white'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{vpnConnected ? (isRtl ? 'تانل فعال است' : 'Tunnel Active') : (isRtl ? 'قطع ارتباط' : 'Disconnected')}</span>
          </button>
        </div>

        {/* Right: Window Controls (Minimize, Maximize, Close) */}
        <div className="flex items-center gap-1 text-slate-400">
          <button className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center transition-colors">
            <Minus className="w-3.5 h-3.5" />
          </button>
          <button className="w-7 h-7 rounded-lg hover:bg-white/10 flex items-center justify-center transition-colors">
            <Square className="w-3 h-3" />
          </button>
          <button className="w-7 h-7 rounded-lg hover:bg-red-500 hover:text-white flex items-center justify-center transition-colors">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Main Body with Sidebar and Content Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Windows Sidebar */}
        <aside className={`w-64 bg-[#0A0E12]/95 backdrop-blur-2xl flex flex-col justify-between shrink-0 ${
          isRtl ? 'border-l border-white/[0.08]' : 'border-r border-white/[0.08]'
        }`}>
          <div className="p-3.5 space-y-3">
            {/* Quick Search inside client */}
            <div className="relative">
              <Search className={`w-3.5 h-3.5 absolute top-2.5 text-slate-500 ${isRtl ? 'right-3' : 'left-3'}`} />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t('common.search')}
                className={`w-full py-1.5 rounded-xl bg-[#06090B]/90 border border-white/[0.09] text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-[#3BF282]/50 ${
                  isRtl ? 'pr-8 pl-3 text-right' : 'pl-8 pr-3 text-left'
                }`}
              />
            </div>

            {/* Nav Menu */}
            <nav className="space-y-1 max-h-[calc(100vh-210px)] overflow-y-auto pr-1">
              {visibleNavItems
                .filter(item => t(item.translationKey).toLowerCase().includes(searchQuery.toLowerCase()))
                .map((item) => {
                  const isActive = windowsScreen === item.id;
                  const label = t(item.translationKey);
                  return (
                    <button
                      key={item.id}
                      id={`win-nav-${item.id}`}
                      onClick={() => setWindowsScreen(item.id)}
                      className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs font-semibold transition-all ${
                        isActive
                          ? 'bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/25 shadow-[0_0_15px_-2px_rgba(59,242,130,0.15)]'
                          : 'text-slate-400 hover:text-slate-200 hover:bg-white/[0.04] border border-transparent'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className={isActive ? 'text-[#3BF282]' : 'text-slate-500'}>
                          {item.icon}
                        </span>
                        <span className="tracking-tight">{label}</span>
                      </div>

                      {item.badge !== undefined && (
                        <span
                          className={`text-[10px] px-2 py-0.5 rounded-full font-mono font-bold ${
                            isActive
                              ? 'bg-[#3BF282]/25 text-[#3BF282]'
                              : 'bg-white/[0.06] text-slate-400'
                          }`}
                        >
                          {item.badge}
                        </span>
                      )}
                    </button>
                  );
                })}
            </nav>
          </div>

          {/* Windows Status Bar with Pulsing Dot */}
          <div className="p-3.5 border-t border-white/[0.08] bg-[#070A0D]/90">
            <div className="p-3 rounded-xl bg-[#0D1418] border border-white/[0.06] flex items-center justify-between font-mono">
              <span className="flex items-center gap-2">
                <span className={`w-2.5 h-2.5 rounded-full ${vpnConnected ? 'bg-[#3BF282] animate-ping' : 'bg-slate-500'}`} />
                <span className="text-xs font-bold text-white">{vpnConnected ? 'ONLINE' : 'STANDBY'}</span>
              </span>
              <span className="text-slate-500 text-[11px]" dir="ltr">v2.4.1-rc</span>
            </div>
          </div>
        </aside>

        {/* Content Viewport */}
        <main className="flex-1 overflow-y-auto bg-ambient-dark p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
