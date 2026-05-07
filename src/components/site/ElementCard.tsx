import { useState, useRef, useEffect, type ReactNode } from 'react';
import { MoreHorizontal, Settings2, Copy, RefreshCw, Trash2, AlertCircle, AlertTriangle, FileCode2, Link2 } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { DATA_TYPE_LABELS, type DataType } from '@/lib/types/data-types';
import type { Source } from '@/lib/types/data-types';
import { DATA_TYPE_ICON_MAP } from '@/lib/utils/data-type-icons';
import EmptyState from '@/components/elements/EmptyState';
import SourcesModal from '@/components/site/SourcesModal';
import GleanLoader from '@/components/shared/GleanLoader';

const DATA_TYPE_CHIP_COLORS: Record<DataType, { bg: string; text: string; border: string }> = {
  metric: { bg: 'bg-emerald-50', text: 'text-emerald-700', border: '#10B981' },
  free_text: { bg: 'bg-blue-50', text: 'text-blue-700', border: '#3B82F6' },
  table: { bg: 'bg-slate-100', text: 'text-slate-700', border: '#64748B' },
  numbered_list: { bg: 'bg-amber-50', text: 'text-amber-700', border: '#F59E0B' },
  bulleted_list: { bg: 'bg-violet-50', text: 'text-violet-700', border: '#8B5CF6' },
  tiled_list: { bg: 'bg-cyan-50', text: 'text-cyan-700', border: '#06B6D4' },
  bar_graph: { bg: 'bg-indigo-50', text: 'text-indigo-700', border: '#6366F1' },
  pie_chart: { bg: 'bg-indigo-50', text: 'text-indigo-700', border: '#6366F1' },
  line_graph: { bg: 'bg-indigo-50', text: 'text-indigo-700', border: '#6366F1' },
  document_list: { bg: 'bg-violet-50', text: 'text-violet-700', border: '#8B5CF6' },
  ticket_list: { bg: 'bg-orange-50', text: 'text-orange-700', border: '#F97316' },
  activity_feed: { bg: 'bg-rose-50', text: 'text-rose-700', border: '#F43F5E' },
  people_grid: { bg: 'bg-teal-50', text: 'text-teal-700', border: '#14B8A6' },
  glean_agent: { bg: 'bg-purple-50', text: 'text-purple-700', border: '#9333EA' },
};

function titleCaseLabel(dataType: DataType): string {
  return DATA_TYPE_LABELS[dataType]
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

interface Props {
  title?: string;
  dataType: DataType;
  isLoading?: boolean;
  /** Loading but has stale data to display — show children with a refresh indicator */
  isRefreshing?: boolean;
  isEmpty?: boolean;
  error?: string;
  warning?: string;
  isEditable?: boolean;
  sources?: Source[];
  onConfigure?: () => void;
  onDuplicate?: () => void;
  onRefresh?: () => void;
  onDelete?: () => void;
  onViewRaw?: () => void;
  children: ReactNode;
}

export default function ElementCard({
  title,
  dataType,
  isLoading,
  isRefreshing,
  isEmpty,
  error,
  warning,
  isEditable = false,
  sources,
  onConfigure,
  onDuplicate,
  onRefresh,
  onDelete,
  onViewRaw,
  children,
}: Props) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showSources, setShowSources] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [menuOpen]);

  const Icon = DATA_TYPE_ICON_MAP[dataType];
  const hasSources = sources && sources.length > 0;
  const hasActions = onConfigure || onDuplicate || onRefresh || onDelete || onViewRaw || hasSources;
  const chipMeta = DATA_TYPE_CHIP_COLORS[dataType] || { bg: 'bg-accent/8', text: 'text-accent', border: '#343CED' };
  const chipLabel = title || titleCaseLabel(dataType);

  return (
    <div
      className="group h-full flex flex-col bg-surface rounded-2xl border border-border card-shadow hover:card-shadow-hover transition-shadow overflow-hidden"
    >
      <div className="flex-1 overflow-auto">
        <div
          className={cn(
            'element-card-header sticky top-0 z-10 bg-surface flex items-center gap-2 select-none',
            dataType === 'metric' ? 'px-3 pt-2 pb-1' : 'px-5 pt-4 pb-2',
            isEditable && 'cursor-grab active:cursor-grabbing',
          )}
        >
          <div
            className={cn(
              'flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg shrink-0 max-w-[60%]',
              chipMeta.bg,
              chipMeta.text,
            )}
            title={chipLabel}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span className="text-xs font-semibold truncate">
              {chipLabel}
            </span>
          </div>

          {warning && !error && (
            <div className="shrink-0" title={warning}>
              <AlertTriangle className="w-3.5 h-3.5 text-amber-500" />
            </div>
          )}

          <div className="flex-1" />

          {hasActions && (
            <div className="relative shrink-0" ref={menuRef}>
              <button
                onClick={(e) => { e.stopPropagation(); setMenuOpen(!menuOpen); }}
                className={cn(
                  'w-7 h-7 rounded-lg flex items-center justify-center text-faint hover:text-heading hover:bg-surface-tertiary transition-all cursor-pointer',
                  menuOpen ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 focus:opacity-100',
                )}
                title="Actions"
              >
                <MoreHorizontal className="w-4 h-4" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 top-full mt-1 w-44 bg-surface rounded-xl border border-border card-shadow py-1 z-50 animate-fade-in">
                  {onConfigure && (
                    <MenuButton icon={Settings2} label="Configure" onClick={() => { setMenuOpen(false); onConfigure(); }} />
                  )}
                  {onDuplicate && (
                    <MenuButton icon={Copy} label="Duplicate" onClick={() => { setMenuOpen(false); onDuplicate(); }} />
                  )}
                  {onRefresh && (
                    <MenuButton icon={RefreshCw} label="Refresh" onClick={() => { setMenuOpen(false); onRefresh(); }} />
                  )}
                  {onViewRaw && (
                    <MenuButton icon={FileCode2} label="View Raw Data" onClick={() => { setMenuOpen(false); onViewRaw(); }} />
                  )}
                  {hasSources && (
                    <MenuButton icon={Link2} label={`Sources (${sources!.length})`} onClick={() => { setMenuOpen(false); setShowSources(true); }} />
                  )}
                  {onDelete && (
                    <MenuButton icon={Trash2} label="Delete" onClick={() => { setMenuOpen(false); onDelete(); }} danger />
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className={dataType === 'metric' ? 'px-3 pb-2' : 'px-5 pb-5'}>
          {isRefreshing ? (
            <div className="relative">
              <div className="opacity-50 transition-opacity">{children}</div>
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="h-5 w-5 animate-spin rounded-full border-2 border-accent border-t-transparent" />
              </div>
            </div>
          ) : isLoading ? (
            dataType === 'glean_agent' ? (
              <div className="flex items-center justify-center py-6">
                <GleanLoader size={40} label="Searching..." />
              </div>
            ) : (
              <SkeletonLoader dataType={dataType} />
            )
          ) : error ? (
            <div className="flex flex-col items-center justify-center text-center py-6">
              <div className="w-9 h-9 rounded-full bg-danger/10 flex items-center justify-center mb-2">
                <AlertCircle className="w-4 h-4 text-danger" />
              </div>
              <p className="text-xs text-muted max-w-[200px]" title={error}>{error}</p>
              {onRefresh && (
                <button
                  onClick={onRefresh}
                  className="mt-2 text-xs text-accent hover:text-accent-hover transition-colors cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          ) : isEmpty ? (
            <EmptyState dataType={dataType} onRetry={onRefresh} />
          ) : (
            children
          )}
        </div>
      </div>
      {showSources && hasSources && (
        <SourcesModal sources={sources!} onClose={() => setShowSources(false)} />
      )}
    </div>
  );
}

function MenuButton({
  icon: IconComp,
  label,
  onClick,
  danger = false,
}: {
  icon: typeof Settings2;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full flex items-center gap-2.5 px-3 py-1.5 text-xs transition-colors cursor-pointer',
        danger
          ? 'text-muted hover:text-danger hover:bg-danger/5'
          : 'text-muted hover:text-heading hover:bg-surface-tertiary',
      )}
    >
      <IconComp className="w-3.5 h-3.5" />
      {label}
    </button>
  );
}

function SkeletonLoader({ dataType }: { dataType: DataType }) {
  switch (dataType) {
    case 'metric':
      return (
        <div className="flex flex-col items-center gap-2 py-3 animate-pulse">
          <div className="h-3 bg-surface-tertiary rounded w-20" />
          <div className="h-6 bg-surface-tertiary rounded w-28" />
          <div className="h-2.5 bg-surface-tertiary rounded w-16" />
        </div>
      );
    case 'table':
      return (
        <div className="animate-pulse space-y-0">
          <div className="flex gap-2 pb-2 border-b border-surface-tertiary">
            <div className="h-3 bg-surface-tertiary rounded w-1/4" />
            <div className="h-3 bg-surface-tertiary rounded w-1/4" />
            <div className="h-3 bg-surface-tertiary rounded w-1/4" />
          </div>
          {[1, 2, 3].map((r) => (
            <div key={r} className="flex gap-2 py-2.5">
              <div className="h-3 bg-surface-tertiary rounded w-1/3" />
              <div className="h-3 bg-surface-tertiary rounded w-1/4" />
              <div className="h-3 bg-surface-tertiary rounded w-1/5" />
            </div>
          ))}
        </div>
      );
    case 'bar_graph':
      return (
        <div className="flex items-end gap-3 h-[200px] pt-4 animate-pulse">
          {[40, 70, 55, 90, 65, 80].map((h, i) => (
            <div key={i} className="flex-1 bg-surface-tertiary rounded-t" style={{ height: `${h}%` }} />
          ))}
        </div>
      );
    case 'pie_chart':
      return (
        <div className="flex items-center justify-center py-6 animate-pulse">
          <div className="w-36 h-36 rounded-full border-[18px] border-surface-tertiary" />
        </div>
      );
    case 'line_graph':
      return (
        <div className="h-[200px] flex items-end animate-pulse relative">
          <div className="absolute left-0 top-0 bottom-0 w-px bg-surface-tertiary" />
          <div className="absolute left-0 right-0 bottom-0 h-px bg-surface-tertiary" />
          <svg viewBox="0 0 200 100" className="w-full h-full" preserveAspectRatio="none">
            <path d="M10,80 Q50,20 100,50 T190,30" fill="none" stroke="var(--color-border)" strokeWidth="2" />
          </svg>
        </div>
      );
    case 'numbered_list':
    case 'bulleted_list':
      return (
        <div className="animate-pulse space-y-3 py-1">
          {[1, 2, 3, 4].map((r) => (
            <div key={r} className="flex gap-3 items-start">
              <div className="w-5 h-5 bg-surface-tertiary rounded-full shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 bg-surface-tertiary rounded w-4/5" />
                <div className="h-2.5 bg-surface-tertiary rounded w-2/5" />
              </div>
            </div>
          ))}
        </div>
      );
    case 'tiled_list':
      return (
        <div className="grid grid-cols-3 gap-2 animate-pulse">
          {[1, 2, 3, 4, 5, 6].map((r) => (
            <div key={r} className="h-16 bg-surface-tertiary rounded-lg" />
          ))}
        </div>
      );
    case 'document_list':
    case 'ticket_list':
      return (
        <div className="animate-pulse space-y-3 py-1">
          {[1, 2, 3].map((r) => (
            <div key={r} className="flex gap-3 items-start">
              <div className="w-8 h-8 bg-surface-tertiary rounded-lg shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 bg-surface-tertiary rounded w-3/4" />
                <div className="h-2.5 bg-surface-tertiary rounded w-2/5" />
              </div>
            </div>
          ))}
        </div>
      );
    case 'activity_feed':
      return (
        <div className="animate-pulse space-y-3 py-1">
          {[1, 2, 3, 4].map((r) => (
            <div key={r} className="flex gap-3">
              <div className="flex flex-col items-center">
                <div className="w-4 h-4 bg-surface-tertiary rounded-full" />
                {r < 4 && <div className="w-px flex-1 bg-surface-tertiary mt-1" />}
              </div>
              <div className="flex-1 space-y-1">
                <div className="h-3 bg-surface-tertiary rounded w-4/5" />
                <div className="h-2 bg-surface-tertiary rounded w-1/4" />
              </div>
            </div>
          ))}
        </div>
      );
    case 'people_grid':
      return (
        <div className="grid grid-cols-3 gap-3 animate-pulse">
          {[1, 2, 3].map((r) => (
            <div key={r} className="flex items-center gap-2 p-2">
              <div className="w-9 h-9 bg-surface-tertiary rounded-full shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 bg-surface-tertiary rounded w-3/4" />
                <div className="h-2 bg-surface-tertiary rounded w-1/2" />
              </div>
            </div>
          ))}
        </div>
      );
    default:
      return (
        <div className="flex flex-col gap-3 py-2 animate-pulse">
          <div className="h-3 bg-surface-tertiary rounded w-3/4" />
          <div className="h-3 bg-surface-tertiary rounded w-full" />
          <div className="h-3 bg-surface-tertiary rounded w-5/6" />
          <div className="h-3 bg-surface-tertiary rounded w-2/3" />
        </div>
      );
  }
}
