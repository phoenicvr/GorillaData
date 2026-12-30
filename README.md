# GorillaData

GorillaData is a PlayFab-inspired game backend built for Cloudflare Workers and D1. It includes a developer dashboard, isolated game projects, server-authoritative player accounts, catalog and inventory, bans, player data, virtual currency, statistics, leaderboards, declarative cloud actions, and audit logs.

## Cloudflare deployment (free tier)

This version runs on Cloudflare Workers with D1. It does not require Render, a continuously running server, or a paid PostgreSQL instance. Cloudflare's free plan has usage limits; check the current Cloudflare Workers and D1 limits before launching a large title. Free service is not an unlimited capacity guarantee.

### 1. Create the D1 database

1. Create or sign in to a Cloudflare account.
2. Open **Workers & Pages → D1 SQL Database → Create database**.
3. Name it exactly `gorilladata`.
4. Copy its database ID.

### 2. Configure GitHub deployment secrets

In the GorillaData GitHub repository, open **Settings → Secrets and variables → Actions** and add:

- `CLOUDFLARE_API_TOKEN`: API token with Workers Scripts: Edit and D1: Edit permissions for the account.
- `CLOUDFLARE_ACCOUNT_ID`: your Cloudflare account ID.
- `CLOUDFLARE_D1_DATABASE_ID`: the D1 database ID from step 1.
- `GORILLADATA_JWT_SECRET`: a long random secret (at least 32 random bytes).

The workflow will substitute the D1 ID, apply migrations, and deploy the Worker when changes are pushed to `main`. Do not commit API tokens or JWT secrets.

### 3. First deployment

Push to `main` after adding the secrets. GitHub Actions installs Wrangler, applies the D1 migration, and deploys GorillaData. The default URL is `https://gorilladata.<your-subdomain>.workers.dev`. Open it to create your developer account.

### Local development

Requires Node.js 20+.

```bash
npm install
npx wrangler login
npx wrangler d1 create gorilladata
```

Copy the returned database ID into `wrangler.toml` in place of `REPLACE_WITH_D1_DATABASE_ID`. Then:

```bash
npx wrangler secret put JWT_SECRET
npm run db:migrate:local
npm run dev
```

For remote migrations, run `npm run db:migrate:remote` after configuring the database ID.

## Security notes

- Developer passwords use PBKDF2-HMAC-SHA256 with 150,000 iterations and per-password random salts.
- Developer and player sessions are signed with HMAC-SHA256 JWTs.
- Game server keys are stored only as SHA-256 hashes and are never returned after game creation.
- Server keys must remain on trusted game servers. Never embed them in Unity or other downloadable client builds.
- Player data endpoints require both the game server key and a player token scoped to that game and player.
- Economy debit and inventory consumption use conditional SQL updates to prevent negative balances or quantities.
- Use HTTPS (provided by Cloudflare) and restrict APP_ORIGIN to your dashboard's origin before production.

## Included services

- Developer registration/login and multiple game projects.
- Per-game Title IDs and one-time server keys with key rotation.
- Unique 12-character uppercase hexadecimal player IDs per game.
- Server-only player registration and login.
- Player-scoped sessions, data, inventory, currency and statistics.
- Player search, catalog management, grants/removals, bans and unbans.
- Leaderboards, declarative allowlisted cloud actions and audit logs.

## Automated checks

GitHub Actions runs syntax checks, integration/security tests against an isolated local D1 database, and dependency audit. Deployment runs only after the validation job succeeds.

## Scope

GorillaData is a backend foundation, not complete PlayFab parity. It does not include email verification/password recovery, developer MFA, full session revocation/management, advanced matchmaking, or arbitrary cloud scripting. These are intentionally outside the project scope.

## License

MIT
