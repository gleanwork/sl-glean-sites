/**
 * User Data API client — wraps /api/me/* endpoints.
 * Subscriptions, shares, and saved runs.
 */

import { apiFetch } from "./client";
import type { SavedRun } from "@/lib/types/site";

// ─── Saved Runs ──────────────────────────────────────────────────────────────

interface ApiRun {
  runId: string;
  siteId: string;
  name: string;
  values: Record<string, string>;
  createdAt: string;
  lastUsedAt: string;
}

function runFromApi(api: ApiRun): SavedRun {
  return {
    id: api.runId,
    name: api.name,
    values: api.values,
    createdAt: api.createdAt,
    lastUsedAt: api.lastUsedAt,
  };
}

export async function fetchSavedRuns(siteId: string): Promise<SavedRun[]> {
  const data = await apiFetch<{ runs: ApiRun[] }>(
    `/api/me/sites/${siteId}/runs`,
  );
  return data.runs.map(runFromApi);
}

export async function saveRun(
  siteId: string,
  runId: string,
  run: { name: string; values: Record<string, string> },
): Promise<SavedRun> {
  const data = await apiFetch<ApiRun>(
    `/api/me/sites/${siteId}/runs/${runId}`,
    {
      method: "PUT",
      body: JSON.stringify(run),
    },
  );
  return runFromApi(data);
}

export async function deleteRun(siteId: string, runId: string): Promise<void> {
  await apiFetch(`/api/me/sites/${siteId}/runs/${runId}`, {
    method: "DELETE",
  });
}

// ─── Subscriptions (internally stored as BOOKMARK# in DynamoDB) ──────────────

export interface SubscriptionSiteInfo {
  name: string;
  authorName: string;
  description?: string;
  elements?: Array<{ id: string; instruction?: string }>;
  layout?: unknown[];
  variables?: unknown[];
  publishedRuns?: Array<{ id: string; name: string; values: Record<string, string>; publishedAt: string }>;
  publishedSnapshot?: {
    name: string;
    description?: string;
    elements: unknown[];
    layout: unknown[];
    variables: unknown[];
    publishedRuns?: Array<{ id: string; name: string; values: Record<string, string>; publishedAt: string }>;
    publishedAt: string;
  };
  visibility?: 'private' | 'shared' | 'published';
  isTemplate?: boolean;
}

export interface SubscriptionInfo {
  siteId: string;
  addedAt: string;
  site?: SubscriptionSiteInfo;
}

export async function fetchSubscriptions(): Promise<SubscriptionInfo[]> {
  const data = await apiFetch<{ bookmarks: SubscriptionInfo[] }>("/api/me/bookmarks");
  return data.bookmarks;
}

export async function addSubscription(siteId: string): Promise<void> {
  await apiFetch(`/api/me/bookmarks/${siteId}`, { method: "PUT" });
}

export async function removeSubscription(siteId: string): Promise<void> {
  await apiFetch(`/api/me/bookmarks/${siteId}`, { method: "DELETE" });
}

// ─── Shares ──────────────────────────────────────────────────────────────────

export interface ShareInfo {
  siteId: string;
  sharedBy: string;
  sharedByName: string;
  sharedAt: string;
  site?: SubscriptionSiteInfo;
}

export async function fetchShares(): Promise<ShareInfo[]> {
  const data = await apiFetch<{ shares: ShareInfo[] }>("/api/me/shares");
  return data.shares;
}

export async function dismissShare(siteId: string): Promise<void> {
  await apiFetch(`/api/me/shares/${siteId}`, { method: "DELETE" });
}
