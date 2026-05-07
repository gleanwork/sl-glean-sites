import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useScrollLock } from '@/lib/utils/useScrollLock';
import { getModifierKey } from '@/lib/utils/platform';
import { Copy, X } from 'lucide-react';

interface Props {
  originalName: string;
  savedRunCount?: number;
  onConfirm: (name: string) => void;
  onCancel: () => void;
}

export default function DuplicateDialog({ originalName, savedRunCount = 0, onConfirm, onCancel }: Props) {
  const [name, setName] = useState(`Copy of ${originalName}`);
  const inputRef = useRef<HTMLInputElement>(null);

  useScrollLock(true);

  useEffect(() => {
    const t = setTimeout(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    }, 80);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && name.trim()) {
        e.preventDefault();
        onConfirm(name.trim());
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onCancel, onConfirm, name]);

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center animate-overlay-in"
      onClick={(e) => { if (e.target === e.currentTarget) onCancel(); }}
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
      <div className="relative w-full max-w-sm mx-4 bg-surface rounded-2xl border border-border card-shadow-elevated animate-modal-in overflow-hidden">
        <div className="flex items-center justify-between px-5 py-4 border-b border-border-subtle">
          <div className="flex items-center gap-2">
            <Copy className="w-4 h-4 text-accent" />
            <h2 className="text-sm font-semibold text-heading">Duplicate Site</h2>
          </div>
          <button
            onClick={onCancel}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
        <div className="px-5 py-4 space-y-3">
          <div>
            <label className="block text-xs font-medium text-heading mb-1.5">
              New site name
            </label>
            <input
              ref={inputRef}
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-9 px-3 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
            />
          </div>
          {savedRunCount > 0 && (
            <p className="text-[11px] text-faint">
              Your {savedRunCount} saved run{savedRunCount !== 1 ? 's' : ''} are personal and won't be copied.
            </p>
          )}
        </div>
        <div className="flex items-center justify-between px-5 py-4 border-t border-border-subtle bg-surface-secondary/50">
          <p className="text-[11px] text-faint hidden sm:block">
            {getModifierKey()}+Enter
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              onClick={onCancel}
              className="h-9 px-4 rounded-lg text-sm text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              onClick={() => onConfirm(name.trim())}
              disabled={!name.trim()}
              className="flex items-center gap-1.5 h-9 px-5 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" />
              Duplicate
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
