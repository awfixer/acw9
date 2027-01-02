-- Browser companion pairing tokens and queued purge jobs for the Chromium
-- extension (Extensions/Discord). Tokens are stored as SHA-256 hashes; the
-- plaintext lives only in the extension's local storage.

CREATE TABLE IF NOT EXISTS bot_companion_tokens (
  token_hash text PRIMARY KEY,
  discord_user_id text NOT NULL,
  auth_user_id text NOT NULL,
  scopes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  last_used_at timestamptz,
  expires_at timestamptz NOT NULL
);

CREATE INDEX IF NOT EXISTS bot_companion_tokens_discord_user_idx
  ON bot_companion_tokens (discord_user_id);

CREATE TABLE IF NOT EXISTS bot_companion_jobs (
  id text PRIMARY KEY,
  discord_user_id text NOT NULL,
  channel_id text NOT NULL,
  action text NOT NULL DEFAULT 'purge',
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'claimed', 'completed', 'error', 'expired')),
  requested_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  claimed_at timestamptz,
  completed_at timestamptz,
  result jsonb,
  error text
);

CREATE INDEX IF NOT EXISTS bot_companion_jobs_pending_idx
  ON bot_companion_jobs (discord_user_id, status, requested_at);
