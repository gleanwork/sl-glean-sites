/**
 * Glean credential storage (localStorage).
 * Used by TokenGate and AuthContext in dev mode for manual token entry.
 */

const TOKEN_KEY = "glean_mcp_token";
const INSTANCE_KEY = "glean_instance";

export function getGleanToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setGleanToken(token: string): void {
  localStorage.setItem(TOKEN_KEY, token);
}

export function clearGleanToken(): void {
  localStorage.removeItem(TOKEN_KEY);
}

export function getGleanInstance(): string | null {
  return localStorage.getItem(INSTANCE_KEY);
}

export function setGleanInstance(instance: string): void {
  localStorage.setItem(INSTANCE_KEY, instance);
}

export function clearGleanInstance(): void {
  localStorage.removeItem(INSTANCE_KEY);
}
