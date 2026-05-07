/**
 * Seeds the GleanSites-Config DynamoDB table with initial admin emails.
 * Only writes if the "auth" config item doesn't already exist (idempotent).
 *
 * Usage:
 *   CONFIG_TABLE=GleanSites-Config ADMIN_EMAILS="admin@co.com,admin2@co.com" npx tsx scripts/seed-config.ts
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";

const CONFIG_TABLE = process.env.CONFIG_TABLE;
const ADMIN_EMAILS = process.env.ADMIN_EMAILS || "";

if (!CONFIG_TABLE) {
  console.error("CONFIG_TABLE env var is required");
  process.exit(1);
}

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}));

async function seed() {
  // Check if auth config already exists
  const existing = await client.send(
    new GetCommand({
      TableName: CONFIG_TABLE,
      Key: { pk: "CONFIG", sk: "auth" },
    }),
  );

  if (existing.Item) {
    console.log("Auth config already exists — skipping seed (use admin UI to update)");
    return;
  }

  const adminEmails = ADMIN_EMAILS
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (adminEmails.length === 0) {
    console.log("No ADMIN_EMAILS provided — skipping seed");
    return;
  }

  await client.send(
    new PutCommand({
      TableName: CONFIG_TABLE,
      Item: {
        pk: "CONFIG",
        sk: "auth",
        data: { adminEmails },
        updatedAt: new Date().toISOString(),
      },
    }),
  );

  console.log(`Seeded auth config with ${adminEmails.length} admin email(s):`, adminEmails);
}

seed().catch((err) => {
  console.error("Failed to seed config:", err);
  process.exit(1);
});
