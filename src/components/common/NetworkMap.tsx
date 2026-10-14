import React, { useState, useMemo } from 'react';
import { ServerNode } from '../../types';
import { 
  projectGeoToSvg, 
  resolveServerCoordinate, 
  WORLD_LAND_PATH,
  WORLD_BORDERS_PATH,
  WORLD_COUNTRY_PATHS,
  GRATICULE_GRID_PATH,
  EQUATOR_LINE_PATH,
  PRIME_MERIDIAN_PATH,
  GeoCoordinate 
} from './worldMapData';
import { useApp } from '../../context/AppContext';
import { 
  Globe, 
  Zap, 
  Server, 
  Radio, 
  Layers, 
  Navigation,
  Compass,
  MapPin,
  Activity
} from 'lucide-react';

interface NetworkMapProps {
  servers?: ServerNode[];
  activeServerId?: string;
  onSelectServer?: (server: ServerNode) => void;
  className?: string;
  showControls?: boolean;
}

interface ConnectionLink {
  id: string;
  fromId: string;
  toId: string;
  fromName: string;
  toName: string;
  fromCoord: { x: number; y: number; lat: number; lon: number };
  toCoord: { x: number; y: number; lat: number; lon: number };
  protocol: string;
  latencyMs: number | null;
  throughputMbps: number | null;
  status: 'active' | 'standby' | 'warning';
  curveOffset: number;
}

export const NetworkMap: React.FC<NetworkMapProps> = ({
  servers = [],
  activeServerId,
  onSelectServer,
  className = '',
  showControls = true
}) => {
  const { isRtl, language, tunnels } = useApp();
  const [hoveredNode, setHoveredNode] = useState<string | null>(null);
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null);
  const [selectedServerId, setSelectedServerId] = useState<string | null>(activeServerId || null);
  const [hoveredLink, setHoveredLink] = useState<string | null>(null);
  
  // Display toggle layers
  const [showTunnels, setShowTunnels] = useState(true);
  const [showGrid, setShowGrid] = useState(true);
  const [showBorders, setShowBorders] = useState(true);
  const [showLabels, setShowLabels] = useState(true);
  const [activeRegion, setActiveRegion] = useState<'global' | 'mideast-eu' | 'us' | 'asia'>('global');

  // Compute exact projected coordinates for all servers using standard WGS84 cartographic projection
  const serverPoints = useMemo(() => {
    return servers.map((server) => {
      const geo: GeoCoordinate = resolveServerCoordinate(server);
      const projected = projectGeoToSvg(geo.lat, geo.lon, 1000, 500);
      return {
        server,
        geo,
        x: projected.x,
        y: projected.y
      };
    });
  }, [servers]);

  // Draw only registered tunnels with their measured operational status.
  const connectionLinks = useMemo<ConnectionLink[]>(() => tunnels.flatMap(tunnel => {
    const from = serverPoints.find(point => point.server.id === tunnel.entryServerId);
    const to = serverPoints.find(point => point.server.id === tunnel.exitServerId);
    if (!from || !to || from.server.id === to.server.id) return [];
    return [{
      id: tunnel.id, fromId: from.server.id, toId: to.server.id,
      fromName: from.server.name, toName: to.server.name,
      fromCoord: { ...from, lat: from.geo.lat, lon: from.geo.lon },
      toCoord: { ...to, lat: to.geo.lat, lon: to.geo.lon },
      protocol: tunnel.type === 'reverse' ? 'Reverse TLS Bridge' : 'Standard TLS Bridge',
      latencyMs: tunnel.metricsAvailable ? tunnel.latencyMs : null,
      throughputMbps: tunnel.metricsAvailable ? tunnel.rxThroughputMbps : null,
      status: tunnel.status === 'healthy' ? 'active' : 'warning', curveOffset: -30
    }];
  }), [serverPoints, tunnels]);

  // Selected server details object
  const activeSelectedServer = useMemo(() => {
    const id = hoveredNode || selectedServerId || activeServerId;
    if (!id) return null;
    return servers.find(s => s.id === id) || null;
  }, [hoveredNode, selectedServerId, activeServerId, servers]);

  // ViewBox dynamic zoom calculation for specific focus regions
  const viewBoxString = useMemo(() => {
    if (activeRegion === 'mideast-eu') {
      return '420 50 360 260'; // Centered over Iran, Middle East & Europe
    } else if (activeRegion === 'us') {
      return '100 60 300 240'; // Centered over North America
    } else if (activeRegion === 'asia') {
      return '550 70 420 320'; // Centered over Asia & Singapore
    }
    return '0 0 1000 500'; // Full Global Map
  }, [activeRegion]);

  return (
    <div className={`relative w-full overflow-hidden rounded-2xl border border-white/[0.1] bg-[#070B0E] shadow-[0_20px_50px_rgba(0,0,0,0.8)] backdrop-blur-2xl flex flex-col ${className}`}>
      {/* Top Map Header & Controls */}
      <div className="p-3 sm:p-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3 bg-[#0A0F13]/90 z-20">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-xl bg-[#3BF282]/15 text-[#3BF282] border border-[#3BF282]/30 flex items-center justify-center font-bold shadow-[0_0_12px_rgba(59,242,130,0.25)]">
            <Globe className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="text-xs sm:text-sm font-black text-white tracking-tight font-sans">
                {language === 'fa' ? 'نقشه جغرافیایی دقیق جهان و کلاستر مش' : 'Exact Cartographic World Map & Node Topology'}
              </h3>
              <span className="hidden md:inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[10px] font-mono font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#3BF282] animate-ping" />
                {servers.length} {language === 'fa' ? 'سرور فعال' : 'Active Servers'}
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              {language === 'fa' 
                ? 'نقشه واقعی مرزهای قاره‌ها و کشورها (Natural Earth) با تانل‌های تپنده'
                : 'High-precision Natural Earth vector coastlines, country borders & live tunnels'}
            </p>
          </div>
        </div>

        {/* Action Toggles */}
        {showControls && (
          <div className="flex items-center flex-wrap gap-1.5 text-xs">
            {/* Region presets */}
            <div className="flex bg-[#0D1418] p-1 rounded-xl border border-white/[0.08]">
              <button
                type="button"
                onClick={() => setActiveRegion('global')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  activeRegion === 'global' ? 'bg-[#3BF282] text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                {language === 'fa' ? 'جهان' : 'Global'}
              </button>
              <button
                type="button"
                onClick={() => setActiveRegion('mideast-eu')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  activeRegion === 'mideast-eu' ? 'bg-[#3BF282] text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                {language === 'fa' ? 'ایران و اروپا' : 'IR / EU'}
              </button>
              <button
                type="button"
                onClick={() => setActiveRegion('us')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  activeRegion === 'us' ? 'bg-[#3BF282] text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                {language === 'fa' ? 'آمریکا' : 'US'}
              </button>
              <button
                type="button"
                onClick={() => setActiveRegion('asia')}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all ${
                  activeRegion === 'asia' ? 'bg-[#3BF282] text-slate-950 shadow-sm' : 'text-slate-400 hover:text-white'
                }`}
              >
                {language === 'fa' ? 'آسیا' : 'Asia'}
              </button>
            </div>

            {/* Toggle Tunnels */}
            <button
              type="button"
              onClick={() => setShowTunnels(!showTunnels)}
              title={language === 'fa' ? 'نمایش / مخفی‌سازی خطوط تانل' : 'Toggle Tunnel Lines'}
              className={`p-2 rounded-xl border transition-all ${
                showTunnels 
                  ? 'bg-[#3BF282]/15 text-[#3BF282] border-[#3BF282]/30' 
                  : 'bg-white/5 text-slate-400 border-white/10 hover:text-white'
              }`}
            >
              <Zap className="w-3.5 h-3.5" />
            </button>

            {/* Toggle Borders */}
            <button
              type="button"
              onClick={() => setShowBorders(!showBorders)}
              title={language === 'fa' ? 'نمایش / مخفی‌سازی مرز کشورها' : 'Toggle Country Borders'}
              className={`p-2 rounded-xl border transition-all ${
                showBorders 
                  ? 'bg-[#3BF282]/15 text-[#3BF282] border-[#3BF282]/30' 
                  : 'bg-white/5 text-slate-400 border-white/10 hover:text-white'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
            </button>

            {/* Toggle Labels */}
            <button
              type="button"
              onClick={() => setShowLabels(!showLabels)}
              title={language === 'fa' ? 'نمایش / مخفی‌سازی برچسب نودها' : 'Toggle Node Labels'}
              className={`p-2 rounded-xl border transition-all ${
                showLabels 
                  ? 'bg-[#3BF282]/15 text-[#3BF282] border-[#3BF282]/30' 
                  : 'bg-white/5 text-slate-400 border-white/10 hover:text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
            </button>
          </div>
        )}
      </div>

      {/* Main Interactive SVG Map Canvas */}
      <div className="relative w-full bg-[#06090C] overflow-hidden min-h-[360px] sm:min-h-[460px] flex items-center justify-center select-none">
        {/* Subtle Ambient Radial Lighting */}
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_64%_36%,rgba(59,242,130,0.15),transparent_70%)] pointer-events-none" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_28%_40%,rgba(56,189,248,0.08),transparent_60%)] pointer-events-none" />
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_75%_65%,rgba(245,158,11,0.06),transparent_60%)] pointer-events-none" />

        <svg
          viewBox={viewBoxString}
          className="w-full h-full block transition-all duration-700 ease-out"
          style={{ minHeight: '360px', maxHeight: '540px' }}
        >
          <defs>
            {/* Connection Line Gradients */}
            <linearGradient id="tunnelGlowGreen" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#3BF282" stopOpacity="0.9" />
              <stop offset="50%" stopColor="#4EFA8A" stopOpacity="0.6" />
              <stop offset="100%" stopColor="#10B981" stopOpacity="0.9" />
            </linearGradient>

            <linearGradient id="tunnelGlowAmber" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F59E0B" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#3BF282" stopOpacity="0.7" />
              <stop offset="100%" stopColor="#3BF282" stopOpacity="0.95" />
            </linearGradient>

            {/* Matrix dot pattern */}
            <pattern id="worldDotMatrix" x="0" y="0" width="12" height="12" patternUnits="userSpaceOnUse">
              <circle cx="1.5" cy="1.5" r="0.75" fill="#3BF282" fillOpacity="0.08" />
            </pattern>

            {/* Ocean Waves Scanline Pattern */}
            <pattern id="oceanScanlines" x="0" y="0" width="4" height="4" patternUnits="userSpaceOnUse">
              <line x1="0" y1="0" x2="4" y2="0" stroke="#0C151B" strokeWidth="0.5" />
            </pattern>

            {/* Glow Filter for Active Nodes */}
            <filter id="nodeGlow" x="-50%" y="-50%" width="200%" height="200%">
              <feGaussianBlur in="SourceGraphic" stdDeviation="3" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>

            {/* Radar Sweep Radial Gradient */}
            <radialGradient id="radarGlowSweep" cx="0%" cy="0%" r="100%">
              <stop offset="0%" stopColor="#3BF282" stopOpacity="0.4" />
              <stop offset="60%" stopColor="#3BF282" stopOpacity="0.1" />
              <stop offset="100%" stopColor="#3BF282" stopOpacity="0" />
            </radialGradient>
          </defs>

          {/* Ocean Background Canvas & Matrix */}
          <rect width="1000" height="500" fill="#080C0F" />
          <rect width="1000" height="500" fill="url(#oceanScanlines)" opacity="0.5" />
          <rect width="1000" height="500" fill="url(#worldDotMatrix)" />

          {/* Cartographic Graticules (Latitude & Longitude Grid Lines) */}
          {showGrid && (
            <g opacity="0.3">
              <path
                d={GRATICULE_GRID_PATH}
                fill="none"
                stroke="#1E2B35"
                strokeWidth="0.6"
                strokeDasharray="2 3"
              />
              <path
                d={EQUATOR_LINE_PATH}
                fill="none"
                stroke="#3BF282"
                strokeWidth="0.9"
                strokeOpacity="0.45"
              />
              <path
                d={PRIME_MERIDIAN_PATH}
                fill="none"
                stroke="#3BF282"
                strokeWidth="0.8"
                strokeOpacity="0.35"
              />
            </g>
          )}

          {/* Real Natural Earth Continuous Landmass Base */}
          <g className="world-landmass">
            {/* Ambient drop shadow under continents */}
            <path
              d={WORLD_LAND_PATH}
              fill="#06090C"
              transform="translate(1.5, 2.5)"
              opacity="0.85"
            />
            {/* Main Land Polygon */}
            <path
              d={WORLD_LAND_PATH}
              fill="#101920"
              stroke="#243743"
              strokeWidth="0.8"
            />
          </g>

          {/* Interactive Precise Country Geometries */}
          <g className="world-countries">
            {WORLD_COUNTRY_PATHS.map((country, idx) => {
              const isHovered = hoveredCountry === country.name;
              return (
                <path
                  key={`country-${country.id || idx}-${idx}`}
                  d={country.d}
                  fill={isHovered ? '#1A2933' : 'transparent'}
                  stroke={isHovered ? '#3BF282' : 'transparent'}
                  strokeWidth="0.9"
                  className="transition-colors duration-150 cursor-pointer"
                  onMouseEnter={() => setHoveredCountry(country.name)}
                  onMouseLeave={() => setHoveredCountry(null)}
                />
              );
            })}
          </g>

          {/* Country Borders Vector Mesh */}
          {showBorders && (
            <path
              d={WORLD_BORDERS_PATH}
              fill="none"
              stroke="#1C2D38"
              strokeWidth="0.65"
              strokeOpacity="0.8"
              className="pointer-events-none"
            />
          )}

          {/* Coastline Neon Highlighter Glow */}
          <path
            d={WORLD_LAND_PATH}
            fill="none"
            stroke="#3BF282"
            strokeWidth="0.5"
            strokeOpacity="0.22"
            className="pointer-events-none"
          />

          {/* Futuristic HUD Global Radar Scanner Beam centered over Tehran-Frankfurt corridor */}
          <g className="radar-sweep-group pointer-events-none opacity-45">
            <g transform="translate(643, 177)">
              {/* Concentric radar rings */}
              <circle r="75" fill="none" stroke="#3BF282" strokeWidth="0.75" strokeDasharray="4 4" opacity="0.4" />
              <circle r="150" fill="none" stroke="#3BF282" strokeWidth="0.75" strokeDasharray="6 6" opacity="0.25" />
              <circle r="225" fill="none" stroke="#3BF282" strokeWidth="0.5" opacity="0.15" />
              
              {/* Rotating radar scanline */}
              <g className="animate-radar-sweep">
                <path
                  d="M 0 0 L 225 0 A 225 225 0 0 0 195 -105 Z"
                  fill="url(#radarGlowSweep)"
                  opacity="0.6"
                />
                <line x1="0" y1="0" x2="225" y2="0" stroke="#3BF282" strokeWidth="1.5" />
              </g>
            </g>
          </g>

          {/* Connection Lines (Encrypted Tunnels & Relay Bridges) */}
          {showTunnels && (
            <g className="tunnel-connections">
              {connectionLinks.map((link) => {
                const isHovered = hoveredLink === link.id;
                const isAmber = link.id.includes('ir-') || link.fromId.includes('ir-') || link.toId.includes('ir-');
                
                // Calculate quadratic bezier curve midpoint
                const midX = (link.fromCoord.x + link.toCoord.x) / 2;
                const midY = (link.fromCoord.y + link.toCoord.y) / 2 + link.curveOffset;
                const pathD = `M ${link.fromCoord.x} ${link.fromCoord.y} Q ${midX} ${midY} ${link.toCoord.x} ${link.toCoord.y}`;

                return (
                  <g 
                    key={link.id}
                    onMouseEnter={() => setHoveredLink(link.id)}
                    onMouseLeave={() => setHoveredLink(null)}
                    className="cursor-pointer"
                  >
                    {/* Background glow path */}
                    <path
                      d={pathD}
                      fill="none"
                      stroke={isAmber ? '#F59E0B' : '#3BF282'}
                      strokeOpacity={isHovered ? 0.85 : 0.38}
                      strokeWidth={isHovered ? 5.5 : 3.2}
                      strokeLinecap="round"
                    />

                    {/* Main Animated Dashed Tunnel Path */}
                    <path
                      d={pathD}
                      fill="none"
                      stroke={isAmber ? 'url(#tunnelGlowAmber)' : 'url(#tunnelGlowGreen)'}
                      strokeWidth={isHovered ? 3.2 : 2.2}
                      strokeDasharray="8 6"
                      strokeLinecap="round"
                    />

                    {/* Forward Flowing Fast Data Particle Dot with Drop Shadow */}
                    <circle
                      r={isHovered ? 3.8 : 2.8}
                      fill={isAmber ? '#F59E0B' : '#FFFFFF'}
                      className="drop-shadow-[0_0_10px_#3BF282]"
                    >
                      <animateMotion
                        path={pathD}
                        dur={link.latencyMs !== null && link.latencyMs < 50 ? '1.8s' : '2.6s'}
                        repeatCount="indefinite"
                        rotate="auto"
                      />
                    </circle>

                    {/* Second Forward Packet with Offset */}
                    <circle
                      r="2"
                      fill="#3BF282"
                    >
                      <animateMotion
                        path={pathD}
                        dur={link.latencyMs !== null && link.latencyMs < 50 ? '1.8s' : '2.6s'}
                        begin="0.9s"
                        repeatCount="indefinite"
                        rotate="auto"
                      />
                    </circle>

                    {/* Return Data Particle Dot */}
                    <circle
                      r="2"
                      fill={isAmber ? '#FBBF24' : '#38BDF8'}
                    >
                      <animateMotion
                        path={pathD}
                        dur="2.4s"
                        repeatCount="indefinite"
                        keyPoints="1;0"
                        keyTimes="0;1"
                        rotate="auto"
                      />
                    </circle>

                    {/* Tunnel Metrics Badge on Curve Midpoint */}
                    {showLabels && (
                      <g transform={`translate(${midX}, ${midY})`}>
                        <rect
                          x="-38"
                          y="-10"
                          width="76"
                          height="18"
                          rx="9"
                          fill="#080D10"
                          fillOpacity="0.94"
                          stroke={isHovered ? '#3BF282' : isAmber ? '#F59E0B' : 'rgba(255,255,255,0.18)'}
                          strokeWidth="1"
                        />
                        <text
                          x="0"
                          y="2.5"
                          textAnchor="middle"
                          fill={isAmber ? '#FBBF24' : '#3BF282'}
                          fontSize="8"
                          fontFamily="monospace"
                          fontWeight="700"
                        >
                          ⚡ {link.latencyMs === null ? '—' : `${link.latencyMs}ms`} • {link.throughputMbps === null ? '—' : `${link.throughputMbps}M`}
                        </text>
                      </g>
                    )}
                  </g>
                );
              })}
            </g>
          )}

          {/* Server Nodes (Precise Geographic Pins & Pulsating Rings) */}
          <g className="server-nodes">
            {serverPoints.map(({ server, geo, x, y }) => {
              const isSelected = (selectedServerId === server.id) || (activeServerId === server.id);
              const isHovered = hoveredNode === server.id;
              const isWarning = server.status === 'warning' || server.role === 'ENTRY';
              const nodeColor = isWarning ? '#F59E0B' : '#3BF282';

              return (
                <g
                  key={server.id}
                  className="cursor-pointer transition-all duration-300"
                  onMouseEnter={() => setHoveredNode(server.id)}
                  onMouseLeave={() => setHoveredNode(null)}
                  onClick={() => {
                    setSelectedServerId(server.id);
                    if (onSelectServer) onSelectServer(server);
                  }}
                  transform={`translate(${x}, ${y})`}
                >
                  {/* Ping Radar Waves */}
                  <circle
                    r={isSelected || isHovered ? 26 : 15}
                    fill={nodeColor}
                    fillOpacity="0.14"
                    className="animate-ping"
                    style={{ animationDuration: isWarning ? '1.8s' : '2.5s' }}
                  />
                  
                  {/* Outer Concentric Halo */}
                  <circle
                    r={isSelected || isHovered ? 13 : 8.5}
                    fill="#080D10"
                    stroke={nodeColor}
                    strokeWidth={isSelected ? 2.5 : 1.6}
                    strokeOpacity={0.95}
                    filter="url(#nodeGlow)"
                  />

                  {/* Core Bright LED */}
                  <circle
                    r={isSelected || isHovered ? 5.5 : 3.8}
                    fill={nodeColor}
                  />

                  {/* Node Name & Latency Tag Badge */}
                  {showLabels && (
                    <g 
                      transform={`translate(${x > 800 ? -125 : 14}, ${y > 400 ? -22 : -10})`}
                      className="transition-transform duration-200"
                    >
                      {/* Badge Background Box */}
                      <rect
                        x="0"
                        y="0"
                        width={server.name.length * 6.5 + 48}
                        height="22"
                        rx="6"
                        fill="#090E12"
                        fillOpacity="0.95"
                        stroke={isSelected ? '#3BF282' : isHovered ? nodeColor : 'rgba(255,255,255,0.2)'}
                        strokeWidth={isSelected || isHovered ? 1.5 : 1}
                        className="shadow-lg"
                      />

                      {/* Small Role Indicator Dot */}
                      <circle
                        cx="8"
                        cy="11"
                        r="2.5"
                        fill={nodeColor}
                      />

                      {/* Server Name */}
                      <text
                        x="16"
                        y="14.5"
                        fill="#FFFFFF"
                        fontSize="9.5"
                        fontFamily="'JetBrains Mono', monospace"
                        fontWeight="700"
                        letterSpacing="-0.2px"
                      >
                        {server.name}
                      </text>

                      {/* Latency ms */}
                      <text
                        x={server.name.length * 6.5 + 18}
                        y="14.5"
                        fill={nodeColor}
                        fontSize="8.5"
                        fontFamily="'JetBrains Mono', monospace"
                        fontWeight="800"
                      >
                        {server.latencyAvailable === false ? '—' : `${server.latencyMs}ms`}
                      </text>
                    </g>
                  )}
                </g>
              );
            })}
          </g>
        </svg>

        {/* Hovered Country Tooltip Indicator */}
        {hoveredCountry && !activeSelectedServer && (
          <div className={`absolute bottom-4 ${isRtl ? 'right-4' : 'left-4'} z-30 px-3 py-1.5 rounded-xl bg-[#090E12]/90 border border-[#3BF282]/30 text-white text-xs font-mono flex items-center gap-2 shadow-xl backdrop-blur-md`}>
            <MapPin className="w-3.5 h-3.5 text-[#3BF282]" />
            <span className="font-bold">{hoveredCountry}</span>
          </div>
        )}

        {/* Floating Detail Card for Hovered or Selected Server */}
        {activeSelectedServer && (
          <div 
            className={`absolute top-4 ${isRtl ? 'left-4' : 'right-4'} z-30 w-72 bg-[#0B1014]/95 border border-white/[0.12] rounded-2xl p-3.5 shadow-2xl backdrop-blur-xl animate-in fade-in duration-200`}
            dir={isRtl ? 'rtl' : 'ltr'}
          >
            <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
              <div className="flex items-center gap-2">
                <span className="w-2.5 h-2.5 rounded-full bg-[#3BF282] animate-ping" />
                <span className="font-bold text-white text-xs font-mono">{activeSelectedServer.name}</span>
              </div>
              <span className={`px-2 py-0.5 rounded-full text-[10px] font-mono font-bold ${
                activeSelectedServer.role === 'ENTRY' 
                  ? 'bg-amber-500/15 text-amber-300 border border-amber-500/30' 
                  : 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/30'
              }`}>
                {activeSelectedServer.role || 'EXIT NODE'}
              </span>
            </div>

            <div className="mt-2.5 space-y-1.5 text-[11px] font-mono">
              <div className="flex items-center justify-between text-slate-300">
                <span className="text-slate-400">{language === 'fa' ? 'موقعیت جغرافیایی:' : 'Geo Location:'}</span>
                <span className="text-white font-semibold">
                  {activeSelectedServer.city || activeSelectedServer.country} ({activeSelectedServer.countryCode})
                </span>
              </div>

              <div className="flex items-center justify-between text-slate-300">
                <span className="text-slate-400">{language === 'fa' ? 'آدرس آی‌پی:' : 'IPv4 Address:'}</span>
                <span className="text-[#3BF282]" dir="ltr">{activeSelectedServer.ip}</span>
              </div>

              <div className="flex items-center justify-between text-slate-300">
                <span className="text-slate-400">{language === 'fa' ? 'پینگ / تأخیر:' : 'Latency / Ping:'}</span>
                <span className="text-[#3BF282] font-bold" dir="ltr">{activeSelectedServer.latencyAvailable === false ? '—' : `${activeSelectedServer.latencyMs} ms`}</span>
              </div>

              <div className="flex items-center justify-between text-slate-300">
                <span className="text-slate-400">{language === 'fa' ? 'پهنای‌باند (RX/TX):' : 'Throughput (RX/TX):'}</span>
                <span className="text-white" dir="ltr">{activeSelectedServer.networkMetricsAvailable === false ? '—' : `${activeSelectedServer.networkRxMbps} / ${activeSelectedServer.networkTxMbps} Mbps`}</span>
              </div>

              <div className="flex items-center justify-between text-slate-300 pt-1 border-t border-white/[0.06]">
                <span className="text-slate-400">{language === 'fa' ? 'بار پردازنده / رم:' : 'CPU / RAM Load:'}</span>
                <span className="text-slate-300" dir="ltr">CPU {activeSelectedServer.cpuMetricsAvailable === false ? '—' : `${activeSelectedServer.cpuUsage}%`} • RAM {activeSelectedServer.ramUsage}%</span>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Map Bottom Legend & Status Bar */}
      <div className="p-3 sm:px-4 sm:py-2.5 bg-[#080C0F] border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3 text-xs z-10">
        <div className="flex flex-wrap items-center gap-4 text-[11px]">
          {/* Online Node */}
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-[#3BF282] shadow-[0_0_8px_#3BF282]" />
            <span className="text-slate-300 font-medium">
              {language === 'fa' ? 'سرور خروجی آنلاین (Online Exit Node)' : 'Online Exit Node'}
            </span>
          </div>

          {/* Entry Relay */}
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-amber-400 shadow-[0_0_8px_#F59E0B]" />
            <span className="text-slate-300 font-medium">
              {language === 'fa' ? 'رله داخلی / اینباند ورودی (Domestic Entry Relay)' : 'Domestic Entry Relay'}
            </span>
          </div>

          {/* Encrypted Tunnel */}
          <div className="flex items-center gap-2 border-r border-white/10 pr-3 sm:border-r-0 sm:pr-0">
            <span className="w-4 h-0.5 border-t-2 border-dashed border-[#3BF282]" />
            <span className="text-slate-400 font-mono">
              {language === 'fa' ? 'تانل رمزنگاری‌شده فعال (Encrypted Mesh)' : 'Encrypted Mesh'}
            </span>
          </div>
        </div>

        {/* Global Coordinates Status Note */}
        <div className="hidden lg:flex items-center gap-2 text-[11px] text-slate-500 font-mono" dir="ltr">
          <Navigation className="w-3 h-3 text-[#3BF282]" />
          <span>WGS84 Natural Earth Projection • Tehran (35.68° N, 51.38° E) ➔ Frankfurt (50.11° N, 8.68° E)</span>
        </div>
      </div>
    </div>
  );
};
