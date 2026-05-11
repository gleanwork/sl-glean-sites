# API (Lambda Handlers)

Backend API for Glean Sites, deployed as AWS Lambda functions behind API Gateway with a custom Glean JWT authorizer.

## Handlers

| Handler | Route Prefix | Description |
|---------|-------------|-------------|
| `sites.ts` | `/api/sites` | CRUD for sites, publishing, sharing, duplication |
| `userdata.ts` | `/api/me` | Per-user bookmarks, shares, saved runs |
| `events.ts` | `/api/events` | Analytics ingestion (runs, views) + daily aggregates |
| `admin.ts` | `/api/admin` | Admin dashboard: metrics, user/site activity |
| `config.ts` | `/api/config` | Admin config: agent IDs, admin emails management |
| `agent-proxy.ts` | `/api/agent-run` | Streaming proxy to Glean Agents API (SSE + heartbeat) |
| `oauth-proxy.ts` | `/api/oauth/token` | OAuth token proxy — exchanges auth codes/refresh tokens with Glean (adds `client_secret` server-side) |
| `glean-authorizer.ts` | — | Custom API Gateway authorizer (verifies Glean OAuth JWT signatures and claims) |

## Local Development

The local dev server uses Express to simulate API Gateway + the custom authorizer:

```bash
cd api
pnpm dev
```

This starts the server on `http://localhost:3001`. The frontend Vite dev server proxies `/api/*` requests here.

This is a development convenience, not the primary hosting model. Production deployments are expected to run these handlers as AWS Lambda functions behind API Gateway with DynamoDB storage. Local API routes need either DynamoDB Local or real AWS credentials/table names; without storage, site CRUD, bookmarks, shares, saved runs, admin, config, and analytics routes will fail.

### Environment Variables

The dev server reads these environment variables:

| Variable | Description |
|----------|-------------|
| `DEV_USER_ID` | Simulated user `sub` claim |
| `DEV_USER_EMAIL` | Simulated email claim |
| `DEV_USER_NAME` | Simulated display name |
| `ADMIN_EMAILS` | Comma-separated admin emails (defaults to `DEV_USER_EMAIL`) |
| `GLEAN_INSTANCE` | Glean instance name (used to derive backend host in dev) |
| `GLEAN_BACKEND_HOST` | Optional explicit Glean backend hostname |
| `GLEAN_OAUTH_CLIENT_ID` | Glean OAuth client ID (enables OAuth proxy in dev) |
| `GLEAN_OAUTH_CLIENT_SECRET` | Glean OAuth client secret (enables OAuth proxy in dev) |
| `DYNAMODB_ENDPOINT` | DynamoDB Local endpoint (e.g. `http://localhost:8000`) |
| `SITES_TABLE` | DynamoDB Sites table name |
| `USER_DATA_TABLE` | DynamoDB UserData table name |
| `EVENTS_TABLE` | DynamoDB Events table name |
| `CONFIG_TABLE` | DynamoDB Config table name |

### DynamoDB Local (Optional)

For fully offline development, run DynamoDB Local:

```bash
docker run -p 8000:8000 amazon/dynamodb-local
```

Set `DYNAMODB_ENDPOINT=http://localhost:8000` in your environment. The client uses dummy credentials when this is set.

## API Endpoints

### Sites (`/api/sites`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/sites` | Yes | List published sites (paginated) |
| GET | `/api/sites/templates` | Yes | List template sites |
| POST | `/api/sites` | Yes | Create a new site |
| GET | `/api/sites/:id` | Yes | Get site (visibility check) |
| PUT | `/api/sites/:id` | Yes | Update site (author only) |
| DELETE | `/api/sites/:id` | Yes | Delete site + shares (author only) |
| POST | `/api/sites/:id/duplicate` | Yes | Duplicate a site |
| PUT | `/api/sites/:id/visibility` | Yes | Set visibility (private/shared/published) |
| POST | `/api/sites/:id/share` | Yes | Share with a user |
| GET | `/api/sites/:id/share` | Yes | List shares (author only) |
| DELETE | `/api/sites/:id/share/:userId` | Yes | Revoke a share |

### User Data (`/api/me`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/me/bookmarks` | Yes | List bookmarked sites |
| PUT | `/api/me/bookmarks/:siteId` | Yes | Add bookmark |
| DELETE | `/api/me/bookmarks/:siteId` | Yes | Remove bookmark |
| GET | `/api/me/shares` | Yes | List sites shared with me |
| DELETE | `/api/me/shares/:siteId` | Yes | Remove a share from my list |
| GET | `/api/me/created` | Yes | List sites I created |
| GET | `/api/me/sites/:siteId/runs` | Yes | List saved runs for a site |
| PUT | `/api/me/sites/:siteId/runs/:runId` | Yes | Save/update a run |
| DELETE | `/api/me/sites/:siteId/runs/:runId` | Yes | Delete a saved run |

### Events (`/api/events`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/events` | Yes | Ingest analytics events (batch, max 25) |

### Admin (`/api/admin`)

All admin routes require the caller's email to be in the admin whitelist.

| Method | Path | Description |
|--------|------|-------------|
| GET | `/api/admin/dashboard` | Aggregate metrics (totals, daily trends) |
| GET | `/api/admin/sites` | All sites with activity data |
| GET | `/api/admin/sites/:id/activity` | Per-site activity drill-down |
| GET | `/api/admin/users` | All users with activity data |
| GET | `/api/admin/users/:id/activity` | Per-user activity drill-down |
| GET | `/api/admin/events` | Raw event stream |

### Config (`/api/config`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| GET | `/api/config` | Yes | Get app config (non-admins get agents only) |
| GET | `/api/config/admin-check` | Yes | Check if current user is admin |
| PUT | `/api/config` | Admin | Update config section (agents, auth) |

### OAuth Token Proxy (`/api/oauth/token`)

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| POST | `/api/oauth/token` | **No** | Exchange auth code or refresh token for access token |

This endpoint proxies token requests to Glean's `/oauth/token` endpoint, adding the `client_secret` server-side (`client_secret_post` method). It handles both `grant_type=authorization_code` (initial login) and `grant_type=refresh_token` (silent renewal). No authorizer — the user is mid-authentication. WAF rate limiting applies.

### Agent Proxy (`/api/agent-run`)

| Method | Path | Description |
|--------|------|-------------|
| POST | `/api/agent-run` | Stream agent execution via SSE (Lambda Response Streaming) |

The agent proxy forwards requests to Glean's `/rest/api/v1/agents/runs/wait` endpoint. It uses SSE heartbeats every 15 seconds to keep the connection alive for up to 10 minutes. The caller's Glean OAuth token (from the `Authorization` header) is forwarded directly to Glean.

## Validation

Request validation is in `lib/validation.ts`. All validators return `{ ok: boolean; error?: string }` — no external dependencies.
