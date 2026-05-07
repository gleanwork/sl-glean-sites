/**
 * Shared types for Lambda handlers.
 * Kept separate from the frontend `src/lib/types/` — the API layer should not
 * import from the frontend, and vice versa. These types model the DynamoDB
 * items and API request/response shapes.
 */

// ─── Event types ──────────────────────────────────────────────────────────────

export type EventType =
  | "SITE_RUN"
  | "SITE_VIEW"
  | "SITE_CREATE"
  | "SITE_DUPLICATE"
  | "SITE_SHARE"
  | "SITE_PUBLISH";

// ─── Sites table item ─────────────────────────────────────────────────────────

export interface SiteItem {
  siteId: string;
  name: string;
  description?: string;
  visibility: "private" | "shared" | "published";
  elements: unknown[];
  layout: unknown[];
  variables: unknown[];
  authorId: string;
  authorName: string;
  forkedFrom?: string;
  createdAt: string;
  updatedAt: string;
  /** Sparse attribute — only set when visibility = "published" */
  publishedPK?: string;
  /** Sparse attribute — only set for centrally-managed template sites */
  isTemplate?: boolean;
  /** Sparse GSI key — set to "TEMPLATE" when isTemplate = true */
  templatePK?: string;
  /** Author-published runs that subscribers can use */
  publishedRuns?: Array<{
    id: string;
    name: string;
    values: Record<string, string>;
    publishedAt: string;
  }>;
  /** Snapshot of the site content visible to subscribers. Updated on explicit Publish. */
  publishedSnapshot?: {
    name: string;
    description?: string;
    elements: unknown[];
    layout: unknown[];
    variables: unknown[];
    publishedRuns?: Array<{ id: string; name: string; values: Record<string, string>; publishedAt: string }>;
    publishedAt: string;
  };
  /** Lifetime counters */
  totalRuns?: number;
  totalViews?: number;
  lastRunAt?: string;
  lastRunBy?: string;
}

// ─── UserData table items ─────────────────────────────────────────────────────

export interface ProfileData {
  userName: string;
  email: string;
  firstSeen: string;
  lastActive: string;
  totalRuns: number;
  sitesCreated: number;
}

export interface BookmarkData {
  addedAt: string;
}

export interface ShareData {
  sharedBy: string;
  sharedByName: string;
  sharedAt: string;
}

export interface SavedRunData {
  name: string;
  values: Record<string, string>;
  createdAt: string;
  lastUsedAt: string;
}

export interface UserDataItem {
  userId: string;
  sk: string;
  data: ProfileData | BookmarkData | ShareData | SavedRunData | Record<string, unknown>;
  createdAt: string;
  ttl?: number;
  /** Sparse — only on SHARE records, for SharesBySite GSI */
  siteId?: string;
  /** Sparse — only on PROFILE records, for AllUsers GSI */
  profilePK?: string;
  /** Sparse — only on PROFILE records */
  lastActive?: string;
}

// ─── Events table items ───────────────────────────────────────────────────────

export interface RawEventItem {
  pk: string;       // eventType
  sk: string;       // timestamp#eventId
  userId: string;
  userName: string;
  siteId: string;
  siteName: string;
  metadata?: Record<string, unknown>;
  ttl: number;
}

export interface DailyAggregateItem {
  pk: string;       // DAILY#GLOBAL | DAILY#SITE#<id> | DAILY#USER#<id>
  sk: string;       // date string YYYY-MM-DD
  totalRuns?: number;
  totalViews?: number;
  activeUsers?: Set<string>;
  newSites?: number;
  shares?: number;
  publishes?: number;
  runs?: number;
  views?: number;
  uniqueUsers?: Set<string>;
  sitesRun?: Set<string>;
}

// ─── API request bodies ───────────────────────────────────────────────────────

export interface CreateSiteBody {
  name: string;
  description?: string;
  elements?: unknown[];
  layout?: unknown[];
  variables?: unknown[];
}

export interface UpdateSiteBody {
  name?: string;
  description?: string;
  elements?: unknown[];
  layout?: unknown[];
  variables?: unknown[];
  publishedRuns?: Array<{
    id: string;
    name: string;
    values: Record<string, string>;
    publishedAt: string;
  }>;
  publishedSnapshot?: {
    name: string;
    description?: string;
    elements: unknown[];
    layout: unknown[];
    variables: unknown[];
    publishedRuns?: Array<{ id: string; name: string; values: Record<string, string>; publishedAt: string }>;
    publishedAt: string;
  };
}

export interface SetVisibilityBody {
  visibility: "private" | "shared" | "published";
}

export interface ShareSiteBody {
  userId: string;
  userName: string;
}

export interface SaveRunBody {
  name: string;
  values: Record<string, string>;
}

export interface TrackEventsBody {
  events: Array<{
    eventType: EventType;
    siteId: string;
    siteName: string;
    metadata?: Record<string, unknown>;
  }>;
}

// ─── Caller identity extracted from Glean JWT ────────────────────────────────

export interface CallerIdentity {
  userId: string;   // Glean JWT sub or email
  email: string;
  displayName: string;
  /** Deprecated: no longer populated from tokens. Admin check uses ADMIN_EMAILS config. */
  groups: string[];
}
