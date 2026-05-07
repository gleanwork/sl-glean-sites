import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell,
} from 'recharts';
import type { BarGraphResult } from '@/lib/types/data-types';
import { CHART_COLORS } from '@/lib/constants';
import ChartContainer from './ChartContainer';
import ChartTooltip from './ChartTooltip';
import { truncateLabel } from './chart-utils';

interface Props {
  data: BarGraphResult;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
function BarTick(props: any) {
  const { x, y, payload, maxChars, rotated } = props;
  const full = String(payload.value);
  const display = truncateLabel(full, maxChars);

  return (
    <g transform={`translate(${x},${y})`}>
      <title>{full}</title>
      <text
        x={0}
        y={0}
        dy={10}
        textAnchor={rotated ? 'end' : 'middle'}
        fill="var(--color-muted)"
        fontSize={11}
        transform={rotated ? 'rotate(-45)' : undefined}
      >
        {display}
      </text>
    </g>
  );
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export default function BarGraphRenderer({ data }: Props) {
  const count = data.data.length;
  const maxLabelLen = Math.max(...data.data.map((d) => d.label.length));
  const needsRotation = count > 5 || maxLabelLen > 12;
  const maxChars = needsRotation
    ? (count > 10 ? 14 : 18)
    : 20;
  const bottomMargin = needsRotation
    ? Math.min(80, Math.max(50, maxChars * 4))
    : 5;

  return (
    <ChartContainer>
      <BarChart data={data.data} margin={{ top: 5, right: 10, left: -10, bottom: bottomMargin }}>
          <CartesianGrid strokeDasharray="3 3" stroke="var(--color-border-subtle)" vertical={false} />
          <XAxis
            dataKey="label"
            tick={<BarTick maxChars={maxChars} rotated={needsRotation} />}
            interval={0}
            height={needsRotation ? 70 : 30}
          />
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
            cursor={{ fill: 'var(--color-surface-tertiary)', opacity: 0.5 }}
          />
          <Bar
            dataKey="value"
            radius={[4, 4, 0, 0]}
            animationDuration={600}
            animationBegin={0}
          >
            {data.data.map((_, i) => (
              <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
            ))}
          </Bar>
        </BarChart>
    </ChartContainer>
  );
}
