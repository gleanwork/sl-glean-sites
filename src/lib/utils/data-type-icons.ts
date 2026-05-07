import type { DataType } from '@/lib/types/data-types';
import {
  Gauge,
  Type,
  Table,
  ListOrdered,
  List,
  LayoutGrid,
  BarChart3,
  PieChart,
  TrendingUp,
  FileText,
  Ticket,
  Activity,
  Users,
  Bot,
} from 'lucide-react';

export const DATA_TYPE_ICON_MAP: Record<DataType, typeof Type> = {
  metric: Gauge,
  free_text: Type,
  table: Table,
  numbered_list: ListOrdered,
  bulleted_list: List,
  tiled_list: LayoutGrid,
  bar_graph: BarChart3,
  pie_chart: PieChart,
  line_graph: TrendingUp,
  document_list: FileText,
  ticket_list: Ticket,
  activity_feed: Activity,
  people_grid: Users,
  glean_agent: Bot,
};
