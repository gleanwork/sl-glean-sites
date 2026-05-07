/**
 * UserData Lambda handler — per-user data operations.
 *
 * Routes:
 *   GET    /api/me/bookmarks                     — list bookmarks (with site metadata)
 *   PUT    /api/me/bookmarks/:siteId             — add bookmark
 *   DELETE /api/me/bookmarks/:siteId             — remove bookmark
 *   GET    /api/me/shares                        — list shares received
 *   DELETE /api/me/shares/:siteId                — dismiss a share
 *   GET    /api/me/created                       — list sites created by user
 *   GET    /api/me/sites/:siteId/runs            — list saved runs for a site
 *   PUT    /api/me/sites/:siteId/runs/:runId     — create/update a saved run
 *   DELETE /api/me/sites/:siteId/runs/:runId     — delete a saved run
 */

import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import {
  GetCommand,
  PutCommand,
  DeleteCommand,
  QueryCommand,
  BatchGetCommand,
} from "@aws-sdk/lib-dynamodb";
import { ddb, SITES_TABLE, USER_DATA_TABLE } from "../lib/dynamo";
import { extractCaller } from "../lib/auth";
import { ok, created, noContent, badRequest, forbidden, notFound, serverError, parseBody, parseCursor, setRequestOrigin } from "../lib/response";
import type { CallerIdentity, SaveRunBody, SiteItem } from "../lib/types";
import { createLogger } from "../lib/logger";
import { validateSaveRun } from "../lib/validation";

const log = createLogger("userdata");

export const handler = async (
  event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> => {
  try {
    setRequestOrigin(event.headers?.origin || event.headers?.Origin);
    const caller = extractCaller(event);
    const method = event.httpMethod;
    const path = event.resource;
    const siteId = event.pathParameters?.siteId;
    const runId = event.pathParameters?.runId;

    if (path === "/api/me/bookmarks" && method === "GET") return listBookmarks(caller);
    if (path === "/api/me/bookmarks/{siteId}" && method === "PUT") return addBookmark(siteId!, caller);
    if (path === "/api/me/bookmarks/{siteId}" && method === "DELETE") return removeBookmark(siteId!, caller);
    if (path === "/api/me/shares" && method === "GET") return listShares(caller);
    if (path === "/api/me/shares/{siteId}" && method === "DELETE") return dismissShare(siteId!, caller);
    if (path === "/api/me/created" && method === "GET") return listCreated(caller, event);
    if (path === "/api/me/sites/{siteId}/runs" && method === "GET") return listRuns(siteId!, caller);
    if (path === "/api/me/sites/{siteId}/runs/{runId}" && method === "PUT")
      return saveRun(siteId!, runId!, event, caller);
    if (path === "/api/me/sites/{siteId}/runs/{runId}" && method === "DELETE")
      return deleteRun(siteId!, runId!, caller);

    return badRequest(`Unknown route: ${method} ${path}`);
  } catch (err) {
    log.error("Unhandled error", err, { method: event.httpMethod, path: event.resource });
    return serverError();
  }
};

// ─── Bookmarks ──────────────────────────────────────────────────────────────

async function listBookmarks(caller: CallerIdentity) {
  const result = await ddb.send(
    new QueryCommand({
      TableName: USER_DATA_TABLE,
      KeyConditionExpression: "userId = :uid AND begins_with(sk, :prefix)",
      ExpressionAttributeValues: {
        ":uid": `USER#${caller.userId}`,
        ":prefix": "BOOKMARK#",
      },
    }),
  );

  const items = result.Items ?? [];
  if (items.length === 0) return ok({ bookmarks: [] });

  // Batch-get site metadata
  const siteIds = items.map((i) => (i.sk as string).replace("BOOKMARK#", ""));
  const sites = await batchGetSites(siteIds);
  const readableSites = await filterReadableSites(sites, caller);
  const siteMap = new Map(readableSites.map((s) => [s.siteId, s]));

  const bookmarks = items
    .map((item) => {
      const sid = (item.sk as string).replace("BOOKMARK#", "");
      const site = siteMap.get(sid);
      return site
        ? { siteId: sid, addedAt: (item.data as Record<string, string>).addedAt, site }
        : null;
    })
    .filter(Boolean);

  return ok({ bookmarks });
}

async function addBookmark(siteId: string, caller: CallerIdentity) {
  const site = await fetchSite(siteId);
  if (!site) return notFound("Site not found");
  if (!(await canReadSite(site, caller))) {
    return forbidden("No access to this site");
  }

  const now = new Date().toISOString();
  await ddb.send(
    new PutCommand({
      TableName: USER_DATA_TABLE,
      Item: {
        userId: `USER#${caller.userId}`,
        sk: `BOOKMARK#${siteId}`,
        data: { addedAt: now },
        createdAt: now,
      },
    }),
  );
  return created({ siteId, addedAt: now });
}

async function removeBookmark(siteId: string, caller: CallerIdentity) {
  await ddb.send(
    new DeleteCommand({
      TableName: USER_DATA_TABLE,
      Key: { userId: `USER#${caller.userId}`, sk: `BOOKMARK#${siteId}` },
    }),
  );
  return noContent();
}

// ─── Shares received ────────────────────────────────────────────────────────

async function listShares(caller: CallerIdentity) {
  const result = await ddb.send(
    new QueryCommand({
      TableName: USER_DATA_TABLE,
      KeyConditionExpression: "userId = :uid AND begins_with(sk, :prefix)",
      ExpressionAttributeValues: {
        ":uid": `USER#${caller.userId}`,
        ":prefix": "SHARE#",
      },
    }),
  );

  const items = result.Items ?? [];
  if (items.length === 0) return ok({ shares: [] });

  const siteIds = items.map((i) => (i.sk as string).replace("SHARE#", ""));
  const sites = await batchGetSites(siteIds);
  const siteMap = new Map(sites.map((s) => [s.siteId, s]));

  const shares = items
    .map((item) => {
      const sid = (item.sk as string).replace("SHARE#", "");
      const site = siteMap.get(sid);
      return site
        ? { siteId: sid, ...(item.data as Record<string, unknown>), site }
        : null;
    })
    .filter(Boolean);

  return ok({ shares });
}

async function dismissShare(siteId: string, caller: CallerIdentity) {
  await ddb.send(
    new DeleteCommand({
      TableName: USER_DATA_TABLE,
      Key: { userId: `USER#${caller.userId}`, sk: `SHARE#${siteId}` },
    }),
  );
  return noContent();
}

// ─── Created sites ──────────────────────────────────────────────────────────

async function listCreated(caller: CallerIdentity, event: APIGatewayProxyEvent) {
  const limit = Math.min(Number(event.queryStringParameters?.limit) || 50, 100);
  const startKey = parseCursor(event.queryStringParameters?.cursor);

  const result = await ddb.send(
    new QueryCommand({
      TableName: SITES_TABLE,
      IndexName: "SitesByAuthor",
      KeyConditionExpression: "authorId = :aid",
      ExpressionAttributeValues: { ":aid": caller.userId },
      ScanIndexForward: false,
      Limit: limit,
      ExclusiveStartKey: startKey,
    }),
  );

  return ok({
    sites: result.Items ?? [],
    cursor: result.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString("base64url")
      : null,
  });
}

// ─── Saved Runs ─────────────────────────────────────────────────────────────

async function listRuns(siteId: string, caller: CallerIdentity) {
  const site = await fetchSite(siteId);
  if (!site) return notFound("Site not found");
  if (!(await canReadSite(site, caller))) {
    return forbidden("No access to this site");
  }

  const result = await ddb.send(
    new QueryCommand({
      TableName: USER_DATA_TABLE,
      KeyConditionExpression: "userId = :uid AND begins_with(sk, :prefix)",
      ExpressionAttributeValues: {
        ":uid": `USER#${caller.userId}`,
        ":prefix": `RUN#${siteId}#`,
      },
    }),
  );

  const runs = (result.Items ?? []).map((item) => ({
    runId: (item.sk as string).split("#").pop(),
    siteId,
    ...(item.data as Record<string, unknown>),
  }));

  return ok({ runs });
}

async function saveRun(
  siteId: string,
  runId: string,
  event: APIGatewayProxyEvent,
  caller: CallerIdentity,
) {
  const site = await fetchSite(siteId);
  if (!site) return notFound("Site not found");
  if (!(await canReadSite(site, caller))) {
    return forbidden("No access to this site");
  }

  const body = parseBody<SaveRunBody>(event.body);
  if (!body) return badRequest("Invalid JSON");
  const v = validateSaveRun(body as unknown as Record<string, unknown>);
  if (!v.ok) return badRequest(v.error!);

  const now = new Date().toISOString();

  // Check if existing — if so, preserve createdAt
  const existing = await ddb.send(
    new GetCommand({
      TableName: USER_DATA_TABLE,
      Key: { userId: `USER#${caller.userId}`, sk: `RUN#${siteId}#${runId}` },
    }),
  );

  const createdAt = existing.Item
    ? (existing.Item.data as Record<string, string>).createdAt || now
    : now;

  await ddb.send(
    new PutCommand({
      TableName: USER_DATA_TABLE,
      Item: {
        userId: `USER#${caller.userId}`,
        sk: `RUN#${siteId}#${runId}`,
        data: {
          name: body.name.trim(),
          values: body.values,
          createdAt,
          lastUsedAt: now,
        },
        createdAt,
      },
    }),
  );

  return ok({ runId, siteId, name: body.name, values: body.values, createdAt, lastUsedAt: now });
}

async function deleteRun(siteId: string, runId: string, caller: CallerIdentity) {
  await ddb.send(
    new DeleteCommand({
      TableName: USER_DATA_TABLE,
      Key: { userId: `USER#${caller.userId}`, sk: `RUN#${siteId}#${runId}` },
    }),
  );
  return noContent();
}

// ─── Helpers ────────────────────────────────────────────────────────────────

async function batchGetSites(siteIds: string[]): Promise<SiteItem[]> {
  if (siteIds.length === 0) return [];

  // DynamoDB BatchGetItem max 100 items
  const chunks: string[][] = [];
  for (let i = 0; i < siteIds.length; i += 100) {
    chunks.push(siteIds.slice(i, i + 100));
  }

  const all: SiteItem[] = [];
  for (const chunk of chunks) {
    const result = await ddb.send(
      new BatchGetCommand({
        RequestItems: {
          [SITES_TABLE]: {
            Keys: chunk.map((id) => ({ siteId: id })),
          },
        },
      }),
    );
    all.push(...((result.Responses?.[SITES_TABLE] ?? []) as SiteItem[]));
  }
  return all;
}

async function fetchSite(siteId: string): Promise<SiteItem | null> {
  const result = await ddb.send(
    new GetCommand({ TableName: SITES_TABLE, Key: { siteId } }),
  );
  return (result.Item as SiteItem) ?? null;
}

async function filterReadableSites(
  sites: SiteItem[],
  caller: CallerIdentity,
): Promise<SiteItem[]> {
  const decisions = await Promise.all(
    sites.map(async (site) => ((await canReadSite(site, caller)) ? site : null)),
  );
  return decisions.filter((site): site is SiteItem => site !== null);
}

async function canReadSite(
  site: SiteItem,
  caller: CallerIdentity,
): Promise<boolean> {
  if (site.authorId === caller.userId) return true;
  if (site.visibility === "published") return true;
  if (site.isTemplate) return true;

  const share = await ddb.send(
    new GetCommand({
      TableName: USER_DATA_TABLE,
      Key: { userId: `USER#${caller.userId}`, sk: `SHARE#${site.siteId}` },
    }),
  );
  return !!share.Item;
}
