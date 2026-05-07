import { z } from 'zod/v4';

// ─── Shared ──────────────────────────────────────────────────────────────────

const sourceSchema = z.object({
  title: z.string(),
  url: z.string(),
});

// ─── Metric ──────────────────────────────────────────────────────────────────

export const metricSchema = z.object({
  type: z.literal('metric'),
  value: z.string(),
  label: z.string().optional(),
  trend: z.string().transform((v) => {
    const lower = v.toLowerCase();
    if (['up', 'positive', 'increasing', 'growth'].includes(lower)) return 'up' as const;
    if (['down', 'negative', 'decreasing', 'decline'].includes(lower)) return 'down' as const;
    return 'flat' as const;
  }).optional(),
  change: z.string().optional(),
  description: z.string().optional(),
  sources: z.array(sourceSchema).optional(),
});

// ─── Free Text ───────────────────────────────────────────────────────────────

export const freeTextSchema = z.object({
  type: z.literal('free_text'),
  content: z.string(),
  sources: z.array(sourceSchema).optional(),
});

// ─── Table ───────────────────────────────────────────────────────────────────

export const tableSchema = z.object({
  type: z.literal('table'),
  columns: z.array(z.string()),
  rows: z.array(z.array(z.string())),
  sources: z.array(sourceSchema).optional(),
});

// ─── Numbered List ───────────────────────────────────────────────────────────

export const numberedListSchema = z.object({
  type: z.literal('numbered_list'),
  items: z.array(z.object({
    text: z.string(),
    subtext: z.string().optional(),
    url: z.string().optional(),
  })),
  sources: z.array(sourceSchema).optional(),
});

// ─── Bulleted List ───────────────────────────────────────────────────────────

export const bulletedListSchema = z.object({
  type: z.literal('bulleted_list'),
  items: z.array(z.object({
    text: z.string(),
    subtext: z.string().optional(),
    url: z.string().optional(),
  })),
  sources: z.array(sourceSchema).optional(),
});

// ─── Tiled List ──────────────────────────────────────────────────────────────

export const tiledListSchema = z.object({
  type: z.literal('tiled_list'),
  tiles: z.array(z.object({
    label: z.string(),
    value: z.string(),
    description: z.string().optional(),
    color: z.string().optional(),
    url: z.string().optional(),
  })),
  sources: z.array(sourceSchema).optional(),
});

// ─── Bar Graph ───────────────────────────────────────────────────────────────

export const barGraphSchema = z.object({
  type: z.literal('bar_graph'),
  xAxis: z.string(),
  yAxis: z.string(),
  data: z.array(z.object({
    label: z.string(),
    value: z.number(),
    items: z.array(z.string()).optional(),
  })),
  sources: z.array(sourceSchema).optional(),
});

// ─── Pie Chart ───────────────────────────────────────────────────────────────

export const pieChartSchema = z.object({
  type: z.literal('pie_chart'),
  data: z.array(z.object({
    label: z.string(),
    value: z.number(),
    items: z.array(z.string()).optional(),
  })),
  sources: z.array(sourceSchema).optional(),
});

// ─── Line Graph ──────────────────────────────────────────────────────────────

export const lineGraphSchema = z.object({
  type: z.literal('line_graph'),
  xAxis: z.string(),
  yAxis: z.string(),
  series: z.array(z.object({
    name: z.string(),
    data: z.array(z.object({
      x: z.string(),
      y: z.number(),
      annotation: z.string().optional(),
    })),
  })),
  sources: z.array(sourceSchema).optional(),
});

// ─── Document List ───────────────────────────────────────────────────────────

export const documentListSchema = z.object({
  type: z.literal('document_list'),
  documents: z.array(z.object({
    id: z.union([z.string(), z.number()]),
    name: z.string(),
    url: z.string(),
    source: z.string(),
    sourceColor: z.string(),
    updatedAt: z.string(),
  })),
  sources: z.array(sourceSchema).optional(),
});

// ─── Ticket List ─────────────────────────────────────────────────────────────

export const ticketListSchema = z.object({
  type: z.literal('ticket_list'),
  tickets: z.array(z.object({
    id: z.string(),
    title: z.string(),
    url: z.string().nullable(),
    status: z.string(),
    priority: z.string(),
    assignee: z.string(),
    assigneeInitials: z.string(),
  })),
  ticketSource: z.string(),
  sources: z.array(sourceSchema).optional(),
});

// ─── Activity Feed ───────────────────────────────────────────────────────────

export const activityFeedSchema = z.object({
  type: z.literal('activity_feed'),
  items: z.array(z.object({
    id: z.number(),
    user: z.string(),
    action: z.string(),
    target: z.string(),
    url: z.string().nullable(),
    source: z.string(),
    timestamp: z.string(),
  })),
  sources: z.array(sourceSchema).optional(),
});

// ─── People Grid ─────────────────────────────────────────────────────────────

export const peopleGridSchema = z.object({
  type: z.literal('people_grid'),
  people: z.array(z.object({
    id: z.number(),
    name: z.string(),
    role: z.string(),
    email: z.string().nullable(),
    initials: z.string(),
    color: z.string(),
    department: z.string().optional(),
    url: z.string().nullable().optional(),
    phone: z.string().optional(),
  })),
  sources: z.array(sourceSchema).optional(),
});

// ─── Glean Agent ─────────────────────────────────────────────────────────────

export const gleanAgentSchema = z.object({
  type: z.literal('glean_agent'),
  content: z.string(),
  agentName: z.string().optional(),
  sources: z.array(sourceSchema).optional(),
});

// ─── Schema Map ──────────────────────────────────────────────────────────────

import type { DataType } from '@/lib/types/data-types';

export const dataTypeSchemas: Record<DataType, z.ZodType> = {
  metric: metricSchema,
  free_text: freeTextSchema,
  table: tableSchema,
  numbered_list: numberedListSchema,
  bulleted_list: bulletedListSchema,
  tiled_list: tiledListSchema,
  bar_graph: barGraphSchema,
  pie_chart: pieChartSchema,
  line_graph: lineGraphSchema,
  document_list: documentListSchema,
  ticket_list: ticketListSchema,
  activity_feed: activityFeedSchema,
  people_grid: peopleGridSchema,
  glean_agent: gleanAgentSchema,
};
