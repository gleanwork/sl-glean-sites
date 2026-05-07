import { useEffect } from 'react';

interface ShortcutHandlers {
  onSave?: () => void;
  onNew?: () => void;
  onRun?: () => void;
  onToggleTheme?: () => void;
}

/**
 * Global keyboard shortcuts:
 * - Cmd/Ctrl+S → Save
 * - Cmd/Ctrl+N → New
 * - Cmd/Ctrl+Enter → Run
 * - Cmd/Ctrl+Shift+D → Toggle dark mode
 */
export function useKeyboardShortcuts(handlers: ShortcutHandlers) {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;

      // Don't intercept shortcuts when typing in inputs
      const target = e.target as HTMLElement;
      const isInput = target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable;

      if (mod && e.key === 's') {
        e.preventDefault();
        handlers.onSave?.();
      } else if (mod && e.key === 'n' && !isInput) {
        e.preventDefault();
        handlers.onNew?.();
      } else if (mod && e.key === 'Enter') {
        e.preventDefault();
        handlers.onRun?.();
      } else if (mod && e.shiftKey && e.key === 'D') {
        e.preventDefault();
        handlers.onToggleTheme?.();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handlers]);
}
