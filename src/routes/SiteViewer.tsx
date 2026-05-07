import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
import { useParams, useNavigate, useLocation } from 'react-router-dom';
import type { LayoutItem } from 'react-grid-layout';
import { useSitesStore, getApiId } from '@/lib/store/sites-store';
import { useToastStore } from '@/lib/store/toast-store';
import { useUserStore } from '@/lib/store/user-store';
import type { Site, SiteElement } from '@/lib/types/site';
import type { DataType, DataTypeConfig, ElementResultData } from '@/lib/types/data-types';
import { cachedChat, clearCache, cachedAgentCall, resetAgentDispatchQueue } from '@/lib/glean/api-client';
import type { GleanAgentConfig, GleanAgentResult } from '@/lib/types/data-types';
import { assemblePrompt, buildConfigHints } from '@/lib/glean/prompts';
import { parseElementResponse } from '@/lib/glean/parsers';
import { getAgentIdForDataType } from '@/lib/glean/agent-ids';
import { useAuth } from '@/lib/auth/AuthContext';
import { generateId } from '@/lib/utils/id';
import SiteGrid from '@/components/layout/SiteGrid';
import ElementCard from '@/components/site/ElementCard';
import ElementConfigModal from '@/components/site/ElementConfigModal';
import RawDataModal from '@/components/site/RawDataModal';
import RunSelector from '@/components/site/RunSelector';
import InlineEdit from '@/components/shared/InlineEdit';
import VariableText from '@/components/shared/VariableText';
import SharePopover, { VisibilityBadge } from '@/components/site/SharePopover';
import { getRenderer } from '@/components/elements/registry';
import { ElementErrorBoundary } from '@/components/ElementErrorBoundary';
import { substituteVariables, extractAllVariables, computeHasVariables, syncVariables } from '@/lib/utils/variables';
import { templateSiteIds } from '@/lib/templates';
import { trackEvent } from '@/lib/analytics/tracker';
import * as sitesApi from '@/lib/api/sites-api';
import * as userApi from '@/lib/api/user-api';
import { isApiAvailable } from '@/lib/api/client';
import type { ShareRecord } from '@/lib/api/sites-api';
import type { Variable, SiteVisibility, SavedRun } from '@/lib/types/site';
import { ArrowLeft, RefreshCw, Bookmark, ChevronDown, Pencil, Plus, X, Check, Copy, XCircle, Sparkles, Globe } from 'lucide-react';

interface ElementState {
  loading: boolean;
  data: ElementResultData | null;
  error?: string;
  warning?: string;
  isEmpty?: boolean;
  rawPrompt?: string;
  rawResponse?: string;
}

const AUTH_PENDING_ERROR = 'Waiting for authentication...';

/** Cap large strings before writing to localStorage to avoid bloat */
const MAX_RAW_LENGTH = 12_000;
function capString(s: string | undefined | null): string {
  if (!s) return '';
  return s.length > MAX_RAW_LENGTH ? s.slice(0, MAX_RAW_LENGTH) + '\n...[truncated]' : s;
}

/** Shape of location.state when navigated with a pre-selected run or from a template */
interface RunLocationState {
  runValues?: Record<string, string>;
  runName?: string;
  runId?: string;
  showRunSelector?: boolean;
  autoRun?: boolean;
  /** Set by handleDuplicateFromViewer — signals the on-mount effect to read
   *  carried-over element results from `_duplicateTransfer` instead of re-executing. */
  isDuplicate?: boolean;
}

/**
 * Module-level transfer buffer for duplicate flow.
 * Avoids serializing potentially large rawResponse data through history.state.
 * Written by handleDuplicateFromViewer, consumed (and cleared) by the on-mount effect.
 */
let _duplicateTransfer: Record<string, ElementState> | null = null;

export default function SiteViewer() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { user, gleanToken } = useAuth();
  const { getSite, updateSite, updateElementResult, clearElementResult, clearAllElementResults, refreshNonOwnedSite } = useSitesStore();
  const { getRuns, loadRuns, addRun, updateRun: updateRunInStore, deleteRun, deleteAllRuns, updateRunLastUsed } = useUserStore();
  const site = id ? getSite(id) : undefined;

  const [variableValues, setVariableValues] = useState<Record<string, string> | null>(null);
  const [elementStates, setElementStates] = useState<Record<string, ElementState>>({});
  const elementStatesRef = useRef(elementStates);
  elementStatesRef.current = elementStates;
  const [configuringElementId, setConfiguringElementId] = useState<string | null>(null);
  const [viewingRawElementId, setViewingRawElementId] = useState<string | null>(null);
  const [showRunSelector, setShowRunSelector] = useState(false);
  const [activeRunName, setActiveRunName] = useState<string | null>(null);
  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [editMode, setEditMode] = useState(false);
  const [editDraft, setEditDraft] = useState<Site | null>(null);
  const [savingRun, setSavingRun] = useState(false);
  const [saveRunDraft, setSaveRunDraft] = useState('');
  const [addingElement, setAddingElement] = useState(false);
  const [showSharePopover, setShowSharePopover] = useState(false);
  const [shares, setShares] = useState<ShareRecord[]>(() => {
    if (!id) return [];
    const s = useSitesStore.getState().getSite(id);
    return (s?.sharedWith ?? []).map((r) => ({
      userId: r.userId,
      userName: r.userName,
      sharedAt: r.sharedAt,
    }));
  });
  const [sharesLoaded, setSharesLoaded] = useState(false);
  const hasRun = useRef(false);
  const consumedLocationState = useRef(false);
  const saveRunInputRef = useRef<HTMLInputElement>(null);
  // Normalize URL: if the param is an API UUID, redirect to the local UUID
  // so saved runs (keyed by local id) and all downstream lookups are consistent.
  useEffect(() => {
    if (!id || !site) return;
    if (site.id !== id && site.apiId === id) {
      navigate(`/sites/${site.id}/view`, { replace: true, state: location.state });
    }
  }, [id, site, navigate, location.state]);

  const localId = site?.id ?? id;

  const [fetchingFromApi, setFetchingFromApi] = useState(false);

  const isKnownTemplate = id ? templateSiteIds.has(id) : false;
  const isOwner = site && user && site.authorId === user.userId && !isKnownTemplate;
  useEffect(() => {
    if (!id || fetchingFromApi) return;
    // Owned sites: trust the local cache (refreshed by hydrateFromApi on startup).
    // Known templates always refresh — localStorage may hold stale/corrupted data.
    if (site && isOwner) return;
    // Non-owned site in cache: stale-while-revalidate — show cached, refresh in background
    if (site && !isOwner) {
      refreshNonOwnedSite(id)
        .catch((err) => { if (import.meta.env.DEV) console.warn('Failed to refresh shared site:', err); });
      return;
    }
    // No cached version: fetch with loading state
    setFetchingFromApi(true);
    refreshNonOwnedSite(id)
      .catch(() => { navigate('/', { replace: true }); })
      .finally(() => setFetchingFromApi(false));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  useEffect(() => {
    if (localId) loadRuns(localId);
  }, [localId, loadRuns]);

  const isAuthor = !isKnownTemplate && site?.authorId === (user?.userId ?? 'local');

  // For non-owners: if a publishedSnapshot exists, overlay its fields so subscribers
  // see the last-published version. For owners: always show the working copy.
  const viewingSite = useMemo(() => {
    if (!site) return undefined;
    if (isAuthor || !site.publishedSnapshot) return site;
    const snap = site.publishedSnapshot;
    return {
      ...site,
      name: snap.name,
      description: snap.description,
      elements: snap.elements as Site['elements'],
      layout: snap.layout as Site['layout'],
      variables: snap.variables as Site['variables'],
      publishedRuns: snap.publishedRuns,
    };
  }, [site, isAuthor]);

  // The "active" site is the edit draft while editing, otherwise the viewing site.
  // All rendering reads from this; non-edit logic (runs, shares) uses `site`.
  const activeSite = editDraft ?? viewingSite;

  // Detect unpublished changes for shared/published sites
  const hasUnpublishedChanges = useMemo(() => {
    if (!site || !isAuthor) return false;
    if (site.visibility === 'private') return false;
    if (!site.publishedSnapshot) return true;
    return new Date(site.updatedAt).getTime() > new Date(site.publishedSnapshot.publishedAt).getTime();
  }, [site, isAuthor]);

  const handleEnterEdit = useCallback(() => {
    if (!site) return;
    setEditDraft(structuredClone(site));
    setEditMode(true);
  }, [site]);

  const [pendingAutoRun, setPendingAutoRun] = useState(false);

  const handleSaveEdit = useCallback(() => {
    if (!site || !editDraft) return;
    updateSite(site.id, {
      name: editDraft.name,
      description: editDraft.description,
      elements: editDraft.elements,
      layout: editDraft.layout,
      variables: editDraft.variables,
    });

    // Flag auto-run if no run has happened yet
    const shouldAutoRun = !hasRun.current && !variableValues;

    setEditDraft(null);
    setEditMode(false);
    setAddingElement(false);
    setConfiguringElementId(null);
    const isSharedOrPublished = site.visibility !== 'private';
    useToastStore.getState().addToast(
      isSharedOrPublished ? 'Changes saved. Publish when ready to share with subscribers.' : 'Changes saved',
      'success',
    );

    if (shouldAutoRun) setPendingAutoRun(true);
  }, [site, editDraft, updateSite, variableValues]);

  const handlePublish = useCallback(() => {
    if (!site) return;
    const snapshot = {
      name: site.name,
      description: site.description,
      elements: site.elements,
      layout: site.layout,
      variables: site.variables,
      publishedRuns: site.publishedRuns,
      publishedAt: new Date().toISOString(),
    };
    updateSite(site.id, { publishedSnapshot: snapshot });
    useToastStore.getState().addToast('Published! Subscribers will see the latest version.', 'success');
  }, [site, updateSite]);

  const handleCancelEdit = useCallback(() => {
    setEditDraft(null);
    setEditMode(false);
    setAddingElement(false);
    setConfiguringElementId(null);
  }, []);

  // Warn on navigation away with unsaved changes
  useEffect(() => {
    if (!editDraft) return;
    const handler = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [editDraft]);

  useEffect(() => {
    if (!id || !isAuthor) return;
    const apiId = getApiId(id);
    sitesApi.fetchSiteShares(apiId)
      .then((apiShares) => {
        setShares(apiShares);
        updateSite(id, { sharedWith: apiShares.map((s) => ({ userId: s.userId, userName: s.userName, sharedAt: s.sharedAt })) });
      })
      .catch(() => {})
      .finally(() => setSharesLoaded(true));
  }, [id, isAuthor, updateSite]);

  const savedRuns = localId ? getRuns(localId) : [];

  /** Persist a single element's result into the Zustand store (capped for localStorage).
   *  Uses an atomic store action so concurrent element completions don't clobber each other. */
  const persistElementResult = useCallback((elementId: string, result: {
    data: ElementResultData | null;
    rawPrompt?: string;
    rawResponse?: string;
    error?: string;
    isEmpty?: boolean;
  }) => {
    if (!id) return;
    const lastResult = {
      success: !!result.data && !result.error,
      data: result.data,
      rawPrompt: capString(result.rawPrompt),
      rawResponse: capString(result.rawResponse),
      error: result.error,
      isEmpty: result.isEmpty,
      timestamp: new Date().toISOString(),
    };
    updateElementResult(id, elementId, lastResult);
  }, [id, updateElementResult]);

  const executeElement = useCallback(async (element: SiteElement, vars: Record<string, string>) => {
    if (!gleanToken) {
      setElementStates((prev) => {
        const prev_ = prev[element.id];
        return {
          ...prev,
          [element.id]: { loading: false, data: prev_?.data ?? null, isEmpty: prev_?.isEmpty, error: AUTH_PENDING_ERROR },
        };
      });
      return;
    }

    setElementStates((prev) => {
      const prev_ = prev[element.id];
      return {
        ...prev,
        [element.id]: { loading: true, data: prev_?.data ?? null, isEmpty: prev_?.isEmpty },
      };
    });

    const t0 = Date.now();
    console.debug(`[Sites:Element] "${element.title}" (${element.dataType}) starting execution`);

    try {
      if (element.dataType === 'glean_agent') {
        const config = element.dataTypeConfig as GleanAgentConfig;
        let options: { query?: string; input?: Record<string, string> } | undefined;

        if (config.triggerType === 'input_form') {
          const input: Record<string, string> = {};
          for (const field of config.inputFields) {
            const val = substituteVariables(field.value, vars).trim();
            if (val) input[field.name] = val;
          }
          options = Object.keys(input).length > 0 ? { input } : undefined;
        } else {
          const query = substituteVariables(config.chatQuery || '', vars);
          options = query ? { query } : undefined;
        }

        const inputHash = JSON.stringify(options || {});
        const cacheKey = `${site?.id}-${element.id}-${inputHash}`;
        const result = await cachedAgentCall(config.agentId, gleanToken, cacheKey, options);
        const data: GleanAgentResult = {
          type: 'glean_agent',
          content: result.text,
          agentName: config.agentName,
        };
        const agentIsEmpty = !result.text.trim();

        const agentState = {
          loading: false,
          data,
          error: undefined as string | undefined,
          isEmpty: agentIsEmpty,
          rawPrompt: `[Agents API] agent="${config.agentName}" (${config.agentId}) ${config.triggerType === 'input_form' ? 'input=' + JSON.stringify(options?.input) : 'query=' + JSON.stringify(options?.query)}`,
          rawResponse: result.text,
        };
        setElementStates((prev) => ({ ...prev, [element.id]: agentState }));
        persistElementResult(element.id, agentState);
        console.debug(`[Sites:Element] "${element.title}" (glean_agent) completed in ${((Date.now() - t0) / 1000).toFixed(1)}s${agentIsEmpty ? ' (empty)' : ''}`);
        return;
      }

      const agentId = getAgentIdForDataType(element.dataType);
      if (agentId && !element.customPromptOverride) {
        const query = substituteVariables(element.instruction, vars);
        const parts: string[] = [query];
        const hints = buildConfigHints(element.dataTypeConfig);
        if (hints) parts.push(hints);
        if (element.customExplanation) {
          parts.push(substituteVariables(element.customExplanation, vars));
        }
        const agentQuery = parts.join('\n\n');
        const cacheKey = `${site?.id}-${element.id}`;
        const result = await cachedAgentCall(agentId, gleanToken, cacheKey, { query: agentQuery });
        const parsed = parseElementResponse(result.text, element.dataType);

        const hasDataAndWarning = !!parsed.data && !!parsed.error;
        const state = {
          loading: false,
          data: parsed.data,
          error: hasDataAndWarning ? undefined : parsed.error,
          warning: hasDataAndWarning ? parsed.error : undefined,
          isEmpty: parsed.isEmpty,
          rawPrompt: agentQuery,
          rawResponse: result.text,
        };
        setElementStates((prev) => ({ ...prev, [element.id]: state }));
        persistElementResult(element.id, state);
        console.debug(`[Sites:Element] "${element.title}" (${element.dataType}) completed in ${((Date.now() - t0) / 1000).toFixed(1)}s${state.isEmpty ? ' (empty)' : ''}${state.warning ? ' (with warning)' : ''}`);
        return;
      }

      const userInstruction = substituteVariables(element.instruction, vars);
      const prompt = element.customPromptOverride
        ? substituteVariables(element.customPromptOverride, vars)
        : assemblePrompt({
            instruction: element.instruction,
            dataType: element.dataType,
            dataTypeConfig: element.dataTypeConfig,
            customExplanation: element.customExplanation,
            variableValues: vars,
          });

      const raw = await cachedChat(prompt, gleanToken, `${site?.id}-${element.id}`, userInstruction);
      const parsed = parseElementResponse(raw, element.dataType);

      const hasDataAndWarning = !!parsed.data && !!parsed.error;
      const state = {
        loading: false,
        data: parsed.data,
        error: hasDataAndWarning ? undefined : parsed.error,
        warning: hasDataAndWarning ? parsed.error : undefined,
        isEmpty: parsed.isEmpty,
        rawPrompt: prompt,
        rawResponse: raw,
      };
      setElementStates((prev) => ({ ...prev, [element.id]: state }));
      persistElementResult(element.id, state);
      console.debug(`[Sites:Element] "${element.title}" (${element.dataType}, chat) completed in ${((Date.now() - t0) / 1000).toFixed(1)}s${state.isEmpty ? ' (empty)' : ''}`);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : 'Unknown error';
      console.error(`[Sites:Element] "${element.title}" (${element.id}) failed after ${((Date.now() - t0) / 1000).toFixed(1)}s`, {
        dataType: element.dataType,
        error: message,
        instruction: element.instruction?.slice(0, 100),
        stack: err instanceof Error ? err.stack : undefined,
      });
      const state = { loading: false, data: null, error: message };
      setElementStates((prev) => ({ ...prev, [element.id]: state }));
      persistElementResult(element.id, { data: null, error: message });
    }
  }, [site?.id, gleanToken, persistElementResult]);

  const executeAll = useCallback((vars: Record<string, string>, runName?: string, runId?: string | null, elements?: SiteElement[]) => {
    if (!site) return;

    updateSite(site.id, {
      lastRunVariables: vars,
      lastActiveRunId: runId || undefined,
      lastActiveRunName: runName || undefined,
      lastRunAt: new Date().toISOString(),
    });
    trackEvent('SITE_RUN', site.id, site.name);
    const toRun = elements ?? viewingSite?.elements ?? site.elements;

    for (const element of toRun) {
      executeElement(element, vars);
    }
  }, [site, viewingSite, executeElement, updateSite]);

  // Auto-run after save when no prior run exists (picks up pendingAutoRun flag)
  useEffect(() => {
    if (!pendingAutoRun || !site) return;
    setPendingAutoRun(false);

    const hasVars = computeHasVariables(site.elements, [site.name]);
    if (!hasVars) {
      hasRun.current = true;
      setVariableValues({});
      executeAll({});
      return;
    }

    if (site.variables?.length) {
      const defaults: Record<string, string> = {};
      let hasDefaults = false;
      for (const v of site.variables) {
        if (v.defaultValue) {
          defaults[v.name] = v.defaultValue;
          hasDefaults = true;
        } else {
          defaults[v.name] = '';
        }
      }
      if (hasDefaults) {
        hasRun.current = true;
        setVariableValues(defaults);
        executeAll(defaults);
      }
    }
  }, [pendingAutoRun, site, executeAll]);

  // Apply a run (from any source)
  const applyRun = useCallback((values: Record<string, string>, runName?: string, runId?: string) => {
    setShowRunSelector(false);
    hasRun.current = true;

    // Cancel in-flight requests and clear the in-memory API cache so fresh calls
    // are made with the new variable values.  Element states are intentionally
    // preserved — executeElement will keep old data visible (with a "refreshing"
    // indicator) until new results arrive, avoiding a jarring flash-to-skeleton.
    resetAgentDispatchQueue();
    clearCache();
    if (site) clearAllElementResults(site.id);

    // Auto-persist first run when savedRuns is empty
    if (site && computeHasVariables(site.elements, [site.name]) && savedRuns.length === 0 && !runId) {
      const now = new Date().toISOString();
      const autoName = runName?.trim()
        || Object.values(values).filter(Boolean).join(', ')
        || 'First Run';
      const newRun = {
        id: generateId(),
        name: autoName,
        values,
        createdAt: now,
        lastUsedAt: now,
      };
      addRun(site.id, newRun);
      setActiveRunName(autoName);
      setActiveRunId(newRun.id);
      setVariableValues(values);
      executeAll(values, autoName, newRun.id);
      return;
    }

    setVariableValues(values);
    const displayName = runName || Object.values(values).filter(Boolean).join(', ') || 'Unsaved Run';
    setActiveRunName(displayName);
    setActiveRunId(runId || null);

    if (runId && site) {
      updateRunLastUsed(site.id, runId);
    }

    executeAll(values, displayName, runId || null);
  }, [executeAll, site, savedRuns.length, updateRunLastUsed, addRun, clearAllElementResults]);

  // Handle run + save from RunSelector
  const handleSaveAndRun = useCallback((name: string, values: Record<string, string>) => {
    if (!site) return;
    const now = new Date().toISOString();
    const newRun = {
      id: generateId(),
      name,
      values,
      createdAt: now,
      lastUsedAt: now,
    };
    addRun(site.id, newRun);
    applyRun(values, name, newRun.id);
  }, [site, addRun, applyRun]);

  // Handle update existing run
  const handleUpdateRun = useCallback((runId: string, updates: { name?: string; values?: Record<string, string> }) => {
    if (!site) return;
    updateRunInStore(site.id, runId, updates);
  }, [site, updateRunInStore]);

  // Handle delete saved run
  const handleDeleteRun = useCallback((runId: string) => {
    if (!site) return;
    deleteRun(site.id, runId);
    if (activeRunId === runId) {
      setActiveRunId(null);
      setActiveRunName(variableValues ? Object.values(variableValues).filter(Boolean).join(', ') || 'Unsaved Run' : null);
    }
  }, [site, deleteRun, activeRunId, variableValues]);

  // Handle save-only from RunSelector
  const handleSaveOnly = useCallback((name: string, values: Record<string, string>) => {
    if (!site) return;
    const now = new Date().toISOString();
    const newRun = {
      id: generateId(),
      name,
      values,
      createdAt: now,
      lastUsedAt: now,
    };
    addRun(site.id, newRun);
  }, [site, addRun]);

  // Handle delete all runs
  const handleDeleteAllRuns = useCallback(() => {
    if (!site) return;
    deleteAllRuns(site.id);
    setActiveRunId(null);
    setActiveRunName(variableValues ? Object.values(variableValues).filter(Boolean).join(', ') || 'Unsaved Run' : null);
  }, [site, deleteAllRuns, variableValues]);

  // ─── Share / Revoke handlers ────────────────────────────────────────────────
  // Optimistic update + localStorage persistence. API sync is fire-and-forget;
  // if it fails the local state is kept (no rollback) so the UI stays consistent.
  // On next page load, fetchSiteShares reconciles with the server.

  const handleShareUser = useCallback((person: { userId: string; name: string }) => {
    if (!site) return;
    const apiId = getApiId(site.id);
    const now = new Date().toISOString();
    const newRecord: ShareRecord = { userId: person.userId, userName: person.name, sharedAt: now };

    const nextShares = [...shares, newRecord];
    setShares(nextShares);
    updateSite(site.id, { sharedWith: nextShares.map((s) => ({ userId: s.userId, userName: s.userName, sharedAt: s.sharedAt })) });

    if (site.visibility === 'private') {
      updateSite(site.id, { visibility: 'shared' });
      if (!site.publishedSnapshot) {
        updateSite(site.id, { publishedSnapshot: {
          name: site.name, description: site.description,
          elements: site.elements, layout: site.layout,
          variables: site.variables, publishedRuns: site.publishedRuns,
          publishedAt: new Date().toISOString(),
        }});
      }
    }

    sitesApi.shareSite(apiId, person.userId, person.name).catch(() => {
      useToastStore.getState().addToast('Share saved locally. Server sync will retry on next load.', 'warning');
    });
    if (site.visibility === 'private') {
      sitesApi.setVisibility(apiId, 'shared').catch(() => {});
    }
  }, [site, shares, updateSite]);

  const handleRevokeUser = useCallback((userId: string) => {
    if (!site) return;
    const apiId = getApiId(site.id);
    const remaining = shares.filter((s) => s.userId !== userId);

    setShares(remaining);
    updateSite(site.id, { sharedWith: remaining.map((s) => ({ userId: s.userId, userName: s.userName, sharedAt: s.sharedAt })) });

    const autoDowngrade = remaining.length === 0 && site.visibility === 'shared';
    if (autoDowngrade) {
      updateSite(site.id, { visibility: 'private' });
    }

    sitesApi.revokeShare(apiId, userId).catch(() => {
      useToastStore.getState().addToast('Revoke saved locally. Server sync will retry on next load.', 'warning');
    });
    if (autoDowngrade) {
      sitesApi.setVisibility(apiId, 'private').catch(() => {});
    }
  }, [site, shares, updateSite]);

  // Handle "Save Run" — opens inline input instead of prompt()
  const startSaveRun = useCallback(() => {
    if (!variableValues) return;
    const autoName = Object.values(variableValues).filter(Boolean).join(', ') || 'Unnamed Run';
    setSaveRunDraft(autoName);
    setSavingRun(true);
    setTimeout(() => saveRunInputRef.current?.focus(), 50);
  }, [variableValues]);

  const confirmSaveRun = useCallback(() => {
    if (!site || !variableValues) return;
    const name = saveRunDraft.trim() || Object.values(variableValues).filter(Boolean).join(', ') || 'Unnamed Run';
    const now = new Date().toISOString();
    const newRun = {
      id: generateId(),
      name,
      values: variableValues,
      createdAt: now,
      lastUsedAt: now,
    };
    addRun(site.id, newRun);
    setActiveRunName(name);
    setActiveRunId(newRun.id);
    setSavingRun(false);
    setSaveRunDraft('');
  }, [site, variableValues, saveRunDraft, addRun]);

  const cancelSaveRun = useCallback(() => {
    setSavingRun(false);
    setSaveRunDraft('');
  }, []);

  /** Hydrate elementStates from persisted lastResult on each element.
   *  Restores successful results and isEmpty states. Error-only cached results
   *  (no data) are replaced with a stale prompt to re-run rather than
   *  persisting old failures across sessions. */
  const hydrateFromCache = useCallback(() => {
    if (!site) return false;
    const hasAnyCached = site.elements.some(
      (e) => e.lastResult?.data || e.lastResult?.error,
    );
    if (!hasAnyCached) return false;

    const hydrated: Record<string, ElementState> = {};
    for (const el of site.elements) {
      const lr = el.lastResult;
      if (!lr) continue;

      if (lr.data) {
        hydrated[el.id] = {
          loading: false,
          data: lr.data,
          warning: lr.error || undefined,
          isEmpty: lr.isEmpty,
          rawPrompt: lr.rawPrompt,
          rawResponse: lr.rawResponse,
        };
      } else if (lr.error) {
        hydrated[el.id] = {
          loading: false,
          data: null,
          error: 'Previous run failed. Re-run to refresh.',
        };
      }
    }
    setElementStates(hydrated);
    return true;
  }, [site]);

  // Track SITE_VIEW on mount
  const viewTracked = useRef(false);
  useEffect(() => {
    if (site && !viewTracked.current) {
      viewTracked.current = true;
      trackEvent('SITE_VIEW', site.id, site.name);
    }
  }, [site]);

  // ─── On mount: handle pre-selected run from location.state, cached results, or auto-open RunSelector ──
  useEffect(() => {
    if (!site || hasRun.current || consumedLocationState.current) return;

    // 1. Explicit run values passed via navigation (e.g., from SiteCard or Duplicate)
    const locState = location.state as RunLocationState | null;
    if (locState?.runValues) {
      consumedLocationState.current = true;
      navigate(location.pathname, { replace: true, state: null });

      // 1a. Duplicate flow: carry over existing results, only execute missing elements
      const transfer = locState.isDuplicate ? _duplicateTransfer : null;
      _duplicateTransfer = null;
      if (transfer) {
        hasRun.current = true;
        setElementStates(transfer);

        // Persist carried-over results so they survive navigation
        for (const [elId, state] of Object.entries(transfer)) {
          persistElementResult(elId, state);
        }

        const values = locState.runValues;
        setVariableValues(values);
        const displayName = locState.runName || Object.values(values).filter(Boolean).join(', ') || 'Unsaved Run';
        setActiveRunName(displayName);
        setActiveRunId(locState.runId || null);

        updateSite(site.id, {
          lastRunVariables: values,
          lastActiveRunId: locState.runId,
          lastActiveRunName: displayName,
          lastRunAt: new Date().toISOString(),
        });

        // Only execute elements that weren't carried over (were still loading/pending)
        const missingElements = site.elements.filter((el) => !transfer[el.id]?.data);
        if (missingElements.length > 0) {
          for (const el of missingElements) {
            executeElement(el, values);
          }
        }
        return;
      }

      // 1b. Normal flow: run values from SiteCard, etc.
      applyRun(locState.runValues, locState.runName, locState.runId);
      return;
    }

    // 1b. Template flow: auto-run (no variables) — execute immediately
    if (locState?.autoRun) {
      consumedLocationState.current = true;
      navigate(location.pathname, { replace: true, state: null });
      hasRun.current = true;
      setVariableValues({});
      setActiveRunName(null);
      executeAll({});
      return;
    }

    // 1c. Template flow: show RunSelector for variable templates
    if (locState?.showRunSelector) {
      consumedLocationState.current = true;
      navigate(location.pathname, { replace: true, state: null });
      setShowRunSelector(true);
      return;
    }

    // 2. Try to hydrate from cached results (persisted lastResult on elements)
    //    Apply 24hr TTL — if cache is older than 24 hours, skip it and re-fetch
    const TWENTY_FOUR_HOURS = 24 * 60 * 60 * 1000;
    const lastRunAt = site.lastRunAt ? new Date(site.lastRunAt).getTime() : 0;
    const cacheExpired = lastRunAt > 0 && Date.now() - lastRunAt > TWENTY_FOUR_HOURS;

    if (!cacheExpired) {
      const hasCached = hydrateFromCache();
      if (hasCached) {
        hasRun.current = true;
        setVariableValues(site.lastRunVariables || {});
        setActiveRunName(site.lastActiveRunName || null);
        setActiveRunId(site.lastActiveRunId || null);
        return;
      }
    } else {
      // Cache expired — fall through to re-execute or show RunSelector
    }

    // 2b. Cache miss but saved run variables exist — re-execute automatically.
    //     Covers: page refresh before elements finished, expired cache, or
    //     element results that exceeded localStorage quota. The user already
    //     configured a run, so re-running is better than showing "Configure Run".
    if (site.lastRunVariables && Object.keys(site.lastRunVariables).length > 0) {
      hasRun.current = true;
      setVariableValues(site.lastRunVariables);
      setActiveRunName(site.lastActiveRunName || null);
      setActiveRunId(site.lastActiveRunId || null);
      executeAll(site.lastRunVariables, site.lastActiveRunName || undefined, site.lastActiveRunId);
      return;
    }

    // 3. No cache (or expired) — for non-variable sites, auto-run
    if (!computeHasVariables(site.elements, [site.name])) {
      hasRun.current = true;
      setVariableValues({});
      setActiveRunName(null);
      executeAll({});
      return;
    }

    // 3b. Has variables with defaults — auto-run with default values
    //     Covers: AI-created sites that land here with variables pre-filled with defaults.
    //     Avoids the empty "Configure a Run" screen when defaults are available.
    if (site.variables?.length) {
      const defaults: Record<string, string> = {};
      let hasDefaults = false;
      for (const v of site.variables) {
        if (v.defaultValue) {
          defaults[v.name] = v.defaultValue;
          hasDefaults = true;
        } else {
          defaults[v.name] = '';
        }
      }
      if (hasDefaults) {
        hasRun.current = true;
        setVariableValues(defaults);
        setActiveRunName(null);
        executeAll(defaults);
        return;
      }
    }

    // 4. Has variables without defaults → auto-open RunSelector so user can fill them in
    setShowRunSelector(true);
  }, [site, location.state, location.pathname, navigate, applyRun, executeAll, variableValues, hydrateFromCache, persistElementResult, updateSite, executeElement]);

  // Rescue elements stuck in "Waiting to run..." — can happen when:
  //   (a) hydrateFromCache restored some elements but others had no lastResult
  //       (e.g., element added after the last run)
  //   (b) executeAll fired before gleanToken was available (token race)
  // Fires when gleanToken or variableValues changes.  Reads elementStates via
  // ref so it always sees the latest committed state — avoids the stale-closure
  // bug where a simultaneous setElementStates + setVariableValues batch would
  // cause this effect to see pre-batch (empty) element states and re-execute
  // everything.
  useEffect(() => {
    if (!gleanToken || variableValues === null || !hasRun.current) return;

    const elements = viewingSite?.elements ?? site?.elements;
    if (!elements) return;

    const currentStates = elementStatesRef.current;
    const stuckElements = elements.filter((el) => {
      const state = currentStates[el.id];
      if (!state) return true;
      if (state.loading || state.data) return false;
      return !state.error || state.error === AUTH_PENDING_ERROR;
    });

    if (stuckElements.length > 0) {
      for (const el of stuckElements) {
        executeElement(el, variableValues);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gleanToken, variableValues]);

  // Buffer layout changes into the draft — only fires when edit mode is active.
  // Uses functional update to avoid editDraft in the dep array (handleLayoutChange
  // fires on every drag tick and must not re-create on each draft change).
  const handleLayoutChange = useCallback((newLayout: LayoutItem[]) => {
    if (!editMode) return;
    const mapped = newLayout.map((l) => ({
      i: l.i,
      x: l.x,
      y: l.y,
      w: l.w,
      h: l.h,
      minW: l.minW,
      minH: l.minH,
    }));
    setEditDraft((prev) => prev ? { ...prev, layout: mapped } : prev);
  }, [editMode]);

  // Update a single element's config in the draft, re-sync variables, and re-run if prompt changed
  const handleUpdateElement = useCallback((elementId: string, updates: {
    title?: string;
    instruction: string;
    dataType: DataType;
    dataTypeConfig: DataTypeConfig;
    customExplanation?: string;
    customPromptOverride?: string;
  }) => {
    if (!editDraft) return;
    const original = editDraft.elements.find((e) => e.id === elementId);
    const newElements = editDraft.elements.map((e) =>
      e.id === elementId ? { ...e, ...updates } : e,
    );

    const syncedVars = syncVariables(newElements, editDraft.variables, [editDraft.name, editDraft.description || '']) as Variable[];

    setEditDraft({ ...editDraft, elements: newElements, variables: syncedVars });
    setConfiguringElementId(null);

    const promptChanged =
      original?.instruction !== updates.instruction ||
      original?.customExplanation !== updates.customExplanation;

    if (promptChanged) {
      clearCache();
      const updated = newElements.find((e) => e.id === elementId);
      if (updated) {
        executeElement(updated, variableValues || {});
      }
    }
  }, [editDraft, executeElement, variableValues]);

  // Inline name/description save handlers — buffer into draft
  const handleSaveName = useCallback((newName: string) => {
    if (!newName) return;
    setEditDraft((prev) => prev ? { ...prev, name: newName } : prev);
  }, []);

  const handleSaveDescription = useCallback((newDesc: string) => {
    setEditDraft((prev) => prev ? { ...prev, description: newDesc || undefined } : prev);
  }, []);

  // Add Element handler — buffer into draft
  const handleAddElement = useCallback((updates: {
    title?: string;
    instruction: string;
    dataType: DataType;
    dataTypeConfig: DataTypeConfig;
    customExplanation?: string;
    customPromptOverride?: string;
    previewResult?: {
      data: ElementResultData;
      rawPrompt?: string;
      rawResponse?: string;
    };
  }) => {
    if (!editDraft) return;
    const { previewResult, ...elementFields } = updates;
    const newElement: SiteElement = { id: generateId(), ...elementFields };
    const newLayout = {
      i: newElement.id,
      x: (editDraft.elements.length * 4) % 12,
      y: Infinity,
      w: 4,
      h: 3,
      minW: 2,
      minH: 2,
    };
    const newElements = [...editDraft.elements, newElement];
    const syncedVars = syncVariables(newElements, editDraft.variables, [editDraft.name, editDraft.description || '']) as Variable[];

    setEditDraft({
      ...editDraft,
      elements: newElements,
      layout: [...editDraft.layout, newLayout],
      variables: syncedVars,
    });
    setAddingElement(false);

    setTimeout(() => window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }), 150);

    if (previewResult) {
      const state = {
        loading: false,
        data: previewResult.data,
        rawPrompt: previewResult.rawPrompt,
        rawResponse: previewResult.rawResponse,
      };
      setElementStates((prev) => ({ ...prev, [newElement.id]: state }));
      persistElementResult(newElement.id, state);
    } else if (variableValues) {
      executeElement(newElement, variableValues);
    }
  }, [editDraft, executeElement, variableValues, persistElementResult]);


  // Delete Element handler — buffer into draft
  const handleDeleteElement = useCallback((elementId: string) => {
    if (!editDraft) return;
    const newElements = editDraft.elements.filter((e) => e.id !== elementId);
    const newLayout = editDraft.layout.filter((l) => l.i !== elementId);
    const syncedVars = syncVariables(newElements, editDraft.variables, [editDraft.name, editDraft.description || '']) as Variable[];

    setEditDraft({
      ...editDraft,
      elements: newElements,
      layout: newLayout,
      variables: syncedVars,
    });
  }, [editDraft]);

  // Duplicate Element handler — buffer into draft
  const handleDuplicateElement = useCallback((elementId: string) => {
    if (!editDraft) return;
    const original = editDraft.elements.find((e) => e.id === elementId);
    if (!original) return;
    const clone: SiteElement = {
      ...original,
      id: generateId(),
      lastResult: undefined,
      lastRunAt: undefined,
    };
    const newLayout = {
      i: clone.id,
      x: (editDraft.elements.length * 4) % 12,
      y: Infinity,
      w: 4,
      h: 3,
      minW: 2,
      minH: 2,
    };
    const newElements = [...editDraft.elements, clone];
    setEditDraft({
      ...editDraft,
      elements: newElements,
      layout: [...editDraft.layout, newLayout],
    });
    if (variableValues) {
      executeElement(clone, variableValues);
    }
  }, [editDraft, executeElement, variableValues]);

  // Published Runs: toggle a saved run's published status (writes directly to store/API, not draft)
  const handlePublishToggle = useCallback((run: { id: string; name: string; values: Record<string, string> }, publish: boolean) => {
    if (!site) return;
    const current = site.publishedRuns ?? [];
    const next = publish
      ? [...current, { id: run.id, name: run.name, values: run.values, publishedAt: new Date().toISOString() }]
      : current.filter((pr) => pr.id !== run.id);
    updateSite(site.id, { publishedRuns: next });
  }, [site, updateSite]);

  const handleRerun = useCallback(async () => {
    if (editMode || !site || !activeSite) return;
    if (!variableValues && computeHasVariables(activeSite.elements, [activeSite.name])) {
      setShowRunSelector(true);
      return;
    }

    hasRun.current = true;
    resetAgentDispatchQueue();
    clearCache();
    clearAllElementResults(site.id);

    let freshElements: SiteElement[] | undefined;
    if (!isOwner && id) {
      try {
        await refreshNonOwnedSite(id);
        const freshSite = getSite(id);
        const snap = freshSite?.publishedSnapshot;
        if (snap?.elements) freshElements = snap.elements as SiteElement[];
      } catch {
        // Fall through — use locally cached elements
      }
    }

    executeAll(variableValues || {}, activeRunName || undefined, activeRunId, freshElements);
  }, [site, activeSite, isOwner, id, editMode, variableValues, activeRunName, activeRunId, executeAll, clearAllElementResults, getSite, refreshNonOwnedSite]);

  const [duplicatingFromViewer, setDuplicatingFromViewer] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [subscriptionLoaded, setSubscriptionLoaded] = useState(false);

  useEffect(() => {
    if (!id || isAuthor || !isApiAvailable()) return;
    userApi.fetchSubscriptions()
      .then((subs) => {
        setIsSubscribed(subs.some((s) => s.siteId === id));
        setSubscriptionLoaded(true);
      })
      .catch(() => setSubscriptionLoaded(true));
  }, [id, isAuthor]);

  const handleToggleSubscription = useCallback(async () => {
    if (!site || !isApiAvailable()) return;
    if (isSubscribed) {
      setIsSubscribed(false);
      userApi.removeSubscription(site.id).catch(() => setIsSubscribed(true));
    } else {
      setIsSubscribed(true);
      userApi.addSubscription(site.id).catch(() => setIsSubscribed(false));
    }
  }, [site, isSubscribed]);

  const handleDuplicateFromViewer = useCallback(async () => {
    if (!site || duplicatingFromViewer) return;
    setDuplicatingFromViewer(true);
    try {
      const apiId = getApiId(site.id);
      const newSite = await sitesApi.duplicateSite(apiId);
      useSitesStore.setState((state) => ({
        sites: [...state.sites, { ...newSite, id: newSite.id }],
      }));

      const navState: RunLocationState = {};

      // Carry over element results via module-level transfer buffer.
      // The server preserves element order with fresh IDs, so we zip by index.
      const oldElements = site.elements;
      const newElements = newSite.elements;
      const carried: Record<string, ElementState> = {};
      for (let i = 0; i < Math.min(oldElements.length, newElements.length); i++) {
        const oldState = elementStates[oldElements[i].id];
        if (oldState?.data) {
          carried[newElements[i].id] = { ...oldState, loading: false };
        }
      }
      if (Object.keys(carried).length > 0) {
        _duplicateTransfer = carried;
        navState.isDuplicate = true;
      }

      if (variableValues) {
        navState.runValues = variableValues;

        const runName = activeRunName || 'Default Run';
        const now = new Date().toISOString();
        const newRun: SavedRun = {
          id: generateId(),
          name: runName,
          values: variableValues,
          createdAt: now,
          lastUsedAt: now,
        };
        addRun(newSite.id, newRun);
        navState.runName = runName;
        navState.runId = newRun.id;
      }

      navigate(`/sites/${newSite.id}/view`, { state: navState });
    } catch {
      useToastStore.getState().addToast('Failed to duplicate site.', 'error');
    } finally {
      setDuplicatingFromViewer(false);
    }
  }, [site, duplicatingFromViewer, navigate, variableValues, activeRunName, addRun, elementStates]);

  const siteVariableNames = useMemo(
    () => activeSite ? extractAllVariables(activeSite.elements.map((e) => e.instruction)) : [],
    [activeSite],
  );

  if (!site) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <div className="flex flex-col items-center gap-3 text-muted">
          <div className="h-8 w-8 animate-spin rounded-full border-2 border-current border-t-transparent" />
          <p className="text-sm">Loading site...</p>
        </div>
      </div>
    );
  }

  const configuringElement = configuringElementId
    ? activeSite!.elements.find((e) => e.id === configuringElementId)
    : null;

  const hasVariables = computeHasVariables(activeSite!.elements, [activeSite!.name]);
  const isCurrentRunSaved = activeRunId !== null;

  return (
    <div className={`px-4 sm:px-6 lg:px-8 py-6${editMode ? ' ring-2 ring-accent/15 rounded-xl' : ''}`}>
      {/* Top Bar */}
      <div className="flex items-center justify-between mb-6">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <button
            onClick={() => {
              if (editDraft) { if (!window.confirm('You have unsaved changes. Discard and leave?')) return; }
              navigate('/');
            }}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              {site.isTemplate && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium bg-accent/10 text-accent" title="Managed by Glean">
                  <Sparkles className="w-3 h-3" />
                  Template
                </span>
              )}
              {isAuthor && !site.isTemplate && !editMode && <VisibilityBadge visibility={site.visibility} size="sm" />}
              {editMode && (
                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md text-[11px] font-medium bg-accent/10 text-accent">
                  <Pencil className="w-3 h-3" />
                  Editing
                  {editDraft && <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" title="Unsaved changes" />}
                </span>
              )}
              {editMode ? (
                <InlineEdit
                  value={activeSite!.name}
                  placeholder="Untitled Site"
                  onSave={handleSaveName}
                  className="text-lg font-bold text-heading"
                  inputClassName="text-lg font-bold text-heading"
                  as="h1"
                  renderDisplay={(value) => (
                    <VariableText
                      text={value}
                      values={variableValues || undefined}
                      className="text-lg font-bold text-heading"
                    />
                  )}
                />
              ) : (
                <h1 className="text-lg font-bold text-heading">
                  <VariableText
                    text={activeSite!.name}
                    values={variableValues || undefined}
                    className="text-lg font-bold text-heading"
                  />
                </h1>
              )}
              {/* Active run chip with variable tooltip */}
              {hasVariables && activeRunName && (
                <div className="relative group/chip">
                  <button
                    onClick={() => { if (!editMode) setShowRunSelector(true); }}
                    disabled={editMode}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-accent/10 text-accent text-xs font-medium transition-colors ${
                      editMode ? 'opacity-40 cursor-not-allowed' : 'hover:bg-accent/20 cursor-pointer'
                    }`}
                  >
                    <Bookmark className="w-3 h-3" />
                    {activeRunName}
                    <ChevronDown className="w-3 h-3" />
                  </button>
                  {variableValues && Object.keys(variableValues).length > 0 && (
                    <div className="absolute left-0 top-full mt-1.5 z-50 hidden group-hover/chip:block">
                      <div className="bg-surface border border-border rounded-lg card-shadow px-3 py-2 min-w-[160px]">
                        {Object.entries(variableValues).map(([key, val]) => (
                          <div key={key} className="flex items-center gap-2 text-[11px] py-0.5">
                            <span className="text-faint font-medium">{key}:</span>
                            <span className="text-heading">{val || '—'}</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            {editMode ? (
              <InlineEdit
                value={activeSite!.description || ''}
                placeholder="Add description..."
                onSave={handleSaveDescription}
                className="text-xs text-muted mt-0.5 block max-w-lg"
                inputClassName="text-xs text-muted"
                as="p"
                renderDisplay={(desc) => (
                  <VariableText
                    text={desc}
                    values={variableValues || undefined}
                    className="truncate block"
                  />
                )}
              />
            ) : (
              <>
                {activeSite!.description && (
                  <p className="text-xs text-muted mt-0.5 max-w-lg truncate">{activeSite!.description}</p>
                )}
                {!isAuthor && (
                  <p className="text-[11px] text-faint mt-0.5">Managed by {site.authorName}</p>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Share button — author only, hidden in edit mode */}
          {isAuthor && !editMode && (
            <button
              onClick={() => setShowSharePopover(true)}
              className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border text-sm text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
            >
              <VisibilityBadge visibility={site.visibility} size="sm" />
              Share
            </button>
          )}
          {/* Subscribe/Unsubscribe + Duplicate — non-author */}
          {!isAuthor && (
            <>
              {subscriptionLoaded ? (
                <button
                  onClick={handleToggleSubscription}
                  className={`flex items-center gap-1.5 h-8 px-3 rounded-lg border text-sm font-medium transition-colors cursor-pointer ${
                    isSubscribed
                      ? 'border-green-200 text-green-600 hover:border-red-200 hover:text-red-500 group/sub'
                      : 'border-border text-heading hover:bg-surface-tertiary'
                  }`}
                >
                  {isSubscribed ? (
                    <>
                      <Check className="w-3.5 h-3.5 group-hover/sub:hidden" />
                      <XCircle className="w-3.5 h-3.5 hidden group-hover/sub:block" />
                      <span className="group-hover/sub:hidden">Subscribed</span>
                      <span className="hidden group-hover/sub:inline">Unsubscribe</span>
                    </>
                  ) : (
                    <>
                      <Bookmark className="w-3.5 h-3.5" />
                      Subscribe
                    </>
                  )}
                </button>
              ) : (
                <div className="h-8 w-[106px] rounded-lg bg-surface-tertiary animate-pulse" />
              )}
              <button
                onClick={handleDuplicateFromViewer}
                disabled={duplicatingFromViewer}
                className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors cursor-pointer disabled:opacity-50"
              >
                <Copy className="w-3.5 h-3.5" />
                {duplicatingFromViewer ? 'Duplicating...' : 'Duplicate'}
              </button>
            </>
          )}
          {/* Save Run — available to all users (runs are per-user); hidden in edit mode */}
          {hasVariables && variableValues && !isCurrentRunSaved && !editMode && (
            savingRun ? (
              <div className="flex items-center gap-1.5 h-8">
                <input
                  ref={saveRunInputRef}
                  value={saveRunDraft}
                  onChange={(e) => setSaveRunDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') confirmSaveRun();
                    if (e.key === 'Escape') cancelSaveRun();
                  }}
                  placeholder="Run name..."
                  className="h-8 px-2.5 rounded-lg border border-accent text-sm text-heading bg-surface focus:outline-none focus:ring-1 focus:ring-accent w-40"
                />
                <button
                  onClick={confirmSaveRun}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-white bg-accent hover:bg-accent-hover transition-colors cursor-pointer"
                >
                  <Check className="w-3.5 h-3.5" />
                </button>
                <button
                  onClick={cancelSaveRun}
                  className="w-8 h-8 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={startSaveRun}
                className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-accent text-accent text-sm font-medium hover:bg-accent/5 transition-colors cursor-pointer"
              >
                <Bookmark className="w-3.5 h-3.5" />
                Save Run
              </button>
            )
          )}
          {/* Edit-mode actions: Add Element, Cancel, Save */}
          {isAuthor && editMode && (
            <>
              <button
                onClick={() => setAddingElement(true)}
                className="w-8 h-8 rounded-lg border border-border hover:border-accent/40 hover:bg-accent/10 flex items-center justify-center transition-colors cursor-pointer"
                title="Add Element"
              >
                <Plus className="w-4 h-4 text-muted hover:text-accent transition-colors" />
              </button>
              <button
                onClick={handleCancelEdit}
                className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border text-sm text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors cursor-pointer"
              >
                <Check className="w-3.5 h-3.5" />
                {variableValues === null ? 'Save & Run' : 'Save'}
              </button>
            </>
          )}
          {/* View-mode actions */}
          {isAuthor && !editMode && (
            <button
              onClick={handleEnterEdit}
              className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border text-sm text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
            >
              <Pencil className="w-3.5 h-3.5" />
              Edit
            </button>
          )}
          {isAuthor && !editMode && hasUnpublishedChanges && (
            <button
              onClick={handlePublish}
              className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-green-600 text-white text-sm font-medium hover:bg-green-700 transition-colors cursor-pointer"
            >
              <Globe className="w-3.5 h-3.5" />
              Publish
            </button>
          )}
          {!editMode && (
            <button
              onClick={handleRerun}
              className="flex items-center gap-1.5 h-8 px-3 rounded-lg border border-border text-sm text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Re-run
            </button>
          )}
        </div>
      </div>

      {/* Grid */}
      {variableValues !== null ? (
        <>
          <SiteGrid layouts={activeSite!.layout} onLayoutChange={handleLayoutChange} isEditable={editMode}>
            {activeSite!.elements.map((element) => {
              const state = elementStates[element.id] || { loading: false, data: null };
              const Renderer = getRenderer(state.data?.type || element.dataType);

              return (
                <div key={element.id}>
                  <ElementErrorBoundary elementName={element.title}>
                    <ElementCard
                      title={element.title}
                      dataType={element.dataType}
                      isLoading={state.loading}
                      isRefreshing={state.loading && !!state.data && !state.isEmpty}
                      isEmpty={state.isEmpty}
                      error={state.error}
                      warning={state.warning}
                      isEditable={isAuthor && editMode}
                      sources={(state.data as Record<string, unknown> | null)?.sources as import('@/lib/types/data-types').Source[] | undefined}
                      onConfigure={isAuthor && editMode ? () => setConfiguringElementId(element.id) : undefined}
                      onRefresh={() => {
                        clearCache();
                        if (site) clearElementResult(site.id, element.id);
                        executeElement(element, variableValues || {});
                      }}
                      onViewRaw={state.data ? () => setViewingRawElementId(element.id) : undefined}
                      onDuplicate={isAuthor && editMode ? () => handleDuplicateElement(element.id) : undefined}
                      onDelete={isAuthor && editMode ? () => handleDeleteElement(element.id) : undefined}
                    >
                      {state.data ? (
                        <Renderer data={state.data} />
                      ) : (
                        <div className="flex items-center justify-center h-full text-xs text-muted">
                          {state.loading ? 'Loading...' : 'Waiting to run...'}
                        </div>
                      )}
                    </ElementCard>
                  </ElementErrorBoundary>
                </div>
              );
            })}
          </SiteGrid>

          {/* Add Element button — only in edit mode (author only) */}
          {isAuthor && editMode && (
            <div className="mt-4">
              <button
                onClick={() => setAddingElement(true)}
                className="w-full py-6 rounded-xl border-2 border-dashed border-border hover:border-accent/40 hover:bg-accent-light transition-all flex flex-col items-center gap-2 cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-full bg-surface-tertiary group-hover:bg-accent/10 flex items-center justify-center transition-colors">
                  <Plus className="w-5 h-5 text-muted group-hover:text-accent transition-colors" />
                </div>
                <span className="text-sm text-muted group-hover:text-accent transition-colors">
                  Add Element
                </span>
              </button>
            </div>
          )}
        </>
      ) : (
        /* Empty state — waiting for run selection */
        <div className="flex flex-col items-center justify-center py-24 text-center">
          <div className="w-14 h-14 rounded-2xl bg-surface-tertiary flex items-center justify-center mb-4">
            <Bookmark className="w-6 h-6 text-muted" />
          </div>
          <h3 className="text-sm font-medium text-heading mb-1">Configure a Run to Get Started</h3>
          <p className="text-xs text-muted mb-4 max-w-xs">
            This site requires variable values. Configure a run to populate the dashboard.
          </p>
          <button
            onClick={() => setShowRunSelector(true)}
            className="flex items-center gap-1.5 h-9 px-4 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors cursor-pointer"
          >
            Configure Run
          </button>
        </div>
      )}

      {/* RunSelector modal */}
      {showRunSelector && hasVariables && (
        <RunSelector
          site={site}
          savedRuns={savedRuns}
          isAuthor={isAuthor}
          publishedRuns={isAuthor ? site.publishedRuns : site.publishedSnapshot?.publishedRuns}
          onPublishToggle={isAuthor ? handlePublishToggle : undefined}
          onRun={(values, runName, runId) => applyRun(values, runName, runId)}
          onSaveAndRun={handleSaveAndRun}
          onSave={handleSaveOnly}
          onUpdateRun={handleUpdateRun}
          onDeleteRun={handleDeleteRun}
          onDeleteAllRuns={handleDeleteAllRuns}
          onClose={() => setShowRunSelector(false)}
        />
      )}

      {/* Share popover */}
      {showSharePopover && (
        <SharePopover
          siteId={getApiId(site.id)}
          siteName={site.name}
          visibility={site.visibility}
          shares={shares}
          sharesLoading={!sharesLoaded}
          onShareUser={handleShareUser}
          onRevokeUser={handleRevokeUser}
          onVisibilityChange={(v: SiteVisibility) => {
            updateSite(site.id, { visibility: v });
            if (v !== 'private' && !site.publishedSnapshot) {
              const snapshot = {
                name: site.name,
                description: site.description,
                elements: site.elements,
                layout: site.layout,
                variables: site.variables,
                publishedRuns: site.publishedRuns,
                publishedAt: new Date().toISOString(),
              };
              updateSite(site.id, { publishedSnapshot: snapshot });
            }
          }}
          onClose={() => setShowSharePopover(false)}
        />
      )}

      {/* Add new element modal — author only */}
      {isAuthor && addingElement && (
        <ElementConfigModal
          existingDataType={null}
          instruction=""
          availableVariables={siteVariableNames}
          existingTypes={editDraft?.elements.map((e) => e.dataType) ?? []}
          variableValues={variableValues || undefined}
          onSave={handleAddElement}
          onClose={() => setAddingElement(false)}
        />
      )}

      {/* Element config modal — author only */}
      {isAuthor && configuringElement && (
        <ElementConfigModal
          existingDataType={configuringElement.dataType}
          title={configuringElement.title}
          instruction={configuringElement.instruction}
          customExplanation={configuringElement.customExplanation}
          customPromptOverride={configuringElement.customPromptOverride}
          existingAgentConfig={configuringElement.dataType === 'glean_agent' ? configuringElement.dataTypeConfig as GleanAgentConfig : undefined}
          availableVariables={siteVariableNames}
          onSave={(updates) => handleUpdateElement(configuringElement.id, updates)}
          onClose={() => setConfiguringElementId(null)}
        />
      )}

      {/* Raw data modal */}
      {viewingRawElementId && (() => {
        const el = activeSite!.elements.find((e) => e.id === viewingRawElementId);
        const state = elementStates[viewingRawElementId];
        if (!el) return null;
        return (
          <RawDataModal
            elementTitle={substituteVariables(el.instruction, variableValues || {})}
            prompt={state?.rawPrompt || null}
            response={state?.rawResponse || null}
            onClose={() => setViewingRawElementId(null)}
          />
        );
      })()}
    </div>
  );
}
