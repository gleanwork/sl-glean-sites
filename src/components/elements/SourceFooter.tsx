import { useState } from 'react';
import type { Source } from '@/lib/types/data-types';

interface Props {
  sources?: Source[];
}

export default function SourceFooter({ sources }: Props) {
  const [expanded, setExpanded] = useState(false);

  if (!sources || sources.length === 0) return null;

  return (
    <div className="pt-2 border-t border-border-subtle">
      <button
        onClick={() => setExpanded(!expanded)}
        className="text-[11px] text-faint hover:text-muted transition-colors flex items-center gap-1 cursor-pointer"
      >
        <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 011.242 7.244l-4.5 4.5a4.5 4.5 0 01-6.364-6.364l1.757-1.757m9.924-1.024a4.5 4.5 0 00-1.242-7.244l-4.5-4.5a4.5 4.5 0 00-6.364 6.364L4.34 8.364" />
        </svg>
        {sources.length} source{sources.length !== 1 ? 's' : ''}
        <svg
          className={`w-3 h-3 transition-transform ${expanded ? 'rotate-180' : ''}`}
          fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}
        >
          <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 8.25l-7.5 7.5-7.5-7.5" />
        </svg>
      </button>
      {expanded && (
        <div className="mt-1.5 space-y-1">
          {sources.map((source, i) => (
            <a
              key={i}
              href={source.url}
              target="_blank"
              rel="noopener noreferrer"
              className="block text-[11px] text-accent hover:underline truncate"
              title={source.title}
            >
              {source.title}
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
