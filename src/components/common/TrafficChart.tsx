import React, { useState, useEffect } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';

interface TrafficChartProps {
  className?: string;
  showTimeFilter?: boolean;
  live?: boolean;
  samples?: Array<{rx:number;tx:number;label:string}>;
}

export const TrafficChart: React.FC<TrafficChartProps> = ({
  className = '',
  showTimeFilter = true,
  live = false,
  samples = []
}) => {
  const [timeRange, setTimeRange] = useState<'Live' | '1H' | '24H' | '7D' | '30D'>('Live');
  
  // Real-time animated mock metric
  const [currentRx, setCurrentRx] = useState(14.8);
  const [currentTx, setCurrentTx] = useState(4.2);

  // 12 data points for visualization
  const [dataPoints, setDataPoints] = useState([
    { rx: 11.2, tx: 3.1 },
    { rx: 9.8, tx: 2.8 },
    { rx: 13.4, tx: 3.9 },
    { rx: 15.1, tx: 4.5 },
    { rx: 12.8, tx: 3.4 },
    { rx: 16.5, tx: 4.8 },
    { rx: 18.2, tx: 5.1 },
    { rx: 14.1, tx: 3.8 },
    { rx: 15.9, tx: 4.2 },
    { rx: 13.7, tx: 3.6 },
    { rx: 17.4, tx: 4.9 },
    { rx: 14.8, tx: 4.2 }
  ]);

  // Subtle real-time oscillation
  useEffect(() => {
    if(live)return;
    const interval = setInterval(() => {
      const newRx = Number((12 + Math.random() * 6).toFixed(1));
      const newTx = Number((3 + Math.random() * 2.5).toFixed(1));
      setCurrentRx(newRx);
      setCurrentTx(newTx);
      setDataPoints(prev => [...prev.slice(1), { rx: newRx, tx: newTx }]);
    }, 2800);
    return () => clearInterval(interval);
  }, [live]);

  // SVG dimensions
  const width = 500;
  const height = 150;
  const visiblePoints=live?samples:dataPoints;
  const maxVal = live?Math.max(0.001,...visiblePoints.flatMap(point=>[point.rx,point.tx]))*1.1:25;

  // Generate SVG path for RX (Green) and TX (Orange)
  const getPoints = (key: 'rx' | 'tx') => {
    return visiblePoints.map((pt, i) => {
      const x = (i / Math.max(1,visiblePoints.length - 1)) * width;
      const y = height - (pt[key] / maxVal) * (height - 20) - 10;
      return { x, y };
    });
  };

  const createSmoothPath = (points: Array<{ x: number; y: number }>) => {
    if (points.length < 2) return '';
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i === 0 ? i : i - 1];
      const p1 = points[i];
      const p2 = points[i + 1];
      const p3 = points[i + 2] || p2;
      const cp1x = p1.x + (p2.x - p0.x) / 6;
      const cp1y = p1.y + (p2.y - p0.y) / 6;
      const cp2x = p2.x - (p3.x - p1.x) / 6;
      const cp2y = p2.y - (p3.y - p1.y) / 6;
      d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
    }
    return d;
  };

  const rxPoints = getPoints('rx');
  const txPoints = getPoints('tx');
  const rxPath = createSmoothPath(rxPoints);
  const txPath = createSmoothPath(txPoints);
  const rxArea = rxPath?`${rxPath} L ${width} ${height} L 0 ${height} Z`:'';

  return (
    <div className={`p-4 rounded-xl border border-white/[0.08] bg-[#12181C]/85 backdrop-blur-md ${className}`}>
      {/* Header with numbers and range selector */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
        <div>
          <span className="text-xs font-medium text-slate-400 uppercase tracking-wider">
            {live?'Observed Hourly Xray Throughput':'Live Throughput'}
          </span>
          <div className="flex items-center gap-4 mt-1">
            <div className="flex items-center gap-1.5 text-[#3BF282]">
              <ArrowDown className="w-4 h-4 animate-bounce" />
              <span className="text-lg font-bold font-mono">{live?(samples.at(-1)?.rx.toFixed(3) ?? '—'):currentRx}</span>
              <span className="text-xs text-slate-400">Mbps (RX)</span>
            </div>
            <div className="flex items-center gap-1.5 text-amber-400">
              <ArrowUp className="w-4 h-4" />
              <span className="text-lg font-bold font-mono">{live?(samples.at(-1)?.tx.toFixed(3) ?? '—'):currentTx}</span>
              <span className="text-xs text-slate-400">Mbps (TX)</span>
            </div>
          </div>
        </div>

        {showTimeFilter && (
          <div className="flex items-center bg-black/40 p-1 rounded-lg border border-white/10 text-xs">
            {(['Live', '1H', '24H', '7D', '30D'] as const).map(range => (
              <button
                key={range}
                onClick={() => setTimeRange(range)}
                className={`px-2.5 py-1 rounded transition-colors ${
                  timeRange === range
                    ? 'bg-[#3BF282]/20 text-[#3BF282] font-semibold'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {range}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* SVG Chart area */}
      <div className="relative w-full overflow-hidden">
        <svg
          viewBox={`0 0 ${width} ${height}`}
          className="w-full h-28 block overflow-visible select-none"
        >
          <defs>
            <linearGradient id="rxGradient" x1="0%" y1="0%" x2="0%" y2="100%">
              <stop offset="0%" stopColor="#3BF282" stopOpacity="0.25" />
              <stop offset="100%" stopColor="#3BF282" stopOpacity="0.0" />
            </linearGradient>
          </defs>

          {/* Grid lines */}
          <line x1="0" y1={height * 0.25} x2={width} y2={height * 0.25} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" />
          <line x1="0" y1={height * 0.5} x2={width} y2={height * 0.5} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" />
          <line x1="0" y1={height * 0.75} x2={width} y2={height * 0.75} stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" />

          {/* Area Fill for RX */}
          {live && !samples.length && <text x="250" y="80" textAnchor="middle" fill="#94A3B8" fontSize="12">No measured history available</text>}
          <path d={rxArea} fill="url(#rxGradient)" />

          {/* RX Line (Green) */}
          <path
            d={rxPath}
            fill="none"
            stroke="#3BF282"
            strokeWidth="2.5"
            strokeLinecap="round"
          />

          {/* TX Line (Orange/Amber) */}
          <path
            d={txPath}
            fill="none"
            stroke="#F59E0B"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray="5 3"
          />

          {/* Last points with pulse */}
          {rxPoints.length > 0 && (
            <circle
              cx={rxPoints[rxPoints.length - 1].x}
              cy={rxPoints[rxPoints.length - 1].y}
              r="4"
              fill="#3BF282"
            />
          )}
          {txPoints.length > 0 && (
            <circle
              cx={txPoints[txPoints.length - 1].x}
              cy={txPoints[txPoints.length - 1].y}
              r="3.5"
              fill="#F59E0B"
            />
          )}
        </svg>

        {/* Bottom time markers */}
        <div className="flex justify-between text-[10px] text-slate-500 font-mono mt-1 px-1">
          {live?<><span>{samples[0]?.label ?? '—'}</span><span className="text-[#3BF282]">{samples.at(-1)?.label ?? '—'}</span></>:<><span>-15m</span><span>-10m</span><span>-5m</span><span className="text-[#3BF282]">NOW</span></>}
        </div>
      </div>
    </div>
  );
};
