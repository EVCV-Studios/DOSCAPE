-- LOCKNET database, version 1.
-- Times are milliseconds since 1970 (INTEGER). Ids are random 128-bit values in hex.
-- No e-mail addresses, no real names, no IP addresses are stored (see docs/LOCKNET.md).

-- Optional BBS-style accounts: a handle and a password hash.
CREATE TABLE accounts (
  id          TEXT PRIMARY KEY,
  handle      TEXT NOT NULL UNIQUE,          -- upper case, A-Z 0-9 _, 3 to 16 characters
  pw_hash     TEXT NOT NULL,                 -- pbkdf2-sha256$iterations$salt$hash
  created_at  INTEGER NOT NULL
);

-- Login sessions. Only the SHA-256 of the token is stored, never the token.
CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,
  account_id  TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash  TEXT NOT NULL UNIQUE,
  created_at  INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL
);
CREATE INDEX sessions_account ON sessions (account_id);
CREATE INDEX sessions_expiry  ON sessions (expires_at);

-- Cloud save: one row per account. `revision` goes up by one on every accepted upload.
-- `profile` never holds entitlements (owned, member, paid tokens): they come from `purchases` only.
CREATE TABLE saves (
  account_id  TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  revision    INTEGER NOT NULL,
  profile     TEXT NOT NULL,
  run         TEXT,                          -- the story run (JSON) or NULL
  daily       TEXT,                          -- the daily-disk run (JSON) or NULL
  updated_at  INTEGER NOT NULL
);

-- Verified purchases, one row per transaction (subscriptions: one row per subscription,
-- whose expiry moves on). (platform, transaction_id) is unique: that is what makes a replayed
-- receipt grant nothing new.
--   Apple:  transactionId (subscriptions: originalTransactionId)
--   Google: purchaseToken
--   Stripe: Checkout Session id (subscriptions: the subscription id)
-- When an account is deleted the row stays but loses its account_id: it holds no personal data,
-- and keeping it stops a deleted account's receipts from being used again for free tokens.
CREATE TABLE purchases (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  platform        TEXT NOT NULL CHECK (platform IN ('apple', 'google', 'stripe')),
  transaction_id  TEXT NOT NULL,
  product_id      TEXT NOT NULL,
  kind            TEXT NOT NULL CHECK (kind IN ('non_consumable', 'consumable', 'subscription')),
  account_id      TEXT REFERENCES accounts(id) ON DELETE SET NULL,
  granted         TEXT NOT NULL DEFAULT '[]', -- JSON array of the product ids this purchase made owned
  tokens          INTEGER NOT NULL DEFAULT 0, -- hint tokens (consumables)
  plan            TEXT,                       -- 'monthly' | 'yearly' (subscriptions)
  expires_at      INTEGER,                    -- subscriptions only
  status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
  delivered_at    INTEGER,                    -- when /v1/purchases/verify first handed the tokens to a client
  delivered_claim TEXT,                       -- the client's own claim id for that hand-over (lets a lost reply be repeated)
  ref             TEXT,                       -- a second id to find the purchase by (Stripe: the payment intent, for refunds)
  settled_at      INTEGER,                    -- Google: when the purchase was acknowledged or consumed with Google
  created_at      INTEGER NOT NULL,
  updated_at      INTEGER NOT NULL,
  UNIQUE (platform, transaction_id)
);
CREATE INDEX purchases_account ON purchases (account_id);
CREATE INDEX purchases_ref ON purchases (platform, ref);

-- Weekly challenge: the best score of each account for each ISO week.
-- Ranking: fewest moves, then fewest hints, then whoever posted it first (the server's clock).
-- time_ms is the player's own clock: shown, bounds-checked, never used to rank.
CREATE TABLE challenge_scores (
  week          TEXT NOT NULL,               -- e.g. 2026-W48
  account_id    TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  moves         INTEGER NOT NULL,
  hints         INTEGER NOT NULL,
  time_ms       INTEGER NOT NULL,
  submitted_at  INTEGER NOT NULL,
  PRIMARY KEY (week, account_id)
);
CREATE INDEX challenge_rank ON challenge_scores (week, moves, hints, submitted_at);

-- Short-lived counters for rate limits. `key` is a SHA-256 of what is being limited (an IP address
-- and a handle, say), never the raw value. Rows older than their window are deleted daily.
CREATE TABLE rate_limits (
  key           TEXT PRIMARY KEY,
  window_start  INTEGER NOT NULL,
  count         INTEGER NOT NULL
);
CREATE INDEX rate_limits_window ON rate_limits (window_start);
