const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");

test("GorillaData Cloudflare D1 integration and security", async t => {
  const { Miniflare } = await import("miniflare");
  const mf = new Miniflare({
    modules: true,
    scriptPath: "./worker.js",
    compatibilityDate: "2026-12-30",
    d1Databases: ["DB"],
    bindings: { JWT_SECRET: "integration-test-secret-that-is-long-and-random-enough", APP_ORIGIN: "*" }
  });
  t.after(() => mf.dispose());
  const db = await mf.getD1Database("DB");
  await db.exec(fs.readFileSync("./migrations/0001_initial.sql", "utf8"));
  const request = async (path, { method="GET", body, token, serverKey }={}) => {
    const headers = {};
    if (body !== undefined) headers["content-type"]="application/json";
    if (token) headers.authorization="Bearer "+token;
    if (serverKey) headers["x-gorilladata-server-key"]=serverKey;
    const response=await mf.dispatchFetch("http://localhost"+path,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
    const raw=await response.text();let data;try{data=raw?JSON.parse(raw):null}catch{data=raw}
    return {status:response.status,data};
  };
  const suffix=Date.now()+"-"+Math.random().toString(16).slice(2),email="test-"+suffix+"@example.test",password="Correct-Horse-Battery-42!";
  const registered=await request("/api/developers/register",{method:"POST",body:{email,password,displayName:"Integration Tester"}});
  assert.equal(registered.status,201);assert.ok(registered.data.token);
  const devToken=registered.data.token;
  assert.equal((await request("/api/developers/register",{method:"POST",body:{email,password,displayName:"Duplicate"}})).status,409);
  assert.equal((await request("/api/developers/login",{method:"POST",body:{email,password:"wrong-password"}})).status,401);
  assert.equal((await request("/api/developers/login",{method:"POST",body:{email,password}})).status,200);
  assert.equal((await request("/api/developer/games")).status,401);
  const game=await request("/api/developer/games",{method:"POST",token:devToken,body:{name:"Integration Game"}});
  assert.equal(game.status,201);const {id:gameId,title_id:titleId,serverKey}=game.data;
  assert.match(serverKey,/^gds_[a-f0-9]{64}$/);
  assert.equal((await request("/api/developer/games",{token:devToken})).data.length,1);
  assert.equal((await request("/api/server/"+titleId+"/players/register",{method:"POST",body:{username:"player-one",password:"player-password-123"}})).status,401);
  const created=await request("/api/server/"+titleId+"/players/register",{method:"POST",serverKey,body:{username:"player-one",password:"player-password-123",displayName:"Player One"}});
  assert.equal(created.status,201);const playerId=created.data.player.playerId;assert.match(playerId,/^[A-F0-9]{12}$/);
  assert.equal((await request("/api/server/"+titleId+"/players/register",{method:"POST",serverKey,body:{username:"player-one",password:"player-password-123"}})).status,409);
  assert.equal((await request("/api/server/"+titleId+"/players/login",{method:"POST",serverKey,body:{username:"player-one",password:"wrong"}})).status,401);
  assert.equal((await request("/api/server/"+titleId+"/players/login",{method:"POST",serverKey,body:{username:"player-one",password:"player-password-123"}})).status,200);
  const session=await request("/api/server/"+titleId+"/players/"+playerId+"/session",{method:"POST",serverKey,body:{}});
  assert.equal(session.status,200);assert.ok(session.data.sessionToken);
  assert.equal((await request("/api/server/"+titleId+"/players/"+playerId+"/data/progress",{method:"PUT",serverKey,token:session.data.sessionToken,body:{value:{level:7}}})).status,200);
  assert.equal((await request("/api/server/"+titleId+"/players/"+playerId+"/data",{serverKey,token:session.data.sessionToken})).status,200);
  assert.equal((await request("/api/server/"+titleId+"/players/"+playerId+"/data",{token:session.data.sessionToken})).status,401);
  assert.equal((await request("/api/developer/games/"+gameId+"/catalog",{method:"POST",token:devToken,body:{itemId:"golden_hat",displayName:"Golden Hat"}})).status,201);
  assert.equal((await request("/api/developer/games/"+gameId+"/players/"+playerId+"/inventory/grant",{method:"POST",token:devToken,body:{itemId:"golden_hat",quantity:2}})).status,200);
  const detail=await request("/api/developer/games/"+gameId+"/players/"+playerId,{token:devToken});
  assert.equal(detail.status,200);assert.equal(detail.data.inventory[0].quantity,2);
  assert.equal((await request("/api/developer/games/"+gameId+"/catalog",{method:"POST",token:devToken,body:{itemId:"../bad",displayName:"Bad"}})).status,400);
  const other=await request("/api/developers/register",{method:"POST",body:{email:"other-"+suffix+"@example.test",password,displayName:"Other Dev"}});
  assert.equal((await request("/api/developer/games/"+gameId+"/players",{token:other.data.token})).status,404);
  assert.equal((await request("/api/developer/games/"+gameId+"/players/"+playerId+"/ban",{method:"POST",token:devToken,body:{reason:"Test ban",durationSeconds:3600}})).status,200);
  assert.equal((await request("/api/server/"+titleId+"/players/login",{method:"POST",serverKey,body:{username:"player-one",password:"player-password-123"}})).status,403);
  assert.equal((await request("/api/server/"+titleId+"/players/login",{method:"POST",serverKey:"gds_bad",body:{username:"player-one",password:"player-password-123"}})).status,401);
  assert.equal((await request("/api/developer/games/"+gameId+"/players/"+playerId+"/unban",{method:"POST",token:devToken,body:{}})).status,200);
});
