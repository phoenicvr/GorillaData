# GorillaData

A self-hosted game backend inspired by PlayFab. GorillaData includes developer accounts, isolated game projects, server-authoritative player registration and login, custom player IDs, display names, searchable players, item catalogs, player inventories, timed/permanent bans, audit logs, and a web dashboard.

> **Security boundary:** Player registration and login are server-only. A game client must call your own trusted game server, which then calls GorillaData using the game's server key. Never embed a server key in Unity, Unreal, Godot, a mobile app, or any downloadable client.

## Features

- Developer email/password accounts with bcrypt password hashing and JWT sessions.
- Multiple game projects per developer, each with its own Title ID and server key.
- Player IDs are 12-character uppercase hexadecimal identifiers, e.g. `A1B2C3D4E5F6`.
- Display names are non-unique and can be changed by the trusted server.
- Search players by ID or display name.
- Catalog item creation, editing, and deletion.
- Inventory grants and removals with quantities.
- Permanent or timed bans with reasons, checked during player login.
- Audit log for developer management actions.
- PostgreSQL persistence and a responsive web dashboard.

## Deploy to Render

1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint** and connect this repository.
3. Render reads `render.yaml` and provisions the Node web service and PostgreSQL database.
4. Confirm `JWT_SECRET` is generated and set `APP_ORIGIN` to your final service URL.
5. Open the service URL and create your developer account.

The included blueprint uses a paid/starter web service and basic database plan. Render plan availability and pricing may vary. You can also create a PostgreSQL database and web service manually.

## Local development

Requires Node.js 20+ and PostgreSQL 14+.

```bash
npm install
cp .env.example .env
# Edit DATABASE_URL and JWT_SECRET in .env
npm run dev
```

Open http://localhost:3000. The schema and required PostgreSQL extension are initialized at startup.

## API authentication

Developer dashboard APIs use a JWT:

`Authorization: Bearer YOUR_DEVELOPER_JWT`

Trusted server APIs use a per-game server key:

`X-GorillaData-Server-Key: gds_...`

The server key is shown once when a game is created. Store it as a secret on your backend. If it is lost, create a replacement key workflow before production use; do not expose the stored hash.

## Core API routes

### Developer accounts
- `POST /api/developers/register` — `{ email, password, displayName }`
- `POST /api/developers/login` — `{ email, password }`
- `GET /api/developer/me`
- `GET /api/developer/games`
- `POST /api/developer/games` — `{ name }`

### Developer management (JWT required)
- `GET /api/developer/games/:gameId/players?search=...`
- `GET /api/developer/games/:gameId/players/:playerId`
- `GET /api/developer/games/:gameId/catalog`
- `POST /api/developer/games/:gameId/catalog`
- `DELETE /api/developer/games/:gameId/catalog/:itemId`
- `POST /api/developer/games/:gameId/players/:playerId/inventory/grant`
- `POST /api/developer/games/:gameId/players/:playerId/inventory/remove`
- `POST /api/developer/games/:gameId/players/:playerId/ban`
- `POST /api/developer/games/:gameId/players/:playerId/unban`
- `GET /api/developer/games/:gameId/logs`

### Trusted game server (server key required)
- `POST /api/server/:titleId/players/register` — `{ username, password, displayName? }`
- `POST /api/server/:titleId/players/login` — `{ username, password }`
- `GET /api/server/:titleId/players/:playerId`
- `POST /api/server/:titleId/players/:playerId/display-name` — `{ displayName }`
- `POST /api/server/:titleId/players/:playerId/inventory/grant`
- `POST /api/server/:titleId/players/:playerId/inventory/consume`

Interactive API route overview: `/docs`.

## Production checklist

Before using this for a live game:
- Put the server key only in a trusted server environment.
- Put the database behind private networking where possible and use TLS.
- Configure `APP_ORIGIN` to the exact dashboard origin.
- Add email verification, password reset, MFA, developer session revocation, and server-key rotation.
- Add pagination/cursors and database-backed search for large player populations.
- Add per-game quotas, idempotency keys, alerting, backups, and restore testing.
- Review privacy, retention, moderation, and applicable legal requirements.
- Add a trusted game-server layer. Never proxy player passwords through a public client directly to GorillaData.

## Current limitations

This is an initial functional foundation, not a drop-in complete PlayFab replacement. It does not yet include cloud script execution, economy transactions, player data objects, statistics/leaderboards, matchmaking, multiplayer networking, client-safe player session tokens, email verification, password recovery, MFA, or server-key rotation. The current dashboard player list is a first-page preview; the API supports basic limit/offset parameters. Extend and security-test before production scale.

## License

MIT
