// ─── Variable System ──────────────────────────────────────────────────────
// Variables use [[ ]] syntax: e.g., [[customer name]], [[department]]

const VARIABLE_REGEX = /\[\[([^\]]+)\]\]/g;

// ─── Variable Color Palette ──────────────────────────────────────────────
// 10 visually distinct colors; variables cycle through them by order of first appearance.

export interface VariableColor {
  bg: string;
  text: string;
  border: string;
  focusRing: string;
}

export const VARIABLE_COLORS: VariableColor[] = [
  { bg: 'bg-violet-500/15', text: 'text-violet-700', border: 'border-violet-300', focusRing: 'focus:ring-violet-300/40 focus:border-violet-400' },
  { bg: 'bg-blue-500/15',   text: 'text-blue-700',   border: 'border-blue-300',   focusRing: 'focus:ring-blue-300/40 focus:border-blue-400' },
  { bg: 'bg-emerald-500/15',text: 'text-emerald-700', border: 'border-emerald-300', focusRing: 'focus:ring-emerald-300/40 focus:border-emerald-400' },
  { bg: 'bg-amber-500/15',  text: 'text-amber-700',  border: 'border-amber-300',  focusRing: 'focus:ring-amber-300/40 focus:border-amber-400' },
  { bg: 'bg-rose-500/15',   text: 'text-rose-700',   border: 'border-rose-300',   focusRing: 'focus:ring-rose-300/40 focus:border-rose-400' },
  { bg: 'bg-cyan-500/15',   text: 'text-cyan-700',   border: 'border-cyan-300',   focusRing: 'focus:ring-cyan-300/40 focus:border-cyan-400' },
  { bg: 'bg-pink-500/15',   text: 'text-pink-700',   border: 'border-pink-300',   focusRing: 'focus:ring-pink-300/40 focus:border-pink-400' },
  { bg: 'bg-teal-500/15',   text: 'text-teal-700',   border: 'border-teal-300',   focusRing: 'focus:ring-teal-300/40 focus:border-teal-400' },
  { bg: 'bg-orange-500/15', text: 'text-orange-700',  border: 'border-orange-300', focusRing: 'focus:ring-orange-300/40 focus:border-orange-400' },
  { bg: 'bg-indigo-500/15', text: 'text-indigo-700',  border: 'border-indigo-300', focusRing: 'focus:ring-indigo-300/40 focus:border-indigo-400' },
];

/**
 * Get a stable color for a variable based on its position in the site-wide variable list.
 * Falls back to first color if the variable isn't found in the list.
 */
export function getVariableColor(varName: string, allVariableNames: string[]): VariableColor {
  const key = varName.toLowerCase();
  const idx = allVariableNames.findIndex((v) => v.toLowerCase() === key);
  return VARIABLE_COLORS[(idx >= 0 ? idx : 0) % VARIABLE_COLORS.length];
}

/**
 * Convert a variable name like "customer_name" or "customer name" to Title Case.
 * e.g., "customer_name" -> "Customer Name", "department" -> "Department"
 */
export function toTitleCase(str: string): string {
  return str
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

/**
 * Extract unique variable names from a string.
 * Returns names in order of first appearance, deduplicated (case-insensitive match).
 */
export function extractVariables(text: string): string[] {
  const seen = new Set<string>();
  const variables: string[] = [];

  let match;
  const regex = new RegExp(VARIABLE_REGEX.source, 'g');
  while ((match = regex.exec(text)) !== null) {
    const name = match[1].trim();
    const key = name.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      variables.push(name);
    }
  }

  return variables;
}

/**
 * Extract variables from all element instructions in a site,
 * plus any extra texts (e.g. site name, description).
 */
export function extractAllVariables(instructions: string[], extraTexts?: string[]): string[] {
  const seen = new Set<string>();
  const variables: string[] = [];

  const allTexts = [...instructions, ...(extraTexts || [])];

  for (const text of allTexts) {
    for (const name of extractVariables(text)) {
      const key = name.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        variables.push(name);
      }
    }
  }

  return variables;
}

/**
 * Check whether any element instruction (or extra text) contains [[variable]] syntax.
 * This is the single source of truth for "does this site use variables?" —
 * it checks element instructions directly, not `site.variables`.
 */
export function computeHasVariables(
  elements: { instruction: string }[],
  extraTexts?: string[],
): boolean {
  const regex = new RegExp(VARIABLE_REGEX.source);
  if (elements.some((e) => regex.test(e.instruction))) return true;
  if (extraTexts?.some((t) => regex.test(t))) return true;
  return false;
}

/**
 * Substitute variable values into a string.
 * If a variable has no value and no default, the brackets are left in place.
 */
export function substituteVariables(
  text: string,
  values: Record<string, string>,
): string {
  return text.replace(VARIABLE_REGEX, (_match, name: string) => {
    const resolved = resolveVariableValue(name, values);
    return resolved !== undefined ? resolved : `[[${name.trim()}]]`;
  });
}

/**
 * Resolve a variable value by name (case-insensitive).
 * Returns the value if found, otherwise undefined.
 */
export function resolveVariableValue(name: string, values: Record<string, string>): string | undefined {
  const trimmed = name.trim();
  if (values[trimmed] !== undefined) return values[trimmed];
  const lower = trimmed.toLowerCase();
  for (const [k, v] of Object.entries(values)) {
    if (k.toLowerCase() === lower) return v;
  }
  return undefined;
}

/**
 * Synchronize a list of elements' variables with the existing variable array.
 * Keeps existing variable metadata (id, defaultValue, description) for known names,
 * creates new entries for newly discovered names.
 */
export function syncVariables(
  elements: { instruction: string }[],
  existingVariables: { id: string; name: string; defaultValue?: string; description?: string }[],
  extraTexts?: string[],
): { id: string; name: string; defaultValue: string; description: string }[] {
  const names = extractAllVariables(elements.map((e) => e.instruction), extraTexts);
  const existingMap = new Map(existingVariables.map((v) => [v.name.toLowerCase(), v]));
  return names.map((name) => {
    const existing = existingMap.get(name.toLowerCase());
    if (existing) return { ...existing, defaultValue: existing.defaultValue || '', description: existing.description || '' };
    return { id: name, name, defaultValue: '', description: '' };
  });
}

/**
 * Parse a string into segments of plain text and variable references.
 * Used by VariableText component for rendering pills.
 */
export interface TextSegment {
  type: 'text' | 'variable';
  content: string;        // raw text or variable name
  resolvedValue?: string; // substituted value (only for type='variable')
}

export function parseVariableSegments(
  text: string,
  values?: Record<string, string>,
): TextSegment[] {
  const segments: TextSegment[] = [];
  const regex = new RegExp(VARIABLE_REGEX.source, 'g');
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(text)) !== null) {
    // Text before the variable
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: text.slice(lastIndex, match.index) });
    }

    const varName = match[1].trim();
    const resolvedValue = values ? resolveVariableValue(varName, values) : undefined;

    segments.push({
      type: 'variable',
      content: varName,
      resolvedValue,
    });

    lastIndex = match.index + match[0].length;
  }

  // Remaining text after last variable
  if (lastIndex < text.length) {
    segments.push({ type: 'text', content: text.slice(lastIndex) });
  }

  return segments;
}
