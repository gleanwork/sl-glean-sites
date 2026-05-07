import { RefreshCw } from 'lucide-react';
import type { DataType } from '@/lib/types/data-types';
import { DATA_TYPE_ICON_MAP } from '@/lib/utils/data-type-icons';

const EMPTY_MESSAGES: Record<DataType, string> = {
  metric: 'No metric data found',
  free_text: 'No content returned',
  table: 'No table data found',
  numbered_list: 'No list items found',
  bulleted_list: 'No list items found',
  tiled_list: 'No tile data found',
  bar_graph: 'No chart data found',
  pie_chart: 'No chart data found',
  line_graph: 'No chart data found',
  document_list: 'No documents found',
  ticket_list: 'No tickets found',
  activity_feed: 'No recent activity',
  people_grid: 'No people found',
  glean_agent: 'No response from agent',
};

interface Props {
  dataType: DataType;
  onRetry?: () => void;
}

export default function EmptyState({ dataType, onRetry }: Props) {
  const Icon = DATA_TYPE_ICON_MAP[dataType];
  const message = EMPTY_MESSAGES[dataType];

  return (
    <div className="flex flex-col items-center justify-center text-center py-8 px-4">
      <div className="w-10 h-10 rounded-xl border-2 border-dashed border-border flex items-center justify-center mb-3">
        <Icon className="w-4.5 h-4.5 text-faint" />
      </div>
      <p className="text-sm font-medium text-muted">{message}</p>
      <p className="text-xs text-faint mt-1 max-w-[220px]">
        No matching data was found for this instruction. Try adjusting the query or re-running.
      </p>
      {onRetry && (
        <button
          onClick={onRetry}
          className="mt-3 inline-flex items-center gap-1.5 text-xs text-accent hover:text-accent-hover transition-colors cursor-pointer"
        >
          <RefreshCw className="w-3 h-3" />
          Re-run
        </button>
      )}
    </div>
  );
}
