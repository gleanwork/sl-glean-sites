import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SavedRun } from '@/lib/types/site';
import { isApiAvailable } from '@/lib/api/client';
import * as userApi from '@/lib/api/user-api';
import { notifyApiError as notifyError } from './notify-api-error';

/** Clear all persisted user data. Call on sign-out to prevent cross-session leaks. */
export function resetUserState(): void {
  useUserStore.setState({ runsBySite: {}, runsLoaded: {} });
  useUserStore.persist.clearStorage();
}

/**
 * User store — per-user data: saved runs, bookmarks.
 *
 * Same dual-mode pattern as sites-store: Zustand persist for localStorage
 * cache, API calls for production. Saved runs are now per-user and per-site,
 * fetched from /api/me/sites/:siteId/runs.
 */

interface UserState {
  /** Saved runs keyed by siteId */
  runsBySite: Record<string, SavedRun[]>;
  /** Tracks which sites have had their runs loaded */
  runsLoaded: Record<string, boolean>;

  // ── Runs ──────────────────────────────────────────────────────────────
  loadRuns: (siteId: string) => Promise<void>;
  getRuns: (siteId: string) => SavedRun[];
  addRun: (siteId: string, run: SavedRun) => void;
  updateRun: (siteId: string, runId: string, updates: { name?: string; values?: Record<string, string> }) => void;
  deleteRun: (siteId: string, runId: string) => void;
  deleteAllRuns: (siteId: string) => void;
  updateRunLastUsed: (siteId: string, runId: string) => void;
}

export const useUserStore = create<UserState>()(
  persist(
    (set, get) => ({
      runsBySite: {},
      runsLoaded: {},

      loadRuns: async (siteId) => {
        if (get().runsLoaded[siteId]) return;

        if (isApiAvailable()) {
          try {
            const apiRuns = await userApi.fetchSavedRuns(siteId);
            set((state) => {
              const localRuns = state.runsBySite[siteId] ?? [];
              const apiRunIds = new Set(apiRuns.map((r) => r.id));
              // Keep locally-added runs whose API save may still be in flight
              const localOnly = localRuns.filter((r) => !apiRunIds.has(r.id));
              return {
                runsBySite: { ...state.runsBySite, [siteId]: [...apiRuns, ...localOnly] },
                runsLoaded: { ...state.runsLoaded, [siteId]: true },
              };
            });
            return;
          } catch (err) {
            notifyError('load saved runs', err);
          }
        }

        // Mark as loaded even on failure (use whatever's in localStorage)
        set((state) => ({
          runsLoaded: { ...state.runsLoaded, [siteId]: true },
        }));
      },

      getRuns: (siteId) => get().runsBySite[siteId] ?? [],

      addRun: (siteId, run) => {
        set((state) => ({
          runsBySite: {
            ...state.runsBySite,
            [siteId]: [...(state.runsBySite[siteId] ?? []), run],
          },
        }));

        if (isApiAvailable()) {
          userApi
            .saveRun(siteId, run.id, { name: run.name, values: run.values })
            .catch((err) => notifyError('save run', err));
        }
      },

      updateRun: (siteId, runId, updates) => {
        set((state) => ({
          runsBySite: {
            ...state.runsBySite,
            [siteId]: (state.runsBySite[siteId] ?? []).map((r) =>
              r.id === runId ? { ...r, ...updates, lastUsedAt: new Date().toISOString() } : r,
            ),
          },
        }));

        if (isApiAvailable()) {
          const run = get().runsBySite[siteId]?.find((r) => r.id === runId);
          if (run) {
            userApi
              .saveRun(siteId, runId, { name: run.name, values: run.values })
              .catch((err) => notifyError('update run', err));
          }
        }
      },

      deleteRun: (siteId, runId) => {
        set((state) => ({
          runsBySite: {
            ...state.runsBySite,
            [siteId]: (state.runsBySite[siteId] ?? []).filter((r) => r.id !== runId),
          },
        }));

        if (isApiAvailable()) {
          userApi
            .deleteRun(siteId, runId)
            .catch((err) => notifyError('delete run', err));
        }
      },

      deleteAllRuns: (siteId) => {
        const runs = get().runsBySite[siteId] ?? [];
        set((state) => ({
          runsBySite: { ...state.runsBySite, [siteId]: [] },
        }));

        if (isApiAvailable()) {
          // Delete each run individually (no bulk-delete endpoint)
          for (const run of runs) {
            userApi.deleteRun(siteId, run.id).catch(() => {});
          }
        }
      },

      updateRunLastUsed: (siteId, runId) => {
        const now = new Date().toISOString();
        set((state) => ({
          runsBySite: {
            ...state.runsBySite,
            [siteId]: (state.runsBySite[siteId] ?? []).map((r) =>
              r.id === runId ? { ...r, lastUsedAt: now } : r,
            ),
          },
        }));

        if (isApiAvailable()) {
          const run = get().runsBySite[siteId]?.find((r) => r.id === runId);
          if (run) {
            userApi
              .saveRun(siteId, runId, { name: run.name, values: run.values })
              .catch(() => {});
          }
        }
      },
    }),
    {
      name: 'glean-sites-user',
      version: 1,
      partialize: (state) => ({
        runsBySite: state.runsBySite,
      }),
    },
  ),
);
