# Deployment Guide

End-to-end guide for deploying Glean Sites to AWS from scratch.

## Prerequisites

1. **AWS Account** with permissions to create: CloudFormation stacks, DynamoDB tables, Lambda functions, API Gateway, CloudFront distributions, S3 buckets, ACM certificates, Route53 records, WAF, SNS, IAM roles.

2. **Node.js 20+**, **pnpm 9+**, **AWS CLI**, and **AWS CDK CLI** installed locally.

3. **AWS CLI** configured with credentials that have deploy permissions. The CDK uses your default AWS profile.

4. **Route53 Hosted Zone** for your parent domain (e.g., `yourdomain.com`). You need the **Hosted Zone ID**. If your app will be at `sites.yourdomain.com`, the hosted zone must be for `yourdomain.com`.

5. **Glean Instance** with OAuth and API access. You need:
   - Your Glean backend hostname (e.g., `your-instance-be.glean.com`)
   - A registered Glean OAuth client (see [Glean OAuth Setup Guide](glean-oauth-setup.md))

> All infrastructure deploys to **`us-east-1`** (required for CloudFront ACM certificates).

### First Deploy in a New AWS Account

Bootstrap CDK once per AWS account/region before the first deploy:

```bash
aws sts get-caller-identity
cd infra
npx cdk bootstrap aws://ACCOUNT_ID/us-east-1
cd ..
```

Replace `ACCOUNT_ID` with the account returned by `aws sts get-caller-identity`. If you use a named profile, export `AWS_PROFILE` before running bootstrap and deploy.

## Step 1: Clone and Install

```bash
git clone https://github.com/gleanwork/sl-glean-sites.git
cd sl-glean-sites
pnpm install
```

## Step 2: Register Glean OAuth Client

1. In your **Glean Admin Console**, register a static OAuth application
2. **Redirect URI**: `https://sites.yourdomain.com/glean-callback`
3. **Required scopes**: `people`, `search`, `chat`, `mcp`, `agents`
4. Note the **Client ID** and **Client Secret**

See [Glean OAuth Setup Guide](glean-oauth-setup.md) for detailed instructions.

## Step 3: Create `.env.deploy`

```bash
cp .env.deploy.example .env.deploy
```

Edit `.env.deploy` with your values:

```bash
GLEAN_BACKEND_HOST="your-instance-be.glean.com"
GLEAN_INSTANCE="your-instance"
GLEAN_OAUTH_CLIENT_ID="your-glean-oauth-client-id"
GLEAN_OAUTH_CLIENT_SECRET="your-glean-oauth-client-secret"
DOMAIN_NAME="sites.yourdomain.com"
HOSTED_ZONE_ID="ZXXXXXXXXXXXXXXXXX"
ADMIN_EMAILS="admin@yourcompany.com"
```

`GLEAN_BACKEND_HOST` must correspond to the same Glean instance as `GLEAN_INSTANCE` (for example, `your-instance` and `your-instance-be.glean.com`).

If you are redeploying an existing internal deployment and need to preserve the current template catalog, set `SKIP_TEMPLATE_SEED="1"` before running the deploy script. Otherwise the deploy script upserts the public, customer-neutral templates from `src/lib/templates.ts`.

## Step 4: Deploy

```bash
./scripts/deploy.sh
```

This will:
1. Create DynamoDB tables (Sites, UserData, Events, Config)
2. Create API Gateway + Lambda handlers + custom Glean JWT authorizer
3. Create S3 bucket + CloudFront distribution
4. Create ACM certificates + Route53 records for your custom domain
5. Generate `.env.production` from stack outputs
6. Seed admin config into DynamoDB
7. Build and upload the frontend
8. Seed template sites into DynamoDB
9. Invalidate the CloudFront cache

After completion, the script prints:
- **App URL** — your deployed application
- **Agent API URL** — direct API Gateway endpoint for streaming

## Step 5: Verify

1. Open `https://sites.yourdomain.com`
2. You should be redirected to Glean for authentication
3. After login (through your corporate IdP), the home page should load
4. Create a new site and add an element to verify Glean connectivity
5. Check `/admin` to verify admin access (your email must be in `ADMIN_EMAILS`)
6. In the Admin Config tab, configure agent IDs if using dedicated Glean Agents

## Subsequent Deployments

```bash
./scripts/deploy.sh              # Full deploy (CDK + frontend)
./scripts/deploy.sh --frontend-only  # Frontend only (no CDK)
./scripts/deploy.sh --infra-only     # CDK only (no frontend)
```

## GitHub Actions CI/CD

### Setup OIDC Role

GitHub deploys are scoped to the `main` branch by default. If you deploy from tags or release branches, update the trust condition in `infra/lib/cicd-stack.ts`.

AWS accounts can only have one GitHub OIDC provider for `token.actions.githubusercontent.com`. If your account already has one, import or reuse that provider rather than creating a duplicate in a second stack.

1. Deploy the CICD stack by passing your GitHub repo:
   ```bash
   cd infra && npx cdk deploy GleanSitesCICD \
     -c githubRepo=your-org/your-repo \
     -c gleanBackendHost=your-instance-be.glean.com
   ```

2. The stack outputs a `GitHubActionsRoleArn`. Add it as a **repository secret** named `AWS_OIDC_ROLE_ARN`.

3. Add these as **repository secrets**:

   | Secret | Value |
   |--------|-------|
   | `GLEAN_OAUTH_CLIENT_SECRET` | Your Glean OAuth client secret |

4. Add these as **repository variables**:

   | Variable | Value |
   |----------|-------|
   | `DOMAIN_NAME` | `sites.yourdomain.com` |
   | `HOSTED_ZONE_ID` | Your Route53 hosted zone ID |
   | `GLEAN_BACKEND_HOST` | `your-instance-be.glean.com` |
   | `GLEAN_INSTANCE` | `your-instance` |
   | `GLEAN_OAUTH_CLIENT_ID` | Your Glean OAuth client ID |
   | `ADMIN_EMAILS` | Comma-separated admin emails |

### Workflows

- **CI** (`ci.yml`): Runs on pull requests — lint, typecheck, build, CDK diff.
- **Deploy** (`deploy.yml`): Runs on push to `main` — deploys CDK stacks, builds frontend, uploads to S3, invalidates CloudFront.

The CDK diff job requires `AWS_OIDC_ROLE_ARN` and the repository variables above. It will not work for forks that do not have access to those secrets and variables.

## DNS and SSL

When `domainName` and `hostedZoneId` are configured:

- **App domain** (`sites.yourdomain.com`): ACM certificate with DNS validation → CloudFront alternate domain → Route53 A-record alias.
- **API domain** (`api.sites.yourdomain.com`): Separate ACM certificate → API Gateway regional custom domain → Route53 A-record. Used for agent streaming calls (bypasses CloudFront).

Certificate validation happens automatically via Route53 DNS records created by CDK. Initial certificate issuance can take 5-30 minutes.

## Glean Agents (Optional)

For best results, configure dedicated Glean Agents for each data type. Agent IDs can be set in two ways:

1. **Build-time**: Set `VITE_*_AGENT_ID` variables in `.env.deploy`
2. **Runtime**: Use the Admin Dashboard → Config tab to set agent IDs (no redeploy needed)

Runtime config takes precedence. See `.env.deploy.example` for the full list of agent ID variables.

## Deployment Footprint

The default CDK names create one Glean Sites production footprint per AWS account/region. To run multiple independent deployments in the same account/region, customize stack and resource names in `infra/`.

## Troubleshooting

| Issue | Solution |
|-------|---------|
| `Missing required CDK context` | Ensure `.env.deploy` has all required variables |
| Glean OAuth redirect fails | Verify `GLEAN_OAUTH_CLIENT_ID` and redirect URI match the Glean OAuth app config |
| Certificate pending | Wait 5-30 minutes for DNS validation; check Route53 for CNAME records |
| 403 from CloudFront | Check WAF rules; verify S3 bucket policy allows CloudFront OAC |
| Token exchange 401 | Verify `GLEAN_OAUTH_CLIENT_SECRET` in `.env.deploy` matches the registered client |
| Agent calls timeout | Verify `GLEAN_BACKEND_HOST` is correct and accessible from Lambda |
| Admin dashboard 403 | Ensure your email is in `ADMIN_EMAILS` (check Config tab or `.env.deploy`) |
