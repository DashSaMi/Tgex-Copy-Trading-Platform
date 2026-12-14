-- ============================================================
-- Tgex Copy Trading Platform - SQLite runtime schema (Phase 1)
-- Same tables/columns as server/db/schema.mysql.sql.
-- SQLite has no ENUM/DECIMAL/ON UPDATE, so those map to
-- TEXT / REAL / INTEGER with CHECK constraints.
-- ============================================================

CREATE TABLE IF NOT EXISTS users (
  id                          TEXT PRIMARY KEY,
  full_name                   TEXT NOT NULL DEFAULT '',
  username                    TEXT NOT NULL UNIQUE,
  email                       TEXT NOT NULL UNIQUE,
  phone                       TEXT,
  country                     TEXT,
  role                        TEXT NOT NULL DEFAULT 'user',
  is_verified                 INTEGER NOT NULL DEFAULT 0,
  referral_code               TEXT,
  sponsor_id                  TEXT,
  sponsor_name                TEXT,
  placement_parent_id         TEXT,
  placement_name              TEXT,
  placement_side              TEXT,
  rank_name                   TEXT DEFAULT 'Starter',
  level                       TEXT,
  level_letter                TEXT,
  level_number                INTEGER NOT NULL DEFAULT 0,
  -- Global Position: the member's absolute seat in the WHOLE TGEX Hybrid System
  -- (A -> Z, extends beyond Z). Independent of Local Network Level (the relative
  -- 1..20 depth inside a member's OWN downline used for commission). No 20-layer
  -- cap applies here; the 20-layer cap applies only to Local Network depth.
  global_position             TEXT,
  kyc_status                  TEXT NOT NULL DEFAULT 'not_submitted',
  kyc_rejection_reason        TEXT,
  account_status              TEXT NOT NULL DEFAULT 'pending',
  account_mode                TEXT NOT NULL DEFAULT 'live',
  active_capital_usdt         REAL NOT NULL DEFAULT 0,
  volume_usdt                 REAL NOT NULL DEFAULT 0,
  profit_usdt                 REAL NOT NULL DEFAULT 0,
  total_earnings_usdt         REAL NOT NULL DEFAULT 0,
  current_month_earnings_usdt REAL NOT NULL DEFAULT 0,
  token_balance               REAL NOT NULL DEFAULT 0,
  wallet_address              TEXT,
  two_factor_enabled          INTEGER NOT NULL DEFAULT 0,
  callex_deposits_usdt        REAL NOT NULL DEFAULT 0,
  callex_copy_profit_usdt     REAL NOT NULL DEFAULT 0,
  callex_total_balance_usdt   REAL NOT NULL DEFAULT 0,
  callex_synced_at            TEXT,
  callex_registered           INTEGER NOT NULL DEFAULT 0,
  callex_cumulative_profit_usdt REAL NOT NULL DEFAULT 0,
  callex_week_profit_usdt       REAL NOT NULL DEFAULT 0,
  callex_prev_cumulative_usdt   REAL NOT NULL DEFAULT 0,
  callex_last_period_key        TEXT,
  -- Weekly Callex "سود هفته" tracking (independent of the monthly commission basis):
  -- ISO-week key of the last weekly sync and the delta since that sync.
  callex_week_key               TEXT,
  callex_weekly_profit_usdt     REAL NOT NULL DEFAULT 0,
  -- Callex sync boundary classification: 'ok' | 'initial' | 'carryover' | 'gap_review'.
  -- 'gap_review' means the observed cumulative delta spanned an unknown number of
  -- calendar months, so it was NOT silently attributed to the current month.
  callex_sync_status            TEXT,
  -- Cumulative delta held out of the current settlement period because of a
  -- 'gap_review' boundary. Requires an explicit admin decision to apply/dismiss.
  callex_pending_review_profit_usdt REAL NOT NULL DEFAULT 0,
  registration_date           TEXT,
  last_login                  TEXT,
  created_at                  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at                  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sponsor ON users (sponsor_id);
CREATE INDEX IF NOT EXISTS idx_placement ON users (placement_parent_id);
CREATE INDEX IF NOT EXISTS idx_level_number ON users (level_number);

CREATE TABLE IF NOT EXISTS user_credentials (
  user_id       TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT,
  role          TEXT NOT NULL DEFAULT 'user',
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS auth_sessions (
  token         TEXT PRIMARY KEY,
  refresh_token TEXT,
  user_id       TEXT NOT NULL,
  expires_at    TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_session_user ON auth_sessions (user_id);

CREATE TABLE IF NOT EXISTS pending_verifications (
  email      TEXT PRIMARY KEY,
  otp_hash   TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS user_rank_overrides (
  user_key   TEXT PRIMARY KEY,
  rank_id    TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS commission_levels (
  level_number INTEGER PRIMARY KEY,
  letter       TEXT NOT NULL UNIQUE,
  rate_percent REAL NOT NULL,
  tier_group   TEXT NOT NULL,
  requirement  TEXT
);

CREATE TABLE IF NOT EXISTS ranks (
  id                      TEXT PRIMARY KEY,
  name                    TEXT NOT NULL,
  farsi_name              TEXT,
  tier_order              INTEGER NOT NULL,
  badge_color             TEXT,
  unlocked_levels         INTEGER NOT NULL DEFAULT 3,
  commission_multiplier   REAL NOT NULL DEFAULT 1.0,
  leadership_pool_percent REAL NOT NULL DEFAULT 0.0,
  required_capital        REAL NOT NULL DEFAULT 50.0,
  required_direct_active  INTEGER NOT NULL DEFAULT 0,
  required_leg_rank_id    TEXT,
  required_leg_count      INTEGER NOT NULL DEFAULT 0,
  requires_approval       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS commission_ledger (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  beneficiary_id   TEXT NOT NULL,
  source_user_id   TEXT NOT NULL,
  source_type      TEXT NOT NULL,
  level_letter     TEXT,
  level_number     INTEGER,
  base_profit_usdt REAL NOT NULL DEFAULT 0,
  rate_percent     REAL NOT NULL DEFAULT 0,
  amount_usdt      REAL NOT NULL DEFAULT 0,
  period_key       TEXT,
  status           TEXT NOT NULL DEFAULT 'pending',
  -- 'engine' = produced by recalculateAllNetworkEarnings (safe to replace per
  -- period); 'manual' = imported/adjusted by hand (NEVER auto-deleted).
  origin           TEXT NOT NULL DEFAULT 'manual',
  tx_hash          TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_ledger_beneficiary ON commission_ledger (beneficiary_id, period_key);
CREATE INDEX IF NOT EXISTS idx_ledger_source ON commission_ledger (source_user_id);

CREATE TABLE IF NOT EXISTS withdrawals (
  id                      TEXT PRIMARY KEY,
  user_id                 TEXT NOT NULL,
  user_full_name          TEXT,
  username                TEXT,
  user_email              TEXT,
  wallet_address          TEXT NOT NULL,
  wallet_link             TEXT,
  network_type            TEXT,
  amount_usdt             REAL NOT NULL DEFAULT 0,
  submitted_at_persian    TEXT,
  submitted_at_iso        TEXT,
  status                  TEXT NOT NULL DEFAULT 'pending',
  rejection_reason        TEXT,
  reviewed_by_admin_email TEXT,
  reviewed_at_persian     TEXT,
  tx_hash                 TEXT,
  hidden_by_admin         INTEGER NOT NULL DEFAULT 0,
  hidden_at_iso           TEXT
);
CREATE INDEX IF NOT EXISTS idx_wd_user ON withdrawals (user_id);

CREATE TABLE IF NOT EXISTS payouts (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id        TEXT NOT NULL,
  payout_type    TEXT NOT NULL,
  period_key     TEXT,
  amount_usdt    REAL NOT NULL DEFAULT 0,
  wallet_address TEXT,
  tx_hash        TEXT,
  status         TEXT NOT NULL DEFAULT 'pending',
  processed_by   TEXT,
  note           TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_payout_user ON payouts (user_id, period_key);

CREATE TABLE IF NOT EXISTS kyc_applications (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL,
  user_email       TEXT,
  user_name        TEXT,
  first_name       TEXT,
  last_name        TEXT,
  date_of_birth    TEXT,
  country          TEXT,
  phone            TEXT,
  id_number        TEXT,
  status           TEXT NOT NULL DEFAULT 'pending',
  rejection_reason TEXT,
  submitted_at     TEXT,
  updated_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_kyc_user ON kyc_applications (user_id);

CREATE TABLE IF NOT EXISTS kyc_documents (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  application_id TEXT NOT NULL,
  doc_type       TEXT NOT NULL,
  file_name      TEXT,
  file_size      TEXT,
  file_path      TEXT
);
CREATE INDEX IF NOT EXISTS idx_doc_app ON kyc_documents (application_id);

CREATE TABLE IF NOT EXISTS kyc_audit_logs (
  id             TEXT PRIMARY KEY,
  application_id TEXT NOT NULL,
  ts             TEXT,
  action         TEXT NOT NULL,
  admin_email    TEXT,
  note           TEXT
);
CREATE INDEX IF NOT EXISTS idx_klog_app ON kyc_audit_logs (application_id);

CREATE TABLE IF NOT EXISTS admin_users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  password_salt TEXT,
  role          TEXT NOT NULL DEFAULT 'admin',
  permissions   TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id          TEXT PRIMARY KEY,
  ts          TEXT,
  admin_email TEXT,
  admin_role  TEXT,
  action      TEXT,
  target_type TEXT,
  target_id   TEXT,
  target_name TEXT,
  details     TEXT,
  ip_address  TEXT,
  status      TEXT DEFAULT 'success'
);

CREATE TABLE IF NOT EXISTS admin_activities (
  id          TEXT PRIMARY KEY,
  type        TEXT,
  title       TEXT,
  description TEXT,
  ts          TEXT,
  user_ref    TEXT,
  user_id     TEXT,
  admin_email TEXT,
  badge_color TEXT
);

CREATE TABLE IF NOT EXISTS support_tickets (
  id             TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL,
  user_email     TEXT,
  user_full_name TEXT,
  category       TEXT,
  description    TEXT,
  image_url      TEXT,
  status         TEXT NOT NULL DEFAULT 'pending',
  rating_points  INTEGER,
  created_at     TEXT,
  updated_at     TEXT
);
CREATE INDEX IF NOT EXISTS idx_ticket_user ON support_tickets (user_id);

CREATE TABLE IF NOT EXISTS ticket_messages (
  id          TEXT PRIMARY KEY,
  ticket_id   TEXT NOT NULL,
  sender      TEXT NOT NULL,
  sender_name TEXT,
  message     TEXT,
  created_at  TEXT
);
CREATE INDEX IF NOT EXISTS idx_msg_ticket ON ticket_messages (ticket_id);

CREATE TABLE IF NOT EXISTS deleted_users (
  user_key   TEXT PRIMARY KEY,
  deleted_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS exchange_sync_log (
  id                     INTEGER PRIMARY KEY AUTOINCREMENT,
  email                  TEXT NOT NULL,
  registered             INTEGER NOT NULL DEFAULT 0,
  total_deposits         REAL NOT NULL DEFAULT 0,
  total_copytrade_profit REAL NOT NULL DEFAULT 0,
  total_balance          REAL NOT NULL DEFAULT 0,
  period_key             TEXT,
  status                 TEXT DEFAULT 'success',
  synced_at              TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sync_email ON exchange_sync_log (email, synced_at);

CREATE TABLE IF NOT EXISTS platform_settings (
  setting_key   TEXT PRIMARY KEY,
  setting_value TEXT,
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS documents (
  doc_key    TEXT PRIMARY KEY,
  doc_value  TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token       TEXT PRIMARY KEY,
  admin_id    TEXT NOT NULL,
  admin_email TEXT,
  expires_at  TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_admin_session ON admin_sessions (admin_id);
