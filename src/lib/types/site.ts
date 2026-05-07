import type { DataType, DataTypeConfig, ElementResultData } from './data-types';

// ─── Variable ────────────────────────────────────────────────────────────────

export interface Variable {
  id: string;
  name: string;           // e.g., "customer name" (without brackets)
  defaultValue?: string;
  description?: string;   // Hint text for the input form
}

// ─── Element Result ──────────────────────────────────────────────────────────

export interface ElementResult {
  success: boolean;
  data: ElementResultData | null;
  rawPrompt?: string;
  rawResponse: string;
  error?: string;
  isEmpty?: boolean;
  timestamp: string;
}

// ─── Element ─────────────────────────────────────────────────────────────────

export interface SiteElement {
  id: string;
  title?: string;               // Semantic label (e.g., "Key Metrics", "Open Tickets")
  instruction: string;          // The prompt text (may contain [[variables]])
  dataType: DataType;
  dataTypeConfig: DataTypeConfig;
  customExplanation?: string;   // User's custom data type explanation
  customPromptOverride?: string; // Full prompt override — bypasses assemblePrompt when set
  mcpTool?: string;             // Use a specific MCP tool instead of chat (e.g. "meeting_lookup")
  lastResult?: ElementResult;
  lastRunAt?: string;
}

// ─── Layout Item ─────────────────────────────────────────────────────────────
// Matches react-grid-layout's LayoutItem interface

export interface SiteLayoutItem {
  i: string;    // matches element id
  x: number;
  y: number;
  w: number;
  h: number;
  minW?: number;
  minH?: number;
}

// ─── Saved Run (Variable Preset) ─────────────────────────────────────────────
// Now stored per-user in UserData table, not on the Site object.

export interface SavedRun {
  id: string;
  name: string;                      // e.g., "Nationwide - Q1"
  values: Record<string, string>;    // e.g., { "customer": "Nationwide", "timeframe": "3 months" }
  createdAt: string;
  lastUsedAt: string;
}

// ─── Published Run (shared variable preset) ──────────────────────────────────
// Stored on the SiteItem. Author publishes specific runs so subscribers can use them.

export interface PublishedRun {
  id: string;
  name: string;
  values: Record<string, string>;
  publishedAt: string;
}

// ─── Published Snapshot ──────────────────────────────────────────────────────
// Frozen copy of the site content visible to subscribers. Updated on explicit Publish.

export interface PublishedSnapshot {
  name: string;
  description?: string;
  elements: SiteElement[];
  layout: SiteLayoutItem[];
  variables: Variable[];
  publishedRuns?: PublishedRun[];
  publishedAt: string;
}

// ─── Site ────────────────────────────────────────────────────────────────────

export type SiteVisibility = 'private' | 'shared' | 'published';

export interface SiteShareRecord {
  userId: string;
  userName: string;
  sharedAt: string;
}

export interface Site {
  id: string;
  /** Server-assigned UUID — differs from `id` for locally-created sites. Used for all API calls. */
  apiId?: string;
  name: string;
  description?: string;
  visibility: SiteVisibility;
  variables: Variable[];
  elements: SiteElement[];
  layout: SiteLayoutItem[];
  authorId: string;
  authorName: string;
  forkedFrom?: string;
  isTemplate?: boolean;
  publishedRuns?: PublishedRun[];
  publishedSnapshot?: PublishedSnapshot;
  createdAt: string;
  updatedAt: string;
  // Analytics counters (from API, read-only on frontend)
  totalRuns?: number;
  totalViews?: number;
  lastRunAt?: string;
  lastRunBy?: string;
  // Cached share records (localStorage cache, authoritative in DynamoDB)
  sharedWith?: SiteShareRecord[];
  // UI-only state (in-memory, not persisted to API)
  lastRunVariables?: Record<string, string>;
  lastActiveRunId?: string;
  lastActiveRunName?: string;
}
