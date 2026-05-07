import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useScrollLock } from '@/lib/utils/useScrollLock';
import { getModifierKey } from '@/lib/utils/platform';
import type { Site, SavedRun, PublishedRun } from '@/lib/types/site';
import { extractAllVariables, getVariableColor } from '@/lib/utils/variables';
import VariableText from '@/components/shared/VariableText';
import { X, Play, Bookmark, Save, Trash2, Clock, AlertTriangle, Check, Pencil, Globe, Copy } from 'lucide-react';

interface RunSelectorProps {
  site: Site;
  savedRuns?: SavedRun[];
  isAuthor?: boolean;
  publishedRuns?: PublishedRun[];
  onPublishToggle?: (run: SavedRun, publish: boolean) => void;
  onRun: (values: Record<string, string>, runName?: string, runId?: string) => void;
  onSaveAndRun: (name: string, values: Record<string, string>) => void;
  onSave?: (name: string, values: Record<string, string>) => void;
  onUpdateRun?: (runId: string, updates: { name?: string; values?: Record<string, string> }) => void;
  onDeleteRun: (runId: string) => void;
  onDeleteAllRuns?: () => void;
  onClose: () => void;
}

export default function RunSelector({
  site,
  savedRuns: savedRunsProp,
  isAuthor,
  publishedRuns,
  onPublishToggle,
  onRun,
  onSaveAndRun,
  onSave,
  onUpdateRun,
  onDeleteRun,
  onDeleteAllRuns,
  onClose,
}: RunSelectorProps) {
  // Derive variable names from element instructions + site name
  const variables = useMemo(() => {
    const derivedNames = extractAllVariables(
      site.elements.map((e) => e.instruction),
      [site.name, site.description || ''],
    );
    const varMap = new Map(site.variables.map((v) => [v.name.toLowerCase(), v]));
    return derivedNames.map((name) => {
      return varMap.get(name.toLowerCase()) || { id: name, name, defaultValue: '', description: '' };
    });
  }, [site.elements, site.variables, site.name, site.description]);

  const variableNames = useMemo(() => variables.map((v) => v.name), [variables]);

  const runNamePlaceholder = useMemo(() => {
    if (variables.length === 0) return 'e.g., My Run';
    const examples = variables.map((v) => {
      const match = v.description?.match(/e\.g\.\s*[,:]?\s*"([^"]+)"/i);
      return match ? match[1] : v.name;
    });
    return `e.g., ${examples.join(' - ')}`;
  }, [variables]);

  const savedRuns = useMemo(
    () => [...(savedRunsProp ?? [])].sort(
      (a, b) => new Date(b.lastUsedAt).getTime() - new Date(a.lastUsedAt).getTime(),
    ),
    [savedRunsProp],
  );

  // Form state
  const [runName, setRunName] = useState('');
  const [values, setValues] = useState<Record<string, string>>(() => {
    const initial: Record<string, string> = {};
    for (const v of variables) {
      initial[v.name] = v.defaultValue || '';
    }
    return initial;
  });

  // Editing an existing saved run
  const [editingRunId, setEditingRunId] = useState<string | null>(null);

  // Delete confirmation states
  const [confirmDeleteAll, setConfirmDeleteAll] = useState(false);
  const [confirmDeleteRunId, setConfirmDeleteRunId] = useState<string | null>(null);

  // Save success flash
  const [saveFlash, setSaveFlash] = useState(false);

  // Auto-focus first variable input
  const firstInputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const t = setTimeout(() => firstInputRef.current?.focus(), 120);
    return () => clearTimeout(t);
  }, []);

  const allFilled = variables.every((v) => values[v.name]?.trim());

  // ─── Refs for fresh state in keyboard handler ────────────────────────
  const valuesRef = useRef(values);
  valuesRef.current = values;
  const runNameRef = useRef(runName);
  runNameRef.current = runName;
  const editingRunIdRef = useRef(editingRunId);
  editingRunIdRef.current = editingRunId;

  const resetForm = () => {
    setRunName('');
    setEditingRunId(null);
    const initial: Record<string, string> = {};
    for (const v of variables) {
      initial[v.name] = v.defaultValue || '';
    }
    setValues(initial);
  };

  const handleRun = () => {
    if (!allFilled) return;
    onRun(values);
  };

  const handleSaveAndRun = () => {
    if (!allFilled) return;
    if (editingRunId && onUpdateRun) {
      // Update existing run and then run it
      const name = runName.trim() || autoName(values);
      onUpdateRun(editingRunId, { name, values });
      onRun(values, name, editingRunId);
      return;
    }
    const name = runName.trim() || autoName(values);
    onSaveAndRun(name, values);
  };

  const handleSaveOnly = () => {
    if (!allFilled) return;
    const name = runName.trim() || autoName(values);

    if (editingRunId && onUpdateRun) {
      // Update existing run
      onUpdateRun(editingRunId, { name, values });
      setSaveFlash(true);
      setTimeout(() => setSaveFlash(false), 4000);
      resetForm();
      setTimeout(() => firstInputRef.current?.focus(), 50);
      return;
    }

    if (!onSave) return;
    onSave(name, values);
    setSaveFlash(true);
    setTimeout(() => setSaveFlash(false), 4000);
    resetForm();
    setTimeout(() => firstInputRef.current?.focus(), 50);
  };

  const handleRunSaved = (run: SavedRun) => {
    onRun(run.values, run.name, run.id);
  };

  const handleEditRun = (run: SavedRun) => {
    setEditingRunId(run.id);
    setRunName(run.name);
    setValues({ ...run.values });
    // Scroll to form and focus
    setTimeout(() => firstInputRef.current?.focus(), 50);
  };

  const handleCancelEdit = () => {
    resetForm();
  };

  const handleDeleteAll = () => {
    if (!onDeleteAllRuns) return;
    onDeleteAllRuns();
    setConfirmDeleteAll(false);
  };

  // ─── Keyboard handler with refs to avoid stale closures ──────────────
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (confirmDeleteAll) {
        setConfirmDeleteAll(false);
      } else if (editingRunIdRef.current) {
        resetForm();
      } else {
        onClose();
      }
    }
    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
      e.preventDefault();
      const currentValues = valuesRef.current;
      const currentAllFilled = variables.every((v) => currentValues[v.name]?.trim());
      if (!currentAllFilled) return;

      const currentEditId = editingRunIdRef.current;
      const name = runNameRef.current.trim() || autoName(currentValues);

      if (currentEditId && onUpdateRun) {
        onUpdateRun(currentEditId, { name, values: currentValues });
        onRun(currentValues, name, currentEditId);
      } else {
        onSaveAndRun(name, currentValues);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose, confirmDeleteAll, variables, onSaveAndRun, onUpdateRun, onRun]);

  useScrollLock(true);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  const isEditing = editingRunId !== null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center animate-overlay-in"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />

      {/* Modal */}
      <div className="relative w-full max-w-xl mx-4 max-h-[85vh] flex flex-col bg-surface rounded-2xl border border-border card-shadow-elevated animate-modal-in overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border-subtle">
          <div>
            <h2 className="text-base font-semibold text-heading">
              Manage Runs: <VariableText text={site.name} className="inline" />
            </h2>
            <p className="text-[11px] text-faint mt-0.5">
              {variables.length} variable{variables.length !== 1 ? 's' : ''}
              {savedRuns.length > 0 && ` · ${savedRuns.length} saved run${savedRuns.length !== 1 ? 's' : ''}`}
            </p>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6">
          {/* Published Runs (subscriber view) */}
          {!isAuthor && publishedRuns && publishedRuns.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-heading uppercase tracking-wider mb-3 flex items-center gap-1.5">
                <Globe className="w-3 h-3 text-green-600" />
                Published by {site.authorName}
              </h3>
              <div className="space-y-2">
                {publishedRuns.map((pr) => (
                  <div
                    key={pr.id}
                    className="group rounded-lg border border-green-200/60 bg-green-50/30 hover:border-green-300/60 transition-colors dark:border-green-800/40 dark:bg-green-900/10"
                  >
                    <div className="flex items-center gap-2 px-3 pt-3 pb-1">
                      <Globe className="w-3.5 h-3.5 text-green-600 shrink-0" />
                      <span className="text-sm font-medium text-heading truncate flex-1">
                        {pr.name}
                      </span>
                      <button
                        onClick={() => {
                          if (!onSave) return;
                          onSave(`${pr.name} (copy)`, pr.values);
                        }}
                        className="flex items-center gap-1 h-7 px-2 rounded-md text-[11px] text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer opacity-0 group-hover:opacity-100 shrink-0"
                        title="Fork to my runs"
                      >
                        <Copy className="w-3 h-3" />
                        Fork
                      </button>
                      <button
                        onClick={() => onRun(pr.values, pr.name)}
                        className="flex items-center gap-1 h-7 px-2.5 rounded-md bg-accent text-white text-xs font-medium hover:bg-accent-hover transition-colors cursor-pointer shrink-0"
                      >
                        <Play className="w-3 h-3" />
                        Run
                      </button>
                    </div>
                    <div className="px-3 pb-2.5">
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(pr.values).map(([key, val]) => {
                          const c = getVariableColor(key, variableNames);
                          return (
                            <span
                              key={key}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${c.bg} ${c.text} text-[11px]`}
                            >
                              <span className="font-medium">{key}:</span>
                              <span>{val}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Saved Runs */}
          {savedRuns.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-semibold text-heading uppercase tracking-wider">
                  Saved Runs
                </h3>
                {onDeleteAllRuns && savedRuns.length > 1 && (
                  !confirmDeleteAll ? (
                    <button
                      onClick={() => setConfirmDeleteAll(true)}
                      className="text-[11px] text-faint hover:text-danger transition-colors cursor-pointer"
                    >
                      Delete all
                    </button>
                  ) : (
                    <div className="flex items-center gap-2 animate-fade-in">
                      <AlertTriangle className="w-3 h-3 text-danger" />
                      <span className="text-[11px] text-danger font-medium">
                        Delete {savedRuns.length} runs?
                      </span>
                      <button
                        onClick={handleDeleteAll}
                        className="text-[11px] font-semibold text-danger hover:text-red-600 transition-colors cursor-pointer"
                      >
                        Yes, delete all
                      </button>
                      <button
                        onClick={() => setConfirmDeleteAll(false)}
                        className="text-[11px] text-muted hover:text-heading transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  )
                )}
              </div>
              <div className="space-y-2">
                {savedRuns.map((run) => (
                  <div
                    key={run.id}
                    className={`group rounded-lg border transition-colors ${
                      editingRunId === run.id
                        ? 'border-accent/40 bg-accent/5'
                        : 'border-border-subtle bg-surface-secondary/50 hover:border-accent/30'
                    }`}
                  >
                    {/* Top row: name + edit/run buttons */}
                    <div className="flex items-center gap-2 px-3 pt-3 pb-1">
                      <Bookmark className="w-3.5 h-3.5 text-accent shrink-0" />
                      <span className="text-sm font-medium text-heading truncate flex-1">
                        {run.name}
                      </span>
                      {editingRunId === run.id && (
                        <span className="text-[10px] font-semibold text-accent bg-accent/10 px-1.5 py-0.5 rounded shrink-0">
                          Editing
                        </span>
                      )}
                      {confirmDeleteRunId !== run.id && (
                        <>
                          {isAuthor && onPublishToggle && (() => {
                            const isPublished = publishedRuns?.some((pr) => pr.id === run.id);
                            return (
                              <button
                                onClick={() => onPublishToggle(run, !isPublished)}
                                className={`w-7 h-7 rounded-md flex items-center justify-center transition-colors cursor-pointer shrink-0 ${
                                  isPublished
                                    ? 'text-green-600 bg-green-500/10 hover:bg-green-500/20'
                                    : 'text-faint hover:text-green-600 hover:bg-green-500/10 opacity-0 group-hover:opacity-100'
                                }`}
                                title={isPublished ? 'Unpublish run (subscribers can see this)' : 'Publish run for subscribers'}
                              >
                                <Globe className="w-3.5 h-3.5" />
                              </button>
                            );
                          })()}
                          {onUpdateRun && (
                            <button
                              onClick={() => handleEditRun(run)}
                              className="w-7 h-7 rounded-md flex items-center justify-center text-faint hover:text-accent hover:bg-accent/10 transition-colors cursor-pointer opacity-0 group-hover:opacity-100 shrink-0"
                              title="Edit run"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            onClick={() => handleRunSaved(run)}
                            className="flex items-center gap-1 h-7 px-2.5 rounded-md bg-accent text-white text-xs font-medium hover:bg-accent-hover transition-colors cursor-pointer shrink-0"
                          >
                            <Play className="w-3 h-3" />
                            Run
                          </button>
                        </>
                      )}
                    </div>
                    {/* Variable pills */}
                    <div className="px-3 pb-1">
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(run.values).map(([key, val]) => {
                          const c = getVariableColor(key, variableNames);
                          return (
                            <span
                              key={key}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md ${c.bg} ${c.text} text-[11px]`}
                            >
                              <span className="font-medium">{key}:</span>
                              <span>{val}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>
                    {/* Bottom row: last used + trash */}
                    <div className="flex items-center justify-between px-3 pb-2.5 pt-0.5">
                      <div className="flex items-center gap-1 text-[10px] text-faint">
                        <Clock className="w-3 h-3" />
                        Last used {formatRelativeTime(run.lastUsedAt)}
                      </div>
                      {confirmDeleteRunId === run.id ? (
                        <div className="flex items-center gap-1 animate-fade-in">
                          <span className="text-[11px] text-danger font-medium whitespace-nowrap">Delete?</span>
                          <button
                            onClick={() => { onDeleteRun(run.id); setConfirmDeleteRunId(null); }}
                            className="h-6 px-2 rounded-md text-xs font-semibold text-danger hover:bg-red-500/10 transition-colors cursor-pointer"
                          >
                            Yes
                          </button>
                          <button
                            onClick={() => setConfirmDeleteRunId(null)}
                            className="h-6 px-2 rounded-md text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
                          >
                            No
                          </button>
                        </div>
                      ) : (
                        <button
                          onClick={() => setConfirmDeleteRunId(run.id)}
                          className="w-6 h-6 rounded-md flex items-center justify-center text-faint hover:text-red-500 hover:bg-red-500/10 transition-colors cursor-pointer opacity-0 group-hover:opacity-100"
                          title="Delete run"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Separator */}
          {savedRuns.length > 0 && !isEditing && (
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-border" />
              <span className="text-[11px] text-faint">or create a new run</span>
              <div className="flex-1 h-px bg-border" />
            </div>
          )}

          {/* Editing banner */}
          {isEditing && (
            <div className="flex items-center gap-3">
              <div className="flex-1 h-px bg-accent/30" />
              <span className="text-[11px] text-accent font-medium">editing run below</span>
              <div className="flex-1 h-px bg-accent/30" />
            </div>
          )}

          {/* Save success flash */}
          {saveFlash && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-green-500/10 border border-green-500/20 text-green-600 text-xs font-medium animate-fade-in">
              <Check className="w-3.5 h-3.5" />
              {isEditing ? 'Run updated!' : 'Run saved! You can add another or close.'}
            </div>
          )}

          {/* New Run / Edit Run Form */}
          <div>
            <div className="mb-3">
              <label className="block text-xs font-medium text-heading mb-1.5">
                Run Name
              </label>
              <input
                type="text"
                value={runName}
                onChange={(e) => setRunName(e.target.value)}
                placeholder={runNamePlaceholder}
                className="w-full h-9 px-3 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
              />
            </div>

            <div className="space-y-3">
              {variables.map((variable, idx) => {
                const color = getVariableColor(variable.name, variableNames);
                return (
                  <div key={variable.id}>
                    <label className="flex items-center gap-1.5 text-xs font-semibold mb-1">
                      <span className={`${color.bg} ${color.text} px-1.5 py-0.5 rounded-md`}>
                        {variable.name}
                      </span>
                    </label>
                    {variable.description && (
                      <p className="text-[11px] text-faint mb-1">{variable.description}</p>
                    )}
                    <input
                      ref={idx === 0 ? firstInputRef : undefined}
                      type="text"
                      value={values[variable.name] || ''}
                      onChange={(e) => setValues({ ...values, [variable.name]: e.target.value })}
                      placeholder={variable.defaultValue || `Enter ${variable.name}...`}
                      className={`w-full h-9 px-3 rounded-lg bg-surface-tertiary border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 transition-colors ${color.border} ${color.focusRing}`}
                    />
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-6 py-4 border-t border-border-subtle bg-surface-secondary/50">
          <p className="text-[11px] text-faint hidden sm:block">
            {getModifierKey()}+Enter to save & run
          </p>
          <div className="flex items-center gap-2 ml-auto">
            {isEditing ? (
              <>
                <button
                  onClick={handleCancelEdit}
                  className="h-9 px-4 rounded-lg text-sm text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
                >
                  Cancel Edit
                </button>
                <button
                  onClick={handleSaveOnly}
                  disabled={!allFilled}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-lg border border-border text-sm text-heading font-medium hover:bg-surface-tertiary disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Save className="w-3.5 h-3.5" />
                  Update
                </button>
                <button
                  onClick={handleSaveAndRun}
                  disabled={!allFilled}
                  className="flex items-center gap-1.5 h-9 px-5 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Update & Run
                </button>
              </>
            ) : (
              <>
                <button
                  onClick={onClose}
                  className="h-9 px-4 rounded-lg text-sm text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                {onSave && (
                  <button
                    onClick={handleSaveOnly}
                    disabled={!allFilled}
                    className="flex items-center gap-1.5 h-9 px-3 rounded-lg border border-border text-sm text-heading hover:bg-surface-tertiary disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    Save
                  </button>
                )}
                <button
                  onClick={handleSaveAndRun}
                  disabled={!allFilled}
                  className="flex items-center gap-1.5 h-9 px-3 rounded-lg bg-accent/10 text-accent text-sm font-medium border border-accent/30 hover:bg-accent/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Bookmark className="w-3.5 h-3.5" />
                  Save & Run
                </button>
                <button
                  onClick={handleRun}
                  disabled={!allFilled}
                  className="flex items-center gap-1.5 h-9 px-4 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                >
                  <Play className="w-3.5 h-3.5" />
                  Run
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

function autoName(values: Record<string, string>): string {
  const parts = Object.values(values).filter(Boolean);
  return parts.join(', ') || 'Unnamed Run';
}

function formatRelativeTime(isoString: string): string {
  const diff = Date.now() - new Date(isoString).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(isoString).toLocaleDateString();
}
