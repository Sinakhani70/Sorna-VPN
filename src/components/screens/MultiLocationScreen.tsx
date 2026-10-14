import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { NetworkMap } from '../common/NetworkMap';
import { StatusBadge } from '../common/StatusBadge';
import { Modal } from '../common/Modal';
import {AddLocationServerModal} from '../common/AddLocationServerModal';
import { 
  Globe, 
  Plus, 
  RefreshCw, 
  Activity, 
  ArrowUpRight, 
  Server,
  Zap,
  Sliders,
  CheckCircle2
} from 'lucide-react';

export const MultiLocationScreen: React.FC = () => {
  const { servers, reloadDomainData, testServer, setToast, language, isRtl } = useApp();
  const [benchmarking, setBenchmarking] = useState(false);
  const [isAddOpen, setIsAddOpen] = useState(false);

  const handleBenchmarkAll = async () => {
    setBenchmarking(true);
    try{for (const s of servers) {
      await testServer(s.id);
    }
    setToast(language === 'fa' ? 'بررسی وضعیت سرورها تکمیل شد' : 'Server health checks completed');
    }catch(error){setToast(error instanceof Error?error.message:'Server check failed');}
    finally{setBenchmarking(false);}
  };

  return (
    <div className="space-y-6" dir={isRtl ? 'rtl' : 'ltr'}>
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Globe className="w-6 h-6 text-[#3BF282]" />
            <span>{language === 'fa' ? 'کلاستر چند سروره و نودهای خروجی' : 'Multi-Location Egress Cluster'}</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {language === 'fa'
              ? 'توزیع جغرافیایی نودهای خروجی با مسیریابی پویای کمترین تاخیر (Latency) و قابلیت Failover خودکار.'
              : 'Geographic egress nodes with automated dynamic latency routing and DNS failover.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button type="button" onClick={()=>setIsAddOpen(true)} className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#3BF282] text-slate-950 text-xs font-bold"><Plus className="w-4 h-4" />{isRtl?'افزودن سرور':'Add Server'}</button>
          <button
            type="button"
            onClick={handleBenchmarkAll}
            disabled={benchmarking}
            className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs font-semibold border border-white/10 transition-colors"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${benchmarking ? 'animate-spin text-[#3BF282]' : ''}`} />
            <span>{language === 'fa' ? 'تست پینگ سراسری (Benchmark)' : 'Benchmark All'}</span>
          </button>
        </div>
      </div>

      <AddLocationServerModal isOpen={isAddOpen} onClose={()=>setIsAddOpen(false)} isRtl={isRtl} onRegistered={async()=>{await reloadDomainData();setToast(isRtl?'سرور متصل است و در کلاستر نمایش داده می‌شود.':'Server connected and available in the cluster.');}} />
      {/* Interactive Global Network Map */}
      <NetworkMap servers={servers} />

      {/* Cluster Nodes Breakdown */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        {servers.map(server => (
          <GlassCard key={server.id} className="p-4 flex flex-col justify-between space-y-3">
            <div>
              <div className="flex items-center justify-between">
                <span className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 flex items-center justify-center font-mono font-bold text-white text-xs">
                  {server.countryCode}
                </span>
                <StatusBadge status={server.status} />
              </div>

              <div className="mt-3">
                <h4 className="text-sm font-bold text-white tracking-tight">{server.name}</h4>
                <div className="text-xs text-slate-400 font-mono mt-0.5">{server.city || server.country}</div>
                <div className="text-[11px] text-[#3BF282] font-mono mt-0.5" dir="ltr">{server.ip}</div>
              </div>
            </div>

            <div className="pt-3 border-t border-white/5 flex items-center justify-between text-xs font-mono">
              <span className="text-slate-400">{language === 'fa' ? 'تاخیر پینگ:' : 'Ping:'}</span>
              <span className="font-bold text-[#3BF282]" dir="ltr">{server.latencyAvailable === false ? '—' : `${server.latencyMs} ms`}</span>
            </div>
          </GlassCard>
        ))}
      </div>
    </div>
  );
};
