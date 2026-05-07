import { useState, useCallback, useMemo, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { X, Pencil, Check } from 'lucide-react';
import { cn } from '@/lib/utils/cn';
import { DATA_TYPE_LABELS, type DataType } from '@/lib/types/data-types';
import { DATA_TYPE_ICON_MAP } from '@/lib/utils/data-type-icons';
import { parseVariableSegments, getVariableColor, extractVariables } from '@/lib/utils/variables';
import type { AISitePlan, AISitePlanElement } from '@/lib/types/ai-builder';

const CHIP_COLORS: Record<string, { bg: string; text: string; border: string }> = {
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
};

const DEFAULT_CHIP = { bg: 'bg-accent/8', text: 'text-accent', border: '#343CED' };

// ─── Mini Element Card ───────────────────────────────────────────────────────

interface MiniCardProps {
  element: AISitePlanElement;
  onEdit: () => void;
  onRemove: () => void;
}

function MiniElementCard({ element, onEdit, onRemove }: MiniCardProps) {
  const chip = CHIP_COLORS[element.dataType] || DEFAULT_CHIP;
  const Icon = DATA_TYPE_ICON_MAP[element.dataType as DataType];
  const label = DATA_TYPE_LABELS[element.dataType as DataType] || element.dataType;

  return (
    <div
      className="group/card h-full flex items-center gap-2 bg-surface rounded-lg border border-border px-2.5 py-2 hover:card-shadow-hover transition-shadow"
      style={{ borderLeftWidth: 3, borderLeftColor: chip.border }}
    >
      <div className="flex-1 min-w-0">
        <p className="text-[11px] font-semibold text-heading truncate">{element.title}</p>
        <div className={cn('inline-flex items-center gap-0.5 px-1 py-0.5 rounded mt-0.5', chip.bg, chip.text)}>
          {Icon && <Icon className="w-2.5 h-2.5 shrink-0" />}
          <span className="text-[9px] font-medium whitespace-nowrap">{label}</span>
        </div>
      </div>
      <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover/card:opacity-100 transition-opacity">
        <button
          onClick={onEdit}
          className="w-5 h-5 rounded flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          title="Edit element"
        >
          <Pencil className="w-2.5 h-2.5" />
        </button>
        <button
          onClick={onRemove}
          className="w-5 h-5 rounded flex items-center justify-center text-muted hover:text-red-500 hover:bg-red-50 transition-colors cursor-pointer"
          title="Remove element"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      </div>
    </div>
  );
}

// ─── Element Edit Modal ──────────────────────────────────────────────────────

interface EditModalProps {
  element: AISitePlanElement;
  allVarNames: string[];
  onSave: (updated: AISitePlanElement) => void;
  onClose: () => void;
}

function ElementEditModal({ element, allVarNames, onSave, onClose }: EditModalProps) {
  const [title, setTitle] = useState(element.title);
  const [instruction, setInstruction] = useState(element.instruction);
  const [explanation, setExplanation] = useState(element.customExplanation || '');

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const overlayRef = useRef<HTMLDivElement>(null);
  const [showVarDropdown, setShowVarDropdown] = useState(false);
  const [varFilter, setVarFilter] = useState('');
  const [varIdx, setVarIdx] = useState(0);
  const [triggerPos, setTriggerPos] = useState<number | null>(null);

  const chip = CHIP_COLORS[element.dataType] || DEFAULT_CHIP;
  const Icon = DATA_TYPE_ICON_MAP[element.dataType as DataType];
  const label = DATA_TYPE_LABELS[element.dataType as DataType] || element.dataType;

  // Merge passed-in var names with any new ones typed into instruction
  const liveVarNames = useMemo(() => {
    const merged = [...allVarNames];
    const seen = new Set(allVarNames.map((n) => n.toLowerCase()));
    for (const v of extractVariables(instruction)) {
      if (!seen.has(v.toLowerCase())) {
        seen.add(v.toLowerCase());
        merged.push(v);
      }
    }
    return merged;
  }, [allVarNames, instruction]);

  const filteredVars = useMemo(() => {
    if (!varFilter) return liveVarNames;
    const lower = varFilter.toLowerCase();
    return liveVarNames.filter((v) => v.toLowerCase().includes(lower));
  }, [liveVarNames, varFilter]);

  useEffect(() => {
    const t = setTimeout(() => textareaRef.current?.focus(), 80);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !showVarDropdown) onClose();
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose, showVarDropdown]);

  const handleInstructionChange = useCallback((e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const val = e.target.value;
    setInstruction(val);
    const pos = e.target.selectionStart;
    const before = val.slice(0, pos);
    const match = before.match(/\[\[([^\]]*)$/);
    if (match) {
      setShowVarDropdown(true);
      setVarFilter(match[1]);
      setVarIdx(0);
      setTriggerPos(before.lastIndexOf('[['));
    } else {
      setShowVarDropdown(false);
    }
    if (overlayRef.current && textareaRef.current) {
      overlayRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  }, []);

  const insertVariable = useCallback((varName: string) => {
    if (triggerPos === null) return;
    const before = instruction.slice(0, triggerPos);
    const after = instruction.slice(textareaRef.current?.selectionStart ?? triggerPos);
    const cleaned = after.replace(/^[^\]]*\]\]?/, '');
    const newVal = before + '[[' + varName + ']]' + cleaned;
    setInstruction(newVal);
    setShowVarDropdown(false);
    requestAnimationFrame(() => {
      const ta = textareaRef.current;
      if (!ta) return;
      const cursor = before.length + varName.length + 4;
      ta.setSelectionRange(cursor, cursor);
      ta.focus();
    });
  }, [instruction, triggerPos]);

  const handleKeyDown = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (!showVarDropdown || !filteredVars.length) return;
    if (e.key === 'ArrowDown') { e.preventDefault(); setVarIdx((i) => (i + 1) % filteredVars.length); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); setVarIdx((i) => (i - 1 + filteredVars.length) % filteredVars.length); }
    else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); insertVariable(filteredVars[varIdx]); }
    else if (e.key === 'Escape') { e.preventDefault(); setShowVarDropdown(false); }
  }, [showVarDropdown, filteredVars, varIdx, insertVariable]);

  const overlayContent = useMemo(() => {
    const segments = parseVariableSegments(instruction);
    return segments.map((seg, i) => {
      if (seg.type === 'text') return <span key={i}>{seg.content}</span>;
      const color = getVariableColor(seg.content, liveVarNames);
      return (
        <span key={i} className={`${color.bg} ${color.text} rounded-sm`}>
          {'[[' + seg.content + ']]'}
        </span>
      );
    });
  }, [instruction, liveVarNames]);

  const handleSave = useCallback(() => {
    onSave({
      ...element,
      title: title.trim() || element.title,
      instruction: instruction.trim() || element.instruction,
      customExplanation: explanation.trim() || undefined,
    });
  }, [element, title, instruction, explanation, onSave]);

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center animate-overlay-in"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="absolute inset-0 bg-black/30 backdrop-blur-[1px]" />
      <div className="relative w-full max-w-lg mx-4 bg-surface rounded-xl border border-border card-shadow-elevated animate-modal-in overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border-subtle">
          <div className="flex items-center gap-2.5 min-w-0">
            <h3 className="text-sm font-semibold text-heading truncate">Edit Element</h3>
            <div className={cn('inline-flex items-center gap-1 px-1.5 py-0.5 rounded shrink-0', chip.bg, chip.text)}>
              {Icon && <Icon className="w-3 h-3 shrink-0" />}
              <span className="text-[10px] font-medium">{label}</span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="px-5 py-4 space-y-3.5">
          {/* Title */}
          <div>
            <label className="block text-[11px] font-medium text-muted mb-1">Title</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full h-8 px-3 rounded-lg bg-surface-tertiary border border-border text-xs font-semibold text-heading focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
              placeholder="Element title"
            />
          </div>

          {/* Instruction with variable highlighting */}
          <div>
            <label className="block text-[11px] font-medium text-muted mb-1">Instruction</label>
            <div className="relative rounded-lg bg-surface-tertiary border border-border focus-within:ring-2 focus-within:ring-accent/20 focus-within:border-accent transition-colors">
              <div
                ref={overlayRef}
                className="absolute inset-0 px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap break-words pointer-events-none overflow-hidden z-[1]"
                aria-hidden
              >
                {overlayContent}
              </div>
              <textarea
                ref={textareaRef}
                value={instruction}
                onChange={handleInstructionChange}
                onKeyDown={handleKeyDown}
                onScroll={() => {
                  if (overlayRef.current && textareaRef.current) {
                    overlayRef.current.scrollTop = textareaRef.current.scrollTop;
                  }
                }}
                rows={4}
                className="relative w-full px-3 py-2 rounded-lg bg-transparent text-xs leading-relaxed resize-none focus:outline-none"
                style={{ color: 'transparent', caretColor: 'var(--color-heading, #1a1a2e)' }}
                placeholder="What should this element show?"
              />
              {showVarDropdown && filteredVars.length > 0 && (
                <div className="absolute left-0 right-0 z-10 mt-1 rounded-lg border border-border bg-surface card-shadow-elevated overflow-hidden max-h-[140px] overflow-y-auto">
                  {filteredVars.map((v, i) => {
                    const color = getVariableColor(v, liveVarNames);
                    return (
                      <button
                        key={v}
                        type="button"
                        onMouseDown={(e) => { e.preventDefault(); insertVariable(v); }}
                        className={`w-full text-left px-3 py-2 text-xs flex items-center gap-2 transition-colors cursor-pointer ${
                          i === varIdx ? 'bg-accent/10 text-accent' : 'text-heading hover:bg-surface-tertiary'
                        }`}
                      >
                        <span className={`text-[10px] px-1 py-0.5 rounded font-medium ${color.bg} ${color.text}`}>[[</span>
                        <span>{v}</span>
                        <span className={`text-[10px] px-1 py-0.5 rounded font-medium ${color.bg} ${color.text}`}>]]</span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
            <p className="text-[10px] text-faint mt-1">Type <span className="font-mono bg-surface-tertiary px-0.5 rounded">[[</span> to insert a variable.</p>
          </div>

          {/* Custom explanation */}
          <div>
            <label className="block text-[11px] font-medium text-muted mb-1">Custom explanation <span className="text-faint">(optional)</span></label>
            <input
              type="text"
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              className="w-full h-8 px-3 rounded-lg bg-surface-tertiary border border-border text-xs text-heading focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
              placeholder="Additional context for Glean..."
            />
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 px-5 py-3 border-t border-border-subtle bg-surface-secondary/50">
          <button
            onClick={onClose}
            className="h-8 px-4 rounded-lg text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          >
            Cancel
          </button>
          <button
            onClick={handleSave}
            className="flex items-center gap-1.5 h-8 px-4 rounded-lg bg-accent text-white text-xs font-medium hover:bg-accent-hover transition-colors cursor-pointer"
          >
            <Check className="w-3 h-3" />
            Save
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// ─── Variable Pills ──────────────────────────────────────────────────────────

interface VariablePillsProps {
  variables: AISitePlan['variables'];
  allVarNames: string[];
  onChange: (variables: AISitePlan['variables']) => void;
}

function VariablePills({ variables, allVarNames, onChange }: VariablePillsProps) {
  if (variables.length === 0) return null;

  const updateVariable = (index: number, field: 'defaultValue' | 'description', value: string) => {
    const updated = [...variables];
    updated[index] = { ...updated[index], [field]: value };
    onChange(updated);
  };

  const removeVariable = (index: number) => {
    onChange(variables.filter((_, i) => i !== index));
  };

  return (
    <div className="space-y-2">
      <label className="block text-xs font-medium text-heading">Variables</label>
      <div className="flex flex-wrap gap-2">
        {variables.map((v, i) => {
          const color = getVariableColor(v.name, allVarNames);
          return (
            <div key={v.name} className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg ${color.bg} border ${color.border}`}>
              <span className={`text-xs font-medium ${color.text}`}>[[{v.name}]]</span>
              <input
                type="text"
                value={v.defaultValue || ''}
                onChange={(e) => updateVariable(i, 'defaultValue', e.target.value)}
                placeholder="Default value"
                className="h-5 w-24 px-1.5 rounded bg-surface border border-border-subtle text-[11px] text-heading placeholder:text-faint focus:outline-none focus:ring-1 focus:ring-accent/30"
              />
              <button
                onClick={() => removeVariable(i)}
                className="w-4 h-4 rounded flex items-center justify-center text-muted hover:text-red-500 transition-colors cursor-pointer"
              >
                <X className="w-3 h-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ─── Row grouping helper ─────────────────────────────────────────────────────

interface RowItem {
  element: AISitePlanElement;
  originalIndex: number;
}

function groupByRows(elements: AISitePlanElement[]): RowItem[][] {
  const indexed = elements.map((element, originalIndex) => ({ element, originalIndex }));
  indexed.sort((a, b) => a.element.layout.y - b.element.layout.y || a.element.layout.x - b.element.layout.x);

  const rows: RowItem[][] = [];
  let currentY = -1;

  for (const item of indexed) {
    if (item.element.layout.y !== currentY) {
      rows.push([]);
      currentY = item.element.layout.y;
    }
    rows[rows.length - 1].push(item);
  }

  return rows;
}

// ─── Main Preview Component ──────────────────────────────────────────────────

interface SitePlanPreviewProps {
  plan: AISitePlan;
  onPlanChange: (plan: AISitePlan) => void;
}

export default function SitePlanPreview({ plan, onPlanChange }: SitePlanPreviewProps) {
  const [editingIndex, setEditingIndex] = useState<number | null>(null);

  const allVarNames = useMemo(() => {
    const fromPlan = plan.variables.map((v) => v.name);
    const seen = new Set(fromPlan.map((n) => n.toLowerCase()));
    for (const el of plan.elements) {
      for (const v of extractVariables(el.instruction)) {
        if (!seen.has(v.toLowerCase())) {
          seen.add(v.toLowerCase());
          fromPlan.push(v);
        }
      }
    }
    return fromPlan;
  }, [plan.variables, plan.elements]);

  const handleRemoveElement = useCallback((index: number) => {
    onPlanChange({ ...plan, elements: plan.elements.filter((_, i) => i !== index) });
    if (editingIndex === index) setEditingIndex(null);
  }, [plan, editingIndex, onPlanChange]);

  const handleUpdateElement = useCallback((index: number, updated: AISitePlanElement) => {
    const elements = [...plan.elements];
    elements[index] = updated;

    // Sync: detect any new variables introduced in the updated instruction
    const existingVarNames = new Set(plan.variables.map((v) => v.name.toLowerCase()));
    const newVars = [...plan.variables];
    for (const v of extractVariables(updated.instruction)) {
      if (!existingVarNames.has(v.toLowerCase())) {
        existingVarNames.add(v.toLowerCase());
        newVars.push({ name: v });
      }
    }

    onPlanChange({ ...plan, elements, variables: newVars });
    setEditingIndex(null);
  }, [plan, onPlanChange]);

  const handleNameChange = useCallback((name: string) => {
    onPlanChange({ ...plan, name });
  }, [plan, onPlanChange]);

  const handleDescriptionChange = useCallback((description: string) => {
    onPlanChange({ ...plan, description });
  }, [plan, onPlanChange]);

  const handleVariablesChange = useCallback((variables: AISitePlan['variables']) => {
    onPlanChange({ ...plan, variables });
  }, [plan, onPlanChange]);

  const rows = groupByRows(plan.elements);

  return (
    <div className="space-y-4">
      {/* Site metadata */}
      <div className="space-y-2">
        <input
          type="text"
          value={plan.name}
          onChange={(e) => handleNameChange(e.target.value)}
          className="w-full h-9 px-3 rounded-lg bg-surface-tertiary border border-border text-sm font-semibold text-heading focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
          placeholder="Site name"
        />
        <input
          type="text"
          value={plan.description || ''}
          onChange={(e) => handleDescriptionChange(e.target.value)}
          className="w-full h-8 px-3 rounded-lg bg-surface-tertiary border border-border text-xs text-muted focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
          placeholder="Description (optional)"
        />
      </div>

      {/* Grid preview */}
      <div className="space-y-2">
        <label className="block text-xs font-medium text-heading">
          Elements ({plan.elements.length})
        </label>
        <div className="space-y-1.5">
          {rows.map((row, rowIdx) => {
            const totalW = row.reduce((sum, { element }) => sum + element.layout.w, 0);
            return (
              <div key={rowIdx} className="flex gap-1.5">
                {row.map(({ element, originalIndex }) => {
                  const pct = (element.layout.w / Math.max(totalW, 12)) * 100;
                  return (
                    <div
                      key={originalIndex}
                      className="min-w-0"
                      style={{ flex: `0 1 ${pct}%` }}
                    >
                      <MiniElementCard
                        element={element}
                        onEdit={() => setEditingIndex(originalIndex)}
                        onRemove={() => handleRemoveElement(originalIndex)}
                      />
                    </div>
                  );
                })}
              </div>
            );
          })}
        </div>
      </div>

      {/* Variables — below elements */}
      <VariablePills variables={plan.variables} allVarNames={allVarNames} onChange={handleVariablesChange} />

      {/* Edit modal */}
      {editingIndex !== null && plan.elements[editingIndex] && (
        <ElementEditModal
          element={plan.elements[editingIndex]}
          allVarNames={allVarNames}
          onSave={(updated) => handleUpdateElement(editingIndex, updated)}
          onClose={() => setEditingIndex(null)}
        />
      )}
    </div>
  );
}
