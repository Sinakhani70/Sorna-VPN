import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { Lock, Eye, EyeOff, Shield, ArrowRight, Server, Key } from 'lucide-react';
import {isLiveServer} from '../../services/liveMode';
import {desktopBridge} from '../../services/desktopProvisioning';

export const WebLoginScreen: React.FC = () => {
  const { setWebAuthenticated, setWebScreen, setToast, installerDraft, isRtl } = useApp();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();setLoading(true);
    try{
      const response=await fetch('/api/login',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'same-origin',body:JSON.stringify({username,password})});
      if(!response.ok)throw new Error('Authentication failed');
      setPassword('');setWebAuthenticated(true);setWebScreen('dashboard');
    }catch(error){setToast(String(error));}finally{setLoading(false);}
  };

  return (
    <div className="min-h-[calc(100vh-45px)] bg-[#0B0F12] flex items-center justify-center p-4">
      <div className="w-full max-w-md p-6 sm:p-8 rounded-2xl bg-[#0E1418] border border-white/10 shadow-2xl space-y-6 relative overflow-hidden">
        {/* Glow ambient */}
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-2 bg-[#3BF282]/50 blur-xl pointer-events-none" />

        {/* Brand */}
        <div className="text-center space-y-2">
          <div className="w-12 h-12 rounded-xl bg-[#3BF282]/15 border border-[#3BF282]/30 flex items-center justify-center text-[#3BF282] mx-auto text-xl font-black shadow-[0_0_20px_rgba(59,242,130,0.15)]">
            S
          </div>
          <h1 className="text-xl font-black text-white tracking-wider uppercase font-mono">
            {isRtl ? 'ورود به پنل مدیریت وب سورنا' : 'Sorna VPN Web Admin'}
          </h1>
          <p className="text-xs text-slate-400">
            {isRtl ? 'احراز هویت امن سامانه مدیریت سرورهای کلاستر و کلاینت‌ها' : 'Secure self-hosted cluster control plane authentication'}
          </p>
        </div>

        {/* Login Form */}
        <form onSubmit={handleLogin} className="space-y-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-300 mb-1">
              {isRtl ? 'نام کاربری ادمین' : 'Admin Username'}
            </label>
            <input
              type="text"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              dir="ltr"
              required
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-300 mb-1">
              {isRtl ? 'رمز عبور اصلی' : 'Master Password'}
            </label>
            <div className="relative">
              <input
                type={showPassword ? 'text' : 'password'}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`w-full px-3.5 py-2.5 rounded-xl bg-black/50 border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none ${
                  isRtl ? 'pl-10' : 'pr-10'
                }`}
                dir="ltr"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(!showPassword)}
                className={`absolute top-2.5 text-slate-400 hover:text-white ${isRtl ? 'left-3' : 'right-3'}`}
              >
                {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs transition-all shadow-lg shadow-[#3BF282]/20 flex items-center justify-center gap-2 mt-2"
          >
            <Lock className="w-3.5 h-3.5" />
            <span>{loading ? (isRtl ? 'در حال ورود...' : 'Authenticating...') : (isRtl ? 'ورود به پنل مدیریت' : 'Enter Control Plane')}</span>
          </button>
        </form>


      </div>
    </div>
  );
};
