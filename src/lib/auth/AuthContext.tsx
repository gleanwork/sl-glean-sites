import {
  createContext,
  useContext,
  useEffect,
  useState,
  useCallback,
  type ReactNode,
} from "react";
import { isGleanOAuthEnabled } from "./auth-config";
import { clearMcpClients } from "@/lib/glean/mcp-client";
import { resetSyncState } from "@/lib/store/sites-store";
import { resetUserState } from "@/lib/store/user-store";
import {
  startGleanOAuth,
  handleGleanOAuthCallback,
  getStoredGleanToken,
  clearStoredGleanToken,
  decodeGleanToken,
  scheduleGleanTokenRefresh,
  cancelGleanTokenRefresh,
  hasAttemptedSilentRefresh,
  clearSilentRefreshFlag,
  consumeReturnUrl,
  hasRefreshToken,
  refreshAccessToken,
} from "./glean-oauth";
import { useToastStore } from "@/lib/store/toast-store";
import { setGleanToken as setApiGleanToken } from "@/lib/api/client";
import { setRuntimeAgentIds } from "@/lib/glean/agent-ids";

// Legacy imports for dev-mode backward compatibility
import {
  getGleanToken as getLegacyToken,
  getGleanInstance as getLegacyInstance,
  clearGleanToken as clearLegacyToken,
  clearGleanInstance as clearLegacyInstance,
} from "@/lib/glean/storage";

// ──────────────────────────────────────────────
// Types
// ──────────────────────────────────────────────

export interface AuthUser {
  userId: string;
  email: string;
  displayName: string;
  groups: string[];
}

export interface AuthContextValue {
  /** Current authenticated user (null if not authenticated) */
  user: AuthUser | null;
  /** Glean API token */
  gleanToken: string | null;
  /** True while auth state is being determined */
  isLoading: boolean;
  /** True if user is an admin (checked via /api/config/admin-check) */
  isAdmin: boolean;
  /** True if Glean OAuth is configured (vs dev-mode manual token entry) */
  isSSOMode: boolean;
  /** Trigger sign-in (Glean OAuth redirect or no-op in dev mode) */
  signIn: () => Promise<void>;
  /** Sign out of all sessions */
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

// ──────────────────────────────────────────────
// Provider
// ──────────────────────────────────────────────

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [gleanToken, setGleanToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);

  // Glean OAuth mode: check for stored token or handle callback
  const initGleanAuth = useCallback(async () => {
    try {
      // Handle OAuth callback if we're returning from Glean
      const callbackResult = await handleGleanOAuthCallback();
      if (callbackResult) {
        const token = callbackResult.accessToken;
        setGleanToken(token);
        setApiGleanToken(token);
        clearSilentRefreshFlag();
        scheduleGleanTokenRefresh();

        const claims = decodeGleanToken(token);
        if (claims) {
          setUser({
            userId: claims.email || claims.sub,
            email: claims.email,
            displayName: claims.name || claims.email || claims.sub,
            groups: [],
          });
        }

        window.location.replace(consumeReturnUrl());
        return;
      }

      // Check for existing stored token
      let stored = getStoredGleanToken();

      // Access token expired but refresh token available — try refreshing
      if (!stored && hasRefreshToken()) {
        try {
          const refreshed = await refreshAccessToken();
          stored = refreshed.accessToken;
        } catch {
          // Refresh failed — will fall through to "no token" path
        }
      }

      if (stored) {
        setGleanToken(stored);
        setApiGleanToken(stored);
        scheduleGleanTokenRefresh();

        const claims = decodeGleanToken(stored);
        if (claims) {
          setUser({
            userId: claims.email || claims.sub,
            email: claims.email,
            displayName: claims.name || claims.email || claims.sub,
            groups: [],
          });
        }
      } else {
        // No token and no valid refresh — need to authenticate
        if (hasAttemptedSilentRefresh()) {
          clearSilentRefreshFlag();
          useToastStore.getState().addToast(
            "Your Glean session has expired. Please sign in again.",
            "warning",
          );
        }
        // AuthGuard will handle the redirect
      }
    } catch (err) {
      console.error("[Auth] Glean OAuth init failed:", err);
      setUser(null);
      setGleanToken(null);
    } finally {
      setIsLoading(false);
    }
  }, []);

  // Dev mode: check legacy localStorage tokens.
  const initDevMode = useCallback(() => {
    if (import.meta.env.PROD) {
      console.error("[Auth] Glean OAuth is not configured but this is a production build. Authentication disabled.");
      setIsLoading(false);
      return;
    }

    const token = getLegacyToken();
    const instance = getLegacyInstance();

    if (token && instance) {
      setUser({
        userId: import.meta.env.VITE_DEV_USER_ID || "dev-user",
        email: import.meta.env.VITE_DEV_USER_EMAIL || "dev@local",
        displayName: import.meta.env.VITE_DEV_USER_NAME || "Dev User",
        groups: [],
      });
      setGleanToken(token);
    }

    setIsLoading(false);
  }, []);

  useEffect(() => {
    if (isGleanOAuthEnabled) {
      initGleanAuth();
    } else {
      initDevMode();
    }
  }, [initGleanAuth, initDevMode]);

  // Sync Glean token to the API client module
  useEffect(() => {
    setApiGleanToken(gleanToken);
  }, [gleanToken]);

  // Listen for background refresh token events (from scheduleGleanTokenRefresh)
  useEffect(() => {
    function onTokenRefreshed(e: Event) {
      const detail = (e as CustomEvent).detail;
      if (detail?.accessToken) {
        setGleanToken(detail.accessToken);
        setApiGleanToken(detail.accessToken);
        const claims = decodeGleanToken(detail.accessToken);
        if (claims) {
          setUser((prev) =>
            prev
              ? { ...prev, email: claims.email, displayName: claims.name || claims.email }
              : null,
          );
        }
      }
    }

    window.addEventListener("glean-token-refreshed", onTokenRefreshed);
    return () =>
      window.removeEventListener("glean-token-refreshed", onTokenRefreshed);
  }, []);

  // Check admin status and load runtime config after user is set
  useEffect(() => {
    if (!user || !gleanToken) {
      setIsAdmin(false);
      return;
    }

    let cancelled = false;
    (async () => {
      try {
        const headers = { Authorization: `Bearer ${gleanToken}` };

        // Admin check + config load in parallel
        const [adminResp, configResp] = await Promise.allSettled([
          fetch("/api/config/admin-check", { headers }),
          fetch("/api/config", { headers }),
        ]);

        if (adminResp.status === "fulfilled" && adminResp.value.ok) {
          const data = await adminResp.value.json();
          if (!cancelled) setIsAdmin(data.isAdmin === true);
        }

        if (configResp.status === "fulfilled" && configResp.value.ok) {
          const config = await configResp.value.json();
          if (!cancelled && config.agents) {
            setRuntimeAgentIds(config.agents);
          }
        }
      } catch {
        // Non-critical — admin check / config load failure doesn't block the app
      }
    })();

    return () => { cancelled = true; };
  }, [user, gleanToken]);

  const signIn = useCallback(async () => {
    if (isGleanOAuthEnabled) {
      await startGleanOAuth();
    }
  }, []);

  const signOut = useCallback(async () => {
    cancelGleanTokenRefresh();
    clearSilentRefreshFlag();
    resetSyncState();
    resetUserState();
    clearMcpClients();

    if (isGleanOAuthEnabled) {
      clearStoredGleanToken();
      setApiGleanToken(null);
      setUser(null);
      setGleanToken(null);
      setIsAdmin(false);
      sessionStorage.setItem("glean_explicit_logout", "1");
      window.location.href = "/";
    } else {
      clearLegacyToken();
      clearLegacyInstance();
      setUser(null);
      setGleanToken(null);
      setIsAdmin(false);
      window.location.reload();
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        gleanToken,
        isLoading,
        isAdmin,
        isSSOMode: isGleanOAuthEnabled,
        signIn,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

// ──────────────────────────────────────────────
// Hook
// ──────────────────────────────────────────────

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
