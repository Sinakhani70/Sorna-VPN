import React, { useEffect, useState } from 'react';
import { apiService } from '../../services/apiService';
import { isLiveServer, liveServerDetected } from '../../services/liveMode';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { INITIAL_COUNTRY_PROFILES } from '../../data/countryProfiles';
import { CountryRoutingProfile } from '../../types';
import { 
  Globe2, 
  CheckCircle2, 
  Info,
  Check,
  Shield,
  Layers,
  ArrowRight,
  Sparkles
} from 'lucide-react';

export const CountryRoutingScreen: React.FC = () => {
  const { countryProfiles, setToast, t, isRtl, mode } = useApp();
  const [profiles, setProfiles] = useState<CountryRoutingProfile[]>(
    countryProfiles.length > 0 ? countryProfiles : liveServerDetected() ? [] : INITIAL_COUNTRY_PROFILES
  );

  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  useEffect(() => {
    let active=true;
    setLoading(true);setLoadError('');
    void isLiveServer().then(async ()=>{
      const installed=await apiService.getCountryProfiles();
      if(!Array.isArray(installed))throw new Error('Country inventory response is invalid');
      if(active)setProfiles(installed);
    }).catch(error=>{if(active)setLoadError(error instanceof Error?error.message:'Country inventory unavailable');})
      .finally(()=>{if(active)setLoading(false);});
    return ()=>{active=false;};
  },[reloadKey]);

  const applyProfile=async(id:string,changes:Partial<Pick<CountryRoutingProfile,'mode'|'dnsMode'>>) => {
    if(busy)return;
    setBusy(true);
    try{
      const live=await isLiveServer();
      if(live)setProfiles(await apiService.updateCountryProfile(id,changes));
      else setProfiles(prev=>prev.map(profile=>profile.id===id?{...profile,...changes}:profile));
      setToast(isRtl?'تنظیمات مسیریابی ذخیره شد':'Routing settings saved');
    }catch(error){setToast(error instanceof Error?error.message:'Country routing update failed');}
    finally{setBusy(false);}
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Globe2 className="w-6 h-6 text-[#3BF282]" />
            <span>{t('countryRouting.title')}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1 max-w-3xl">
            {t('countryRouting.subtitle')}
          </p>
        </div>

        {mode === 'simple' && (
          <div className="px-3 py-1 rounded-full bg-sky-500/10 border border-sky-500/20 text-xs font-semibold text-sky-400 flex items-center gap-1.5 self-start sm:self-auto">
            <Sparkles className="w-3.5 h-3.5 text-sky-400" />
            <span>{isRtl ? 'حالت ساده (تنظیم خودکار)' : 'Simple Mode (Automated)'}</span>
          </div>
        )}
      </div>

      {/* Overview Notice */}
      <div className="p-4 rounded-xl bg-sky-500/10 border border-sky-500/25 flex items-start gap-3 text-xs text-slate-300">
        <Info className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
        <div className="leading-relaxed">
          <strong className="text-white">{isRtl ? 'تفکیک هوشمند ترافیک (Split Tunneling): ' : 'Smart Split Tunneling: '}</strong>
          {t('countryRouting.infoNotice')}
        </div>
      </div>

      {/* Country Cards */}
      <div className="flex items-center justify-between gap-3 text-xs text-slate-400" aria-live="polite">
        <span role={loadError?'alert':'status'}>{loading ? (isRtl?'در حال دریافت تنظیمات سرور…':'Loading server settings…') : loadError || (profiles.length ? (isRtl?'مسیر ترافیک و DNS هر کشور را از کارت آن انتخاب کنید.':'Choose traffic routing and DNS for each country below.') : (isRtl?'تنظیمات کشوری از سرور دریافت نشد؛ نصب Xray را بررسی و دوباره تلاش کنید.':'No country profiles returned. Check the Xray installation and retry.'))}</span>
        <button type="button" disabled={loading || busy} onClick={()=>setReloadKey(key=>key+1)} className="shrink-0 px-3 py-2 rounded-lg border border-white/10 text-white disabled:opacity-50">{isRtl?'بارگیری مجدد':'Reload settings'}</button>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {profiles.map(profile => (
          <GlassCard key={profile.id} className="p-5 flex flex-col justify-between">
            <div>
              {/* Card Header */}
              <div className="flex items-center justify-between border-b border-white/5 pb-3 mb-3">
                <div className="flex items-center gap-3">
                  <span className="w-9 h-9 rounded-xl bg-white/5 border border-white/10 flex items-center justify-center font-mono font-bold text-white text-xs">
                    {profile.countryCode}
                  </span>
                  <div>
                    <h3 className="text-sm font-bold text-white flex items-center gap-1.5">
                      <span>{profile.countryName}</span>
                      {profile.countryCode === 'IR' && (
                        <span className="text-[10px] px-1.5 py-0.2 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-mono">
                          IRAN
                        </span>
                      )}
                    </h3>
                    <span className="text-[11px] font-mono text-slate-400" dir="ltr">
                      {profile.datasetSource} ({profile.datasetVersion})
                    </span>
                  </div>
                </div>

                <span className={`text-[10px] px-2.5 py-0.5 rounded-full font-mono font-bold uppercase border ${
                  profile.mode === 'direct' 
                    ? 'bg-[#3BF282]/15 text-[#3BF282] border-[#3BF282]/30' 
                    : 'bg-sky-500/15 text-sky-400 border-sky-500/30'
                }`}>
                  {profile.mode === 'block' ? (isRtl?'مسدود':'BLOCK') : profile.mode === 'direct' ? t('countryRouting.directBypass') : t('countryRouting.vpnProxy')}
                </span>
              </div>

              {/* Sub-Toggles */}
              <div className="space-y-2.5 text-xs py-1">
                {/* Mode toggle */}
                <div className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                  <div>
                    <div className="font-semibold text-white">{t('countryRouting.routeDirect')}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5" dir="ltr">
                      {profile.cidrCount.toLocaleString()} IP CIDRs • {profile.domainCount.toLocaleString()} Domains
                    </div>
                  </div>
                  <select
                    aria-label={`${profile.countryCode} routing mode`}
                    value={profile.mode}
                    onChange={event=>void applyProfile(profile.id,{mode:event.target.value as CountryRoutingProfile['mode']})}
                    disabled={busy || loading || !!loadError || profile.canConfigure===false}
                    className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-sm ${
                      profile.mode === 'direct' 
                        ? 'bg-[#3BF282] text-slate-950 shadow-[#3BF282]/20' 
                        : 'bg-white/10 text-white hover:bg-white/15'
                    }`}
                  >
                    <option value="direct">{t('countryRouting.directBypass')}</option>
                    <option value="vpn">{t('countryRouting.vpnProxy')}</option>
                    <option value="block">{isRtl?'مسدود':'BLOCK'}</option>
                  </select>
                </div>

                {/* DNS Split */}
                <div className="flex items-center justify-between p-3 rounded-xl bg-black/40 border border-white/5">
                  <div>
                    <div className="font-semibold text-white">{t('countryRouting.dnsMode')}</div>
                    <div className="text-[10px] text-slate-400 mt-0.5">
                      {isRtl ? 'DNS سیستم همین سرور برای دامنه‌های منطقه؛ مکان جغرافیایی تضمین نمی‌شود' : 'Regional names use this server’s system DNS; resolver location is not guaranteed'}
                    </div>
                  </div>
                  <select
                    aria-label={`${profile.countryCode} DNS mode`}
                    value={profile.dnsMode}
                    onChange={event=>void applyProfile(profile.id,{dnsMode:event.target.value as CountryRoutingProfile['dnsMode']})}
                    disabled={busy || loading || !!loadError || profile.canConfigure===false || (liveServerDetected() && profile.countryCode==='ALL')}
                    className="px-3 py-1.5 rounded-lg text-xs font-mono font-semibold bg-white/5 hover:bg-white/10 text-slate-200 border border-white/10 transition-colors"
                  >
                    <option value="remote">REMOTE</option>
                    <option value="split">SPLIT</option>
                    <option value="local">LOCAL</option>
                  </select>
                </div>
              </div>
              {profile.unavailableReason && <p className="text-xs text-amber-400 mt-3" role="status">{profile.unavailableReason}</p>}
            </div>

            {/* Status Footer */}
            <div className="pt-3 border-t border-white/5 flex items-center justify-between text-[11px] font-mono mt-3">
              <span className="text-slate-400">
                {t('countryRouting.health')}: <strong className="text-[#3BF282]">{profile.health.toUpperCase()}</strong>
              </span>
              <span className="text-slate-500" dir="ltr">
                {t('countryRouting.updated')}: {profile.lastUpdated}
              </span>
            </div>
          </GlassCard>
        ))}
      </div>
    </div>
  );
};
