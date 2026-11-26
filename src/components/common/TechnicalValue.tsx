import React, { useState } from 'react';
import { Copy, Check, Eye, EyeOff } from 'lucide-react';
import { copyToClipboard } from '../../utils/clipboard';

interface TechnicalValueProps {
  value: string;
  masked?: boolean;
  canCopy?: boolean;
  badge?: string;
  className?: string;
}

export const TechnicalValue: React.FC<TechnicalValueProps> = ({
  value,
  masked = false,
  canCopy = true,
  badge,
  className = ''
}) => {
  const [copied, setCopied] = useState(false);
  const [revealed, setRevealed] = useState(!masked);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    await copyToClipboard(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const displayValue = revealed ? value : '••••••••••••••••••••';

  return (
    <div
      dir="ltr"
      className={`inline-flex items-center gap-1.5 px-2 py-1 rounded bg-black/50 border border-white/10 font-mono text-xs text-slate-200 select-all ${className}`}
    >
      {badge && (
        <span className="text-[10px] px-1 py-0.2 rounded bg-white/10 text-slate-400 font-sans font-medium uppercase">
          {badge}
        </span>
      )}
      <span className="truncate max-w-[280px] sm:max-w-[400px]">{displayValue}</span>

      {masked && (
        <button
          type="button"
          onClick={() => setRevealed(!revealed)}
          className="p-0.5 text-slate-400 hover:text-white transition-colors"
          title={revealed ? 'Hide secret' : 'Reveal secret'}
        >
          {revealed ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
        </button>
      )}

      {canCopy && (
        <button
          type="button"
          onClick={handleCopy}
          className="p-0.5 text-slate-400 hover:text-[#3BF282] transition-colors"
          title="Copy to clipboard"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-[#3BF282]" /> : <Copy className="w-3.5 h-3.5" />}
        </button>
      )}
    </div>
  );
};
