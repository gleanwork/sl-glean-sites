import { useState, useCallback } from 'react';
import {
  PieChart, Pie, Cell, Tooltip, Legend,
} from 'recharts';
import type { PieChartResult } from '@/lib/types/data-types';
import { CHART_COLORS } from '@/lib/constants';
import ChartContainer from './ChartContainer';
import ChartTooltip from './ChartTooltip';
import { truncateLabel } from './chart-utils';

interface Props {
  data: PieChartResult;
}

const RADIAN = Math.PI / 180;

function makeOuterLabelRenderer(sliceCount: number) {
  const minPct = sliceCount > 8 ? 0.12 : sliceCount > 5 ? 0.08 : 0.04;
  const maxChars = sliceCount > 8 ? 12 : sliceCount > 5 ? 16 : 22;
  const offset = sliceCount > 8 ? 16 : 22;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return function renderOuterLabel(props: any) {
    const { cx, cy, midAngle, outerRadius, percent, name } = props as {
      cx: number; cy: number; midAngle: number;
      outerRadius: number; percent: number; name: string;
    };
    if (!percent || percent < minPct) return null;
    const radius = (outerRadius || 80) + offset;
    const x = cx + radius * Math.cos(-midAngle * RADIAN);
    const y = cy + radius * Math.sin(-midAngle * RADIAN);
    const display = truncateLabel(name, maxChars);

    return (
      <text
        x={x} y={y}
        textAnchor={x > cx ? 'start' : 'end'}
        dominantBaseline="central"
        className="text-body"
        style={{ fontSize: 11 }}
      >
        <title>{name} {(percent * 100).toFixed(0)}%</title>
        {display} {(percent * 100).toFixed(0)}%
      </text>
    );
  };
}

export default function PieChartRenderer({ data }: Props) {
  const [hiddenIndices, setHiddenIndices] = useState<Set<number>>(new Set());

  const toggleSegment = useCallback((index: number) => {
    setHiddenIndices((prev) => {
      const next = new Set(prev);
      if (next.has(index)) next.delete(index); else next.add(index);
      return next;
    });
  }, []);

  const visibleData = data.data.filter((_, i) => !hiddenIndices.has(i));
  const total = visibleData.reduce((sum, d) => sum + d.value, 0);
  const labelRenderer = makeOuterLabelRenderer(visibleData.length);
  const outerR = visibleData.length > 8 ? 70 : 85;
  const innerR = visibleData.length > 8 ? 35 : 45;

  return (
    <ChartContainer>
      <PieChart>
          <Pie
            data={visibleData}
            dataKey="value"
            nameKey="label"
            cx="50%"
            cy="50%"
            outerRadius={outerR}
            innerRadius={innerR}
            paddingAngle={visibleData.length > 1 ? 2 : 0}
            label={labelRenderer}
            labelLine={{ stroke: 'var(--color-border)', strokeWidth: 1 }}
            animationDuration={600}
            animationBegin={0}
          >
            {visibleData.map((entry, i) => {
              const originalIndex = data.data.indexOf(entry);
              return (
                <Cell
                  key={`cell-${i}`}
                  fill={CHART_COLORS[originalIndex % CHART_COLORS.length]}
                  stroke="var(--color-surface)"
                  strokeWidth={2}
                />
              );
            })}
          </Pie>
          <Tooltip content={<ChartTooltip total={total} />} />
          <Legend
            wrapperStyle={{ fontSize: 11, cursor: 'pointer' }}
            onClick={(e) => {
              const idx = data.data.findIndex((d) => d.label === e.value);
              if (idx !== -1) toggleSegment(idx);
            }}
            formatter={(value) => (
              <span style={{ opacity: hiddenIndices.has(data.data.findIndex((d) => d.label === value)) ? 0.35 : 1 }}>
                {value}
              </span>
            )}
          />
        </PieChart>
    </ChartContainer>
  );
}
