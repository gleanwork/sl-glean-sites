import { z } from 'zod/v4';
import type { DataType, DataTypeConfig } from './data-types';

// ─── AI Response Schema (Zod) ────────────────────────────────────────────────

const AI_DATA_TYPES = [
  'metric', 'free_text', 'table', 'numbered_list', 'bulleted_list',
  'tiled_list', 'bar_graph', 'pie_chart', 'line_graph',
  'document_list', 'ticket_list', 'activity_feed', 'people_grid',
] as const;

const aiVariableSchema = z.object({
  name: z.string(),
  defaultValue: z.string().optional(),
  description: z.string().optional(),
});

const aiDataTypeConfigSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('metric') }),
  z.object({ type: z.literal('free_text') }),
  z.object({ type: z.literal('table'), columns: z.array(z.string()).optional() }),
  z.object({ type: z.literal('numbered_list') }),
  z.object({ type: z.literal('bulleted_list') }),
  z.object({ type: z.literal('tiled_list') }),
  z.object({ type: z.literal('bar_graph'), xAxisLabel: z.string().optional(), yAxisLabel: z.string().optional() }),
  z.object({ type: z.literal('pie_chart'), maxSlices: z.number().optional() }),
  z.object({ type: z.literal('line_graph'), xAxisLabel: z.string().optional(), yAxisLabel: z.string().optional() }),
  z.object({ type: z.literal('document_list'), app: z.string().optional() }),
  z.object({ type: z.literal('ticket_list'), app: z.string().optional() }),
  z.object({ type: z.literal('activity_feed') }),
  z.object({ type: z.literal('people_grid') }),
]);

const aiElementSchema = z.object({
  title: z.string(),
  instruction: z.string(),
  dataType: z.enum(AI_DATA_TYPES),
  dataTypeConfig: aiDataTypeConfigSchema,
  customExplanation: z.string().optional(),
  layout: z.object({
    x: z.number().int().min(0).max(11),
    y: z.number().int().min(0),
    w: z.number().int().min(2).max(12),
    h: z.number().int().min(2).max(8),
  }),
});

export const aiSitePlanSchema = z.object({
  name: z.string(),
  description: z.string().optional(),
  variables: z.array(aiVariableSchema).optional().default([]),
  elements: z.array(aiElementSchema).min(1),
});

export const aiSingleElementSchema = aiElementSchema;

// ─── TypeScript Interfaces ───────────────────────────────────────────────────

export interface AISitePlanElement {
  title: string;
  instruction: string;
  dataType: DataType;
  dataTypeConfig: DataTypeConfig;
  customExplanation?: string;
  layout: { x: number; y: number; w: number; h: number };
}

export interface AISitePlan {
  name: string;
  description?: string;
  variables: Array<{ name: string; defaultValue?: string; description?: string }>;
  elements: AISitePlanElement[];
}

export type AISingleElement = AISitePlanElement;

// ─── Builder State ───────────────────────────────────────────────────────────

export type AIBuilderStep = 'prompt' | 'generating' | 'preview';

export interface AIBuilderState {
  step: AIBuilderStep;
  prompt: string;
  tileCount: number | 'auto';
  plan: AISitePlan | null;
  error: string | null;
}

// ─── Example Prompts ─────────────────────────────────────────────────────────

export const EXAMPLE_PROMPTS = [
  'Customer 360 overview',
  'My weekly status dashboard',
  'Engineering sprint tracker',
  'Sales pipeline review',
  'New hire onboarding hub',
  'Company all-hands prep',
];

export const SINGLE_ELEMENT_EXAMPLES = [
  'Open support tickets assigned to me',
  'Team velocity over the last 3 sprints',
  'Key documents for this project',
  'Top deals closing this quarter',
];
