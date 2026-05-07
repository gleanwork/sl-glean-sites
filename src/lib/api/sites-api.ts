/**
 * Sites API client — wraps /api/sites/* endpoints.
 * Maps between the API wire format (siteId, authorId, authorName) and
 * the frontend Site type (id, authorId, authorName).
 */

import { apiFetch } from "./client";
import type { Site } from "@/lib/types/site";

// ─── Wire format → frontend mapping ─────────────────────────────────────────

interface ApiSite {
  siteId: string;
  name: string;
  description?: string;
  visibility: "private" | "shared" | "published";
  elements: unknown[];
  layout: unknown[];
  variables: unknown[];
  authorId: string;
  authorName: string;
  forkedFrom?: string;
  isTemplate?: boolean;
  publishedRuns?: unknown[];
  publishedSnapshot?: unknown;
  createdAt: string;
  updatedAt: string;
  totalRuns?: number;
  totalViews?: number;
  lastRunAt?: string;
  lastRunBy?: string;
}

function fromApi(api: ApiSite): Site {
  return {
    ...api,
    id: api.siteId,
    elements: api.elements as Site["elements"],
    layout: api.layout as Site["layout"],
    variables: api.variables as Site["variables"],
    publishedRuns: api.publishedRuns as Site["publishedRuns"],
    publishedSnapshot: api.publishedSnapshot as Site["publishedSnapshot"],
  };
}

function toApiCreate(site: {
  name: string;
  description?: string;
  elements?: unknown[];
  layout?: unknown[];
  variables?: unknown[];
}) {
  return {
    name: site.name,
    description: site.description,
    elements: site.elements,
    layout: site.layout,
    variables: site.variables,
  };
}

function toApiUpdate(updates: Partial<Site>) {
  const body: Record<string, unknown> = {};
  if (updates.name !== undefined) body.name = updates.name;
  if (updates.description !== undefined) body.description = updates.description;
  if (updates.elements !== undefined) body.elements = updates.elements;
  if (updates.layout !== undefined) body.layout = updates.layout;
  if (updates.variables !== undefined) body.variables = updates.variables;
  if (updates.publishedRuns !== undefined) body.publishedRuns = updates.publishedRuns;
  if (updates.publishedSnapshot !== undefined) body.publishedSnapshot = updates.publishedSnapshot;
  return body;
}

// ─── API functions ───────────────────────────────────────────────────────────

export async function fetchPublishedSites(cursor?: string): Promise<{ sites: Site[]; cursor: string | null }> {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  const data = await apiFetch<{ sites: ApiSite[]; cursor: string | null }>(
    `/api/sites${qs ? `?${qs}` : ""}`,
  );
  return { sites: data.sites.map(fromApi), cursor: data.cursor };
}

export async function fetchSite(id: string): Promise<Site> {
  const data = await apiFetch<ApiSite>(`/api/sites/${id}`);
  return fromApi(data);
}

export async function createSite(input: {
  name: string;
  description?: string;
  elements?: unknown[];
  layout?: unknown[];
  variables?: unknown[];
}): Promise<Site> {
  const data = await apiFetch<ApiSite>("/api/sites", {
    method: "POST",
    body: JSON.stringify(toApiCreate(input)),
  });
  return fromApi(data);
}

export async function updateSite(id: string, updates: Partial<Site>): Promise<Site> {
  const data = await apiFetch<ApiSite>(`/api/sites/${id}`, {
    method: "PUT",
    body: JSON.stringify(toApiUpdate(updates)),
  });
  return fromApi(data);
}

export async function deleteSite(id: string): Promise<void> {
  await apiFetch(`/api/sites/${id}`, { method: "DELETE" });
}

export async function fetchTemplateSites(): Promise<{ sites: Site[] }> {
  const data = await apiFetch<{ sites: ApiSite[] }>("/api/sites/templates");
  return { sites: data.sites.map(fromApi) };
}

export async function duplicateSite(id: string, name?: string): Promise<Site> {
  const data = await apiFetch<ApiSite>(`/api/sites/${id}/duplicate`, {
    method: "POST",
    body: name ? JSON.stringify({ name }) : undefined,
  });
  return fromApi(data);
}

export async function setVisibility(
  id: string,
  visibility: "private" | "shared" | "published",
): Promise<Site> {
  const data = await apiFetch<ApiSite>(`/api/sites/${id}/visibility`, {
    method: "PUT",
    body: JSON.stringify({ visibility }),
  });
  return fromApi(data);
}

export async function fetchCreatedSites(cursor?: string): Promise<{ sites: Site[]; cursor: string | null }> {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  const data = await apiFetch<{ sites: ApiSite[]; cursor: string | null }>(
    `/api/me/created${qs ? `?${qs}` : ""}`,
  );
  return { sites: data.sites.map(fromApi), cursor: data.cursor };
}

// ─── Sharing ─────────────────────────────────────────────────────────────────

export interface ShareRecord {
  userId: string;
  userName: string;
  sharedAt: string;
}

export async function shareSite(
  siteId: string,
  userId: string,
  userName: string,
): Promise<void> {
  await apiFetch(`/api/sites/${siteId}/share`, {
    method: "POST",
    body: JSON.stringify({ userId, userName }),
  });
}

export async function fetchSiteShares(siteId: string): Promise<ShareRecord[]> {
  const data = await apiFetch<{ shares: ShareRecord[] }>(
    `/api/sites/${siteId}/share`,
  );
  return data.shares;
}

export async function revokeShare(
  siteId: string,
  userId: string,
): Promise<void> {
  await apiFetch(`/api/sites/${siteId}/share/${userId}`, {
    method: "DELETE",
  });
}
