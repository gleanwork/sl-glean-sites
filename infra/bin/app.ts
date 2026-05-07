#!/usr/bin/env node
import "source-map-support/register";
import * as cdk from "aws-cdk-lib";
import { StorageStack } from "../lib/storage-stack";
import { ApiStack } from "../lib/api-stack";
import { HostingStack } from "../lib/hosting-stack";
import { CICDStack } from "../lib/cicd-stack";

const app = new cdk.App();

cdk.Tags.of(app).add("Project", "GleanSites");
cdk.Tags.of(app).add("ManagedBy", "CDK");

const env = {
  account: process.env.CDK_DEFAULT_ACCOUNT,
  region: "us-east-1", // CloudFront ACM certificates require us-east-1
};

// ──────────────────────────────────────────────
// Configuration — CDK context variables
// ──────────────────────────────────────────────

const GLEAN_BACKEND_HOST = app.node.tryGetContext("gleanBackendHost");
if (!GLEAN_BACKEND_HOST) {
  throw new Error(
    "Missing required CDK context: gleanBackendHost. " +
    "Pass via -c gleanBackendHost=your-instance-be.glean.com",
  );
}

const GLEAN_INSTANCE = app.node.tryGetContext("gleanInstance") || "";
const ADMIN_EMAILS = app.node.tryGetContext("adminEmails") || "";
const GLEAN_APP_DOMAIN =
  app.node.tryGetContext("gleanAppDomain") ||
  process.env.GLEAN_APP_DOMAIN ||
  "app.glean.com";
const GLEAN_OAUTH_CLIENT_ID =
  app.node.tryGetContext("gleanOAuthClientId") ||
  process.env.GLEAN_OAUTH_CLIENT_ID ||
  "";

// Read from process.env to avoid storing the secret in cdk.context.json
const GLEAN_OAUTH_CLIENT_SECRET = process.env.GLEAN_OAUTH_CLIENT_SECRET || "";

// Custom domain: -c domainName=sites.yourdomain.com -c hostedZoneId=ZXXXXX
const DOMAIN_NAME = app.node.tryGetContext("domainName") || "";
const HOSTED_ZONE_ID = app.node.tryGetContext("hostedZoneId") || "";
const ZONE_NAME = DOMAIN_NAME
  ? DOMAIN_NAME.split(".").slice(1).join(".")
  : "";

// GitHub Actions OIDC: -c githubRepo=your-org/sl-glean-sites
const GITHUB_REPO = app.node.tryGetContext("githubRepo") || "";

// ──────────────────────────────────────────────
// Stack 0: CI/CD (GitHub Actions OIDC)
// ──────────────────────────────────────────────

if (GITHUB_REPO) {
  new CICDStack(app, "GleanSitesCICD", {
    env,
    description: "Glean Sites — GitHub Actions OIDC federation",
    githubRepo: GITHUB_REPO,
  });
}

// ──────────────────────────────────────────────
// Stack 1: Storage (DynamoDB — Sites, UserData, Events, Config)
// ──────────────────────────────────────────────

const storage = new StorageStack(app, "GleanSitesStorage", {
  env,
  description: "Glean Sites — DynamoDB tables for sites, user data, events, and config",
});

// ──────────────────────────────────────────────
// Stack 2: API (API Gateway + Lambda handlers + Custom Authorizer)
// ──────────────────────────────────────────────

const API_DOMAIN_NAME = DOMAIN_NAME ? `api.${DOMAIN_NAME}` : "";

const api = new ApiStack(app, "GleanSitesApi", {
  env,
  description: "Glean Sites — API Gateway + Lambda CRUD handlers",
  sitesTable: storage.sitesTable,
  userDataTable: storage.userDataTable,
  eventsTable: storage.eventsTable,
  configTable: storage.configTable,
  allowedOrigin: DOMAIN_NAME ? `https://${DOMAIN_NAME}` : undefined,
  gleanBackendHost: GLEAN_BACKEND_HOST,
  gleanInstance: GLEAN_INSTANCE,
  adminEmails: ADMIN_EMAILS,
  oauthClientId: GLEAN_OAUTH_CLIENT_ID,
  oauthClientSecret: GLEAN_OAUTH_CLIENT_SECRET,
  ...(API_DOMAIN_NAME && HOSTED_ZONE_ID && ZONE_NAME
    ? { apiDomainName: API_DOMAIN_NAME, hostedZoneId: HOSTED_ZONE_ID, zoneName: ZONE_NAME }
    : {}),
});

// ──────────────────────────────────────────────
// Stack 3: Hosting (S3 + CloudFront + optional ACM/Route53)
// ──────────────────────────────────────────────

new HostingStack(app, "GleanSitesHosting", {
  env,
  description: "Glean Sites — S3 + CloudFront distribution",
  api: api.api,
  gleanBackendHost: GLEAN_BACKEND_HOST,
  gleanAppDomain: GLEAN_APP_DOMAIN,
  ...(DOMAIN_NAME && HOSTED_ZONE_ID && ZONE_NAME
    ? { domainName: DOMAIN_NAME, hostedZoneId: HOSTED_ZONE_ID, zoneName: ZONE_NAME }
    : {}),
});
