// ─── Data Type Enum ─────────────────────────────────────────────────────────

export type DataType =
  | 'metric'
  | 'free_text'
  | 'table'
  | 'numbered_list'
  | 'bulleted_list'
  | 'tiled_list'
  | 'bar_graph'
  | 'pie_chart'
  | 'line_graph'
  | 'document_list'
  | 'ticket_list'
  | 'activity_feed'
  | 'people_grid'
  | 'glean_agent';

export const DATA_TYPE_LABELS: Record<DataType, string> = {
  metric: 'Metric',
  free_text: 'Free Text',
  table: 'Table',
  numbered_list: 'Numbered List',
  bulleted_list: 'Bulleted List',
  tiled_list: 'Tiled List',
  bar_graph: 'Bar Graph',
  pie_chart: 'Pie Chart',
  line_graph: 'Line Graph',
  document_list: 'Documents',
  ticket_list: 'Tickets',
  activity_feed: 'Activity Feed',
  people_grid: 'People',
  glean_agent: 'Glean Agent',
};

export const ALL_DATA_TYPES: DataType[] = [
  'metric',
  'free_text',
  'table',
  'numbered_list',
  'bulleted_list',
  'tiled_list',
  'bar_graph',
  'pie_chart',
  'line_graph',
  'document_list',
  'ticket_list',
  'activity_feed',
  'people_grid',
  'glean_agent',
];

// ─── Data Type Configurations ────────────────────────────────────────────────

export interface MetricConfig {
  type: 'metric';
}

export interface FreeTextConfig {
  type: 'free_text';
}

export interface TableConfig {
  type: 'table';
  columns?: string[];
  sortable?: boolean;
}

export interface ListConfig {
  type: 'numbered_list' | 'bulleted_list';
}

export interface TiledListConfig {
  type: 'tiled_list';
}

export interface BarGraphConfig {
  type: 'bar_graph';
  xAxisLabel?: string;
  yAxisLabel?: string;
}

export interface PieChartConfig {
  type: 'pie_chart';
  maxSlices?: number;
}

export interface LineGraphConfig {
  type: 'line_graph';
  xAxisLabel?: string;
  yAxisLabel?: string;
}

export interface DocumentListConfig {
  type: 'document_list';
  app?: string; // e.g., 'confluence', 'gdrive'
}

export interface TicketListConfig {
  type: 'ticket_list';
  app?: string; // e.g., 'jira', 'zendesk', 'salescloud'
}

export interface ActivityFeedConfig {
  type: 'activity_feed';
}

export interface PeopleGridConfig {
  type: 'people_grid';
}

export interface GleanAgentConfig {
  type: 'glean_agent';
  agentId: string;
  agentName: string;
  agentDescription?: string;
  triggerType: 'chat_message' | 'input_form';
  inputFields: { name: string; value: string }[];
  chatQuery?: string;
}

export type DataTypeConfig =
  | MetricConfig
  | FreeTextConfig
  | TableConfig
  | ListConfig
  | TiledListConfig
  | BarGraphConfig
  | PieChartConfig
  | LineGraphConfig
  | DocumentListConfig
  | TicketListConfig
  | ActivityFeedConfig
  | PeopleGridConfig
  | GleanAgentConfig;

// ─── Parsed Result Shapes ────────────────────────────────────────────────────

export interface Source {
  title: string;
  url: string;
}

export interface MetricResult {
  type: 'metric';
  value: string;
  label?: string;
  trend?: 'up' | 'down' | 'flat';
  change?: string;
  description?: string;
  sources?: Source[];
}

export interface FreeTextResult {
  type: 'free_text';
  content: string;
  sources?: Source[];
}

export interface TableResult {
  type: 'table';
  columns: string[];
  rows: string[][];
  sources?: Source[];
}

export interface ListResult {
  type: 'numbered_list' | 'bulleted_list';
  items: { text: string; subtext?: string; url?: string }[];
  sources?: Source[];
}

export interface TiledListResult {
  type: 'tiled_list';
  tiles: { label: string; value: string; description?: string; color?: string; url?: string }[];
  sources?: Source[];
}

export interface BarGraphResult {
  type: 'bar_graph';
  xAxis: string;
  yAxis: string;
  data: { label: string; value: number; items?: string[] }[];
  sources?: Source[];
}

export interface PieChartResult {
  type: 'pie_chart';
  data: { label: string; value: number; items?: string[] }[];
  sources?: Source[];
}

export interface LineGraphResult {
  type: 'line_graph';
  xAxis: string;
  yAxis: string;
  series: { name: string; data: { x: string; y: number; annotation?: string }[] }[];
  sources?: Source[];
}

// ─── Search-backed Result Shapes ─────────────────────────────────────────────

export interface DocumentItem {
  id: string | number;
  name: string;
  url: string;
  source: string;
  sourceColor: string;
  updatedAt: string;
}

export interface DocumentListResult {
  type: 'document_list';
  documents: DocumentItem[];
  sources?: Source[];
}

export interface TicketItem {
  id: string;
  title: string;
  url: string | null;
  status: string;
  priority: string;
  assignee: string;
  assigneeInitials: string;
}

export interface TicketListResult {
  type: 'ticket_list';
  tickets: TicketItem[];
  ticketSource: string; // e.g., 'Jira', 'Zendesk'
  sources?: Source[];
}

export interface ActivityItem {
  id: number;
  user: string;
  action: string;
  target: string;
  url: string | null;
  source: string;
  timestamp: string;
}

export interface ActivityFeedResult {
  type: 'activity_feed';
  items: ActivityItem[];
  sources?: Source[];
}

export interface PersonItem {
  id: number;
  name: string;
  role: string;
  email: string | null;
  url: string | null;
  initials: string;
  color: string;
  department?: string;
  phone?: string;
}

export interface PeopleGridResult {
  type: 'people_grid';
  people: PersonItem[];
  sources?: Source[];
}

export interface GleanAgentResult {
  type: 'glean_agent';
  content: string;
  agentName: string;
  sources?: Source[];
}

export type ElementResultData =
  | MetricResult
  | FreeTextResult
  | TableResult
  | ListResult
  | TiledListResult
  | BarGraphResult
  | PieChartResult
  | LineGraphResult
  | DocumentListResult
  | TicketListResult
  | ActivityFeedResult
  | PeopleGridResult
  | GleanAgentResult;
