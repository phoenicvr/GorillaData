CREATE TABLE IF NOT EXISTS developers (
 id BIGSERIAL PRIMARY KEY, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL,
 display_name TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS games (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), developer_id BIGINT NOT NULL REFERENCES developers(id) ON DELETE CASCADE,
 name TEXT NOT NULL, title_id TEXT NOT NULL UNIQUE, server_key_hash TEXT NOT NULL,
 public_key TEXT NOT NULL UNIQUE, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS players (
 id BIGSERIAL PRIMARY KEY, game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 player_id CHAR(12) NOT NULL, display_name TEXT NOT NULL DEFAULT 'Player',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), last_login_at TIMESTAMPTZ,
 UNIQUE(game_id, player_id)
);
CREATE INDEX IF NOT EXISTS players_search_idx ON players(game_id, lower(display_name));
CREATE TABLE IF NOT EXISTS player_credentials (
 player_id BIGINT PRIMARY KEY REFERENCES players(id) ON DELETE CASCADE,
 username TEXT NOT NULL, password_hash TEXT NOT NULL, UNIQUE(player_id, username)
);
CREATE TABLE IF NOT EXISTS catalog_items (
 id BIGSERIAL PRIMARY KEY, game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 item_id TEXT NOT NULL, display_name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
 image_url TEXT, metadata JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(game_id, item_id)
);
CREATE TABLE IF NOT EXISTS inventory (
 id BIGSERIAL PRIMARY KEY, player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 item_id TEXT NOT NULL, quantity INTEGER NOT NULL DEFAULT 1 CHECK(quantity > 0),
 metadata JSONB NOT NULL DEFAULT '{}'::jsonb, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 UNIQUE(player_id, item_id)
);
CREATE TABLE IF NOT EXISTS bans (
 id BIGSERIAL PRIMARY KEY, player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 reason TEXT NOT NULL, expires_at TIMESTAMPTZ, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
 active BOOLEAN NOT NULL DEFAULT TRUE, created_by BIGINT REFERENCES developers(id)
);
CREATE INDEX IF NOT EXISTS bans_active_idx ON bans(player_id, active, expires_at);
CREATE TABLE IF NOT EXISTS audit_logs (
 id BIGSERIAL PRIMARY KEY, game_id UUID REFERENCES games(id) ON DELETE CASCADE,
 developer_id BIGINT REFERENCES developers(id), player_id TEXT, action TEXT NOT NULL,
 details JSONB NOT NULL DEFAULT '{}'::jsonb, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


-- Extended PlayFab-style services.
CREATE TABLE IF NOT EXISTS player_data (
 id BIGSERIAL PRIMARY KEY, game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 data_key TEXT NOT NULL, data_value JSONB NOT NULL, is_private BOOLEAN NOT NULL DEFAULT TRUE,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(player_id,data_key)
);
CREATE TABLE IF NOT EXISTS currency_balances (
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 currency_code VARCHAR(8) NOT NULL, balance BIGINT NOT NULL DEFAULT 0 CHECK(balance >= 0),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), PRIMARY KEY(player_id,currency_code)
);
CREATE TABLE IF NOT EXISTS economy_ledger (
 id BIGSERIAL PRIMARY KEY, game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 currency_code VARCHAR(8) NOT NULL, amount BIGINT NOT NULL, reason TEXT NOT NULL DEFAULT '',
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS economy_ledger_player_idx ON economy_ledger(player_id,created_at DESC);
CREATE TABLE IF NOT EXISTS player_statistics (
 id BIGSERIAL PRIMARY KEY, game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 stat_name TEXT NOT NULL, value DOUBLE PRECISION NOT NULL, metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(player_id,stat_name)
);
CREATE INDEX IF NOT EXISTS player_statistics_leaderboard_idx ON player_statistics(game_id,stat_name,value DESC);
CREATE TABLE IF NOT EXISTS cloud_actions (
 id BIGSERIAL PRIMARY KEY, game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 action_name TEXT NOT NULL, description TEXT NOT NULL DEFAULT '',
 operation TEXT NOT NULL CHECK(operation IN ('grant_item','credit_currency','set_stat','set_player_data')),
 updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(game_id,action_name)
);
CREATE TABLE IF NOT EXISTS matchmaking_queue (
 id BIGSERIAL PRIMARY KEY, game_id UUID NOT NULL REFERENCES games(id) ON DELETE CASCADE,
 queue_name TEXT NOT NULL, player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 region TEXT NOT NULL DEFAULT 'global', attributes JSONB NOT NULL DEFAULT '{}'::jsonb,
 joined_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), UNIQUE(game_id,queue_name,player_id)
);
CREATE INDEX IF NOT EXISTS matchmaking_queue_order_idx ON matchmaking_queue(game_id,queue_name,joined_at);
CREATE TABLE IF NOT EXISTS player_sessions (
 id UUID PRIMARY KEY DEFAULT gen_random_uuid(), player_id BIGINT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
 token_hash TEXT NOT NULL UNIQUE, expires_at TIMESTAMPTZ NOT NULL, revoked_at TIMESTAMPTZ,
 created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Enforce username uniqueness across a game, not merely within one player.
ALTER TABLE player_credentials ADD COLUMN IF NOT EXISTS game_id UUID REFERENCES games(id) ON DELETE CASCADE;
UPDATE player_credentials c SET game_id=p.game_id FROM players p WHERE p.id=c.player_id AND c.game_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS player_credentials_game_username_uq ON player_credentials(game_id,username);
