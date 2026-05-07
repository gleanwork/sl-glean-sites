/**
 * Shared utilities for extracting and sanitizing JSON from LLM responses.
 * Used by both element parsers and AI builder prompts to avoid duplication.
 */

/** Replace raw newlines/tabs inside JSON string literals with escape sequences. */
export function sanitizeJsonNewlines(jsonStr: string): string {
  let result = '';
  let inString = false;
  let escaped = false;

  for (let i = 0; i < jsonStr.length; i++) {
    const ch = jsonStr[i];
    if (escaped) { result += ch; escaped = false; continue; }
    if (ch === '\\') { escaped = true; result += ch; continue; }
    if (ch === '"') { inString = !inString; result += ch; continue; }
    if (inString && ch === '\n') { result += '\\n'; continue; }
    if (inString && ch === '\r') { continue; }
    if (inString && ch === '\t') { result += '\\t'; continue; }
    result += ch;
  }
  return result;
}

/** Recursively strip `<ref id="..." />` tags from all string values. */
export function stripRefTags(obj: unknown): void {
  if (typeof obj !== 'object' || obj === null) return;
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

/**
 * Extract JSON from an LLM response that may be wrapped in markdown fences
 * or contain extraneous text. Returns the parsed object or throws.
 */
export function parseJsonRobust(raw: string): unknown {
  const trimmed = raw.trim();

  let cleaned = trimmed;
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```(?:json)?\s*\n?/, '').replace(/\n?```\s*$/, '');
  }

  try { return JSON.parse(cleaned); } catch { /* continue */ }

  const objectMatch = cleaned.match(/\{[\s\S]*\}/);
  if (objectMatch) {
    try { return JSON.parse(objectMatch[0]); } catch { /* continue */ }
    try { return JSON.parse(sanitizeJsonNewlines(objectMatch[0])); } catch { /* continue */ }
  }

  throw new Error('No valid JSON found in AI response');
}
