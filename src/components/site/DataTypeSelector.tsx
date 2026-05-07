import type { DataType } from '@/lib/types/data-types';
import { ALL_DATA_TYPES } from '@/lib/types/data-types';
import { dataTypeRegistry } from '@/lib/data-types/registry';
import { cn } from '@/lib/utils/cn';
import {
  Gauge, Type, Table, ListOrdered, List, LayoutGrid,
  BarChart3, PieChart, LineChart, FileText, Ticket, Activity, Users, Bot,
} from 'lucide-react';

const DATA_TYPE_ICONS: Record<DataType, React.ReactNode> = {
  metric: <Gauge className="w-4 h-4" />,
  free_text: <Type className="w-4 h-4" />,
  table: <Table className="w-4 h-4" />,
  numbered_list: <ListOrdered className="w-4 h-4" />,
  bulleted_list: <List className="w-4 h-4" />,
  tiled_list: <LayoutGrid className="w-4 h-4" />,
  bar_graph: <BarChart3 className="w-4 h-4" />,
  pie_chart: <PieChart className="w-4 h-4" />,
  line_graph: <LineChart className="w-4 h-4" />,
  document_list: <FileText className="w-4 h-4" />,
  ticket_list: <Ticket className="w-4 h-4" />,
  activity_feed: <Activity className="w-4 h-4" />,
  people_grid: <Users className="w-4 h-4" />,
  glean_agent: <Bot className="w-4 h-4" />,
};

interface Props {
  value: DataType;
  onChange: (type: DataType) => void;
}

export default function DataTypeSelector({ value, onChange }: Props) {
  return (
    <div className="grid grid-cols-3 gap-1.5">
      {ALL_DATA_TYPES.map((type) => {
        const def = dataTypeRegistry[type];
        const isSelected = value === type;
        return (
          <button
            key={type}
            onClick={() => onChange(type)}
            className={cn(
              'flex flex-col items-center gap-1 p-2.5 rounded-lg border text-xs transition-all cursor-pointer',
              isSelected
                ? 'border-accent bg-accent-light text-accent font-medium'
                : 'border-border-subtle bg-surface hover:border-border hover:bg-surface-tertiary text-muted',
            )}
          >
            {DATA_TYPE_ICONS[type]}
            <span className="truncate w-full text-center">
              {def.label}
              {type === 'glean_agent' && (
                <span className="ml-1 text-[9px] font-semibold text-amber-600 bg-amber-50 px-1 py-px rounded">Beta</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}
