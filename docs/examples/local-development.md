# Local Development Example

This example walks through a minimal local setup for exploring Glean Sites before deploying to AWS.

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

Terminal 2:

```bash
cd api
pnpm dev
```

Open `http://localhost:5173`.

## 4. Try a Site

1. Connect with a Glean token for your instance.
2. Choose a seeded template or create a new site.
3. Add an element with a simple instruction, such as:

   ```text
   Summarize my most recent documents from the past week.
   ```

4. Run the site and verify the result renders with sources.

## Notes

- Local site storage uses browser state and the local API wrapper.
- Production auth, persistence, admin config, and deployment are covered in `../deployment-guide.md`.
- Do not commit real tokens or local `.env` files.
