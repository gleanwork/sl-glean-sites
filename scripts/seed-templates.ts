/**
 * Seed template definitions into DynamoDB as real Sites.
 *
 * Usage:
 *   npx tsx scripts/seed-templates.ts
 *
 * Reads template definitions from src/lib/templates.ts and upserts them
 * into the Sites table with isTemplate=true. Preserves createdAt on
 * existing templates; always refreshes content and updatedAt.
 *
 * Requires:
 *   - AWS credentials in env (or default credential chain)
 *   - SITES_TABLE env var (defaults to "GleanSites-Sites")
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { templates } from "../src/lib/templates";

const SITES_TABLE = process.env.SITES_TABLE || "GleanSites-Sites";

const rawClient = new DynamoDBClient(
  process.env.DYNAMODB_ENDPOINT
    ? {
        endpoint: process.env.DYNAMODB_ENDPOINT,
        region: "us-east-1",
        credentials: { accessKeyId: "local", secretAccessKey: "local" },
      }
    : {},
);

const ddb = DynamoDBDocumentClient.from(rawClient, {
  marshallOptions: { removeUndefinedValues: true },
});

async function seedTemplates() {
  const now = new Date().toISOString();
  let created = 0;
  let updated = 0;

  for (const tpl of templates) {
    const existing = await ddb.send(
      new GetCommand({
        TableName: SITES_TABLE,
        Key: { siteId: tpl.siteId },
        ProjectionExpression: "createdAt",
      }),
    );

    const createdAt = (existing.Item?.createdAt as string) || now;

    await ddb.send(
      new PutCommand({
        TableName: SITES_TABLE,
        Item: {
          siteId: tpl.siteId,
          name: tpl.name,
          description: tpl.description,
          visibility: "published",
          elements: tpl.elements,
          layout: tpl.layout,
          variables: tpl.variables,
          authorId: "system",
          authorName: "Glean",
          isTemplate: true,
          templatePK: "TEMPLATE",
          forkedFrom: tpl.id,
          createdAt,
          updatedAt: now,
          totalRuns: 0,
          totalViews: 0,
        },
      }),
    );

    if (existing.Item) {
      updated++;
      console.log(`  Updated: ${tpl.name} (${tpl.siteId})`);
    } else {
      created++;
      console.log(`  Created: ${tpl.name} (${tpl.siteId})`);
    }
  }

  console.log(`\nDone: ${created} created, ${updated} updated, ${templates.length} total templates.`);
}

console.log(`Seeding ${templates.length} templates into ${SITES_TABLE}...\n`);
seedTemplates().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
