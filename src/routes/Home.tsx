import { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { createPortal } from 'react-dom';
import { useScrollLock } from '@/lib/utils/useScrollLock';
import { getModifierKey } from '@/lib/utils/platform';
import { useSitesStore } from '@/lib/store/sites-store';
import { useUserStore } from '@/lib/store/user-store';
import { useAuth } from '@/lib/auth/AuthContext';
import { isApiAvailable } from '@/lib/api/client';
import * as sitesApi from '@/lib/api/sites-api';
import * as userApi from '@/lib/api/user-api';
import { templates as localTemplates, templateSiteIds as localTemplateSiteIds } from '@/lib/templates';
import TemplateCard from '@/components/site/TemplateCard';
import SiteCard from '@/components/site/SiteCard';
import DuplicateDialog from '@/components/site/DuplicateDialog';
import RunSelector from '@/components/site/RunSelector';
import SitePlanPreview from '@/components/site/SitePlanPreview';
import { generateId } from '@/lib/utils/id';
import { computeHasVariables } from '@/lib/utils/variables';
import { generateSitePlan, isSiteBuilderAvailable } from '@/lib/glean/site-builder-prompt';
import { EXAMPLE_PROMPTS } from '@/lib/types/ai-builder';
import type { Site, Variable } from '@/lib/types/site';
import type { ShareInfo, SubscriptionInfo } from '@/lib/api/user-api';
import type { AISitePlan, AIBuilderStep } from '@/lib/types/ai-builder';
import {
  Plus, Zap, Sparkles, FolderOpen, Globe, Copy, X, Trash2,
  AlertTriangle, UserPlus, Bookmark, XCircle,
  Play, Check, Loader2, ArrowLeft, AlertCircle, RefreshCw,
} from 'lucide-react';

type Tab = 'my-sites' | 'browse';
type MySitesFilter = 'all' | 'created' | 'subscribed';
type CreatedSubFilter = 'all' | 'private' | 'shared' | 'published';
type SubscribedSubFilter = 'all' | 'published' | 'shared' | 'template';
type SortKey = 'recent' | 'alphabetical';

export default function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { sites, addSite, deleteSite, duplicateSite, hydrateFromApi } = useSitesStore();
  const { getRuns, loadRuns, addRun, updateRun, deleteRun, deleteAllRuns, updateRunLastUsed } = useUserStore();

  const [activeTab, setActiveTab] = useState<Tab>('my-sites');
  const [mySitesFilter, setMySitesFilter] = useState<MySitesFilter>('all');
  const [createdSubFilter, setCreatedSubFilter] = useState<CreatedSubFilter>('all');
  const [subscribedSubFilter, setSubscribedSubFilter] = useState<SubscribedSubFilter>('all');
  const [sortKey, setSortKey] = useState<SortKey>('recent');
  const [duplicatingInfo, setDuplicatingInfo] = useState<{ id: string; name: string; isRemote: boolean } | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [showCreateModal, setShowCreateModal] = useState(false);

  // ── RunSelector modal for Browse page ───────────────────────────────────
  const [pendingRunSite, setPendingRunSite] = useState<Site | null>(null);

  // ── Shares (persistent — represent access grants, shown in Browse) ─────
  const [shares, setShares] = useState<ShareInfo[]>([]);
  const [sharesLoaded, setSharesLoaded] = useState(false);

  useEffect(() => {
    if (!isApiAvailable()) return;
    userApi.fetchShares()
      .then((s) => { setShares(s); setSharesLoaded(true); })
      .catch(() => setSharesLoaded(true));
  }, []);

  // ── Subscriptions ───────────────────────────────────────────────────────
  const [subscriptions, setSubscriptions] = useState<SubscriptionInfo[]>([]);
  const [_subscriptionsLoaded, setSubscriptionsLoaded] = useState(false);

  useEffect(() => {
    if (!isApiAvailable()) return;
    userApi.fetchSubscriptions()
      .then((b) => { setSubscriptions(b); setSubscriptionsLoaded(true); })
      .catch(() => setSubscriptionsLoaded(true));
  }, []);

  // ── Published sites (Browse tab) ───────────────────────────────────────
  const [publishedSites, setPublishedSites] = useState<Site[]>([]);
  const [browseSearch, setBrowseSearch] = useState('');
  const [browseLoading, setBrowseLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== 'browse') return;
    if (publishedSites.length > 0 || !isApiAvailable()) return;
    setBrowseLoading(true);
    sitesApi.fetchPublishedSites()
      .then(({ sites: pSites }) => setPublishedSites(pSites))
      .catch((err) => { if (import.meta.env.DEV) console.warn('Failed to fetch published sites:', err); })
      .finally(() => setBrowseLoading(false));
  }, [activeTab, publishedSites.length]);

  // ── Template sites (Browse tab, fetched from API) ───────────────────
  const [templateSites, setTemplateSites] = useState<Site[]>([]);
  const [templatesLoading, setTemplatesLoading] = useState(false);

  useEffect(() => {
    if (activeTab !== 'browse') return;
    if (templateSites.length > 0) return;
    if (!isApiAvailable()) {
      setTemplateSites(localTemplates.map((tpl) => ({
        id: tpl.siteId,
        name: tpl.name,
        description: tpl.description,
        visibility: 'published' as const,
        variables: tpl.variables,
        elements: tpl.elements,
        layout: tpl.layout,
        authorId: 'system',
        authorName: 'Glean',
        isTemplate: true,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      })));
      return;
    }
    setTemplatesLoading(true);
    sitesApi.fetchTemplateSites()
      .then(({ sites: tSites }) => setTemplateSites(tSites))
      .catch((err) => { if (import.meta.env.DEV) console.warn('Failed to fetch template sites:', err); })
      .finally(() => setTemplatesLoading(false));
  }, [activeTab, templateSites.length]);

  // ── Load runs for browse sites so cards can show "Run (N)" ─────────────
  useEffect(() => {
    if (activeTab !== 'browse') return;
    for (const s of publishedSites) loadRuns(s.id);
    for (const s of shares) loadRuns(s.siteId);
    for (const s of templateSites) loadRuns(s.id);
  }, [activeTab, publishedSites, shares, templateSites, loadRuns]);

  // ── Hydrate store from API on mount ────────────────────────────────────
  useEffect(() => { hydrateFromApi(); }, [hydrateFromApi]);

  const currentUserId = user?.userId ?? 'local';

  // ── Derived sets ───────────────────────────────────────────────────────
  // Only sites the current user actually authored (not just cached from viewing)
  const authoredSites = useMemo(
    () => sites.filter((s) => s.authorId === currentUserId),
    [sites, currentUserId],
  );
  const authoredSiteIds = useMemo(
    () => new Set(authoredSites.map((s) => s.apiId ?? s.id)),
    [authoredSites],
  );
  const dedupedSubscriptions = useMemo(
    () => subscriptions.filter((sub) => !authoredSiteIds.has(sub.siteId)),
    [subscriptions, authoredSiteIds],
  );
  const subscribedSiteIds = useMemo(
    () => new Set(subscriptions.map((s) => s.siteId)),
    [subscriptions],
  );
  const sharedSiteIds = useMemo(
    () => new Set(shares.map((s) => s.siteId)),
    [shares],
  );

  const templateSiteIdsSet = useMemo(() => {
    const apiIds = new Set(templateSites.map((t) => t.id));
    for (const id of localTemplateSiteIds) apiIds.add(id);
    return apiIds;
  }, [templateSites]);

  const getSubOrigin = useCallback((siteId: string): 'shared' | 'published' | 'template' => {
    if (templateSiteIdsSet.has(siteId)) return 'template';
    const sub = subscriptions.find((s) => s.siteId === siteId);
    if (sub?.site?.isTemplate) return 'template';
    return sharedSiteIds.has(siteId) ? 'shared' : 'published';
  }, [sharedSiteIds, templateSiteIdsSet, subscriptions]);

  // ── Filter subscriptions by sub-filter ─────────────────────────────────
  const filteredSubscriptions = useMemo(() => {
    if (subscribedSubFilter === 'all') return dedupedSubscriptions;
    return dedupedSubscriptions.filter((sub) => getSubOrigin(sub.siteId) === subscribedSubFilter);
  }, [dedupedSubscriptions, subscribedSubFilter, getSubOrigin]);

  // ── Filter authored sites by sub-filter ──────────────────────────────
  const filteredAuthoredSites = useMemo(() => {
    if (createdSubFilter === 'all') return authoredSites;
    return authoredSites.filter((s) => s.visibility === createdSubFilter);
  }, [authoredSites, createdSubFilter]);

  // ── Sort helpers ───────────────────────────────────────────────────────
  const sortedSites = useMemo(() => [...filteredAuthoredSites].sort((a, b) => {
    if (sortKey === 'alphabetical') return a.name.localeCompare(b.name);
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  }), [filteredAuthoredSites, sortKey]);

  const sortedSubscriptions = useMemo(() => [...filteredSubscriptions].sort((a, b) => {
    if (sortKey === 'alphabetical') return (a.site?.name ?? '').localeCompare(b.site?.name ?? '');
    return new Date(b.addedAt).getTime() - new Date(a.addedAt).getTime();
  }), [filteredSubscriptions, sortKey]);

  // Browse: filter published sites (exclude own, shared, and subscribed — those appear in their own sections/tabs)
  const filteredPublished = publishedSites.filter((s) => {
    if (s.authorId === currentUserId) return false;
    if (sharedSiteIds.has(s.id)) return false;
    if (subscribedSiteIds.has(s.id)) return false;
    if (!browseSearch.trim()) return true;
    const q = browseSearch.toLowerCase();
    return s.name.toLowerCase().includes(q) || s.authorName.toLowerCase().includes(q);
  });

  // Browse: filter templates by search
  const filteredTemplates = templateSites.filter((s) => {
    if (!browseSearch.trim()) return true;
    const q = browseSearch.toLowerCase();
    return s.name.toLowerCase().includes(q) || (s.description || '').toLowerCase().includes(q);
  });

  // Browse: filter shared sites (exclude subscribed — those appear in the Subscribed tab)
  const filteredShares = shares.filter((s) => {
    if (subscribedSiteIds.has(s.siteId)) return false;
    if (!browseSearch.trim()) return true;
    const q = browseSearch.toLowerCase();
    return (s.site?.name ?? '').toLowerCase().includes(q) || s.sharedByName.toLowerCase().includes(q);
  });

  // ── Counts ─────────────────────────────────────────────────────────────
  const mySitesCount = authoredSites.length + dedupedSubscriptions.length;
  const createdPrivateCount = authoredSites.filter((s) => s.visibility === 'private').length;
  const createdSharedCount = authoredSites.filter((s) => s.visibility === 'shared').length;
  const createdPublishedCount = authoredSites.filter((s) => s.visibility === 'published').length;
  const createdHasMultipleVisibilities = [createdPrivateCount, createdSharedCount, createdPublishedCount].filter((c) => c > 0).length > 1;
  const subscribedPublishedCount = dedupedSubscriptions.filter((s) => getSubOrigin(s.siteId) === 'published').length;
  const subscribedSharedCount = dedupedSubscriptions.filter((s) => getSubOrigin(s.siteId) === 'shared').length;
  const subscribedTemplateCount = dedupedSubscriptions.filter((s) => getSubOrigin(s.siteId) === 'template').length;
  const subscribedOriginCount = [subscribedPublishedCount, subscribedSharedCount, subscribedTemplateCount].filter((c) => c > 0).length;

  // ── Handlers ───────────────────────────────────────────────────────────
  const duplicatingRunCount = duplicatingInfo ? getRuns(duplicatingInfo.id).length : 0;

  const openDuplicateDialog = (id: string, name: string, isRemote: boolean) => {
    setDuplicatingInfo({ id, name, isRemote });
  };

  const confirmDuplicate = async (newName: string) => {
    if (!duplicatingInfo) return;
    const { id, isRemote } = duplicatingInfo;
    setDuplicatingInfo(null);
    if (isRemote && isApiAvailable()) {
      try {
        const newSite = await sitesApi.duplicateSite(id, newName);
        useSitesStore.setState((state) => ({
          sites: [...state.sites, { ...newSite, id: newSite.id }],
        }));
        navigate(`/sites/${newSite.id}/view`);
      } catch { /* ignore */ }
    } else {
      duplicateSite(id, newName);
    }
  };

  const handleDuplicate = (id: string) => {
    const site = sites.find((s) => s.id === id);
    openDuplicateDialog(id, site?.name || 'Untitled Site', false);
  };

  const deletingSite = deletingId ? sites.find((s) => s.id === deletingId) : null;
  const confirmDelete = () => { if (deletingId) { deleteSite(deletingId); setDeletingId(null); } };

  const handleSubscribe = useCallback(async (siteId: string, siteInfo?: { name: string; authorName: string; description?: string; elements?: Array<{ id: string; instruction?: string }>; isTemplate?: boolean }) => {
    setSubscriptions((prev) => {
      if (prev.some((b) => b.siteId === siteId)) return prev;
      return [...prev, { siteId, addedAt: new Date().toISOString(), site: siteInfo }];
    });
    if (isApiAvailable()) userApi.addSubscription(siteId).catch(() => {});
  }, []);

  const handleUnsubscribe = useCallback(async (siteId: string) => {
    setSubscriptions((prev) => prev.filter((b) => b.siteId !== siteId));
    if (isApiAvailable()) userApi.removeSubscription(siteId).catch(() => {});
  }, []);

  const handleSubscribePublished = useCallback((site: Site) => {
    handleSubscribe(site.id, {
      name: site.name, authorName: site.authorName,
      description: site.description,
      elements: site.elements.map((e) => ({ id: e.id, instruction: e.instruction })),
    });
  }, [handleSubscribe]);

  const handleSubscribeShared = useCallback((share: ShareInfo) => {
    handleSubscribe(share.siteId, share.site);
  }, [handleSubscribe]);

  const handleSubscribeTemplate = useCallback((site: Site) => {
    handleSubscribe(site.id, {
      name: site.name, authorName: site.authorName,
      description: site.description,
      elements: site.elements.map((e) => ({ id: e.id, instruction: e.instruction })),
      isTemplate: true,
    });
  }, [handleSubscribe]);

  const handleDuplicateRemote = useCallback((siteId: string, siteName?: string) => {
    openDuplicateDialog(siteId, siteName || 'Untitled Site', true);
  }, []);

  const handleUsePublished = useCallback((site: Site) => {
    const hasVars = computeHasVariables(site.elements, [site.name, site.description || '']);
    if (hasVars) {
      setPendingRunSite(site);
    } else {
      navigate(`/sites/${site.id}/view`, { state: { autoRun: true } });
    }
  }, [navigate]);

  const handleUseShared = useCallback((share: ShareInfo) => {
    navigate(`/sites/${share.siteId}/view`);
  }, [navigate]);

  const handleUseTemplate = useCallback((site: Site) => {
    const hasVars = computeHasVariables(site.elements, [site.name, site.description || '']);
    if (hasVars) {
      setPendingRunSite(site);
    } else {
      navigate(`/sites/${site.id}/view`, { state: { autoRun: true } });
    }
  }, [navigate]);

  useEffect(() => {
    if (pendingRunSite) loadRuns(pendingRunSite.id);
  }, [pendingRunSite, loadRuns]);

  const pendingRunSiteRuns = pendingRunSite ? getRuns(pendingRunSite.id) : [];

  const handleBrowseRun = useCallback((values: Record<string, string>, runName?: string, runId?: string) => {
    if (!pendingRunSite) return;
    if (runId) updateRunLastUsed(pendingRunSite.id, runId);
    setPendingRunSite(null);
    navigate(`/sites/${pendingRunSite.id}/view`, {
      state: { runValues: values, runName, runId },
    });
  }, [pendingRunSite, navigate, updateRunLastUsed]);

  const handleBrowseSaveAndRun = useCallback((name: string, values: Record<string, string>) => {
    if (!pendingRunSite) return;
    const now = new Date().toISOString();
    const newRun = { id: generateId(), name, values, createdAt: now, lastUsedAt: now };
    addRun(pendingRunSite.id, newRun);
    setPendingRunSite(null);
    navigate(`/sites/${pendingRunSite.id}/view`, {
      state: { runValues: values, runName: name, runId: newRun.id },
    });
  }, [pendingRunSite, navigate, addRun]);

  const handleBrowseSaveOnly = useCallback((name: string, values: Record<string, string>) => {
    if (!pendingRunSite) return;
    const now = new Date().toISOString();
    addRun(pendingRunSite.id, { id: generateId(), name, values, createdAt: now, lastUsedAt: now });
  }, [pendingRunSite, addRun]);

  const handleCreateSite = (name: string, description: string) => {
    const now = new Date().toISOString();
    const newSite: Site = {
      id: generateId(),
      name: name.trim() || 'Untitled Site',
      description: description.trim() || undefined,
      variables: [],
      elements: [],
      layout: [],
      authorId: user?.userId ?? 'local',
      authorName: user?.displayName ?? 'Me',
      visibility: 'private',
      createdAt: now,
      updatedAt: now,
    };
    addSite(newSite);
    setShowCreateModal(false);
    navigate(`/sites/${newSite.id}/edit`);
  };

  const handleAICreateSite = useCallback((plan: AISitePlan) => {
    const now = new Date().toISOString();
    const variables: Variable[] = plan.variables.map((v) => ({
      id: generateId(),
      name: v.name,
      defaultValue: v.defaultValue,
      description: v.description,
    }));
    const elements = plan.elements.map((el) => ({
      id: generateId(),
      title: el.title,
      instruction: el.instruction,
      dataType: el.dataType,
      dataTypeConfig: el.dataTypeConfig,
      customExplanation: el.customExplanation,
    }));
    const layout = plan.elements.map((el, i) => ({
      i: elements[i].id,
      x: el.layout.x,
      y: el.layout.y,
      w: el.layout.w,
      h: el.layout.h,
      minW: 2,
      minH: 2,
    }));
    const newSite: Site = {
      id: generateId(),
      name: plan.name || 'Untitled Site',
      description: plan.description,
      variables,
      elements,
      layout,
      authorId: user?.userId ?? 'local',
      authorName: user?.displayName ?? 'Me',
      visibility: 'private',
      createdAt: now,
      updatedAt: now,
    };
    addSite(newSite);
    setShowCreateModal(false);
    navigate(`/sites/${newSite.id}/view`);
  }, [user, addSite, navigate]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      {/* ── Branding ──────────────────────────────────────────────────────── */}
      <div className="mb-8">
        <div className="flex items-center gap-2 mb-2">
          <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-accent/10 text-accent text-[11px] font-medium">
            <Zap className="w-3 h-3" /> Powered by Glean
          </div>
        </div>
        <h1 className="text-2xl font-bold text-heading tracking-tight">Glean Sites</h1>
        <p className="text-sm text-muted mt-1 max-w-lg">
          Build visual dashboards powered by your enterprise data.
        </p>
      </div>

      {/* ── Tabs ──────────────────────────────────────────────────────────── */}
      <div className="flex items-center gap-6 border-b border-border mb-6">
        <TabButton active={activeTab === 'my-sites'} onClick={() => setActiveTab('my-sites')}>
          <FolderOpen className="w-4 h-4" />
          My Sites
          {mySitesCount > 0 && (
            <span className="text-[11px] text-faint ml-1">{mySitesCount}</span>
          )}
        </TabButton>
        <TabButton active={activeTab === 'browse'} onClick={() => setActiveTab('browse')}>
          <Globe className="w-4 h-4" />
          Browse
        </TabButton>
        <div className="ml-auto pb-2 flex items-center gap-2">
          <button
            onClick={() => setShowCreateModal(true)}
            className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            New Site
          </button>
        </div>
      </div>

      {/* ── My Sites Tab ──────────────────────────────────────────────────── */}
      {activeTab === 'my-sites' && (
        <>
          {/* Filter + Sort bar */}
          {mySitesCount > 0 && (
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div className="flex items-center gap-1">
                {([
                  { key: 'all' as const, label: 'All', count: mySitesCount },
                  { key: 'created' as const, label: 'Created by You', count: authoredSites.length },
                  { key: 'subscribed' as const, label: 'Subscribed', count: dedupedSubscriptions.length },
                ] as const).map(({ key, label, count }) => {
                  if (count === 0 && key !== 'all') return null;
                  return (
                    <button
                      key={key}
                      onClick={() => {
                        setMySitesFilter(key);
                        if (key !== 'created') setCreatedSubFilter('all');
                        if (key !== 'subscribed') setSubscribedSubFilter('all');
                      }}
                      className={`text-xs px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                        mySitesFilter === key
                          ? 'bg-accent/10 text-accent font-medium'
                          : 'text-muted hover:text-heading hover:bg-surface-tertiary'
                      }`}
                    >
                      {label}
                      {count > 0 && <span className="ml-1 text-[10px] opacity-60">{count}</span>}
                    </button>
                  );
                })}
              </div>

              {/* Sub-filter for Created by You */}
              {mySitesFilter === 'created' && createdHasMultipleVisibilities && (
                <>
                  <div className="w-px h-4 bg-border" />
                  <div className="flex items-center gap-1">
                    {([
                      { key: 'all' as const, label: 'All', count: authoredSites.length },
                      { key: 'private' as const, label: 'Private', count: createdPrivateCount },
                      { key: 'shared' as const, label: 'Shared', count: createdSharedCount },
                      { key: 'published' as const, label: 'Published', count: createdPublishedCount },
                    ] as const).map(({ key, label, count }) => {
                      if (count === 0 && key !== 'all') return null;
                      return (
                        <button
                          key={key}
                          onClick={() => setCreatedSubFilter(key)}
                          className={`text-xs px-2 py-1 rounded-md transition-colors cursor-pointer ${
                            createdSubFilter === key
                              ? 'bg-accent/10 text-accent font-medium'
                              : 'text-muted hover:text-heading hover:bg-surface-tertiary'
                          }`}
                        >
                          {label}
                          {count > 0 && <span className="ml-1 text-[10px] opacity-60">{count}</span>}
                        </button>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Sub-filter for Subscribed */}
              {mySitesFilter === 'subscribed' && subscribedOriginCount > 1 && (
                <>
                  <div className="w-px h-4 bg-border" />
                  <div className="flex items-center gap-1">
                    {([
                      { key: 'all' as const, label: 'All', show: true },
                      { key: 'published' as const, label: 'Published', show: subscribedPublishedCount > 0 },
                      { key: 'shared' as const, label: 'Shared with You', show: subscribedSharedCount > 0 },
                      { key: 'template' as const, label: 'Templates', show: subscribedTemplateCount > 0 },
                    ] as const).filter((f) => f.show).map(({ key, label }) => (
                      <button
                        key={key}
                        onClick={() => setSubscribedSubFilter(key)}
                        className={`text-xs px-2 py-1 rounded-md transition-colors cursor-pointer ${
                          subscribedSubFilter === key
                            ? 'bg-accent/10 text-accent font-medium'
                            : 'text-muted hover:text-heading hover:bg-surface-tertiary'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              <div className="w-px h-4 bg-border" />
              <div className="flex items-center gap-1">
                <span className="text-xs text-faint">Sort:</span>
                {(['recent', 'alphabetical'] as SortKey[]).map((key) => (
                  <button
                    key={key}
                    onClick={() => setSortKey(key)}
                    className={`text-xs px-2 py-1 rounded-md transition-colors cursor-pointer ${
                      sortKey === key
                        ? 'bg-accent/10 text-accent font-medium'
                        : 'text-muted hover:text-heading hover:bg-surface-tertiary'
                    }`}
                  >
                    {key === 'recent' ? 'Recent' : 'A–Z'}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Unified site grid */}
          {mySitesCount > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(mySitesFilter === 'all' || mySitesFilter === 'created') && sortedSites.map((site) => (
                <SiteCard
                  key={site.id}
                  variant="created"
                  site={site}
                  onDelete={(id) => setDeletingId(id)}
                  onDuplicate={handleDuplicate}
                />
              ))}
              {(mySitesFilter === 'all' || mySitesFilter === 'subscribed') && sortedSubscriptions.map((sub) => (
                <SiteCard
                  key={`sub-${sub.siteId}`}
                  variant="subscribed"
                  subscription={sub}
                  origin={getSubOrigin(sub.siteId)}
                  onDuplicate={(siteId) => handleDuplicateRemote(siteId, sub.site?.name)}
                  onUnsubscribe={handleUnsubscribe}
                />
              ))}
            </div>
          ) : (
            <div className="text-center py-12 rounded-xl border border-dashed border-border">
              <div className="w-12 h-12 rounded-2xl bg-surface-tertiary flex items-center justify-center mx-auto mb-3">
                <Plus className="w-5 h-5 text-muted" />
              </div>
              <h3 className="text-sm font-medium text-heading mb-1">No Sites yet</h3>
              <p className="text-xs text-muted mb-4">
                Use a template from the Browse tab or create a blank site to get started.
              </p>
              <button
                onClick={() => setShowCreateModal(true)}
                className="inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Create Site
              </button>
            </div>
          )}
        </>
      )}

      {/* ── Browse Tab ────────────────────────────────────────────────────── */}
      {activeTab === 'browse' && (
        <>
          {/* Search */}
          <div className="mb-6">
            <input
              type="text"
              value={browseSearch}
              onChange={(e) => setBrowseSearch(e.target.value)}
              placeholder="Search sites by name or author..."
              className="w-full max-w-md h-9 px-3 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
            />
          </div>

          {/* Shared with You section */}
          <section className="mb-12">
            <div className="flex items-center gap-2 mb-4">
              <UserPlus className="w-4 h-4 text-blue-500" />
              <h2 className="text-base font-semibold text-heading">Shared with You</h2>
              {filteredShares.length > 0 && (
                <span className="text-[11px] text-faint">{filteredShares.length}</span>
              )}
            </div>
            {filteredShares.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredShares.map((share) => (
                  <BrowseSiteCard
                    key={`share-${share.siteId}`}
                    siteId={share.siteId}
                    type="shared"
                    name={share.site?.name ?? 'Untitled Site'}
                    description={share.site?.description}
                    authorName={share.sharedByName || share.site?.authorName || 'Unknown'}
                    elementCount={share.site?.elements?.length ?? 0}
                    savedRunCount={getRuns(share.siteId).length}
                    isSubscribed={subscribedSiteIds.has(share.siteId)}
                    isAlsoPublished={share.site?.visibility === 'published'}
                    onUse={() => handleUseShared(share)}
                    onSubscribe={() => handleSubscribeShared(share)}
                    onUnsubscribe={() => handleUnsubscribe(share.siteId)}
                    onDuplicate={() => handleDuplicateRemote(share.siteId, share.site?.name)}
                  />
                ))}
              </div>
            ) : sharesLoaded ? (
              <div className="rounded-xl border border-dashed border-border py-8 text-center">
                <UserPlus className="w-5 h-5 text-faint mx-auto mb-2" />
                <p className="text-xs text-muted">
                  {browseSearch.trim()
                    ? `No shared sites matching "${browseSearch}"`
                    : 'No one has shared a site with you yet. When someone shares a site, it will appear here.'}
                </p>
              </div>
            ) : (
              <div className="flex items-center justify-center py-8">
                <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
              </div>
            )}
          </section>

          {/* Published sites */}
          <section className="mb-12">
            <div className="flex items-center gap-2 mb-4">
              <Globe className="w-4 h-4 text-green-500" />
              <h2 className="text-base font-semibold text-heading">Published</h2>
              {filteredPublished.length > 0 && (
                <span className="text-[11px] text-faint">{filteredPublished.length}</span>
              )}
            </div>
            {browseLoading ? (
              <div className="flex items-center justify-center py-8">
                <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
              </div>
            ) : filteredPublished.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {filteredPublished.map((site) => (
                  <BrowseSiteCard
                    key={site.id}
                    siteId={site.id}
                    type="published"
                    name={site.name}
                    description={site.description}
                    authorName={site.authorName}
                    elementCount={site.elements.length}
                    variableCount={site.variables.length}
                    savedRunCount={getRuns(site.id).length}
                    isSubscribed={subscribedSiteIds.has(site.id)}
                    onUse={() => handleUsePublished(site)}
                    onSubscribe={() => handleSubscribePublished(site)}
                    onUnsubscribe={() => handleUnsubscribe(site.id)}
                    onDuplicate={() => handleDuplicateRemote(site.id, site.name)}
                  />
                ))}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border py-8 text-center">
                <Globe className="w-5 h-5 text-faint mx-auto mb-2" />
                <p className="text-xs text-muted">
                  {browseSearch.trim()
                    ? `No published sites matching "${browseSearch}"`
                    : 'No published sites yet. When someone publishes a site to the organization, it will appear here.'}
                </p>
              </div>
            )}
          </section>

          {browseSearch.trim() && filteredPublished.length === 0 && filteredShares.length === 0 && filteredTemplates.length === 0 && (
            <div className="text-center py-8 text-sm text-muted mb-8">
              No results for &ldquo;{browseSearch}&rdquo;
            </div>
          )}

          {/* Templates */}
          <section>
            <div className="flex items-center gap-2 mb-4">
              <Sparkles className="w-4 h-4 text-accent" />
              <h2 className="text-base font-semibold text-heading">Templates</h2>
              <span className="text-[11px] text-faint">— pre-built starting points</span>
            </div>
            {templatesLoading ? (
              <div className="flex items-center justify-center py-8">
                <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
              </div>
            ) : filteredTemplates.length > 0 ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {filteredTemplates.map((site) => {
                  const varCount = computeHasVariables(site.elements, [site.name, site.description || ''])
                    ? site.variables.length || site.elements.filter((e) => /\[\[.+?\]\]/.test(e.instruction)).length
                    : 0;
                  return (
                    <TemplateCard
                      key={site.id}
                      name={site.name}
                      description={site.description}
                      elementCount={site.elements.length}
                      variableCount={varCount}
                      savedRunCount={getRuns(site.id).length}
                      isSubscribed={subscribedSiteIds.has(site.id)}
                      onRun={() => handleUseTemplate(site)}
                      onSubscribe={() => handleSubscribeTemplate(site)}
                      onUnsubscribe={() => handleUnsubscribe(site.id)}
                      onDuplicate={() => handleDuplicateRemote(site.id, site.name)}
                    />
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-border py-8 text-center">
                <Sparkles className="w-5 h-5 text-faint mx-auto mb-2" />
                <p className="text-xs text-muted">
                  {browseSearch.trim()
                    ? `No templates matching "${browseSearch}"`
                    : 'No templates available yet.'}
                </p>
              </div>
            )}
          </section>
        </>
      )}

      {/* ── RunSelector from Browse ───────────────────────────────────────── */}
      {pendingRunSite && (
        <RunSelector
          site={pendingRunSite}
          savedRuns={pendingRunSiteRuns}
          onRun={handleBrowseRun}
          onSaveAndRun={handleBrowseSaveAndRun}
          onSave={handleBrowseSaveOnly}
          onUpdateRun={(runId, updates) => updateRun(pendingRunSite.id, runId, updates)}
          onDeleteRun={(runId) => deleteRun(pendingRunSite.id, runId)}
          onDeleteAllRuns={() => deleteAllRuns(pendingRunSite.id)}
          onClose={() => setPendingRunSite(null)}
        />
      )}

      {/* ── Create Site Modal ─────────────────────────────────────────────── */}
      {showCreateModal && (
        <CreateSiteModal
          onClose={() => setShowCreateModal(false)}
          onCreate={handleCreateSite}
          onCreateFromAI={handleAICreateSite}
        />
      )}

      {/* ── Duplicate Dialog ─────────────────────────────────────────────── */}
      {duplicatingInfo && (
        <DuplicateDialog
          originalName={duplicatingInfo.name}
          savedRunCount={duplicatingRunCount}
          onConfirm={confirmDuplicate}
          onCancel={() => setDuplicatingInfo(null)}
        />
      )}

      {/* ── Delete Confirmation Dialog ─────────────────────────────────────── */}
      {deletingSite && createPortal(
        <div
          className="fixed inset-0 z-50 flex items-center justify-center animate-overlay-in"
          onClick={(e) => { if (e.target === e.currentTarget) setDeletingId(null); }}
        >
          <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
          <div className="relative w-full max-w-sm mx-4 bg-surface rounded-2xl border border-border card-shadow-elevated animate-modal-in overflow-hidden">
            <div className="flex items-center justify-between px-5 py-4 border-b border-border-subtle">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-danger/10 flex items-center justify-center">
                  <AlertTriangle className="w-4 h-4 text-danger" />
                </div>
                <h2 className="text-sm font-semibold text-heading">Delete Site</h2>
              </div>
              <button
                onClick={() => setDeletingId(null)}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs text-muted mb-1">
                Are you sure you want to delete{' '}
                <span className="font-semibold text-heading">&ldquo;{deletingSite.name}&rdquo;</span>?
              </p>
              <p className="text-xs text-faint mb-5">This action cannot be undone.</p>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setDeletingId(null)}
                  className="flex-1 flex items-center justify-center h-9 rounded-lg border border-border text-sm text-heading font-medium hover:bg-surface-tertiary transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  onClick={confirmDelete}
                  className="flex-1 flex items-center justify-center gap-1.5 h-9 rounded-lg bg-danger text-white text-sm font-medium hover:bg-red-600 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Delete
                </button>
              </div>
            </div>
          </div>
        </div>,
        document.body,
      )}
    </div>
  );
}

// ─── Tab Button ──────────────────────────────────────────────────────────────

function TabButton({ active, onClick, children }: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex items-center gap-1.5 pb-2.5 text-sm font-medium transition-colors cursor-pointer border-b-2 ${
        active
          ? 'text-accent border-accent'
          : 'text-muted border-transparent hover:text-heading'
      }`}
    >
      {children}
    </button>
  );
}

// ─── Browse Site Card (shared in Browse by Published and Shared sections) ────

function BrowseSiteCard({ type, name, description, authorName, elementCount, variableCount, savedRunCount, isSubscribed, isAlsoPublished, onUse, onSubscribe, onUnsubscribe, onDuplicate }: {
  siteId: string;
  type: 'published' | 'shared';
  name: string;
  description?: string;
  authorName: string;
  elementCount: number;
  variableCount?: number;
  savedRunCount: number;
  isSubscribed: boolean;
  isAlsoPublished?: boolean;
  onUse: () => void;
  onSubscribe: () => void;
  onUnsubscribe: () => void;
  onDuplicate: () => void;
}) {
  const isShared = type === 'shared';
  const TypeIcon = isShared ? UserPlus : Globe;
  const iconColor = isShared ? 'text-blue-500' : 'text-green-500';
  const iconBgColor = isShared ? 'bg-blue-500/10' : 'bg-green-500/10';
  const typeTooltip = isShared
    ? `${authorName} shared this site with you${isAlsoPublished ? ' (also published to everyone)' : ''}`
    : `${authorName} published this to the entire organization`;
  const hasVariables = (variableCount ?? 0) > 0;

  return (
    <div className="group bg-surface rounded-xl border border-border card-shadow hover:card-shadow-hover transition-all flex flex-col">
      <div onClick={onUse} className="block p-4 cursor-pointer flex-1">
        <div className="min-h-[110px] flex flex-col h-full">
          <div className="flex items-center gap-2 mb-2" title={typeTooltip}>
            <div className={`w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 ${iconBgColor}`}>
              <TypeIcon className={`w-4 h-4 ${iconColor}`} />
            </div>
            <span className="text-[11px] font-medium text-faint">
              by {authorName}
            </span>
            {isShared && isAlsoPublished && (
              <span className="flex items-center gap-0.5 text-[10px] text-green-600 bg-green-500/10 px-1.5 py-0.5 rounded-full" title="Also published to everyone">
                <Globe className="w-3 h-3" />
                Published
              </span>
            )}
          </div>
          <h3 className="text-sm font-semibold text-heading line-clamp-1">{name}</h3>
          {description && (
            <p className="text-xs text-muted mt-1 line-clamp-2">{description}</p>
          )}
          <div className="flex items-center gap-3 mt-auto pt-3 text-[11px] text-faint">
            <span>{elementCount} element{elementCount !== 1 ? 's' : ''}</span>
            {hasVariables && <span>{variableCount} variable{variableCount !== 1 ? 's' : ''}</span>}
            {savedRunCount > 0 && (
              <span className="flex items-center gap-1">
                <Bookmark className="w-3 h-3" />
                {savedRunCount} run{savedRunCount !== 1 ? 's' : ''}
              </span>
            )}
          </div>
        </div>
      </div>
      <div className="flex items-center border-t border-border-subtle px-2 py-1.5">
        <button
          onClick={onUse}
          title="Run this site without adding it to My Sites"
          className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-accent font-medium hover:bg-accent/5 transition-colors cursor-pointer"
        >
          <Play className="w-3 h-3" />
          {hasVariables && savedRunCount > 0 ? `Run (${savedRunCount})` : 'Run'}
        </button>
        {isSubscribed ? (
          <button
            onClick={onUnsubscribe}
            title="Remove from My Sites"
            className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-green-600 font-medium hover:bg-green-50 transition-colors cursor-pointer group/unsub"
          >
            <Check className="w-3 h-3 group-hover/unsub:hidden" />
            <XCircle className="w-3 h-3 hidden group-hover/unsub:block" />
            <span className="group-hover/unsub:hidden">Subscribed</span>
            <span className="hidden group-hover/unsub:inline text-red-500">Unsubscribe</span>
          </button>
        ) : (
          <button
            onClick={onSubscribe}
            title="Add to My Sites so you can find it quickly"
            className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
          >
            <Bookmark className="w-3 h-3" />
            Subscribe
          </button>
        )}
        <button
          onClick={onDuplicate}
          className="flex items-center gap-1.5 px-2 py-1 rounded text-xs text-muted hover:text-heading hover:bg-surface-tertiary transition-colors ml-auto cursor-pointer"
          title="Create your own copy of this site"
        >
          <Copy className="w-3 h-3" />
        </button>
      </div>
    </div>
  );
}

// ─── Create Site Modal ───────────────────────────────────────────────────────

// ─── AI Builder Progress Animation ───────────────────────────────────────────

const SITE_GENERATING_MESSAGES = [
  'Understanding your request...',
  'Analyzing available data sources...',
  'Selecting the best visualizations...',
  'Designing the dashboard layout...',
  'Crafting element instructions...',
  'Optimizing for readability...',
  'Choosing chart types and formats...',
  'Assembling the site plan...',
  'Almost there...',
];

function GeneratingState() {
  const [msgIdx, setMsgIdx] = useState(0);

  useEffect(() => {
    const interval = setInterval(() => {
      setMsgIdx((prev) => (prev + 1) % SITE_GENERATING_MESSAGES.length);
    }, 3500);
    return () => clearInterval(interval);
  }, []);

  return (
    <div className="flex flex-col items-center justify-center py-16 px-8 min-h-[300px]">
      <div className="relative mb-6">
        <div className="w-12 h-12 rounded-2xl bg-accent/10 flex items-center justify-center">
          <Loader2 className="w-6 h-6 text-accent animate-spin" />
        </div>
      </div>
      <p className="text-sm font-medium text-heading mb-1.5 transition-all duration-300">
        {SITE_GENERATING_MESSAGES[msgIdx]}
      </p>
      <p className="text-xs text-faint mb-8">This may take a minute or two</p>
      <div className="grid grid-cols-12 gap-2 w-full max-w-lg opacity-30">
        {[3, 3, 3, 3, 7, 5, 6, 6, 12].map((w, i) => (
          <div
            key={i}
            className="h-10 rounded-lg bg-surface-tertiary animate-pulse"
            style={{ gridColumn: `span ${w}`, animationDelay: `${i * 150}ms` }}
          />
        ))}
      </div>
    </div>
  );
}

// ─── Create Site Modal (Manual + AI tabs) ─────────────────────────────────────

type CreateTab = 'manual' | 'ai';

function CreateSiteModal({ onClose, onCreate, onCreateFromAI }: {
  onClose: () => void;
  onCreate: (name: string, description: string) => void;
  onCreateFromAI: (plan: AISitePlan) => void;
}) {
  const { gleanToken } = useAuth();
  const showAITab = isSiteBuilderAvailable();

  const [activeCreateTab, setActiveCreateTab] = useState<CreateTab>(showAITab ? 'ai' : 'manual');

  // Manual tab state
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);

  // AI tab state
  const [aiStep, setAiStep] = useState<AIBuilderStep>('prompt');
  const [aiPrompt, setAiPrompt] = useState('');
  const [tileCount, setTileCount] = useState<number | 'auto'>('auto');
  const [plan, setPlan] = useState<AISitePlan | null>(null);
  const [aiError, setAiError] = useState<string | null>(null);
  const abortRef = useRef(false);
  const aiTextareaRef = useRef<HTMLTextAreaElement>(null);

  useScrollLock(true);

  useEffect(() => {
    if (activeCreateTab === 'manual') {
      const t = setTimeout(() => nameRef.current?.focus(), 80);
      return () => clearTimeout(t);
    } else {
      const t = setTimeout(() => aiTextareaRef.current?.focus(), 80);
      return () => clearTimeout(t);
    }
  }, [activeCreateTab]);

  const handleGenerate = useCallback(async () => {
    if (!gleanToken || !aiPrompt.trim()) return;

    abortRef.current = false;
    setAiStep('generating');
    setAiError(null);

    try {
      const result = await generateSitePlan(aiPrompt.trim(), tileCount, gleanToken);
      if (abortRef.current) return;
      setPlan(result);
      setAiStep('preview');
    } catch (err) {
      if (abortRef.current) return;
      setAiError(err instanceof Error ? err.message : 'Failed to generate site plan');
      setAiStep('prompt');
    }
  }, [gleanToken, aiPrompt, tileCount]);

  const handleAICreate = useCallback(() => {
    if (!plan || plan.elements.length === 0) return;
    onCreateFromAI(plan);
  }, [plan, onCreateFromAI]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (activeCreateTab === 'ai' && aiStep === 'preview') {
          setAiStep('prompt');
          return;
        }
        if (aiStep !== 'generating') onClose();
      }
      if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
        e.preventDefault();
        if (activeCreateTab === 'manual' && name.trim()) {
          onCreate(name, description);
        } else if (activeCreateTab === 'ai') {
          if (aiStep === 'prompt' && aiPrompt.trim() && gleanToken) handleGenerate();
          else if (aiStep === 'preview' && plan) handleAICreate();
        }
      }
    };
    document.addEventListener('keydown', handleKey);
    return () => document.removeEventListener('keydown', handleKey);
  }, [onClose, onCreate, name, description, activeCreateTab, aiStep, aiPrompt, gleanToken, handleGenerate, plan, handleAICreate]);

  const isGenerating = aiStep === 'generating';

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center animate-overlay-in"
      onClick={(e) => { if (e.target === e.currentTarget && !isGenerating) onClose(); }}
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />
      <div className={`relative w-full mx-4 bg-surface rounded-2xl border border-border card-shadow-elevated animate-modal-in overflow-hidden flex flex-col ${
        activeCreateTab === 'ai' && aiStep !== 'prompt' ? 'max-w-4xl max-h-[90vh]' : 'max-w-2xl'
      }`}>
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-border-subtle shrink-0">
          <div className="flex items-center gap-2">
            {activeCreateTab === 'ai' && aiStep === 'preview' && (
              <button
                onClick={() => setAiStep('prompt')}
                className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer mr-1"
              >
                <ArrowLeft className="w-4 h-4" />
              </button>
            )}
            <h2 className="text-sm font-semibold text-heading">Create New Site</h2>
          </div>
          {!isGenerating && (
            <button
              onClick={onClose}
              className="w-7 h-7 rounded-lg flex items-center justify-center text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Tab bar (only when AI tab is available) */}
        {showAITab && (
          <div className="flex items-center gap-4 px-5 pt-3 border-b border-border-subtle shrink-0">
            <button
              onClick={() => !isGenerating && setActiveCreateTab('manual')}
              disabled={isGenerating}
              className={`pb-2.5 text-xs font-medium transition-colors border-b-2 cursor-pointer ${
                activeCreateTab === 'manual'
                  ? 'text-heading border-accent'
                  : 'text-muted border-transparent hover:text-heading'
              } ${isGenerating ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              Manual
            </button>
            <button
              onClick={() => !isGenerating && setActiveCreateTab('ai')}
              disabled={isGenerating}
              className={`pb-2.5 text-xs font-medium transition-colors border-b-2 cursor-pointer flex items-center gap-1.5 ${
                activeCreateTab === 'ai'
                  ? 'text-heading border-accent'
                  : 'text-muted border-transparent hover:text-heading'
              } ${isGenerating ? 'opacity-50 cursor-not-allowed' : ''}`}
            >
              <Sparkles className="w-3 h-3" />
              Create with AI
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto">
          {/* ── Manual Tab ── */}
          {activeCreateTab === 'manual' && (
            <div className="max-w-md mx-auto px-5 py-4 space-y-4">
              <div>
                <label className="block text-xs font-medium text-heading mb-1.5">
                  Site Name <span className="text-danger">*</span>
                </label>
                <input
                  ref={nameRef}
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Customer 360, Sprint Board"
                  className="w-full h-9 px-3 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-heading mb-1.5">
                  Description <span className="text-faint font-normal">(optional)</span>
                </label>
                <textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Brief description of what this site shows..."
                  rows={2}
                  className="w-full px-3 py-2 rounded-lg bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors resize-none"
                />
              </div>
            </div>
          )}

          {/* ── AI Tab: Prompt Step ── */}
          {activeCreateTab === 'ai' && aiStep === 'prompt' && (
            <div className="flex flex-col items-center px-6 py-8">
              <Sparkles className="w-8 h-8 text-accent mb-3" />
              <p className="text-sm text-muted mb-6">Describe the dashboard you want and AI will build it for you.</p>

              {aiError && (
                <div className="w-full mb-4 flex items-start gap-2 px-3 py-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                  <span>{aiError}</span>
                </div>
              )}

              <div className="w-full space-y-4">
                <textarea
                  ref={aiTextareaRef}
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  onKeyDown={(e) => {
                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter' && aiPrompt.trim() && gleanToken) {
                      e.preventDefault();
                      e.stopPropagation();
                      handleGenerate();
                    }
                  }}
                  rows={4}
                  className="w-full px-4 py-3 rounded-xl bg-surface-tertiary border border-border text-sm text-heading placeholder:text-faint resize-none focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
                  placeholder="Describe the dashboard you want to build..."
                />

                <div className="flex flex-wrap gap-1.5">
                  {EXAMPLE_PROMPTS.map((ex) => (
                    <button
                      key={ex}
                      onClick={() => setAiPrompt(ex)}
                      className="px-3 py-1.5 rounded-full text-xs text-muted bg-surface-tertiary border border-border-subtle hover:border-accent/30 hover:text-heading transition-colors cursor-pointer"
                    >
                      {ex}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-3">
                  <label className="text-xs font-medium text-heading whitespace-nowrap">Number of tiles</label>
                  <div className="flex items-center gap-1.5 flex-1">
                    <button
                      onClick={() => setTileCount('auto')}
                      className={`h-7 px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer shrink-0 ${
                        tileCount === 'auto'
                          ? 'bg-accent text-white'
                          : 'bg-surface-tertiary text-muted border border-border-subtle hover:border-accent/30'
                      }`}
                    >
                      Auto
                    </button>
                    <div className="relative flex-1 flex items-center h-7">
                      <input
                        type="range"
                        min={1}
                        max={20}
                        value={typeof tileCount === 'number' ? tileCount : 10}
                        onChange={(e) => setTileCount(parseInt(e.target.value))}
                        onClick={() => { if (tileCount === 'auto') setTileCount(10); }}
                        className={`w-full h-1.5 accent-accent ${
                          tileCount === 'auto'
                            ? 'opacity-30 cursor-pointer [&::-webkit-slider-thumb]:opacity-0 [&::-moz-range-thumb]:opacity-0'
                            : 'cursor-pointer'
                        }`}
                      />
                    </div>
                    <span className="text-xs text-muted w-5 text-right tabular-nums shrink-0">
                      {typeof tileCount === 'number' ? tileCount : ''}
                    </span>
                  </div>
                </div>

                <button
                  onClick={handleGenerate}
                  disabled={!aiPrompt.trim() || !gleanToken}
                  className="w-full h-11 rounded-xl bg-accent text-white text-sm font-semibold hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer flex items-center justify-center gap-2"
                >
                  <Sparkles className="w-4 h-4" />
                  Generate Site
                  <span className="text-xs opacity-70 ml-1">{getModifierKey()}+Enter</span>
                </button>
              </div>
            </div>
          )}

          {/* ── AI Tab: Generating Step ── */}
          {activeCreateTab === 'ai' && aiStep === 'generating' && (
            <GeneratingState />
          )}

          {/* ── AI Tab: Preview Step ── */}
          {activeCreateTab === 'ai' && aiStep === 'preview' && plan && (
            <div className="px-5 py-4 space-y-4">
              <SitePlanPreview plan={plan} onPlanChange={setPlan} />

              {/* Prompt refinement */}
              <div className="space-y-2 pt-1">
                <label className="block text-[11px] font-medium text-muted">Refine your prompt to generate a new preview</label>
                <textarea
                  value={aiPrompt}
                  onChange={(e) => setAiPrompt(e.target.value)}
                  rows={2}
                  className="w-full px-3 py-2 rounded-lg bg-surface-tertiary border border-border text-xs text-heading placeholder:text-faint resize-none focus:outline-none focus:ring-2 focus:ring-accent/20 focus:border-accent transition-colors"
                  placeholder="Adjust your dashboard description..."
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {activeCreateTab === 'manual' && (
          <div className="flex items-center justify-between px-5 py-3.5 border-t border-border-subtle bg-surface-secondary/50 shrink-0">
            <p className="text-[11px] text-faint hidden sm:block">
              {getModifierKey()}+Enter to create
            </p>
            <div className="flex items-center gap-2 ml-auto">
              <button
                onClick={onClose}
                className="h-9 px-4 rounded-lg text-sm text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={() => onCreate(name, description)}
                disabled={!name.trim()}
                className="h-9 px-5 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                Create Site
              </button>
            </div>
          </div>
        )}

        {activeCreateTab === 'ai' && aiStep === 'preview' && plan && (
          <div className="flex items-center justify-between px-5 py-3.5 border-t border-border-subtle bg-surface-secondary/50 shrink-0">
            <p className="text-[11px] text-faint hidden sm:block">
              {plan.elements.length} element{plan.elements.length !== 1 ? 's' : ''} &middot; {getModifierKey()}+Enter to create
            </p>
            <div className="flex items-center gap-2 ml-auto">
              <button
                onClick={() => { setAiStep('prompt'); setPlan(null); setAiError(null); }}
                className="h-9 px-4 rounded-lg text-xs font-medium text-muted hover:text-heading hover:bg-surface-tertiary transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                Start Over
              </button>
              <button
                onClick={handleGenerate}
                disabled={!aiPrompt.trim() || !gleanToken}
                className="h-9 px-4 rounded-lg text-xs font-medium text-muted hover:text-heading border border-border-subtle hover:bg-surface-tertiary transition-colors cursor-pointer flex items-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Regenerate
              </button>
              <button
                onClick={handleAICreate}
                disabled={plan.elements.length === 0}
                className="flex items-center gap-1.5 h-9 px-5 rounded-lg bg-accent text-white text-sm font-medium hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Create Site
              </button>
            </div>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

