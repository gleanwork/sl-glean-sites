import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend,
} from 'recharts';
import type { LineGraphResult } from '@/lib/types/data-types';
import { CHART_COLORS } from '@/lib/constants';
import ChartContainer from './ChartContainer';
import ChartTooltip from './ChartTooltip';

interface Props {
  data: LineGraphResult;
}

export default function LineGraphRenderer({ data }: Props) {
  const mergedMap = new Map<string, Record<string, number | string>>();
  for (const series of data.series) {
    for (const point of series.data) {
      const existing = mergedMap.get(point.x) || { x: point.x };
      existing[series.name] = point.y;
      if (point.annotation) existing[`${series.name}_annotation`] = point.annotation;
      mergedMap.set(point.x, existing);
    }
  }
  const chartData = Array.from(mergedMap.values());

  return (
    <ChartContainer>
      <LineChart data={chartData} margin={{ top: 5, right: 10, left: -10, bottom: 5 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-subtle)" />
          <XAxis dataKey="x" tick={{ fontSize: 11, fill: 'var(--color-muted)' }} />
          <YAxis
            tick={{ fontSize: 11, fill: 'var(--color-muted)' }}
            label={data.yAxis ? {
              value: data.yAxis,
              angle: -90,
              position: 'insideLeft',
              offset: 15,
              style: { fontSize: 11, fill: 'var(--color-faint)', textAnchor: 'middle' },
            } : undefined}
          />
          <Tooltip
            content={<ChartTooltip yAxisLabel={data.yAxis} />}
            cursor={{ stroke: 'var(--color-border)', strokeDasharray: '4 4' }}
          />
          {data.series.length > 1 && <Legend wrapperStyle={{ fontSize: 11 }} />}
          {data.series.map((series, i) => (
            <Line
              key={series.name}
              type="monotone"
              dataKey={series.name}
              stroke={CHART_COLORS[i % CHART_COLORS.length]}
              strokeWidth={2}
              dot={{ r: 3, fill: CHART_COLORS[i % CHART_COLORS.length] }}
              activeDot={{ r: 7, strokeWidth: 2, stroke: 'var(--color-surface)' }}
              animationDuration={800}
              animationBegin={i * 100}
            />
          ))}
        </LineChart>
    </ChartContainer>
  );
}
