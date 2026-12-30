# GorillaData API guide

Base URL: your Render web service origin. All requests use JSON.

## Authentication headers

- Developer console: \`Authorization: Bearer <developer JWT>\`
- Trusted game server: \`X-GorillaData-Server-Key: <per-game server key>\`
- Player-scoped requests also require a GorillaData player JWT in \`Authorization: Bearer <player JWT>\`, alongside the server credential for the current server API implementation.

## Player lifecycle

1. Your backend calls \`POST /api/server/:titleId/players/register\` with username, password and optional display name.
2. Your backend calls \`POST /api/server/:titleId/players/login\` to validate credentials and check bans.
3. Your backend exchanges the player ID at \`POST /api/server/:titleId/players/:playerId/session\`.
4. The resulting token is short-lived and scoped to that game and player.

## Player data

- \`PUT /api/server/:titleId/players/:playerId/data/:key\` with \`{ "value": ..., "private": true }\`
- \`GET /api/server/:titleId/players/:playerId/data\`
- \`DELETE /api/server/:titleId/players/:playerId/data/:key\`

Data values are JSON. Private values are only returned when their key is explicitly requested; public values can be read from the player's data endpoint.

## Economy

- \`GET /api/server/:titleId/players/:playerId/currencies\`
- \`POST /api/server/:titleId/players/:playerId/currencies/:code/credit\` with \`{ "amount": 100, "reason": "quest reward" }\`
- \`POST /api/server/:titleId/players/:playerId/currencies/:code/debit\` with \`{ "amount": 25, "reason": "shop purchase" }\`

Amounts are positive integers. Debits use a conditional update to prevent a negative balance. The ledger stores the reason and signed amount.

## Statistics and leaderboards

- \`POST /api/server/:titleId/players/:playerId/statistics/:name\` with \`{ "value": 42 }\`
- \`GET /api/server/:titleId/leaderboards/:name?limit=50\`

A statistic is one current numeric value per player and name. This is a basic leaderboard, not a full event/aggregation pipeline.

## Declarative cloud actions

A developer configures an action through \`PUT /api/developer/games/:gameId/cloud-actions/:name\`:

\`\`\`json
{ "description": "Daily reward", "operation": "credit_currency" }
\`\`\`

Allowed operations: \`grant_item\`, \`credit_currency\`, \`set_stat\`, \`set_player_data\`.

A trusted server invokes \`POST /api/server/:titleId/cloud-actions/:name/execute\`:

\`\`\`json
{ "playerId": "A1B2C3D4E5F6", "parameters": { "code": "COIN", "amount": 100 } }
\`\`\`

This deliberately does not evaluate arbitrary developer-provided JavaScript.

## Matchmaking queue

- \`POST /api/server/:titleId/matchmaking/:queue/join\` with \`{ "playerId": "...", "region": "us-west", "attributes": {} }\`
- \`POST /api/server/:titleId/matchmaking/:queue/leave\` with \`{ "playerId": "..." }\`
- \`GET /api/server/:titleId/matchmaking/:queue\`

This is a persistent waiting queue only. Your game server must perform grouping, room creation and connection allocation.

## Error handling

Errors return a JSON object with an \`error\` string and appropriate HTTP status. Validate all user-controlled inputs in your game server too. Never trust a client to decide its own currency, inventory, statistics, ban state or matchmaking attributes.
