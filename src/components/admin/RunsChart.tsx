import { BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid } from 'recharts';
import ChartContainer from '@/components/elements/ChartContainer';

interface DataPoint {
  date: string;
  count: number;
}

interface Props {
  data: DataPoint[];
  label?: string;
}

export default function RunsChart({ data, label = 'Runs' }: Props) {
  if (data.length === 0) {
    return (
      <div className="flex items-center justify-center h-48 text-sm text-muted">
        No data for this period
      </div>
    );
  }

  const formatted = data.map((d) => ({
    ...d,
    displayDate: new Date(d.date + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
  }));

  return (
    <ChartContainer height={224}>
      <BarChart data={formatted} margin={{ top: 4, right: 4, bottom: 0, left: -20 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border, #e5e7eb)" />
        <XAxis
          dataKey="displayDate"
          tick={{ fontSize: 10, fill: 'var(--color-muted, #9ca3af)' }}
          tickLine={false}
          axisLine={false}
        />
        <YAxis
          tick={{ fontSize: 10, fill: 'var(--color-muted, #9ca3af)' }}
          tickLine={false}
          axisLine={false}
          allowDecimals={false}
        />
        <Tooltip
          contentStyle={{
            background: 'var(--color-surface, #fff)',
            border: '1px solid var(--color-border, #e5e7eb)',
            borderRadius: '8px',
            fontSize: '12px',
          }}
          labelStyle={{ fontWeight: 600, marginBottom: 2 }}
        />
        <Bar dataKey="count" name={label} fill="var(--color-accent, #6366f1)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartContainer>
  );
}
