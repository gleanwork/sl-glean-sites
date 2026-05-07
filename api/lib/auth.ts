/**
 * Extract caller identity from an API Gateway proxy event.
 *
 * With the custom Glean JWT authorizer, identity is in
 * event.requestContext.authorizer (flat context from the authorizer Lambda).
 * In dev mode (Express dev server), the same shape is simulated.
 */

import type { APIGatewayProxyEvent } from "aws-lambda";
import type { CallerIdentity } from "./types";
import { isEmailAdmin } from "./config-cache";

export function extractCaller(event: APIGatewayProxyEvent): CallerIdentity {
  const auth = event.requestContext.authorizer ?? {};

  const sub = auth.sub ?? auth.principalId ?? "";
  const email = auth.email ?? "";
  const name = auth.name ?? "";
  const displayName = name || email || sub;

  return { userId: email || sub, email, displayName, groups: [] };
}

export async function isAdmin(caller: CallerIdentity): Promise<boolean> {
  if (!caller.email) return false;
  return isEmailAdmin(caller.email);
}
