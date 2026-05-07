import type {
  DataType, ElementResultData,
  MetricResult, TableResult, BarGraphResult, PieChartResult, LineGraphResult,
  ListResult, TiledListResult, DocumentListResult, TicketListResult,
  ActivityFeedResult, PeopleGridResult, FreeTextResult, GleanAgentResult,
} from '@/lib/types/data-types';
import { dataTypeSchemas } from '@/lib/data-types/schemas';

export interface ParseResult {
  success: boolean;
  data: ElementResultData;
  error?: string;
  isEmpty?: boolean;
}

/**
 * Detect whether a successfully-parsed result is actually a "no data found"
 * sentinel from the agent. Each agent uses a different format for empty
 * responses; this normalizes the detection.
 */
export function detectEmptyResult(data: ElementResultData): boolean {
  switch (data.type) {
    case 'metric': {
      const d = data as MetricResult;
      return d.value === '-' || d.value === '' ||
        (d.label?.toLowerCase().includes('no data') ?? false);
    }
    case 'table': {
      const d = data as TableResult;
      return d.rows.length === 0 ||
        (d.rows.length === 1 && d.columns.length === 1 &&
         d.rows[0][0].toLowerCase().includes('no matching'));
    }
    case 'bar_graph': return (data as BarGraphResult).data.length === 0;
    case 'pie_chart': return (data as PieChartResult).data.length === 0;
    case 'line_graph': return (data as LineGraphResult).series.length === 0;
    case 'numbered_list':
    case 'bulleted_list': return (data as ListResult).items.length === 0;
    case 'tiled_list': {
      const d = data as TiledListResult;
      return d.tiles.length === 0 ||
        (d.tiles.length === 1 && d.tiles[0].label.toLowerCase().includes('no data'));
    }
    case 'document_list': return (data as DocumentListResult).documents.length === 0;
    case 'ticket_list': return (data as TicketListResult).tickets.length === 0;
    case 'activity_feed': return (data as ActivityFeedResult).items.length === 0;
    case 'people_grid': return (data as PeopleGridResult).people.length === 0;
    case 'free_text': return !(data as FreeTextResult).content.trim();
    case 'glean_agent': return !(data as GleanAgentResult).content.trim();
    default: return false;
  }
}

/**
 * Parse a raw Glean response string into typed element result data.
 * Tries JSON extraction + Zod validation, falls back to free text.
 */
export function parseElementResponse(
  raw: string,
  expectedType: DataType,
): ParseResult {
  // Step 1: Try to extract JSON from the response
  const json = extractJson(raw);

  if (json !== null) {
    stripRefTags(json);

    // Step 2: Validate against the expected schema
    const schema = dataTypeSchemas[expectedType];
    const result = schema.safeParse(json);

    if (result.success) {
      const data = result.data as ElementResultData;
      return { success: true, data, isEmpty: detectEmptyResult(data) };
    }

    console.warn(`[Sites:Parse] Schema validation failed for "${expectedType}". Zod errors:`, result.error.issues.slice(0, 5));
    console.debug(`[Sites:Parse] Raw JSON (first 500 chars):`, JSON.stringify(json).slice(0, 500));

    const coerced = attemptCoercion(json, expectedType);
    if (coerced) {
      console.debug(`[Sites:Parse] Coercion succeeded for "${expectedType}"`);
      return { success: true, data: coerced, isEmpty: detectEmptyResult(coerced) };
    }

    if (typeof json === 'object' && json !== null && 'content' in json) {
      const obj = json as Record<string, unknown>;
      if (typeof obj.content === 'string') {
        console.warn(`[Sites:Parse] Falling back to free_text extraction from "content" field (expected ${expectedType})`);
        const data: ElementResultData = {
          type: 'free_text' as const,
          content: obj.content,
          sources: Array.isArray(obj.sources) ? obj.sources : [],
        };
        return { success: true, data, isEmpty: detectEmptyResult(data) };
      }
    }

    console.error(`[Sites:Parse] All parsing strategies failed for "${expectedType}". Showing raw as free_text. Raw length: ${raw.length}`);
    return {
      success: false,
      data: { type: 'free_text', content: raw, sources: [] },
      error: `Response didn't match expected ${expectedType} schema. Showing as text.`,
    };
  }

  console.warn(`[Sites:Parse] No JSON found in response for "${expectedType}". Raw (first 300 chars):`, raw.slice(0, 300));

  const contentExtracted = extractFreeTextContent(raw);
  if (contentExtracted) {
    console.debug(`[Sites:Parse] Extracted free_text "content" field from non-JSON response`);
    return { success: true, data: contentExtracted, isEmpty: detectEmptyResult(contentExtracted) };
  }

  if (!raw.trim()) {
    console.error(`[Sites:Parse] Empty response from Glean for "${expectedType}"`);
  }

  return {
    success: raw.trim().length > 0,
    data: { type: 'free_text', content: raw || 'No response received.', sources: [] },
    error: raw.trim().length > 0 ? undefined : 'Empty response from Glean.',
    isEmpty: !raw.trim(),
  };
}

/**
 * Extract JSON from a string that may contain markdown fences or other text.
 * Includes fallback strategies for JSON with raw newlines in string values.
 */
function extractJson(text: string): unknown | null {
  const trimmed = text.trim();

  // Strip markdown code fences
  let cleaned = trimmed;
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }

  // Try direct parse
  try {
    return JSON.parse(cleaned);
  } catch {
    // continue
  }

  // Try to find JSON object in the text
  const objectMatch = cleaned.match(/\{[\s\S]*\}/);
  if (objectMatch) {
    try {
      return JSON.parse(objectMatch[0]);
    } catch {
      // If JSON.parse fails, try sanitizing raw newlines inside string values
      try {
        const sanitized = sanitizeJsonNewlines(objectMatch[0]);
        return JSON.parse(sanitized);
      } catch {
        // continue
      }
    }
  }

  // Try to find JSON array
  const arrayMatch = cleaned.match(/\[[\s\S]*\]/);
  if (arrayMatch) {
    try {
      return JSON.parse(arrayMatch[0]);
    } catch {
      // continue
    }
  }

  return null;
}

/**
 * Attempt to fix raw newlines inside JSON string values.
 * JSON spec requires newlines in strings to be escaped as \n, but LLMs
 * sometimes emit actual newline characters inside string values.
 */
function sanitizeJsonNewlines(jsonStr: string): string {
  // Replace actual newlines that appear inside JSON string values with \n
  // Walk the string: when inside a quoted string (not escaped), replace \n with \\n
  let result = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < jsonStr.length; i++) {
    const ch = jsonStr[i];

    if (escaped) {
      result += ch;
      escaped = false;
      continue;
    }

    if (ch === '\\') {
      escaped = true;
      result += ch;
      continue;
    }

    if (ch === '"') {
      inString = !inString;
      result += ch;
      continue;
    }

    if (inString && ch === '\n') {
      result += '\\n';
      continue;
    }

    if (inString && ch === '\r') {
      continue; // skip carriage returns inside strings
    }

    if (inString && ch === '\t') {
      result += '\\t';
      continue;
    }

    result += ch;
  }

  return result;
}

/**
 * Last-resort extraction: if the raw string contains a "content" field typical
 * of a free_text JSON response, pull out the content even if JSON.parse fails.
 * This handles cases where the LLM returns JSON with embedded raw newlines or
 * other characters that break the parser.
 */
function extractFreeTextContent(raw: string): ElementResultData | null {
  // Look for "content": "..." pattern — grab everything between the first
  // "content": " and the closing quote before "sources" or end of object
  const contentStart = raw.indexOf('"content"');
  if (contentStart === -1) return null;

  const colonPos = raw.indexOf(':', contentStart + 9);
  if (colonPos === -1) return null;

  // Find the opening quote of the content value
  const openQuote = raw.indexOf('"', colonPos + 1);
  if (openQuote === -1) return null;

  // Walk forward to find the matching close quote (accounting for escapes)
  let i = openQuote + 1;
  let content = '';
  while (i < raw.length) {
    if (raw[i] === '\\' && i + 1 < raw.length) {
      // Handle escape sequences
      const next = raw[i + 1];
      if (next === 'n') { content += '\n'; i += 2; continue; }
      if (next === 't') { content += '\t'; i += 2; continue; }
      if (next === '"') { content += '"'; i += 2; continue; }
      if (next === '\\') { content += '\\'; i += 2; continue; }
      content += raw[i + 1];
      i += 2;
      continue;
    }
    if (raw[i] === '"') break; // end of string value
    content += raw[i];
    i++;
  }

  if (content.length > 0) {
    return {
      type: 'free_text',
      content,
      sources: [],
    };
  }

  return null;
}

/**
 * Recursively strip Glean-specific <ref id="..."/> tags from string values in parsed JSON.
 */
function stripRefTags(obj: unknown): void {
  if (typeof obj === 'object' && obj !== null) {
    const record = obj as Record<string, unknown>;
    for (const key of Object.keys(record)) {
      if (typeof record[key] === 'string') {
        record[key] = (record[key] as string).replace(/<ref\s+id="[^"]*"\s*\/>/g, '');
      } else if (typeof record[key] === 'object' && record[key] !== null) {
        stripRefTags(record[key]);
      }
    }
    if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i++) {
        if (typeof obj[i] === 'string') {
          obj[i] = (obj[i] as string).replace(/<ref\s+id="[^"]*"\s*\/>/g, '');
        } else if (typeof obj[i] === 'object' && obj[i] !== null) {
          stripRefTags(obj[i]);
        }
      }
    }
  }
}

/**
 * Strip markdown link syntax `[text](url)` → extract the url portion.
 * Falls back to extracting the text portion if the url is a mailto: link.
 */
function stripMarkdownLink(value: string): string {
  const match = value.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  if (!match) return value;
  const [, text, href] = match;
  if (href.startsWith('mailto:')) return text;
  return href;
}

/**
 * Attempt to coerce a parsed JSON object into the expected schema shape.
 */
function attemptCoercion(
  json: unknown,
  expectedType: DataType,
): ElementResultData | null {
  if (typeof json !== 'object' || json === null) return null;
  const obj = json as Record<string, unknown>;

  if (!obj.type) {
    obj.type = expectedType;
  }

  if (expectedType === 'table' && 'rows' in obj) {
    if (typeof obj.rows === 'string') {
      obj.rows = [[obj.rows]];
      if (!Array.isArray(obj.columns) || obj.columns.length !== 1) {
        obj.columns = ['Result'];
      }
    } else if (Array.isArray(obj.rows) && obj.rows.length > 0 && typeof obj.rows[0] === 'string') {
      obj.rows = (obj.rows as string[]).map((r) => [r]);
    }
  }

  if (expectedType === 'metric' && 'value' in obj) {
    if (typeof obj.value === 'number') {
      obj.value = String(obj.value);
    }
  }

  if ((expectedType === 'bar_graph' || expectedType === 'pie_chart') && Array.isArray(obj.data)) {
    obj.data = (obj.data as Record<string, unknown>[]).map((d) => ({
      ...d,
      value: typeof d.value === 'string' ? parseFloat(d.value as string) || 0 : d.value,
    }));
  }

  if (expectedType === 'line_graph' && Array.isArray(obj.series)) {
    obj.series = (obj.series as Record<string, unknown>[]).map((s) => ({
      ...s,
      data: Array.isArray(s.data)
        ? (s.data as Record<string, unknown>[]).map((d) => ({
            ...d,
            y: typeof d.y === 'string' ? parseFloat(d.y as string) || 0 : d.y,
          }))
        : s.data,
    }));
  }

  if ((expectedType === 'numbered_list' || expectedType === 'bulleted_list') && Array.isArray(obj.items)) {
    obj.items = (obj.items as unknown[]).map((item) => {
      if (typeof item === 'string') return { text: item };
      const it = item as Record<string, unknown>;
      if (typeof it.url === 'string') it.url = stripMarkdownLink(it.url);
      return it;
    });
  }

  if (expectedType === 'tiled_list' && Array.isArray(obj.tiles)) {
    obj.tiles = (obj.tiles as unknown[]).map((tile) => {
      if (typeof tile === 'string') return { label: tile, value: '-' };
      const t = tile as Record<string, unknown>;
      if (typeof t.url === 'string') t.url = stripMarkdownLink(t.url);
      return t;
    });
  }

  if (expectedType === 'activity_feed' && Array.isArray(obj.items)) {
    obj.items = (obj.items as Record<string, unknown>[]).map((item, i) => ({
      ...item,
      id: typeof item.id === 'string' ? parseInt(item.id as string, 10) || i + 1 : (item.id ?? i + 1),
      url: typeof item.url === 'string' ? stripMarkdownLink(item.url) : item.url,
    }));
  }

  if (expectedType === 'document_list' && Array.isArray(obj.documents)) {
    obj.documents = (obj.documents as Record<string, unknown>[]).map((doc) => ({
      ...doc,
      url: typeof doc.url === 'string' ? stripMarkdownLink(doc.url) : doc.url,
    }));
  }

  if (expectedType === 'ticket_list' && Array.isArray(obj.tickets)) {
    obj.tickets = (obj.tickets as Record<string, unknown>[]).map((ticket) => ({
      ...ticket,
      url: typeof ticket.url === 'string' ? stripMarkdownLink(ticket.url) : ticket.url,
    }));
  }

  if (expectedType === 'people_grid' && Array.isArray(obj.people)) {
    obj.people = (obj.people as Record<string, unknown>[]).map((p, i) => ({
      ...p,
      id: typeof p.id === 'string' ? parseInt(p.id as string, 10) || i + 1 : (p.id ?? i + 1),
      email: typeof p.email === 'string' ? stripMarkdownLink(p.email) : p.email,
      url: typeof p.url === 'string' ? stripMarkdownLink(p.url) : p.url,
    }));
  }

  const schema = dataTypeSchemas[expectedType];
  const result = schema.safeParse(obj);
  if (result.success) return result.data as ElementResultData;

  return null;
}
