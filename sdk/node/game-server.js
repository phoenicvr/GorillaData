// Example trusted Node.js game-server integration.
// Run this only on your backend. Never bundle this file or SERVER_KEY into a client.
const express = require("express");
const app = express();
app.use(express.json());

const GD_URL = process.env.GORILLADATA_URL;
const TITLE_ID = process.env.GORILLADATA_TITLE_ID;
const SERVER_KEY = process.env.GORILLADATA_SERVER_KEY;
if (!GD_URL || !TITLE_ID || !SERVER_KEY) throw new Error("GorillaData environment variables are required");

async function gd(path, body, method = "POST") {
  const response = await fetch(\`\${GD_URL}/api/server/\${TITLE_ID}\${path}\`, {
    method,
    headers: { "Content-Type": "application/json", "X-GorillaData-Server-Key": SERVER_KEY },
    body: body === undefined ? undefined : JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw Object.assign(new Error(data.error || "GorillaData request failed"), { status: response.status, data });
  return data;
}

// Your game client talks to YOUR server. Your server calls GorillaData.
app.post("/account/register", async (req, res) => {
  try {
    const { username, password, displayName } = req.body;
    const result = await gd("/players/register", { username, password, displayName });
    res.status(201).json(result);
  } catch (error) { res.status(error.status || 500).json({ error: error.message }); }
});

app.post("/account/login", async (req, res) => {
  try {
    const result = await gd("/players/login", req.body);
    const session = await gd(\`/players/\${encodeURIComponent(result.player.playerId)}/session\`, {});
    // Keep your own session handling and rate limits. Do not log tokens.
    res.json({ player: result.player, sessionToken: session.sessionToken, expiresIn: session.expiresIn });
  } catch (error) { res.status(error.status || 500).json({ error: error.message, ...(error.data?.ban ? { ban: error.data.ban } : {}) }); }
});

app.listen(process.env.PORT || 8080);
