/**
 * Glean API client.
 *
 * Two transport paths, both routed through the same-origin CloudFront proxy:
 *
 * 1. MCP (/glean-api/mcp/default) — used for chat queries by default.
 *    Handles concurrent tool calls efficiently without hitting the REST
 *    Chat API's 0.5 req/s rate limit.
 *
 * 2. REST (/glean-api/*) — used for search, agents, and as a fallback
 *    for chat when the user's instruction contains a URL. The URL fallback
 *    exists because of a known Glean MCP bug: the `chat` tool returns an
 *    ERROR when the query includes a URL.
 *
 * TODO: Remove the REST chat fallback once Glean fixes the MCP URL bug.
 */

import { callMcpTool } from "./mcp-client";
import { getApiToken } from "@/lib/api/client";
import {
  isGleanTokenPastMidlife,
  hasAttemptedSilentRefresh,
  triggerSilentRefresh,
} from "@/lib/auth/glean-oauth";

const GLEAN_API_BASE = "/glean-api";

// ─── URL detection ──────────────────────────────────────────────────────────
// Used to route queries containing URLs to the REST Chat API instead of MCP.
// See file-level comment for context on the Glean MCP bug.

const URL_RE = /https?:\/\//i;

function containsUrl(text: string): boolean {
  return URL_RE.test(text);
}

// ─── Retry helpers (REST fallback + Search) ─────────────────────────────────

const MAX_RETRIES = 4;
const RETRY_BASE_MS = 1_500;
const RETRY_MAX_MS = 30_000;
const JITTER_FACTOR = 0.3;

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

function isRetryableStatus(status: number): boolean {
  return status === 429 || status === 502 || status === 503 || status === 504;
}

function retryDelay(attempt: number, retryAfterHeader?: string): number {
  if (retryAfterHeader) {
    const secs = parseInt(retryAfterHeader, 10);
    if (!isNaN(secs) && secs > 0) return Math.min(secs * 1000, RETRY_MAX_MS);
  }
  const base = Math.min(RETRY_BASE_MS * Math.pow(2, attempt), RETRY_MAX_MS);
  const jitter = base * JITTER_FACTOR * (Math.random() * 2 - 1);
  return Math.max(500, Math.round(base + jitter));
}

/**
 * Build a user-friendly error from a failed HTTP response.
 * Rate-limit errors are tagged so the UI can suggest re-running the element.
 * Always logs full details to the console for debugging.
 */
function classifyHttpError(status: number, bodyText: string, context?: string): Error {
  const ctx = context ? ` [${context}]` : '';
  console.error(`[Sites:API]${ctx} HTTP ${status}`, bodyText?.slice(0, 500) || '(empty body)');

  if (status === 429) {
    return Object.assign(
      new Error('Glean rate limit reached. Please re-run this element in a moment.'),
      { isRateLimit: true },
    );
  }
  if (status === 401 || status === 403) {
    return new Error('Authentication failed — try signing out and back in.');
  }
  if (status >= 500) {
    return new Error(`Glean service error (${status}). Please retry shortly.`);
  }
  return new Error(`Glean API error (${status}): ${bodyText || 'Unknown error'}`);
}

// ─── Chat (REST) ─────────────────────────────────────────────────────────────

interface ChatMessage {
  author: string;
  messageType?: string;
  fragments?: Array<{ text?: string }>;
}

interface ChatResponse {
  messages?: ChatMessage[];
}

const STATUS_PREFIXES = [
  "searching",
  "**searching",
  "**reading",
  "**writing",
  "generating",
];

/**
 * Extract the final content text from a Glean ChatResponse,
 * filtering out status/progress messages.
 */
function extractChatText(chatResponse: ChatResponse): string {
  if (!chatResponse.messages?.length) return "";

  const contentMessages = chatResponse.messages.filter(
    (m) => m.messageType === "CONTENT",
  );
  const targetMsg =
    contentMessages.length > 0
      ? contentMessages[contentMessages.length - 1]
      : chatResponse.messages[chatResponse.messages.length - 1];

  if (targetMsg.fragments) {
    return targetMsg.fragments
      .filter((f) => f.text?.trim())
      .map((f) => f.text!.trim())
      .filter(
        (t) => !STATUS_PREFIXES.some((p) => t.toLowerCase().startsWith(p)),
      )
      .join("");
  }

  return "";
}

/**
 * Low-level REST Chat call with retries.
 * Only used as a fallback when the prompt contains a URL (MCP bug workaround).
 */
async function callRestChat(
  message: string,
  token: string,
): Promise<string> {
  const t0 = Date.now();

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      const resp = await fetch(`${GLEAN_API_BASE}/rest/api/v1/chat`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
          "X-Glean-Auth-Type": "OAUTH",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          messages: [{ author: "USER", fragments: [{ text: message }] }],
          agentConfig: { agent: "DEFAULT", mode: "DEFAULT" },
        }),
      });

      if (resp.ok) {
        const data: ChatResponse = await resp.json();
        console.debug(`[Sites:API] REST Chat OK in ${Date.now() - t0}ms (attempt ${attempt + 1})`);
        return extractChatText(data);
      }

      if (isRetryableStatus(resp.status) && attempt < MAX_RETRIES) {
        const ra = resp.headers.get("Retry-After") ?? undefined;
        const delay = retryDelay(attempt, ra);
        console.warn(`[Sites:API] REST Chat HTTP ${resp.status}, retrying in ${delay}ms (${attempt + 1}/${MAX_RETRIES})`);
        await sleep(delay);
        continue;
      }

      const errText = await resp.text().catch(() => "");
      throw classifyHttpError(resp.status, errText, 'REST Chat');
    } catch (err) {
      if (err instanceof TypeError && attempt < MAX_RETRIES) {
        const delay = retryDelay(attempt);
        console.warn(`[Sites:API] REST Chat network error, retrying in ${delay}ms (${attempt + 1}/${MAX_RETRIES})`, err);
        await sleep(delay);
        continue;
      }
      throw err;
    }
  }

  throw new Error('Glean Chat API: exhausted retries after rate limiting. Please re-run this element.');
}

/**
 * Send a chat message via MCP `chat` tool and extract the response text.
 * MCP returns the full Chat API JSON as a text block; we parse and extract.
 */
async function callMcpChat(message: string, token: string): Promise<string> {
  const raw = await callMcpTool("chat", { message }, token);
  try {
    const parsed: ChatResponse = JSON.parse(raw);
    const text = extractChatText(parsed);
    if (!text) {
      console.warn('[Sites:API] MCP Chat returned empty text. Raw response:', raw.slice(0, 300));
    }
    return text;
  } catch {
    console.warn('[Sites:API] MCP Chat response was not valid JSON, returning raw. First 200 chars:', raw.slice(0, 200));
    return raw;
  }
}

/**
 * Send a chat message to Glean.
 *
 * Routes through MCP by default for speed and concurrency. Falls back to the
 * REST Chat API when the user's instruction contains a URL, because of a
 * confirmed Glean MCP bug where URLs in queries return an error response.
 *
 * IMPORTANT: `userInstruction` (the raw element instruction before schema is
 * appended) is used for URL detection — NOT `message`, which includes JSON
 * schema examples that always contain sample URLs.
 *
 * TODO: Remove REST fallback once Glean fixes the MCP URL bug.
 */
export async function callGleanChat(
  message: string,
  token: string,
  userInstruction?: string,
): Promise<string> {
  const textToCheck = userInstruction ?? message;
  if (containsUrl(textToCheck)) {
    console.debug('[Sites:API] URL detected in user instruction — routing to REST Chat API');
    return callRestChat(message, token);
  }
  return callMcpChat(message, token);
}

// ─── People Search (two-phase MCP) ───────────────────────────────────────────
//
// Conceptual queries like "Account Team" or "Leadership Team" don't match any
// person's name directly — the REST Search API with datasourcesFilter=["people"]
// returns empty results. Instead we use a two-phase MCP approach:
//
//   Phase 1: MCP search (no people filter) → returns documents whose
//            owners/authors are the people we're looking for.
//   Phase 2: For each extracted name, MCP search with app="people" → returns
//            rich person profiles (email, title, profile links).

import type { PeopleGridResult, PersonItem } from '@/lib/types/data-types';
import { getInitials } from '@/lib/utils/source-helpers';

const AVATAR_COLORS = [
  '#343CED', '#059669', '#D97706', '#DC2626',
  '#7C3AED', '#0891B2', '#BE185D', '#4F46E5',
];

const _MAX_PEOPLE = 9;

const EXCLUDED_PEOPLE_PATTERNS = [
  /noreply/i, /no-reply/i, /notes@/i, /calendar/i, /eventplanner/i,
  /^<.*>$/, /bot@/i, /automation/i, /integration$/i, /gemini-/i,
];

function isLikelyBot(name: string): boolean {
  return EXCLUDED_PEOPLE_PATTERNS.some((p) => p.test(name));
}

interface McpSearchDoc {
  id?: string | number;
  title?: string;
  url?: string;
  datasource?: string;
  owner?: { name?: string };
  updatedBy?: { name?: string };
  ownedAndUpdatedBy?: { name?: string };
}

interface McpSearchResult {
  documents?: McpSearchDoc[];
}

interface McpPeopleResult {
  entities?: Array<{
    person?: {
      name?: string;
      email?: string;
      title?: string;
      department?: string;
      datasourceToProfileLink?: Record<string, string>;
    };
  }>;
}

function extractPeopleNames(docs: McpSearchDoc[]): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const doc of docs) {
    const person = doc.owner || doc.updatedBy || doc.ownedAndUpdatedBy;
    if (person?.name && !seen.has(person.name) && !isLikelyBot(person.name)) {
      seen.add(person.name);
      names.push(person.name);
    }
  }
  return names.slice(0, 8);
}

const PROFILE_LINK_PRIORITY = ['SLACK', 'JIRA', 'GITHUB', 'MICROSOFTTEAMS'] as const;

function pickProfileUrl(links?: Record<string, string>): string | null {
  if (!links) return null;
  for (const key of PROFILE_LINK_PRIORITY) {
    if (links[key]) return links[key];
  }
  const first = Object.values(links)[0];
  return first || null;
}

async function lookupPersonProfile(
  name: string,
  token: string,
): Promise<{ email: string | null; title: string | null; url: string | null; isEmployee: boolean }> {
  try {
    const raw = await callMcpTool('search', { query: name, app: 'people' }, token);
    const result: McpPeopleResult = JSON.parse(raw);
    const person = result?.entities?.[0]?.person;
    if (!person?.name) return { email: null, title: null, url: null, isEmployee: false };
    return {
      email: person.email || null,
      title: person.title || null,
      url: pickProfileUrl(person.datasourceToProfileLink),
      isEmployee: true,
    };
  } catch {
    return { email: null, title: null, url: null, isEmployee: false };
  }
}

/**
 * Two-phase MCP people search.
 *
 * Phase 1: search for documents related to the query to discover people names.
 * Phase 2: look up each person's profile via MCP people search.
 */
export async function searchPeople(
  query: string,
  token: string,
): Promise<PeopleGridResult> {
  const raw = await callMcpTool('search', { query }, token);
  let result: McpSearchResult;
  try {
    result = JSON.parse(raw);
  } catch {
    result = {};
  }

  const names = extractPeopleNames(result?.documents || []);
  const profileLookups = await Promise.all(names.map((n) => lookupPersonProfile(n, token)));

  const people: PersonItem[] = [];
  names.forEach((name, i) => {
    const profile = profileLookups[i];
    if (!profile.isEmployee) return;
    people.push({
      id: people.length + 1,
      name,
      role: profile.title || 'Contributor',
      email: profile.email,
      url: profile.url,
      initials: getInitials(name),
      color: AVATAR_COLORS[people.length % AVATAR_COLORS.length],
    });
  });

  return { type: 'people_grid', people };
}

// ─── Cache (in-memory, per-session) ──────────────────────────────────────────

const cache = new Map<string, { data: string; timestamp: number }>();
const CACHE_TTL = 5 * 60 * 1000;

export function cachedChat(
  message: string,
  token: string,
  cacheKey: string,
  userInstruction?: string,
): Promise<string> {
  const entry = cache.get(cacheKey);
  if (entry && Date.now() - entry.timestamp < CACHE_TTL) {
    return Promise.resolve(entry.data);
  }

  return callGleanChat(message, token, userInstruction).then((text) => {
    if (text) {
      cache.set(cacheKey, { data: text, timestamp: Date.now() });
    }
    return text;
  });
}

export function clearCache(): void {
  cache.clear();
  agentListCache = null;
}

// ─── Agents API ──────────────────────────────────────────────────────────────

export interface GleanAgent {
  id: string;
  name: string;
  description?: string;
  triggerType: 'chat_message' | 'input_form';
}

export interface AgentInputField {
  name: string;
  type: string;
  required?: boolean;
}

export interface AgentSchema {
  input_schema: AgentInputField[];
  output_schema: unknown;
}

let agentListCache: { agents: GleanAgent[]; timestamp: number } | null = null;
const AGENT_LIST_TTL = 10 * 60 * 1000;

export async function searchAgents(
  token: string,
  query?: string,
): Promise<GleanAgent[]> {
  if (agentListCache && Date.now() - agentListCache.timestamp < AGENT_LIST_TTL) {
    return filterAgents(agentListCache.agents, query);
  }

  const resp = await fetch(`${GLEAN_API_BASE}/rest/api/v1/agents/search`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'X-Glean-Auth-Type': 'OAUTH',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: query || '' }),
  });

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    console.error(`[Sites:API] Agents search failed`, { status: resp.status, body: text?.slice(0, 300), query });
    throw new Error(`Agents search failed (${resp.status}): ${text}`);
  }

  const data = await resp.json();
  const agents: GleanAgent[] = (data.results || data.agents || []).map(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (a: any) => ({
      id: a.id || a.agent_id || a.agentId,
      name: a.name || a.agentName || 'Unnamed Agent',
      description: a.description || '',
      triggerType: (a.triggerType === 'INPUT_FORM' || a.triggerType === 'input_form')
        ? 'input_form' as const
        : 'chat_message' as const,
    }),
  );

  agentListCache = { agents, timestamp: Date.now() };
  return filterAgents(agents, query);
}

function filterAgents(agents: GleanAgent[], query?: string): GleanAgent[] {
  if (!query?.trim()) return agents;
  const q = query.toLowerCase();
  return agents.filter(
    (a) =>
      a.name.toLowerCase().includes(q) ||
      (a.description || '').toLowerCase().includes(q) ||
      a.id.toLowerCase().includes(q),
  );
}

export async function getAgentSchema(
  agentId: string,
  token: string,
): Promise<AgentSchema> {
  const resp = await fetch(
    `${GLEAN_API_BASE}/rest/api/v1/agents/${agentId}/schemas`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, 'X-Glean-Auth-Type': 'OAUTH' },
    },
  );

  if (!resp.ok) {
    const text = await resp.text().catch(() => '');
    console.error(`[Sites:API] Agent schema fetch failed`, { agentId, status: resp.status, body: text?.slice(0, 300) });
    throw new Error(`Agent schema fetch failed (${resp.status}): ${text}`);
  }

  const data = await resp.json();
  const inputSchemaObj = data.inputSchema || data.input_schema || {};
  const inputSchema: AgentInputField[] = Object.entries(inputSchemaObj).map(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ([fieldName, fieldDef]: [string, any]) => ({
      name: fieldName,
      type: (fieldDef && typeof fieldDef === 'object' ? fieldDef.type : null) || 'string',
      required: (fieldDef && typeof fieldDef === 'object' ? fieldDef.isRequired : null) ?? false,
    }),
  );

  return { input_schema: inputSchema, output_schema: data.outputSchema || null };
}

export async function getAgentById(
  agentId: string,
  token: string,
): Promise<GleanAgent | null> {
  const resp = await fetch(
    `${GLEAN_API_BASE}/rest/api/v1/agents/${agentId}`,
    {
      method: 'GET',
      headers: { Authorization: `Bearer ${token}`, 'X-Glean-Auth-Type': 'OAUTH' },
    },
  );

  if (!resp.ok) {
    console.warn(`[Sites:API] getAgentById(${agentId}) returned ${resp.status}`);
    return null;
  }

  const a = await resp.json();
  return {
    id: a.id || a.agent_id || agentId,
    name: a.name || a.agentName || 'Unnamed Agent',
    description: a.description || '',
    triggerType: (a.triggerType === 'INPUT_FORM' || a.triggerType === 'input_form')
      ? 'input_form' as const
      : 'chat_message' as const,
  };
}

interface AgentCallOptions {
  query?: string;
  input?: Record<string, string>;
}

// ─── Agent dispatch queue (rate limiter) ─────────────────────────────────────
// Glean documents 0.5 req/sec per user token on /agents/runs/wait, but testing
// shows sub-1s is accepted without 429s. The 429 retry logic acts as a safety
// net if Glean pushes back.

const AGENT_DISPATCH_INTERVAL_MS = 250;
let lastAgentDispatch = 0;
const agentQueue: Array<{ resolve: () => void; reject: (err: Error) => void }> = [];
let agentQueueTimer: ReturnType<typeof setTimeout> | null = null;

function processAgentQueue() {
  if (agentQueue.length === 0) {
    agentQueueTimer = null;
    return;
  }
  const now = Date.now();
  const wait = Math.max(0, AGENT_DISPATCH_INTERVAL_MS - (now - lastAgentDispatch));
  agentQueueTimer = setTimeout(() => {
    lastAgentDispatch = Date.now();
    const next = agentQueue.shift();
    if (next) next.resolve();
    processAgentQueue();
  }, wait);
}

function acquireAgentSlot(): Promise<void> {
  const now = Date.now();
  if (agentQueue.length === 0 && now - lastAgentDispatch >= AGENT_DISPATCH_INTERVAL_MS) {
    lastAgentDispatch = now;
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    agentQueue.push({ resolve, reject });
    if (!agentQueueTimer) processAgentQueue();
  });
}

export function resetAgentDispatchQueue(): void {
  while (agentQueue.length > 0) {
    agentQueue.shift()!.reject(new Error('Dispatch cancelled: new run started'));
  }
  if (agentQueueTimer) {
    clearTimeout(agentQueueTimer);
    agentQueueTimer = null;
  }
}

// ─── Agent retry helpers ─────────────────────────────────────────────────────

const AGENT_MAX_RETRIES = 3;
const AGENT_TIMEOUT_THRESHOLD_MS = 550_000; // ~9 min; streaming window is 15 min

/**
 * Read an SSE-framed streaming response from the agent proxy Lambda.
 * Heartbeat lines (`: heartbeat`) are discarded; JSON from `data:` lines is extracted.
 */
async function readSSEResponse(response: Response): Promise<Record<string, unknown>> {
  const body = response.body;
  if (!body) throw new Error('Agent response has no body');

  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
  }

  let jsonStr = '';
  for (const line of buffer.split('\n')) {
    if (line.startsWith('data: ')) {
      jsonStr += line.slice(6);
    }
  }

  jsonStr = jsonStr.trim();
  if (!jsonStr) {
    console.error('[Sites:Agent] SSE buffer had no data: lines. Buffer length:', buffer.length, 'First 500 chars:', buffer.slice(0, 500));
    throw new Error('Empty response from agent service');
  }
  return JSON.parse(jsonStr) as Record<string, unknown>;
}

function agentRetryDelay(attempt: number, retryAfterHeader?: string): number {
  if (retryAfterHeader) {
    const secs = parseInt(retryAfterHeader, 10);
    if (!isNaN(secs) && secs > 0) return Math.min(secs * 1000, RETRY_MAX_MS);
  }
  const ceiling = Math.min(RETRY_BASE_MS * Math.pow(2, attempt + 1), RETRY_MAX_MS);
  return Math.max(1_000, Math.floor(Math.random() * ceiling));
}

export async function callGleanAgent(
  agentId: string,
  _gleanToken: string,
  options?: AgentCallOptions,
): Promise<{ text: string }> {
  const queuedAt = Date.now();
  const queuePos = agentQueue.length;
  if (queuePos > 0) {
    console.debug(`[Sites:Agent] ${agentId} queued (position ${queuePos}, ~${(queuePos * AGENT_DISPATCH_INTERVAL_MS / 1000).toFixed(1)}s wait)`);
  }
  try {
    await acquireAgentSlot();
  } catch (err) {
    const cancelledError = new Error('Agent request was cancelled before it could start.');
    (cancelledError as Error & { cause?: unknown }).cause = err;
    throw cancelledError;
  }

  const waitMs = Date.now() - queuedAt;
  console.debug(`[Sites:Agent] ${agentId} dispatched${waitMs > 100 ? ` (waited ${(waitMs / 1000).toFixed(1)}s in queue)` : ''}`);

  const body: Record<string, unknown> = { agent_id: agentId };
  if (options?.input) body.input = options.input;
  if (options?.query) {
    body.messages = [{
      role: 'USER',
      content: [{ text: options.query, type: 'text' }],
    }];
  }

  const agentApiBase = import.meta.env.VITE_AGENT_API_BASE || '';
  const apiToken = getApiToken();
  const jsonBody = JSON.stringify(body);

  const t0 = Date.now();

  for (let attempt = 0; attempt <= AGENT_MAX_RETRIES; attempt++) {
    try {
      const resp = await fetch(`${agentApiBase}/api/agent-run`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiToken}`,
          'Content-Type': 'application/json',
        },
        body: jsonBody,
      });

      // Edge case: APIGW-level failure before Lambda starts (authorizer, WAF, etc.)
      if (!resp.ok) {
        const errText = await resp.text().catch(() => '');
        console.error(`[Sites:Agent] ${agentId} HTTP ${resp.status} (attempt ${attempt + 1}, ${Date.now() - t0}ms)`, {
          body: errText?.slice(0, 500),
          query: options?.query?.slice(0, 100),
        });
        if (resp.status === 401 || resp.status === 403) {
          throw new Error(
            'Agent request was not authorized. Try refreshing the page. If the problem persists, sign out and back in to re-authorize.',
          );
        }
        if (resp.status === 429 && attempt < AGENT_MAX_RETRIES) {
          const delay = agentRetryDelay(attempt);
          console.warn(`[Sites:Agent] ${agentId} APIGW 429, retrying in ${delay}ms (${attempt + 1}/${AGENT_MAX_RETRIES})`);
          await sleep(delay);
          continue;
        }
        throw classifyHttpError(resp.status, errText, `Agent ${agentId}`);
      }

      // Normal path: streaming 200 from Lambda. Read SSE payload.
      const data = await readSSEResponse(resp);

      // Check for embedded errors (Lambda always returns 200; errors are in payload)
      if (data.error) {
        const status = (data.status as number) || 500;
        const errMsg = data.error as string;
        const details = (data.details as string) || '';

        console.error(`[Sites:Agent] ${agentId} error (status ${status}, attempt ${attempt + 1}, ${Date.now() - t0}ms)`, {
          error: errMsg,
          details: details.slice(0, 500),
          query: options?.query?.slice(0, 100),
        });

        if (status === 401 || status === 403) {
          throw new Error(
            'Agent request was not authorized. Try refreshing the page. If the problem persists, sign out and back in to re-authorize.',
          );
        }

        if (status >= 500 && isGleanTokenPastMidlife() && !hasAttemptedSilentRefresh()) {
          console.warn(`[Sites:Agent] ${agentId} got ${status} with stale token — triggering silent refresh`);
          triggerSilentRefresh().catch(() => {});
          throw new Error(
            'Your Glean session may have expired. Refreshing authentication…',
          );
        }

        if (status === 429 && attempt < AGENT_MAX_RETRIES) {
          const ra = (data.retryAfter as string) || undefined;
          const delay = agentRetryDelay(attempt, ra);
          console.warn(`[Sites:Agent] ${agentId} Glean 429, retrying in ${delay}ms (${attempt + 1}/${AGENT_MAX_RETRIES})`);
          await sleep(delay);
          continue;
        }

        throw classifyHttpError(status, errMsg, `Agent ${agentId}`);
      }

      // Success — Glean response payload
      const result = parseWaitResponse(data);
      console.debug(`[Sites:Agent] ${agentId} OK in ${Date.now() - t0}ms (attempt ${attempt + 1}). Response length: ${result.text.length}`);
      return result;

    } catch (err) {
      if (err instanceof TypeError) {
        const elapsed = Date.now() - t0;
        if (elapsed > AGENT_TIMEOUT_THRESHOLD_MS) {
          console.error(`[Sites:Agent] ${agentId} timed out after ${(elapsed / 1000).toFixed(1)}s`);
          const timeoutError = new Error(
            'Agent timed out. The query may need more time than the server allows — try re-running or simplifying the instruction.',
          );
          (timeoutError as Error & { cause?: unknown }).cause = err;
          throw timeoutError;
        }
        if (attempt < AGENT_MAX_RETRIES) {
          const delay = agentRetryDelay(attempt);
          console.warn(`[Sites:Agent] ${agentId} network error after ${(elapsed / 1000).toFixed(1)}s, retrying in ${delay}ms (${attempt + 1}/${AGENT_MAX_RETRIES})`, err);
          await sleep(delay);
          continue;
        }
      }
      throw err;
    }
  }

  throw new Error('Glean Agent API: exhausted retries. Please re-run this element.');
}

/**
 * Parse the JSON response from /agents/runs/wait.
 * Finds the last GLEAN_AI message and extracts its text content.
 */
function parseWaitResponse(data: Record<string, unknown>): { text: string } {
  const messages = (data.messages || []) as Array<{
    role?: string;
    content?: Array<{ text?: string; type?: string }>;
  }>;

  const aiMessages = messages.filter(
    (m) => m.role === 'GLEAN_AI' || m.role === 'assistant',
  );
  const lastAi = aiMessages[aiMessages.length - 1];
  if (lastAi?.content?.length) {
    const text = lastAi.content
      .filter((c) => c.type === 'TEXT' || c.type === 'text' || !c.type)
      .map((c) => c.text || '')
      .join('\n')
      .trim();
    if (text) return { text };
  }

  console.warn('[Sites:Agent] Agent returned empty response. Message roles:', messages.map((m) => m.role), 'Raw:', JSON.stringify(data).slice(0, 500));
  return { text: 'Agent returned an empty response.' };
}

const AGENT_CACHE_TTL = 15 * 60 * 1000;

export function cachedAgentCall(
  agentId: string,
  token: string,
  cacheKey: string,
  options?: AgentCallOptions,
): Promise<{ text: string }> {
  const entry = cache.get(cacheKey);
  if (entry && Date.now() - entry.timestamp < AGENT_CACHE_TTL) {
    return Promise.resolve({ text: entry.data });
  }

  return callGleanAgent(agentId, token, options).then((result) => {
    if (result.text) {
      cache.set(cacheKey, { data: result.text, timestamp: Date.now() });
    }
    return result;
  });
}

