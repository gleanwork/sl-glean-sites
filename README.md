# Glean Sites

AI-powered enterprise dashboard builder on the [Glean](https://glean.com) platform. Create **Sites** — visual dashboards with tables, charts, metrics, and more — that pull real-time, permission-aware data from your company's knowledge graph.

## Product Tour

These screenshots show the core flows customers should expect after deploying Glean Sites. The examples use generic prompts and UI states; outputs in a real deployment are generated from each user's permission-aware Glean data.

| Create with AI | AI generation | Manual site creation |
|---|---|---|
| ![Create a dashboard with AI from a prompt](docs/images/create-with-ai-prompt.png) | ![AI selects dashboard visualizations](docs/images/create-with-ai-generating.png) | ![Create a site manually with name and description](docs/images/create-manual-site.png) |

| Add an element |
|---|
| ![Configure a dashboard element and choose a data type](docs/images/new-element-modal.png) |

| Rendered Site example |
|---|
| ![Rendered Customer 360 dashboard with metrics, narrative summary, and next actions](docs/images/rendered-customer-360-site.png) |

See [`docs/screenshots.md`](docs/screenshots.md) for the full screenshot gallery and guidance for capturing customer-safe screenshots.

## Architecture

```
                          ┌─────────────────────────────────────────────┐
                          │              AWS (us-east-1)                │
 Browser (SPA)            │                                             │
 ┌──────────────┐         │  CloudFront ──► S3 (static assets)          │
 │ Vite + React │ ────────│  /api/*     ──► API Gateway ──► Lambda      │
 │ React Router │         │  /glean-api ──► Glean backend (passthrough) │
 └──────────────┘         │                     │                       │
                          │               DynamoDB (4 tables)           │
                          │               Custom Glean JWT Authorizer   │
                          │               WAF (CloudFront + APIGW)      │
                          └─────────────────────────────────────────────┘
```

| Layer | Technology |
|-------|-----------|
| Frontend | Vite 6 + React 19 + TypeScript + React Router |
| Styling | Tailwind CSS 4 |
| State | Zustand (localStorage persist) |
| Grid | react-grid-layout |
| Charts | Recharts |
| Validation | Zod |
| AI Integration | Glean MCP + Agents API |
| Backend | AWS Lambda (Node.js 20) behind API Gateway |
| Storage | DynamoDB (Sites, UserData, Events, Config tables) |
| Auth | "Sign in with Glean" — Glean OAuth 2.0 PKCE + server-side token proxy |
| Infrastructure | AWS CDK (TypeScript) |
| CI/CD | GitHub Actions (OIDC to AWS) |

## Prerequisites

- **Node.js** 20+
- **pnpm** 9+
- **AWS CLI** and **AWS CDK CLI** for deployment
- **Glean** instance with OAuth, MCP, and/or Agents API access
- **AWS** account (for production deployment)
- **Docker** only if you want to run DynamoDB Local for offline API development

## Deployment Model

Glean Sites is designed to be deployed to **AWS**. The production path uses CloudFront, S3, API Gateway, Lambda, DynamoDB, Route53/ACM, and WAF provisioned by CDK. See [`docs/deployment-guide.md`](docs/deployment-guide.md) for the supported end-to-end deployment path.

Local development is intentionally limited. You can run the frontend locally and proxy Glean calls through Vite for UI exploration, but full persistence, admin data, saved runs, sharing, and production OAuth flows require DynamoDB/API infrastructure. For local persistence experiments, you can run DynamoDB Local or point the API dev server at AWS tables you have already provisioned.

## Quick Start (Limited Local Dev)

```bash
# Install all workspace dependencies
pnpm install

# Copy environment config
cp .env.local.example .env.local
# Edit .env.local — set VITE_GLEAN_INSTANCE to your Glean instance name

# Start the frontend dev server. This supports UI exploration and Glean API calls
# through the local Vite /glean-api proxy.
pnpm dev

# Optional: in a second terminal, start the API dev server.
# Persistence requires DynamoDB Local or AWS-backed tables.
cd api && pnpm dev
```

Open `http://localhost:5173`. In local dev mode (no Glean OAuth configured), the app shows a token gate — paste your Glean token to authenticate.

The Vite dev server proxies:
- `/glean-api/*` to your Glean backend (set via `VITE_GLEAN_INSTANCE`)
- `/api/*` to the local API server at `localhost:3001`

Dedicated Glean Agent execution through `/api/agent-run` is part of the deployed Lambda/API Gateway path. Local MCP-backed elements can run through `/glean-api`; configured Glean Agent elements need a deployed `VITE_AGENT_API_BASE` or an equivalent local agent proxy.

## Data Types

Sites support 14 visual data types:

| Type | Description |
|------|-------------|
| `metric` | Single KPI with label, trend, and comparison |
| `free_text` | Markdown-rendered rich text |
| `table` | Structured data table with configurable columns |
| `numbered_list` | Ordered list with links and subtext |
| `bulleted_list` | Unordered list with links and subtext |
| `tiled_list` | Grid of metric/info tiles |
| `bar_graph` | Vertical bar chart with axis labels |
| `pie_chart` | Donut chart with legend toggle |
| `line_graph` | Multi-series line chart |
| `document_list` | Enterprise document cards with metadata |
| `ticket_list` | Ticket/issue cards (Jira, etc.) |
| `activity_feed` | Chronological activity timeline |
| `people_grid` | People profile cards with org data |
| `glean_agent` | Embedded Glean Agent conversation |

## Variables

Use `[[variable name]]` syntax in element instructions to create reusable templates. When running a Site, users fill in variable values before execution.

## Keyboard Shortcuts

| Shortcut | Action |
|----------|--------|
| `Cmd/Ctrl + S` | Save Site |
| `Cmd/Ctrl + N` | Add new element |
| `Cmd/Ctrl + Enter` | Run Site |
| `Cmd/Ctrl + Shift + D` | Toggle dark/light mode |

## Project Structure

```
├── src/                    # Frontend (Vite + React SPA)
│   ├── routes/             # Page components (Home, SiteBuilder, SiteViewer, Admin)
│   ├── components/
│   │   ├── elements/       # 14 data type renderers + registry
│   │   ├── layout/         # Header, SiteGrid, GleanChatWidget
│   │   ├── site/           # ElementCard, ElementConfigModal, SharePopover
│   │   ├── admin/          # Admin dashboard components + ConfigTab
│   │   └── ui/             # Shared UI primitives
│   ├── lib/
│   │   ├── auth/           # Glean OAuth PKCE + AuthContext
│   │   ├── data-types/     # Zod schemas, explanations, registry
│   │   ├── glean/          # MCP client, Agents API, prompts, parsers
│   │   ├── store/          # Zustand stores (sites, user, theme, toast)
│   │   ├── api/            # API client + route-specific helpers
│   │   ├── types/          # TypeScript interfaces
│   │   └── utils/          # Helpers (cn, variables, JSON sanitization)
│   └── styles/             # Tailwind globals + CSS custom properties
├── api/                    # Backend Lambda handlers (Express dev server)
│   ├── handlers/           # sites, userdata, events, admin, config, agent-proxy, oauth-proxy, glean-authorizer
│   └── lib/                # Auth, DynamoDB, config-cache, validation, logging
├── infra/                  # AWS CDK infrastructure
│   ├── bin/app.ts          # CDK app entry point
│   └── lib/                # Stack definitions (Storage, Api, Hosting, CICD)
├── scripts/                # Deploy, seed templates, seed config, cleanup utilities
├── docs/                   # Deployment guide, OAuth setup, examples, historical PRD
└── .github/                # CI validation + Dependabot configuration
```

## Deployment

See [`docs/deployment-guide.md`](docs/deployment-guide.md) for the complete end-to-end deployment walkthrough, [`docs/glean-oauth-setup.md`](docs/glean-oauth-setup.md) for OAuth setup, [`infra/README.md`](infra/README.md) for CDK stack details, and [`api/README.md`](api/README.md) for backend API reference.

First-time AWS deployments require CDK bootstrap in `us-east-1`. The deployment guide includes the bootstrap command, required `.env.deploy` values, and GitHub Actions setup.

For a guided local walkthrough, see [`docs/examples/local-development.md`](docs/examples/local-development.md). Product screenshots are tracked in [`docs/screenshots.md`](docs/screenshots.md).

## Environment Variables

### Local Development (`.env.local`)

| Variable | Required | Description |
|----------|----------|-------------|
| `VITE_GLEAN_INSTANCE` | Yes | Glean instance name (e.g. `your-instance`) |
| `VITE_DEV_USER_ID` | Yes | Dev user identity |
| `VITE_DEV_USER_EMAIL` | Yes | Dev user email |
| `VITE_DEV_USER_NAME` | Yes | Dev user display name |
| `VITE_GLEAN_APP_DOMAIN` | No | Glean app domain for chat widget |

### Production Deployment (`.env.deploy`)

| Variable | Required | Description |
|----------|----------|-------------|
| `GLEAN_BACKEND_HOST` | Yes | Glean backend hostname (e.g. `your-instance-be.glean.com`) |
| `GLEAN_INSTANCE` | Yes | Glean instance name (e.g. `your-instance`) |
| `GLEAN_OAUTH_CLIENT_ID` | Yes | Glean OAuth client ID |
| `GLEAN_OAUTH_CLIENT_SECRET` | Yes | Glean OAuth client secret (server-side only) |
| `DOMAIN_NAME` | Yes | Custom domain (e.g. `sites.yourdomain.com`) |
| `HOSTED_ZONE_ID` | Yes | Route53 hosted zone ID for the **parent** domain |
| `ADMIN_EMAILS` | Yes | Comma-separated admin user emails |

## Security

- All API routes are behind a custom Lambda authorizer that validates Glean JWTs
- Single-token model: the Glean OAuth token authenticates both API and Glean calls
- Token exchange via server-side proxy — client secret never reaches the browser
- Refresh token rotation — Glean invalidates old refresh tokens on each use
- Admin access is gated by an email whitelist (managed via Admin Config UI)
- WAF protects both CloudFront and API Gateway (including the unauthenticated token proxy)
- CORS is restricted to the production origin
- `.env.production`, `.env.local`, and `.env.deploy` are gitignored

## License

MIT. See [`LICENSE`](LICENSE).
