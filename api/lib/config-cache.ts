/**
 * In-memory config cache backed by the GleanSites-Config DynamoDB table.
 *
 * Loads admin emails (and optionally agent IDs) on first access, then
 * refreshes every TTL_MS. Used by isAdmin() and the config handler.
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";

const CONFIG_TABLE = process.env.CONFIG_TABLE || "GleanSites-Config";

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const TTL_MS = 5 * 60 * 1000; // 5 minutes

interface ConfigData {
  adminEmails: string[];
  agents: Record<string, string>;
  loadedAt: number;
}

let cached: ConfigData | null = null;

export async function getConfig(): Promise<ConfigData> {
  if (cached && Date.now() - cached.loadedAt < TTL_MS) {
    return cached;
  }

  const adminEmails: string[] = [];
  const agents: Record<string, string> = {};

  try {
    const result = await client.send(
      new ScanCommand({ TableName: CONFIG_TABLE }),
    );

    for (const item of result.Items ?? []) {
      if (item.sk === "auth" && item.data) {
        const data = item.data as Record<string, unknown>;
        if (Array.isArray(data.adminEmails)) {
          adminEmails.push(
            ...data.adminEmails.filter((e: unknown) => typeof e === "string"),
          );
        }
      }
      if (item.sk === "agents" && item.data) {
        const data = item.data as Record<string, string>;
        for (const [key, val] of Object.entries(data)) {
          if (typeof val === "string" && val.trim()) {
            agents[key] = val.trim();
          }
        }
      }
    }
  } catch (err) {
    // Fall back to env var if table doesn't exist yet (first deploy)
    const envEmails = process.env.ADMIN_EMAILS || "";
    if (envEmails) {
      adminEmails.push(
        ...envEmails.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean),
      );
    }
    console.warn("[config-cache] Failed to load from DynamoDB, using env fallback:", err);
  }

  // Merge env var as seed (always include env-defined admins)
  const envEmails = (process.env.ADMIN_EMAILS || "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  for (const e of envEmails) {
    if (!adminEmails.map((a) => a.toLowerCase()).includes(e)) {
      adminEmails.push(e);
    }
  }

  cached = { adminEmails, agents, loadedAt: Date.now() };
  return cached;
}

export function invalidateCache(): void {
  cached = null;
}

export async function getAdminEmails(): Promise<string[]> {
  const config = await getConfig();
  return config.adminEmails;
}

export async function isEmailAdmin(email: string): Promise<boolean> {
  const admins = await getAdminEmails();
  return admins.map((e) => e.toLowerCase()).includes(email.toLowerCase());
}

export async function updateConfigSection(
  section: string,
  data: Record<string, unknown>,
): Promise<void> {
  await client.send(
    new PutCommand({
      TableName: CONFIG_TABLE,
      Item: {
        pk: "CONFIG",
        sk: section,
        data,
        updatedAt: new Date().toISOString(),
      },
    }),
  );
  invalidateCache();
}

export async function getFullConfig(): Promise<Record<string, unknown>> {
  const result = await client.send(
    new ScanCommand({ TableName: CONFIG_TABLE }),
  );

  const config: Record<string, unknown> = {};
  for (const item of result.Items ?? []) {
    if (item.sk && item.data) {
      config[item.sk as string] = item.data;
    }
  }
  return config;
}
