/**
 * Glean OAuth2 PKCE flow — "Sign in with Glean".
 *
 * Token exchange goes through our server-side proxy (/api/oauth/token)
 * which injects the client_secret for the confidential static client.
 *
 * Refresh tokens are used for silent renewal — no redirect required.
 */

import { gleanOAuthConfig } from "./auth-config";
import { GLEAN_CALLBACK_PATH } from "@/lib/constants";

// --- PKCE Helpers ---

function generateRandomString(length: number): string {
  const array = new Uint8Array(length);
  crypto.getRandomValues(array);
  return Array.from(array, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function sha256(plain: string): Promise<ArrayBuffer> {
  const encoder = new TextEncoder();
  return crypto.subtle.digest("SHA-256", encoder.encode(plain));
}

function base64UrlEncode(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

async function generatePkce(): Promise<{
  codeVerifier: string;
  codeChallenge: string;
}> {
  const codeVerifier = generateRandomString(64);
  const hash = await sha256(codeVerifier);
  const codeChallenge = base64UrlEncode(hash);
  return { codeVerifier, codeChallenge };
}

// --- Storage ---

const STORAGE_KEYS = {
  codeVerifier: "glean_oauth_code_verifier",
  state: "glean_oauth_state",
  token: "glean_oauth_token",
  tokenExpiry: "glean_oauth_token_expiry",
  tokenIssuedAt: "glean_oauth_token_issued_at",
  refreshToken: "glean_oauth_refresh_token",
} as const;

const SESSION_KEYS = {
  returnUrl: "glean_oauth_return_url",
  refreshAttempted: "glean_oauth_refresh_attempted",
} as const;

const PROACTIVE_REFRESH_RATIO = 0.8;
const MIDLIFE_RATIO = 0.5;

// Refresh token backoff
const MIN_REFRESH_INTERVAL_MS = 5_000;
const MAX_BACKOFF_MS = 120_000;
const MAX_CONSECUTIVE_FAILURES = 5;
let lastRefreshAttempt = 0;
let consecutiveRefreshFailures = 0;

// --- Start OAuth Flow ---

export async function startGleanOAuth(): Promise<void> {
  const { codeVerifier, codeChallenge } = await generatePkce();
  const state = generateRandomString(32);

  sessionStorage.setItem(STORAGE_KEYS.codeVerifier, codeVerifier);
  sessionStorage.setItem(STORAGE_KEYS.state, state);

  const params = new URLSearchParams({
    response_type: "code",
    client_id: gleanOAuthConfig.clientId,
    redirect_uri: gleanOAuthConfig.redirectUri,
    scope: gleanOAuthConfig.scopes.join(" "),
    state,
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
  });

  window.location.href = `${gleanOAuthConfig.authorizeUrl}?${params.toString()}`;
}

// --- Handle Callback ---

export interface GleanTokenResult {
  accessToken: string;
  expiresIn: number;
  tokenType: string;
  scope: string;
  refreshToken?: string;
}

export async function handleGleanOAuthCallback(): Promise<GleanTokenResult | null> {
  if (window.location.pathname !== GLEAN_CALLBACK_PATH) return null;

  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const state = params.get("state");
  const errorParam = params.get("error");
  const errorDesc = params.get("error_description");

  if (errorParam) {
    throw new Error(`Glean OAuth error: ${errorParam} — ${errorDesc || ""}`);
  }

  if (!code || !state) return null;

  const savedState = sessionStorage.getItem(STORAGE_KEYS.state);
  const codeVerifier = sessionStorage.getItem(STORAGE_KEYS.codeVerifier);

  if (state !== savedState) {
    throw new Error("Glean OAuth state mismatch — possible CSRF attack");
  }

  if (!codeVerifier) {
    throw new Error(
      "Missing PKCE code_verifier — please retry the Glean connection"
    );
  }

  // Token exchange via server-side proxy (adds client_secret)
  const resp = await fetch(gleanOAuthConfig.tokenUrl, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "authorization_code",
      code,
      redirect_uri: gleanOAuthConfig.redirectUri,
      client_id: gleanOAuthConfig.clientId,
      code_verifier: codeVerifier,
    }),
  });

  sessionStorage.removeItem(STORAGE_KEYS.codeVerifier);
  sessionStorage.removeItem(STORAGE_KEYS.state);

  if (!resp.ok) {
    const body = await resp.text();
    throw new Error(`Token exchange failed (${resp.status}): ${body}`);
  }

  const data = await resp.json();
  const result = storeTokenResponse(data);
  consecutiveRefreshFailures = 0;

  return result;
}

// --- Refresh Access Token ---

export async function refreshAccessToken(): Promise<GleanTokenResult> {
  const refreshToken = localStorage.getItem(STORAGE_KEYS.refreshToken);
  if (!refreshToken) {
    throw new Error("No refresh token available");
  }

  // Exponential backoff to prevent refresh loops
  const now = Date.now();
  const backoffMs = Math.min(
    MIN_REFRESH_INTERVAL_MS *
      Math.pow(2, consecutiveRefreshFailures),
    MAX_BACKOFF_MS,
  );

  if (now - lastRefreshAttempt < backoffMs) {
    const waitSec = Math.round(
      (backoffMs - (now - lastRefreshAttempt)) / 1000,
    );
    throw new Error(`Refresh throttled, retry in ${waitSec}s`);
  }

  if (consecutiveRefreshFailures >= MAX_CONSECUTIVE_FAILURES) {
    clearStoredGleanToken();
    throw new Error("Max refresh failures — re-authentication required");
  }

  lastRefreshAttempt = now;

  try {
    const resp = await fetch(gleanOAuthConfig.tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: gleanOAuthConfig.clientId,
      }),
    });

    if (!resp.ok) {
      consecutiveRefreshFailures++;
      const body = await resp.text();

      // If the refresh token itself is invalid/expired, clear everything
      if (resp.status === 400 || resp.status === 401) {
        clearStoredGleanToken();
        throw new Error(
          "Refresh token expired — re-authentication required",
        );
      }
      throw new Error(`Token refresh failed (${resp.status}): ${body}`);
    }

    const data = await resp.json();
    const result = storeTokenResponse(data);
    consecutiveRefreshFailures = 0;

    if (import.meta.env.DEV) {
      console.debug("[Glean OAuth] Token refreshed successfully");
    }

    return result;
  } catch (err) {
    consecutiveRefreshFailures++;
    throw err;
  }
}

export function hasRefreshToken(): boolean {
  return !!localStorage.getItem(STORAGE_KEYS.refreshToken);
}

// --- Token storage helpers ---

function storeTokenResponse(
  data: Record<string, unknown>,
): GleanTokenResult {
  const result: GleanTokenResult = {
    accessToken: data.access_token as string,
    expiresIn: data.expires_in as number,
    tokenType: (data.token_type as string) || "Bearer",
    scope: (data.scope as string) || "",
    refreshToken: data.refresh_token as string | undefined,
  };

  const now = Date.now();
  localStorage.setItem(STORAGE_KEYS.token, result.accessToken);
  localStorage.setItem(STORAGE_KEYS.tokenIssuedAt, String(now));
  localStorage.setItem(
    STORAGE_KEYS.tokenExpiry,
    String(now + result.expiresIn * 1000),
  );

  if (result.refreshToken) {
    localStorage.setItem(STORAGE_KEYS.refreshToken, result.refreshToken);
  }

  console.log("[Glean OAuth] Token stored. Granted scopes:", result.scope || "(none in response)");

  return result;
}

// --- Token Retrieval ---

export function getStoredGleanToken(): string | null {
  const token = localStorage.getItem(STORAGE_KEYS.token);
  const expiry = localStorage.getItem(STORAGE_KEYS.tokenExpiry);

  if (!token || !expiry) return null;
  if (Date.now() > Number(expiry)) {
    // Don't clear refresh token here — it may still be valid for renewal
    localStorage.removeItem(STORAGE_KEYS.token);
    localStorage.removeItem(STORAGE_KEYS.tokenExpiry);
    localStorage.removeItem(STORAGE_KEYS.tokenIssuedAt);
    return null;
  }

  return token;
}

export function clearStoredGleanToken(): void {
  localStorage.removeItem(STORAGE_KEYS.token);
  localStorage.removeItem(STORAGE_KEYS.tokenExpiry);
  localStorage.removeItem(STORAGE_KEYS.tokenIssuedAt);
  localStorage.removeItem(STORAGE_KEYS.refreshToken);
}

export function isGleanTokenValid(): boolean {
  return getStoredGleanToken() !== null;
}

// --- Token lifetime helpers ---

export function getGleanTokenLifetimeRatio(): number {
  const issuedAt = Number(
    localStorage.getItem(STORAGE_KEYS.tokenIssuedAt) || "0",
  );
  const expiry = Number(
    localStorage.getItem(STORAGE_KEYS.tokenExpiry) || "0",
  );
  if (!issuedAt || !expiry || expiry <= issuedAt) return 1;
  return (Date.now() - issuedAt) / (expiry - issuedAt);
}

/**
 * True when the token has consumed more than 50% of its TTL.
 * Used as a heuristic: if Glean returns 500 and the token is past midlife,
 * the 500 is likely a stale-token rejection.
 */
export function isGleanTokenPastMidlife(): boolean {
  return getGleanTokenLifetimeRatio() >= MIDLIFE_RATIO;
}

// --- Proactive refresh scheduler ---

let refreshTimerId: ReturnType<typeof setTimeout> | null = null;

/**
 * Schedule a token refresh at 80% of the token's TTL.
 *
 * With refresh tokens: uses the refresh_token grant (no page navigation).
 * Without refresh tokens: falls back to a full OAuth redirect.
 */
export function scheduleGleanTokenRefresh(): void {
  cancelGleanTokenRefresh();

  const issuedAt = Number(
    localStorage.getItem(STORAGE_KEYS.tokenIssuedAt) || "0",
  );
  const expiry = Number(
    localStorage.getItem(STORAGE_KEYS.tokenExpiry) || "0",
  );
  if (!issuedAt || !expiry || expiry <= issuedAt) return;

  const ttl = expiry - issuedAt;
  const refreshAt = issuedAt + ttl * PROACTIVE_REFRESH_RATIO;
  const delayMs = Math.max(0, refreshAt - Date.now());

  if (import.meta.env.DEV) {
    const mins = Math.round(delayMs / 60_000);
    console.debug(
      `[Glean OAuth] Token refresh scheduled in ${mins} min (${Math.round(PROACTIVE_REFRESH_RATIO * 100)}% of TTL, method=${hasRefreshToken() ? "refresh_token" : "redirect"})`,
    );
  }

  refreshTimerId = setTimeout(() => {
    performScheduledRefresh().catch((err) => {
      if (import.meta.env.DEV)
        console.warn("[Glean OAuth] Scheduled refresh failed:", err);
    });
  }, delayMs);
}

export function cancelGleanTokenRefresh(): void {
  if (refreshTimerId !== null) {
    clearTimeout(refreshTimerId);
    refreshTimerId = null;
  }
}

async function performScheduledRefresh(): Promise<void> {
  if (hasRefreshToken()) {
    try {
      const result = await refreshAccessToken();
      // Notify AuthContext of the new token
      window.dispatchEvent(
        new CustomEvent("glean-token-refreshed", {
          detail: { accessToken: result.accessToken },
        }),
      );
      scheduleGleanTokenRefresh();
    } catch {
      // Refresh token failed — fall back to redirect-based refresh
      if (hasRefreshToken()) {
        // If we still have a refresh token, something transient happened — retry later
        setTimeout(() => scheduleGleanTokenRefresh(), 30_000);
      } else {
        // Refresh token was cleared (expired/invalid) — must re-authenticate
        await triggerSilentRefresh();
      }
    }
  } else {
    await triggerSilentRefresh();
  }
}

// --- Silent refresh (redirect-based fallback) ---

export async function triggerSilentRefresh(): Promise<void> {
  sessionStorage.setItem(
    SESSION_KEYS.returnUrl,
    window.location.pathname + window.location.search,
  );
  sessionStorage.setItem(SESSION_KEYS.refreshAttempted, "1");
  clearStoredGleanToken();
  await startGleanOAuth();
}

export function hasAttemptedSilentRefresh(): boolean {
  return sessionStorage.getItem(SESSION_KEYS.refreshAttempted) === "1";
}

export function clearSilentRefreshFlag(): void {
  sessionStorage.removeItem(SESSION_KEYS.refreshAttempted);
}

export function consumeReturnUrl(): string {
  const url = sessionStorage.getItem(SESSION_KEYS.returnUrl);
  sessionStorage.removeItem(SESSION_KEYS.returnUrl);
  return url || "/";
}

// --- JWT decode (client-side, no signature verification) ---

export interface GleanTokenClaims {
  sub: string;
  email: string;
  name: string;
}

/**
 * Decode the Glean access token JWT payload to extract user identity.
 * No cryptographic verification — the server's custom authorizer handles that.
 */
export function decodeGleanToken(token: string): GleanTokenClaims | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return null;
    const payload = JSON.parse(
      atob(parts[1].replace(/-/g, "+").replace(/_/g, "/")),
    );
    return {
      sub: payload.sub || "",
      email: payload.email || "",
      name: payload.name || "",
    };
  } catch {
    return null;
  }
}
