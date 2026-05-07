#!/usr/bin/env bash
set -euo pipefail

# ─── Glean Sites: Deploy to AWS ──────────────────────────────────────────────
#
# Usage:
#   ./scripts/deploy.sh                  # CDK + frontend build + S3 + CF invalidation
#   ./scripts/deploy.sh --frontend-only  # frontend build + S3 + CF invalidation (no CDK)
#   ./scripts/deploy.sh --infra-only     # CDK only, no frontend build/push
#
# Extra CDK context overrides can be appended after the mode flag:
#   ./scripts/deploy.sh --infra-only -c gleanBackendHost=other-be.glean.com
#
# Prerequisites:
#   - AWS CLI configured with appropriate credentials
#   - Node.js 20+, pnpm
# ─────────────────────────────────────────────────────────────────────────────

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"
INFRA_DIR="$PROJECT_DIR/infra"

# ─── Load deploy config from .env.deploy (gitignored) ────────────────────────
DEPLOY_ENV_FILE="$PROJECT_DIR/.env.deploy"
if [[ -f "$DEPLOY_ENV_FILE" ]]; then
  # Export so child processes (CDK) can read process.env
  set -a
  # shellcheck disable=SC1090
  source "$DEPLOY_ENV_FILE"
  set +a
else
  echo "ERROR: $DEPLOY_ENV_FILE not found. Copy .env.deploy.example and fill in your values." >&2
  exit 1
fi

: "${GLEAN_BACKEND_HOST:?Missing GLEAN_BACKEND_HOST in .env.deploy}"
: "${GLEAN_INSTANCE:?Missing GLEAN_INSTANCE in .env.deploy}"
: "${DOMAIN_NAME:?Missing DOMAIN_NAME in .env.deploy}"
: "${HOSTED_ZONE_ID:?Missing HOSTED_ZONE_ID in .env.deploy}"
: "${GLEAN_OAUTH_CLIENT_ID:?Missing GLEAN_OAUTH_CLIENT_ID in .env.deploy}"
: "${GLEAN_OAUTH_CLIENT_SECRET:?Missing GLEAN_OAUTH_CLIENT_SECRET in .env.deploy}"
: "${ADMIN_EMAILS:?Missing ADMIN_EMAILS in .env.deploy}"

# ─── Parse mode flag ─────────────────────────────────────────────────────────
MODE="default"
EXTRA_CDK_ARGS=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --frontend-only) MODE="frontend"; shift ;;
    --infra-only)    MODE="infra"; shift ;;
    *)               EXTRA_CDK_ARGS="$EXTRA_CDK_ARGS $1"; shift ;;
  esac
done

CDK_CONTEXT="-c gleanBackendHost=$GLEAN_BACKEND_HOST \
  -c gleanOAuthClientId=$GLEAN_OAUTH_CLIENT_ID \
  -c gleanAppDomain=${GLEAN_APP_DOMAIN:-app.glean.com} \
  -c domainName=$DOMAIN_NAME \
  -c hostedZoneId=$HOSTED_ZONE_ID"

if [[ -n "${GLEAN_INSTANCE:-}" ]]; then
  CDK_CONTEXT="$CDK_CONTEXT -c gleanInstance=$GLEAN_INSTANCE"
fi

if [[ -n "${ADMIN_EMAILS:-}" ]]; then
  CDK_CONTEXT="$CDK_CONTEXT -c adminEmails=$ADMIN_EMAILS"
fi

echo "════════════════════════════════════════════════════════════"
echo "  Glean Sites — Deploy ($MODE)"
echo "════════════════════════════════════════════════════════════"
echo ""

# ─── CDK Deploy ──────────────────────────────────────────────────────────────

run_cdk() {
  echo "==> Installing CDK dependencies..."
  cd "$INFRA_DIR" && pnpm install --silent

  echo "==> Deploying CDK stacks..."
  # shellcheck disable=SC2086
  npx cdk deploy --all --require-approval broadening $CDK_CONTEXT $EXTRA_CDK_ARGS 2>&1
}

if [[ "$MODE" != "frontend" ]]; then
  run_cdk
fi

# ─── Fetch stack outputs ─────────────────────────────────────────────────────

fetch_output() {
  local stack="$1" key="$2"
  aws cloudformation describe-stacks \
    --stack-name "$stack" \
    --query "Stacks[0].Outputs[?OutputKey=='$key'].OutputValue" \
    --output text 2>/dev/null || echo ""
}

echo ""
echo "==> Fetching stack outputs..."

DISTRO_URL=$(fetch_output GleanSitesHosting DistributionUrl)
BUCKET_NAME=$(fetch_output GleanSitesHosting BucketName)
DISTRO_ID=$(fetch_output GleanSitesHosting DistributionId)

AGENT_API_URL=$(fetch_output GleanSitesApi AgentApiUrl)
if [[ "$AGENT_API_URL" == "None" ]]; then AGENT_API_URL=""; fi

OIDC_ROLE_ARN=$(fetch_output GleanSitesCICD GitHubActionsRoleArn)
if [[ -z "$OIDC_ROLE_ARN" || "$OIDC_ROLE_ARN" == "None" ]]; then
  OIDC_ROLE_ARN="N/A"
fi

echo ""
echo "==> Stack outputs:"
echo "    Production URL:         $DISTRO_URL"
echo "    S3 Bucket:              $BUCKET_NAME"
echo "    Distribution ID:        $DISTRO_ID"
echo "    Agent API URL:          ${AGENT_API_URL:-N/A}"
echo "    GitHub Actions Role:    $OIDC_ROLE_ARN"

if [[ "$MODE" != "infra" ]]; then
  if [[ -z "$BUCKET_NAME" || "$BUCKET_NAME" == "None" || -z "$DISTRO_ID" || "$DISTRO_ID" == "None" ]]; then
    echo "ERROR: Missing hosting stack outputs. Run a full deploy before --frontend-only." >&2
    exit 1
  fi
fi

# ─── Generate .env.production ────────────────────────────────────────────────

ENV_FILE="$PROJECT_DIR/.env.production"
cat > "$ENV_FILE" <<EOF
VITE_GLEAN_OAUTH_CLIENT_ID=$GLEAN_OAUTH_CLIENT_ID
VITE_GLEAN_OAUTH_AUTHORIZE_URL=https://$GLEAN_BACKEND_HOST/oauth/authorize
VITE_GLEAN_APP_DOMAIN=${GLEAN_APP_DOMAIN:-app.glean.com}
EOF

if [[ -n "${GLEAN_INSTANCE:-}" ]]; then
  echo "VITE_GLEAN_INSTANCE=$GLEAN_INSTANCE" >> "$ENV_FILE"
fi

if [[ -n "${GLEAN_BACKEND_HOST:-}" ]]; then
  echo "VITE_GLEAN_BACKEND_HOST=$GLEAN_BACKEND_HOST" >> "$ENV_FILE"
fi

if [[ -n "$AGENT_API_URL" ]]; then
  echo "VITE_AGENT_API_BASE=$AGENT_API_URL" >> "$ENV_FILE"
fi

for _agent_var in VITE_TABLE_AGENT_ID VITE_METRIC_AGENT_ID VITE_FREE_TEXT_AGENT_ID \
  VITE_NUMBERED_LIST_AGENT_ID VITE_BULLETED_LIST_AGENT_ID VITE_TILED_LIST_AGENT_ID \
  VITE_BAR_GRAPH_AGENT_ID VITE_PIE_CHART_AGENT_ID VITE_LINE_GRAPH_AGENT_ID \
  VITE_DOCUMENT_LIST_AGENT_ID VITE_TICKET_LIST_AGENT_ID VITE_ACTIVITY_FEED_AGENT_ID \
  VITE_PEOPLE_GRID_AGENT_ID VITE_AI_ELEMENT_BUILDER_AGENT_ID VITE_AI_SITE_BUILDER_AGENT_ID; do
  if [[ -n "${!_agent_var:-}" ]]; then
    echo "$_agent_var=${!_agent_var}" >> "$ENV_FILE"
  fi
done

echo ""
echo "==> Generated $ENV_FILE"

# ─── Seed templates into DynamoDB ─────────────────────────────────────────────

SITES_TABLE_NAME=$(fetch_output GleanSitesStorage SitesTableName)
if [[ "${SKIP_TEMPLATE_SEED:-}" == "1" ]]; then
  echo ""
  echo "==> Skipping template seed (SKIP_TEMPLATE_SEED=1)"
elif [[ -n "$SITES_TABLE_NAME" && "$SITES_TABLE_NAME" != "None" ]]; then
  echo ""
  echo "==> Seeding templates into DynamoDB..."
  cd "$PROJECT_DIR"
  SITES_TABLE="$SITES_TABLE_NAME" npx tsx scripts/seed-templates.ts
fi

# ─── Seed config into DynamoDB (first deploy or when ADMIN_EMAILS changes) ────

CONFIG_TABLE_NAME=$(fetch_output GleanSitesStorage ConfigTableName)
if [[ -n "$CONFIG_TABLE_NAME" && "$CONFIG_TABLE_NAME" != "None" && -n "${ADMIN_EMAILS:-}" ]]; then
  echo ""
  echo "==> Seeding admin config into DynamoDB..."
  cd "$PROJECT_DIR"
  CONFIG_TABLE="$CONFIG_TABLE_NAME" ADMIN_EMAILS="$ADMIN_EMAILS" npx tsx scripts/seed-config.ts
fi

# ─── Frontend build + deploy ─────────────────────────────────────────────────

if [[ "$MODE" != "infra" ]]; then
  echo ""
  echo "==> Building frontend..."
  cd "$PROJECT_DIR"
  pnpm build

  echo ""
  echo "==> Uploading to S3..."
  aws s3 sync dist/ "s3://$BUCKET_NAME" --delete

  echo ""
  echo "==> Invalidating CloudFront cache..."
  aws cloudfront create-invalidation --distribution-id "$DISTRO_ID" --paths "/*" --no-cli-pager
fi

# ─── Summary ─────────────────────────────────────────────────────────────────

echo ""
echo "════════════════════════════════════════════════════════════"
echo "  Deploy complete!"
echo "════════════════════════════════════════════════════════════"
echo "    App URL:  $DISTRO_URL"
echo "    Agent API: ${AGENT_API_URL:-N/A}"
echo ""

if [[ "$OIDC_ROLE_ARN" != "N/A" ]]; then
  echo "  GitHub Actions OIDC role:"
  echo "    AWS_OIDC_ROLE_ARN: $OIDC_ROLE_ARN"
  echo ""
fi
