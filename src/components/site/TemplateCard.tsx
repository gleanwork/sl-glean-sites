import VariableText from '@/components/shared/VariableText';
import {
  Sparkles, Variable, Layers, Play, Bookmark, Copy,
  Check, XCircle,
} from 'lucide-react';

interface Props {
  name: string;
  description?: string;
  elementCount: number;
  variableCount: number;
  savedRunCount: number;
  isSubscribed: boolean;
  onRun: () => void;
  onSubscribe: () => void;
  onUnsubscribe: () => void;
  onDuplicate: () => void;
}

export default function TemplateCard({
  name,
  description,
  elementCount,
  variableCount,
  savedRunCount,
  isSubscribed,
  onRun,
  onSubscribe,
  onUnsubscribe,
  onDuplicate,
}: Props) {
  const hasVariables = variableCount > 0;

  return (
    <div className="group bg-surface rounded-xl border border-border card-shadow hover:card-shadow-hover hover:border-accent/30 transition-all flex flex-col">
      <div onClick={onRun} className="block p-4 cursor-pointer flex-1">
        <div className="min-h-[110px] flex flex-col h-full">
          <div className="flex items-center gap-2 mb-2" title="Centrally managed by Glean — subscribe for live updates, or duplicate to customize">
            <div className="w-8 h-8 rounded-lg bg-accent/10 flex items-center justify-center flex-shrink-0">
              <Sparkles className="w-4 h-4 text-accent" />
            </div>
            <span className="text-[11px] font-medium text-accent/80">by Glean</span>
          </div>

          <h3 className="text-sm font-semibold text-heading line-clamp-1" title={name}>
            <VariableText text={name} />
          </h3>
          {description && (
            <p className="text-xs text-muted mt-1 line-clamp-2" title={description}>
              {description}
            </p>
          )}

          <div className="flex items-center flex-wrap gap-x-2 gap-y-0.5 mt-auto pt-3 text-[11px] text-faint">
            <span className="flex items-center gap-1">
              <Layers className="w-3 h-3" />
              {elementCount}
            </span>
            {variableCount > 0 && (
              <span className="flex items-center gap-1">
                <Variable className="w-3 h-3" />
                {variableCount}
              </span>
            )}
            {savedRunCount > 0 && (
              <span className="flex items-center gap-1">
                <Bookmark className="w-3 h-3" />
                {savedRunCount}
              </span>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center border-t border-border-subtle px-2 py-1.5">
        <button
          onClick={onRun}
          title="Run this template"
          className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-accent font-medium hover:bg-accent/5 transition-colors cursor-pointer"
        >
          <Play className="w-3 h-3" />
          {hasVariables && savedRunCount > 0 ? `Run (${savedRunCount})` : 'Run'}
        </button>
        {isSubscribed ? (
          <button
            onClick={onUnsubscribe}
            title="Remove from My Sites"
            className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-green-600 font-medium hover:bg-green-50 transition-colors cursor-pointer group/unsub"
          >
            <Check className="w-3 h-3 group-hover/unsub:hidden" />
            <XCircle className="w-3 h-3 hidden group-hover/unsub:block" />
            <span className="group-hover/unsub:hidden">Subscribed</span>
            <span className="hidden group-hover/unsub:inline text-red-500">Unsubscribe</span>
          </button>
        ) : (
          <button
            onClick={onSubscribe}
            title="Add to My Sites so you can find it quickly"
            className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          >
            <Bookmark className="w-3 h-3" />
            Subscribe
          </button>
        )}
        <button
          onClick={onDuplicate}
          className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors ml-auto cursor-pointer"
          title="Create your own editable copy of this template"
        >
          <Copy className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}
