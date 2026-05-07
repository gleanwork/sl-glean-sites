import { useEffect, useRef, useState, type ReactNode } from "react";
import { useAuth } from "@/lib/auth/AuthContext";
import { isGleanOAuthEnabled } from "@/lib/auth/auth-config";
import TokenGate from "./TokenGate";

const EXPLICIT_LOGOUT_KEY = "glean_explicit_logout";

interface AuthGuardProps {
  children: ReactNode;
}

/**
 * Wraps the app and ensures the user is authenticated before rendering.
 *
 * Glean OAuth mode: Auto-redirects to Glean's OAuth authorization endpoint
 * unless the user explicitly signed out (shows a landing page instead).
 * Dev mode: Falls back to the manual TokenGate form for local development.
 */
export default function AuthGuard({ children }: AuthGuardProps) {
  const { user, gleanToken, isLoading, signIn } = useAuth();
  const redirected = useRef(false);
  const [didExplicitLogout] = useState(
    () => sessionStorage.getItem(EXPLICIT_LOGOUT_KEY) === "1",
  );

  useEffect(() => {
    if (
      isGleanOAuthEnabled &&
      !isLoading &&
      !user &&
      !redirected.current &&
      !didExplicitLogout
    ) {
      redirected.current = true;
      signIn();
    }
  }, [isLoading, user, signIn, didExplicitLogout]);

  if (isLoading) {
    return (
      <div className="min-h-screen bg-surface-secondary flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted">Authenticating...</p>
        </div>
      </div>
    );
  }

  // After explicit logout: show a landing page instead of auto-redirecting
  if (isGleanOAuthEnabled && !user && didExplicitLogout) {
    return (
      <div className="min-h-screen bg-surface-secondary flex items-center justify-center">
        <div className="flex flex-col items-center gap-6">
          <div className="flex flex-col items-center gap-2">
            <h1 className="text-2xl font-semibold text-primary">Glean Sites</h1>
            <p className="text-sm text-muted">You have been signed out.</p>
          </div>
          <button
            onClick={() => {
              sessionStorage.removeItem(EXPLICIT_LOGOUT_KEY);
              signIn();
            }}
            className="px-5 py-2.5 bg-accent text-white rounded-lg text-sm font-medium hover:bg-accent/90 transition-colors cursor-pointer"
          >
            Sign in with Glean
          </button>
        </div>
      </div>
    );
  }

  // Auto-redirect in progress
  if (isGleanOAuthEnabled && !user) {
    return (
      <div className="min-h-screen bg-surface-secondary flex items-center justify-center">
        <div className="flex flex-col items-center gap-4">
          <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
          <p className="text-sm text-muted">Redirecting to sign in...</p>
          <button
            onClick={() => signIn()}
            className="text-sm text-accent hover:underline cursor-pointer"
          >
            Click here if not redirected
          </button>
        </div>
      </div>
    );
  }

  // Dev mode: if no user/token, show manual TokenGate
  if (!isGleanOAuthEnabled && (!user || !gleanToken)) {
    return <TokenGate />;
  }

  return <>{children}</>;
}
