/**
 * Base HTTP client for the Glean Sites API.
 *
 * Single token model: the Glean OAuth token is used for both the Sites API
 * (validated by the custom Lambda authorizer) and direct Glean API calls.
 */

let gleanToken: string | null = null;

export function setGleanToken(token: string | null): void {
  gleanToken = token;
}

/** Token used for API calls — the Glean OAuth access token. */
export function getApiToken(): string | null {
  return gleanToken;
}

export function isApiAvailable(): boolean {
  return !!gleanToken;
}

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }

  get isRetryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }

  get isAuth(): boolean {
    return this.status === 401 || this.status === 403;
  }
}

const RETRY_DELAYS = [300, 1000, 3000];

export async function apiFetch<T = unknown>(
  path: string,
  init?: RequestInit & { retries?: number },
): Promise<T> {
  const token = getApiToken();
  if (!token) throw new ApiError(401, "Not authenticated");

  const maxRetries = init?.retries ?? (init?.method && init.method !== "GET" ? 0 : 2);
  let lastError: ApiError | null = null;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    if (attempt > 0 && lastError) {
      const delay = RETRY_DELAYS[Math.min(attempt - 1, RETRY_DELAYS.length - 1)];
      await new Promise((r) => setTimeout(r, delay));
    }

    try {
      const currentToken = getApiToken();
      if (!currentToken) throw new ApiError(401, "Not authenticated");

      const resp = await fetch(path, {
        ...init,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${currentToken}`,
          ...init?.headers,
        },
      });

      if (!resp.ok) {
        const body = await resp.text().catch(() => "");
        const error = new ApiError(resp.status, body || `HTTP ${resp.status}`);
        console.error(`[Sites:HTTP] ${init?.method || 'GET'} ${path} → ${resp.status} (attempt ${attempt + 1})`, body?.slice(0, 300) || '(empty)');

        if (error.isRetryable && attempt < maxRetries) {
          lastError = error;
          continue;
        }
        throw error;
      }

      if (resp.status === 204) return undefined as T;
      const text = await resp.text();
      if (!text) return undefined as T;
      return JSON.parse(text);
    } catch (err) {
      if (err instanceof ApiError) throw err;
      const msg = err instanceof Error ? err.message : "Network error";
      console.error(`[Sites:HTTP] ${init?.method || 'GET'} ${path} network error (attempt ${attempt + 1}):`, msg);
      const networkErr = new ApiError(0, msg);
      if (attempt < maxRetries) {
        lastError = networkErr;
        continue;
      }
      throw networkErr;
    }
  }

  throw lastError ?? new ApiError(0, "Request failed");
}
