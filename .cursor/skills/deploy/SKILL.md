---
name: deploy
description: >-
  Deploy the Glean Sites app to AWS. Validates credentials, config, and stack
  outputs before pushing. Use when the user says /deploy, "deploy", "push to
  prod", or asks to deploy the frontend or infrastructure.
---

# Deploy to AWS

## Pre-flight Checks

Before running the deploy script, verify ALL of the following. If ANY check
fails, stop and inform the user.

### 1. AWS credentials

```bash
aws sts get-caller-identity 2>&1
```

If this fails with an expired-token error, re-authenticate:

```bash
aws sso login
```

If you use a named AWS profile, export it so the deploy script picks it up:

```bash
export AWS_PROFILE=your-aws-profile
```

### 2. `.env.deploy` exists and is populated

Read `.env.deploy` in the project root. Confirm these required vars are set
(non-empty, non-placeholder):

| Variable | Example valid value |
|---|---|
| `GLEAN_BACKEND_HOST` | `*-be.glean.com` |
| `GLEAN_INSTANCE` | `your-instance` |
| `GLEAN_OAUTH_CLIENT_ID` | Non-empty string |
| `GLEAN_OAUTH_CLIENT_SECRET` | Non-empty string |
| `DOMAIN_NAME` | `sites.yourdomain.com` |
| `HOSTED_ZONE_ID` | Starts with `Z`, 14+ chars |
| `ADMIN_EMAILS` | `admin@company.com` |

If any look like example/placeholder values from `.env.deploy.example`, warn
the user.

### 3. Build compiles

```bash
npx tsc --noEmit
```

If there are type errors, fix or report them before deploying.

## Deploy

Run with the correct profile exported:

```bash
./scripts/deploy.sh
```

### Mode flags

| Flag | What it does |
|---|---|
| *(none)* | CDK + frontend build + S3 upload + CloudFront invalidation |
| `--frontend-only` | Frontend build + S3 upload + CloudFront invalidation (no CDK) |
| `--infra-only` | CDK stacks only, no frontend |

If the user just says "/deploy" with no qualifier, use the default (no flag).
If the user says "deploy frontend" or similar, use `--frontend-only`.

### What the script does

1. Sources `.env.deploy`
2. Runs `cdk deploy --all` for infra stacks (unless `--frontend-only`)
3. Fetches CloudFormation stack outputs (bucket, distro ID, etc.)
4. Generates `.env.production` from stack outputs + agent IDs
5. Seeds admin config into DynamoDB Config table (first deploy)
6. Seeds templates into DynamoDB via `seed-templates.ts`
7. Runs `pnpm build` (Vite production build)
8. Syncs `dist/` to S3 and invalidates CloudFront

## Post-deploy Verification

After the script completes successfully:

1. Confirm the "Deploy complete!" banner printed with an App URL
2. Report the App URL and Agent API URL to the user
3. If CloudFront invalidation was created, note it takes 1-2 minutes to propagate

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| "Invalid bucket name" / empty stack outputs | AWS credentials expired | `aws sso login --profile your-aws-profile` |
| CDK diff/deploy hangs | Profile not set | `export AWS_PROFILE=your-aws-profile` |
| `Token has expired and refresh failed` | SSO session expired | Re-run `aws sso login` |
| Build fails with type errors | Code issue | Fix errors before deploying |

## Confirmation Protocol

If uncertain about any of the following, confirm with the user before proceeding:

- Which deploy mode to use (full, frontend-only, infra-only)
- Whether `.env.deploy` values look correct (especially if they differ from what you've seen before)
- Whether to proceed if `tsc --noEmit` reports errors
