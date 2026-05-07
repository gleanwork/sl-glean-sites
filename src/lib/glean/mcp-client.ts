/**
 * Browser-side MCP client for Glean.
 *
 * Manages a singleton Client + StreamableHTTPClientTransport per Glean token,
 * routed through the same-origin /glean-api proxy (Vite in dev, CloudFront in prod).
 * This avoids the REST Chat API's 0.5 req/s rate limit — the MCP endpoint
 * handles concurrent tool calls with 2-5s latency per call.
 *
 * NOTE: Chrome logs ERR_HTTP2_PROTOCOL_ERROR 200 (OK) when idle SSE connections
 * are torn down by CloudFront. This is benign — the SDK reconnects automatically
 * and it does not affect tool-call results. Accept and ignore these console errors.
 */

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

// ── Concurrency limiter ─────────────────────────────────────────────────────
// Caps in-flight MCP tool calls to prevent overwhelming Glean's backend.
const MAX_CONCURRENT = 4;
let inFlight = 0;
const waitQueue: Array<() => void> = [];

function acquireSlot(): Promise<void> {
  if (inFlight < MAX_CONCURRENT) {
    inFlight++;
    return Promise.resolve();
  }
  return new Promise<void>((resolve) => {
    waitQueue.push(() => {
      inFlight++;
      resolve();
    });
  });
}

function releaseSlot(): void {
  inFlight--;
  const next = waitQueue.shift();
  if (next) next();
}

const MCP_PATH = "/glean-api/mcp/default";
const CLIENT_TTL = 10 * 60 * 1000; // 10 minutes
const TOOL_CALL_TIMEOUT = 120_000; // 120s — chat queries can be slow under concurrent load
const MAX_RETRIES = 3;
const RETRY_BASE_MS = 2_000; // 2s, 6s, 18s (tripling backoff)

function isRetryableError(message: string): boolean {
  return (
    message.includes("502") ||
    message.includes("503") ||
    message.includes("504") ||
    message.includes("Server Error") ||
    message.includes("Gateway") ||
    message.includes("ERR_HTTP2_PROTOCOL_ERROR")
  );
}

function retryDelay(attempt: number): number {
  return RETRY_BASE_MS * Math.pow(3, attempt);
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

interface CachedEntry {
  promise: Promise<Client>;
  createdAt: number;
}

// Cache the connection *promise* so concurrent callers share one connection.
const clientCache = new Map<string, CachedEntry>();

function connectClient(token: string): Promise<Client> {
  const url = new URL(MCP_PATH, window.location.origin);
  const client = new Client({ name: "glean-sites", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(url, {
    requestInit: {
      headers: {
        Authorization: `Bearer ${token}`,
        "X-Glean-Auth-Type": "OAUTH",
      },
    },
  });
  return client.connect(transport).then(() => client);
}

function getOrCreateClient(token: string): Promise<Client> {
  const entry = clientCache.get(token);
  if (entry && Date.now() - entry.createdAt < CLIENT_TTL) {
    return entry.promise;
  }
  if (entry) {
    clientCache.delete(token);
  }

  const promise = connectClient(token);
  clientCache.set(token, { promise, createdAt: Date.now() });

  // If connection fails, evict so the next call retries
  promise.catch(() => {
    clientCache.delete(token);
  });

  return promise;
}

/**
 * Call a Glean MCP tool (e.g. "chat", "search") and return the text result.
 *
 * Retries up to MAX_RETRIES times on 502/503/504 with exponential backoff.
 * On connection failure, evicts the cached client and retries once.
 */
export async function callMcpTool(
  toolName: string,
  args: Record<string, unknown>,
  token: string,
): Promise<string> {
  await acquireSlot();
  try {
    return await _callMcpToolInner(toolName, args, token);
  } finally {
    releaseSlot();
  }
}

async function _callMcpToolInner(
  toolName: string,
  args: Record<string, unknown>,
  token: string,
): Promise<string> {
  const t0 = Date.now();
  let client: Client;
  try {
    client = await getOrCreateClient(token);
  } catch (connErr) {
    console.warn(`[Sites:MCP] ${toolName} initial connection failed, retrying fresh client`, connErr);
    clientCache.delete(token);
    client = await getOrCreateClient(token);
  }

  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    if (attempt > 0) {
      const delay = retryDelay(attempt - 1);
      console.warn(`[Sites:MCP] ${toolName} retry ${attempt}/${MAX_RETRIES} in ${delay}ms (${Date.now() - t0}ms elapsed)`);
      await sleep(delay);

      try {
        clientCache.delete(token);
        client = await getOrCreateClient(token);
      } catch (reconnErr) {
        console.error(`[Sites:MCP] ${toolName} reconnect failed on retry ${attempt}`, reconnErr);
        clientCache.delete(token);
        continue;
      }
    }

    try {
      const result = await client.callTool(
        { name: toolName, arguments: args },
        undefined,
        { timeout: TOOL_CALL_TIMEOUT },
      );

      if (result.content && Array.isArray(result.content)) {
        const text = result.content
          .filter((b): b is { type: "text"; text: string } => b.type === "text")
          .map((b) => b.text)
          .join("");
        console.debug(`[Sites:MCP] ${toolName} OK in ${Date.now() - t0}ms (attempt ${attempt + 1}). Response length: ${text.length}`);
        return text;
      }

      const fallback = typeof result === "string" ? result : JSON.stringify(result);
      console.debug(`[Sites:MCP] ${toolName} OK (fallback format) in ${Date.now() - t0}ms. Length: ${fallback.length}`);
      return fallback;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      lastError = new Error(`MCP ${toolName} error: ${message}`);

      if (isRetryableError(message) && attempt < MAX_RETRIES) {
        console.warn(`[Sites:MCP] ${toolName} retryable error (attempt ${attempt + 1}): ${message.slice(0, 200)}`);
        continue;
      }

      console.error(`[Sites:MCP] ${toolName} FAILED (attempt ${attempt + 1}, ${Date.now() - t0}ms):`, message);
      const isSessionError =
        message.includes("404") ||
        message.includes("session") ||
        message.includes("ECONNREFUSED") ||
        message.includes("timed out");
      if (isSessionError) {
        console.warn(`[Sites:MCP] ${toolName} session error detected — evicting cached client`);
        clientCache.delete(token);
      }
      throw lastError;
    }
  }

  throw lastError ?? new Error(`MCP ${toolName} error: exhausted retries`);
}

/** Evict all cached MCP clients (e.g. on sign-out). */
export function clearMcpClients(): void {
  clientCache.clear();
}
