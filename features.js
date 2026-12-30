module.exports = function mountFeatures(app, { q, auth, serverAuth, owned, log, jwt, secret }) {
  const express = require("express");
  const crypto = require("crypto");
  const { z } = require("zod");
  const playerToken = (p, game) => jwt.sign({ kind:"player", sub:String(p.id), gameId:game.id, playerId:p.player_id }, secret, { expiresIn:"24h" });
  const playerAuth = async (req,res,next) => {
    try {
      const raw=(req.headers.authorization||"").replace(/^Bearer /i,"");
      const t=jwt.verify(raw,secret);
      if(t.kind!=="player" || t.gameId!==req.game.id) return res.status(401).json({error:"Invalid player session"});
      const r=await q("SELECT * FROM players WHERE id=$1 AND game_id=$2",[t.sub,req.game.id]);
      if(!r.rows[0]) return res.status(401).json({error:"Player session expired"});
      req.player=r.rows[0]; next();
    } catch { res.status(401).json({error:"Player authentication required"}); }
  };
  const server=(method,path,...handlers)=>app[method]("/api/server/:titleId"+path,serverAuth,...handlers);
  const dev=(method,path,handler)=>app[method]("/api/developer/games/:gameId"+path,auth,owned,handler);

  // A game server exchanges its server credential for a short-lived player session.
  server("post","/players/:playerId/session",async(req,res)=>{
    const r=await q("SELECT * FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.params.playerId]);
    if(!r.rows[0]) return res.status(404).json({error:"Player not found"});
    const b=await q("SELECT reason,expires_at FROM bans WHERE player_id=$1 AND active AND (expires_at IS NULL OR expires_at>NOW()) ORDER BY created_at DESC LIMIT 1",[r.rows[0].id]);
    if(b.rows[0]) return res.status(403).json({error:"Player is banned",ban:b.rows[0]});
    res.json({sessionToken:playerToken(r.rows[0],req.game),expiresIn:86400,player:{playerId:r.rows[0].player_id,displayName:r.rows[0].display_name}});
  });

  // Player-owned data. Keys are scoped to one player and one game.
  server("put","/players/:playerId/data/:key",playerAuth,async(req,res,next)=>{
    try { if(req.player.player_id!==req.params.playerId)return res.status(403).json({error:"Player mismatch"});
      const v=z.object({value:z.any(),private:z.boolean().optional()}).parse(req.body);
      await q("INSERT INTO player_data(game_id,player_id,data_key,data_value,is_private,updated_at) VALUES($1,$2,$3,$4,$5,NOW()) ON CONFLICT(player_id,data_key) DO UPDATE SET data_value=EXCLUDED.data_value,is_private=EXCLUDED.is_private,updated_at=NOW()",[req.game.id,req.player.id,req.params.key,v.value,v.private??true]);
      res.json({ok:true});
    } catch(e){next(e)}
  });
  server("get","/players/:playerId/data",playerAuth,async(req,res)=>{
    if(req.player.player_id!==req.params.playerId)return res.status(403).json({error:"Player mismatch"});
    const r=await q("SELECT data_key,data_value,updated_at FROM player_data WHERE player_id=$1 AND (is_private=false OR data_key=ANY($2::text[]))",[req.player.id,Array.isArray(req.query.keys)?req.query.keys:[]]);
    res.json(r.rows);
  });
  server("delete","/players/:playerId/data/:key",playerAuth,async(req,res)=>{
    if(req.player.player_id!==req.params.playerId)return res.status(403).json({error:"Player mismatch"});
    await q("DELETE FROM player_data WHERE player_id=$1 AND data_key=$2",[req.player.id,req.params.key]);res.json({ok:true});
  });

  // Economy balances and atomic transactions.
  server("get","/players/:playerId/currencies",async(req,res)=>{
    const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.params.playerId]);
    if(!p.rowCount)return res.status(404).json({error:"Player not found"});
    const r=await q("SELECT currency_code,balance FROM currency_balances WHERE player_id=$1",[p.rows[0].id]);res.json(r.rows);
  });
  server("post","/players/:playerId/currencies/:code/credit",async(req,res,next)=>{
    try{const v=z.object({amount:z.number().int().positive().max(1000000000),reason:z.string().max(200).optional()}).parse(req.body);
      const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.params.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
      const c=req.params.code.toUpperCase();const r=await q("INSERT INTO currency_balances(player_id,currency_code,balance) VALUES($1,$2,$3) ON CONFLICT(player_id,currency_code) DO UPDATE SET balance=currency_balances.balance+EXCLUDED.balance RETURNING balance",[p.rows[0].id,c,v.amount]);
      await q("INSERT INTO economy_ledger(game_id,player_id,currency_code,amount,reason) VALUES($1,$2,$3,$4,$5)",[req.game.id,p.rows[0].id,c,v.amount,v.reason||"server credit"]);res.json({balance:r.rows[0].balance});
    }catch(e){next(e)}
  });
  server("post","/players/:playerId/currencies/:code/debit",async(req,res,next)=>{
    try{const v=z.object({amount:z.number().int().positive().max(1000000000),reason:z.string().max(200).optional()}).parse(req.body);
      const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.params.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
      const c=req.params.code.toUpperCase();const r=await q("UPDATE currency_balances SET balance=balance-$3,updated_at=NOW() WHERE player_id=$1 AND currency_code=$2 AND balance >= $3 RETURNING balance",[p.rows[0].id,c,v.amount]);
      if(!r.rowCount)return res.status(409).json({error:"Insufficient balance"});
      await q("INSERT INTO economy_ledger(game_id,player_id,currency_code,amount,reason) VALUES($1,$2,$3,$4,$5)",[req.game.id,p.rows[0].id,c,-v.amount,v.reason||"server debit"]);res.json({balance:r.rows[0].balance});
    }catch(e){next(e)}
  });

  // Statistics and global game leaderboards.
  server("post","/players/:playerId/statistics/:name",async(req,res,next)=>{
    try{const v=z.object({value:z.number().finite(),metadata:z.record(z.any()).optional()}).parse(req.body);
      const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.params.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
      await q("INSERT INTO player_statistics(game_id,player_id,stat_name,value,metadata,updated_at) VALUES($1,$2,$3,$4,$5,NOW()) ON CONFLICT(player_id,stat_name) DO UPDATE SET value=EXCLUDED.value,metadata=EXCLUDED.metadata,updated_at=NOW()",[req.game.id,p.rows[0].id,req.params.name,v.value,v.metadata||{}]);res.json({ok:true});
    }catch(e){next(e)}
  });
  server("get","/leaderboards/:name",async(req,res)=>{
    const limit=Math.min(Math.max(Number(req.query.limit)||50,1),100);
    const r=await q("SELECT p.player_id,p.display_name,s.value,s.updated_at FROM player_statistics s JOIN players p ON p.id=s.player_id WHERE s.game_id=$1 AND s.stat_name=$2 ORDER BY s.value DESC,s.updated_at ASC LIMIT $3",[req.game.id,req.params.name,limit]);res.json(r.rows);
  });
  dev("get","/leaderboards/:name",async(req,res)=>{
    const r=await q("SELECT p.player_id,p.display_name,s.value,s.updated_at FROM player_statistics s JOIN players p ON p.id=s.player_id WHERE s.game_id=$1 AND s.stat_name=$2 ORDER BY s.value DESC,s.updated_at ASC LIMIT 100",[req.game.id,req.params.name]);res.json(r.rows);
  });

  // Developer-defined server-side cloud actions are declarative and never eval arbitrary source.
  dev("get","/cloud-actions",async(req,res)=>{const r=await q("SELECT action_name,description,updated_at FROM cloud_actions WHERE game_id=$1 ORDER BY action_name",[req.game.id]);res.json(r.rows)});
  dev("put","/cloud-actions/:name",async(req,res,next)=>{
    try{const v=z.object({description:z.string().max(500).default(""),operation:z.enum(["grant_item","credit_currency","set_stat","set_player_data"])}).parse(req.body);
      await q("INSERT INTO cloud_actions(game_id,action_name,description,operation) VALUES($1,$2,$3,$4) ON CONFLICT(game_id,action_name) DO UPDATE SET description=EXCLUDED.description,operation=EXCLUDED.operation,updated_at=NOW()",[req.game.id,req.params.name,v.description,v.operation]);await log(req.game.id,req.dev.sub,null,"cloud_action.configure",{name:req.params.name,operation:v.operation});res.json({ok:true});
    }catch(e){next(e)}
  });
  server("post","/cloud-actions/:name/execute",async(req,res,next)=>{
    try{const a=await q("SELECT * FROM cloud_actions WHERE game_id=$1 AND action_name=$2",[req.game.id,req.params.name]);if(!a.rowCount)return res.status(404).json({error:"Cloud action not found"});
      const v=z.object({playerId:z.string().length(12),parameters:z.record(z.any()).default({})}).parse(req.body);
      const p=await q("SELECT * FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,v.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
      const x=v.parameters, op=a.rows[0].operation;
      if(op==="grant_item"){const zod=z.object({itemId:z.string(),quantity:z.number().int().positive().max(100000)}).parse(x);await q("INSERT INTO inventory(player_id,item_id,quantity) SELECT $1,$2,$3 WHERE EXISTS(SELECT 1 FROM catalog_items WHERE game_id=$4 AND item_id=$2) ON CONFLICT(player_id,item_id) DO UPDATE SET quantity=inventory.quantity+EXCLUDED.quantity",[p.rows[0].id,zod.itemId,zod.quantity,req.game.id]);}
      if(op==="credit_currency"){const zod=z.object({code:z.string().min(1).max(8),amount:z.number().int().positive().max(1000000000)}).parse(x);await q("INSERT INTO currency_balances(player_id,currency_code,balance) VALUES($1,$2,$3) ON CONFLICT(player_id,currency_code) DO UPDATE SET balance=currency_balances.balance+EXCLUDED.balance",[p.rows[0].id,zod.code.toUpperCase(),zod.amount]);}
      if(op==="set_stat"){const zod=z.object({name:z.string(),value:z.number().finite()}).parse(x);await q("INSERT INTO player_statistics(game_id,player_id,stat_name,value) VALUES($1,$2,$3,$4) ON CONFLICT(player_id,stat_name) DO UPDATE SET value=EXCLUDED.value",[req.game.id,p.rows[0].id,zod.name,zod.value]);}
      if(op==="set_player_data"){const zod=z.object({key:z.string(),value:z.any()}).parse(x);await q("INSERT INTO player_data(game_id,player_id,data_key,data_value) VALUES($1,$2,$3,$4) ON CONFLICT(player_id,data_key) DO UPDATE SET data_value=EXCLUDED.data_value,updated_at=NOW()",[req.game.id,p.rows[0].id,zod.key,zod.value]);}
      await log(req.game.id,null,v.playerId,"cloud_action.execute",{name:req.params.name,operation:op});res.json({ok:true,operation:op});
    }catch(e){next(e)}
  });

  // Simple matchmaking queue: trusted servers submit/remove players and poll queued entries.
  server("post","/matchmaking/:queue/join",async(req,res,next)=>{
    try{const v=z.object({playerId:z.string().length(12),region:z.string().max(32).optional(),attributes:z.record(z.any()).optional()}).parse(req.body);
      const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,v.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
      await q("INSERT INTO matchmaking_queue(game_id,queue_name,player_id,region,attributes) VALUES($1,$2,$3,$4,$5) ON CONFLICT(game_id,queue_name,player_id) DO UPDATE SET joined_at=NOW(),region=EXCLUDED.region,attributes=EXCLUDED.attributes",[req.game.id,req.params.queue,p.rows[0].id,v.region||"global",v.attributes||{}]);res.status(202).json({queued:true});
    }catch(e){next(e)}
  });
  server("post","/matchmaking/:queue/leave",async(req,res)=>{
    const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.body.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
    await q("DELETE FROM matchmaking_queue WHERE game_id=$1 AND queue_name=$2 AND player_id=$3",[req.game.id,req.params.queue,p.rows[0].id]);res.json({queued:false});
  });
  server("get","/matchmaking/:queue",async(req,res)=>{
    const r=await q("SELECT p.player_id,p.display_name,m.region,m.attributes,m.joined_at FROM matchmaking_queue m JOIN players p ON p.id=m.player_id WHERE m.game_id=$1 AND m.queue_name=$2 ORDER BY m.joined_at LIMIT 100",[req.game.id,req.params.queue]);res.json(r.rows);
  });

  // Game-level server key rotation returns the replacement once; old key is invalid immediately.
  dev("post","/server-key/rotate",async(req,res)=>{
    const key="gds_"+crypto.randomBytes(32).toString("hex");
    await q("UPDATE games SET server_key_hash=$1 WHERE id=$2",[crypto.createHash("sha256").update(key).digest("hex"),req.game.id]);
    await log(req.game.id,req.dev.sub,null,"server_key.rotate");
    res.json({serverKey:key,warning:"The previous key is now invalid. Store this key securely; it will not be shown again."});
  });

  // Developer inspection and economy controls.
  dev("get","/players/:playerId/data",async(req,res)=>{
    const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.params.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
    const r=await q("SELECT data_key,data_value,is_private,updated_at FROM player_data WHERE player_id=$1 ORDER BY data_key",[p.rows[0].id]);res.json(r.rows);
  });
  dev("get","/players/:playerId/currencies",async(req,res)=>{
    const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.params.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
    const r=await q("SELECT currency_code,balance,updated_at FROM currency_balances WHERE player_id=$1 ORDER BY currency_code",[p.rows[0].id]);res.json(r.rows);
  });
  dev("post","/players/:playerId/currencies/:code/credit",async(req,res,next)=>{
    try{const v=z.object({amount:z.number().int().positive().max(1000000000),reason:z.string().max(200).optional()}).parse(req.body);
      const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.params.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
      const code=req.params.code.toUpperCase();const r=await q("INSERT INTO currency_balances(player_id,currency_code,balance) VALUES($1,$2,$3) ON CONFLICT(player_id,currency_code) DO UPDATE SET balance=currency_balances.balance+EXCLUDED.balance,updated_at=NOW() RETURNING balance",[p.rows[0].id,code,v.amount]);
      await q("INSERT INTO economy_ledger(game_id,player_id,currency_code,amount,reason) VALUES($1,$2,$3,$4,$5)",[req.game.id,p.rows[0].id,code,v.amount,v.reason||"developer credit"]);await log(req.game.id,req.dev.sub,req.params.playerId,"currency.credit",{code,amount:v.amount});res.json({balance:r.rows[0].balance});
    }catch(e){next(e)}
  });
  dev("post","/players/:playerId/currencies/:code/debit",async(req,res,next)=>{
    try{const v=z.object({amount:z.number().int().positive().max(1000000000),reason:z.string().max(200).optional()}).parse(req.body);
      const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.params.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
      const code=req.params.code.toUpperCase();const r=await q("UPDATE currency_balances SET balance=balance-$3,updated_at=NOW() WHERE player_id=$1 AND currency_code=$2 AND balance >= $3 RETURNING balance",[p.rows[0].id,code,v.amount]);if(!r.rowCount)return res.status(409).json({error:"Insufficient balance"});
      await q("INSERT INTO economy_ledger(game_id,player_id,currency_code,amount,reason) VALUES($1,$2,$3,$4,$5)",[req.game.id,p.rows[0].id,code,-v.amount,v.reason||"developer debit"]);await log(req.game.id,req.dev.sub,req.params.playerId,"currency.debit",{code,amount:v.amount});res.json({balance:r.rows[0].balance});
    }catch(e){next(e)}
  });
  dev("get","/players/:playerId/statistics",async(req,res)=>{
    const p=await q("SELECT id FROM players WHERE game_id=$1 AND player_id=$2",[req.game.id,req.params.playerId]);if(!p.rowCount)return res.status(404).json({error:"Player not found"});
    const r=await q("SELECT stat_name,value,metadata,updated_at FROM player_statistics WHERE player_id=$1 ORDER BY stat_name",[p.rows[0].id]);res.json(r.rows);
  });
};
