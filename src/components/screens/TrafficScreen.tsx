import React, { useState, useEffect } from 'react';
import {liveServerDetected} from '../../services/liveMode';
import {readTrafficAnalytics, type TrafficAnalytics, type TrafficPeriod} from '../../services/trafficAnalytics';
import {apiService} from '../../services/apiService';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { TrafficChart } from '../common/TrafficChart';
import { MetricCard } from '../common/MetricCard';
import { 
  Activity, 
  ArrowUpRight, 
  ArrowDownLeft, 
  Users, 
  Shield, 
  Clock, 
  Calendar,
  Download,
  Filter
} from 'lucide-react';

export const TrafficScreen: React.FC = () => {
  const { clients, setToast } = useApp();
  const [timeRange, setTimeRange] = useState<TrafficPeriod>('24h');
  const live=liveServerDetected();
  const [analytics,setAnalytics]=useState<TrafficAnalytics|null>(null);
  const [analyticsError,setAnalyticsError]=useState('');
  const [consumerClients,setConsumerClients]=useState(clients);
  useEffect(()=>setConsumerClients(clients),[clients]);
  useEffect(()=>{
    if(!live)return;
    let disposed=false;let timer:ReturnType<typeof setTimeout>;
    setAnalytics(null);setAnalyticsError('');
    const refresh=async()=>{
      try{
        if(document.visibilityState!=='hidden'){
          const [result,currentClients]=await Promise.all([readTrafficAnalytics(timeRange),apiService.getClients()]);
          if(!disposed){setAnalytics(result);setConsumerClients(currentClients);setAnalyticsError('');}
        }
      }catch(error){if(!disposed){setAnalytics(null);setAnalyticsError(String(error));}}
      finally{if(!disposed)timer=setTimeout(refresh,30000);}
    };
    void refresh();
    return ()=>{disposed=true;clearTimeout(timer);};
  },[live,timeRange]);
  const measured=analytics?.historyAvailable;
  const gb=(bytes:number)=>bytes/1000000000;
  const observedTotal=analytics?analytics.totals.uploadBytes+analytics.totals.downloadBytes+analytics.totals.wireguardBytes:0;
  const chartSamples=analytics?.hours.map(row=>{
    const seconds=Math.max(1,Math.min(3600,Date.parse(analytics.measuredAt)/1000-row.at));
    return {rx:row.downloadBytes*8/seconds/1000000,tx:row.uploadBytes*8/seconds/1000000,label:new Date(row.at*1000).toISOString().slice(5,16).replace('T',' ')+' UTC'};
  }) ?? [];

  const totalUsed = clients.reduce((sum, c) => sum + c.trafficUsedGb, 0);
  const totalLimit = clients.reduce((sum, c) => sum + c.trafficLimitGb, 0) || 1000;

  // Protocol share breakdown data
  const protocolShare = live?[
    {name:'Xray',value:observedTotal?Math.round(((analytics?.totals.uploadBytes ?? 0)+(analytics?.totals.downloadBytes ?? 0))/observedTotal*100):0,color:'#3BF282'},
    {name:'WireGuard',value:observedTotal?Math.round((analytics?.totals.wireguardBytes ?? 0)/observedTotal*100):0,color:'#38BDF8'}
  ]:[
    { name: 'VLESS REALITY', value: 48, color: '#3BF282' },
    { name: 'WireGuard', value: 26, color: '#38BDF8' },
    { name: 'Trojan TLS', value: 16, color: '#F59E0B' },
    { name: 'VLESS WS TLS', value: 7, color: '#A855F7' },
    { name: 'SSH', value: 3, color: '#94A3B8' },
  ];

  // Daily volume data for bar chart
  const dailyVolume = live?(analytics?.daily.map(row=>({day:row.day,upload:gb(row.uploadBytes),download:gb(row.downloadBytes)})) ?? []):[
    { day: 'Mon', upload: 12.4, download: 38.2 },
    { day: 'Tue', upload: 14.1, download: 42.8 },
    { day: 'Wed', upload: 11.9, download: 35.6 },
    { day: 'Thu', upload: 18.2, download: 55.4 },
    { day: 'Fri', upload: 22.0, download: 68.1 },
    { day: 'Sat', upload: 28.5, download: 84.3 },
    { day: 'Sun', upload: 26.2, download: 79.0 },
  ];

  const maxVolume = live?Math.max(0.000001,...dailyVolume.flatMap(row=>[row.upload,row.download])):100;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <Activity className="w-6 h-6 text-[#3BF282]" />
            <span>Bandwidth & Traffic Analytics</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            {live?(analyticsError || (analytics?`Observed hourly counters on this server since ${analytics.startedAt?new Date(analytics.startedAt).toLocaleString():'now'}. ${analytics.directionalScope}. ${analytics.complete?'':'Partial coverage.'}`:'Loading measured traffic...')):'Real-time throughput telemetry, protocol consumption distribution, and subscriber accounting.'}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="flex bg-black/40 p-1 rounded-xl border border-white/10 text-xs font-mono">
            {(['1h', '24h', '7d', '30d'] as const).map(range => (
              <button
                key={range}
                type="button"
                onClick={() => setTimeRange(range)}
                className={`px-3 py-1 rounded-lg transition-colors ${
                  timeRange === range ? 'bg-[#3BF282] text-slate-950 font-bold' : 'text-slate-400 hover:text-white'
                }`}
              >
                {range.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label={live?'Xray Upload':'Total Ingress'}
          value={live?(measured?gb(analytics!.totals.uploadBytes).toFixed(6):'—'):(totalUsed * 0.28).toFixed(1)}
          subValue="GB"
          change={live?'Observed hourly buckets':'+8.4% today'}
          changePositive={true}
          icon={<ArrowDownLeft className="w-5 h-5 text-sky-400" />}
        />
        <MetricCard
          label={live?'Xray Download':'Total Egress'}
          value={live?(measured?gb(analytics!.totals.downloadBytes).toFixed(6):'—'):(totalUsed * 0.72).toFixed(1)}
          subValue="GB"
          change={live?'Observed hourly buckets':'+14.2% today'}
          changePositive={true}
          icon={<ArrowUpRight className="w-5 h-5 text-[#3BF282]" />}
        />
        <MetricCard
          label={live?'Peak Observed Throughput':'Peak Throughput'}
          value={live?(measured?analytics?.peakObservedMbps?.toFixed(3) ?? '—':'—'):'94.2'}
          subValue="Mbps"
          change={live?'Sampled VPN counters; SSH excluded':'At 21:30 UTC'}
          changePositive={true}
          icon={<Activity className="w-5 h-5 text-amber-400" />}
        />
        <MetricCard
          label={live?'Observed VPN Traffic':'Cluster Quota Pool'}
          value={live?(measured?gb(observedTotal).toFixed(6):'—'):totalUsed.toFixed(0)}
          subValue={live?'GB':`/ ${totalLimit} GB`}
          change={live?'Xray + WireGuard; SSH excluded':`${Math.round((totalUsed/totalLimit)*100)}% consumed`}
          changePositive={false}
          icon={<Users className="w-5 h-5 text-purple-400" />}
        />
      </div>

      {/* Real-time Throughput Graph */}
      <TrafficChart live={live} samples={chartSamples} showTimeFilter={!live} />

      {/* Two Columns: Daily Volume SVG Bar Chart & Protocol Share SVG Donut */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Daily Volume Bar Chart (7 cols) */}
        <div className="lg:col-span-7">
          <GlassCard className="p-4">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold text-white">{live?'Observed Daily Xray Volume (GB)':'7-Day Aggregated Volume (GB)'}</h3>
              <div className="flex items-center gap-3 text-xs font-mono">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-[#3BF282]" />
                  <span className="text-slate-400">Download</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded bg-sky-400" />
                  <span className="text-slate-400">Upload</span>
                </div>
              </div>
            </div>

            {/* Pure SVG Bar Chart */}
            <div className="h-56 w-full flex items-end justify-between gap-2 px-2 pt-6 pb-2">
              {live && !dailyVolume.length && <span className="text-xs text-slate-400 m-auto">No measured daily history available</span>}
              {dailyVolume.map((item, idx) => {
                const dlHeightPct = (item.download / maxVolume) * 100;
                const ulHeightPct = (item.upload / maxVolume) * 100;
                return (
                  <div key={idx} className="flex-1 flex flex-col items-center gap-2 h-full justify-end group">
                    <div className="text-[10px] text-slate-400 opacity-0 group-hover:opacity-100 transition-opacity font-mono">
                      {item.download}G
                    </div>
                    <div className="w-full flex items-end justify-center gap-1 h-36">
                      {/* Download bar */}
                      <div
                        className="w-1/2 bg-[#3BF282] rounded-t hover:brightness-110 transition-all cursor-pointer"
                        style={{ height: `${dlHeightPct}%` }}
                        title={`${item.day} Download: ${item.download} GB`}
                      />
                      {/* Upload bar */}
                      <div
                        className="w-1/2 bg-sky-400 rounded-t hover:brightness-110 transition-all cursor-pointer"
                        style={{ height: `${ulHeightPct}%` }}
                        title={`${item.day} Upload: ${item.upload} GB`}
                      />
                    </div>
                    <span className="text-xs font-mono text-slate-400 group-hover:text-white font-semibold">
                      {item.day}
                    </span>
                  </div>
                );
              })}
            </div>
          </GlassCard>
        </div>

        {/* Protocol Breakdown Donut (5 cols) */}
        <div className="lg:col-span-5">
          <GlassCard className="p-4">
            <h3 className="text-sm font-bold text-white mb-3">Protocol Distribution</h3>
            
            {/* SVG Donut Visual */}
            <div className="flex items-center justify-center py-2" dir="ltr">
              <svg width="150" height="150" viewBox="0 0 100 100" className="transform -rotate-90">
                {/* SVG circle segments */}
                <circle cx="50" cy="50" r="38" fill="transparent" stroke="#1f2937" strokeWidth="14" />
                {!live && <><circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke="#3BF282"
                  strokeWidth="14"
                  strokeDasharray="114 238"
                  strokeDashoffset="0"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke="#38BDF8"
                  strokeWidth="14"
                  strokeDasharray="62 238"
                  strokeDashoffset="-114"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke="#F59E0B"
                  strokeWidth="14"
                  strokeDasharray="38 238"
                  strokeDashoffset="-176"
                />
                <circle
                  cx="50"
                  cy="50"
                  r="38"
                  fill="transparent"
                  stroke="#A855F7"
                  strokeWidth="14"
                  strokeDasharray="17 238"
                  strokeDashoffset="-214"
                /></>}
                {live && protocolShare.map((item,index)=><circle key={item.name} cx="50" cy="50" r="38" fill="transparent" stroke={item.color} strokeWidth="14" strokeDasharray={`${item.value/100*238.76} 238.76`} strokeDashoffset={-protocolShare.slice(0,index).reduce((sum,row)=>sum+row.value/100*238.76,0)} />)}
              </svg>
            </div>

            <div className="space-y-1.5 pt-3 border-t border-white/5 text-xs font-mono">
              {protocolShare.map(p => (
                <div key={p.name} className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: p.color }} />
                    <span className="text-slate-300">{p.name}</span>
                  </div>
                  <span className="text-white font-bold">{p.value}%</span>
                </div>
              ))}
            </div>
          </GlassCard>
        </div>
      </div>

      {/* Top Bandwidth Consumers Table */}
      <GlassCard className="p-4">
        <h3 className="text-sm font-bold text-white mb-3">Top Subscriber Consumers</h3>
        <div className="divide-y divide-white/5 text-xs">
          {[...consumerClients].sort((a,b)=>b.trafficUsedGb-a.trafficUsedGb).map(client => {
            const limit = client.trafficLimitGb;
            const available=!live || client.trafficMetricsAvailable===true;
            const pct = available && limit>0?Math.min(100, Math.round((client.trafficUsedGb / limit) * 100)):0;
            return (
              <div key={client.id} className="py-2.5 flex items-center justify-between">
                <div>
                  <div className="font-bold text-white">{client.name}</div>
                  <div className="text-[11px] font-mono text-slate-400">{client.uuid}</div>
                </div>

                <div className="flex items-center gap-4">
                  <div className="w-32 hidden sm:block">
                    <div className="w-full h-1.5 bg-black/60 rounded-full overflow-hidden">
                      <div
                        className={`h-full rounded-full ${pct > 80 ? 'bg-amber-400' : 'bg-[#3BF282]'}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>

                  <div className="text-right font-mono">
                    <div className="font-bold text-white">{available?client.trafficUsedGb:'—'} GB</div>
                    <div className="text-[10px] text-slate-400">Limit: {client.trafficLimitGb || '∞'} GB</div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </GlassCard>
    </div>
  );
};
