import React from 'react';
import { Server, ArrowRight, ShieldCheck, Zap } from 'lucide-react';
import { TunnelNode } from '../../types';
import { StatusBadge } from './StatusBadge';

interface TunnelTopologyProps {
  tunnel?: TunnelNode;
  tunnels?: TunnelNode[];
  onRestart?: () => void;
  className?: string;
}

export const TunnelTopology: React.FC<TunnelTopologyProps> = ({
  tunnel,
  tunnels,
  onRestart,
  className = ''
}) => {
  const activeTunnel = tunnel || (tunnels && tunnels.length > 0 ? tunnels[0] : null);

  if (!activeTunnel) {
    return (
      <div className={`p-4 rounded-xl border border-white/[0.08] bg-[#12181C]/90 text-center text-xs text-slate-400 ${className}`}>
        No active relay tunnel configured.
      </div>
    );
  }

  const name = activeTunnel.name || 'Relay Tunnel Bridge';
  const type = activeTunnel.type || 'reverse';
  const status = activeTunnel.status || 'offline';
  const entryName = activeTunnel.entryServerName || 'Domestic Relay';
  const exitName = activeTunnel.exitServerName || 'Foreign Exit Node';
  const available = activeTunnel.metricsAvailable !== false;
  const latency = available ? `${activeTunnel.latencyMs}ms` : '—';
  const jitter = available ? `${activeTunnel.jitterMs}ms` : '—';
  const packetLoss = available ? `${activeTunnel.packetLossPercent}%` : '—';
  const rx = available ? activeTunnel.rxThroughputMbps : '—';
  const tx = available ? activeTunnel.txThroughputMbps : '—';
  const uptime = activeTunnel.uptime || '—';
  const lastHandshake = activeTunnel.lastHandshake || '—';

  return (
    <div className={`p-4 rounded-xl border border-white/[0.08] bg-[#12181C]/90 backdrop-blur-md ${className}`}>
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/[0.08]">
        <div className="flex items-center gap-2">
          <Zap className="w-4 h-4 text-[#3BF282]" />
          <span className="font-semibold text-white tracking-tight">{name}</span>
          <span className="text-xs px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono uppercase">
            {type} Tunnel
          </span>
        </div>
        <div className="flex items-center gap-2">
          <StatusBadge status={status} size="sm" pulse={status === 'healthy'} />
          {onRestart && (
            <button
              onClick={onRestart}
              className="text-xs px-2.5 py-1 rounded bg-white/5 hover:bg-white/10 text-slate-300 transition-colors border border-white/10"
            >
              Restart Bridge
            </button>
          )}
        </div>
      </div>

      {/* Logical Node Flow Diagram: Entry -> Tunnel Bridge -> Exit (Always LTR logical flow for technical clarity) */}
      <div className="my-5 p-4 rounded-lg bg-black/40 border border-white/5" dir="ltr">
        <div className="flex flex-col md:flex-row items-center justify-between gap-4">
          {/* 1. Entry Relay Node */}
          <div className="flex-1 w-full md:w-auto p-3 rounded-lg bg-[#161E24] border border-white/10 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs text-amber-400 font-medium mb-1">
              <Server className="w-3.5 h-3.5" />
              <span>ENTRY RELAY</span>
            </div>
            <div className="text-sm font-bold text-white font-mono">{entryName}</div>
            <div className="text-xs text-slate-400 mt-0.5">Domestic Node / Proxy Inbound</div>
          </div>

          {/* 2. Middle Encrypted Bridge */}
          <div className="flex flex-col items-center justify-center px-2 py-1">
            <div className="flex items-center gap-1 text-[#3BF282]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] animate-ping" />
              <ArrowRight className="w-4 h-4" />
              <ShieldCheck className="w-4 h-4 text-[#3BF282]" />
              <ArrowRight className="w-4 h-4" />
              <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] animate-ping" />
            </div>
            <span className="text-[11px] font-mono text-[#3BF282] mt-1">
              {type === 'reverse' ? 'Reverse TLS Bridge' : 'Direct Multiplex Socket'}
            </span>
            <span className="text-[10px] text-slate-400">
              Ping: <span className="font-mono text-white">{latency}</span> • Jitter: {jitter}
            </span>
          </div>

          {/* 3. Exit Server Node */}
          <div className="flex-1 w-full md:w-auto p-3 rounded-lg bg-[#161E24] border border-white/10 text-center">
            <div className="flex items-center justify-center gap-1.5 text-xs text-[#3BF282] font-medium mb-1">
              <Server className="w-3.5 h-3.5" />
              <span>
                {activeTunnel.exitServerNames && activeTunnel.exitServerNames.length > 1
                  ? `INTERNET EXITS (${activeTunnel.exitServerNames.length} NODES)`
                  : 'INTERNET EXIT'}
              </span>
            </div>
            {activeTunnel.exitServerNames && activeTunnel.exitServerNames.length > 1 ? (
              <div className="space-y-1 my-1">
                <div className="flex flex-wrap items-center justify-center gap-1">
                  {activeTunnel.exitServerNames.map((sn, idx) => (
                    <span key={idx} className="px-2 py-0.5 rounded bg-black/50 border border-white/10 text-white font-mono text-xs font-semibold">
                      {sn}
                    </span>
                  ))}
                </div>
                <div className="text-[10px] text-[#3BF282] font-mono">
                  Strategy: {activeTunnel.multiExitStrategy || 'round-robin'}
                </div>
              </div>
            ) : (
              <div className="text-sm font-bold text-white font-mono">{exitName}</div>
            )}
            <div className="text-xs text-slate-400 mt-0.5">Foreign VPS / Uncensored Egress</div>
          </div>
        </div>
      </div>

      {/* Real-time Telemetry Stats Grid */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs pt-1">
        <div className="bg-white/5 p-2 rounded border border-white/5">
          <div className="text-slate-400">Packet Loss</div>
          <div className="font-mono font-semibold text-white mt-0.5">{packetLoss}</div>
        </div>
        <div className="bg-white/5 p-2 rounded border border-white/5">
          <div className="text-slate-400">Throughput (RX/TX)</div>
          <div className="font-mono font-semibold text-white mt-0.5">
            {rx} / {tx} <span className="text-[10px] text-slate-400">Mbps</span>
          </div>
        </div>
        <div className="bg-white/5 p-2 rounded border border-white/5">
          <div className="text-slate-400">Bridge Uptime</div>
          <div className="font-mono font-semibold text-white mt-0.5">{uptime}</div>
        </div>
        <div className="bg-white/5 p-2 rounded border border-white/5">
          <div className="text-slate-400">Last Handshake</div>
          <div className="font-mono font-semibold text-[#3BF282] mt-0.5">{lastHandshake}</div>
        </div>
      </div>
    </div>
  );
};
