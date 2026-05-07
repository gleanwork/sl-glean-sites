import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import type { LayoutItem } from 'react-grid-layout';
import { useSitesStore } from '@/lib/store/sites-store';
import type { Site, SiteElement, SiteLayoutItem, Variable } from '@/lib/types/site';
import type { DataType, DataTypeConfig, GleanAgentConfig } from '@/lib/types/data-types';
import { generateId } from '@/lib/utils/id';
import { extractAllVariables } from '@/lib/utils/variables';
import SiteGrid from '@/components/layout/SiteGrid';
import ElementCard from '@/components/site/ElementCard';
import ElementConfigModal from '@/components/site/ElementConfigModal';
import InlineEdit from '@/components/shared/InlineEdit';
import { useKeyboardShortcuts } from '@/lib/hooks/useKeyboardShortcuts';
import { useThemeStore } from '@/lib/store/theme-store';
import ConfirmDialog from '@/components/ConfirmDialog';
import { Plus, Play, Save, ArrowLeft } from 'lucide-react';

export default function SiteBuilder() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { getSite, addSite, updateSite } = useSitesStore();

  const isNew = !id;

  const [site, setSite] = useState<Site>(() => {
    if (!isNew && id) {
      const existing = getSite(id);
      if (existing) return existing;
    }
    return createNewSite();
  });

  useEffect(() => {
    if (!isNew && id && !getSite(id)) {
      navigate('/', { replace: true });
    }
  }, [id, isNew, getSite, navigate]);

  // Modal state: null = closed, 'new' = creating, string = editing element by id
  const [modalTarget, setModalTarget] = useState<string | null>(null);
  const [deletingElementId, setDeletingElementId] = useState<string | null>(null);
  const { toggleTheme } = useThemeStore();

  // Auto-save debounce
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasSavedOnce = useRef(false);

  const detectedVariables = useMemo(
    () => extractAllVariables(site.elements.map((e) => e.instruction)),
    [site.elements],
  );

  const syncVariables = useCallback(
    (elements: SiteElement[]) => {
      const names = extractAllVariables(elements.map((e) => e.instruction));
      const existingMap = new Map(site.variables.map((v) => [v.name.toLowerCase(), v]));
      const newVars: Variable[] = names.map((name) => {
        const existing = existingMap.get(name.toLowerCase());
        return existing || { id: generateId(), name, defaultValue: '', description: '' };
      });
      return newVars;
    },
    [site.variables],
  );

  // ─── Save logic ────────────────────────────────────────────────────

  const doSave = useCallback(() => {
    const now = new Date().toISOString();
    const toSave = { ...site, updatedAt: now };

    if (isNew && !hasSavedOnce.current) {
      addSite(toSave);
      hasSavedOnce.current = true;
      // Replace URL so future saves use updateSite
      window.history.replaceState(null, '', `/sites/${toSave.id}/edit`);
    } else {
      updateSite(site.id, toSave);
    }
  }, [site, isNew, addSite, updateSite]);

  // Debounced auto-save when site changes (after initial creation)
  useEffect(() => {
    if (site.elements.length === 0 && isNew) return; // don't save empty new sites
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      doSave();
    }, 2000);
    return () => { if (saveTimerRef.current) clearTimeout(saveTimerRef.current); };
  }, [site, doSave, isNew]);

  const handleManualSave = () => {
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    doSave();
  };

  // ─── Element handlers ──────────────────────────────────────────────

  const handleAddElement = (updates: {
    title?: string;
    instruction: string;
    dataType: DataType;
    dataTypeConfig: DataTypeConfig;
    customExplanation?: string;
    customPromptOverride?: string;
  }) => {
    const newElement: SiteElement = { id: generateId(), ...updates };
    const newLayout: SiteLayoutItem = {
      i: newElement.id,
      x: (site.elements.length * 4) % 12,
      y: Infinity,
      w: 4,
      h: 3,
      minW: 2,
      minH: 2,
    };
    const elements = [...site.elements, newElement];
    setSite((prev) => ({
      ...prev,
      elements,
      layout: [...prev.layout, newLayout],
      variables: syncVariables(elements),
    }));
    setModalTarget(null);
  };

  const handleUpdateElement = (elementId: string, updates: {
    title?: string;
    instruction: string;
    dataType: DataType;
    dataTypeConfig: DataTypeConfig;
    customExplanation?: string;
    customPromptOverride?: string;
  }) => {
    const elements = site.elements.map((e) =>
      e.id === elementId ? { ...e, ...updates } : e,
    );
    setSite((prev) => ({
      ...prev,
      elements,
      variables: syncVariables(elements),
    }));
    setModalTarget(null);
  };

  const handleDuplicateElement = (elementId: string) => {
    const original = site.elements.find((e) => e.id === elementId);
    if (!original) return;
    const clone: SiteElement = {
      ...original,
      id: generateId(),
      lastResult: undefined,
      lastRunAt: undefined,
    };
    const newLayout: SiteLayoutItem = {
      i: clone.id,
      x: (site.elements.length * 4) % 12,
      y: Infinity,
      w: 4,
      h: 3,
      minW: 2,
      minH: 2,
    };
    const elements = [...site.elements, clone];
    setSite((prev) => ({
      ...prev,
      elements,
      layout: [...prev.layout, newLayout],
      variables: syncVariables(elements),
    }));
  };

  const confirmDeleteElement = (elementId: string) => {
    const elements = site.elements.filter((e) => e.id !== elementId);
    setSite((prev) => ({
      ...prev,
      elements,
      layout: prev.layout.filter((l) => l.i !== elementId),
      variables: syncVariables(elements),
    }));
  };

  const handleLayoutChange = (newLayout: LayoutItem[]) => {
    setSite((prev) => ({
      ...prev,
      layout: newLayout.map((l) => ({
        i: l.i,
        x: l.x,
        y: l.y,
        w: l.w,
        h: l.h,
        minW: l.minW,
        minH: l.minH,
      })),
    }));
  };

  const handleRun = () => {
    handleManualSave();
    navigate(`/sites/${site.id}/view`);
  };

  // Keyboard shortcuts
  useKeyboardShortcuts({
    onSave: handleManualSave,
    onNew: () => setModalTarget('new'),
    onRun: handleRun,
    onToggleTheme: toggleTheme,
  });

  // Get the element being edited (for modal)
  const editingElement = modalTarget && modalTarget !== 'new'
    ? site.elements.find((e) => e.id === modalTarget)
    : null;

  // ─── Render ────────────────────────────────────────────────────────

  return (
    <div className="px-4 sm:px-6 lg:px-8 py-6">
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            onClick={() => navigate('/')}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0 flex-1">
            <InlineEdit
              value={site.name}
              placeholder="Untitled Site"
              onSave={(name) => setSite((prev) => ({ ...prev, name }))}
              className="text-lg font-bold text-heading"
              inputClassName="text-lg font-bold text-heading"
              as="h1"
            />
            <InlineEdit
              value={site.description || ''}
              placeholder="Add description..."
              onSave={(desc) => setSite((prev) => ({ ...prev, description: desc || undefined }))}
              className="text-xs text-faint mt-0.5 block max-w-lg truncate"
              inputClassName="text-xs text-muted"
              as="p"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleManualSave}
            className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border text-sm text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          >
            <Save className="w-3.5 h-3.5" />
            Save
          </button>
          <button
            onClick={handleRun}
            className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors cursor-pointer"
          >
            <Play className="w-3.5 h-3.5" />
            Run
          </button>
        </div>
      </div>

      {/* Grid with Elements */}
      {site.elements.length > 0 && (
        <SiteGrid
          layouts={site.layout}
          onLayoutChange={handleLayoutChange}
          isEditable
        >
          {site.elements.map((element) => (
            <div key={element.id}>
              <ElementCard
                title={element.title}
                dataType={element.dataType}
                isEditable
                onConfigure={() => setModalTarget(element.id)}
                onDuplicate={() => handleDuplicateElement(element.id)}
                onDelete={() => setDeletingElementId(element.id)}
              >
                <div className="text-xs text-muted leading-relaxed">
                  {element.dataType === 'glean_agent' ? (
                    <p className="line-clamp-3">
                      <span className="text-faint">Agent: </span>
                      {(element.dataTypeConfig as GleanAgentConfig).agentName || 'Not configured'}
                    </p>
                  ) : (
                    <p className="line-clamp-6 whitespace-pre-wrap">{element.instruction}</p>
                  )}
                  {element.customExplanation && (
                    <p className="mt-2 text-faint italic line-clamp-2">
                      {element.customExplanation}
                    </p>
                  )}
                </div>
              </ElementCard>
            </div>
          ))}
        </SiteGrid>
      )}

      {/* Add Element Button */}
      <div className="mt-4">
        <button
          onClick={() => setModalTarget('new')}
          className="w-full py-8 rounded-xl border-2 border-dashed border-border hover:border-accent/40 hover:bg-accent-light transition-all flex flex-col items-center gap-2 cursor-pointer group"
        >
          <div className="w-10 h-10 rounded-full bg-surface-tertiary group-hover:bg-accent/10 flex items-center justify-center transition-colors">
            <Plus className="w-5 h-5 text-muted group-hover:text-accent transition-colors" />
          </div>
          <span className="text-sm text-muted group-hover:text-accent transition-colors">
            Add Element
          </span>
        </button>
      </div>

      {/* Config Modal — new element */}
      {modalTarget === 'new' && (
        <ElementConfigModal
          existingDataType={null}
          instruction=""
          availableVariables={detectedVariables}
          onSave={handleAddElement}
          onClose={() => setModalTarget(null)}
        />
      )}

      {/* Config Modal — editing existing element */}
      {editingElement && (
        <ElementConfigModal
          existingDataType={editingElement.dataType}
          title={editingElement.title}
          instruction={editingElement.instruction}
          customExplanation={editingElement.customExplanation}
          customPromptOverride={editingElement.customPromptOverride}
          existingAgentConfig={editingElement.dataType === 'glean_agent' ? editingElement.dataTypeConfig as GleanAgentConfig : undefined}
          availableVariables={detectedVariables}
          onSave={(updates) => handleUpdateElement(editingElement.id, updates)}
          onClose={() => setModalTarget(null)}
        />
      )}

      {/* Delete element confirmation */}
      {deletingElementId && (
        <ConfirmDialog
          title="Delete element?"
          description="This element and its configuration will be permanently removed."
          confirmLabel="Delete"
          destructive
          onConfirm={() => {
            confirmDeleteElement(deletingElementId);
            setDeletingElementId(null);
          }}
          onCancel={() => setDeletingElementId(null)}
        />
      )}
    </div>
  );
}

function createNewSite(): Site {
  const now = new Date().toISOString();
  return {
    id: generateId(),
    name: 'Untitled Site',
    description: '',
    variables: [],
    elements: [],
    layout: [],
    authorId: 'local',
    authorName: 'Me',
    visibility: 'private',
    createdAt: now,
    updatedAt: now,
  };
}
