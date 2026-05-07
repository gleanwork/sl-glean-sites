/**
 * Custom API Gateway Lambda authorizer that validates Glean-issued JWTs.
 *
 * Checks:
 *  - Token signature verifies against Glean's OAuth JWKS
 *  - `exp` claim is not expired
 *  - `iss` matches the expected Glean backend
 *  - `email` or `sub` claim is present (user identity)
 *
 * Returns an API Gateway policy document with identity claims in the
 * authorizer context (read by extractCaller in api/lib/auth.ts).
 *
 * The JWKS endpoint is public OAuth metadata exposed by Glean at
 * `https://<instance>-be.glean.com/api/oauth/jwks`.
 */

import type {
  APIGatewayTokenAuthorizerEvent,
  APIGatewayAuthorizerResult,
} from "aws-lambda";
import {
  decodeProtectedHeader,
  importJWK,
  jwtVerify,
  type JWK,
  type JWTPayload,
} from "jose";

const GLEAN_INSTANCE = process.env.GLEAN_INSTANCE || "";
const GLEAN_BACKEND_HOST =
  process.env.GLEAN_BACKEND_HOST ||
  (GLEAN_INSTANCE ? `${GLEAN_INSTANCE}-be.glean.com` : "");
const EXPECTED_ISSUER =
  process.env.GLEAN_ISSUER ||
  (GLEAN_BACKEND_HOST ? `https://${GLEAN_BACKEND_HOST}/oauth` : "");
const JWKS_URI =
  process.env.GLEAN_JWKS_URI ||
  (GLEAN_BACKEND_HOST ? `https://${GLEAN_BACKEND_HOST}/api/oauth/jwks` : "");
const JWKS_CACHE_MS = 60 * 60 * 1000;

let jwksCache: { keys: JWK[]; expiresAt: number } | null = null;

function generatePolicy(
  principalId: string,
  effect: "Allow" | "Deny",
  resource: string,
  context?: Record<string, string>,
): APIGatewayAuthorizerResult {
  return {
    principalId,
    policyDocument: {
      Version: "2012-10-17",
      Statement: [
        {
          Action: "execute-api:Invoke",
          Effect: effect,
          Resource: resource,
        },
      ],
    },
    ...(context ? { context } : {}),
  };
}

async function getJwks(): Promise<JWK[]> {
  if (jwksCache && jwksCache.expiresAt > Date.now()) {
    return jwksCache.keys;
  }

  if (!JWKS_URI) {
    throw new Error("GLEAN_JWKS_URI or GLEAN_BACKEND_HOST is required");
  }

  const resp = await fetch(JWKS_URI);
  if (!resp.ok) {
    throw new Error(`JWKS fetch failed with HTTP ${resp.status}`);
  }

  const body = (await resp.json()) as { keys?: JWK[] };
  if (!Array.isArray(body.keys) || body.keys.length === 0) {
    throw new Error("JWKS response did not contain keys");
  }

  jwksCache = { keys: body.keys, expiresAt: Date.now() + JWKS_CACHE_MS };
  return body.keys;
}

async function verifyToken(token: string): Promise<JWTPayload> {
  if (!EXPECTED_ISSUER) {
    throw new Error("GLEAN_ISSUER or GLEAN_BACKEND_HOST is required");
  }

  const header = decodeProtectedHeader(token);
  const alg = header.alg;
  if (!alg || alg === "none") {
    throw new Error("JWT is missing a supported signing algorithm");
  }

  const keys = await getJwks();
  const candidates = header.kid
    ? keys.filter((key) => key.kid === header.kid)
    : keys;

  if (candidates.length === 0) {
    throw new Error("No matching JWKS key found for token");
  }

  let lastError: unknown;
  for (const jwk of candidates) {
    try {
      const key = await importJWK(jwk, alg);
      const result = await jwtVerify(token, key, {
        issuer: EXPECTED_ISSUER,
        algorithms: [alg],
      });
      return result.payload;
    } catch (err) {
      lastError = err;
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("JWT signature verification failed");
}

export async function handler(
  event: APIGatewayTokenAuthorizerEvent,
): Promise<APIGatewayAuthorizerResult> {
  const raw = event.authorizationToken || "";
  const token = raw.replace(/^Bearer\s+/i, "");

  if (!token) {
    console.error("AUTH_FAIL: empty token", { rawLength: raw.length });
    throw new Error("Unauthorized");
  }

  let payload: JWTPayload;
  try {
    payload = await verifyToken(token);
  } catch (err) {
    console.error("AUTH_FAIL: JWT verification failed", {
      tokenLength: token.length,
      error: err instanceof Error ? err.message : String(err),
    });
    throw new Error("Unauthorized");
  }

  const email = (payload.email as string) || "";
  const sub = (payload.sub as string) || "";
  const name = (payload.name as string) || "";

  if (!email && !sub) {
    console.error("AUTH_FAIL: no email or sub", {
      claims: Object.keys(payload),
    });
    throw new Error("Unauthorized");
  }

  const principalId = sub || email;

  // Wildcard resource so the cached policy works for all methods/paths
  const resourceArn = event.methodArn.split("/").slice(0, 2).join("/") + "/*";

  return generatePolicy(principalId, "Allow", resourceArn, {
    email,
    sub,
    name,
  });
}
