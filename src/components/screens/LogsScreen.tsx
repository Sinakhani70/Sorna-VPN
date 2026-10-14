import React, { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { GlassCard } from '../common/GlassCard';
import { 
  FileText, 
  Search, 
  Trash2, 
  Download, 
  Pause, 
  Play, 
  Filter, 
  Terminal,
  AlertCircle,
  Info,
  AlertTriangle
} from 'lucide-react';
import { SystemLogEntry } from '../../types';

export const LogsScreen: React.FC = () => {
  const { logs, setToast } = useApp();
  const [severityFilter, setSeverityFilter] = useState<'all' | 'info' | 'warn' | 'error' | 'audit'>('all');
  const [search, setSearch] = useState('');
  const [isPaused, setIsPaused] = useState(false);

  const filteredLogs = logs.filter(log => {
    const matchesSeverity = severityFilter === 'all' || log.severity === severityFilter;
    const matchesSearch = log.message.toLowerCase().includes(search.toLowerCase()) || 
                          log.source.toLowerCase().includes(search.toLowerCase()) ||
                          log.category.toLowerCase().includes(search.toLowerCase());
    return matchesSeverity && matchesSearch;
  });

  const handleExport = () => {
    const jsonStr = JSON.stringify(logs, null, 2);
    const blob = new Blob([jsonStr], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sorna-audit-logs-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    setToast('Audit logs exported to JSON');
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white tracking-tight flex items-center gap-2.5">
            <FileText className="w-6 h-6 text-[#3BF282]" />
            <span>Audit Journal & System Logs</span>
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            Real-time supervisor daemon output, connection handshakes, and administrative changes.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setIsPaused(!isPaused)}
            className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs border border-white/10 transition-colors"
          >
            {isPaused ? <Play className="w-3.5 h-3.5 text-[#3BF282]" /> : <Pause className="w-3.5 h-3.5 text-amber-400" />}
            <span>{isPaused ? 'Resume Stream' : 'Pause'}</span>
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="flex items-center gap-1 px-3 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white text-xs border border-white/10 transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export</span>
          </button>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="p-3.5 rounded-xl bg-[#0E1317] border border-white/5 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-xs">
          <Search className="w-3.5 h-3.5 absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter log message, source..."
            className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-black/40 border border-white/10 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-[#3BF282]"
          />
        </div>

        <div className="flex items-center gap-1 text-xs">
          {(['all', 'info', 'warn', 'error', 'audit'] as const).map(sev => (
            <button
              key={sev}
              type="button"
              onClick={() => setSeverityFilter(sev)}
              className={`px-3 py-1 rounded-lg uppercase font-mono font-bold transition-colors ${
                severityFilter === sev
                  ? 'bg-[#3BF282] text-slate-950'
                  : 'bg-white/5 text-slate-400 hover:text-white'
              }`}
            >
              {sev}
            </button>
          ))}
        </div>
      </div>

      {/* Terminal-Styled Log Window */}
      <div
        dir="ltr"
        className="rounded-2xl border border-white/10 bg-black/80 font-mono text-xs overflow-hidden shadow-2xl"
      >
        <div className="px-4 py-2.5 bg-[#0D1216] border-b border-white/10 flex items-center justify-between text-slate-400 text-[11px]">
          <div className="flex items-center gap-2">
            <Terminal className="w-3.5 h-3.5 text-[#3BF282]" />
            <span>/var/log/sorna-vpn/runtime.log</span>
          </div>
          <span>Displaying {filteredLogs.length} entries</span>
        </div>

        <div className="p-4 max-h-[500px] overflow-y-auto divide-y divide-white/[0.04] space-y-1">
          {filteredLogs.map(log => {
            const levelColor = 
              log.severity === 'error' ? 'text-red-400' :
              log.severity === 'warn' ? 'text-amber-400' :
              log.severity === 'audit' ? 'text-purple-400' :
              'text-[#3BF282]';

            return (
              <div key={log.id} className="pt-1.5 flex items-start gap-3 hover:bg-white/[0.02] p-1 rounded">
                <span className="text-slate-500 text-[11px] shrink-0">{log.timestamp}</span>
                <span className={`text-[10px] font-bold uppercase shrink-0 px-1.5 py-0.2 rounded bg-white/5 ${levelColor}`}>
                  {log.severity}
                </span>
                <span className="text-sky-400 text-[11px] shrink-0 font-semibold">[{log.source}]</span>
                <span className="text-slate-300 leading-relaxed break-all">{log.message}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
