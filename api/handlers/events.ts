/**
 * Events Lambda handler — analytics event ingestion.
 *
 * For each event in the batch:
 *   1. PutItem  → raw event (Events table, PK=eventType, SK=timestamp#uuid, 90-day TTL)
 *   2. UpdateItem → DAILY#SITE#<siteId> aggregate
 *   3. UpdateItem → DAILY#GLOBAL aggregate
 *   4. UpdateItem → DAILY#USER#<userId> aggregate (SITE_RUN only)
 *   5. UpdateItem → Sites table lifetime counters (totalRuns / totalViews)
 *   6. UpdateItem → UserData PROFILE upsert (totalRuns, lastActive, firstSeen)
 *
 * All aggregate updates use atomic ADD/SET+if_not_exists — no read-modify-write.
 *
 * Route:
 *   POST /api/events   — body: { events: [...] }
 */

import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { GetCommand, PutCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { ddb, SITES_TABLE, USER_DATA_TABLE, EVENTS_TABLE } from "../lib/dynamo";
import { extractCaller } from "../lib/auth";
import { ok, badRequest, forbidden, notFound, serverError, parseBody, setRequestOrigin } from "../lib/response";
import type { TrackEventsBody, EventType, SiteItem, CallerIdentity } from "../lib/types";
import { createLogger } from "../lib/logger";
import { validateTrackEvents } from "../lib/validation";
import { randomUUID } from "node:crypto";

const log = createLogger("events");

const TTL_90_DAYS = 90 * 24 * 60 * 60;

const RUN_VIEW_TYPES: EventType[] = ["SITE_RUN", "SITE_VIEW"];

export const handler = async (
  event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> => {
  try {
    setRequestOrigin(event.headers?.origin || event.headers?.Origin);
    const caller = extractCaller(event);
    const body = parseBody<TrackEventsBody>(event.body);
    if (!body) return badRequest("Invalid JSON");
    const v = validateTrackEvents(body as unknown as Record<string, unknown>);
    if (!v.ok) return badRequest(v.error!);

    const results: Array<{ eventId: string; eventType: string }> = [];

    for (const ev of body.events) {
      const site = await fetchSite(ev.siteId);
      if (!site) return notFound("Site not found");
      if (!(await canReadSite(site, caller))) {
        return forbidden("No access to this site");
      }

      const eventId = randomUUID();
      const now = new Date().toISOString();
      const today = now.slice(0, 10);
      const ttl = Math.floor(Date.now() / 1000) + TTL_90_DAYS;

      // ── 1. Raw event ──────────────────────────────────────────────────────
      await ddb.send(
        new PutCommand({
          TableName: EVENTS_TABLE,
          Item: {
            pk: ev.eventType,
            sk: `${now}#${eventId}`,
            userId: caller.userId,
            userName: caller.displayName,
            siteId: ev.siteId,
            siteName: site.name,
            metadata: ev.metadata,
            ttl,
          },
        }),
      );

      // ── 2. Daily site aggregate ───────────────────────────────────────────
      // "views" is a DynamoDB reserved word — must use ExpressionAttributeNames
      if (RUN_VIEW_TYPES.includes(ev.eventType)) {
        const isRun = ev.eventType === "SITE_RUN";
        const alias = isRun ? "#r" : "#v";
        await ddb.send(
          new UpdateCommand({
            TableName: EVENTS_TABLE,
            Key: { pk: `DAILY#SITE#${ev.siteId}`, sk: today },
            UpdateExpression: `SET ${alias} = if_not_exists(${alias}, :zero) + :one ADD uniqueUsers :userSet`,
            ExpressionAttributeNames: { [alias]: isRun ? "runs" : "views" },
            ExpressionAttributeValues: {
              ":zero": 0,
              ":one": 1,
              ":userSet": new Set([caller.userId]),
            },
          }),
        );
      }

      // ── 3. Daily global aggregate ─────────────────────────────────────────
      if (RUN_VIEW_TYPES.includes(ev.eventType)) {
        const isRun = ev.eventType === "SITE_RUN";
        await ddb.send(
          new UpdateCommand({
            TableName: EVENTS_TABLE,
            Key: { pk: "DAILY#GLOBAL", sk: today },
            UpdateExpression: `SET ${isRun ? "totalRuns" : "totalViews"} = if_not_exists(${isRun ? "totalRuns" : "totalViews"}, :zero) + :one ADD activeUsers :userSet`,
            ExpressionAttributeValues: {
              ":zero": 0,
              ":one": 1,
              ":userSet": new Set([caller.userId]),
            },
          }),
        );
      }

      // ── 4. Daily user aggregate (SITE_RUN only) ──────────────────────────
      if (ev.eventType === "SITE_RUN") {
        await ddb.send(
          new UpdateCommand({
            TableName: EVENTS_TABLE,
            Key: { pk: `DAILY#USER#${caller.userId}`, sk: today },
            UpdateExpression:
              "SET runs = if_not_exists(runs, :zero) + :one ADD sitesRun :siteSet",
            ExpressionAttributeValues: {
              ":zero": 0,
              ":one": 1,
              ":siteSet": new Set([ev.siteId]),
            },
          }),
        );
      }

      // ── 5. Sites table lifetime counters ──────────────────────────────────
      if (ev.siteId && RUN_VIEW_TYPES.includes(ev.eventType)) {
        const isRun = ev.eventType === "SITE_RUN";
        const counterAttr = isRun ? "totalRuns" : "totalViews";

        const updateParts = [`${counterAttr} = if_not_exists(${counterAttr}, :zero) + :one`];
        const values: Record<string, unknown> = { ":zero": 0, ":one": 1 };

        if (isRun) {
          updateParts.push("lastRunAt = :now", "lastRunBy = :uid");
          values[":now"] = now;
          values[":uid"] = caller.userId;
        }

        await ddb.send(
          new UpdateCommand({
            TableName: SITES_TABLE,
            Key: { siteId: ev.siteId },
            UpdateExpression: `SET ${updateParts.join(", ")}`,
            ExpressionAttributeValues: values,
          }),
        );
      }

      // ── 6. UserData PROFILE upsert ────────────────────────────────────────
      if (ev.eventType === "SITE_RUN") {
        await ddb.send(
          new UpdateCommand({
            TableName: USER_DATA_TABLE,
            Key: { userId: `USER#${caller.userId}`, sk: "PROFILE" },
            UpdateExpression:
              "SET profilePK = :profilePK, lastActive = :now, userName = :name, email = :email, firstSeen = if_not_exists(firstSeen, :now) ADD totalRuns :one",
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

      results.push({ eventId, eventType: ev.eventType });
    }

    return ok({ recorded: results.length, events: results });
  } catch (err) {
    log.error("Unhandled error", err, { method: event.httpMethod, path: event.resource });
    return serverError();
  }
};

async function fetchSite(siteId: string): Promise<SiteItem | null> {
  const result = await ddb.send(
    new GetCommand({ TableName: SITES_TABLE, Key: { siteId } }),
  );
  return (result.Item as SiteItem) ?? null;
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
