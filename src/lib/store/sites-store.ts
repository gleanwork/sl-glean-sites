import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { Site, ElementResult } from '@/lib/types/site';
import { generateId } from '@/lib/utils/id';
import { isApiAvailable } from '@/lib/api/client';
import * as sitesApi from '@/lib/api/sites-api';
import { notifyApiError as notifyError } from './notify-api-error';

// Sites whose API creation is still in flight — skip updateSite API calls for these.
const pendingCreation = new Set<string>();

// Local ID → server-assigned siteId, populated once createSite resolves.
const localToApiId = new Map<string, string>();

/** Clear all sync state and persisted data. Call on sign-out to prevent cross-session leaks. */
export function resetSyncState(): void {
  pendingCreation.clear();
  localToApiId.clear();
  useSitesStore.setState({ sites: [], hydrated: false });
  useSitesStore.persist.clearStorage();
}

function resolveApiId(localId: string): string {
  // Check persisted apiId on the site (survives page refresh)
  const site = useSitesStore.getState().sites.find((s) => s.id === localId);
  if (site?.apiId) return site.apiId;
  // Fall back to in-memory map (for current-session creates before persist completes)
  return localToApiId.get(localId) || localId;
}

/** Resolve the API-facing ID for a site. Use this for all direct sitesApi calls outside the store. */
export function getApiId(localId: string): string {
  return resolveApiId(localId);
}

/**
 * Merge an API-fetched site with local-only fields from an existing cached site.
 * Preserves: sharedWith, lastRunVariables, lastActiveRunId, lastActiveRunName,
 * lastRunAt (local takes precedence), and per-element lastResult/lastRunAt.
 *
 * Callers are responsible for setting `id` and `apiId` on the incoming site
 * before calling this — those vary by call-site.
 */
function mergeWithLocalFields(incoming: Site, existing: Site | undefined): Site {
  if (!existing) return incoming;
  return {
    ...incoming,
    sharedWith: existing.sharedWith,
    lastRunVariables: existing.lastRunVariables,
    lastActiveRunId: existing.lastActiveRunId,
    lastActiveRunName: existing.lastActiveRunName,
    lastRunAt: existing.lastRunAt ?? incoming.lastRunAt,
    elements: incoming.elements.map((el) => {
      const localEl = existing.elements.find((e) => e.id === el.id);
      if (!localEl?.lastResult) return el;
      return { ...el, lastResult: localEl.lastResult, lastRunAt: localEl.lastRunAt };
    }),
  };
}

/** Returns true if the update contains fields that should be synced to the API.
 *  Local-only fields (sharedWith, visibility, UI state) are excluded. */
function hasApiFields(updates: Partial<Site>): boolean {
  return (
    updates.name !== undefined ||
    updates.description !== undefined ||
    updates.elements !== undefined ||
    updates.layout !== undefined ||
    updates.variables !== undefined ||
    updates.publishedRuns !== undefined ||
    updates.publishedSnapshot !== undefined
  );
}

/**
 * Persist a locally-created site to the API in the background.
 * Handles pending-creation tracking and local→API ID mapping.
 */
function persistSiteToApi(
  localId: string,
  site: Site,
  set: (fn: (state: SitesState) => Partial<SitesState>) => void,
  actionLabel: string,
): void {
  if (!isApiAvailable()) return;
  pendingCreation.add(localId);
  sitesApi
    .createSite({
      name: site.name,
      description: site.description,
      elements: site.elements,
      layout: site.layout,
      variables: site.variables,
    })
    .then((apiSite) => {
      pendingCreation.delete(localId);
      localToApiId.set(localId, apiSite.id);
      // Merge only server-assigned fields — preserve any local edits made while the request was in flight
      set((state) => ({
        sites: state.sites.map((s) =>
          s.id === localId
            ? { ...s, apiId: apiSite.id, createdAt: apiSite.createdAt, updatedAt: apiSite.updatedAt, authorId: apiSite.authorId, authorName: apiSite.authorName }
            : s,
        ),
      }));
    })
    .catch((err) => {
      pendingCreation.delete(localId);
      notifyError(actionLabel, err);
    });
}

/**
 * Sites store — site catalog with dual-mode persistence.
 *
 * Zustand `persist` middleware keeps localStorage as an instant-startup cache.
 * When the API is available (production, or dev with DynamoDB), mutations also
 * call the API. On init, the store fetches from the API and replaces the
 * localStorage cache with fresh data.
 *
 * Optimistic updates: local state updates immediately, API call happens in
 * background. If the API call fails, the state is already updated locally
 * (localStorage catches the change via persist). This means the user never
 * waits for the network, and dev mode without DynamoDB still works.
 */

interface SitesState {
  sites: Site[];
  /** True after the first API hydration completes */
  hydrated: boolean;

  // ── Lifecycle ─────────────────────────────────────────────────────────
  /** Fetch sites from API and replace local cache. Call once on app init. */
  hydrateFromApi: () => Promise<void>;

  // ── CRUD ──────────────────────────────────────────────────────────────
  addSite: (site: Site) => void;
  updateSite: (id: string, updates: Partial<Site>) => void;
  deleteSite: (id: string) => void;
  getSite: (id: string) => Site | undefined;
  duplicateSite: (id: string, name?: string) => void;

  // ── Element results (in-memory only, never sent to API) ───────────────
  updateElementResult: (siteId: string, elementId: string, lastResult: ElementResult) => void;
  clearElementResult: (siteId: string, elementId: string) => void;
  clearAllElementResults: (siteId: string) => void;

  // ── Non-owned site refresh (stale-while-revalidate with merge) ────────
  refreshNonOwnedSite: (localId: string) => Promise<void>;

  // ── Upsert from API response (used by API callbacks) ──────────────────
  _upsertSite: (site: Site) => void;
}

export const useSitesStore = create<SitesState>()(
  persist(
    (set, get) => ({
      sites: [],
      hydrated: false,

      hydrateFromApi: async () => {
        if (!isApiAvailable()) {
          set({ hydrated: true });
          return;
        }
        try {
          const { sites: apiSites } = await sitesApi.fetchCreatedSites();
          set((state) => {
            // Build lookup maps: by direct id match AND by apiId match
            const localById = new Map(state.sites.map((s) => [s.id, s]));
            const localByApiId = new Map(
              state.sites.filter((s) => s.apiId).map((s) => [s.apiId!, s]),
            );

            // Build element-fingerprint map for fallback matching (handles sites
            // created before the apiId field existed). Element IDs are locally-generated
            // UUIDs that survive the round-trip through the API, so they uniquely identify
            // a site across the local/API boundary.
            const localByElementFingerprint = new Map<string, Site>();
            for (const s of state.sites) {
              if (s.elements.length > 0) {
                const fp = s.elements.map((e) => e.id).sort().join(',');
                localByElementFingerprint.set(fp, s);
              }
            }

            const apiIds = new Set(apiSites.map((s) => s.id));
            const matchedLocalIds = new Set<string>();

            function mergeApiSite(apiSite: Site, local: Site | undefined) {
              if (local) matchedLocalIds.add(local.id);
              const localId = local?.id ?? apiSite.id;
              return mergeWithLocalFields(
                { ...apiSite, id: localId, apiId: apiSite.id },
                local,
              );
            }

            const merged = apiSites.map((apiSite) => {
              // Primary: match by direct id, then by persisted apiId
              let local = localById.get(apiSite.id) || localByApiId.get(apiSite.id);

              // Fallback: match by element fingerprint (for pre-apiId sites).
              // Skip for copies (forkedFrom set) — they share element IDs with
              // the original and would incorrectly merge with cached templates.
              if (!local && apiSite.elements.length > 0 && !apiSite.forkedFrom) {
                const fp = apiSite.elements.map((e) => e.id).sort().join(',');
                local = localByElementFingerprint.get(fp);
              }

              return mergeApiSite(apiSite, local);
            });

            // Keep local-only sites (not yet synced to API) so they aren't lost
            const localOnly = state.sites.filter(
              (s) => !apiIds.has(s.id) && !matchedLocalIds.has(s.id),
            );
            return { sites: [...merged, ...localOnly], hydrated: true };
          });
        } catch (err) {
          notifyError('load sites', err);
          set({ hydrated: true });
        }
      },

      addSite: (site) => {
        set((state) => ({ sites: [...state.sites, site] }));
        persistSiteToApi(site.id, site, set, 'create site');
      },

      updateSite: (id, updates) => {
        set((state) => ({
          sites: state.sites.map((s) =>
            s.id === id ? { ...s, ...updates, updatedAt: new Date().toISOString() } : s,
          ),
        }));

        if (isApiAvailable() && !pendingCreation.has(id) && hasApiFields(updates)) {
          const apiId = resolveApiId(id);
          sitesApi
            .updateSite(apiId, updates)
            .catch((err) => notifyError('save site changes', err));
        }
      },

      deleteSite: (id) => {
        const apiId = isApiAvailable() ? resolveApiId(id) : null;

        set((state) => ({ sites: state.sites.filter((s) => s.id !== id) }));
        pendingCreation.delete(id);
        localToApiId.delete(id);

        if (apiId) {
          sitesApi
            .deleteSite(apiId)
            .catch((err) => notifyError('delete site', err));
        }
      },

      getSite: (id) => {
        const sites = get().sites;
        return sites.find((s) => s.id === id) || sites.find((s) => s.apiId === id);
      },

      duplicateSite: (id, name) => {
        if (isApiAvailable()) {
          sitesApi
            .duplicateSite(id, name)
            .then((copy) => {
              set((state) => ({ sites: [...state.sites, copy] }));
            })
            .catch((err) => notifyError('duplicate site', err));
        } else {
          const original = get().sites.find((s) => s.id === id);
          if (!original) return;
          const now = new Date().toISOString();
          const copy: Site = {
            ...original,
            id: generateId(),
            name: name || `Copy of ${original.name}`,
            visibility: 'private',
            forkedFrom: original.forkedFrom || original.id,
            createdAt: now,
            updatedAt: now,
            totalRuns: 0,
            totalViews: 0,
          };
          set((state) => ({ sites: [...state.sites, copy] }));
        }
      },

      // ── Element results ──────────────────────────────────────────────────

      updateElementResult: (siteId, elementId, lastResult) => {
        set((state) => ({
          sites: state.sites.map((s) =>
            s.id === siteId
              ? {
                  ...s,
                  elements: s.elements.map((e) =>
                    e.id === elementId
                      ? { ...e, lastResult, lastRunAt: new Date().toISOString() }
                      : e,
                  ),
                }
              : s,
          ),
        }));
      },

      clearElementResult: (siteId, elementId) =>
        set((state) => ({
          sites: state.sites.map((s) =>
            s.id === siteId
              ? {
                  ...s,
                  elements: s.elements.map((e) =>
                    e.id === elementId
                      ? { ...e, lastResult: undefined, lastRunAt: undefined }
                      : e,
                  ),
                }
              : s,
          ),
        })),

      clearAllElementResults: (siteId) =>
        set((state) => ({
          sites: state.sites.map((s) =>
            s.id === siteId
              ? {
                  ...s,
                  elements: s.elements.map((e) => ({
                    ...e,
                    lastResult: undefined,
                    lastRunAt: undefined,
                  })),
                }
              : s,
          ),
        })),

      refreshNonOwnedSite: async (localId) => {
        const apiSite = await sitesApi.fetchSite(localId);
        set((state) => {
          const existing = state.sites.find((s) => s.id === localId);
          const base = { ...apiSite, id: localId, apiId: apiSite.id !== localId ? apiSite.id : undefined };
          const merged = mergeWithLocalFields(base, existing);
          if (existing) {
            return { sites: state.sites.map((s) => (s.id === localId ? merged : s)) };
          }
          return { sites: [...state.sites, merged] };
        });
      },

      _upsertSite: (incoming) =>
        set((state) => {
          const existing = state.sites.find((s) => s.id === incoming.id);
          if (!existing) return { sites: [...state.sites, incoming] };
          const merged = mergeWithLocalFields(incoming, existing);
          return { sites: state.sites.map((s) => (s.id === incoming.id ? merged : s)) };
        }),
    }),
    {
      name: 'glean-sites-data',
      version: 3,
      partialize: (state) => ({
        sites: state.sites,
      }),
      migrate: (persisted: unknown, version: number) => {
        const state = persisted as Record<string, unknown>;
        if (version < 3) {
          interface V2Site {
            published?: boolean;
            author?: { id?: string; name?: string };
            [key: string]: unknown;
          }
          const sites = (state.sites as V2Site[] | undefined) || [];
          const migrated = sites.map((s) => ({
            ...s,
            visibility: s.published ? 'published' : 'private',
            authorId: s.author?.id ?? 'local',
            authorName: s.author?.name ?? 'Me',
          }));
          return { sites: migrated };
        }
        return state;
      },
    },
  ),
);
