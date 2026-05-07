/**
 * Auth configuration for Glean Sites.
 *
 * All authentication is handled via Glean OAuth (PKCE).
 * Glean OAuth values come from env vars set at build time.
 *
 * When VITE_GLEAN_OAUTH_CLIENT_ID is not set, Glean OAuth is disabled
 * and the app falls back to manual token entry (dev mode).
 */

const gleanBackendHost =
  import.meta.env.VITE_GLEAN_BACKEND_HOST ||
  (import.meta.env.VITE_GLEAN_INSTANCE
    ? `${import.meta.env.VITE_GLEAN_INSTANCE}-be.glean.com`
    : "");

export const gleanOAuthConfig = {
  clientId: import.meta.env.VITE_GLEAN_OAUTH_CLIENT_ID || "",
  authorizeUrl:
    import.meta.env.VITE_GLEAN_OAUTH_AUTHORIZE_URL ||
    (gleanBackendHost ? `https://${gleanBackendHost}/oauth/authorize` : ""),
  tokenUrl: import.meta.env.VITE_GLEAN_OAUTH_TOKEN_URL || "/api/oauth/token",
  redirectUri: import.meta.env.VITE_GLEAN_OAUTH_REDIRECT_URI || window.location.origin + "/glean-callback",
  scopes: ["people", "search", "chat", "mcp", "agents"],
};

/** True when Glean OAuth is configured — enables "Sign in with Glean" flow */
export const isGleanOAuthEnabled =
  !!gleanOAuthConfig.clientId && !!gleanOAuthConfig.authorizeUrl;
