import React from 'react';
import { Clock, AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';

interface ExpiryCountdownProps {
  expiresAt?: string;
  language?: string;
  className?: string;
  showIcon?: boolean;
}

export function calculateDaysRemaining(expiresAt?: string): {
  days: number;
  hours: number;
  isExpired: boolean;
  isUnlimited: boolean;
  totalHours: number;
} {
  if (!expiresAt) {
    return { days: 99999, hours: 0, isExpired: false, isUnlimited: true, totalHours: 999999 };
  }

  const expiryTime = new Date(expiresAt).getTime();
  if (isNaN(expiryTime)) {
    return { days: 0, hours: 0, isExpired: false, isUnlimited: true, totalHours: 0 };
  }

  const now = Date.now();
  const diffMs = expiryTime - now;

  if (diffMs <= 0) {
    const passedDays = Math.abs(Math.floor(diffMs / (1000 * 60 * 60 * 24)));
    return { days: passedDays, hours: 0, isExpired: true, isUnlimited: false, totalHours: 0 };
  }

  const totalHours = Math.floor(diffMs / (1000 * 60 * 60));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;

  return { days, hours, isExpired: false, isUnlimited: false, totalHours };
}

export const ExpiryCountdownBadge: React.FC<ExpiryCountdownProps> = ({
  expiresAt,
  language = 'fa',
  className = '',
  showIcon = true
}) => {
  const isFa = language === 'fa';
  const { days, hours, isExpired, isUnlimited } = calculateDaysRemaining(expiresAt);

  const formattedDate = expiresAt ? expiresAt.split('T')[0] : 'Never';
  const tooltipText = isFa ? `تاریخ دقیق انقضا: ${formattedDate}` : `Exact expiry: ${formattedDate}`;

  if (isUnlimited) {
    return (
      <span
        title={tooltipText}
        className={`inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded-full bg-slate-500/10 text-slate-400 border border-slate-500/20 ${className}`}
      >
        {showIcon && <Clock className="w-3 h-3" />}
        <span>{isFa ? 'نامحدود (بدون انقضا)' : 'Unlimited'}</span>
      </span>
    );
  }

  if (isExpired) {
    return (
      <span
        title={tooltipText}
        className={`inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded-full bg-red-500/15 text-red-400 border border-red-500/25 ${className}`}
      >
        {showIcon && <XCircle className="w-3 h-3" />}
        <span className="font-bold">
          {isFa ? `منقضی شده (${days} روز پیش)` : `Expired (${days}d ago)`}
        </span>
      </span>
    );
  }

  // Critical expiry (less than 3 days)
  if (days <= 3) {
    return (
      <span
        title={tooltipText}
        className={`inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 animate-pulse ${className}`}
      >
        {showIcon && <AlertTriangle className="w-3 h-3 text-amber-400" />}
        <span className="font-bold">
          {days === 0
            ? isFa ? `${hours} ساعت مانده` : `${hours}h left`
            : isFa ? `${days} روز و ${hours}س مانده` : `${days}d ${hours}h left`}
        </span>
      </span>
    );
  }

  // Normal active countdown
  return (
    <span
      title={tooltipText}
      className={`inline-flex items-center gap-1 font-mono text-[11px] px-2 py-0.5 rounded-full bg-[#3BF282]/10 text-[#3BF282] border border-[#3BF282]/25 ${className}`}
    >
      {showIcon && <CheckCircle2 className="w-3 h-3" />}
      <span className="font-bold">
        {isFa ? `${days} روز مانده` : `${days} days left`}
      </span>
    </span>
  );
};
