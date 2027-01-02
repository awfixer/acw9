-- Pending automatic unbans for self-imposed temporary bans (`/exclude`)
-- (Neon Postgres database `kingdombot`).
-- Apply with: psql "$DATABASE_URL" -f priv/sql/004_bot_self_exclusions.sql

CREATE TABLE IF NOT EXISTS bot_self_exclusions (
  guild_id bigint NOT NULL,
  user_id bigint NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (guild_id, user_id)
);

CREATE INDEX IF NOT EXISTS bot_self_exclusions_due_idx
  ON bot_self_exclusions (expires_at);
