/**
 * Agent proxy Lambda handler — streaming variant.
 *
 * Uses Lambda Response Streaming + SSE heartbeats to keep the API Gateway
 * connection alive for up to 15 minutes, bypassing the standard 300s buffered
 * integration timeout. Glean agent calls that previously 504'd at 5 minutes
 * now have the full Lambda execution window (10 min) to complete.
 *
 * Protocol:
 *   - All HTTP responses are 200 (streaming can't reliably deliver non-200 bodies)
 *   - Success: `data: <glean-json>\n\n`
 *   - Error:   `data: {"error":"...","status":429,...}\n\n`
 *   - Heartbeat (every 15s): `: heartbeat\n\n` (SSE comment, ignored by clients)
 *
 * Route:
 *   POST /api/agent-run
 */

import type { APIGatewayProxyEvent, Context } from "aws-lambda";
import { createLogger } from "../lib/logger";

const log = createLogger("agent-proxy");

const GLEAN_HOST = process.env.GLEAN_HOST;
const HEARTBEAT_INTERVAL_MS = 15_000;
const GLEAN_FETCH_TIMEOUT_MS = 590_000; // 10s buffer before Lambda's 10-min hard limit

const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGIN
  ? [process.env.ALLOWED_ORIGIN]
  : ["http://localhost:5173", "http://localhost:9090"];

function corsOrigin(requestOrigin?: string): string {
  if (requestOrigin && ALLOWED_ORIGINS.includes(requestOrigin)) return requestOrigin;
  return ALLOWED_ORIGINS[0];
}

function sseHeaders(origin?: string): Record<string, string> {
  return {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache",
    "X-Accel-Buffering": "no",
    "Access-Control-Allow-Origin": corsOrigin(origin),
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
  };
}

// `awslambda` is a global injected by the Lambda Node.js managed runtime.
// Not available at build time — only at runtime. Types declared here for TS.
declare const awslambda: {
  streamifyResponse: (
    handler: (
      event: APIGatewayProxyEvent,
      responseStream: NodeJS.WritableStream,
      context: Context,
    ) => Promise<void>,
  ) => (event: APIGatewayProxyEvent, context: Context) => Promise<void>;
  HttpResponseStream: {
    from: (
      stream: NodeJS.WritableStream,
      metadata: { statusCode: number; headers: Record<string, string> },
    ) => NodeJS.WritableStream;
  };
};

export const handler = awslambda.streamifyResponse(
  async (
    event: APIGatewayProxyEvent,
    responseStream: NodeJS.WritableStream,
    _context: Context,
  ) => {
    const origin = event.headers?.origin || event.headers?.Origin;

    if (event.httpMethod === "OPTIONS") {
      responseStream = awslambda.HttpResponseStream.from(responseStream, {
        statusCode: 204,
        headers: sseHeaders(origin),
      });
      responseStream.end();
      return;
    }

    responseStream = awslambda.HttpResponseStream.from(responseStream, {
      statusCode: 200,
      headers: sseHeaders(origin),
    });

    // --- Validate request ---

    // Single-token auth: the Authorization header contains the Glean OAuth
    // token, already validated by the custom authorizer.
    const gleanToken =
      event.headers?.Authorization ||
      event.headers?.authorization ||
      "";

    if (!gleanToken) {
      responseStream.write(`data: ${JSON.stringify({ error: "Missing Glean token", status: 401 })}\n\n`);
      responseStream.end();
      return;
    }

    if (!GLEAN_HOST) {
      log.error("GLEAN_HOST environment variable is not set");
      responseStream.write(`data: ${JSON.stringify({ error: "Agent proxy misconfigured", status: 502 })}\n\n`);
      responseStream.end();
      return;
    }

    let body: string;
    try {
      body = event.isBase64Encoded
        ? Buffer.from(event.body || "", "base64").toString()
        : event.body || "{}";
      JSON.parse(body);
    } catch {
      responseStream.write(`data: ${JSON.stringify({ error: "Invalid JSON body", status: 400 })}\n\n`);
      responseStream.end();
      return;
    }

    // --- Call Glean with heartbeat keepalive ---

    const url = `https://${GLEAN_HOST}/rest/api/v1/agents/runs/wait`;

    const heartbeat = setInterval(() => {
      try {
        responseStream.write(": heartbeat\n\n");
      } catch {
        /* stream may have closed */
      }
    }, HEARTBEAT_INTERVAL_MS);

    try {
      log.info("Proxying agent request (streaming)", { gleanHost: GLEAN_HOST });

      const controller = new AbortController();
      const fetchTimeout = setTimeout(() => controller.abort(), GLEAN_FETCH_TIMEOUT_MS);

      let gleanResp: Response;
      try {
        gleanResp = await fetch(url, {
          method: "POST",
          headers: {
            Authorization: gleanToken,
            "X-Glean-Auth-Type": "OAUTH",
            "Content-Type": "application/json",
          },
          body,
          signal: controller.signal,
        });
      } finally {
        clearTimeout(fetchTimeout);
      }

      const respBody = await gleanResp.text();
      clearInterval(heartbeat);

      if (!gleanResp.ok) {
        log.warn("Glean returned non-OK", {
          status: gleanResp.status,
          bodyLength: respBody.length,
          body: respBody.slice(0, 2000),
          respHeaders: Object.fromEntries(gleanResp.headers.entries()),
        });
        const retryAfter = gleanResp.headers.get("Retry-After") || undefined;
        responseStream.write(
          `data: ${JSON.stringify({
            error: `Glean API returned ${gleanResp.status}`,
            status: gleanResp.status,
            ...(retryAfter ? { retryAfter } : {}),
          })}\n\n`,
        );
      } else {
        responseStream.write(`data: ${respBody}\n\n`);
      }
    } catch (err) {
      clearInterval(heartbeat);
      log.error("Failed to reach Glean", err);
      responseStream.write(
        `data: ${JSON.stringify({ error: "Failed to reach Glean backend", status: 502 })}\n\n`,
      );
    }

    responseStream.end();
  },
);
