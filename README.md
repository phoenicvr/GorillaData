# GorillaData

GorillaData is a self-hosted game backend foundation inspired by PlayFab. It provides a developer console, isolated game projects, server-authoritative player accounts, catalog and inventory, bans, player data, virtual currency, statistics and leaderboards, declarative cloud actions, matchmaking queues, and audit logs.

**Important:** This is not yet a complete or certified PlayFab replacement. It does not provide hosted multiplayer networking, voice, matchmaking allocation/party orchestration, arbitrary cloud code execution, a complete developer identity lifecycle, or every PlayFab service. Review the limitations below before using it for a live title.

## Core architecture

- **Developer APIs:** JWT-authenticated dashboard APIs.
- **Trusted server APIs:** Per-game server key in the `X-GorillaData-Server-Key` header. These APIs are intended to be called only by your own backend.
- **Player sessions:** A trusted server can exchange a player ID for a short-lived player session JWT. Player data endpoints require that player token and verify its game/player scope.
- **Storage:** PostgreSQL with game-scoped records and foreign keys.
- **Dashboard:** Static responsive frontend served by the Node API.
- **Deployment:** Render Blueprint via `render.yaml`.

Never put a game server key in Unity, Unreal, Godot, a mobile app, or any downloadable client. A client should talk to your own trusted game server; that server talks to GorillaData.

## Included features

- Developer registration and login, bcrypt password hashing, JWT sessions.
- Multiple game projects per developer.
- Per-game Title IDs and one-time displayed server keys, plus key rotation.
- Custom 12-character uppercase hexadecimal player IDs, e.g. `A1B2C3D4E5F6`.
- Non-unique player display names.
- Server-only player registration and login.
- Short-lived, game-scoped player session tokens.
- Player search with limit/offset pagination.
- Catalog item creation, update, and deletion.
- Player inventory grants, removals, and server-side consumption.
- Permanent and timed bans with reasons.
- Player data objects, currency balances and ledger, statistics and leaderboards.
- Declarative cloud actions: grant catalog item, credit currency, set a statistic, or set player data. These are allowlisted operations, not arbitrary uploaded JavaScript.
- Basic matchmaking queue join/leave/list operations.
- Audit logs for dashboard operations.
- Rate limiting, security headers, request validation, and isolated game ownership checks.

## Deploy on Render

1. Push this repository to GitHub.
2. In Render, choose **New → Blueprint** and connect the repository.
3. Review the services and database in `render.yaml`, then apply the Blueprint.
4. Set `APP_ORIGIN` to the exact public origin used by the dashboard.
5. Open the web service URL and create your developer account.

The Blueprint provisions paid Render resources according to the plan values in `render.yaml`. Check Render's current pricing and plan availability before applying it. For production, configure database backups, alerts, and a tested restore process.

## Local development

Requires Node.js 20+ and PostgreSQL 14+.

```bash
npm install
cp .env.example .env
# Set DATABASE_URL and a long random JWT_SECRET
npm run dev
```

Open `http://localhost:3000`. The schema is applied during startup. Do not use a weak or shared JWT secret in production.

## Authentication

Developer APIs use:

`Authorization: Bearer YOUR_DEVELOPER_JWT`

Trusted server APIs use:

`X-GorillaData-Server-Key: gds_...`

The server key is shown once when a game is created. Rotation immediately invalidates the previous key and returns the new key once. Store it in a secret manager or private server environment.

Player session tokens are obtained by a trusted server:

`POST /api/server/:titleId/players/:playerId/session`

The response contains a short-lived player JWT. The player token is scoped to the matching game and player and is not a substitute for your own client transport security. The trusted game server must validate all gameplay actions.

## API reference

All request bodies are JSON. See `/docs` for the compact route overview.

### Developer account
- `POST /api/developers/register` — `{ email, password, displayName }`
- `POST /api/developers/login` — `{ email, password }`
- `GET /api/developer/me`

### Game management (developer JWT)
- `GET /api/developer/games`
- `POST /api/developer/games` — `{ name }`
- `GET /api/developer/games/:gameId/players?search=&limit=50&offset=0`
- `GET /api/developer/games/:gameId/players/:playerId`
- `GET /api/developer/games/:gameId/catalog`
- `POST /api/developer/games/:gameId/catalog`
- `DELETE /api/developer/games/:gameId/catalog/:itemId`
- `POST /api/developer/games/:gameId/players/:playerId/inventory/grant`
- `POST /api/developer/games/:gameId/players/:playerId/inventory/remove`
- `POST /api/developer/games/:gameId/players/:playerId/ban`
- `POST /api/developer/games/:gameId/players/:playerId/unban`
- `GET /api/developer/games/:gameId/logs`
- `GET /api/developer/games/:gameId/leaderboards/:name`
- `GET /api/developer/games/:gameId/cloud-actions`
- `PUT /api/developer/games/:gameId/cloud-actions/:name`
- `POST /api/developer/games/:gameId/server-key/rotate`

### Trusted server (server key)
- `POST /api/server/:titleId/players/register` — `{ username, password, displayName? }`
- `POST /api/server/:titleId/players/login` — `{ username, password }`
- `POST /api/server/:titleId/players/:playerId/session`
- `GET /api/server/:titleId/players/:playerId`
- `POST /api/server/:titleId/players/:playerId/display-name`
- `POST /api/server/:titleId/players/:playerId/inventory/grant`
- `POST /api/server/:titleId/players/:playerId/inventory/consume`
- `PUT /api/server/:titleId/players/:playerId/data/:key`
- `GET /api/server/:titleId/players/:playerId/data`
- `DELETE /api/server/:titleId/players/:playerId/data/:key`
- `GET /api/server/:titleId/players/:playerId/currencies`
- `POST /api/server/:titleId/players/:playerId/currencies/:code/credit`
- `POST /api/server/:titleId/players/:playerId/currencies/:code/debit`
- `POST /api/server/:titleId/players/:playerId/statistics/:name`
- `GET /api/server/:titleId/leaderboards/:name`
- `POST /api/server/:titleId/cloud-actions/:name/execute`
- `POST /api/server/:titleId/matchmaking/:queue/join`
- `POST /api/server/:titleId/matchmaking/:queue/leave`
- `GET /api/server/:titleId/matchmaking/:queue`

## Matchmaking scope

The included matchmaking endpoints maintain a persistent queue and return queued players. They do not create rooms, allocate dedicated servers, coordinate parties, perform skill-based matching, or provide a realtime networking transport. Your trusted server must own those responsibilities.

## Security and production readiness

Before exposing a live game to real players, add and test:
- Email verification and account recovery with a configured email provider.
- MFA/TOTP, recovery codes, device/session management, and developer token revocation.
- Dedicated service-to-service credentials, key rotation policy, scoped keys, and secret-manager integration.
- Idempotency keys and database transactions for all economy and inventory operations.
- Per-game quotas and abuse controls, audit retention, alerting, and operational dashboards.
- More complete pagination, search indexing, and load tests for large player populations.
- Cloud-action permission policies, execution quotas, and additional audit detail.
- Privacy policy, data export/deletion, retention rules, and legal review.
- Integration tests, dependency scanning, penetration testing, and disaster recovery drills.

Do not expose the server-key routes directly to untrusted clients. Do not trust client-supplied currency, inventory, statistics, ban state, or matchmaking attributes without server-side validation.

## Known limitations

GorillaData is a substantial backend starter, not feature-for-feature PlayFab parity. The current developer frontend focuses on account/game, player, catalog, inventory, and ban management; several extended services are currently API-first. Developer email verification, password reset, MFA, refresh-token revocation, full session administration, matchmaking room allocation, multiplayer/voice services, economy transaction bundles, full cloud script runtime, and advanced analytics are not implemented. The current player registration flow should be upgraded to a database transaction before production. The feature set needs security review and automated integration testing before production use.

## License

MIT
