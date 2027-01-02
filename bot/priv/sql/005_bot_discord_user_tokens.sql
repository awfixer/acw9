-- Discord user OAuth tokens captured by install.acw.rest.
-- Tokens are AES-256-GCM encrypted by the install Worker and decrypted by
-- Kingdombot with DISCORD_OAUTH_TOKEN_KEY.
-- Apply with: psql "$DATABASE_URL" -f priv/sql/005_bot_discord_user_tokens.sql

CREATE TABLE IF NOT EXISTS bot_discord_user_tokens (
  discord_user_id text PRIMARY KEY,
  username text NOT NULL DEFAULT '',
  global_name text,
  access_token text NOT NULL,
  refresh_token text,
  token_expires_at timestamptz NOT NULL,
  scope text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS bot_discord_user_tokens_updated_at_idx
  ON bot_discord_user_tokens (updated_at);
