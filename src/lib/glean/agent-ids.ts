import type { DataType } from '@/lib/types/data-types';

/**
 * Agent ID resolution: env var (build-time) -> runtime config (DynamoDB) -> undefined.
 *
 * The runtime config is loaded from /api/config on app init and stored here.
 * This lets admins change agent routing via the Admin Config UI without
 * needing a frontend rebuild.
 */

const AGENT_ID_ENV_MAP: Partial<Record<DataType, string | undefined>> = {
  table: import.meta.env.VITE_TABLE_AGENT_ID,
  metric: import.meta.env.VITE_METRIC_AGENT_ID,
  free_text: import.meta.env.VITE_FREE_TEXT_AGENT_ID,
  numbered_list: import.meta.env.VITE_NUMBERED_LIST_AGENT_ID,
  bulleted_list: import.meta.env.VITE_BULLETED_LIST_AGENT_ID,
  tiled_list: import.meta.env.VITE_TILED_LIST_AGENT_ID,
  bar_graph: import.meta.env.VITE_BAR_GRAPH_AGENT_ID,
  pie_chart: import.meta.env.VITE_PIE_CHART_AGENT_ID,
  line_graph: import.meta.env.VITE_LINE_GRAPH_AGENT_ID,
  document_list: import.meta.env.VITE_DOCUMENT_LIST_AGENT_ID,
  ticket_list: import.meta.env.VITE_TICKET_LIST_AGENT_ID,
  activity_feed: import.meta.env.VITE_ACTIVITY_FEED_AGENT_ID,
  people_grid: import.meta.env.VITE_PEOPLE_GRID_AGENT_ID,
};

let runtimeAgentIds: Record<string, string> = {};

export function setRuntimeAgentIds(ids: Record<string, string>): void {
  runtimeAgentIds = ids;
}

export function getRuntimeAgentIds(): Record<string, string> {
  return { ...runtimeAgentIds };
}

export function getAgentIdForDataType(dataType: DataType): string | undefined {
  return AGENT_ID_ENV_MAP[dataType] || runtimeAgentIds[dataType] || undefined;
}

// Special agent IDs for AI builders (not data-type specific)
export function getAIElementBuilderAgentId(): string | undefined {
  return import.meta.env.VITE_AI_ELEMENT_BUILDER_AGENT_ID || runtimeAgentIds['ai_element_builder'] || undefined;
}

export function getAISiteBuilderAgentId(): string | undefined {
  return import.meta.env.VITE_AI_SITE_BUILDER_AGENT_ID || runtimeAgentIds['ai_site_builder'] || undefined;
}
