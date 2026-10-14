import React, { useState } from 'react';
import { Check, Shield, Zap, Radio, Sparkles } from 'lucide-react';

interface ServerCubeProps {
  size?: number;
  className?: string;
  glowColor?: string;
  interactive?: boolean;
}

export const ServerCubeVisual: React.FC<ServerCubeProps> = ({
  size = 230,
  className = '',
  glowColor = '#3BF282',
  interactive = true
}) => {
  const [rotate, setRotate] = useState({ x: 0, y: 0 });

  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!interactive) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width - 0.5) * 20;
    const y = ((e.clientY - rect.top) / rect.height - 0.5) * -20;
    setRotate({ x: y, y: x });
  };

  const handleMouseLeave = () => {
    setRotate({ x: 0, y: 0 });
  };

  return (
    <div 
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      className={`relative flex items-center justify-center select-none perspective-1000 ${className}`} 
      style={{ width: size, height: size }}
    >
      {/* Dynamic Ambient Pulsing Backlight Glow */}
      <div 
        className="absolute inset-0 rounded-full filter blur-2xl opacity-60 animate-pulse-glow pointer-events-none"
        style={{ 
          background: `radial-gradient(circle, ${glowColor} 0%, rgba(56,189,248,0.3) 40%, transparent 70%)` 
        }}
      />

      {/* Outer Holographic Orbit Ring 1 (Rotating in 3D) */}
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
        <div className="w-[120%] h-[120%] rounded-full border border-dashed border-[#3BF282]/30 animate-orbit-ring-1 flex items-center justify-start">
          <div className="w-2.5 h-2.5 rounded-full bg-[#3BF282] shadow-[0_0_10px_#3BF282]" />
        </div>
      </div>

      {/* Inner Holographic Orbit Ring 2 (Rotating opposite) */}
      <div className="absolute inset-0 pointer-events-none flex items-center justify-center">
        <div className="w-[105%] h-[105%] rounded-full border border-[#38BDF8]/25 animate-orbit-ring-2 flex items-center justify-end">
          <div className="w-2 h-2 rounded-full bg-[#38BDF8] shadow-[0_0_8px_#38BDF8]" />
        </div>
      </div>

      {/* Main 3D Floating Server Cube with Tilt */}
      <div 
        className="w-full h-full animate-float relative z-10 transition-transform duration-200 ease-out"
        style={{
          transform: `perspective(600px) rotateX(${rotate.x}deg) rotateY(${rotate.y}deg)`
        }}
      >
        <svg
          viewBox="0 0 200 200"
          className="w-full h-full drop-shadow-[0_20px_45px_rgba(0,0,0,0.95)] overflow-visible"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            {/* Top Face Gradient */}
            <linearGradient id="topFace" x1="100" y1="25" x2="100" y2="95" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#22333E" />
              <stop offset="50%" stopColor="#152128" />
              <stop offset="100%" stopColor="#0B1216" />
            </linearGradient>

            {/* Left Face Gradient */}
            <linearGradient id="leftFace" x1="35" y1="85" x2="100" y2="175" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#17232B" />
              <stop offset="100%" stopColor="#060A0C" />
            </linearGradient>

            {/* Right Face Gradient */}
            <linearGradient id="rightFace" x1="100" y1="85" x2="165" y2="175" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1C2B35" />
              <stop offset="100%" stopColor="#090E12" />
            </linearGradient>

            {/* Neon Green Core Glow */}
            <linearGradient id="coreNeon" x1="100" y1="60" x2="100" y2="140" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#86EFAC" />
              <stop offset="40%" stopColor="#3BF282" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>

            {/* Glowing Border Stroke */}
            <linearGradient id="edgeGlow" x1="30" y1="25" x2="170" y2="175" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#4EFA8A" stopOpacity="0.95" />
              <stop offset="50%" stopColor="#1E2A32" stopOpacity="0.4" />
              <stop offset="100%" stopColor="#3BF282" stopOpacity="0.9" />
            </linearGradient>

            {/* Laser Scanline Linear Gradient */}
            <linearGradient id="laserBeamGrad" x1="0" y1="0" x2="1" y2="0">
              <stop offset="0%" stopColor="#3BF282" stopOpacity="0" />
              <stop offset="50%" stopColor="#3BF282" stopOpacity="0.9" />
              <stop offset="100%" stopColor="#3BF282" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Isometric Cube Base Structure */}
          {/* Top Face */}
          <polygon
            points="100,28 168,64 100,100 32,64"
            fill="url(#topFace)"
            stroke="url(#edgeGlow)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />

          {/* Left Face */}
          <polygon
            points="32,64 100,100 100,168 32,132"
            fill="url(#leftFace)"
            stroke="url(#edgeGlow)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />

          {/* Right Face */}
          <polygon
            points="100,100 168,64 168,132 100,168"
            fill="url(#rightFace)"
            stroke="url(#edgeGlow)"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />

          {/* Top Face Hex Grid & Radiator Mesh */}
          <polygon points="100,42 148,67 100,92 52,67" fill="#090E11" stroke="#3BF282" strokeWidth="0.85" strokeOpacity="0.6" />
          <line x1="78" y1="56" x2="122" y2="79" stroke="#3BF282" strokeWidth="0.8" strokeOpacity="0.75" />
          <line x1="100" y1="44" x2="100" y2="90" stroke="#3BF282" strokeWidth="0.8" strokeOpacity="0.75" />

          {/* Glowing Top Center Processing Core */}
          <circle cx="100" cy="67" r="4.5" fill="#090E11" stroke="#3BF282" strokeWidth="1.5" />
          <circle cx="100" cy="67" r="2.2" fill="#3BF282" className="animate-pulse" />

          {/* Left Face Server Slots & LED Array */}
          <g opacity="0.95">
            <line x1="42" y1="78" x2="92" y2="104" stroke="#1F2D37" strokeWidth="3" strokeLinecap="round" />
            <line x1="42" y1="94" x2="92" y2="120" stroke="#1F2D37" strokeWidth="3" strokeLinecap="round" />
            <line x1="42" y1="110" x2="92" y2="136" stroke="#1F2D37" strokeWidth="3" strokeLinecap="round" />
            <line x1="42" y1="126" x2="92" y2="152" stroke="#1F2D37" strokeWidth="3" strokeLinecap="round" />

            {/* Glowing Activity LEDs (Green, Cyan, Amber) */}
            <circle cx="48" cy="81" r="2" fill="#3BF282" className="animate-pulse" />
            <circle cx="56" cy="85" r="2" fill="#38BDF8" />
            <circle cx="48" cy="97" r="2" fill="#3BF282" />
            <circle cx="56" cy="101" r="2" fill="#3BF282" className="animate-pulse" />
            <circle cx="48" cy="113" r="2" fill="#F59E0B" />
            <circle cx="56" cy="117" r="2" fill="#3BF282" />
            <circle cx="48" cy="129" r="2" fill="#3BF282" />
          </g>

          {/* Right Face: Glowing Holographic Matrix & Sorna "S" Emblem */}
          <polygon
            points="114,106 154,85 154,138 114,159"
            fill="#060A0C"
            stroke="#3BF282"
            strokeWidth="1.3"
            strokeOpacity="0.8"
          />

          {/* Sorna "S" Emblem in Isometric Perspective */}
          <g transform="translate(134, 122) skewY(-28) scale(0.92)">
            <path
              d="M -10,-13 C -4,-17 6,-17 10,-11 C 13,-7 11,2 3,5 L -3,7 C -9,9 -9,16 -4,18 C 2,20 9,17 12,13"
              fill="none"
              stroke="url(#coreNeon)"
              strokeWidth="4.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </g>

          {/* Animated Laser Scanner Traverse Bar on Front Face */}
          <g className="animate-laser-scan">
            <line x1="32" y1="100" x2="168" y2="100" stroke="url(#laserBeamGrad)" strokeWidth="2.5" />
          </g>

          {/* Floating Neon Elevation Base Rings */}
          <ellipse
            cx="100"
            cy="186"
            rx="64"
            ry="18"
            fill="none"
            stroke="#3BF282"
            strokeWidth="1.2"
            strokeOpacity="0.4"
            strokeDasharray="5 4"
          />
          <ellipse
            cx="100"
            cy="192"
            rx="46"
            ry="12"
            fill="none"
            stroke="#38BDF8"
            strokeWidth="0.9"
            strokeOpacity="0.3"
          />
        </svg>
      </div>
    </div>
  );
};

interface LayeredInfrastructureArtProps {
  size?: number;
  className?: string;
}

export const LayeredInfrastructureArt: React.FC<LayeredInfrastructureArtProps> = ({
  size = 210,
  className = ''
}) => {
  return (
    <div className={`relative flex items-center justify-center select-none ${className}`} style={{ width: size, height: size }}>
      {/* Background Soft Pulsing Glow */}
      <div className="absolute inset-4 rounded-full bg-[#3BF282]/20 filter blur-xl animate-pulse-glow pointer-events-none" />

      <div className="w-full h-full relative z-10 flex items-center justify-center">
        <svg
          viewBox="0 0 200 200"
          className="w-full h-full drop-shadow-[0_15px_35px_rgba(0,0,0,0.85)] overflow-visible"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <linearGradient id="layerGradTop" x1="100" y1="20" x2="100" y2="70" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#1E2A30" />
              <stop offset="100%" stopColor="#0E161B" />
            </linearGradient>
            <linearGradient id="layerGradMid" x1="100" y1="60" x2="100" y2="110" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#192329" />
              <stop offset="100%" stopColor="#0A1014" />
            </linearGradient>
            <linearGradient id="layerGradBot" x1="100" y1="100" x2="100" y2="150" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#141C21" />
              <stop offset="100%" stopColor="#070B0D" />
            </linearGradient>
            <linearGradient id="greenGlowLine" x1="30" y1="30" x2="170" y2="170" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#6EE7B7" />
              <stop offset="50%" stopColor="#3BF282" />
              <stop offset="100%" stopColor="#059669" />
            </linearGradient>
          </defs>

          {/* Tier 3 (Bottom Layer) */}
          <g className="animate-float">
            <polygon points="100,120 165,150 100,180 35,150" fill="url(#layerGradBot)" stroke="#3BF282" strokeWidth="1" strokeOpacity="0.45" />
            <polygon points="35,150 100,180 100,188 35,158" fill="#070B0D" stroke="#3BF282" strokeWidth="0.8" strokeOpacity="0.3" />
            <polygon points="100,180 165,150 165,158 100,188" fill="#0A0F12" stroke="#3BF282" strokeWidth="0.8" strokeOpacity="0.3" />
          </g>

          {/* Tier 2 (Middle Layer) */}
          <g className="animate-float-delayed">
            <polygon points="100,75 160,103 100,131 40,103" fill="url(#layerGradMid)" stroke="#3BF282" strokeWidth="1.2" strokeOpacity="0.65" />
            <polygon points="40,103 100,131 100,139 40,111" fill="#080D0F" stroke="#3BF282" strokeWidth="0.8" strokeOpacity="0.4" />
            <polygon points="100,131 160,103 160,111 100,139" fill="#0D1317" stroke="#3BF282" strokeWidth="0.8" strokeOpacity="0.4" />
          </g>

          {/* Tier 1 (Top Layer) */}
          <g className="animate-float">
            <polygon points="100,30 155,56 100,82 45,56" fill="url(#layerGradTop)" stroke="url(#greenGlowLine)" strokeWidth="1.6" />
            <polygon points="45,56 100,82 100,90 45,64" fill="#0D1418" stroke="#3BF282" strokeWidth="0.8" strokeOpacity="0.5" />
            <polygon points="100,82 155,56 155,64 100,90" fill="#141D22" stroke="#3BF282" strokeWidth="0.8" strokeOpacity="0.5" />

            {/* Core Circuit Trace on Top Layer */}
            <circle cx="100" cy="56" r="6" fill="#090E11" stroke="#3BF282" strokeWidth="1.5" />
            <circle cx="100" cy="56" r="3" fill="#3BF282" className="animate-ping" />
            <line x1="100" y1="42" x2="100" y2="50" stroke="#3BF282" strokeWidth="1" />
            <line x1="100" y1="62" x2="100" y2="70" stroke="#3BF282" strokeWidth="1" />
            <line x1="75" y1="56" x2="94" y2="56" stroke="#3BF282" strokeWidth="1" />
            <line x1="106" y1="56" x2="125" y2="56" stroke="#3BF282" strokeWidth="1" />
          </g>

          {/* Vertical Glowing Data Beams between layers */}
          <line x1="60" y1="63" x2="60" y2="108" stroke="#3BF282" strokeWidth="1.2" strokeDasharray="3 2" strokeOpacity="0.85" />
          <line x1="140" y1="63" x2="140" y2="108" stroke="#3BF282" strokeWidth="1.2" strokeDasharray="3 2" strokeOpacity="0.85" />
          <line x1="100" y1="90" x2="100" y2="120" stroke="#3BF282" strokeWidth="1.5" strokeOpacity="0.95" />
        </svg>
      </div>
    </div>
  );
};

interface AtmosphericMountainCardProps {
  className?: string;
  quoteEn?: string;
  quoteFa?: string;
  onActionClick?: () => void;
}

export const AtmosphericMountainCard: React.FC<AtmosphericMountainCardProps> = ({
  className = '',
  quoteEn = 'Secure today. A more open tomorrow.',
  quoteFa = 'امن‌تر امروز، دنیای بازتر فردا.',
  onActionClick
}) => {
  return (
    <div 
      onClick={onActionClick}
      className={`relative overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0A0F13] shadow-2xl transition-all duration-300 hover:border-[#3BF282]/40 cursor-pointer group cyber-card ${className}`}
    >
      {/* Background Mountain Horizon SVG with Aurora and Stars */}
      <div className="absolute inset-0 z-0 overflow-hidden">
        <svg
          viewBox="0 0 400 180"
          preserveAspectRatio="none"
          className="w-full h-full object-cover opacity-95 group-hover:scale-105 transition-transform duration-700"
          fill="none"
        >
          <defs>
            {/* Sky Twilight Gradient */}
            <linearGradient id="skyGrad" x1="200" y1="0" x2="200" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#050E13" />
              <stop offset="35%" stopColor="#08171E" />
              <stop offset="75%" stopColor="#0E232B" />
              <stop offset="100%" stopColor="#060A0D" />
            </linearGradient>

            {/* Back Mountain Silhouette */}
            <linearGradient id="backMountain" x1="200" y1="60" x2="200" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#182A31" />
              <stop offset="100%" stopColor="#0C171C" />
            </linearGradient>

            {/* Front Mountain Silhouette */}
            <linearGradient id="frontMountain" x1="200" y1="90" x2="200" y2="180" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#0E1A1F" />
              <stop offset="100%" stopColor="#060A0C" />
            </linearGradient>

            {/* Aurora / Mist Glow */}
            <radialGradient id="auroraGlow" cx="200" cy="70" r="160" gradientUnits="userSpaceOnUse">
              <stop offset="0%" stopColor="#3BF282" stopOpacity="0.4" />
              <stop offset="50%" stopColor="#0284C7" stopOpacity="0.18" />
              <stop offset="100%" stopColor="#000000" stopOpacity="0" />
            </radialGradient>

            <linearGradient id="meteorTrail" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FFFFFF" stopOpacity="1" />
              <stop offset="40%" stopColor="#3BF282" stopOpacity="0.8" />
              <stop offset="100%" stopColor="#3BF282" stopOpacity="0" />
            </linearGradient>
          </defs>

          {/* Sky Canvas */}
          <rect width="400" height="180" fill="url(#skyGrad)" />

          {/* Animated Aurora Glow Wave */}
          <g className="animate-aurora">
            <ellipse cx="200" cy="65" rx="190" ry="60" fill="url(#auroraGlow)" />
          </g>

          {/* Twinkling Stars */}
          <circle cx="45" cy="25" r="1.1" fill="#FFFFFF" className="animate-star-1" />
          <circle cx="115" cy="18" r="1.4" fill="#FFFFFF" className="animate-star-2" />
          <circle cx="280" cy="22" r="1.2" fill="#FFFFFF" className="animate-star-3" />
          <circle cx="345" cy="38" r="1.5" fill="#3BF282" className="animate-star-1" />
          <circle cx="185" cy="30" r="1" fill="#FFFFFF" className="animate-star-2" />
          <circle cx="225" cy="15" r="0.8" fill="#38BDF8" className="animate-star-3" />
          <circle cx="80" cy="40" r="1.2" fill="#FFFFFF" className="animate-star-2" />

          {/* Animated Shooting Star / Meteor */}
          <g className="animate-meteor" transform="translate(40, -10)">
            <line x1="0" y1="0" x2="45" y2="25" stroke="url(#meteorTrail)" strokeWidth="1.5" strokeLinecap="round" />
            <circle cx="45" cy="25" r="1.5" fill="#FFFFFF" />
          </g>

          {/* Distant Mountain Peak Layer */}
          <polygon points="0,180 0,110 50,85 110,120 170,75 220,105 290,65 350,115 400,90 400,180" fill="url(#backMountain)" />

          {/* Middle Ridges with Light Edge */}
          <path
            d="M0,130 L60,100 L120,135 L190,95 L260,140 L330,85 L400,125 L400,180 L0,180 Z"
            fill="url(#frontMountain)"
            stroke="rgba(59,242,130,0.3)"
            strokeWidth="0.9"
          />

          {/* Foreground Deep Dark Ridge */}
          <polygon points="0,180 0,150 90,125 180,160 270,120 360,155 400,140 400,180" fill="#06090B" />
        </svg>
      </div>

      {/* Dark Vignette Overlay */}
      <div className="absolute inset-0 bg-gradient-to-t from-[#080C0F] via-transparent to-black/35 z-10 pointer-events-none" />

      {/* Content / Quotes in Persian and English */}
      <div className="relative z-20 p-5 flex flex-col justify-end min-h-[140px] text-right">
        <div className="flex items-center justify-between text-xs text-[#3BF282] font-mono mb-1">
          <span className="flex items-center gap-1.5 opacity-90 font-bold" dir="ltr">
            <span className="w-2 h-2 rounded-full bg-[#3BF282] animate-ping" />
            GLOBAL FREEDOM MESH
          </span>
          <span className="text-[10px] text-slate-400 font-mono">100% ENCRYPTED</span>
        </div>
        <p className="text-sm sm:text-base font-extrabold text-white tracking-tight drop-shadow-md">
          {quoteEn}
        </p>
        <p className="text-xs sm:text-sm font-semibold text-slate-300 mt-0.5 drop-shadow font-fa">
          {quoteFa}
        </p>
      </div>
    </div>
  );
};
