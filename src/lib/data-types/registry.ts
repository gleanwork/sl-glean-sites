import type { DataType } from '@/lib/types/data-types';
import { dataTypeSchemas } from './schemas';
import { dataTypeExplanations, dataTypeJsonExamples } from './explanations';
import type { z } from 'zod/v4';

export interface DataTypeDefinition {
  type: DataType;
  label: string;
  description: string;
  schema: z.ZodType;
  explanation: string;
  jsonExample: string;
}

export const dataTypeRegistry: Record<DataType, DataTypeDefinition> = {
  metric: {
    type: 'metric',
    label: 'Metric',
    description: 'Single prominent KPI value',
    schema: dataTypeSchemas.metric,
    explanation: dataTypeExplanations.metric,
    jsonExample: dataTypeJsonExamples.metric,
  },
  free_text: {
    type: 'free_text',
    label: 'Free Text',
    description: 'Markdown-rendered rich text',
    schema: dataTypeSchemas.free_text,
    explanation: dataTypeExplanations.free_text,
    jsonExample: dataTypeJsonExamples.free_text,
  },
  table: {
    type: 'table',
    label: 'Table',
    description: 'Structured data table with headers',
    schema: dataTypeSchemas.table,
    explanation: dataTypeExplanations.table,
    jsonExample: dataTypeJsonExamples.table,
  },
  numbered_list: {
    type: 'numbered_list',
    label: 'Numbered List',
    description: 'Ordered list of items',
    schema: dataTypeSchemas.numbered_list,
    explanation: dataTypeExplanations.numbered_list,
    jsonExample: dataTypeJsonExamples.numbered_list,
  },
  bulleted_list: {
    type: 'bulleted_list',
    label: 'Bulleted List',
    description: 'Unordered list of items',
    schema: dataTypeSchemas.bulleted_list,
    explanation: dataTypeExplanations.bulleted_list,
    jsonExample: dataTypeJsonExamples.bulleted_list,
  },
  tiled_list: {
    type: 'tiled_list',
    label: 'Tiled List',
    description: 'Grid of named square tiles',
    schema: dataTypeSchemas.tiled_list,
    explanation: dataTypeExplanations.tiled_list,
    jsonExample: dataTypeJsonExamples.tiled_list,
  },
  bar_graph: {
    type: 'bar_graph',
    label: 'Bar Graph',
    description: 'Vertical bar chart',
    schema: dataTypeSchemas.bar_graph,
    explanation: dataTypeExplanations.bar_graph,
    jsonExample: dataTypeJsonExamples.bar_graph,
  },
  pie_chart: {
    type: 'pie_chart',
    label: 'Pie Chart',
    description: 'Pie/donut chart with legend',
    schema: dataTypeSchemas.pie_chart,
    explanation: dataTypeExplanations.pie_chart,
    jsonExample: dataTypeJsonExamples.pie_chart,
  },
  line_graph: {
    type: 'line_graph',
    label: 'Line Graph',
    description: 'Line chart with data points',
    schema: dataTypeSchemas.line_graph,
    explanation: dataTypeExplanations.line_graph,
    jsonExample: dataTypeJsonExamples.line_graph,
  },
  document_list: {
    type: 'document_list',
    label: 'Documents',
    description: 'Enterprise documents with source logos and metadata',
    schema: dataTypeSchemas.document_list,
    explanation: dataTypeExplanations.document_list,
    jsonExample: dataTypeJsonExamples.document_list,
  },
  ticket_list: {
    type: 'ticket_list',
    label: 'Tickets',
    description: 'Tickets with status badges, priority, and assignees',
    schema: dataTypeSchemas.ticket_list,
    explanation: dataTypeExplanations.ticket_list,
    jsonExample: dataTypeJsonExamples.ticket_list,
  },
  activity_feed: {
    type: 'activity_feed',
    label: 'Activity Feed',
    description: 'Timeline of recent changes and updates',
    schema: dataTypeSchemas.activity_feed,
    explanation: dataTypeExplanations.activity_feed,
    jsonExample: dataTypeJsonExamples.activity_feed,
  },
  people_grid: {
    type: 'people_grid',
    label: 'People',
    description: 'Key people with avatars, roles, and contact info',
    schema: dataTypeSchemas.people_grid,
    explanation: dataTypeExplanations.people_grid,
    jsonExample: dataTypeJsonExamples.people_grid,
  },
  glean_agent: {
    type: 'glean_agent',
    label: 'Glean Agent',
    description: 'Output from a Glean Agent (Beta)',
    schema: dataTypeSchemas.glean_agent,
    explanation: dataTypeExplanations.glean_agent,
    jsonExample: dataTypeJsonExamples.glean_agent,
  },
};
