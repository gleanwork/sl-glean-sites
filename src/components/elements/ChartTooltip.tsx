function formatNumber(value: number): string {
  if (Math.abs(value) >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (Math.abs(value) >= 10_000) return `${(value / 1_000).toFixed(1)}K`;
  return value.toLocaleString();
}

function truncate(text: string, max: number): string {
  return text.length > max ? text.slice(0, max) + '…' : text;
}

interface PayloadEntry {
  value?: string | number;
  name?: string;
  color?: string;
  payload?: Record<string, unknown>;
}

interface ChartTooltipProps {
  active?: boolean;
  payload?: PayloadEntry[];
  label?: string | number;
  yAxisLabel?: string;
  total?: number;
}

export default function ChartTooltip({ active, payload, label, yAxisLabel, total }: ChartTooltipProps) {
  if (!active || !payload?.length) return null;

  const firstPayload = payload[0]?.payload;
  const items: string[] | undefined = firstPayload?.items as string[] | undefined;

  const annotations: string[] = payload
    .map((entry) => {
      const key = `${entry.name}_annotation`;
      return entry.payload?.[key] as string | undefined;
    })
    .filter((a): a is string => !!a);

  return (
    <div className="bg-surface border border-border rounded-xl shadow-lg px-3 py-2.5 text-xs min-w-[140px] max-w-[280px]">
      {label !== undefined && label !== null && (
        <p className="text-heading font-semibold mb-1.5 border-b border-border-subtle pb-1.5">{String(label)}</p>
      )}
      <div className="space-y-1">
        {payload.map((entry, i) => {
          const numValue = typeof entry.value === 'number' ? entry.value : 0;
          const formatted = formatNumber(numValue);
          const pct = total ? ` (${((numValue / total) * 100).toFixed(1)}%)` : '';
          const isSingleSeries = payload.length === 1 && !total;
          const displayName = isSingleSeries && yAxisLabel
            ? yAxisLabel
            : (entry.name || yAxisLabel || 'Value');

          return (
            <div key={i} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: entry.color || 'var(--color-accent)' }}
                />
                <span className="text-body">{displayName}</span>
              </span>
              <span className="font-semibold text-heading tabular-nums">
                {formatted}{pct}
              </span>
            </div>
          );
        })}
      </div>
      {annotations.length > 0 && (
        <div className="mt-1.5 pt-1.5 border-t border-border-subtle">
          {annotations.map((note, i) => (
            <p key={i} className="text-muted leading-snug break-words">{truncate(note, 80)}</p>
          ))}
        </div>
      )}
      {items && items.length > 0 && (
        <div className="mt-1.5 pt-1.5 border-t border-border-subtle space-y-0.5">
          {items.slice(0, 5).map((item, i) => (
            <p key={i} className="text-muted leading-snug flex gap-1.5 items-start">
              <span className="text-faint shrink-0 mt-px">•</span>
              <span className="break-words">{truncate(item, 55)}</span>
            </p>
          ))}
          {items.length > 5 && (
            <p className="text-faint italic">and {items.length - 5} more…</p>
          )}
        </div>
      )}
    </div>
  );
}
