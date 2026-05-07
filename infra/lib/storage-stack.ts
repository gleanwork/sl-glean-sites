import * as cdk from "aws-cdk-lib";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import { Construct } from "constructs";

export class StorageStack extends cdk.Stack {
  readonly sitesTable: dynamodb.Table;
  readonly userDataTable: dynamodb.Table;
  readonly eventsTable: dynamodb.Table;
  readonly configTable: dynamodb.Table;

  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // ──────────────────────────────────────────────
    // Sites table — one row per site definition
    // PK: siteId (UUID)
    // ──────────────────────────────────────────────

    this.sitesTable = new dynamodb.Table(this, "SitesTable", {
      tableName: "GleanSites-Sites",
      partitionKey: { name: "siteId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      deletionProtection: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Browse tab: all published sites sorted by updatedAt
    // Lambda manages the `publishedPK` attribute — set to "PUBLISHED" when
    // visibility is "published", removed when unpublished.
    this.sitesTable.addGlobalSecondaryIndex({
      indexName: "PublishedSitesByDate",
      partitionKey: { name: "publishedPK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "updatedAt", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Browse tab: all template sites sorted by updatedAt
    // Lambda manages the `templatePK` attribute — set to "TEMPLATE" for
    // centrally-managed template sites (seeded from code on deploy).
    this.sitesTable.addGlobalSecondaryIndex({
      indexName: "TemplateSitesByDate",
      partitionKey: { name: "templatePK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "updatedAt", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // My Sites tab: sites created by a specific user
    this.sitesTable.addGlobalSecondaryIndex({
      indexName: "SitesByAuthor",
      partitionKey: { name: "authorId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "updatedAt", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ──────────────────────────────────────────────
    // UserData table — single-table design for per-user data
    // PK: USER#<userId>   SK: PROFILE | BOOKMARK#<siteId> | SHARE#<siteId> | RUN#<siteId>#<runId> | PREFS
    // ──────────────────────────────────────────────

    this.userDataTable = new dynamodb.Table(this, "UserDataTable", {
      tableName: "GleanSites-UserData",
      partitionKey: { name: "userId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      timeToLiveAttribute: "ttl",
      deletionProtection: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Share popover: "who is this site shared with?" + cleanup on site delete
    this.userDataTable.addGlobalSecondaryIndex({
      indexName: "SharesBySite",
      partitionKey: { name: "siteId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "userId", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Admin: list all users sorted by last active.
    // PROFILE records set `profilePK` = "PROFILE" and `lastActive` as SK attributes.
    this.userDataTable.addGlobalSecondaryIndex({
      indexName: "AllUsers",
      partitionKey: { name: "profilePK", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "lastActive", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ──────────────────────────────────────────────
    // Events table — raw events + daily aggregates
    // Raw events:  PK = eventType, SK = timestamp#eventId  (90-day TTL)
    // Aggregates:  PK = DAILY#GLOBAL | DAILY#SITE#<id> | DAILY#USER#<id>, SK = date  (no TTL)
    // ──────────────────────────────────────────────

    this.eventsTable = new dynamodb.Table(this, "EventsTable", {
      tableName: "GleanSites-Events",
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      timeToLiveAttribute: "ttl",
      deletionProtection: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // Admin drill-down: all events for a specific site
    this.eventsTable.addGlobalSecondaryIndex({
      indexName: "EventsBySite",
      partitionKey: { name: "siteId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // Admin drill-down: all events for a specific user
    this.eventsTable.addGlobalSecondaryIndex({
      indexName: "EventsByUser",
      partitionKey: { name: "userId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      projectionType: dynamodb.ProjectionType.ALL,
    });

    // ──────────────────────────────────────────────
    // Config table — admin-managed configuration
    // PK: CONFIG, SK: section (e.g. "auth", "agents")
    // ──────────────────────────────────────────────

    this.configTable = new dynamodb.Table(this, "ConfigTable", {
      tableName: "GleanSites-Config",
      partitionKey: { name: "pk", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sk", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      pointInTimeRecoverySpecification: { pointInTimeRecoveryEnabled: true },
      deletionProtection: true,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
    });

    // ──────────────────────────────────────────────
    // Outputs
    // ──────────────────────────────────────────────

    new cdk.CfnOutput(this, "ConfigTableName", {
      value: this.configTable.tableName,
    });
    new cdk.CfnOutput(this, "ConfigTableArn", {
      value: this.configTable.tableArn,
    });
    new cdk.CfnOutput(this, "SitesTableName", {
      value: this.sitesTable.tableName,
    });
    new cdk.CfnOutput(this, "SitesTableArn", {
      value: this.sitesTable.tableArn,
    });
    new cdk.CfnOutput(this, "UserDataTableName", {
      value: this.userDataTable.tableName,
    });
    new cdk.CfnOutput(this, "UserDataTableArn", {
      value: this.userDataTable.tableArn,
    });
    new cdk.CfnOutput(this, "EventsTableName", {
      value: this.eventsTable.tableName,
    });
    new cdk.CfnOutput(this, "EventsTableArn", {
      value: this.eventsTable.tableArn,
    });
  }
}
