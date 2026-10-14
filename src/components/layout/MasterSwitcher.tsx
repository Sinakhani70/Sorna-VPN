import React from 'react';
import { useApp } from '../../context/AppContext';
import { 
  AppWindow, 
  Globe, 
  Wrench, 
  Languages, 
  BookOpen, 
  ShieldCheck, 
  Sparkles,
  Layers,
  Radio
} from 'lucide-react';
import { HandoffDrawer } from './HandoffDrawer';

export const MasterSwitcher: React.FC = () => {
  const {
    experience,
    setExperience,
    language,
    setLanguage,
    mode,
    setMode,
    showHandoffModal,
    setShowHandoffModal,
    toast,
    isRtl,
    webAuthenticated,
    setWebAuthenticated
  } = useApp();

  return (
    <>
      <header
        id="master-control-bar"
        className="sticky top-0 z-40 w-full bg-[#05080A]/95 border-b border-white/[0.08] backdrop-blur-2xl px-4 py-2 text-xs"
        dir="ltr"
      >
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Brand & Tagline matching Reference Image */}
          <div className="flex items-center gap-3.5">
            <div className="flex items-center gap-2.5 pr-3 border-r border-white/10">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-[#3BF282]/25 to-[#10B981]/10 border border-[#3BF282]/40 flex items-center justify-center shadow-[0_0_15px_rgba(59,242,130,0.3)]">
                <span className="text-sm font-black text-[#3BF282]">S</span>
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="font-black text-white tracking-wider text-xs uppercase font-sans">
                    Sorna <span className="text-[#3BF282]">VPN</span>
                  </span>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] animate-ping" />
                </div>
                <div className="text-[10px] text-slate-400 font-mono">
                  Secure Connections • A Freer Tomorrow
                </div>
              </div>
            </div>

            {/* Target App switcher tabs */}
            <div hidden className="hidden">
              <button
                id="tab-installer"
                onClick={() => setExperience('installer')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all text-xs ${
                  experience === 'installer'
                    ? 'btn-primary'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="9-Step Provisioning Wizard"
              >
                <Wrench className="w-3.5 h-3.5" />
                <span>{isRtl ? 'نصب و راه‌اندازی (۹)' : 'Installer (9)'}</span>
              </button>

              <button
                id="tab-windows-app"
                onClick={() => setExperience('windows-app')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all text-xs ${
                  experience === 'windows-app'
                    ? 'btn-primary'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Windows Desktop Management App (13 Modules)"
              >
                <AppWindow className="w-3.5 h-3.5" />
                <span>{isRtl ? 'برنامه ویندوز (۱۳)' : 'Windows App (13)'}</span>
              </button>

              <button
                id="tab-web-admin"
                onClick={() => setExperience('web-admin')}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg font-bold transition-all text-xs ${
                  experience === 'web-admin'
                    ? 'btn-primary'
                    : 'text-slate-400 hover:text-white'
                }`}
                title="Web Administration Panel (15 Screens)"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{isRtl ? 'پنل وب ادمین (۱۵)' : 'Web Admin (15)'}</span>
              </button>
            </div>
          </div>

          {/* Center/Right Tagline matching Reference Image */}
          <div className="hidden lg:flex items-center gap-4 text-[11px] text-slate-400 font-medium">
            <span className="text-slate-300 font-mono tracking-wide">Private • Fast • Borderless</span>
            <span className="text-slate-600">|</span>
            <span className="text-slate-300 font-fa" dir="rtl">اتصال آزادتر، دنیای بزرگتر</span>
          </div>

          {window.sornaDesktop?.product==='management' && webAuthenticated && <button onClick={async()=>{try{await window.sornaDesktop!.logout();}finally{setWebAuthenticated(false);}}} className="text-xs text-slate-300">{isRtl?'خروج':'Sign out'}</button>}
          {/* Right Controls: Mode Toggle, Language Toggle, Handoff Docs */}
          <div className="flex items-center gap-2.5">
            {/* Mode: Simple vs Advanced */}
            <div className="flex items-center bg-[#090E12] p-0.5 rounded-lg border border-white/[0.08] text-[11px]">
              <button
                onClick={() => setMode('simple')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                  mode === 'simple'
                    ? 'bg-white/15 text-white shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {isRtl ? 'ساده' : 'Simple'}
              </button>
              <button
                onClick={() => setMode('advanced')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-all ${
                  mode === 'advanced'
                    ? 'bg-[#F97316]/20 text-[#F97316] border border-[#F97316]/30 shadow-sm'
                    : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {isRtl ? 'پیشرفته' : 'Advanced'}
              </button>
            </div>

            {/* Language: EN vs FA */}
            <button
              id="lang-toggle-btn"
              onClick={() => setLanguage(language === 'en' ? 'fa' : 'en')}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 transition-colors font-medium text-xs"
              title="Toggle RTL / LTR language"
            >
              <Languages className="w-3.5 h-3.5 text-[#3BF282]" />
              <span className="font-semibold">{language === 'en' ? 'English' : 'فارسی'}</span>
            </button>

            {/* Engineering Handoff Specs button */}
            <button
              onClick={() => setShowHandoffModal(true)}
              className="flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#3BF282]/10 hover:bg-[#3BF282]/20 text-[#3BF282] font-bold border border-[#3BF282]/30 transition-all text-xs"
            >
              <BookOpen className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{isRtl ? 'مستندات فنی' : 'Handoff Spec'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Floating Toast Notification */}
      {toast && (
        <div 
          className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-xl bg-[#0E1418] border border-[#3BF282]/40 text-white text-xs font-semibold shadow-2xl flex items-center gap-2 animate-in fade-in slide-in-from-bottom-3 duration-200"
          dir={isRtl ? 'rtl' : 'ltr'}
        >
          <span className="w-2 h-2 rounded-full bg-[#3BF282] animate-ping" />
          <span>{toast}</span>
        </div>
      )}

      {/* Engineering Handoff Specs Modal */}
      {showHandoffModal && <HandoffDrawer />}
    </>
  );
};
