import React from 'react';

interface GlassCardProps {
  children: React.ReactNode;
  className?: string;
  glow?: boolean;
  onClick?: () => void;
  id?: string;
}

export const GlassCard: React.FC<GlassCardProps> = ({
  children,
  className = '',
  glow = false,
  onClick,
  id
}) => {
  return (
    <div
      id={id}
      onClick={onClick}
      className={`relative rounded-2xl transition-all duration-200 ${
        glow
          ? 'bg-[#0E151A]/90 border border-[#3BF282]/35 shadow-[0_0_30px_-5px_rgba(59,242,130,0.18)]'
          : 'bg-[#0E1418]/85 border border-white/[0.08] hover:border-white/[0.15] hover:shadow-[0_12px_30px_-10px_rgba(0,0,0,0.5)]'
      } backdrop-blur-xl ${onClick ? 'cursor-pointer' : ''} ${className}`}
    >
      {/* Subtle top inner light highlight */}
      <div className="absolute inset-x-0 top-0 h-[1px] bg-gradient-to-r from-transparent via-white/[0.08] to-transparent pointer-events-none rounded-t-2xl" />
      {children}
    </div>
  );
};
