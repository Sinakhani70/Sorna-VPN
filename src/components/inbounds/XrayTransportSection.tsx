import React, { useState } from 'react';
import { 
  XrayTransportType, 
  XrayTransportSettings, 
  XrayProtocolType 
} from '../../types/xray';
import { getCompatibleTransports } from '../../services/xrayCapabilities';
import { 
  Network, 
  Layers, 
  Check, 
  ChevronDown, 
  ChevronUp, 
  Sparkles, 
  Radio, 
  Globe 
} from 'lucide-react';

interface Props {
  protocol: XrayProtocolType;
  transportSettings: XrayTransportSettings;
  language: 'en' | 'fa';
  onChange: (updated: XrayTransportSettings) => void;
}

export const XrayTransportSection: React.FC<Props> = ({
  protocol,
  transportSettings,
  language,
  onChange
}) => {
  const [showAdvanced, setShowAdvanced] = useState(false);
  const compatibleTransports = getCompatibleTransports(protocol);

  const handleSelectTransport = (net: XrayTransportType) => {
    // Preserve other transport settings, update active type
    onChange({
      ...transportSettings,
      type: net,
      // Initialize sub-settings if missing
      tcp: transportSettings.tcp || { headerType: 'none' },
      ws: transportSettings.ws || { path: '/stream', host: '' },
      grpc: transportSettings.grpc || { serviceName: `${protocol}-grpc`, multiMode: true },
      httpupgrade: transportSettings.httpupgrade || { path: '/stream-upgrade', host: '' },
      xhttp: transportSettings.xhttp || { path: '/xhttp-stream', host: '', mode: 'auto' },
      mkcp: transportSettings.mkcp || {
        mtu: 1350,
        tti: 50,
        uplinkCapacity: 5,
        downlinkCapacity: 20,
        congestion: false,
        readBufferSize: 2,
        writeBufferSize: 2,
        headerType: 'none'
      }
    });
  };

  const updateTcp = (updates: Partial<typeof transportSettings.tcp>) => {
    onChange({
      ...transportSettings,
      tcp: { ...transportSettings.tcp, headerType: 'none', ...updates }
    });
  };

  const updateWs = (updates: Partial<typeof transportSettings.ws>) => {
    onChange({
      ...transportSettings,
      ws: { path: '/stream', host: '', ...transportSettings.ws, ...updates }
    });
  };

  const updateGrpc = (updates: Partial<typeof transportSettings.grpc>) => {
    onChange({
      ...transportSettings,
      grpc: { serviceName: 'grpc-service', ...transportSettings.grpc, ...updates }
    });
  };

  const updateHttpUpgrade = (updates: Partial<typeof transportSettings.httpupgrade>) => {
    onChange({
      ...transportSettings,
      httpupgrade: { path: '/stream-upgrade', host: '', ...transportSettings.httpupgrade, ...updates }
    });
  };

  const updateXhttp = (updates: Partial<typeof transportSettings.xhttp>) => {
    onChange({
      ...transportSettings,
      xhttp: { path: '/xhttp-stream', host: '', mode: 'auto', ...transportSettings.xhttp, ...updates }
    });
  };

  const updateMkcp = (updates: Partial<typeof transportSettings.mkcp>) => {
    onChange({
      ...transportSettings,
      mkcp: {
        mtu: 1350,
        tti: 50,
        uplinkCapacity: 5,
        downlinkCapacity: 20,
        congestion: false,
        readBufferSize: 2,
        writeBufferSize: 2,
        headerType: 'none',
        ...transportSettings.mkcp,
        ...updates
      }
    });
  };

  const currentType = transportSettings.type;

  return (
    <div className="space-y-4">
      <div>
        <h4 className="text-sm font-bold text-white flex items-center gap-2">
          <Network className="w-4 h-4 text-[#3BF282]" />
          <span>{language === 'fa' ? 'لایه انتقال و شبکه (Transport / Stream Network)' : 'Transport & Stream Network'}</span>
        </h4>
        <p className="text-xs text-slate-400 mt-0.5">
          {language === 'fa' 
            ? 'پروتکل لایه حامل زیرین جهت انتقال بارهای ترافیکی، سازگاری با CDN یا عبور از فیلترینگ' 
            : 'Select the underlying transmission framing mechanism (RAW TCP, WebSocket, gRPC multiplexing, or XHTTP).'}
        </p>
      </div>

      {/* Transport Selection Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
        {[
          { id: 'tcp', name: 'TCP / RAW', sub: 'Low Overhead / Direct', desc: 'Direct stream, ideal for REALITY & TLS' },
          { id: 'ws', name: 'WebSocket', sub: 'CDN Compatible', desc: 'Standard HTTP/1.1 upgrade, works behind Cloudflare' },
          { id: 'grpc', name: 'gRPC', sub: 'HTTP/2 Multiplexing', desc: 'Concurrent sub-channels on a single TCP pipe' },
          { id: 'httpupgrade', name: 'HTTPUpgrade', sub: 'Fast Native Upgrade', desc: 'Lighter than standard WebSocket proxying' },
          { id: 'xhttp', name: 'XHTTP / SplitHTTP', sub: 'Next-Gen Streaming', desc: 'Split HTTP/3 streams, resistant to QoS shaping' },
          { id: 'mkcp', name: 'mKCP', sub: 'UDP Accelerated', desc: 'KCP protocol over UDP with packet loss recovery' },
        ].map(item => {
          const isCompatible = compatibleTransports.includes(item.id as XrayTransportType);
          const isSelected = currentType === item.id;

          return (
            <button
              key={item.id}
              type="button"
              disabled={!isCompatible}
              onClick={() => handleSelectTransport(item.id as XrayTransportType)}
              className={`p-3 rounded-xl border text-left transition-all relative ${
                isSelected 
                  ? 'bg-[#3BF282]/15 border-[#3BF282] text-white shadow-sm' 
                  : isCompatible
                    ? 'bg-black/30 border-white/10 text-slate-400 hover:text-white hover:border-white/20'
                    : 'bg-black/10 border-white/5 text-slate-600 opacity-40 cursor-not-allowed'
              }`}
            >
              <div className="flex items-center justify-between font-bold text-xs text-white">
                <span>{item.name}</span>
                {isSelected && <Check className="w-3.5 h-3.5 text-[#3BF282]" />}
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5 font-medium">{item.sub}</div>
              <div className="text-[9px] text-slate-500 mt-1 line-clamp-1">{item.desc}</div>
            </button>
          );
        })}
      </div>

      {/* Transport Specific Settings Panel */}
      <div className="p-4 rounded-xl bg-black/40 border border-white/10 text-xs space-y-3">
        {/* TCP Settings */}
        {currentType === 'tcp' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-white text-xs">TCP Header Masquerading</span>
              <span className="text-[10px] text-slate-400 font-mono">Stream: RAW Direct</span>
            </div>
            <div>
              <label className="block text-slate-400 font-semibold mb-1">Header Type</label>
              <select
                value={transportSettings.tcp?.headerType || 'none'}
                onChange={(e) => updateTcp({ headerType: e.target.value as any })}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              >
                <option value="none">None (Standard RAW Binary Stream — Recommended for REALITY/TLS)</option>
                <option value="http">HTTP Request Obfuscation (Fake HTTP GET Header)</option>
              </select>
            </div>

            {transportSettings.tcp?.headerType === 'http' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-white/10">
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">HTTP Path</label>
                  <input
                    type="text"
                    value={transportSettings.tcp?.httpPath?.[0] || '/'}
                    onChange={(e) => updateTcp({ httpPath: [e.target.value] })}
                    className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-400 font-semibold mb-1">HTTP Host Header</label>
                  <input
                    type="text"
                    value={transportSettings.tcp?.httpHost?.[0] || 'example.com'}
                    onChange={(e) => updateTcp({ httpHost: [e.target.value] })}
                    className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono"
                  />
                </div>
              </div>
            )}
          </div>
        )}

        {/* WebSocket Settings */}
        {currentType === 'ws' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  {language === 'fa' ? 'مسیر وب‌سوکت (Path)' : 'WebSocket Path'}
                </label>
                <input
                  type="text"
                  value={transportSettings.ws?.path || '/stream'}
                  onChange={(e) => updateWs({ path: e.target.value })}
                  placeholder="/vless-stream"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  {language === 'fa' ? 'هاست هدر (Host Header)' : 'Host Header (SNI/Domain)'}
                </label>
                <input
                  type="text"
                  value={transportSettings.ws?.host || ''}
                  onChange={(e) => updateWs({ host: e.target.value })}
                  placeholder="e.g. cdn.sorna-infra.net"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <div>
                <div className="font-semibold text-white">0-RTT Early Data</div>
                <div className="text-[10px] text-slate-400">Enables 0-RTT latency reduction over Cloudflare edge CDN</div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!transportSettings.ws?.earlyData}
                  onChange={(e) => updateWs({ earlyData: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-8 h-4 bg-slate-800 rounded-full peer peer-checked:bg-[#3BF282] peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all"></div>
              </label>
            </div>
          </div>
        )}

        {/* gRPC Settings */}
        {currentType === 'grpc' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  {language === 'fa' ? 'نام سرویس gRPC (Service Name)' : 'gRPC Service Name'}
                </label>
                <input
                  type="text"
                  value={transportSettings.grpc?.serviceName || `${protocol}-grpc`}
                  onChange={(e) => updateGrpc({ serviceName: e.target.value })}
                  placeholder="e.g. vless-grpc-service"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>

              <div>
                <label className="block text-slate-400 font-semibold mb-1">
                  {language === 'fa' ? 'مرجع اعتبار (Authority)' : 'Authority (Optional)'}
                </label>
                <input
                  type="text"
                  value={transportSettings.grpc?.authority || ''}
                  onChange={(e) => updateGrpc({ authority: e.target.value })}
                  placeholder="e.g. grpc.sorna-infra.net"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-white/10">
              <div>
                <div className="font-semibold text-white">Multi-Mode gRPC</div>
                <div className="text-[10px] text-slate-400">Accept both single connection and multi-stream sub-protocols</div>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!transportSettings.grpc?.multiMode}
                  onChange={(e) => updateGrpc({ multiMode: e.target.checked })}
                  className="sr-only peer"
                />
                <div className="w-8 h-4 bg-slate-800 rounded-full peer peer-checked:bg-[#3BF282] peer-checked:after:translate-x-full after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:rounded-full after:h-3 after:w-3 after:transition-all"></div>
              </label>
            </div>
          </div>
        )}

        {/* HTTPUpgrade Settings */}
        {currentType === 'httpupgrade' && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-slate-400 font-semibold mb-1">Upgrade Path</label>
              <input
                type="text"
                value={transportSettings.httpupgrade?.path || '/stream-upgrade'}
                onChange={(e) => updateHttpUpgrade({ path: e.target.value })}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-slate-400 font-semibold mb-1">Host Header</label>
              <input
                type="text"
                value={transportSettings.httpupgrade?.host || ''}
                onChange={(e) => updateHttpUpgrade({ host: e.target.value })}
                placeholder="domain.com"
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
              />
            </div>
          </div>
        )}

        {/* XHTTP Settings */}
        {currentType === 'xhttp' && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">XHTTP Path</label>
                <input
                  type="text"
                  value={transportSettings.xhttp?.path || '/xhttp-stream'}
                  onChange={(e) => updateXhttp({ path: e.target.value })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Host Header</label>
                <input
                  type="text"
                  value={transportSettings.xhttp?.host || ''}
                  onChange={(e) => updateXhttp({ host: e.target.value })}
                  placeholder="domain.com"
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">XHTTP Mode</label>
                <select
                  value={transportSettings.xhttp?.mode || 'auto'}
                  onChange={(e) => updateXhttp({ mode: e.target.value as any })}
                  className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono focus:border-[#3BF282] focus:outline-none"
                >
                  <option value="auto">Auto (Adaptive)</option>
                  <option value="stream-up">stream-up (Multiplexed Upload)</option>
                  <option value="stream-one">stream-one (Single Stream)</option>
                  <option value="packet-up">packet-up (Datagram Mode)</option>
                </select>
              </div>
            </div>
          </div>
        )}

        {/* mKCP Settings */}
        {currentType === 'mkcp' && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <label className="block text-slate-400 font-semibold mb-1">MTU</label>
                <input
                  type="number"
                  value={transportSettings.mkcp?.mtu || 1350}
                  onChange={(e) => updateMkcp({ mtu: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">TTI (ms)</label>
                <input
                  type="number"
                  value={transportSettings.mkcp?.tti || 50}
                  onChange={(e) => updateMkcp({ tti: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Uplink (MB)</label>
                <input
                  type="number"
                  value={transportSettings.mkcp?.uplinkCapacity || 5}
                  onChange={(e) => updateMkcp({ uplinkCapacity: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono"
                />
              </div>
              <div>
                <label className="block text-slate-400 font-semibold mb-1">Downlink (MB)</label>
                <input
                  type="number"
                  value={transportSettings.mkcp?.downlinkCapacity || 20}
                  onChange={(e) => updateMkcp({ downlinkCapacity: Number(e.target.value) })}
                  className="w-full px-2.5 py-1.5 rounded bg-[#0D1216] border border-white/10 text-white font-mono"
                />
              </div>
            </div>
            <div>
              <label className="block text-slate-400 font-semibold mb-1">Header Obfuscation</label>
              <select
                value={transportSettings.mkcp?.headerType || 'none'}
                onChange={(e) => updateMkcp({ headerType: e.target.value as any })}
                className="w-full px-3 py-2 rounded-lg bg-[#0D1216] border border-white/10 text-white font-mono"
              >
                <option value="none">None</option>
                <option value="wechat-video">WeChat Video Obfuscation</option>
                <option value="dtls">DTLS 1.2 Handshake</option>
                <option value="wireguard">WireGuard Packet Framing</option>
              </select>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
