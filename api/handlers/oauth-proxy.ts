/**
 * OAuth token proxy Lambda — exchanges auth codes and refresh tokens
 * with Glean's /oauth/token on behalf of the browser.
 *
 * The static OAuth client registered with Glean uses client_secret_post:
 * the browser sends the auth code (or refresh token) to this proxy,
 * which adds client_secret in the form body before forwarding to Glean.
 *
 * Route: POST /api/oauth/token (no authorizer — user is mid-auth)
 */

import type {
  APIGatewayProxyEvent,
  APIGatewayProxyResult,
} from "aws-lambda";

const GLEAN_INSTANCE = process.env.GLEAN_INSTANCE || "";
const GLEAN_BACKEND_HOST =
  process.env.GLEAN_BACKEND_HOST ||
  (GLEAN_INSTANCE ? `${GLEAN_INSTANCE}-be.glean.com` : "");
const CLIENT_ID = process.env.GLEAN_OAUTH_CLIENT_ID || "";
const CLIENT_SECRET = process.env.GLEAN_OAUTH_CLIENT_SECRET || "";
const ALLOWED_REDIRECT_URI = process.env.ALLOWED_REDIRECT_URI || "";
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "";
const IS_LAMBDA = !!process.env.AWS_LAMBDA_FUNCTION_NAME;

const ALLOWED_ORIGINS = ALLOWED_ORIGIN
  ? [ALLOWED_ORIGIN]
  : ["http://localhost:5173", "http://localhost:9090"];

const FORWARDED_FIELDS = new Set([
  "grant_type",
  "code",
  "redirect_uri",
  "client_id",
  "code_verifier",
  "refresh_token",
  "scope",
]);

function corsOrigin(requestOrigin?: string): string {
  if (requestOrigin && ALLOWED_ORIGINS.includes(requestOrigin))
    return requestOrigin;
  return ALLOWED_ORIGINS[0];
}

function corsHeaders(origin?: string): Record<string, string> {
  return {
    "Access-Control-Allow-Origin": corsOrigin(origin),
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Content-Type": "application/json",
  };
}

function errorResponse(
  status: number,
  error: string,
  origin?: string,
): APIGatewayProxyResult {
  return {
    statusCode: status,
    headers: corsHeaders(origin),
    body: JSON.stringify({ error }),
  };
}

export const handler = async (
  event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> => {
  const origin = event.headers?.origin || event.headers?.Origin;
  const headers = corsHeaders(origin);

  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers, body: "" };
  }

  if (event.httpMethod !== "POST") {
    return errorResponse(405, "Method not allowed", origin);
  }
  if (!GLEAN_BACKEND_HOST) {
    console.error("OAuth proxy misconfigured: GLEAN_BACKEND_HOST is not set");
    return errorResponse(502, "OAuth proxy misconfigured", origin);
  }
  if (IS_LAMBDA && (!ALLOWED_REDIRECT_URI || !ALLOWED_ORIGIN)) {
    console.error("OAuth proxy misconfigured: ALLOWED_ORIGIN and ALLOWED_REDIRECT_URI are required");
    return errorResponse(502, "OAuth proxy misconfigured", origin);
  }

  // --- Parse request body ---

  let body: Record<string, string>;
  try {
    body = JSON.parse(event.body || "{}");
  } catch {
    return errorResponse(400, "Invalid JSON body", origin);
  }

  // --- Validate redirect_uri to prevent open redirect ---

  const requestUri = body.redirect_uri || "";
  if (requestUri && ALLOWED_REDIRECT_URI && requestUri !== ALLOWED_REDIRECT_URI) {
    console.warn(
      `Redirect URI mismatch: got "${requestUri.slice(0, 80)}", expected "${ALLOWED_REDIRECT_URI.slice(0, 80)}"`,
    );
    return errorResponse(400, "Invalid redirect_uri", origin);
  }

  // --- Build form body: whitelist fields + inject secret ---

  const formData: Record<string, string> = {};
  for (const key of FORWARDED_FIELDS) {
    if (body[key]) {
      formData[key] = body[key];
    }
  }

  if (CLIENT_SECRET) {
    formData.client_secret = CLIENT_SECRET;
  }

  const grantType = formData.grant_type || "unknown";
  const tokenUrl = `https://${GLEAN_BACKEND_HOST}/oauth/token`;

  if (!CLIENT_ID || formData.client_id !== CLIENT_ID) {
    console.warn("OAuth proxy rejected unexpected client_id", {
      providedPrefix: (formData.client_id || "").slice(0, 8),
      hasExpectedClientId: !!CLIENT_ID,
    });
    return errorResponse(400, "Invalid client_id", origin);
  }

  console.log(
    `Proxying token request: grant_type=${grantType}, client_id=${(formData.client_id || "MISSING").slice(0, 40)}, has_secret=${!!CLIENT_SECRET}`,
  );

  // --- Forward to Glean ---

  try {
    const formBody = new URLSearchParams(formData).toString();

    const resp = await fetch(tokenUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: formBody,
    });

    const responseBody = await resp.text();

    if (!resp.ok) {
      console.warn(
        `Glean token error: status=${resp.status}, body=${responseBody.slice(0, 500)}`,
      );
    }

    return {
      statusCode: resp.status,
      headers,
      body: responseBody,
    };
  } catch (err) {
    console.error("Token proxy error:", err);
    return errorResponse(502, "Token exchange failed", origin);
  }
};
