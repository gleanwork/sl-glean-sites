import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, ExternalLink } from 'lucide-react';
import type { Source } from '@/lib/types/data-types';
import SourceLogo from '@/components/ui/SourceLogo';

interface Props {
  sources: Source[];
  onClose: () => void;
}

const APP_SEPARATORS = [' - ', ' — ', ' – '];

function parseAppName(title: string): { app: string; label: string } {
  for (const sep of APP_SEPARATORS) {
    const idx = title.indexOf(sep);
    if (idx > 0 && idx < 40) {
      return { app: title.slice(0, idx).trim(), label: title.slice(idx + sep.length).trim() };
    }
  }
  return { app: '', label: title };
}

export default function SourcesModal({ sources, onClose }: Props) {
  const overlayRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function handleKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose]);

  return createPortal(
    <div
      ref={overlayRef}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 backdrop-blur-sm animate-in fade-in duration-150"
      onClick={(e) => { if (e.target === overlayRef.current) onClose(); }}
    >
      <div className="bg-surface border border-border rounded-xl shadow-2xl w-full max-w-[480px] mx-4 max-h-[70vh] flex flex-col animate-in zoom-in-95 duration-150">
        <div className="flex items-center justify-between px-4 py-3 border-b border-border-subtle">
          <h3 className="text-sm font-semibold text-heading">
            Sources ({sources.length})
          </h3>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-muted hover:text-heading hover:bg-surface-tertiary transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="overflow-y-auto px-2 py-2 space-y-0.5">
          {sources.map((source, i) => {
            const { app, label } = parseAppName(source.title);
            return (
              <a
                key={i}
                href={source.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 px-2 py-2.5 rounded-lg hover:bg-surface-tertiary transition-colors group"
              >
                <div className="flex-shrink-0 w-7 h-7 rounded-md bg-surface-secondary flex items-center justify-center">
                  <SourceLogo source={app} size={16} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm text-heading truncate group-hover:text-accent transition-colors">
                    {label || source.title}
                  </p>
                  {app && (
                    <p className="text-[11px] text-muted">{app}</p>
                  )}
                </div>
                <ExternalLink className="w-3.5 h-3.5 text-faint group-hover:text-muted shrink-0 transition-colors" />
              </a>
            );
          })}
        </div>
      </div>
    </div>,
    document.body,
  );
}
