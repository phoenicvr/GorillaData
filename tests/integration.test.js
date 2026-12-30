const { test } = require("node:test");
const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");

const PORT = 3187;
const BASE = `http://127.0.0.1:${PORT}`;
const DATABASE_URL = process.env.TEST_DATABASE_URL || process.env.DATABASE_URL;
const JWT_SECRET = "integration-test-secret-that-is-long-and-random-enough";

async function request(path, { method = "GET", body, token, serverKey } = {}) {
  const headers = {};
  if (body !== undefined) headers["content-type"] = "application/json";
  if (token) headers.authorization = `Bearer ${token}`;
  if (serverKey) headers["x-gorilladata-server-key"] = serverKey;
  const response = await fetch(BASE + path, {
    method, headers, body: body === undefined ? undefined : JSON.stringify(body)
  });
  const text = await response.text();
  let data;
  try { data = text ? JSON.parse(text) : null; } catch { data = text; }
  return { status: response.status, data };
}

test("GorillaData integration and security", async (t) => {
  assert.ok(DATABASE_URL, "TEST_DATABASE_URL must point to the workflow PostgreSQL service");
  const child = spawn(process.execPath, ["server.js"], {
    cwd: process.cwd(),
    env: { ...process.env, DATABASE_URL, JWT_SECRET, NODE_ENV: "test", PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let output = "";
  child.stdout.on("data", chunk => { output += chunk.toString(); });
  child.stderr.on("data", chunk => { output += chunk.toString(); });

  t.after(() => { child.kill("SIGTERM"); });

  let ready = false;
  for (let i = 0; i < 60; i++) {
    if (child.exitCode !== null) throw new Error("API exited before becoming ready:\n" + output);
    try {
      const r = await fetch(BASE + "/health");
      if (r.ok) { ready = true; break; }
    } catch {}
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  assert.equal(ready, true, "API failed to start:\n" + output);

  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const email = `integration-${suffix}@example.test`;
  const password = "Correct-Horse-Battery-42!";
  const registered = await request("/api/developers/register", {
    method: "POST", body: { email, password, displayName: "Integration Tester" }
  });
  assert.equal(registered.status, 201);
  assert.ok(registered.data.token);
  const devToken = registered.data.token;

  const duplicate = await request("/api/developers/register", {
    method: "POST", body: { email, password, displayName: "Duplicate" }
  });
  assert.equal(duplicate.status, 409);

  const badLogin = await request("/api/developers/login", {
    method: "POST", body: { email, password: "incorrect-password" }
  });
  assert.equal(badLogin.status, 401);

  const goodLogin = await request("/api/developers/login", {
    method: "POST", body: { email, password }
  });
  assert.equal(goodLogin.status, 200);
  assert.ok(goodLogin.data.token);

  const noAuth = await request("/api/developer/games");
  assert.equal(noAuth.status, 401);

  const game = await request("/api/developer/games", {
    method: "POST", token: devToken, body: { name: "Integration Game" }
  });
  assert.equal(game.status, 201);
  const { id: gameId, title_id: titleId, serverKey } = game.data;
  assert.ok(titleId);
  assert.match(serverKey, /^gds_[a-f0-9]{64}$/);

  const games = await request("/api/developer/games", { token: devToken });
  assert.equal(games.status, 200);
  assert.equal(games.data.length, 1);
  assert.equal("serverKey" in games.data[0], false, "server secret must never be returned by game listing");

  const noServerKey = await request(`/api/server/${titleId}/players/register`, {
    method: "POST", body: { username: "player-one", password: "player-password-123" }
  });
  assert.equal(noServerKey.status, 401);

  const playerRegister = await request(`/api/server/${titleId}/players/register`, {
    method: "POST", serverKey, body: { username: "player-one", password: "player-password-123", displayName: "Player One" }
  });
  assert.equal(playerRegister.status, 201);
  const playerId = playerRegister.data.player.playerId;
  assert.match(playerId, /^[A-F0-9]{12}$/);

  const playerLogin = await request(`/api/server/${titleId}/players/login`, {
    method: "POST", serverKey, body: { username: "player-one", password: "player-password-123" }
  });
  assert.equal(playerLogin.status, 200);
  assert.equal(playerLogin.data.player.playerId, playerId);

  const badPlayerLogin = await request(`/api/server/${titleId}/players/login`, {
    method: "POST", serverKey, body: { username: "player-one", password: "wrong" }
  });
  assert.equal(badPlayerLogin.status, 401);

  const session = await request(`/api/server/${titleId}/players/${playerId}/session`, { method: "POST", serverKey, body: {} });
  assert.equal(session.status, 200);
  assert.ok(session.data.sessionToken);

  const writeData = await request(`/api/server/${titleId}/players/${playerId}/data/progress`, {
    method: "PUT", serverKey, token: session.data.sessionToken, body: { value: { level: 7 } }
  });
  assert.equal(writeData.status, 200, "player data route must run both server-key and player-token middleware");

  const readData = await request(`/api/server/${titleId}/players/${playerId}/data`, {
    serverKey, token: session.data.sessionToken
  });
  assert.equal(readData.status, 200);

  const playerTokenOnly = await request(`/api/server/${titleId}/players/${playerId}/data`, {
    token: session.data.sessionToken
  });
  assert.equal(playerTokenOnly.status, 401, "player data access must also require trusted game server authentication");

  const catalog = await request(`/api/developer/games/${gameId}/catalog`, {
    method: "POST", token: devToken,
    body: { itemId: "golden_hat", displayName: "Golden Hat" }
  });
  assert.equal(catalog.status, 201);

  const grant = await request(`/api/developer/games/${gameId}/players/${playerId}/inventory/grant`, {
    method: "POST", token: devToken, body: { itemId: "golden_hat", quantity: 2 }
  });
  assert.equal(grant.status, 200);

  const details = await request(`/api/developer/games/${gameId}/players/${playerId}`, { token: devToken });
  assert.equal(details.status, 200);
  assert.equal(details.data.inventory.find(item => item.item_id === "golden_hat").quantity, 2);

  const badPayload = await request(`/api/developer/games/${gameId}/catalog`, {
    method: "POST", token: devToken, body: { itemId: "../escape", displayName: "Invalid" }
  });
  assert.equal(badPayload.status, 400);

  const otherDeveloper = await request("/api/developers/register", {
    method: "POST", body: { email: `other-${suffix}@example.test`, password, displayName: "Other Developer" }
  });
  assert.equal(otherDeveloper.status, 201);
  const crossAccount = await request(`/api/developer/games/${gameId}/players`, { token: otherDeveloper.data.token });
  assert.equal(crossAccount.status, 404, "developers must not access another developer's game");

  const ban = await request(`/api/developer/games/${gameId}/players/${playerId}/ban`, {
    method: "POST", token: devToken, body: { reason: "Integration test ban", durationSeconds: 3600 }
  });
  assert.equal(ban.status, 200);
  const bannedLogin = await request(`/api/server/${titleId}/players/login`, {
    method: "POST", serverKey, body: { username: "player-one", password: "player-password-123" }
  });
  assert.equal(bannedLogin.status, 403);

  const invalidServerSecret = await request(`/api/server/${titleId}/players/login`, {
    method: "POST", serverKey: "gds_invalid", body: { username: "player-one", password: "player-password-123" }
  });
  assert.equal(invalidServerSecret.status, 401);

  const unban = await request(`/api/developer/games/${gameId}/players/${playerId}/unban`, {
    method: "POST", token: devToken, body: {}
  });
  assert.equal(unban.status, 200);
});
