/**
 * Shared DynamoDB client and table name accessors.
 * All handlers import from here — single client instance per Lambda container.
 *
 * Set DYNAMODB_ENDPOINT for local development (e.g. http://localhost:8000).
 */

import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";

const rawClient = new DynamoDBClient(
  process.env.DYNAMODB_ENDPOINT
    ? {
        endpoint: process.env.DYNAMODB_ENDPOINT,
        region: "us-east-1",
        credentials: { accessKeyId: "local", secretAccessKey: "local" },
      }
    : {},
);

export const ddb = DynamoDBDocumentClient.from(rawClient, {
  marshallOptions: { removeUndefinedValues: true },
});

export const SITES_TABLE = process.env.SITES_TABLE!;
export const USER_DATA_TABLE = process.env.USER_DATA_TABLE!;
export const EVENTS_TABLE = process.env.EVENTS_TABLE!;
