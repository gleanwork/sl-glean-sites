/**
 * Config API client — wraps /api/config/* endpoints.
 * Used by the Admin Config tab and the isAdmin check.
 */

import { apiFetch } from "./client";

export interface AppConfig {
  agents?: Record<string, string>;
  auth?: {
    adminEmails: string[];
  };
}

export interface AdminCheckResult {
  isAdmin: boolean;
  email: string;
}

export async function fetchConfig(): Promise<AppConfig> {
  return apiFetch<AppConfig>("/api/config");
}

export async function checkIsAdmin(): Promise<AdminCheckResult> {
  return apiFetch<AdminCheckResult>("/api/config/admin-check");
}

export async function updateConfig(
  section: string,
  data: Record<string, unknown>,
): Promise<{ success: boolean; section: string }> {
  return apiFetch("/api/config", {
    method: "PUT",
    body: JSON.stringify({ section, data }),
  });
}
