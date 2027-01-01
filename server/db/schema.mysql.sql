-- ============================================================
-- Tgex Copy Trading Platform - Canonical MySQL / MariaDB Schema
-- Import this file directly into phpMyAdmin on cPanel.
-- Same tables/columns as server/db/schema.sqlite.sql.
-- ============================================================
SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

CREATE TABLE IF NOT EXISTS users (
  id                          VARCHAR(32)  NOT NULL PRIMARY KEY,
  full_name                   VARCHAR(100) NOT NULL DEFAULT '',
  username                    VARCHAR(50)  NOT NULL UNIQUE,
  email                       VARCHAR(100) NOT NULL UNIQUE,
  phone                       VARCHAR(20)  DEFAULT NULL,
  country                     VARCHAR(50)  DEFAULT NULL,
  role                        ENUM('user','leader','admin') NOT NULL DEFAULT 'user',
  is_verified                 TINYINT(1)   NOT NULL DEFAULT 0,
  referral_code               VARCHAR(32)  DEFAULT NULL,
  sponsor_id                  VARCHAR(32)  DEFAULT NULL,
  sponsor_name                VARCHAR(100) DEFAULT NULL,
  placement_parent_id         VARCHAR(32)  DEFAULT NULL,
  placement_name              VARCHAR(100) DEFAULT NULL,
  placement_side              ENUM('left','center','right') DEFAULT NULL,
  -- Positioning system: placement_status 'PENDING_PLACEMENT' | 'ACTIVE';
  -- placement_offset = weighted edge length to placement_parent_id (>= 1);
  -- placement_depth = canonical numeric global depth (INT: may exceed 20 / 127).
  placement_status            VARCHAR(24)  NOT NULL DEFAULT 'ACTIVE',
  placement_offset            INT          NOT NULL DEFAULT 1,
  placement_depth             INT          DEFAULT NULL,
  placed_by                   VARCHAR(32)  DEFAULT NULL,
  placed_at                   DATETIME     DEFAULT NULL,
  rank_name                   VARCHAR(80)  DEFAULT 'Starter',
  level                       VARCHAR(50)  DEFAULT NULL,
  level_letter                CHAR(1)      DEFAULT NULL,
  level_number                INT          NOT NULL DEFAULT 0,
  -- Global Position: absolute seat in the WHOLE TGEX Hybrid System (A -> Z, no
  -- 20-layer cap). Independent of Local Network Level (relative 1..20 depth in a
  -- member's own downline, which is what drives commission).
  global_position             VARCHAR(8)   DEFAULT NULL,
  kyc_status                  ENUM('not_submitted','pending','approved','rejected') NOT NULL DEFAULT 'not_submitted',
  kyc_rejection_reason        VARCHAR(255) DEFAULT NULL,
  account_status              ENUM('active','suspended','pending') NOT NULL DEFAULT 'pending',
  account_mode                ENUM('live','test') NOT NULL DEFAULT 'live',
  active_capital_usdt         DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  volume_usdt                 DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  profit_usdt                 DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  total_earnings_usdt         DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  current_month_earnings_usdt DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  token_balance               DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  wallet_address              VARCHAR(64)  DEFAULT NULL,
  two_factor_enabled          TINYINT(1)   NOT NULL DEFAULT 0,
  callex_deposits_usdt        DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  callex_copy_profit_usdt     DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  callex_total_balance_usdt   DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  callex_synced_at            DATETIME     DEFAULT NULL,
  callex_registered           TINYINT(1)   NOT NULL DEFAULT 0,
  callex_cumulative_profit_usdt DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  callex_week_profit_usdt       DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  callex_prev_cumulative_usdt   DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  callex_last_period_key        VARCHAR(16)   DEFAULT NULL,
  -- Weekly Callex "سود هفته" tracking (independent of the monthly commission basis).
  callex_week_key               VARCHAR(16)   DEFAULT NULL,
  callex_weekly_profit_usdt     DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  -- Cumulative weekly profit (week 1 + week 2 + ...), updated by admin Callex sync only.
  callex_weekly_total_profit_usdt DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  -- Callex sync boundary classification: 'ok' | 'initial' | 'carryover' | 'gap_review'.
  callex_sync_status            VARCHAR(24)   DEFAULT NULL,
  -- Cumulative delta held out of the current settlement period on a 'gap_review'.
  callex_pending_review_profit_usdt DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  registration_date           DATETIME     DEFAULT NULL,
  last_login                  DATETIME     DEFAULT NULL,
  created_at                  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at                  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_sponsor (sponsor_id),
  KEY idx_placement (placement_parent_id),
  KEY idx_level_number (level_number),
  KEY idx_placement_status (placement_status, sponsor_id),
  KEY idx_placement_depth (placement_depth)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_credentials (
  user_id       VARCHAR(32)  NOT NULL PRIMARY KEY,
  email         VARCHAR(100) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  password_salt VARCHAR(64)  DEFAULT NULL,
  role          ENUM('user','leader','admin') NOT NULL DEFAULT 'user',
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS auth_sessions (
  token         VARCHAR(128) NOT NULL PRIMARY KEY,
  refresh_token VARCHAR(128) DEFAULT NULL,
  user_id       VARCHAR(32)  NOT NULL,
  expires_at    DATETIME     DEFAULT NULL,
  created_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_session_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS pending_verifications (
  email      VARCHAR(100) NOT NULL PRIMARY KEY,
  otp_hash   VARCHAR(255) NOT NULL,
  expires_at DATETIME     NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS user_rank_overrides (
  user_key   VARCHAR(100) NOT NULL PRIMARY KEY,
  rank_id    VARCHAR(50)  NOT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS commission_levels (
  level_number TINYINT      NOT NULL PRIMARY KEY,
  letter       CHAR(1)      NOT NULL UNIQUE,
  rate_percent DECIMAL(6,3) NOT NULL,
  tier_group   VARCHAR(60)  NOT NULL,
  requirement  VARCHAR(160) DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ranks (
  id                      VARCHAR(50) NOT NULL PRIMARY KEY,
  name                    VARCHAR(50) NOT NULL,
  farsi_name              VARCHAR(80) DEFAULT NULL,
  tier_order              TINYINT     NOT NULL,
  badge_color             VARCHAR(16) DEFAULT NULL,
  unlocked_levels         TINYINT     NOT NULL DEFAULT 3,
  commission_multiplier   DECIMAL(6,3) NOT NULL DEFAULT 1.000,
  leadership_pool_percent DECIMAL(6,3) NOT NULL DEFAULT 0.000,
  required_capital        DECIMAL(14,2) NOT NULL DEFAULT 50.00,
  required_direct_active  TINYINT     NOT NULL DEFAULT 0,
  required_leg_rank_id    VARCHAR(50) DEFAULT NULL,
  required_leg_count      TINYINT     NOT NULL DEFAULT 0,
  requires_approval       TINYINT(1)  NOT NULL DEFAULT 0,
  badge                   VARCHAR(16)  DEFAULT NULL,
  badge_bg                VARCHAR(120) DEFAULT NULL,
  description             TEXT         DEFAULT NULL,
  required_team_aum       DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  max_leg_volume_percent  DECIMAL(6,2)  NOT NULL DEFAULT 100.00,
  required_leg_rank_name  VARCHAR(80)   DEFAULT NULL,
  required_leg_rank_order INT           NOT NULL DEFAULT 0,
  unlocked_matrix_levels  VARCHAR(255)  DEFAULT NULL,
  leadership_pool_points  INT           NOT NULL DEFAULT 0
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS commission_ledger (
  id               BIGINT AUTO_INCREMENT PRIMARY KEY,
  beneficiary_id   VARCHAR(32) NOT NULL,
  source_user_id   VARCHAR(32) NOT NULL,
  source_type      ENUM('direct_referral','level_commission','leadership_pool','copy_trading_performance','fast_start_bonus') NOT NULL,
  level_letter     CHAR(1)     DEFAULT NULL,
  level_number     INT         DEFAULT NULL,
  base_profit_usdt DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  rate_percent     DECIMAL(6,3) NOT NULL DEFAULT 0.000,
  amount_usdt      DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  period_key       VARCHAR(16) DEFAULT NULL,
  status           ENUM('pending','paid','processing','cancelled') NOT NULL DEFAULT 'pending',
  origin           VARCHAR(16) NOT NULL DEFAULT 'manual',
  idempotency_key  VARCHAR(191) DEFAULT NULL,
  basis            VARCHAR(16) DEFAULT NULL,
  placement_depth  INT         DEFAULT NULL,
  tx_hash          VARCHAR(128) DEFAULT NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_ledger_beneficiary (beneficiary_id, period_key),
  KEY idx_ledger_source (source_user_id),
  UNIQUE KEY uq_ledger_idempotency (idempotency_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS withdrawals (
  id                       VARCHAR(32) NOT NULL PRIMARY KEY,
  user_id                  VARCHAR(32) NOT NULL,
  user_full_name           VARCHAR(100) DEFAULT NULL,
  username                 VARCHAR(50)  DEFAULT NULL,
  user_email               VARCHAR(100) DEFAULT NULL,
  wallet_address           VARCHAR(64)  NOT NULL,
  wallet_link              VARCHAR(255) DEFAULT NULL,
  network_type             VARCHAR(16)  DEFAULT NULL,
  amount_usdt              DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  submitted_at_persian     VARCHAR(64)  DEFAULT NULL,
  submitted_at_iso         DATETIME     DEFAULT NULL,
  status                   ENUM('pending','approved','rejected') NOT NULL DEFAULT 'pending',
  rejection_reason         VARCHAR(255) DEFAULT NULL,
  reviewed_by_admin_email  VARCHAR(100) DEFAULT NULL,
  reviewed_at_persian      VARCHAR(64)  DEFAULT NULL,
  tx_hash                  VARCHAR(128) DEFAULT NULL,
  hidden_by_admin          TINYINT(1)   NOT NULL DEFAULT 0,
  hidden_at_iso            DATETIME     DEFAULT NULL,
  KEY idx_wd_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS payouts (
  id             BIGINT AUTO_INCREMENT PRIMARY KEY,
  user_id        VARCHAR(32) NOT NULL,
  payout_type    ENUM('commission','withdrawal','leadership_pool','adjustment') NOT NULL,
  period_key     VARCHAR(16) DEFAULT NULL,
  amount_usdt    DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  wallet_address VARCHAR(64) DEFAULT NULL,
  tx_hash        VARCHAR(128) DEFAULT NULL,
  status         ENUM('pending','paid','failed') NOT NULL DEFAULT 'pending',
  processed_by   VARCHAR(100) DEFAULT NULL,
  note           VARCHAR(255) DEFAULT NULL,
  created_at     DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_payout_user (user_id, period_key)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kyc_applications (
  id               VARCHAR(32) NOT NULL PRIMARY KEY,
  user_id          VARCHAR(32) NOT NULL,
  user_email       VARCHAR(100) DEFAULT NULL,
  user_name        VARCHAR(100) DEFAULT NULL,
  first_name       VARCHAR(60) DEFAULT NULL,
  last_name        VARCHAR(60) DEFAULT NULL,
  date_of_birth    VARCHAR(20) DEFAULT NULL,
  country          VARCHAR(50) DEFAULT NULL,
  phone            VARCHAR(20) DEFAULT NULL,
  id_number        VARCHAR(40) DEFAULT NULL,
  status           ENUM('not_submitted','pending','approved','rejected') NOT NULL DEFAULT 'pending',
  rejection_reason VARCHAR(255) DEFAULT NULL,
  submitted_at     DATETIME DEFAULT NULL,
  updated_at       DATETIME DEFAULT NULL,
  KEY idx_kyc_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kyc_documents (
  id             BIGINT AUTO_INCREMENT PRIMARY KEY,
  application_id VARCHAR(32) NOT NULL,
  doc_type       ENUM('id_front','id_back','selfie','additional') NOT NULL,
  file_name      VARCHAR(160) DEFAULT NULL,
  file_size      VARCHAR(20)  DEFAULT NULL,
  file_path      VARCHAR(255) DEFAULT NULL,
  KEY idx_doc_app (application_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS kyc_audit_logs (
  id             VARCHAR(32) NOT NULL PRIMARY KEY,
  application_id VARCHAR(32) NOT NULL,
  ts             DATETIME    DEFAULT NULL,
  action         ENUM('SUBMITTED','IN_REVIEW','APPROVED','REJECTED','DOCS_REQUESTED') NOT NULL,
  admin_email    VARCHAR(100) DEFAULT NULL,
  note           VARCHAR(255) DEFAULT NULL,
  KEY idx_klog_app (application_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_users (
  id               VARCHAR(32) NOT NULL PRIMARY KEY,
  email            VARCHAR(100) NOT NULL UNIQUE,
  password_hash    VARCHAR(255) NOT NULL,
  password_salt    VARCHAR(64)  DEFAULT NULL,
  role             VARCHAR(40)  NOT NULL DEFAULT 'admin',
  permissions      JSON         DEFAULT NULL,
  full_name        VARCHAR(120) DEFAULT NULL,
  username         VARCHAR(80)  DEFAULT NULL,
  role_title       VARCHAR(120) DEFAULT NULL,
  status           VARCHAR(20)  NOT NULL DEFAULT 'active',
  avatar           VARCHAR(16)  DEFAULT NULL,
  allowed_tabs     JSON         DEFAULT NULL,
  permission_level VARCHAR(20)  DEFAULT NULL,
  last_login       DATETIME     DEFAULT NULL,
  created_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at       DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id          VARCHAR(32) NOT NULL PRIMARY KEY,
  ts          DATETIME    DEFAULT NULL,
  admin_email VARCHAR(100) DEFAULT NULL,
  admin_role  VARCHAR(40)  DEFAULT NULL,
  action      VARCHAR(80)  DEFAULT NULL,
  target_type VARCHAR(30)  DEFAULT NULL,
  target_id   VARCHAR(64)  DEFAULT NULL,
  target_name VARCHAR(120) DEFAULT NULL,
  details     TEXT         DEFAULT NULL,
  ip_address  VARCHAR(45)  DEFAULT NULL,
  status      ENUM('success','failed','warning') DEFAULT 'success'
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_activities (
  id          VARCHAR(32) NOT NULL PRIMARY KEY,
  type        VARCHAR(40)  DEFAULT NULL,
  title       VARCHAR(120) DEFAULT NULL,
  description TEXT         DEFAULT NULL,
  ts          DATETIME     DEFAULT NULL,
  user_ref    VARCHAR(120) DEFAULT NULL,
  user_id     VARCHAR(32)  DEFAULT NULL,
  admin_email VARCHAR(100) DEFAULT NULL,
  badge_color VARCHAR(16)  DEFAULT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS support_tickets (
  id             VARCHAR(32) NOT NULL PRIMARY KEY,
  user_id        VARCHAR(32) NOT NULL,
  user_email     VARCHAR(100) DEFAULT NULL,
  user_full_name VARCHAR(100) DEFAULT NULL,
  category       VARCHAR(60)  DEFAULT NULL,
  description    TEXT         DEFAULT NULL,
  image_url      LONGTEXT,
  status         ENUM('pending','read_and_answered','ended') NOT NULL DEFAULT 'pending',
  rating_points  TINYINT      DEFAULT NULL,
  created_at     DATETIME     DEFAULT NULL,
  updated_at     DATETIME     DEFAULT NULL,
  KEY idx_ticket_user (user_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS ticket_messages (
  id          VARCHAR(64) NOT NULL PRIMARY KEY,
  ticket_id   VARCHAR(32) NOT NULL,
  sender      ENUM('user','admin') NOT NULL,
  sender_name VARCHAR(100) DEFAULT NULL,
  message     TEXT,
  created_at  DATETIME DEFAULT NULL,
  KEY idx_msg_ticket (ticket_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS deleted_users (
  user_key   VARCHAR(100) NOT NULL PRIMARY KEY,
  deleted_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS exchange_sync_log (
  id                     BIGINT AUTO_INCREMENT PRIMARY KEY,
  email                  VARCHAR(100) NOT NULL,
  registered             TINYINT(1) NOT NULL DEFAULT 0,
  total_deposits         DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  total_copytrade_profit DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  total_balance          DECIMAL(14,2) NOT NULL DEFAULT 0.00,
  period_key             VARCHAR(16) DEFAULT NULL,
  status                 VARCHAR(20) DEFAULT 'success',
  synced_at              DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_sync_email (email, synced_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS platform_settings (
  setting_key   VARCHAR(60) NOT NULL PRIMARY KEY,
  setting_value TEXT,
  updated_at    DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Generic JSON document store for content-style datasets (CMS, SEO, Blog,
-- and the former localStorage key/value registries).
CREATE TABLE IF NOT EXISTS documents (
  doc_key    VARCHAR(191) NOT NULL PRIMARY KEY,
  doc_value  LONGTEXT,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS admin_sessions (
  token       VARCHAR(128) NOT NULL PRIMARY KEY,
  admin_id    VARCHAR(64)  NOT NULL,
  admin_email VARCHAR(100) DEFAULT NULL,
  expires_at  DATETIME     DEFAULT NULL,
  created_at  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_admin_session (admin_id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- آموزش‌ها (Education center): rank-gated videos & PDF files.
-- `rank_ids` stores a JSON array of contractual rank ids (e.g. ["rank_starter"])
-- or ["global"] to make the item visible to every rank.
CREATE TABLE IF NOT EXISTS education_content (
  id          VARCHAR(64)  NOT NULL PRIMARY KEY,
  title       VARCHAR(255) NOT NULL,
  description TEXT,
  title_en    VARCHAR(255) DEFAULT NULL,
  description_en TEXT,
  cover_image TEXT,
  type        ENUM('video','pdf') NOT NULL,
  source      ENUM('upload','link') NOT NULL DEFAULT 'link',
  url         TEXT NOT NULL,
  rank_ids    TEXT NOT NULL,
  sort_order  INT NOT NULL DEFAULT 0,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_education_type (type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET FOREIGN_KEY_CHECKS = 1;

-- ============================================================
-- Positioning system (Global & Local Positioning) — MySQL mirror.
-- SQLite is the active runtime driver; this file is kept structurally in sync.
-- ============================================================

CREATE TABLE IF NOT EXISTS placement_history (
  id                 VARCHAR(64)  NOT NULL PRIMARY KEY,
  user_id            VARCHAR(32)  NOT NULL,
  action             VARCHAR(24)  NOT NULL,
  sponsor_id         VARCHAR(32)  DEFAULT NULL,
  previous_parent_id VARCHAR(32)  DEFAULT NULL,
  new_parent_id      VARCHAR(32)  DEFAULT NULL,
  previous_depth     INT          DEFAULT NULL,
  new_depth          INT          DEFAULT NULL,
  placement_offset   INT          DEFAULT NULL,
  local_level        INT          DEFAULT NULL,
  actor_id           VARCHAR(100) NOT NULL,
  actor_role         VARCHAR(16)  NOT NULL,
  reason             VARCHAR(255) DEFAULT NULL,
  request_id         VARCHAR(128) DEFAULT NULL,
  created_at         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_ph_request (request_id),
  KEY idx_ph_user (user_id, created_at),
  KEY idx_ph_actor (actor_id, created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS positioning_rules (
  id                    VARCHAR(64) NOT NULL PRIMARY KEY,
  rank_id               VARCHAR(32) DEFAULT NULL,
  color_key             VARCHAR(32) DEFAULT NULL,
  max_placement_depth   INT         NOT NULL,
  max_global_depth      INT         DEFAULT NULL,
  max_direct_placements INT         DEFAULT NULL,
  is_active             TINYINT(1)  NOT NULL DEFAULT 1,
  updated_by            VARCHAR(100) DEFAULT NULL,
  updated_at            DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  KEY idx_pr_rank (rank_id, is_active),
  KEY idx_pr_color (color_key, is_active)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS placement_closure (
  ancestor_id   VARCHAR(32) NOT NULL,
  descendant_id VARCHAR(32) NOT NULL,
  depth         INT         NOT NULL,
  PRIMARY KEY (ancestor_id, descendant_id),
  KEY idx_pc_descendant (descendant_id, depth)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS placement_requests (
  request_id     VARCHAR(128) NOT NULL PRIMARY KEY,
  actor_id       VARCHAR(100) NOT NULL,
  target_user_id VARCHAR(32)  NOT NULL,
  action         VARCHAR(24)  NOT NULL,
  status         VARCHAR(16)  NOT NULL,
  http_status    INT          DEFAULT NULL,
  response_json  TEXT         DEFAULT NULL,
  created_at     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS commission_periods (
  period_key   VARCHAR(16) NOT NULL PRIMARY KEY,
  status       VARCHAR(16) NOT NULL DEFAULT 'open',
  finalized_at DATETIME    DEFAULT NULL,
  finalized_by VARCHAR(100) DEFAULT NULL,
  note         VARCHAR(255) DEFAULT NULL,
  updated_at   DATETIME    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;


CREATE TABLE IF NOT EXISTS blog_engagement (
  slug       VARCHAR(140) NOT NULL,
  visitor_id VARCHAR(80)  NOT NULL,
  kind       ENUM('view','like') NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (slug, visitor_id, kind),
  KEY idx_blog_engagement_slug (slug, kind)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
