import React from 'react';
import { GlassCard } from './GlassCard';

interface MetricCardProps {
  label: string;
  value: string | number;
  subValue?: string;
  change?: string;
  changePositive?: boolean;
  icon?: React.ReactNode;
  accentColor?: string;
  onClick?: () => void;
  id?: string;
}

export const MetricCard: React.FC<MetricCardProps> = ({
  label,
  value,
  subValue,
  change,
  changePositive = true,
  icon,
  accentColor,
  onClick,
  id
}) => {
  const isOrange = accentColor === '#F59E0B' || accentColor === '#F97316' || accentColor === 'orange';
  const colorHex = accentColor || (isOrange ? '#F97316' : '#3BF282');

  return (
    <GlassCard
      id={id}
      onClick={onClick}
      className={`p-4 transition-all duration-200 group ${
        onClick ? 'cursor-pointer hover:border-[#3BF282]/30 hover:shadow-[0_8px_25px_rgba(0,0,0,0.5)]' : ''
      }`}
    >
      <div className="flex items-start justify-between">
        <div>
          <span className="text-[11px] font-semibold text-slate-400 tracking-wide uppercase">
            {label}
          </span>
          <div className="mt-1.5 flex items-baseline gap-2">
            <span className="text-2xl sm:text-3xl font-black tracking-tight text-white font-sans">
              {value}
            </span>
            {subValue && (
              <span className="text-xs text-slate-400 font-mono">
                {subValue}
              </span>
            )}
          </div>
        </div>

        {icon && (
          <div
            className="w-10 h-10 rounded-xl flex items-center justify-center border transition-transform duration-200 group-hover:scale-105"
            style={{
              backgroundColor: `${colorHex}15`,
              borderColor: `${colorHex}35`,
              boxShadow: `0 0 15px -3px ${colorHex}25`,
              color: colorHex
            }}
          >
            {icon}
          </div>
        )}
      </div>

      {change && (
        <div className="mt-2.5 flex items-center gap-1.5 text-xs">
          <span
            className={`font-semibold flex items-center gap-0.5 ${
              changePositive ? 'text-[#3BF282]' : 'text-amber-400'
            }`}
          >
            {change}
          </span>
        </div>
      )}
    </GlassCard>
  );
};

