/**
 * HTTP response helpers for Lambda proxy integration.
 *
 * Every response includes CORS headers and a unique X-Request-Id
 * for tracing (maps to the CloudWatch Logs request).
 */

import type { APIGatewayProxyResult } from "aws-lambda";
import { randomUUID } from "node:crypto";

const ALLOWED_ORIGINS = process.env.ALLOWED_ORIGIN
  ? [process.env.ALLOWED_ORIGIN]
  : ["http://localhost:5173", "http://localhost:9090"];

function corsOrigin(requestOrigin?: string): string {
  if (requestOrigin && ALLOWED_ORIGINS.includes(requestOrigin)) return requestOrigin;
  return ALLOWED_ORIGINS[0];
}

let _requestOrigin: string | undefined;

/** Call at the top of each handler to capture the request Origin header for CORS. */
export function setRequestOrigin(origin: string | undefined): void {
  _requestOrigin = origin;
}

function corsHeaders(): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": corsOrigin(_requestOrigin),
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Api-Key",
    "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
  };
}

function headers(contentType?: string): Record<string, string> {
  return {
    ...(contentType ? { "Content-Type": contentType } : {}),
    "X-Request-Id": randomUUID(),
    ...corsHeaders(),
  };
}

export function ok(body: unknown): APIGatewayProxyResult {
  return {
    statusCode: 200,
    headers: headers("application/json"),
    body: JSON.stringify(body),
  };
}

export function created(body: unknown): APIGatewayProxyResult {
  return {
    statusCode: 201,
    headers: headers("application/json"),
    body: JSON.stringify(body),
  };
}

export function noContent(): APIGatewayProxyResult {
  return {
    statusCode: 204,
    headers: headers(),
    body: "",
  };
}

export function badRequest(message: string): APIGatewayProxyResult {
  return {
    statusCode: 400,
    headers: headers("application/json"),
    body: JSON.stringify({ error: message }),
  };
}

export function forbidden(message = "Forbidden"): APIGatewayProxyResult {
  return {
    statusCode: 403,
    headers: headers("application/json"),
    body: JSON.stringify({ error: message }),
  };
}

export function notFound(message = "Not found"): APIGatewayProxyResult {
  return {
    statusCode: 404,
    headers: headers("application/json"),
    body: JSON.stringify({ error: message }),
  };
}

export function serverError(
  message = "Internal server error",
): APIGatewayProxyResult {
  return {
    statusCode: 500,
    headers: headers("application/json"),
    body: JSON.stringify({ error: message }),
  };
}

/** Safely parse a JSON body, returning `null` on malformed input. */
export function parseBody<T = unknown>(raw: string | null): T | null {
  try {
    return JSON.parse(raw || "{}") as T;
  } catch {
    return null;
  }
}

/** Safely decode a base64url cursor into a DynamoDB start key, or `undefined`. */
export function parseCursor(cursor: string | undefined): Record<string, unknown> | undefined {
  if (!cursor) return undefined;
  try {
    return JSON.parse(Buffer.from(cursor, "base64url").toString());
  } catch {
    return undefined;
  }
}
