# Glean OAuth Setup Guide

Configuration guide for enabling "Sign in with Glean" authentication for Glean Sites. Glean handles IdP federation with your corporate identity provider, so Glean Sites does not require separate SAML, Cognito, or IdP-specific application setup.

---

## 1. Register an OAuth Client in Glean

1. Open your **Glean Admin Console**
2. Navigate to **Setup** -> **OAuth Applications** (or equivalent)
3. Create a new **static** OAuth application with:

| Setting | Value |
|---------|-------|
| **Application Name** | Glean Sites |
| **Redirect URI** | `https://sites.yourdomain.com/glean-callback` |
| **Scopes** | `people`, `search`, `chat`, `mcp`, `agents` |
| **Auth Method** | `client_secret_post` (default for static clients) |
| **Grant Type** | `authorization_code` (PKCE) |

4. Note the **Client ID** and **Client Secret**. You need both for deployment.

> The Redirect URI must match your deployed domain exactly.
>
> The client secret is stored server-side in a Lambda environment variable and is never exposed to the browser. Token exchange goes through `/api/oauth/token`.

---

## 2. Admin Users

Admin access in Glean Sites is managed by an **email whitelist**, not IdP group claims.

During initial deployment, provide admin emails in the `ADMIN_EMAILS` environment variable. After deployment, admins can manage the list from **Admin Dashboard -> Config**.

| Who | How |
|-----|-----|
| Initial admins | Set `ADMIN_EMAILS=admin@co.com,admin2@co.com` in `.env.deploy` |
| Additional admins | Add via the Admin Config UI |

### Admin Capabilities

- Usage analytics dashboard
- Per-site and per-user activity drill-downs
- Agent ID configuration
- Admin user management

---

## 3. How Authentication Works

1. User visits Glean Sites and is redirected to Glean's OAuth authorization endpoint (PKCE)
2. Glean authenticates the user through the customer's corporate IdP
3. Glean returns an authorization code to `/glean-callback`
4. The browser sends the code to `/api/oauth/token`
5. The proxy validates the client and redirect URI, adds `client_secret`, and exchanges the code with Glean
6. Glean returns an access token (JWT) and refresh token
7. The access token is used for both Glean Sites API calls and Glean API calls
8. Refresh tokens are used for silent renewal
9. Admin status is checked by comparing the user's email against the admin whitelist

---

## 4. Deployment Integration

After registering the OAuth client:

```bash
cp .env.deploy.example .env.deploy
# Edit .env.deploy with GLEAN_OAUTH_CLIENT_ID, GLEAN_OAUTH_CLIENT_SECRET,
# GLEAN_INSTANCE, GLEAN_BACKEND_HOST, DOMAIN_NAME, HOSTED_ZONE_ID, and ADMIN_EMAILS.
./scripts/deploy.sh
```

See [`deployment-guide.md`](deployment-guide.md) for the complete deployment walkthrough.

---

## 5. Verify

1. Open `https://sites.yourdomain.com`
2. Confirm you are redirected to Glean for authentication
3. After login, confirm the home page loads
4. Check `/admin` to verify admin access
