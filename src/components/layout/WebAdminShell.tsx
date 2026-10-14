import React, { useEffect, useState } from 'react';
import { useApp, WebScreenId } from '../../context/AppContext';
import { isLiveServer } from '../../services/liveMode';
import { desktopBridge } from '../../services/desktopProvisioning';
import { 
  LayoutDashboard, 
  Server, 
  Users, 
  Globe, 
  Zap, 
  Shield, 
  Link2, 
  GitFork, 
  Globe2, 
  Activity, 
  Lock, 
  FileText, 
  Settings, 
  HelpCircle,
  Bell,
  Search,
  LogOut,
  User,
  Menu,
  X,
  Sparkles,
  Layers,
  Clock
} from 'lucide-react';

interface WebAdminShellProps {
  children: React.ReactNode;
}

export const WebAdminShell: React.FC<WebAdminShellProps> = ({ children }) => {
  const { 
    webScreen, 
    setWebScreen, 
    servers, 
    clients, 
    tunnels, 
    setWebAuthenticated,
    setToast,
    mode,
    setMode,
    t,
    isRtl
  } = useApp();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [currentTime, setCurrentTime] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setCurrentTime(new Date()), 60000);
    return () => clearInterval(timer);
  }, []);
  const unhealthyServers = servers.filter(server => server.status !== 'healthy');
  const unhealthyTunnels = tunnels.filter(tunnel => tunnel.status !== 'healthy' || tunnel.reconnectState !== 'connected');
  const inventoryHealthy = servers.length > 0 && unhealthyServers.length === 0 && unhealthyTunnels.length === 0;
  const healthLabel = servers.length === 0
    ? (isRtl ? 'وضعیت نامشخص' : 'Status unknown')
    : inventoryHealthy ? (isRtl ? 'نودها و تانل‌ها سالم هستند' : 'Nodes and tunnels healthy')
    : (isRtl ? 'نیاز به بررسی سلامت' : 'Health check required');
  const healthDetails = servers.length === 0
    ? (isRtl ? 'موجودی سرور دریافت نشده است' : 'No server inventory loaded')
    : `${unhealthyServers.length} ${isRtl ? 'نود ناسالم' : 'unhealthy nodes'} • ${unhealthyTunnels.length} ${isRtl ? 'تانل ناسالم' : 'unhealthy tunnels'}`;

  const allNavigationItems: Array<{
    id: WebScreenId;
    translationKey: string;
    icon: React.ReactNode;
    badge?: string | number;
    simpleAllowed: boolean;
  }> = [
    { id: 'dashboard', translationKey: 'nav.dashboard', icon: <LayoutDashboard className="w-4 h-4" />, simpleAllowed: true },
    { id: 'clients', translationKey: 'nav.clients', icon: <Users className="w-4 h-4" />, badge: clients.length, simpleAllowed: true },
    { id: 'servers', translationKey: 'nav.servers', icon: <Server className="w-4 h-4" />, badge: servers.length, simpleAllowed: true },
    { id: 'tunnels', translationKey: 'nav.tunnels', icon: <Zap className="w-4 h-4" />, badge: tunnels.length, simpleAllowed: true },
    { id: 'multi-location', translationKey: 'nav.multiLocation', icon: <Globe className="w-4 h-4" />, simpleAllowed: false },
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

  // Filter based on Simple vs Advanced mode
  const visibleNavItems = allNavigationItems.filter(item => {
    if (mode === 'simple' && !item.simpleAllowed) return false;
    return true;
  });

  const handleLogout = async () => {
    try{
      if(!desktopBridge() && await isLiveServer()){
        const response=await fetch('/api/logout',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:'{}'});
        if(!response.ok)throw new Error(isRtl ? 'خروج روی سرور انجام نشد؛ دوباره تلاش کنید.' : 'Server logout failed; please retry.');
      }
    }catch(error){setToast(String(error));return;}
    setWebAuthenticated(false);
    setWebScreen('login');
    setToast(isRtl ? 'با موفقیت از پنل وب خارج شدید' : 'Logged out of Web Admin session');
  };

  return (
    <div className="min-h-[calc(100vh-45px)] bg-[#0B0F12] text-slate-200 flex flex-col font-sans">
      {/* Web Admin Top Navigation Bar */}
      <header className="h-14 bg-[#090D10]/90 border-b border-white/[0.08] px-4 sm:px-6 flex items-center justify-between sticky top-[45px] z-30 backdrop-blur-xl">
        {/* Brand & Mobile Hamburger */}
        <div className="flex items-center gap-3">
          <button
            onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
            className="md:hidden p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#3BF282]/25 to-[#10B981]/10 border border-[#3BF282]/40 flex items-center justify-center text-[#3BF282] font-black text-sm shadow-[0_0_15px_-3px_rgba(59,242,130,0.25)]">
              S
            </div>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-black text-white tracking-wide text-sm font-sans">
                  Sorna <span className="text-[#3BF282]">VPN</span>
                </span>
                <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                  mode === 'simple' ? 'bg-sky-500/15 text-sky-400 border border-sky-500/30' : 'bg-amber-500/15 text-amber-400 border border-amber-500/30'
                }`}>
                  {mode === 'simple' ? t('mode.simple') : t('mode.advanced')}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Center Search Input */}
        <div className="hidden md:flex items-center max-w-md w-full mx-6">
          <div className="relative w-full">
            <Search className={`w-4 h-4 absolute top-2.5 text-slate-500 ${isRtl ? 'right-3' : 'left-3'}`} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={isRtl ? 'جستجو در بخش‌های پنل...' : 'Search panel sections...'}
              className={`w-full py-1.5 rounded-xl bg-[#06090B]/90 border border-white/[0.09] text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-[#3BF282]/60 focus:ring-1 focus:ring-[#3BF282]/30 transition-all ${
                isRtl ? 'pr-9 pl-3 text-right' : 'pl-9 pr-3 text-left'
              }`}
            />
          </div>
        </div>

        {/* Right Tools: Time, timeframe dropdown, notification, user profile */}
        <div className="flex items-center gap-3">
          {/* Live Date / Time Stamp */}
          <div className="hidden xl:flex items-center gap-1.5 text-xs text-slate-400 font-medium px-2 py-1 bg-white/[0.03] rounded-lg border border-white/[0.05]">
            <Clock className="w-3.5 h-3.5 text-slate-500" />
            <span dir="ltr">{currentTime.toLocaleString(isRtl ? 'fa-IR' : 'en-US', { dateStyle: 'medium', timeStyle: 'short' })}</span>
          </div>

          {/* Timeframe selector */}
          <div className="hidden sm:flex items-center">
            <select
              defaultValue="24h"
              disabled
              title={isRtl ? 'بازه‌های تاریخچه هنوز قابل انتخاب نیستند' : 'History range selection is not available yet'}
              className="bg-[#0A0F13] border border-white/10 text-xs text-slate-300 rounded-lg px-2.5 py-1 focus:outline-none focus:border-[#3BF282]/50 cursor-pointer"
            >
              <option value="24h">{isRtl ? '۲۴ ساعت گذشته' : 'Last 24 hours'}</option>
              <option value="7d">{isRtl ? '۷ روز گذشته' : 'Last 7 days'}</option>
              <option value="30d">{isRtl ? '۳۰ روز گذشته' : 'Last 30 days'}</option>
            </select>
          </div>

          {/* Notification Bell with Amber Badge */}
          <button
            onClick={() => setToast(`${healthLabel}: ${healthDetails}`)}
            className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 relative transition-colors border border-white/[0.06]"
            title="System notifications"
          >
            <Bell className="w-4 h-4" />
            {!inventoryHealthy && <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-[#F97316] animate-pulse" />}
          </button>

          {/* Admin User Badge */}
          <div className={`flex items-center gap-2 ${isRtl ? 'pr-2 border-r border-white/10' : 'pl-2 border-l border-white/10'}`}>
            <div className="w-7 h-7 rounded-full bg-[#102A1C] border border-[#3BF282]/40 flex items-center justify-center text-[#3BF282] font-bold text-xs">
              A
            </div>
            <div className={`hidden sm:block text-xs ${isRtl ? 'text-right' : 'text-left'}`}>
              <div className="font-bold text-white leading-tight">admin</div>
              <div className="text-[10px] text-slate-400">Administrator</div>
            </div>

            <button
              onClick={handleLogout}
              className={`p-1.5 rounded-lg text-slate-500 hover:text-red-400 hover:bg-red-500/10 transition-colors ${isRtl ? 'mr-1' : 'ml-1'}`}
              title={t('nav.logout')}
            >
              <LogOut className={`w-3.5 h-3.5 ${isRtl ? 'transform rotate-180' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Layout Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Web Admin Sidebar */}
        <aside
          className={`fixed md:static inset-y-0 z-20 w-64 bg-[#0A0E12]/95 backdrop-blur-2xl flex flex-col justify-between shrink-0 transform transition-transform duration-200 md:translate-x-0 ${
            isRtl ? 'right-0 border-l border-white/[0.08]' : 'left-0 border-r border-white/[0.08]'
          } ${
            mobileMenuOpen ? 'translate-x-0' : (isRtl ? 'translate-x-full' : '-translate-x-full')
          }`}
        >
          <div className="p-3.5">
            <div className="flex items-center justify-between px-3 mb-2.5">
              <span className="text-[10px] font-bold text-slate-500 uppercase tracking-wider font-mono">
                {mode === 'simple' ? (isRtl ? 'منوی ساده' : 'NAVIGATION') : (isRtl ? 'منوی پیشرفته' : 'OPERATIONS')}
              </span>
              <span className="text-[10px] text-[#3BF282]/80 font-mono">
                {visibleNavItems.length} {isRtl ? 'بخش' : 'items'}
              </span>
            </div>

            <nav className="space-y-1 max-h-[calc(100vh-210px)] overflow-y-auto pr-1">
              {visibleNavItems
                .filter(item => t(item.translationKey).toLowerCase().includes(searchQuery.toLowerCase()))
                .map((item) => {
                  const isActive = webScreen === item.id;
                  const label = t(item.translationKey);
                  return (
                    <button
                      key={item.id}
                      id={`web-nav-${item.id}`}
                      onClick={() => {
                        setWebScreen(item.id);
                        setMobileMenuOpen(false);
                      }}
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

          {/* Web Admin Node Status Footer with Pulsing Dot */}
          <div className="p-3.5 border-t border-white/[0.08] bg-[#070A0D]/90">
            <div className="p-3 rounded-xl bg-[#0D1418] border border-white/[0.06] flex items-center gap-3">
              <span className="relative flex h-2.5 w-2.5">
                <span className={`relative inline-flex rounded-full h-2.5 w-2.5 ${inventoryHealthy ? 'bg-[#3BF282]' : 'bg-amber-400'}`} />
              </span>
              <div>
                <div className="text-xs font-bold text-white leading-tight">
                  {healthLabel}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {healthDetails}
                </div>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Content Workspace */}
        <main className="flex-1 overflow-y-auto bg-ambient-dark p-4 sm:p-6 lg:p-8">
          <div className="max-w-7xl mx-auto">
            {children}
          </div>
        </main>
      </div>
    </div>
  );
};
