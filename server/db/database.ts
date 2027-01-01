// ============================================================
// Server-side database bootstrap.
// - Local default: SQLite at data/tgex.sqlite (override with DB_FILE env)
//   and server/db/schema.sqlite.sql.
// - Hostinger/production MySQL: set DB_CLIENT=mysql plus DB_HOST, DB_PORT,
//   DB_NAME (or DB_DATABASE), DB_USER (or DB_USERNAME), DB_PASSWORD; the same
//   logical schema is applied from server/db/schema.mysql.sql.
// ============================================================
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createSqliteDatabase, type SqlDatabase } from './sqliteDriver';
import { createMysqlDatabase, resolveMysqlConfigFromEnv } from './mysqlDriver';
import { LEVEL_COMMISSION_RATES, SEED_REAL_USERS, SEED_WITHDRAWAL_REQUESTS } from '../../src/services/db/databaseService';
import {
  computePlacementDepths,
  getPlacementAncestors,
  validatePlacementTree,
  matrixPolicyToSettings,
  DEFAULT_PLATFORM_MATRIX_POLICY
} from '../../src/services/db/positioning';
import { accessibleLayerCountForRank } from '../../src/services/db/commissionEngine';
import type { DbUser, RankRow } from './types';

let _db: SqlDatabase | null = null;

const DB_DIR = path.join(process.cwd(), 'data');
const DB_FILE = process.env.DB_FILE || path.join(DB_DIR, 'tgex.sqlite');
const DB_URL = String(process.env.DATABASE_URL || process.env.MYSQL_URL || process.env.DB_URL || '').trim();
const DB_CLIENT = String(process.env.DB_CLIENT || (DB_URL ? 'mysql' : 'sqlite')).trim().toLowerCase();

export function getDatabaseEngine(): 'mysql' | 'sqlite' {
  return DB_CLIENT === 'mysql' || DB_CLIENT === 'mariadb' ? 'mysql' : 'sqlite';
}

function resolveSchemaPath(filename = 'schema.sqlite.sql'): string {
  const candidates: string[] = [];
  if (process.env.DB_SCHEMA) candidates.push(process.env.DB_SCHEMA);
  // Dev (tsx) and Hostinger/cPanel runtime both start from the project root.
  candidates.push(path.join(process.cwd(), 'server', 'db', filename));
  // Bundled production layout (dist/server.cjs + copied schema).
  candidates.push(path.join(process.cwd(), 'dist', 'db', filename));
  // Bundled/compiled module-relative locations. `typeof` guards against the
  // ESM ReferenceError since __dirname only exists in CommonJS.
  if (typeof __dirname === 'string' && __dirname) {
    candidates.push(path.join(__dirname, filename));
    candidates.push(path.join(__dirname, 'db', filename));
  }
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  throw new Error(`${filename} not found. Expected at server/db/${filename}`);
}

function getMysqlDb(): SqlDatabase {
  const db = createMysqlDatabase(resolveMysqlConfigFromEnv());
  const schema = fs.readFileSync(resolveSchemaPath('schema.mysql.sql'), 'utf8');
  db.exec(schema);
  // Existing MySQL databases may predate newer columns; keep the same
  // forward-only additions as the SQLite path without SQLite-only PRAGMA SQL.
  try {
    ensureMysqlColumns(db);
  } catch {
    // Fresh database created by schema.mysql.sql already has every column.
  }
  try {
    backfillPlacementData(db);
  } catch (e) {
    console.warn('[db] placement backfill skipped:', e);
  }
  migrateLegacyCredentials(db);
  return db;
}

function columnNames(db: SqlDatabase, table: string): Set<string> {
  try {
    const rows = db.prepare(`PRAGMA table_info(${table})`).all() as Array<{ name?: string; COLUMN_NAME?: string }>;
    return new Set(rows.map(r => String(r.name ?? r.COLUMN_NAME ?? '')).filter(Boolean));
  } catch {
    return new Set();
  }
}

function ensureMysqlColumns(db: SqlDatabase): void {
  const additions: Array<{ table: string; columns: Array<[string, string]> }> = [
    {
      table: 'users',
      columns: [
        ['callex_cumulative_profit_usdt', 'DECIMAL(14,2) NOT NULL DEFAULT 0.00'],
        ['callex_week_profit_usdt', 'DECIMAL(14,2) NOT NULL DEFAULT 0.00'],
        ['callex_prev_cumulative_usdt', 'DECIMAL(14,2) NOT NULL DEFAULT 0.00'],
        ['callex_last_period_key', 'VARCHAR(16) DEFAULT NULL'],
        ['callex_week_key', 'VARCHAR(16) DEFAULT NULL'],
        ['callex_weekly_profit_usdt', 'DECIMAL(14,2) NOT NULL DEFAULT 0.00'],
        ['callex_weekly_total_profit_usdt', 'DECIMAL(14,2) NOT NULL DEFAULT 0.00'],
        ['callex_sync_status', 'VARCHAR(24) DEFAULT NULL'],
        ['callex_pending_review_profit_usdt', 'DECIMAL(14,2) NOT NULL DEFAULT 0.00'],
        ['global_position', 'VARCHAR(8) DEFAULT NULL'],
        ['placement_status', "VARCHAR(24) NOT NULL DEFAULT 'ACTIVE'"],
        ['placement_offset', 'INT NOT NULL DEFAULT 1'],
        ['placement_depth', 'INT DEFAULT NULL'],
        ['placed_by', 'VARCHAR(32) DEFAULT NULL'],
        ['placed_at', 'DATETIME DEFAULT NULL']
      ]
    },
    {
      table: 'admin_users',
      columns: [
        ['full_name', 'VARCHAR(120) DEFAULT NULL'],
        ['username', 'VARCHAR(80) DEFAULT NULL'],
        ['role_title', 'VARCHAR(120) DEFAULT NULL'],
        ['status', "VARCHAR(20) NOT NULL DEFAULT 'active'"],
        ['avatar', 'VARCHAR(16) DEFAULT NULL'],
        ['allowed_tabs', 'JSON DEFAULT NULL'],
        ['permission_level', 'VARCHAR(20) DEFAULT NULL'],
        ['last_login', 'DATETIME DEFAULT NULL'],
        ['updated_at', 'DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP']
      ]
    },
    {
      table: 'ranks',
      columns: [
        ['badge', 'VARCHAR(16) DEFAULT NULL'],
        ['badge_bg', 'VARCHAR(120) DEFAULT NULL'],
        ['description', 'TEXT DEFAULT NULL'],
        ['required_team_aum', 'DECIMAL(14,2) NOT NULL DEFAULT 0.00'],
        ['max_leg_volume_percent', 'DECIMAL(6,2) NOT NULL DEFAULT 100.00'],
        ['required_leg_rank_name', 'VARCHAR(80) DEFAULT NULL'],
        ['required_leg_rank_order', 'INT NOT NULL DEFAULT 0'],
        ['unlocked_matrix_levels', 'VARCHAR(255) DEFAULT NULL'],
        ['leadership_pool_points', 'INT NOT NULL DEFAULT 0']
      ]
    },
    {
      table: 'education_content',
      columns: [
        ['title_en', 'VARCHAR(255) DEFAULT NULL'],
        ['description_en', 'TEXT DEFAULT NULL'],
        ['cover_image', 'TEXT DEFAULT NULL']
      ]
    },
    {
      table: 'commission_ledger',
      columns: [
        ['origin', "VARCHAR(16) NOT NULL DEFAULT 'manual'"],
        ['idempotency_key', 'VARCHAR(191) DEFAULT NULL'],
        ['basis', 'VARCHAR(16) DEFAULT NULL'],
        ['placement_depth', 'INT DEFAULT NULL']
      ]
    }
  ];
  for (const group of additions) {
    const existing = columnNames(db, group.table);
    if (existing.size === 0) continue;
    for (const [name, def] of group.columns) {
      if (!existing.has(name)) {
        db.exec(`ALTER TABLE ${group.table} ADD COLUMN ${name} ${def}`);
      }
    }
  }
  // Existing members predate the cumulative weekly column: seed it from their
  // already-synced cumulative copy-trading profit so prior weeks are preserved.
  try {
    db.exec(
      'UPDATE users SET callex_weekly_total_profit_usdt = callex_copy_profit_usdt ' +
      'WHERE callex_weekly_total_profit_usdt = 0 AND callex_copy_profit_usdt > 0'
    );
  } catch {
    // Column/table may not exist on a fresh or partial schema.
  }
}

export function getDb(): SqlDatabase {
  if (_db) return _db;
  if (DB_CLIENT === 'mysql' || DB_CLIENT === 'mariadb') {
    const db = getMysqlDb();
    _db = db;
    return db;
  }
  fs.mkdirSync(DB_DIR, { recursive: true });
  const db = createSqliteDatabase(DB_FILE);
  const schema = fs.readFileSync(resolveSchemaPath('schema.sqlite.sql'), 'utf8');
  // Existing databases created by an older schema: add the new columns BEFORE
  // the schema batch runs its `CREATE INDEX ... ON users(new_column)` statements.
  try {
    ensureNewColumns(db);
  } catch {
    // fresh database — nothing to alter yet
  }
  db.exec(schema);
  migrateSchema(db);
  migrateLegacyCredentials(db);
  _db = db;
  return db;
}

/**
 * Phase 2 — one-time, idempotent, non-destructive credential migration.
 * Upgrades plaintext passwords from `documents['user_credentials']` into scrypt
 * hashes in `user_credentials`, then deletes the legacy document ONLY after all
 * entries have been processed. Plaintext passwords are never logged or returned.
 */
export function migrateLegacyCredentials(db: SqlDatabase): { migrated: number; skipped: number; deleted: boolean } {
  let legacy: any;
  try {
    const row = db.prepare('SELECT doc_value FROM documents WHERE doc_key = ?').get('user_credentials') as any;
    if (!row || !row.doc_value) return { migrated: 0, skipped: 0, deleted: false };
    legacy = JSON.parse(row.doc_value);
  } catch {
    return { migrated: 0, skipped: 0, deleted: false };
  }
  if (!legacy || typeof legacy !== 'object' || Array.isArray(legacy)) {
    db.prepare('DELETE FROM documents WHERE doc_key = ?').run('user_credentials');
    return { migrated: 0, skipped: 0, deleted: true };
  }
  const hashPasswordLocal = (password: string): string => {
    const salt = crypto.randomBytes(16).toString('hex');
    const derived = crypto.scryptSync(password, salt, 64);
    return `${salt}:${derived.toString('hex')}`;
  };
  let migrated = 0;
  let skipped = 0;
  const tx = db.transaction(() => {
    for (const [email, password] of Object.entries(legacy as Record<string, unknown>)) {
      if (typeof password !== 'string' || !password) {
        skipped++;
        continue;
      }
      const cleanEmail = email.trim().toLowerCase();
      const user = db.prepare('SELECT id, email, role FROM users WHERE lower(email) = lower(?) LIMIT 1').get(cleanEmail) as any;
      if (!user) {
        // Never create an orphan credential for an email with no user row.
        skipped++;
        continue;
      }
      const existing = db.prepare('SELECT password_hash FROM user_credentials WHERE user_id = ?').get(user.id) as any;
      if (existing) {
        // Never overwrite an existing scrypt credential from a legacy plaintext
        // document: an already-migrated account stays authoritative.
        skipped++;
        continue;
      }
      const stored = hashPasswordLocal(password);
      const now = new Date().toISOString();
      db.prepare(
        `INSERT INTO user_credentials (user_id, email, password_hash, password_salt, role, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           email=excluded.email, password_hash=excluded.password_hash, password_salt=excluded.password_salt,
           role=excluded.role, updated_at=excluded.updated_at`
      ).run(user.id, cleanEmail, stored, stored.split(':')[0], user.role === 'admin' ? 'admin' : 'user', now, now);
      migrated++;
    }
    db.prepare('DELETE FROM documents WHERE doc_key = ?').run('user_credentials');
  });
  tx();
  return { migrated, skipped, deleted: true };
}

/** Adds columns introduced after the original schema to an EXISTING database (idempotent). */
function ensureNewColumns(db: SqlDatabase): void {
  try {
    const cols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
    if (cols.length === 0) return; // table does not exist yet
    const existing = new Set(cols.map(c => c.name));
    const additions: Array<[string, string]> = [
      ['callex_cumulative_profit_usdt', 'REAL NOT NULL DEFAULT 0'],
      ['callex_week_profit_usdt', 'REAL NOT NULL DEFAULT 0'],
      ['callex_prev_cumulative_usdt', 'REAL NOT NULL DEFAULT 0'],
      ['callex_last_period_key', 'TEXT'],
      ['callex_week_key', 'TEXT'],
      ['callex_weekly_profit_usdt', 'REAL NOT NULL DEFAULT 0'],
      ['callex_weekly_total_profit_usdt', 'REAL NOT NULL DEFAULT 0'],
      ['callex_sync_status', 'TEXT'],
      ['callex_pending_review_profit_usdt', 'REAL NOT NULL DEFAULT 0'],
      ['global_position', 'TEXT'],
      ['placement_status', "TEXT NOT NULL DEFAULT 'ACTIVE'"],
      ['placement_offset', 'INTEGER NOT NULL DEFAULT 1'],
      ['placement_depth', 'INTEGER'],
      ['placed_by', 'TEXT'],
      ['placed_at', 'TEXT']
    ];
    for (const [name, def] of additions) {
      if (!existing.has(name)) {
        db.exec(`ALTER TABLE users ADD COLUMN ${name} ${def}`);
      }
    }
    // Existing members predate the cumulative weekly column: seed it from their
    // already-synced cumulative copy-trading profit so prior weeks are preserved.
    try {
      db.prepare(
        'UPDATE users SET callex_weekly_total_profit_usdt = callex_copy_profit_usdt ' +
        'WHERE callex_weekly_total_profit_usdt = 0 AND callex_copy_profit_usdt > 0'
      ).run();
    } catch {
      // Column/table may not exist on a fresh or partial schema.
    }
  } catch {
    // Fresh database: schema exec already created the table with all columns.
  }

  // admin_users: profile / status / permission columns added for the admin
  // accounts registry (existing databases created before these columns).
  try {
    const adminCols = db.prepare('PRAGMA table_info(admin_users)').all() as Array<{ name: string }>;
    if (adminCols.length > 0) {
      const existingAdmin = new Set(adminCols.map(c => c.name));
      const adminAdditions: Array<[string, string]> = [
        ['full_name', 'TEXT'],
        ['username', 'TEXT'],
        ['role_title', 'TEXT'],
        ['status', "TEXT NOT NULL DEFAULT 'active'"],
        ['avatar', 'TEXT'],
        ['allowed_tabs', 'TEXT'],
        ['permission_level', 'TEXT'],
        ['last_login', 'TEXT'],
        ['updated_at', "TEXT NOT NULL DEFAULT (datetime('now'))"]
      ];
      for (const [name, def] of adminAdditions) {
        if (!existingAdmin.has(name)) db.exec(`ALTER TABLE admin_users ADD COLUMN ${name} ${def}`);
      }
    }
  } catch {
    // Fresh database: schema exec already created the table with all columns.
  }

  // ranks: extended rank-config columns for the admin rank editor.
  try {
    const rankCols = db.prepare('PRAGMA table_info(ranks)').all() as Array<{ name: string }>;
    if (rankCols.length > 0) {
      const existingRanks = new Set(rankCols.map(c => c.name));
      const rankAdditions: Array<[string, string]> = [
        ['badge', 'TEXT'],
        ['badge_bg', 'TEXT'],
        ['description', 'TEXT'],
        ['required_team_aum', 'REAL NOT NULL DEFAULT 0'],
        ['max_leg_volume_percent', 'REAL NOT NULL DEFAULT 100'],
        ['required_leg_rank_name', 'TEXT'],
        ['required_leg_rank_order', 'INTEGER NOT NULL DEFAULT 0'],
        ['unlocked_matrix_levels', 'TEXT'],
        ['leadership_pool_points', 'INTEGER NOT NULL DEFAULT 0']
      ];
      for (const [name, def] of rankAdditions) {
        if (!existingRanks.has(name)) db.exec(`ALTER TABLE ranks ADD COLUMN ${name} ${def}`);
      }
    }
  } catch {
    // Fresh database: schema exec already created the table with all columns.
  }

  // education_content: English metadata + 16:9 cover image support.
  try {
    const eduCols = db.prepare('PRAGMA table_info(education_content)').all() as Array<{ name: string }>;
    if (eduCols.length > 0) {
      const existingEdu = new Set(eduCols.map(c => c.name));
      const needsTranslationBackfill = !existingEdu.has('title_en');
      const eduAdditions: Array<[string, string]> = [
        ['title_en', 'TEXT'],
        ['description_en', 'TEXT'],
        ['cover_image', 'TEXT']
      ];
      for (const [name, def] of eduAdditions) {
        if (!existingEdu.has(name)) db.exec(`ALTER TABLE education_content ADD COLUMN ${name} ${def}`);
      }
      if (needsTranslationBackfill) {
        const seedTranslations: Array<[string, string, string]> = [
        ['edu_starter_1', 'Introduction to Tgex Academy & Getting Started', 'A complete overview of Tgex Academy, the platform structure, and the onboarding path for new members.'],
        ['edu_starter_2', 'Registration & Identity Verification Guide', 'Step-by-step registration, email verification, and KYC completion guide.'],
        ['edu_starter_3', 'Initial Account Setup & Preferences', 'Configure account security, password settings, and display preferences.'],
        ['edu_stager_1', 'Copy Trading Fundamentals at Tgex Academy', 'Core copy-trading concepts and how to connect your exchange account.'],
        ['edu_stager_2', 'Risk Management in Copy Trading', 'Risk management principles, position sizing, and capital control.'],
        ['edu_stager_3', 'How to Connect Your Exchange API Key', 'Create and connect a read-only API key for account synchronization.']
      ];
        const backfillTranslation = db.prepare(
          `UPDATE education_content
           SET title_en = ?, description_en = ?
           WHERE id = ? AND (title_en IS NULL OR TRIM(title_en) = '')`
        );
        for (const [id, titleEn, descriptionEn] of seedTranslations) {
          backfillTranslation.run(titleEn, descriptionEn, id);
        }
      }
    }
  } catch {
    // Table missing on a fresh exec path — schema already created it correctly.
  }

  // commission_ledger.origin: distinguishes engine-generated rows (safe to
  // replace on recalculation) from manually imported/adjusted rows (preserved).
  try {
    const ledgerCols = db.prepare('PRAGMA table_info(commission_ledger)').all() as Array<{ name: string }>;
    if (ledgerCols.length === 0) return;
    const existingLedger = new Set(ledgerCols.map(c => c.name));
    const ledgerAdditions: Array<[string, string]> = [
      ['origin', "TEXT NOT NULL DEFAULT 'manual'"],
      ['idempotency_key', 'TEXT'],
      ['basis', 'TEXT'],
      ['placement_depth', 'INTEGER']
    ];
    for (const [name, def] of ledgerAdditions) {
      if (!existingLedger.has(name)) {
        db.exec(`ALTER TABLE commission_ledger ADD COLUMN ${name} ${def}`);
      }
    }
  } catch {
    // Table missing on a fresh exec path — schema already created it correctly.
  }
}

/**
 * Forward-only, idempotent migrations. `CREATE TABLE IF NOT EXISTS` never adds
 * columns to an already-created table, so new columns are appended here for
 * databases created by older schema versions (SQLite local dev).
 */
function migrateSchema(db: SqlDatabase): void {
  ensureNewColumns(db);

  try {
    db.exec('CREATE UNIQUE INDEX IF NOT EXISTS uq_ledger_idempotency ON commission_ledger (idempotency_key)');
  } catch {
    // ignore
  }

  // Phase 1 positioning migration: derive placement_depth / placement_closure
  // for legacy rows WITHOUT changing any existing sponsor or placement
  // relationship. Anomalies are reported, never silently "fixed".
  try {
    backfillPlacementData(db);
  } catch (e) {
    console.warn('[db] placement backfill skipped:', e);
  }
}

/**
 * Idempotent, non-destructive backfill of derived placement data:
 *  - fills `placement_depth` only where it is NULL (ACTIVE members),
 *  - rebuilds the derived `placement_closure` table,
 *  - stores a validation report in `documents.placement_migration_report`.
 * Existing sponsor_id / placement_parent_id / placement_offset values are
 * never rewritten.
 */
export function backfillPlacementData(db: SqlDatabase): {
  scanned: number;
  depthsFilled: number;
  closureRows: number;
  anomalies: ReturnType<typeof validatePlacementTree>;
} {
  const rows = db.prepare(
    'SELECT id, sponsor_id, placement_parent_id, placement_offset, placement_depth, placement_status FROM users'
  ).all() as any[];
  if (!rows.length) {
    return { scanned: 0, depthsFilled: 0, closureRows: 0, anomalies: validatePlacementTree([]) };
  }
  const refs = rows.map(r => ({
    id: String(r.id),
    placementParentId: r.placement_parent_id || '',
    placementOffset: r.placement_offset ?? 1,
    placementStatus: r.placement_status || 'ACTIVE',
    placementDepth: r.placement_depth === null || r.placement_depth === undefined ? null : Number(r.placement_depth)
  }));
  const depths = computePlacementDepths(refs);
  const anomalies = validatePlacementTree(refs);

  let depthsFilled = 0;
  const updateDepth = db.prepare('UPDATE users SET placement_depth = ? WHERE id = ?');
  const tx = db.transaction(() => {
    for (const r of refs) {
      if (r.placementStatus === 'PENDING_PLACEMENT') continue;
      if (r.placementDepth === null) {
        updateDepth.run(depths.get(r.id) ?? 0, r.id);
        depthsFilled++;
      }
    }
    // Rebuild the derived closure table from the (unchanged) placement tree.
    db.prepare('DELETE FROM placement_closure').run();
    const insertClosure = db.prepare('INSERT OR REPLACE INTO placement_closure (ancestor_id, descendant_id, depth) VALUES (?, ?, ?)');
    let closureRows = 0;
    for (const r of refs) {
      if (r.placementStatus === 'PENDING_PLACEMENT') continue;
      insertClosure.run(r.id, r.id, 0);
      closureRows++;
      for (const a of getPlacementAncestors(refs, r.id, 1_000_000, { includePending: false })) {
        insertClosure.run(a.ancestor.id, r.id, a.level);
        closureRows++;
      }
    }
    db.prepare(
      `INSERT INTO documents (doc_key, doc_value, updated_at) VALUES ('placement_migration_report', ?, datetime('now'))
       ON CONFLICT(doc_key) DO UPDATE SET doc_value = excluded.doc_value, updated_at = datetime('now')`
    ).run(JSON.stringify({
      generatedAt: new Date().toISOString(),
      scanned: refs.length,
      depthsFilled,
      closureRows,
      anomalies
    }));
    return closureRows;
  });
  const closureRows = tx();
  return { scanned: refs.length, depthsFilled, closureRows, anomalies };
}

/**
 * Rank tiers with how many downline levels each rank unlocks.
 * `unlockedLevels` follows contract ماده ۱۲; `leadershipPoolPercent` stores the
 * مدیر ۱۴ (Article 14) leadership-pool POINTS (Manager 10, Senior Manager 20,
 * Leader 30, Senior Leader 40) — only ranks with points > 0 are pool-qualified.
 * (Legacy column name kept for schema compatibility; values are contract points.)
 */
export const RANKS_SEED: RankRow[] = [
  {
    id: 'rank_starter', name: 'Starter', farsiName: 'استارتر', tierOrder: 1, unlockedLevels: 3, commissionMultiplier: 1.0, leadershipPoolPercent: 0,
    badge: '🔰', badgeBg: 'bg-slate-700/50 text-slate-300 border-slate-600',
    description: 'ثبت‌نام در پلتفرم + حداقل ۵۰ دلار سرمایه فعال.',
    requiredCapital: 50, requiredDirectActive: 0, requiredLegRankId: null, requiredLegCount: 0, requiresApproval: false,
    requiredTeamAum: 0, maxLegVolumePercent: 100, requiredLegRankName: '', requiredLegRankOrder: 0,
    unlockedMatrixLevels: 'تا سطح ۳ ماتریس (سطوح ۱ تا ۳)', leadershipPoolPoints: 0
  },
  {
    id: 'rank_stager', name: 'Stager', farsiName: 'استیجر', tierOrder: 2, unlockedLevels: 5, commissionMultiplier: 1.0, leadershipPoolPercent: 0,
    badge: '🥉', badgeBg: 'bg-blue-600/20 text-blue-400 border-blue-500/30',
    description: 'وضعیت Active به همراه حداقل ۲ معرفی مستقیم Active.',
    requiredCapital: 50, requiredDirectActive: 2, requiredLegRankId: null, requiredLegCount: 0, requiresApproval: false,
    requiredTeamAum: 0, maxLegVolumePercent: 100, requiredLegRankName: '', requiredLegRankOrder: 0,
    unlockedMatrixLevels: 'تا سطح ۵ ماتریس (سطوح ۱ تا ۵)', leadershipPoolPoints: 0
  },
  {
    id: 'rank_trainer', name: 'Trainer', farsiName: 'ترینر', tierOrder: 3, unlockedLevels: 10, commissionMultiplier: 1.0, leadershipPoolPercent: 0,
    badge: '🥈', badgeBg: 'bg-cyan-600/20 text-cyan-400 border-cyan-500/30',
    description: 'حساب Active + حداقل ۲ عضو با رنک استیجر، از میان خطوطی که زودتر شرایط را برآورده کنند.',
    requiredCapital: 50, requiredDirectActive: 2, requiredLegRankId: 'rank_stager', requiredLegCount: 2, requiresApproval: false,
    requiredTeamAum: 0, maxLegVolumePercent: 100, requiredLegRankName: 'استیجر (Stager)', requiredLegRankOrder: 2,
    unlockedMatrixLevels: 'تا سطح ۱۰ ماتریس (سطوح ۱ تا ۱۰)', leadershipPoolPoints: 0
  },
  {
    id: 'rank_advisor', name: 'Advisor', farsiName: 'مشاور', tierOrder: 4, unlockedLevels: 15, commissionMultiplier: 1.0, leadershipPoolPercent: 0,
    badge: '🥇', badgeBg: 'bg-teal-600/20 text-teal-400 border-teal-500/30',
    description: 'حساب Active + حداقل ۲ عضو با رنک ترینر، طبق منطق رقابتی خطوط.',
    requiredCapital: 50, requiredDirectActive: 2, requiredLegRankId: 'rank_trainer', requiredLegCount: 2, requiresApproval: false,
    requiredTeamAum: 0, maxLegVolumePercent: 100, requiredLegRankName: 'ترینر (Trainer)', requiredLegRankOrder: 3,
    unlockedMatrixLevels: 'تا سطح ۱۵ ماتریس (سطوح ۱ تا ۱۵)', leadershipPoolPoints: 0
  },
  {
    id: 'rank_guide', name: 'Guide', farsiName: 'راهنما', tierOrder: 5, unlockedLevels: 20, commissionMultiplier: 1.0, leadershipPoolPercent: 0,
    badge: '🧭', badgeBg: 'bg-emerald-600/20 text-emerald-400 border-emerald-500/30',
    description: 'حساب Active + حداقل ۲ عضو با رنک مشاور + حداقل ۱۰۰,۰۰۰ دلار AUM تیم.',
    requiredCapital: 50, requiredDirectActive: 2, requiredLegRankId: 'rank_advisor', requiredLegCount: 2, requiresApproval: false,
    requiredTeamAum: 100000, maxLegVolumePercent: 100, requiredLegRankName: 'مشاور (Advisor)', requiredLegRankOrder: 4,
    unlockedMatrixLevels: 'تا سطح ۲۰ — کامل (هر ۲۰ سطح ماتریس)', leadershipPoolPoints: 0
  },
  {
    id: 'rank_manager', name: 'Manager', farsiName: 'مدیر', tierOrder: 6, unlockedLevels: 20, commissionMultiplier: 1.1, leadershipPoolPercent: 10,
    badge: '💼', badgeBg: 'bg-purple-600/20 text-purple-400 border-purple-500/30',
    description: 'حساب Active + حداقل ۲ عضو با رنک راهنما + حداقل ۵۰۰,۰۰۰ دلار AUM تیم.',
    requiredCapital: 50, requiredDirectActive: 2, requiredLegRankId: 'rank_guide', requiredLegCount: 2, requiresApproval: false,
    requiredTeamAum: 500000, maxLegVolumePercent: 100, requiredLegRankName: 'راهنما (Guide)', requiredLegRankOrder: 5,
    unlockedMatrixLevels: 'تا سطح ۲۰ — کامل + استخر رهبری (۱۰ امتیاز)', leadershipPoolPoints: 10
  },
  {
    id: 'rank_senior_manager', name: 'Senior Manager', farsiName: 'مدیر ارشد', tierOrder: 7, unlockedLevels: 20, commissionMultiplier: 1.25, leadershipPoolPercent: 20,
    badge: '💎', badgeBg: 'bg-amber-600/20 text-amber-400 border-amber-500/30',
    description: 'حساب Active + حداقل ۲ عضو با رنک مدیر + حداقل ۲,۰۰۰,۰۰۰ دلار AUM تیم + حداکثر ۶۰٪ حجم کل از یک خط.',
    requiredCapital: 50, requiredDirectActive: 2, requiredLegRankId: 'rank_manager', requiredLegCount: 2, requiresApproval: false,
    requiredTeamAum: 2000000, maxLegVolumePercent: 60, requiredLegRankName: 'مدیر (Manager)', requiredLegRankOrder: 6,
    unlockedMatrixLevels: 'تا سطح ۲۰ — کامل + استخر رهبری (۲۰ امتیاز)', leadershipPoolPoints: 20
  },
  {
    id: 'rank_leader', name: 'Leader', farsiName: 'راهبر', tierOrder: 8, unlockedLevels: 20, commissionMultiplier: 1.5, leadershipPoolPercent: 30,
    badge: '👑', badgeBg: 'bg-indigo-600/20 text-indigo-400 border-indigo-500/30',
    description: 'حساب Active + تأیید مدیریت + حداقل ۱۰,۰۰۰,۰۰۰ دلار AUM تیم + حداکثر ۵۰٪ حجم کل از یک خط.',
    requiredCapital: 50, requiredDirectActive: 2, requiredLegRankId: 'rank_senior_manager', requiredLegCount: 2, requiresApproval: true,
    requiredTeamAum: 10000000, maxLegVolumePercent: 50, requiredLegRankName: 'مدیر ارشد (Senior Manager)', requiredLegRankOrder: 7,
    unlockedMatrixLevels: 'تا سطح ۲۰ — کامل + استخر رهبری (۳۰ امتیاز)', leadershipPoolPoints: 30
  },
  {
    id: 'rank_senior_leader', name: 'Senior Leader', farsiName: 'راهبر ارشد', tierOrder: 9, unlockedLevels: 20, commissionMultiplier: 2.0, leadershipPoolPercent: 40,
    badge: '🏛️', badgeBg: 'bg-rose-600/20 text-rose-400 border-rose-500/30',
    description: 'حساب Active + تأیید مدیریت + حداقل ۵۰,۰۰۰,۰۰۰ دلار AUM تیم + حداکثر ۴۰٪ حجم کل از یک خط.',
    requiredCapital: 50, requiredDirectActive: 2, requiredLegRankId: 'rank_leader', requiredLegCount: 2, requiresApproval: true,
    requiredTeamAum: 50000000, maxLegVolumePercent: 40, requiredLegRankName: 'راهبر (Leader)', requiredLegRankOrder: 8,
    unlockedMatrixLevels: 'تا سطح ۲۰ — کامل + استخر رهبری (۴۰ امتیاز)', leadershipPoolPoints: 40
  }
];

export function getLevelIndexFromLevelString(levelStr?: string): number {
  if (!levelStr) return 0;
  const str = levelStr.toUpperCase();
  if (str.includes('ROOT') || str.includes('ADMIN') || str.includes('MASTER') || str.includes('TGEX-ROOT') || str.includes('ریشه')) {
    return 0;
  }
  const letterMatch = str.match(/LEVEL\s*([A-T])/i) || str.match(/\b([A-T])\b/i);
  if (letterMatch && letterMatch[1]) {
    const idx = LEVEL_COMMISSION_RATES.findIndex(l => l.letter === letterMatch[1].toUpperCase());
    if (idx >= 0) return idx + 1;
  }
  const numberMatch = str.match(/سطح\s*(\d+)/) || str.match(/LEVEL\s*(\d+)/i);
  if (numberMatch && numberMatch[1]) {
    const num = parseInt(numberMatch[1], 10);
    if (num >= 1 && num <= 20) return num;
  }
  return 0;
}

/**
 * Unlocked downline levels per rank — TGEX contract V1.2, ماده ۱۲ (Article 12):
 *   Starter → 3, Stager → 5, Trainer → 10, Advisor → 15,
 *   Guide / Manager / Senior Manager / Leader / Senior Leader → 20 (full).
 *
 * There is NO "Root" rank in the contract; the old `root`/`ریشه` shortcut has
 * been removed. The live root account (DX-482917) still maps to 20 through its
 * contractual `مدیر ارشد` (Senior Manager) title, so no payout changes for it.
 */
export function getUnlockedDownlineDepthForRank(rankStr?: string, override?: string): number {
  return accessibleLayerCountForRank(override || rankStr || '');
}

function seedCommissionLevels(db: SqlDatabase): void {
  const count = db.prepare('SELECT COUNT(*) AS c FROM commission_levels').get() as { c: number };
  if (count.c > 0) return;
  const insert = db.prepare(
    'INSERT INTO commission_levels (level_number, letter, rate_percent, tier_group, requirement) VALUES (?, ?, ?, ?, ?)'
  );
  const tx = db.transaction(() => {
    for (const lvl of LEVEL_COMMISSION_RATES) {
      insert.run(lvl.levelNumber, lvl.letter, lvl.rate, lvl.tierGroup, lvl.req);
    }
  });
  tx();
}

function seedRanks(db: SqlDatabase): void {
  const count = db.prepare('SELECT COUNT(*) AS c FROM ranks').get() as { c: number };
  if (count.c > 0) {
    // One-time backfill of the extended rank-config columns for databases
    // created before the admin rank editor existed. Never overwrites later
    // admin edits because it runs only once.
    try {
      const done = db.prepare("SELECT setting_value FROM platform_settings WHERE setting_key = 'RANKS_CONFIG_BACKFILLED'").get() as any;
      if (!done) {
        const upd = db.prepare(
          `UPDATE ranks SET badge = ?, badge_bg = ?, description = ?, required_capital = ?, required_direct_active = ?,
             required_leg_rank_id = ?, required_leg_count = ?, requires_approval = ?, required_team_aum = ?,
             max_leg_volume_percent = ?, required_leg_rank_name = ?, required_leg_rank_order = ?,
             unlocked_matrix_levels = ?, leadership_pool_points = ?, farsi_name = ?, name = ?, tier_order = ?,
             unlocked_levels = ?, commission_multiplier = ?, leadership_pool_percent = ?
           WHERE id = ?`
        );
        const tx = db.transaction(() => {
          for (const r of RANKS_SEED) {
            upd.run(
              r.badge ?? '', r.badgeBg ?? '', r.description ?? '', r.requiredCapital ?? 50, r.requiredDirectActive ?? 0,
              r.requiredLegRankId ?? null, r.requiredLegCount ?? 0, r.requiresApproval ? 1 : 0, r.requiredTeamAum ?? 0,
              r.maxLegVolumePercent ?? 100, r.requiredLegRankName ?? '', r.requiredLegRankOrder ?? 0,
              r.unlockedMatrixLevels ?? '', r.leadershipPoolPoints ?? 0, r.farsiName, r.name, r.tierOrder,
              r.unlockedLevels, r.commissionMultiplier, r.leadershipPoolPercent, r.id
            );
          }
          db.prepare("INSERT OR REPLACE INTO platform_settings (setting_key, setting_value, updated_at) VALUES ('RANKS_CONFIG_BACKFILLED', '1', datetime('now'))").run();
        });
        tx();
      }
    } catch {
      // ignore backfill errors on legacy databases
    }
    return;
  }
  const insert = db.prepare(
    `INSERT INTO ranks (id, name, farsi_name, tier_order, unlocked_levels, commission_multiplier, leadership_pool_percent,
       badge, badge_bg, description, required_capital, required_direct_active, required_leg_rank_id, required_leg_count,
       requires_approval, required_team_aum, max_leg_volume_percent, required_leg_rank_name, required_leg_rank_order,
       unlocked_matrix_levels, leadership_pool_points)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const tx = db.transaction(() => {
    for (const r of RANKS_SEED) {
      insert.run(
        r.id, r.name, r.farsiName, r.tierOrder, r.unlockedLevels, r.commissionMultiplier, r.leadershipPoolPercent,
        r.badge ?? '', r.badgeBg ?? '', r.description ?? '', r.requiredCapital ?? 50, r.requiredDirectActive ?? 0,
        r.requiredLegRankId ?? null, r.requiredLegCount ?? 0, r.requiresApproval ? 1 : 0, r.requiredTeamAum ?? 0,
        r.maxLegVolumePercent ?? 100, r.requiredLegRankName ?? '', r.requiredLegRankOrder ?? 0,
        r.unlockedMatrixLevels ?? '', r.leadershipPoolPoints ?? 0
      );
    }
  });
  tx();
}

/**
 * Default positioning rules per rank: how deep below themselves each rank may
 * place new members (the website's published layer limits). Seeded once —
 * later edits from the admin placement panel are never overwritten.
 * Starter 3 · Stager 5 · Trainer 10 · Advisor 15 · Guide and above 20.
 */
function seedPositioningRules(db: SqlDatabase): void {
  const count = db.prepare('SELECT COUNT(*) AS c FROM positioning_rules').get() as { c: number };
  if (count.c > 0) return;
  // Guard against re-seeding after an admin deliberately cleared the table.
  const done = db.prepare("SELECT setting_value FROM platform_settings WHERE setting_key = 'POSITIONING_RULES_SEEDED'").get() as any;
  if (done) return;
  const depthByRank: Record<string, number> = {
    rank_starter: 3,
    rank_stager: 5,
    rank_trainer: 10,
    rank_advisor: 15,
    rank_guide: 20,
    rank_manager: 20,
    rank_senior_manager: 20,
    rank_leader: 20,
    rank_senior_leader: 20
  };
  const insert = db.prepare(
    `INSERT OR IGNORE INTO positioning_rules (id, rank_id, color_key, max_placement_depth, max_global_depth, max_direct_placements, is_active, updated_by, updated_at)
     VALUES (?, ?, NULL, ?, NULL, NULL, 1, 'system-seed', datetime('now'))`
  );
  const tx = db.transaction(() => {
    for (const [rankId, depth] of Object.entries(depthByRank)) {
      insert.run(`rule_seed_${rankId}`, rankId, depth);
    }
    db.prepare("INSERT OR REPLACE INTO platform_settings (setting_key, setting_value, updated_at) VALUES ('POSITIONING_RULES_SEEDED', '1', datetime('now'))").run();
  });
  tx();
}

function seedSettings(db: SqlDatabase): void {
  const defaults: Record<string, string> = {
    TOTAL_PERFORMANCE_FEE_PERCENT: '20',
    MATRIX_20_LEVELS_TOTAL_PERCENT: '14',
    DIRECT_REFERRAL_BONUS_PERCENT: '3',
    LEADERSHIP_POOL_BONUS_PERCENT: '3',
    MAX_DIRECT_PLACEMENT_SLOTS: '20',
    // Explicit commission interpretation (see src/services/db/positioning.ts).
    // Defaults = the new placement-based model with compression & roll-up OFF
    // (both remain switchable from the admin settings API).
    ...matrixPolicyToSettings(DEFAULT_PLATFORM_MATRIX_POLICY),
    // Changing an already-finalized placement is disabled until the owner confirms the policy.
    PLACEMENT_REASSIGN_ENABLED: '0'
  };
  const insert = db.prepare(
    'INSERT OR IGNORE INTO platform_settings (setting_key, setting_value) VALUES (?, ?)'
  );
  const tx = db.transaction(() => {
    for (const [k, v] of Object.entries(defaults)) insert.run(k, v);
  });
  tx();
}

/** Converts a frontend seed entity into the DB `DbUser` shape. */
function seedEntityToRow(u: any): DbUser {
  const levelNumber = getLevelIndexFromLevelString(u.level);
  const letter = LEVEL_COMMISSION_RATES.find(l => l.levelNumber === levelNumber)?.letter;
  return {
    id: u.id,
    fullName: u.fullName || '',
    username: u.username || u.id,
    email: u.email,
    phone: u.phone || '',
    country: u.country || '',
    role: u.role || 'user',
    isVerified: u.kycStatus === 'approved',
    referralCode: u.referralCode,
    sponsorId: u.sponsorId || '',
    sponsorName: u.sponsorName || '',
    placementParentId: u.placementParentId || '',
    placementName: u.placementName || '',
    placementSide: u.placementSide || 'center',
    rank: u.rank || 'Starter',
    level: u.level || '',
    levelLetter: u.levelLetter || letter,
    levelNumber: u.levelNumber ?? levelNumber,
    globalPosition: u.globalPosition || u.levelLetter || letter,
    kycStatus: u.kycStatus || 'not_submitted',
    accountStatus: u.accountStatus || 'pending',
    accountMode: u.accountMode || 'live',
    volumeUsdt: u.volumeUsdt || 0,
    profitUsdt: u.profitUsdt || 0,
    totalEarningsUsdt: u.totalEarningsUsdt || 0,
    currentMonthEarningsUsdt: u.currentMonthEarningsUsdt || 0,
    walletAddress: u.walletAddress,
    twoFactorEnabled: Boolean(u.twoFactorEnabled),
    registrationDate: u.registrationDate || '',
    lastLogin: u.lastLogin || ''
  };
}

export function seedUsers(db: SqlDatabase): void {
  const count = db.prepare('SELECT COUNT(*) AS c FROM users').get() as { c: number };
  if (count.c > 0) return;
  const cols = [
    'id', 'full_name', 'username', 'email', 'phone', 'country', 'role', 'is_verified', 'referral_code',
    'sponsor_id', 'sponsor_name', 'placement_parent_id', 'placement_name', 'placement_side',
    'placement_status', 'placement_offset', 'placement_depth', 'placed_by', 'placed_at',
    'rank_name',
    'level', 'level_letter', 'level_number', 'global_position', 'kyc_status', 'account_status', 'account_mode', 'volume_usdt',
    'profit_usdt', 'total_earnings_usdt', 'current_month_earnings_usdt', 'wallet_address', 'two_factor_enabled',
    'registration_date', 'last_login'
  ];
  const placeholders = cols.map(() => '?').join(', ');
  const insert = db.prepare(`INSERT INTO users (${cols.join(', ')}) VALUES (${placeholders})`);
  const seedRefs = SEED_REAL_USERS.map(u => ({
    id: u.id,
    placementParentId: u.placementParentId || '',
    placementOffset: 1,
    placementStatus: 'ACTIVE' as const
  }));
  const depths = computePlacementDepths(seedRefs);
  const tx = db.transaction(() => {
    for (const raw of SEED_REAL_USERS) {
      const u = seedEntityToRow(raw);
      insert.run(
        u.id, u.fullName, u.username, u.email, u.phone, u.country, u.role, u.isVerified ? 1 : 0, u.referralCode ?? null,
        u.sponsorId, u.sponsorName, u.placementParentId, u.placementName, u.placementSide,
        'ACTIVE', 1, depths.get(u.id) ?? 0, null, null,
        u.rank,
        u.level, u.levelLetter ?? null, u.levelNumber, u.globalPosition ?? null, u.kycStatus, u.accountStatus, u.accountMode, u.volumeUsdt,
        u.profitUsdt, u.totalEarningsUsdt, u.currentMonthEarningsUsdt, u.walletAddress ?? null, u.twoFactorEnabled ? 1 : 0,
        u.registrationDate, u.lastLogin
      );
    }
  });
  tx();
}

export function seedWithdrawals(db: SqlDatabase): void {
  const count = db.prepare('SELECT COUNT(*) AS c FROM withdrawals').get() as { c: number };
  if (count.c > 0) return;
  const cols = [
    'id', 'user_id', 'user_full_name', 'username', 'user_email', 'wallet_address', 'wallet_link', 'network_type',
    'amount_usdt', 'submitted_at_persian', 'submitted_at_iso', 'status', 'rejection_reason',
    'reviewed_by_admin_email', 'reviewed_at_persian', 'tx_hash', 'hidden_by_admin', 'hidden_at_iso'
  ];
  const placeholders = cols.map(() => '?').join(', ');
  const insert = db.prepare(`INSERT OR IGNORE INTO withdrawals (${cols.join(', ')}) VALUES (${placeholders})`);
  const tx = db.transaction(() => {
    for (const w of SEED_WITHDRAWAL_REQUESTS) {
      insert.run(
        w.id, w.userId, w.userFullName ?? null, w.username ?? null, w.userEmail ?? null,
        w.walletAddress ?? null, w.walletLink ?? null, w.networkType ?? 'TRC20 (USDT)',
        w.amountUsdt ?? 0, w.submittedAtPersian ?? null, w.submittedAtIso ?? null, w.status ?? 'pending',
        w.rejectionReason ?? null, w.reviewedByAdminEmail ?? null, w.reviewedAtPersian ?? null, w.txHash ?? null,
        w.hiddenByAdmin ? 1 : 0, w.hiddenAtIso ?? null
      );
    }
  });
  tx();
}

/**
 * Initial آموزش‌ها (Education center) sample videos. Three for the Starter rank
 * and three for the Stager rank so rank-based access can be verified end to end.
 * They are ordinary rows — fully editable/deletable from the admin panel.
 */
const EDUCATION_SEED: Array<{
  id: string;
  title: string;
  description: string;
  titleEn: string;
  descriptionEn: string;
  type: 'video' | 'pdf';
  url: string;
  rankIds: string[];
  sortOrder: number;
}> = [
  {
    id: 'edu_starter_1',
    title: 'معرفی پلتفرم تیجکس و شروع کار',
    description: 'آشنایی کلی با تیجکس، ساختار پلتفرم و مسیر شروع برای کاربران تازه‌وارد.',
    titleEn: 'Introduction to Tgex Academy & Getting Started',
    descriptionEn: 'A complete overview of Tgex Academy, the platform structure, and the onboarding path for new members.',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    rankIds: ['rank_starter'],
    sortOrder: 1
  },
  {
    id: 'edu_starter_2',
    title: 'راهنمای ثبت‌نام و احراز هویت',
    description: 'مراحل گام‌به‌گام ثبت‌نام، تأیید ایمیل و تکمیل احراز هویت (KYC).',
    titleEn: 'Registration & Identity Verification Guide',
    descriptionEn: 'Step-by-step registration, email verification, and KYC completion guide.',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
    rankIds: ['rank_starter'],
    sortOrder: 2
  },
  {
    id: 'edu_starter_3',
    title: 'تنظیمات اولیه حساب کاربری',
    description: 'پیکربندی امنیت حساب، رمز عبور و تنظیمات نمایشی کاربر.',
    titleEn: 'Initial Account Setup & Preferences',
    descriptionEn: 'Configure account security, password settings, and display preferences.',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    rankIds: ['rank_starter'],
    sortOrder: 3
  },
  {
    id: 'edu_stager_1',
    title: 'اصول کپی تریدینگ در تیجکس',
    description: 'مفاهیم پایه کپی‌کردن معاملات و نحوه اتصال به صرافی.',
    titleEn: 'Copy Trading Fundamentals at Tgex Academy',
    descriptionEn: 'Core copy-trading concepts and how to connect your exchange account.',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
    rankIds: ['rank_stager'],
    sortOrder: 4
  },
  {
    id: 'edu_stager_2',
    title: 'مدیریت ریسک در معاملات کپی',
    description: 'اصول مدیریت ریسک، حجم معاملات و کنترل سرمایه.',
    titleEn: 'Risk Management in Copy Trading',
    descriptionEn: 'Risk management principles, position sizing, and capital control.',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
    rankIds: ['rank_stager'],
    sortOrder: 5
  },
  {
    id: 'edu_stager_3',
    title: 'نحوه اتصال کلید API صرافی',
    description: 'ساخت و اتصال کلید API فقط‌خواندنی برای همگام‌سازی حساب.',
    titleEn: 'How to Connect Your Exchange API Key',
    descriptionEn: 'Create and connect a read-only API key for account synchronization.',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerJoyrides.mp4',
    rankIds: ['rank_stager'],
    sortOrder: 6
  }
];

export function seedEducationContent(db: SqlDatabase): void {
  const count = db.prepare('SELECT COUNT(*) AS c FROM education_content').get() as { c: number };
  if (count.c > 0) return;
  const insert = db.prepare(
    `INSERT OR IGNORE INTO education_content (id, title, description, title_en, description_en, type, source, url, rank_ids, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, 'link', ?, ?, ?)`
  );
  const tx = db.transaction(() => {
    for (const item of EDUCATION_SEED) {
      insert.run(item.id, item.title, item.description, item.titleEn, item.descriptionEn, item.type, item.url, JSON.stringify(item.rankIds), item.sortOrder);
    }
  });
  tx();
}

export function initDatabase(): SqlDatabase {
  const db = getDb();
  seedCommissionLevels(db);
  seedRanks(db);
  seedSettings(db);
  seedPositioningRules(db);
  seedUsers(db);
  seedWithdrawals(db);
  seedEducationContent(db);
  return db;
}
