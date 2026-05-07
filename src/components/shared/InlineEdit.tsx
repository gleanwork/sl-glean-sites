import { useState, useRef, useEffect, type ReactNode } from 'react';

interface InlineEditProps {
  value: string;
  placeholder?: string;
  onSave: (value: string) => void;
  className?: string;
  inputClassName?: string;
  as?: 'h1' | 'p' | 'span';
  /** Optional custom render for display mode. Receives the current value. */
  renderDisplay?: (value: string) => ReactNode;
}

export default function InlineEdit({
  value,
  placeholder = 'Click to edit...',
  onSave,
  className = '',
  inputClassName = '',
  as: Tag = 'span',
  renderDisplay,
}: InlineEditProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setDraft(value);
  }, [value]);

  useEffect(() => {
    if (editing && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [editing]);

  const commit = () => {
    setEditing(false);
    const trimmed = draft.trim();
    if (trimmed !== value) {
      onSave(trimmed);
    }
  };

  const cancel = () => {
    setEditing(false);
    setDraft(value);
  };

  if (editing) {
    return (
      <input
        ref={inputRef}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
          if (e.key === 'Escape') cancel();
        }}
        placeholder={placeholder}
        className={`bg-transparent border-none outline-none focus:ring-0 p-0 w-full ${inputClassName}`}
      />
    );
  }

  // Custom display renderer (e.g., VariableText pills)
  if (renderDisplay && value) {
    return (
      <Tag
        onClick={() => setEditing(true)}
        className={`cursor-pointer hover:opacity-80 transition-opacity ${className}`}
        title={value}
      >
        {renderDisplay(value)}
      </Tag>
    );
  }

  return (
    <Tag
      onClick={() => setEditing(true)}
      className={`cursor-pointer hover:text-accent transition-colors ${!value ? 'text-faint italic' : ''} ${className}`}
      title={value || placeholder}
    >
      {value || placeholder}
    </Tag>
  );
}
