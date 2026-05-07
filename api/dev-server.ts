/**
 * Express dev server that wraps Lambda handlers for local development.
 * Simulates API Gateway proxy integration — converts Express req/res to
 * APIGatewayProxyEvent and back.
 *
 * Usage:
 *   pnpm --filter glean-sites-api dev
 *   # or: cd api && pnpm dev
 *
 * Requires DynamoDB Local or real AWS credentials in env.
 *
 * Environment variables:
 *   SITES_TABLE        (default: GleanSites-Sites)
 *   USER_DATA_TABLE    (default: GleanSites-UserData)
 *   EVENTS_TABLE       (default: GleanSites-Events)
 *   DEV_USER_ID        (default: dev-user)
 *   DEV_USER_EMAIL     (default: dev@local)
 *   DEV_USER_NAME      (default: Dev User)
 *   ADMIN_EMAILS       (comma-separated admin emails, default: "dev@local")
 *   PORT               (default: 3001)
 */

// Env vars must be set before any handler modules are loaded, because
// dynamo.ts reads them at module evaluation time. ESM hoists static
// imports, so we use dynamic import() below instead.
process.env.SITES_TABLE ??= "GleanSites-Sites";
process.env.USER_DATA_TABLE ??= "GleanSites-UserData";
process.env.EVENTS_TABLE ??= "GleanSites-Events";
process.env.CONFIG_TABLE ??= "GleanSites-Config";
process.env.ADMIN_EMAILS ??= process.env.DEV_USER_EMAIL ?? "dev@local";
process.env.ALLOWED_ORIGIN ??= "http://localhost:5173";
process.env.ALLOWED_REDIRECT_URI ??= "http://localhost:5173/glean-callback";

import express from "express";
import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";

const { handler: sitesHandler } = await import("./handlers/sites");
const { handler: userDataHandler } = await import("./handlers/userdata");
const { handler: eventsHandler } = await import("./handlers/events");
const { handler: adminHandler } = await import("./handlers/admin");
const { handler: configHandler } = await import("./handlers/config");

const app = express();
app.use(express.json());

// ─── Simulated JWT claims for dev ───────────────────────────────────────────

function devAuthorizerContext() {
  const name = process.env.DEV_USER_NAME ?? "Dev User";
  return {
    sub: process.env.DEV_USER_ID ?? "dev-user",
    email: process.env.DEV_USER_EMAIL ?? "dev@local",
    name,
    principalId: process.env.DEV_USER_ID ?? "dev-user",
  };
}

// ─── Express → Lambda adapter ───────────────────────────────────────────────

function toLambdaEvent(
  req: express.Request,
  resource: string,
): APIGatewayProxyEvent {
  return {
    httpMethod: req.method,
    path: req.path,
    resource,
    pathParameters: req.params as Record<string, string>,
    queryStringParameters: (req.query as Record<string, string>) ?? null,
    headers: req.headers as Record<string, string>,
    body: req.body ? JSON.stringify(req.body) : null,
    isBase64Encoded: false,
    requestContext: {
      authorizer: devAuthorizerContext(),
    } as never,
    multiValueHeaders: {},
    multiValueQueryStringParameters: null,
    stageVariables: null,
  };
}

function fromLambdaResult(res: express.Response, result: APIGatewayProxyResult) {
  if (result.headers) {
    for (const [k, v] of Object.entries(result.headers)) {
      res.setHeader(k, String(v));
    }
  }
  res.status(result.statusCode);
  if (result.body) {
    res.send(result.body);
  } else {
    res.end();
  }
}

type Handler = (event: APIGatewayProxyEvent) => Promise<APIGatewayProxyResult>;

function mount(
  method: "get" | "post" | "put" | "delete",
  path: string,
  resource: string,
  handler: Handler,
) {
  app[method](path, async (req: express.Request, res: express.Response) => {
    try {
      const event = toLambdaEvent(req, resource);
      const result = await handler(event);
      fromLambdaResult(res, result);
    } catch (err) {
      console.error(`Error in ${method.toUpperCase()} ${path}:`, err);
      res.status(500).json({ error: "Internal server error" });
    }
  });
}

// ─── Sites routes ───────────────────────────────────────────────────────────

mount("get", "/api/sites", "/api/sites", sitesHandler);
mount("get", "/api/sites/templates", "/api/sites/templates", sitesHandler);
mount("post", "/api/sites", "/api/sites", sitesHandler);
mount("get", "/api/sites/:siteId", "/api/sites/{siteId}", sitesHandler);
mount("put", "/api/sites/:siteId", "/api/sites/{siteId}", sitesHandler);
mount("delete", "/api/sites/:siteId", "/api/sites/{siteId}", sitesHandler);
mount("post", "/api/sites/:siteId/duplicate", "/api/sites/{siteId}/duplicate", sitesHandler);
mount("put", "/api/sites/:siteId/visibility", "/api/sites/{siteId}/visibility", sitesHandler);
mount("post", "/api/sites/:siteId/share", "/api/sites/{siteId}/share", sitesHandler);
mount("get", "/api/sites/:siteId/share", "/api/sites/{siteId}/share", sitesHandler);
mount("delete", "/api/sites/:siteId/share/:targetUserId", "/api/sites/{siteId}/share/{targetUserId}", sitesHandler);

// ─── UserData routes ────────────────────────────────────────────────────────

mount("get", "/api/me/bookmarks", "/api/me/bookmarks", userDataHandler);
mount("put", "/api/me/bookmarks/:siteId", "/api/me/bookmarks/{siteId}", userDataHandler);
mount("delete", "/api/me/bookmarks/:siteId", "/api/me/bookmarks/{siteId}", userDataHandler);
mount("get", "/api/me/shares", "/api/me/shares", userDataHandler);
mount("delete", "/api/me/shares/:siteId", "/api/me/shares/{siteId}", userDataHandler);
mount("get", "/api/me/created", "/api/me/created", userDataHandler);
mount("get", "/api/me/sites/:siteId/runs", "/api/me/sites/{siteId}/runs", userDataHandler);
mount("put", "/api/me/sites/:siteId/runs/:runId", "/api/me/sites/{siteId}/runs/{runId}", userDataHandler);
mount("delete", "/api/me/sites/:siteId/runs/:runId", "/api/me/sites/{siteId}/runs/{runId}", userDataHandler);

// ─── Events routes ──────────────────────────────────────────────────────────

mount("post", "/api/events", "/api/events", eventsHandler);

// ─── Admin routes ───────────────────────────────────────────────────────────

mount("get", "/api/admin/dashboard", "/api/admin/dashboard", adminHandler);
mount("get", "/api/admin/sites", "/api/admin/sites", adminHandler);
mount("get", "/api/admin/sites/:siteId/activity", "/api/admin/sites/{siteId}/activity", adminHandler);
mount("get", "/api/admin/users", "/api/admin/users", adminHandler);
mount("get", "/api/admin/users/:userId/activity", "/api/admin/users/{userId}/activity", adminHandler);
mount("get", "/api/admin/events", "/api/admin/events", adminHandler);

// ─── Config routes ─────────────────────────────────────────────────────────

mount("get", "/api/config", "/api/config", configHandler);
mount("put", "/api/config", "/api/config", configHandler);
mount("get", "/api/config/admin-check", "/api/config/admin-check", configHandler);

// ─── OAuth token proxy (dev passthrough) ─────────────────────────────────

const oauthProxyAvailable =
  (!!process.env.GLEAN_BACKEND_HOST || !!process.env.GLEAN_INSTANCE) &&
  !!process.env.GLEAN_OAUTH_CLIENT_ID &&
  !!process.env.GLEAN_OAUTH_CLIENT_SECRET;

app.post("/api/oauth/token", async (req: express.Request, res: express.Response) => {
  if (!oauthProxyAvailable) {
    res.status(501).json({
      error: "OAuth proxy not configured in dev mode. Set GLEAN_INSTANCE (or GLEAN_BACKEND_HOST), GLEAN_OAUTH_CLIENT_ID, and GLEAN_OAUTH_CLIENT_SECRET to enable.",
    });
    return;
  }

  const { handler: oauthHandler } = await import("./handlers/oauth-proxy");
  try {
    const event = toLambdaEvent(req, "/api/oauth/token");
    const result = await oauthHandler(event);
    fromLambdaResult(res, result);
  } catch (err) {
    console.error("Error in POST /api/oauth/token:", err);
    res.status(500).json({ error: "Internal server error" });
  }
});

// ─── Start ──────────────────────────────────────────────────────────────────

const PORT = Number(process.env.PORT) || 3001;
app.listen(PORT, () => {
  console.log(`\n  API dev server running at http://localhost:${PORT}`);
  console.log(`  User: ${process.env.DEV_USER_ID} (${process.env.DEV_USER_EMAIL})`);
  console.log(`  Admin emails: ${process.env.ADMIN_EMAILS || "(none)"}\n`);
});
