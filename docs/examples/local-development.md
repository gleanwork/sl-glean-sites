# Local Development Example

This example walks through a minimal local setup for exploring Glean Sites before deploying to AWS.

Glean Sites is intended to be **hosted in AWS**, not run as a complete local-only application. Local development is useful for UI exploration and Glean API calls through the Vite proxy. Persistence, admin data, saved runs, sharing, production OAuth, and deployed Glean Agent execution require DynamoDB and API infrastructure.

## 1. Install Dependencies

```bash
pnpm install
```

## 2. Configure Local Environment

```bash
cp .env.local.example .env.local
```

Edit `.env.local`:

```bash
VITE_GLEAN_INSTANCE=your-instance
VITE_DEV_USER_ID=dev-user
VITE_DEV_USER_EMAIL=dev@yourcompany.com
VITE_DEV_USER_NAME=Dev User
VITE_GLEAN_APP_DOMAIN=app.glean.com
```

In local dev mode, Glean OAuth is disabled unless `VITE_GLEAN_OAUTH_CLIENT_ID` is set. The app shows a token gate where you can paste a Glean token for your own instance.

## 3. Start the App

Terminal 1:

```bash
pnpm dev
```

Optional terminal 2:

```bash
cd api
pnpm dev
```

The API dev server simulates API Gateway + Lambda handlers, but it still needs storage. Use either DynamoDB Local (`DYNAMODB_ENDPOINT=http://localhost:8000`) or AWS credentials/table names for already-provisioned tables.

Open `http://localhost:5173`.

## 4. Try a Site

1. Connect with a Glean token for your instance.
2. Create a manual site or use UI flows that do not require persistence unless the API dev server has DynamoDB access.
3. Add an element with a simple instruction, such as:

   ```text
   Summarize my most recent documents from the past week.
   ```

4. Run an MCP-backed element and verify the result renders with sources.

## Notes

- Local site storage/API behavior is limited unless DynamoDB Local or AWS-backed tables are configured.
- Glean calls through `/glean-api` work locally via the Vite proxy when `VITE_GLEAN_INSTANCE` and a valid token are available.
- Dedicated Glean Agent execution through `/api/agent-run` is part of the deployed Lambda/API Gateway path. For local testing of configured agent elements, use a deployed `VITE_AGENT_API_BASE` or add an equivalent local agent proxy.
- Production auth, persistence, admin config, and deployment are covered in `../deployment-guide.md`.
- Do not commit real tokens or local `.env` files.
