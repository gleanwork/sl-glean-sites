/**
 * Config Lambda handler — admin-managed application configuration.
 *
 * Routes:
 *   GET  /api/config             — returns config (strips adminEmails for non-admins)
 *   GET  /api/config/admin-check — returns { isAdmin, email } for the current user
 *   PUT  /api/config             — admin-only; updates config sections
 */

import type { APIGatewayProxyEvent, APIGatewayProxyResult } from "aws-lambda";
import { extractCaller, isAdmin } from "../lib/auth";
import { getFullConfig, updateConfigSection, invalidateCache } from "../lib/config-cache";
import { ok, forbidden, badRequest, serverError, setRequestOrigin } from "../lib/response";
import { createLogger } from "../lib/logger";

const log = createLogger("config");

const VALID_SECTIONS = ["auth", "agents"];

export const handler = async (
  event: APIGatewayProxyEvent,
): Promise<APIGatewayProxyResult> => {
  try {
    setRequestOrigin(event.headers?.origin || event.headers?.Origin);
    const caller = extractCaller(event);
    const method = event.httpMethod;
    const path = event.resource;

    // GET /api/config/admin-check
    if (path === "/api/config/admin-check" && method === "GET") {
      const admin = await isAdmin(caller);
      return ok({ isAdmin: admin, email: caller.email });
    }

    // GET /api/config
    if (path === "/api/config" && method === "GET") {
      const config = await getFullConfig();
      const admin = await isAdmin(caller);

      if (!admin) {
        // Strip sensitive fields for non-admins
        const safe = { ...config };
        delete safe.auth;
        return ok(safe);
      }
      return ok(config);
    }

    // PUT /api/config — admin only
    if (path === "/api/config" && method === "PUT") {
      if (!(await isAdmin(caller))) return forbidden("Admin access required");

      let body: Record<string, unknown>;
      try {
        body = JSON.parse(event.body || "{}");
      } catch {
        return badRequest("Invalid JSON");
      }

      const section = body.section as string;
      const data = body.data as Record<string, unknown>;

      if (!section || !data) {
        return badRequest("Missing 'section' and 'data' fields");
      }
      if (!VALID_SECTIONS.includes(section)) {
        return badRequest(`Invalid section: ${section}. Valid: ${VALID_SECTIONS.join(", ")}`);
      }

      // Validate admin emails if updating auth section
      if (section === "auth" && data.adminEmails) {
        if (!Array.isArray(data.adminEmails)) {
          return badRequest("adminEmails must be an array");
        }
        const invalid = data.adminEmails.find(
          (e: unknown) => typeof e !== "string" || !e.includes("@"),
        );
        if (invalid) {
          return badRequest(`Invalid email in adminEmails: ${invalid}`);
        }
      }

      await updateConfigSection(section, data);
      invalidateCache();

      log.info("Config updated", { section, by: caller.email });
      return ok({ success: true, section });
    }

    return badRequest("Unknown route");
  } catch (err) {
    log.error("Config handler error", err);
    return serverError();
  }
};
