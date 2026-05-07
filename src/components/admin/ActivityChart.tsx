import { useState, useMemo } from 'react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ResponsiveContainer,
} from 'recharts';
import type { DashboardMetrics } from '@/lib/api/admin-api';

type DailyRecord = DashboardMetrics['daily'][number];
type MetricKey = 'runs' | 'views' | 'activeUsers' | 'newSites' | 'shares' | 'publishes';

const METRICS: { key: MetricKey; label: string; color: string }[] = [
  { key: 'runs', label: 'Runs', color: '#22c55e' },
  { key: 'views', label: 'Views', color: '#3b82f6' },
  { key: 'activeUsers', label: 'Active Users', color: '#8b5cf6' },
  { key: 'newSites', label: 'New Sites', color: '#f59e0b' },
  { key: 'shares', label: 'Shares', color: '#ec4899' },
  { key: 'publishes', label: 'Publishes', color: '#06b6d4' },
];

interface Props {
  daily: DailyRecord[];
}

export default function ActivityChart({ daily }: Props) {
  const [activeMetric, setActiveMetric] = useState<MetricKey>('runs');

  const data = useMemo(() =>
    daily.map((d) => ({
      ...d,
      label: formatDateShort(d.date),
    })),
    [daily],
  );

  const metric = METRICS.find((m) => m.key === activeMetric)!;

  if (daily.length === 0) return null;

  return (
    <div className="bg-surface rounded-xl border border-border p-4 mb-8">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-sm font-semibold text-heading">Activity Trend</h3>
        <div className="flex items-center gap-1 bg-surface-secondary rounded-lg p-0.5 border border-border">
          {METRICS.map((m) => (
            <button
              key={m.key}
              onClick={() => setActiveMetric(m.key)}
              className={`px-2.5 py-1 text-[11px] font-medium rounded-md transition-colors ${
                activeMetric === m.key
                  ? 'bg-surface text-heading shadow-sm'
                  : 'text-muted hover:text-heading'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      <ResponsiveContainer width="100%" height={220}>
        <AreaChart data={data} margin={{ top: 4, right: 8, left: -16, bottom: 0 }}>
          <defs>
            <linearGradient id={`gradient-${metric.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={metric.color} stopOpacity={0.2} />
              <stop offset="100%" stopColor={metric.color} stopOpacity={0} />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border, #e5e7eb)" />
          <XAxis
            dataKey="label"
            tick={{ fontSize: 11, fill: 'var(--color-muted, #9ca3af)' }}
            tickLine={false}
            axisLine={false}
            interval="preserveStartEnd"
            minTickGap={40}
          />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--color-muted, #9ca3af)' }}
            tickLine={false}
            axisLine={false}
            allowDecimals={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: 'var(--color-surface, #fff)',
              border: '1px solid var(--color-border, #e5e7eb)',
              borderRadius: 8,
              fontSize: 12,
              padding: '6px 10px',
            }}
            labelStyle={{ fontWeight: 600, marginBottom: 2 }}
            formatter={(value: number | undefined) => [(value ?? 0).toLocaleString(), metric.label]}
          />
          <Area
            type="monotone"
            dataKey={metric.key}
            stroke={metric.color}
            strokeWidth={2}
            fill={`url(#gradient-${metric.key})`}
            dot={daily.length <= 60}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

function formatDateShort(iso: string): string {
  const d = new Date(iso + 'T00:00:00');
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}
