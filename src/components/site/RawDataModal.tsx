import { useEffect, useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Copy, Check } from 'lucide-react';
import { useScrollLock } from '@/lib/utils/useScrollLock';

interface Props {
  elementTitle: string;
  prompt: string | null;
  response: string | null;
  onClose: () => void;
}

export default function RawDataModal({ elementTitle, prompt, response, onClose }: Props) {
  const [activeTab, setActiveTab] = useState<'prompt' | 'response'>('response');
  const [copied, setCopied] = useState(false);

  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose();
  }, [onClose]);

  useScrollLock(true);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const activeContent = activeTab === 'prompt' ? prompt : response;

  const handleCopy = async () => {
    if (!activeContent) return;
    await navigator.clipboard.writeText(activeContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center animate-overlay-in"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />

      <div className="relative w-full max-w-3xl mx-4 max-h-[85vh] flex flex-col bg-surface rounded-2xl border border-border card-shadow-elevated animate-modal-in overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border-subtle">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-heading">Raw Data</h2>
            <p className="text-xs text-muted truncate mt-0.5">{elementTitle}</p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-6 pt-3 pb-0">
          <TabButton
            label="Response"
            active={activeTab === 'response'}
            onClick={() => setActiveTab('response')}
          />
          <TabButton
            label="Prompt"
            active={activeTab === 'prompt'}
            onClick={() => setActiveTab('prompt')}
          />
          <div className="flex-1" />
          <button
            onClick={handleCopy}
            className="flex items-center gap-1.5 h-7 px-2.5 rounded-md text-[11px] text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          >
            {copied ? <Check className="w-3 h-3 text-emerald-500" /> : <Copy className="w-3 h-3" />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-auto px-6 py-4">
          {activeContent ? (
            <pre className="text-xs text-body font-mono leading-relaxed whitespace-pre-wrap break-words bg-surface-tertiary rounded-lg p-4 border border-border-subtle max-h-[60vh] overflow-auto">
              {activeContent}
            </pre>
          ) : (
            <div className="flex items-center justify-center py-12 text-xs text-muted">
              {activeTab === 'prompt'
                ? 'No prompt data available yet. Run the element first.'
                : 'No response data available yet. Run the element first.'}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

function TabButton({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors cursor-pointer ${
        active
          ? 'bg-accent/10 text-accent'
          : 'text-muted hover:text-heading hover:bg-surface-tertiary'
      }`}
    >
      {label}
    </button>
  );
}
