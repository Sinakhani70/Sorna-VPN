import React, { useState } from 'react';
import { GlassCard } from '../common/GlassCard';
import { RouteSimulationRequest, RouteSimulationResult } from '../../types/routing';
import { routingService } from '../../services/routingService';
import { VPNClient } from '../../types';
import { 
  Play, 
  CheckCircle2, 
  XCircle, 
  ArrowRight, 
  Zap, 
  Globe, 
  Network, 
  ShieldAlert, 
  Copy, 
  Check, 
  Sparkles, 
  Terminal,
  Activity,
  Layers,
  Search
} from 'lucide-react';

interface RouteSimulatorProps {
  clients: VPNClient[];
  language: 'en' | 'fa';
}

export const RouteSimulator: React.FC<RouteSimulatorProps> = ({
  clients,
  language
}) => {
  const isFa = language === 'fa';

  // Request state
  const [domain, setDomain] = useState('shaparak.ir');
  const [ip, setIp] = useState('185.143.232.1');
  const [port, setPort] = useState<number>(443);
  const [network, setNetwork] = useState<'tcp' | 'udp'>('tcp');
  const [protocol, setProtocol] = useState('tls');
  const [clientId, setClientId] = useState('All Clients');
  const [inboundTag, setInboundTag] = useState('inbound-vless-reality');
  const [sourceIp, setSourceIp] = useState('10.0.0.2');

  // Result state
  const [result, setResult] = useState<RouteSimulationResult | null>(null);
  const [isCopied, setIsCopied] = useState(false);
  const [simulationError, setSimulationError] = useState('');

  const runSimulation = async (customReq?: Partial<RouteSimulationRequest>) => {
    const req: RouteSimulationRequest = {
      domain: customReq?.domain ?? domain,
      ip: customReq?.ip ?? ip,
      port: customReq?.port ?? port,
      network: customReq?.network ?? network,
      protocol: customReq?.protocol ?? protocol,
      clientId: customReq?.clientId ?? clientId,
      sourceIp: customReq?.sourceIp ?? sourceIp,
      inboundTag: customReq?.inboundTag ?? inboundTag,
      serverId: ''
    };

    setSimulationError('');setResult(null);
    try {setResult(await routingService.simulateRoute(req));}
    catch(error) {setSimulationError(error instanceof Error ? error.message : 'Route simulation failed');}
  };

  const setPresetTest = (type: 'iran' | 'ads' | 'streaming' | 'gaming' | 'foreign') => {
    let d = '';
    let i = '';
    let p = 443;
    let net: 'tcp' | 'udp' = 'tcp';
    let proto = 'tls';

    if (type === 'iran') {
      d = 'bankmellat.ir';
      i = '185.88.152.10';
      p = 443;
      net = 'tcp';
      proto = 'tls';
    } else if (type === 'ads') {
      d = 'adservice.google.com';
      i = '142.250.180.14';
      p = 443;
      net = 'tcp';
      proto = 'http';
    } else if (type === 'streaming') {
      d = 'netflix.com';
      i = '54.239.28.85';
      p = 443;
      net = 'tcp';
      proto = 'tls';
    } else if (type === 'gaming') {
      d = 'valve-game-server.steampowered.com';
      i = '155.133.248.50';
      p = 27015;
      net = 'udp';
      proto = 'quic';
    } else {
      d = 'github.com';
      i = '140.82.121.4';
      p = 443;
      net = 'tcp';
      proto = 'tls';
    }

    setDomain(d);
    setIp(i);
    setPort(p);
    setNetwork(net);
    setProtocol(proto);
    runSimulation({ domain: d, ip: i, port: p, network: net, protocol: proto });
  };

  const copyResult = () => {
    if (!result) return;
    navigator.clipboard.writeText(JSON.stringify(result, null, 2));
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2000);
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Simulator Intro Banner */}
      <div className="p-4 rounded-2xl bg-[#0E1317] border border-white/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Terminal className="w-4 h-4 text-[#3BF282]" />
            <span>{isFa ? 'شبیه‌ساز و عیب‌یاب هوشمند مسیرها (Xray Route Simulator)' : 'Xray Route Simulator & Verifier'}</span>
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            {isFa 
              ? 'تست فوری تصمیمات مسیریابی بدون ایجاد ترافیک واقعی. بررسی اولویت به اولویت قوانین تا تعیین خروجی نهایی.'
              : 'Verify routing decisions before deploying. Traces top-down evaluation until the first winning rule.'}
          </p>
        </div>

        {/* Quick Test Presets */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => setPresetTest('iran')}
            className="px-2.5 py-1.5 rounded-lg bg-sky-500/10 hover:bg-sky-500/20 text-sky-300 border border-sky-500/20 text-xs font-semibold transition-colors"
          >
            🇮🇷 Iran Direct (.ir)
          </button>
          <button
            type="button"
            onClick={() => setPresetTest('ads')}
            className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 text-rose-300 border border-rose-500/20 text-xs font-semibold transition-colors"
          >
            🛑 AdBlocker
          </button>
          <button
            type="button"
            onClick={() => setPresetTest('streaming')}
            className="px-2.5 py-1.5 rounded-lg bg-purple-500/10 hover:bg-purple-500/20 text-purple-300 border border-purple-500/20 text-xs font-semibold transition-colors"
          >
            🎬 Netflix / US
          </button>
          <button
            type="button"
            onClick={() => setPresetTest('gaming')}
            className="px-2.5 py-1.5 rounded-lg bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/20 text-xs font-semibold transition-colors"
          >
            🎮 Gaming UDP
          </button>
          <button
            type="button"
            onClick={() => setPresetTest('foreign')}
            className="px-2.5 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-300 border border-emerald-500/20 text-xs font-semibold transition-colors"
          >
            🌐 Foreign Egress
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Simulation Request Parameters Form */}
        <GlassCard className="p-5 lg:col-span-5 space-y-4">
          <h4 className="font-bold text-white text-xs flex items-center justify-between">
            <span className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-[#3BF282]" />
              <span>{isFa ? 'پارامترهای ورودی درخواست' : 'Request Simulation Parameters'}</span>
            </span>
            <span className="text-[10px] font-mono text-slate-500">Xray Sniffer v5</span>
          </h4>

          <div className="space-y-3 text-xs">
            <div className="space-y-1">
              <label className="text-slate-400 text-[11px] block font-medium">
                {isFa ? 'دامنه مقصد (Destination Domain):' : 'Destination Domain:'}
              </label>
              <div className="relative">
                <Globe className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={domain}
                  onChange={e => setDomain(e.target.value)}
                  placeholder="e.g. divar.ir, netflix.com"
                  className="w-full bg-black/50 border border-white/10 rounded-xl pl-9 pr-3 py-2 text-white font-mono focus:outline-none focus:border-[#3BF282]/50"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2.5">
              <div className="col-span-2 space-y-1">
                <label className="text-slate-400 text-[11px] block font-medium">
                  {isFa ? 'آدرس IP مقصد:' : 'Destination IP:'}
                </label>
                <input
                  type="text"
                  value={ip}
                  onChange={e => setIp(e.target.value)}
                  placeholder="185.143.232.1"
                  className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#3BF282]/50"
                />
              </div>

              <div className="space-y-1">
                <label className="text-slate-400 text-[11px] block font-medium">
                  {isFa ? 'پورت:' : 'Port:'}
                </label>
                <input
                  type="number"
                  value={port}
                  onChange={e => setPort(Number(e.target.value))}
                  className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white font-mono focus:outline-none focus:border-[#3BF282]/50"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="space-y-1">
                <label className="text-slate-400 text-[11px] block font-medium">
                  {isFa ? 'نوع شبکه (Transport):' : 'Network Transport:'}
                </label>
                <select
                  value={network}
                  onChange={e => setNetwork(e.target.value as any)}
                  className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50 cursor-pointer uppercase font-mono"
                >
                  <option value="tcp">TCP</option>
                  <option value="udp">UDP</option>
                </select>
              </div>

              <div className="space-y-1">
                <label className="text-slate-400 text-[11px] block font-medium">
                  {isFa ? 'پروتکل شناسایی شده:' : 'Sniffed Protocol:'}
                </label>
                <select
                  value={protocol}
                  onChange={e => setProtocol(e.target.value)}
                  className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50 cursor-pointer uppercase font-mono"
                >
                  <option value="tls">TLS</option>
                  <option value="http">HTTP</option>
                  <option value="quic">QUIC</option>
                  <option value="bittorrent">BitTorrent</option>
                  <option value="dns">DNS</option>
                </select>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-slate-400 text-[11px] block font-medium">
                {isFa ? 'کلاینت شبیه‌سازی:' : 'Simulated Client:'}
              </label>
              <select
                value={clientId}
                onChange={e => setClientId(e.target.value)}
                className="w-full bg-black/50 border border-white/10 rounded-xl px-3 py-2 text-white focus:outline-none focus:border-[#3BF282]/50 cursor-pointer"
              >
                <option value="All Clients">All Clients (Standard)</option>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>{c.name} ({c.id})</option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => runSimulation()}
              className="w-full py-2.5 rounded-xl bg-[#3BF282] hover:bg-[#32ce6f] text-slate-950 font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md shadow-[#3BF282]/20 mt-2"
            >
              <Play className="w-4 h-4 stroke-[3]" />
              <span>{isFa ? 'اجرای شبیه‌سازی مسیر' : 'Simulate & Trace Route'}</span>
            </button>
          </div>
        </GlassCard>

        {/* Right: Simulation Trace & Verdict */}
        <div className="lg:col-span-7 space-y-4">
          {result ? (
            <GlassCard className="p-5 space-y-4 border-l-4 border-l-[#3BF282]">
              {/* Top Verdict Header */}
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-white/5 text-slate-400">
                      Evaluated @ {result.timestamp}
                    </span>
                    <span className="text-xs font-mono text-[#3BF282] flex items-center gap-1">
                      <Activity className="w-3.5 h-3.5" />
                      {result.latencyAvailable === false ? 'Latency unavailable' : `${result.simulatedLatencyMs}ms simulated`}
                    </span>
                    {result.isLiveServerDecision ? (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40">
                        {isFa ? 'تصمیم زنده هسته Xray' : 'Live Xray Core Decision'}
                      </span>
                    ) : (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40">
                        {isFa ? 'پیش‌بینی موتور قوانین محلی' : 'Local Rule Engine Prediction'}
                      </span>
                    )}
                  </div>

                  <h3 className="text-base font-black text-white mt-1.5 flex items-center gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-xs uppercase font-bold ${
                      result.action === 'DIRECT'
                        ? 'bg-sky-500/20 text-sky-400 border border-sky-500/40'
                        : result.action === 'BLOCK'
                        ? 'bg-rose-500/20 text-rose-400 border border-rose-500/40'
                        : 'bg-[#3BF282]/20 text-[#3BF282] border border-[#3BF282]/40'
                    }`}>
                      {result.action}
                    </span>
                    <span>→</span>
                    <span className="text-[#3BF282]">{result.target}</span>
                  </h3>
                </div>

                <button
                  type="button"
                  onClick={copyResult}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-xs transition-colors"
                >
                  {isCopied ? <Check className="w-3.5 h-3.5 text-[#3BF282]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{isCopied ? 'Copied' : 'JSON'}</span>
                </button>
              </div>

              {/* Winning Rule Summary */}
              <div className="p-3.5 rounded-xl bg-black/40 border border-white/5 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400 font-medium">
                    {isFa ? 'قانون برنده (Winning Match Rule):' : 'Winning Rule:'}
                  </span>
                  <span className="font-mono font-bold text-white px-2 py-0.5 rounded bg-white/10">
                    {result.traceAvailable === false ? 'Priority unavailable' : `Priority #${result.priority}`}
                  </span>
                </div>
                <div className="text-sm font-bold text-white">{result.matchedRuleName}</div>
                <div className="text-[11px] text-slate-300 font-mono flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282]" />
                  {result.reason}
                </div>
                {result.explanation && (
                  <div className="text-[11px] text-slate-400 pt-1 border-t border-white/5">
                    {result.explanation}
                  </div>
                )}
              </div>

              {/* Step by Step Evaluation Trace */}
              <div className="space-y-2">
                <h5 className="font-bold text-white text-xs flex items-center justify-between">
                  <span>{isFa ? 'ردیابی ترتیبی ارزیابی قوانین (Evaluation Trace):' : 'Step-by-Step Rule Evaluation Trace:'}</span>
                  <span className="text-[10px] text-slate-500">{result.traceAvailable === false ? 'Trace unavailable from core API' : `${result.evaluatedRules.length} rules inspected`}</span>
                </h5>

                <div className="space-y-1.5 max-h-72 overflow-y-auto pr-1">
                  {result.evaluatedRules.map((step, sIdx) => {
                    return (
                      <div
                        key={sIdx}
                        className={`p-2.5 rounded-xl text-xs flex items-center justify-between border transition-all ${
                          step.matched 
                            ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200' 
                            : 'bg-black/30 border-white/5 text-slate-400'
                        }`}
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <span className="w-6 h-6 rounded-lg bg-black/50 border border-white/10 flex items-center justify-center font-mono text-[10px] font-bold shrink-0 text-white">
                            {step.priority}
                          </span>
                          <div className="min-w-0">
                            <div className="font-semibold truncate text-white">{step.ruleName}</div>
                            <div className="text-[10px] text-slate-400 truncate">{step.matchDetails}</div>
                          </div>
                        </div>

                        <div className="shrink-0 flex items-center gap-1 font-mono text-[11px]">
                          {step.matched ? (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-bold flex items-center gap-1">
                              <CheckCircle2 className="w-3 h-3" />
                              MATCH
                            </span>
                          ) : (
                            <span className="text-slate-600 text-[10px]">
                              {step.skippedReason || 'Pass'}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </GlassCard>
          ) : (
            <GlassCard className="p-12 text-center space-y-3 border-dashed border-white/10">
              <div className="w-12 h-12 rounded-2xl bg-white/5 text-slate-400 flex items-center justify-center mx-auto">
                <Play className="w-6 h-6" />
              </div>
              <div className="text-sm font-bold text-white">
                {isFa ? 'برای شروع روی اجرای شبیه‌سازی یا یکی از گزینه‌های تستی کلیک کنید' : 'Ready to Simulate Route'}
              </div>
              <p className="text-xs text-slate-400 max-w-sm mx-auto">
                {isFa 
                  ? (simulationError || 'پارامترهای دلخواه را وارد کنید تا وضعیت مسیر و قوانین اولویت‌دار به صورت زنده ارزیابی شوند.')
                  : (simulationError || 'Enter destination criteria on the left or click a quick preset to see how Xray evaluates your routing rules.')}
              </p>
            </GlassCard>
          )}
        </div>
      </div>
    </div>
  );
};
