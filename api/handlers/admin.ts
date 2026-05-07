/**
 * Admin Lambda handler — read-only queries for the admin dashboard.
 * Gated by email-based admin whitelist (ADMIN_EMAILS env + DynamoDB config).
 *
 * Routes:
 *   GET /api/admin/dashboard                    — aggregated dashboard metrics
 *   GET /api/admin/sites                        — all sites with usage stats
 *   GET /api/admin/sites/:siteId/activity       — event timeline for a site
 *   GET /api/admin/users                        — all users (PROFILE records)
 *   GET /api/admin/users/:userId/activity       — event timeline for a user
 *   GET /api/admin/events                       — raw event stream with filters
 */

import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, SITES_TABLE, USER_DATA_TABLE, EVENTS_TABLE } from "../lib/dynamo";
import { extractCaller, isAdmin } from "../lib/auth";
import { ok, badRequest, forbidden, serverError, parseCursor, setRequestOrigin } from "../lib/response";
import { createLogger } from "../lib/logger";

const log = createLogger("admin");

export const handler = async (
  event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> => {
  try {
    setRequestOrigin(event.headers?.origin || event.headers?.Origin);
    const caller = extractCaller(event);
    if (!(await isAdmin(caller))) return forbidden("Admin access required");

    const method = event.httpMethod;
    const path = event.resource;
    const siteId = event.pathParameters?.siteId;
    const userId = event.pathParameters?.userId;

    if (path === "/api/admin/dashboard" && method === "GET") return dashboard(event);
    if (path === "/api/admin/sites" && method === "GET") return listAllSites(event);
    if (path === "/api/admin/sites/{siteId}/activity" && method === "GET")
      return siteActivity(siteId!, event);
    if (path === "/api/admin/users" && method === "GET") return listAllUsers(event);
    if (path === "/api/admin/users/{userId}/activity" && method === "GET")
      return userActivity(userId!, event);
    if (path === "/api/admin/events" && method === "GET") return listEvents(event);

    return badRequest(`Unknown route: ${method} ${path}`);
  } catch (err) {
    log.error("Unhandled error", err, { method: event.httpMethod, path: event.resource });
    return serverError();
  }
};

// ─── Dashboard ──────────────────────────────────────────────────────────────

async function dashboard(event: APIGatewayProxyEvent) {
  const days = Math.min(Number(event.queryStringParameters?.days) || 30, 365);
  const endDate = new Date();
  const startDate = new Date();
  startDate.setDate(endDate.getDate() - days);

  const startKey = startDate.toISOString().slice(0, 10);
  const endKey = endDate.toISOString().slice(0, 10);

  // Query DAILY#GLOBAL aggregates for the window
  const globalResult = await ddb.send(
    new QueryCommand({
      TableName: EVENTS_TABLE,
      KeyConditionExpression: "pk = :pk AND sk BETWEEN :start AND :end",
      ExpressionAttributeValues: {
        ":pk": "DAILY#GLOBAL",
        ":start": startKey,
        ":end": endKey,
      },
    }),
  );

  const dailyRecords = globalResult.Items ?? [];

  // Aggregate across the window
  let totalRuns = 0;
  let totalViews = 0;
  let newSites = 0;
  let totalShares = 0;
  let totalPublishes = 0;
  const activeUserSet = new Set<string>();

  for (const rec of dailyRecords) {
    totalRuns += (rec.totalRuns as number) || 0;
    totalViews += (rec.totalViews as number) || 0;
    newSites += (rec.newSites as number) || 0;
    totalShares += (rec.shares as number) || 0;
    totalPublishes += (rec.publishes as number) || 0;
    if (rec.activeUsers) {
      // DynamoDB document client returns SS as Set<string> or string[]
      const users = rec.activeUsers instanceof Set
        ? rec.activeUsers
        : new Set(Array.isArray(rec.activeUsers) ? rec.activeUsers : []);
      for (const u of users) activeUserSet.add(u);
    }
  }

  // Total sites count
  const sitesCount = await ddb.send(
    new ScanCommand({
      TableName: SITES_TABLE,
      Select: "COUNT",
    }),
  );

  return ok({
    period: { days, start: startKey, end: endKey },
    totalSites: sitesCount.Count ?? 0,
    totalRuns,
    totalViews,
    activeUsers: activeUserSet.size,
    newSites,
    shares: totalShares,
    publishes: totalPublishes,
    daily: dailyRecords.map((r) => ({
      date: r.sk,
      runs: r.totalRuns || 0,
      views: r.totalViews || 0,
      activeUsers: r.activeUsers instanceof Set ? r.activeUsers.size : (Array.isArray(r.activeUsers) ? r.activeUsers.length : 0),
      newSites: r.newSites || 0,
      shares: r.shares || 0,
      publishes: r.publishes || 0,
    })),
  });
}

// ─── All sites ──────────────────────────────────────────────────────────────

async function listAllSites(_event: APIGatewayProxyEvent) {
  const allItems: Record<string, unknown>[] = [];
  let startKey: Record<string, unknown> | undefined;

  do {
    const result = await ddb.send(
      new ScanCommand({
        TableName: SITES_TABLE,
        FilterExpression: "attribute_exists(#n)",
        ExpressionAttributeNames: { "#n": "name" },
        ExclusiveStartKey: startKey,
      }),
    );
    allItems.push(...(result.Items ?? []));
    startKey = result.LastEvaluatedKey;
  } while (startKey);

  return ok({ sites: allItems, cursor: null });
}

// ─── Site activity drill-down ───────────────────────────────────────────────

async function siteActivity(siteId: string, event: APIGatewayProxyEvent) {
  const limit = Math.min(Number(event.queryStringParameters?.limit) || 50, 200);
  const window = resolveActivityWindow(event);

  const result = await ddb.send(
    new QueryCommand({
      TableName: EVENTS_TABLE,
      IndexName: "EventsBySite",
      KeyConditionExpression: "siteId = :sid AND sk BETWEEN :after AND :before",
      ExpressionAttributeValues: {
        ":sid": siteId,
        ":after": window.afterIso,
        ":before": window.beforeIso,
      },
      ScanIndexForward: false,
      Limit: limit,
    }),
  );

  return ok({
    events: mapRawEvents(result.Items ?? []),
    dailyRuns: await fetchDailyRuns(`DAILY#SITE#${siteId}`, window.startDate, window.endDate),
  });
}

// ─── All users ──────────────────────────────────────────────────────────────

async function listAllUsers(_event: APIGatewayProxyEvent) {
  const allUsers: Record<string, unknown>[] = [];
  let startKey: Record<string, unknown> | undefined;

  do {
    const result = await ddb.send(
      new QueryCommand({
        TableName: USER_DATA_TABLE,
        IndexName: "AllUsers",
        KeyConditionExpression: "profilePK = :pk",
        ExpressionAttributeValues: { ":pk": "PROFILE" },
        ScanIndexForward: false,
        ExclusiveStartKey: startKey,
      }),
    );
    const users = (result.Items ?? []).map((item) => ({
      userId: (item.userId as string).replace("USER#", ""),
      ...((item.data ?? item) as Record<string, unknown>),
    }));
    allUsers.push(...users);
    startKey = result.LastEvaluatedKey;
  } while (startKey);

  return ok({ users: allUsers, cursor: null });
}

// ─── User activity drill-down ───────────────────────────────────────────────

async function userActivity(userId: string, event: APIGatewayProxyEvent) {
  const limit = Math.min(Number(event.queryStringParameters?.limit) || 50, 200);
  const window = resolveActivityWindow(event);

  const result = await ddb.send(
    new QueryCommand({
      TableName: EVENTS_TABLE,
      IndexName: "EventsByUser",
      KeyConditionExpression: "userId = :uid AND sk BETWEEN :after AND :before",
      ExpressionAttributeValues: {
        ":uid": userId,
        ":after": window.afterIso,
        ":before": window.beforeIso,
      },
      ScanIndexForward: false,
      Limit: limit,
    }),
  );

  return ok({
    events: mapRawEvents(result.Items ?? []),
    dailyRuns: await fetchDailyRuns(`DAILY#USER#${userId}`, window.startDate, window.endDate),
  });
}

// ─── Raw events ─────────────────────────────────────────────────────────────

async function listEvents(event: APIGatewayProxyEvent) {
  const limit = Math.min(Number(event.queryStringParameters?.limit) || 50, 200);
  const type =
    event.queryStringParameters?.type ||
    event.queryStringParameters?.eventType;
  const after = event.queryStringParameters?.after;
  const before = event.queryStringParameters?.before;
  const siteId = event.queryStringParameters?.siteId;
  const userId = event.queryStringParameters?.userId;

  // Route to the appropriate GSI/table based on filters
  if (siteId) {
    return siteActivity(siteId, event);
  }
  if (userId) {
    return userActivity(userId, event);
  }

  if (!type) return badRequest("type query parameter is required for raw events");

  let keyExpr = "pk = :type";
  const values: Record<string, unknown> = { ":type": type };

  if (after && before) {
    keyExpr += " AND sk BETWEEN :after AND :before";
    values[":after"] = after;
    values[":before"] = before;
  } else if (after) {
    keyExpr += " AND sk > :after";
    values[":after"] = after;
  } else if (before) {
    keyExpr += " AND sk < :before";
    values[":before"] = before;
  }

  const result = await ddb.send(
    new QueryCommand({
      TableName: EVENTS_TABLE,
      KeyConditionExpression: keyExpr,
      ExpressionAttributeValues: values,
      ScanIndexForward: false,
      Limit: limit,
    }),
  );

  return ok({ events: mapRawEvents(result.Items ?? []) });
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function resolveActivityWindow(event: APIGatewayProxyEvent): {
  afterIso: string;
  beforeIso: string;
  startDate: string;
  endDate: string;
} {
  const days = Math.min(Number(event.queryStringParameters?.days) || 30, 365);
  const end = new Date();
  const start = new Date(end);
  start.setDate(end.getDate() - days);

  const afterIso = event.queryStringParameters?.after || start.toISOString();
  const beforeIso = event.queryStringParameters?.before || end.toISOString();

  return {
    afterIso,
    beforeIso,
    startDate: afterIso.slice(0, 10),
    endDate: beforeIso.slice(0, 10),
  };
}

async function fetchDailyRuns(
  pk: string,
  startDate: string,
  endDate: string,
): Promise<Array<{ date: string; count: number }>> {
  const result = await ddb.send(
    new QueryCommand({
      TableName: EVENTS_TABLE,
      KeyConditionExpression: "pk = :pk AND sk BETWEEN :start AND :end",
      ExpressionAttributeValues: {
        ":pk": pk,
        ":start": startDate,
        ":end": endDate,
      },
    }),
  );

  const counts = new Map(
    (result.Items ?? []).map((item) => [
      item.sk as string,
      Number(item.runs || 0),
    ]),
  );

  const points: Array<{ date: string; count: number }> = [];
  const cursor = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  while (cursor <= end) {
    const date = cursor.toISOString().slice(0, 10);
    points.push({ date, count: counts.get(date) || 0 });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return points;
}

function mapRawEvents(items: Record<string, unknown>[]): Record<string, unknown>[] {
  return items.map((item) => ({
    eventType: item.pk,
    timestamp: typeof item.sk === "string" ? item.sk.split("#")[0] : item.sk,
    userId: item.userId,
    userName: item.userName,
    siteId: item.siteId,
    siteName: item.siteName,
    metadata: item.metadata,
  }));
}
