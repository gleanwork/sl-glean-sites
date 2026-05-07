/**
 * Lightweight request body validation for Lambda handlers.
 * Keeps the bundle small — no external dependencies.
 */

const MAX_NAME_LENGTH = 200;
const MAX_DESCRIPTION_LENGTH = 2000;
const MAX_ELEMENTS = 20;
const MAX_VARIABLES = 50;
const MAX_EVENTS_PER_BATCH = 25;
const MAX_RUN_NAME_LENGTH = 200;
const MAX_RUN_VALUES = 50;
const MAX_PUBLISHED_RUNS = 20;

export interface ValidationResult {
  ok: boolean;
  error?: string;
}

function fail(error: string): ValidationResult {
  return { ok: false, error };
}

const valid: ValidationResult = { ok: true };

export function validateCreateSite(body: Record<string, unknown>): ValidationResult {
  if (typeof body.name !== "string" || !body.name.trim()) return fail("name is required");
  if (body.name.length > MAX_NAME_LENGTH) return fail(`name must be at most ${MAX_NAME_LENGTH} characters`);
  if (body.description !== undefined && typeof body.description !== "string") return fail("description must be a string");
  if (typeof body.description === "string" && body.description.length > MAX_DESCRIPTION_LENGTH)
    return fail(`description must be at most ${MAX_DESCRIPTION_LENGTH} characters`);
  if (body.elements !== undefined && !Array.isArray(body.elements)) return fail("elements must be an array");
  if (Array.isArray(body.elements) && body.elements.length > MAX_ELEMENTS)
    return fail(`elements must have at most ${MAX_ELEMENTS} items`);
  if (body.layout !== undefined && !Array.isArray(body.layout)) return fail("layout must be an array");
  if (body.variables !== undefined && !Array.isArray(body.variables)) return fail("variables must be an array");
  if (Array.isArray(body.variables) && body.variables.length > MAX_VARIABLES)
    return fail(`variables must have at most ${MAX_VARIABLES} items`);
  return valid;
}

export function validateUpdateSite(body: Record<string, unknown>): ValidationResult {
  if (body.name !== undefined) {
    if (typeof body.name !== "string") return fail("name must be a string");
    if (body.name.length > MAX_NAME_LENGTH) return fail(`name must be at most ${MAX_NAME_LENGTH} characters`);
  }
  if (body.description !== undefined && typeof body.description !== "string") return fail("description must be a string");
  if (typeof body.description === "string" && body.description.length > MAX_DESCRIPTION_LENGTH)
    return fail(`description must be at most ${MAX_DESCRIPTION_LENGTH} characters`);
  if (body.elements !== undefined && !Array.isArray(body.elements)) return fail("elements must be an array");
  if (Array.isArray(body.elements) && body.elements.length > MAX_ELEMENTS)
    return fail(`elements must have at most ${MAX_ELEMENTS} items`);
  if (body.layout !== undefined && !Array.isArray(body.layout)) return fail("layout must be an array");
  if (body.variables !== undefined && !Array.isArray(body.variables)) return fail("variables must be an array");
  if (Array.isArray(body.variables) && body.variables.length > MAX_VARIABLES)
    return fail(`variables must have at most ${MAX_VARIABLES} items`);
  if (body.publishedRuns !== undefined && !Array.isArray(body.publishedRuns))
    return fail("publishedRuns must be an array");
  if (Array.isArray(body.publishedRuns) && body.publishedRuns.length > MAX_PUBLISHED_RUNS)
    return fail(`publishedRuns must have at most ${MAX_PUBLISHED_RUNS} items`);
  if (body.publishedSnapshot !== undefined) {
    if (typeof body.publishedSnapshot !== "object" || body.publishedSnapshot === null || Array.isArray(body.publishedSnapshot))
      return fail("publishedSnapshot must be an object");
    const snap = body.publishedSnapshot as Record<string, unknown>;
    if (typeof snap.publishedAt !== "string" || !snap.publishedAt)
      return fail("publishedSnapshot.publishedAt is required");
  }
  return valid;
}

export function validateSetVisibility(body: Record<string, unknown>): ValidationResult {
  if (!["private", "shared", "published"].includes(body.visibility as string))
    return fail('visibility must be "private", "shared", or "published"');
  return valid;
}

export function validateShareSite(body: Record<string, unknown>, callerId?: string): ValidationResult {
  if (typeof body.userId !== "string" || !body.userId.trim()) return fail("userId is required");
  if (typeof body.userName !== "string" || !body.userName.trim()) return fail("userName is required");
  if ((body.userName as string).length > MAX_NAME_LENGTH) return fail(`userName must be at most ${MAX_NAME_LENGTH} characters`);
  if (callerId && body.userId === callerId) return fail("cannot share a site with yourself");
  return valid;
}

export function validateSaveRun(body: Record<string, unknown>): ValidationResult {
  if (typeof body.name !== "string" || !body.name.trim()) return fail("name is required");
  if (body.name.length > MAX_RUN_NAME_LENGTH)
    return fail(`name must be at most ${MAX_RUN_NAME_LENGTH} characters`);
  if (!body.values || typeof body.values !== "object" || Array.isArray(body.values))
    return fail("values must be an object");
  if (Object.keys(body.values as object).length > MAX_RUN_VALUES)
    return fail(`values must have at most ${MAX_RUN_VALUES} entries`);
  return valid;
}

const ALLOWED_EVENT_TYPES = new Set([
  "SITE_RUN",
  "SITE_VIEW",
]);

export function validateTrackEvents(body: Record<string, unknown>): ValidationResult {
  if (!Array.isArray(body.events) || body.events.length === 0)
    return fail("events array is required");
  if (body.events.length > MAX_EVENTS_PER_BATCH)
    return fail(`Maximum ${MAX_EVENTS_PER_BATCH} events per batch`);
  for (const ev of body.events) {
    if (typeof ev !== "object" || ev === null) return fail("each event must be an object");
    const e = ev as Record<string, unknown>;
    if (typeof e.eventType !== "string" || !ALLOWED_EVENT_TYPES.has(e.eventType))
      return fail(`invalid eventType: ${String(e.eventType)}`);
    if (typeof e.siteId !== "string" || !e.siteId.trim())
      return fail("siteId is required");
    if (typeof e.siteName !== "string")
      return fail("siteName must be a string");
  }
  return valid;
}
