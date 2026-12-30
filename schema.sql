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
