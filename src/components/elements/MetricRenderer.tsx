import { ArrowUpRight, ArrowDownRight, Minus } from 'lucide-react';
import type { MetricResult } from '@/lib/types/data-types';

const TREND_CONFIG = {
  up: { Icon: ArrowUpRight, color: 'text-emerald-600', bg: 'bg-emerald-50' },
  down: { Icon: ArrowDownRight, color: 'text-red-600', bg: 'bg-red-50' },
  flat: { Icon: Minus, color: 'text-slate-500', bg: 'bg-slate-100' },
} as const;

export default function MetricRenderer({ data }: { data: MetricResult }) {
  if (!data.value || data.value === '-') return null;

  const trend = data.trend ? TREND_CONFIG[data.trend] : null;

  const valueLen = data.value.length;
  const valueSizeClass = valueLen <= 12 ? 'text-2xl' : valueLen <= 20 ? 'text-xl' : 'text-lg';

  return (
    <div className="flex flex-col items-center justify-center h-full px-3 py-1 text-center gap-0.5 min-h-0 overflow-hidden">
      {data.label && !data.label.toLowerCase().includes('no data') && (
        <span
          className="text-[10px] font-medium text-[var(--color-muted)] uppercase tracking-wide truncate max-w-full"
          title={data.label}
        >
          {data.label}
        </span>
      )}

      <span
        className={`${valueSizeClass} font-bold text-[var(--color-heading)] leading-tight truncate max-w-full`}
        title={data.value}
      >
        {data.value}
      </span>

      {(trend || data.change) && (
        <div className="flex items-center gap-1 shrink-0">
          {trend && (
            <span className={`inline-flex items-center justify-center w-4 h-4 rounded-full ${trend.bg}`}>
              <trend.Icon className={`w-3 h-3 ${trend.color}`} />
            </span>
          )}
          {data.change && (
            <span className={`text-[10px] font-medium ${trend ? trend.color : 'text-[var(--color-muted)]'}`}>
              {data.change}
            </span>
          )}
        </div>
      )}

      {data.description && (
        <span
          className="text-[10px] text-[var(--color-faint)] leading-snug truncate max-w-full"
          title={data.description}
        >
          {data.description}
        </span>
      )}
    </div>
  );
}
