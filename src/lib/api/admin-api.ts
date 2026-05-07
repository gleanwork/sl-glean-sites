/**
 * Admin API client — wraps /api/admin/* endpoints.
 * All endpoints require the caller's email to be in the server-side admin
 * whitelist managed through the Config table / Admin Config UI.
 */

import { apiFetch } from "./client";

// ─── Dashboard ───────────────────────────────────────────────────────────────

export interface DashboardMetrics {
  period: { days: number; start: string; end: string };
  totalSites: number;
  totalRuns: number;
  totalViews: number;
  activeUsers: number;
  newSites: number;
  shares: number;
  publishes: number;
  daily: Array<{
    date: string;
    runs: number;
    views: number;
    activeUsers: number;
    newSites: number;
    shares: number;
    publishes: number;
  }>;
}

export async function fetchDashboard(days = 30): Promise<DashboardMetrics> {
  return apiFetch<DashboardMetrics>(`/api/admin/dashboard?days=${days}`);
}

// ─── Sites list ──────────────────────────────────────────────────────────────

export interface AdminSite {
  siteId: string;
  name: string;
  authorId: string;
  authorName: string;
  visibility: "private" | "shared" | "published";
  totalRuns: number;
  totalViews: number;
  createdAt: string;
  updatedAt: string;
  lastRunAt?: string;
}

export async function fetchAllSites(
  cursor?: string,
): Promise<{ sites: AdminSite[]; cursor: string | null }> {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  return apiFetch(`/api/admin/sites${qs ? `?${qs}` : ""}`);
}

// ─── Users list ──────────────────────────────────────────────────────────────

export interface AdminUser {
  userId: string;
  userName: string;
  email: string;
  totalRuns: number;
  sitesCreated: number;
  firstSeen: string;
  lastActive: string;
}

export async function fetchAllUsers(
  cursor?: string,
): Promise<{ users: AdminUser[]; cursor: string | null }> {
  const params = new URLSearchParams();
  if (cursor) params.set("cursor", cursor);
  const qs = params.toString();
  return apiFetch(`/api/admin/users${qs ? `?${qs}` : ""}`);
}

// ─── Activity drill-downs ────────────────────────────────────────────────────

export interface ActivityEvent {
  eventType: string;
  timestamp: string;
  userId: string;
  userName: string;
  siteId: string;
  siteName: string;
  metadata?: Record<string, unknown>;
}

export async function fetchSiteActivity(
  siteId: string,
  days = 30,
): Promise<{ events: ActivityEvent[]; dailyRuns: Array<{ date: string; count: number }> }> {
  return apiFetch(`/api/admin/sites/${siteId}/activity?days=${days}`);
}

export async function fetchUserActivity(
  userId: string,
  days = 30,
): Promise<{ events: ActivityEvent[]; dailyRuns: Array<{ date: string; count: number }> }> {
  return apiFetch(`/api/admin/users/${userId}/activity?days=${days}`);
}

// ─── Raw events stream ───────────────────────────────────────────────────────

export async function fetchEvents(params: {
  eventType?: string;
  siteId?: string;
  userId?: string;
  limit?: number;
  cursor?: string;
}): Promise<{ events: ActivityEvent[]; cursor: string | null }> {
  const qs = new URLSearchParams();
  if (params.eventType) qs.set("type", params.eventType);
  if (params.siteId) qs.set("siteId", params.siteId);
  if (params.userId) qs.set("userId", params.userId);
  if (params.limit) qs.set("limit", String(params.limit));
  if (params.cursor) qs.set("cursor", params.cursor);
  const q = qs.toString();
  return apiFetch(`/api/admin/events${q ? `?${q}` : ""}`);
}
