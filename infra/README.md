# Infrastructure (AWS CDK)

AWS CDK TypeScript project that provisions all cloud resources for Glean Sites.

## Stacks

| Stack | Purpose |
|-------|---------|
| **GleanSitesStorage** | DynamoDB tables (Sites, UserData, Events, Config) with GSIs and TTL |
| **GleanSitesApi** | API Gateway REST API, Lambda handlers, custom Glean JWT authorizer, WAF, CloudWatch alarms |
| **GleanSitesHosting** | S3 bucket, CloudFront distribution, optional ACM cert + Route53 records, WAF |
| **GleanSitesCICD** | GitHub Actions OIDC role (only created when `-c githubRepo=...` is passed) |

## Deploy

From the repository root:

```bash
./scripts/deploy.sh
```

From this `infra/` directory:

```bash
../scripts/deploy.sh
```

Other modes:
- `--frontend-only` — rebuild and upload frontend only (no CDK)
- `--infra-only` — CDK deploy only (no frontend build)

## CDK Context Variables

| Variable | Required | Description |
|----------|----------|-------------|
| `gleanBackendHost` | Yes | Glean backend hostname (e.g. `your-instance-be.glean.com`) |
| `gleanOAuthClientId` | Yes for OAuth | Glean OAuth client ID used by the token proxy |
| `gleanAppDomain` | No | Glean app domain for WebSDK/browser calls (defaults to `app.glean.com`) |
| `gleanInstance` | Yes for production | Glean instance name for JWT issuer validation (e.g. `your-instance`) |
| `adminEmails` | No | Comma-separated admin emails (seeds DynamoDB config table) |
| `domainName` | No | Custom domain (e.g. `sites.yourdomain.com`). Enables ACM + Route53. |
| `hostedZoneId` | No | Route53 hosted zone ID for the **parent** domain |
| `githubRepo` | No | GitHub `owner/repo` for OIDC role creation (e.g. `org/glean-sites`) |

## Custom Domain Setup

When `domainName` and `hostedZoneId` are set:

1. **Hosting stack** creates an ACM certificate for `sites.yourdomain.com`, validates via DNS in the hosted zone, and configures CloudFront with the custom domain as an alternate domain name. A Route53 A-record alias points the domain to CloudFront.

2. **API stack** creates a separate ACM certificate for `api.sites.yourdomain.com`, a regional API Gateway custom domain, and a Route53 A-record. This direct endpoint is used for agent streaming calls (bypasses CloudFront's buffered timeout).

The `hostedZoneId` must be the hosted zone for the **parent** domain (e.g., `yourdomain.com`), not the app subdomain. CDK derives the parent zone name from `domainName` by stripping the first label.

## Authentication

Authentication uses a **custom Lambda authorizer** that validates Glean-issued OAuth JWTs. The authorizer checks:

- Token signature against Glean's OAuth JWKS (`/api/oauth/jwks`)
- Token expiry (`exp` claim)
- Issuer matches the expected Glean OAuth issuer (`https://<backend-host>/oauth`)
- User identity (`email` and `sub` claims)

The authorizer result is cached for 5 minutes to reduce Lambda invocations. Admin authorization is handled server-side via an email whitelist stored in the Config DynamoDB table.

## CDK Commands

```bash
cd infra

# Install dependencies
pnpm install

# Synthesize CloudFormation templates
pnpm synth

# Show diff against deployed stacks
pnpm diff

# Deploy (prompts for approval on IAM/security changes)
pnpm cdk deploy --all \
  -c gleanBackendHost=your-instance-be.glean.com \
  -c gleanOAuthClientId=your-glean-oauth-client-id \
  -c gleanInstance=your-instance

# Destroy (use with caution — DynamoDB tables have RETAIN policy)
pnpm cdk destroy --all
```

## Region

All stacks are deployed to **`us-east-1`**. This is required because CloudFront ACM certificates must be in `us-east-1`.
