/**
 * One-time cleanup: delete ghost site records from the Sites table.
 * Ghost records were created by DynamoDB UpdateCommand upserts on deleted sites —
 * they have counter fields (totalRuns, totalViews) but no `name` or `authorId`.
 *
 * Usage: npx tsx scripts/cleanup-ghost-sites.ts [--dry-run]
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand, BatchWriteCommand } from "@aws-sdk/lib-dynamodb";

const TABLE = process.env.SITES_TABLE || "GleanSites-Sites";
const REGION = process.env.AWS_REGION || "us-east-1";
const DRY_RUN = process.argv.includes("--dry-run");

const client = DynamoDBDocumentClient.from(new DynamoDBClient({ region: REGION }));

async function main() {
  console.log(`Scanning ${TABLE} for ghost records (missing 'name' attribute)...`);
  if (DRY_RUN) console.log("DRY RUN — no records will be deleted.\n");

  const ghosts: string[] = [];
  let startKey: Record<string, unknown> | undefined;

  do {
    const result = await client.send(
      new ScanCommand({
        TableName: TABLE,
        FilterExpression: "attribute_not_exists(#n)",
        ExpressionAttributeNames: { "#n": "name" },
        ProjectionExpression: "siteId",
        ExclusiveStartKey: startKey,
      }),
    );

    for (const item of result.Items ?? []) {
      ghosts.push(item.siteId as string);
    }
    startKey = result.LastEvaluatedKey;
  } while (startKey);

  console.log(`Found ${ghosts.length} ghost record(s).\n`);

  if (ghosts.length === 0 || DRY_RUN) {
    if (DRY_RUN && ghosts.length > 0) {
      console.log("Ghost siteIds:");
      for (const id of ghosts) console.log(`  ${id}`);
    }
    return;
  }

  // Batch delete (25 per request)
  for (let i = 0; i < ghosts.length; i += 25) {
    const batch = ghosts.slice(i, i + 25);
    await client.send(
      new BatchWriteCommand({
        RequestItems: {
          [TABLE]: batch.map((siteId) => ({
            DeleteRequest: { Key: { siteId } },
          })),
        },
      }),
    );
    console.log(`Deleted batch ${Math.floor(i / 25) + 1}: ${batch.length} records`);
  }

  console.log(`\nDone. Deleted ${ghosts.length} ghost records.`);
}

main().catch((err) => {
  console.error("Fatal:", err);
  process.exit(1);
});
