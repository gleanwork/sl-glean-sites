/**
 * Sites CRUD Lambda handler.
 *
 * Routes:
 *   GET    /api/sites                   — list published sites (Browse)
 *   GET    /api/sites/templates         — list template sites (Browse)
 *   POST   /api/sites                   — create a new site
 *   GET    /api/sites/:id               — get a site (visibility check)
 *   PUT    /api/sites/:id               — update a site (author only)
 *   DELETE /api/sites/:id               — delete a site (author only)
 *   POST   /api/sites/:id/duplicate     — duplicate a site
 *   PUT    /api/sites/:id/visibility    — set visibility
 *   POST   /api/sites/:id/share         — share with a user
 *   GET    /api/sites/:id/share         — list shares
 *   DELETE /api/sites/:id/share/:userId — revoke a share
 */

import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import {
  GetCommand,
  PutCommand,
  DeleteCommand,
  UpdateCommand,
  QueryCommand,
  BatchWriteCommand,
} from "@aws-sdk/lib-dynamodb";
import { ddb, SITES_TABLE, USER_DATA_TABLE, EVENTS_TABLE } from "../lib/dynamo";
import { extractCaller } from "../lib/auth";
import { ok, created, noContent, badRequest, forbidden, notFound, serverError, parseBody, parseCursor, setRequestOrigin } from "../lib/response";
import type {
  SiteItem,
  CreateSiteBody,
  UpdateSiteBody,
  SetVisibilityBody,
  ShareSiteBody,
  CallerIdentity,
  EventType,
} from "../lib/types";
import { createLogger } from "../lib/logger";
import { validateCreateSite, validateUpdateSite, validateSetVisibility, validateShareSite } from "../lib/validation";
import { randomUUID } from "node:crypto";

const log = createLogger("sites");

export const handler = async (
  event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> => {
  try {
    setRequestOrigin(event.headers?.origin || event.headers?.Origin);
    const caller = extractCaller(event);
    const method = event.httpMethod;
    const path = event.resource;
    const siteId = event.pathParameters?.siteId;
    const targetUserId = event.pathParameters?.targetUserId;

    // ── Routes ──────────────────────────────────────────────────────────────
    if (path === "/api/sites" && method === "GET") return listPublished(event);
    if (path === "/api/sites/templates" && method === "GET") return listTemplates();
    if (path === "/api/sites" && method === "POST") return createSite(event, caller);
    if (path === "/api/sites/{siteId}" && method === "GET") return getSite(siteId!, caller);
    if (path === "/api/sites/{siteId}" && method === "PUT") return updateSite(siteId!, event, caller);
    if (path === "/api/sites/{siteId}" && method === "DELETE") return deleteSite(siteId!, caller);
    if (path === "/api/sites/{siteId}/duplicate" && method === "POST") return duplicateSite(siteId!, event, caller);
    if (path === "/api/sites/{siteId}/visibility" && method === "PUT") return setVisibility(siteId!, event, caller);
    if (path === "/api/sites/{siteId}/share" && method === "POST") return shareSite(siteId!, event, caller);
    if (path === "/api/sites/{siteId}/share" && method === "GET") return listShares(siteId!, caller);
    if (path === "/api/sites/{siteId}/share/{targetUserId}" && method === "DELETE")
      return revokeShare(siteId!, targetUserId!, caller);

    return badRequest(`Unknown route: ${method} ${path}`);
  } catch (err) {
    log.error("Unhandled error", err, { method: event.httpMethod, path: event.resource });
    return serverError();
  }
};

// ─── Route handlers ──────────────────────────────────────────────────────────

async function listPublished(event: APIGatewayProxyEvent) {
  const limit = Math.min(Number(event.queryStringParameters?.limit) || 50, 100);
  const startKey = parseCursor(event.queryStringParameters?.cursor);

  const result = await ddb.send(
    new QueryCommand({
      TableName: SITES_TABLE,
      IndexName: "PublishedSitesByDate",
      KeyConditionExpression: "publishedPK = :pk",
      ExpressionAttributeValues: { ":pk": "PUBLISHED" },
      ScanIndexForward: false,
      Limit: limit,
      ExclusiveStartKey: startKey,
    }),
  );

  return ok({
    sites: (result.Items ?? []) as SiteItem[],
    cursor: result.LastEvaluatedKey
      ? Buffer.from(JSON.stringify(result.LastEvaluatedKey)).toString("base64url")
      : null,
  });
}

async function listTemplates() {
  const result = await ddb.send(
    new QueryCommand({
      TableName: SITES_TABLE,
      IndexName: "TemplateSitesByDate",
      KeyConditionExpression: "templatePK = :pk",
      ExpressionAttributeValues: { ":pk": "TEMPLATE" },
      ScanIndexForward: false,
    }),
  );

  return ok({ sites: (result.Items ?? []) as SiteItem[] });
}

async function createSite(event: APIGatewayProxyEvent, caller: CallerIdentity) {
  const body = parseBody<CreateSiteBody>(event.body);
  if (!body) return badRequest("Invalid JSON");
  const v = validateCreateSite(body as unknown as Record<string, unknown>);
  if (!v.ok) return badRequest(v.error!);

  const now = new Date().toISOString();
  const siteId = randomUUID();

  const item: SiteItem = {
    siteId,
    name: body.name.trim(),
    description: body.description?.trim() || "",
    visibility: "private",
    elements: body.elements ?? [],
    layout: body.layout ?? [],
    variables: body.variables ?? [],
    authorId: caller.userId,
    authorName: caller.displayName,
    createdAt: now,
    updatedAt: now,
    totalRuns: 0,
    totalViews: 0,
  };

  await ddb.send(new PutCommand({ TableName: SITES_TABLE, Item: item }));

  // Server-side event: SITE_CREATE
  await writeServerEvent("SITE_CREATE", siteId, item.name, caller);

  return created(item);
}

async function getSite(siteId: string, caller: CallerIdentity) {
  const site = await fetchSite(siteId);
  if (!site) return notFound("Site not found");

  if (!await canRead(site, caller)) return forbidden("No access to this site");

  return ok(site);
}

async function updateSite(
  siteId: string,
  event: APIGatewayProxyEvent,
  caller: CallerIdentity,
) {
  const site = await fetchSite(siteId);
  if (!site) return notFound("Site not found");
  if (site.isTemplate) return forbidden("Template sites cannot be modified through the API");
  if (site.authorId !== caller.userId) return forbidden("Only the author can update this site");

  const body = parseBody<UpdateSiteBody>(event.body);
  if (!body) return badRequest("Invalid JSON");
  const vu = validateUpdateSite(body as unknown as Record<string, unknown>);
  if (!vu.ok) return badRequest(vu.error!);
  const now = new Date().toISOString();

  const updates: string[] = ["#updatedAt = :now"];
  const names: Record<string, string> = { "#updatedAt": "updatedAt" };
  const values: Record<string, unknown> = { ":now": now };

  if (body.name !== undefined) {
    updates.push("#name = :name");
    names["#name"] = "name";
    values[":name"] = body.name.trim();
  }
  if (body.description !== undefined) {
    updates.push("description = :desc");
    values[":desc"] = body.description.trim();
  }
  if (body.elements !== undefined) {
    updates.push("elements = :elements");
    values[":elements"] = body.elements;
  }
  if (body.layout !== undefined) {
    updates.push("layout = :layout");
    values[":layout"] = body.layout;
  }
  if (body.variables !== undefined) {
    updates.push("variables = :variables");
    values[":variables"] = body.variables;
  }
  if (body.publishedRuns !== undefined) {
    updates.push("publishedRuns = :publishedRuns");
    values[":publishedRuns"] = body.publishedRuns;
  }
  if (body.publishedSnapshot !== undefined) {
    updates.push("publishedSnapshot = :publishedSnapshot");
    values[":publishedSnapshot"] = body.publishedSnapshot;
  }

  const result = await ddb.send(
    new UpdateCommand({
      TableName: SITES_TABLE,
      Key: { siteId },
      UpdateExpression: `SET ${updates.join(", ")}`,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ReturnValues: "ALL_NEW",
    }),
  );

  return ok(result.Attributes);
}

async function deleteSite(siteId: string, caller: CallerIdentity) {
  const site = await fetchSite(siteId);
  if (!site) return notFound("Site not found");
  if (site.isTemplate) return forbidden("Template sites cannot be deleted through the API");
  if (site.authorId !== caller.userId) return forbidden("Only the author can delete this site");

  // Delete the site
  await ddb.send(new DeleteCommand({ TableName: SITES_TABLE, Key: { siteId } }));

  // Clean up all SHARE records via SharesBySite GSI (batch for performance)
  const shares = await ddb.send(
    new QueryCommand({
      TableName: USER_DATA_TABLE,
      IndexName: "SharesBySite",
      KeyConditionExpression: "siteId = :sid",
      ExpressionAttributeValues: { ":sid": siteId },
    }),
  );
  const shareItems = shares.Items ?? [];
  for (let i = 0; i < shareItems.length; i += 25) {
    const batch = shareItems.slice(i, i + 25);
    await ddb.send(
      new BatchWriteCommand({
        RequestItems: {
          [USER_DATA_TABLE]: batch.map((item) => ({
            DeleteRequest: { Key: { userId: item.userId, sk: item.sk } },
          })),
        },
      }),
    );
  }

  return noContent();
}

async function duplicateSite(siteId: string, event: APIGatewayProxyEvent, caller: CallerIdentity) {
  const original = await fetchSite(siteId);
  if (!original) return notFound("Site not found");
  if (!await canRead(original, caller)) return forbidden("No access to this site");

  const body = parseBody<{ name?: string }>(event.body);
  const now = new Date().toISOString();
  const newId = randomUUID();

  // Generate fresh element IDs so the copy doesn't share fingerprints with the original.
  const elementIdMap = new Map<string, string>();
  const originalElements = (original.elements || []) as Record<string, unknown>[];
  const originalLayout = (original.layout || []) as Record<string, unknown>[];
  const newElements = originalElements.map((el) => {
    const freshId = randomUUID();
    elementIdMap.set(el.id as string, freshId);
    return { ...el, id: freshId };
  });
  const newLayout = originalLayout.map((item) => ({
    ...item,
    i: elementIdMap.get(item.i as string) || item.i,
  }));

  const copy: SiteItem = {
    siteId: newId,
    name: body?.name?.trim() || `Copy of ${original.name}`,
    description: original.description,
    visibility: "private",
    elements: newElements,
    layout: newLayout,
    variables: original.variables,
    authorId: caller.userId,
    authorName: caller.displayName,
    forkedFrom: siteId,
    createdAt: now,
    updatedAt: now,
    totalRuns: 0,
    totalViews: 0,
  };

  await ddb.send(new PutCommand({ TableName: SITES_TABLE, Item: copy }));

  // Auto-bookmark
  await ddb.send(
    new PutCommand({
      TableName: USER_DATA_TABLE,
      Item: {
        userId: `USER#${caller.userId}`,
        sk: `BOOKMARK#${newId}`,
        data: { addedAt: now },
        createdAt: now,
      },
    }),
  );

  // Server-side event: SITE_DUPLICATE
  await writeServerEvent("SITE_DUPLICATE", newId, copy.name, caller, {
    originalSiteId: siteId,
  });

  return created(copy);
}

async function setVisibility(
  siteId: string,
  event: APIGatewayProxyEvent,
  caller: CallerIdentity,
) {
  const site = await fetchSite(siteId);
  if (!site) return notFound("Site not found");
  if (site.authorId !== caller.userId) return forbidden("Only the author can change visibility");

  const body = parseBody<SetVisibilityBody>(event.body);
  if (!body) return badRequest("Invalid JSON");
  const vv = validateSetVisibility(body as unknown as Record<string, unknown>);
  if (!vv.ok) return badRequest(vv.error!);

  const now = new Date().toISOString();
  const updates: string[] = ["visibility = :vis", "#updatedAt = :now"];
  const names: Record<string, string> = { "#updatedAt": "updatedAt" };
  const values: Record<string, unknown> = { ":vis": body.visibility, ":now": now };
  let removeExprs: string[] = [];

  if (body.visibility === "published") {
    updates.push("publishedPK = :pubPK");
    values[":pubPK"] = "PUBLISHED";
  } else {
    removeExprs.push("publishedPK");
  }

  let updateExpr = `SET ${updates.join(", ")}`;
  if (removeExprs.length) updateExpr += ` REMOVE ${removeExprs.join(", ")}`;

  const result = await ddb.send(
    new UpdateCommand({
      TableName: SITES_TABLE,
      Key: { siteId },
      UpdateExpression: updateExpr,
      ExpressionAttributeNames: names,
      ExpressionAttributeValues: values,
      ReturnValues: "ALL_NEW",
    }),
  );

  // Server-side event when publishing
  if (body.visibility === "published") {
    await writeServerEvent("SITE_PUBLISH", siteId, site.name, caller);
  }

  return ok(result.Attributes);
}

async function shareSite(
  siteId: string,
  event: APIGatewayProxyEvent,
  caller: CallerIdentity,
) {
  const site = await fetchSite(siteId);
  if (!site) return notFound("Site not found");
  if (site.authorId !== caller.userId) return forbidden("Only the author can share this site");

  const body = parseBody<ShareSiteBody>(event.body);
  if (!body) return badRequest("Invalid JSON");
  const vs = validateShareSite(body as unknown as Record<string, unknown>, caller.userId);
  if (!vs.ok) return badRequest(vs.error!);

  const now = new Date().toISOString();

  // Create SHARE record in recipient's UserData
  await ddb.send(
    new PutCommand({
      TableName: USER_DATA_TABLE,
      Item: {
        userId: `USER#${body.userId}`,
        sk: `SHARE#${siteId}`,
        siteId,
        data: {
          userName: body.userName,
          sharedBy: caller.userId,
          sharedByName: caller.displayName,
          sharedAt: now,
        },
        createdAt: now,
      },
    }),
  );

  // Auto-upgrade visibility to "shared" if currently "private"
  if (site.visibility === "private") {
    await ddb.send(
      new UpdateCommand({
        TableName: SITES_TABLE,
        Key: { siteId },
        UpdateExpression: "SET visibility = :vis, #updatedAt = :now",
        ExpressionAttributeNames: { "#updatedAt": "updatedAt" },
        ExpressionAttributeValues: { ":vis": "shared", ":now": now },
      }),
    );
  }

  // Server-side event: SITE_SHARE
  await writeServerEvent("SITE_SHARE", siteId, site.name, caller, {
    sharedWith: body.userId,
  });

  return created({ shared: true });
}

async function listShares(siteId: string, caller: CallerIdentity) {
  const site = await fetchSite(siteId);
  if (!site) return notFound("Site not found");
  if (site.authorId !== caller.userId) return forbidden("Only the author can view shares");

  const result = await ddb.send(
    new QueryCommand({
      TableName: USER_DATA_TABLE,
      IndexName: "SharesBySite",
      KeyConditionExpression: "siteId = :sid",
      ExpressionAttributeValues: { ":sid": siteId },
    }),
  );

  const shares = (result.Items ?? []).map((item) => ({
    userId: (item.userId as string).replace("USER#", ""),
    ...(item.data as Record<string, unknown>),
  }));

  return ok({ shares });
}

async function revokeShare(
  siteId: string,
  targetUserId: string,
  caller: CallerIdentity,
) {
  const site = await fetchSite(siteId);
  if (!site) return notFound("Site not found");
  if (site.authorId !== caller.userId) return forbidden("Only the author can revoke shares");

  await ddb.send(
    new DeleteCommand({
      TableName: USER_DATA_TABLE,
      Key: { userId: `USER#${targetUserId}`, sk: `SHARE#${siteId}` },
    }),
  );

  // Check if any shares remain; if not, revert to private
  const remaining = await ddb.send(
    new QueryCommand({
      TableName: USER_DATA_TABLE,
      IndexName: "SharesBySite",
      KeyConditionExpression: "siteId = :sid",
      ExpressionAttributeValues: { ":sid": siteId },
      Select: "COUNT",
    }),
  );

  if ((remaining.Count ?? 0) === 0 && site.visibility === "shared") {
    await ddb.send(
      new UpdateCommand({
        TableName: SITES_TABLE,
        Key: { siteId },
        UpdateExpression: "SET visibility = :vis, #updatedAt = :now",
        ExpressionAttributeNames: { "#updatedAt": "updatedAt" },
        ExpressionAttributeValues: {
          ":vis": "private",
          ":now": new Date().toISOString(),
        },
      }),
    );
  }

  return noContent();
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function fetchSite(siteId: string): Promise<SiteItem | null> {
  const result = await ddb.send(
    new GetCommand({ TableName: SITES_TABLE, Key: { siteId } }),
  );
  return (result.Item as SiteItem) ?? null;
}

async function canRead(site: SiteItem, caller: CallerIdentity): Promise<boolean> {
  if (site.authorId === caller.userId) return true;
  if (site.visibility === "published") return true;
  if (site.isTemplate) return true;

  const uid = `USER#${caller.userId}`;
  const share = await ddb.send(
    new GetCommand({
      TableName: USER_DATA_TABLE,
      Key: { userId: uid, sk: `SHARE#${site.siteId}` },
    }),
  );
  return !!share.Item;
}

async function writeServerEvent(
  eventType: EventType,
  siteId: string,
  siteName: string,
  caller: CallerIdentity,
  metadata?: Record<string, unknown>,
) {
  const now = new Date().toISOString();
  const eventId = randomUUID();
  const today = now.slice(0, 10);
  const ttl = Math.floor(Date.now() / 1000) + 90 * 24 * 60 * 60;

  // 1. Raw event
  await ddb.send(
    new PutCommand({
      TableName: EVENTS_TABLE,
      Item: {
        pk: eventType,
        sk: `${now}#${eventId}`,
        userId: caller.userId,
        userName: caller.displayName,
        siteId,
        siteName,
        metadata,
        ttl,
      },
    }),
  );

  // 2. Daily global aggregate
  const globalUpdates: string[] = [];
  const globalValues: Record<string, unknown> = {};

  if (eventType === "SITE_CREATE" || eventType === "SITE_DUPLICATE") {
    globalUpdates.push("newSites = if_not_exists(newSites, :zero) + :one");
    globalValues[":zero"] = 0;
    globalValues[":one"] = 1;
  }
  if (eventType === "SITE_SHARE") {
    globalUpdates.push("shares = if_not_exists(shares, :zero) + :one");
    globalValues[":zero"] = 0;
    globalValues[":one"] = 1;
  }
  if (eventType === "SITE_PUBLISH") {
    globalUpdates.push("publishes = if_not_exists(publishes, :zero) + :one");
    globalValues[":zero"] = 0;
    globalValues[":one"] = 1;
  }

  if (globalUpdates.length > 0) {
    await ddb.send(
      new UpdateCommand({
        TableName: EVENTS_TABLE,
        Key: { pk: "DAILY#GLOBAL", sk: today },
        UpdateExpression: `SET ${globalUpdates.join(", ")} ADD activeUsers :userSet`,
        ExpressionAttributeValues: {
          ...globalValues,
          ":userSet": new Set([caller.userId]),
        },
      }),
    );
  }

  // 3. PROFILE upsert for site creation
  if (eventType === "SITE_CREATE" || eventType === "SITE_DUPLICATE") {
    await ddb.send(
      new UpdateCommand({
        TableName: USER_DATA_TABLE,
        Key: { userId: `USER#${caller.userId}`, sk: "PROFILE" },
        UpdateExpression:
          "SET profilePK = :profilePK, lastActive = :now, userName = :name, email = :email, firstSeen = if_not_exists(firstSeen, :now) ADD sitesCreated :one",
        ExpressionAttributeValues: {
          ":profilePK": "PROFILE",
          ":now": now,
          ":name": caller.displayName,
          ":email": caller.email,
          ":one": 1,
        },
      }),
    );
  }
}
