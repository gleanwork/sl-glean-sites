import type { ComponentType } from 'react';
import type { DataType, ElementResultData } from '@/lib/types/data-types';
import MetricRenderer from './MetricRenderer';
import FreeTextRenderer from './FreeTextRenderer';
import TableRenderer from './TableRenderer';
import NumberedListRenderer from './NumberedListRenderer';
import BulletedListRenderer from './BulletedListRenderer';
import TiledListRenderer from './TiledListRenderer';
import BarGraphRenderer from './BarGraphRenderer';
import PieChartRenderer from './PieChartRenderer';
import LineGraphRenderer from './LineGraphRenderer';
import DocumentListRenderer from './DocumentListRenderer';
import TicketListRenderer from './TicketListRenderer';
import ActivityFeedRenderer from './ActivityFeedRenderer';
import PeopleGridRenderer from './PeopleGridRenderer';
import GleanAgentRenderer from './GleanAgentRenderer';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const rendererRegistry: Record<DataType, ComponentType<{ data: any }>> = {
  metric: MetricRenderer,
  free_text: FreeTextRenderer,
  table: TableRenderer,
  numbered_list: NumberedListRenderer,
  bulleted_list: BulletedListRenderer,
  tiled_list: TiledListRenderer,
  bar_graph: BarGraphRenderer,
  pie_chart: PieChartRenderer,
  line_graph: LineGraphRenderer,
  document_list: DocumentListRenderer,
  ticket_list: TicketListRenderer,
  activity_feed: ActivityFeedRenderer,
  people_grid: PeopleGridRenderer,
  glean_agent: GleanAgentRenderer,
};

export function getRenderer(dataType: DataType): ComponentType<{ data: ElementResultData }> {
  return rendererRegistry[dataType] || FreeTextRenderer;
}
