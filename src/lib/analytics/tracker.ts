/**
 * Client-side analytics tracker.
 *
 * Buffers events and flushes them to POST /api/events in batches.
 * Uses requestIdleCallback to avoid blocking the UI thread during
 * element execution. Errors are silently swallowed — analytics must
 * never degrade the user experience.
 *
 * Server-side events (SITE_CREATE, SITE_DUPLICATE, SITE_SHARE, SITE_PUBLISH)
 * are emitted by Lambda directly and don't need client-side tracking.
 */

import { getApiToken } from "@/lib/api/client";

type ClientEventType = "SITE_RUN" | "SITE_VIEW";

interface QueuedEvent {
  eventType: ClientEventType;
  siteId: string;
  siteName: string;
  metadata?: Record<string, unknown>;
}

const FLUSH_INTERVAL_MS = 2_000;
const MAX_BATCH_SIZE = 25;

const buffer: QueuedEvent[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    const idle =
      typeof requestIdleCallback === "function"
        ? requestIdleCallback
        : (cb: () => void) => setTimeout(cb, 0);
    idle(() => flush());
  }, FLUSH_INTERVAL_MS);
}

async function flush(): Promise<void> {
  if (buffer.length === 0) return;

  const batch = buffer.splice(0, MAX_BATCH_SIZE);
  const token = getApiToken();
  if (!token) return;

  try {
    await fetch("/api/events", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ events: batch }),
    });
  } catch {
    // Swallow — analytics should never block or throw
  }

  // If there are leftover events, schedule another flush
  if (buffer.length > 0) scheduleFlush();
}

export function trackEvent(
  eventType: ClientEventType,
  siteId: string,
  siteName: string,
  metadata?: Record<string, unknown>,
): void {
  buffer.push({ eventType, siteId, siteName, metadata });
  scheduleFlush();
}

/** Flush immediately (call on page unload / visibility change). */
export function flushNow(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  flush();
}

// Flush on page unload
if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") flushNow();
  });
}
