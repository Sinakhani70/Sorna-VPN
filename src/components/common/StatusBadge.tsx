import React from 'react';

interface StatusBadgeProps {
  status: string;
  size?: 'sm' | 'md';
  pulse?: boolean;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  size = 'md',
  pulse = false
}) => {
  const s = status.toUpperCase();

  let colorClasses = 'bg-slate-500/10 text-slate-400 border-slate-500/20';
  let dotColor = 'bg-slate-400';

  if (['HEALTHY', 'ONLINE', 'ACTIVE', 'CONNECTED', 'COMPLETED', 'SUCCESS'].includes(s)) {
    colorClasses = 'bg-[#3BF282]/10 text-[#3BF282] border-[#3BF282]/25';
    dotColor = 'bg-[#3BF282]';
  } else if (['WARNING', 'DEGRADED', 'EXPIRING', 'TIMEOUT', 'PENDING', 'RUNNING'].includes(s)) {
    colorClasses = 'bg-amber-500/10 text-amber-400 border-amber-500/25';
    dotColor = 'bg-amber-400';
  } else if (['OFFLINE', 'NOT ACTIVATED', 'DISABLED', 'IDLE'].includes(s)) {
    colorClasses = 'bg-slate-500/15 text-slate-400 border-slate-500/25';
    dotColor = 'bg-slate-500';
  } else if (['ERROR', 'FAILED', 'AUTH_FAILED', 'UNREACHABLE', 'PERMISSION_DENIED', 'EXPIRED', 'QUOTA EXCEEDED', 'DEVICE LIMIT', 'SUSPENDED'].includes(s)) {
    colorClasses = 'bg-red-500/10 text-red-400 border-red-500/25';
    dotColor = 'bg-red-400';
  }

  const padding = size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-xs';

  return (
    <span
      className={`inline-flex items-center gap-1.5 font-medium rounded-full border whitespace-nowrap tracking-wide uppercase ${padding} ${colorClasses}`}
    >
      <span
        className={`w-1.5 h-1.5 rounded-full ${dotColor} ${
          pulse && ['HEALTHY', 'ONLINE', 'CONNECTED', 'RUNNING'].includes(s)
            ? 'animate-ping inline-flex'
            : ''
        }`}
      />
      <span>{status}</span>
    </span>
  );
};
