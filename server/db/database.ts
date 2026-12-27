// ============================================================
// Server-side database bootstrap (Phase 1: SQLite).
// - Opens data/tgex.sqlite (override with DB_FILE env)
// - Applies server/db/schema.sqlite.sql
// - Seeds commission levels, ranks, settings and the base users
//
// Phase 2 (cPanel/phpMyAdmin): set DB_CLIENT=mysql and the same
// logical schema is used via server/db/schema.mysql.sql.
// ============================================================
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { createSqliteDatabase, type SqlDatabase } from './sqliteDriver';
import { LEVEL_COMMISSION_RATES, SEED_REAL_USERS, SEED_WITHDRAWAL_REQUESTS } from '../../src/services/db/databaseService';
import {
  computePlacementDepths,
  getPlacementAncestors,
  validatePlacementTree,
  matrixPolicyToSettings,
  DEFAULT_PLATFORM_MATRIX_POLICY
} from '../../src/services/db/positioning';
import type { DbUser, RankRow } from './types';

let _db: SqlDatabase | null = null;

const DB_DIR = path.join(process.cwd(), 'data');
const DB_FILE = process.env.DB_FILE || path.join(DB_DIR, 'tgex.sqlite');

function resolveSchemaPath(): string {
  const candidates: string[] = [];
  if (process.env.DB_SCHEMA) candidates.push(process.env.DB_SCHEMA);
  // Dev (tsx) and cPanel runtime both start from the project root.
  candidates.push(path.join(process.cwd(), 'server', 'db', 'schema.sqlite.sql'));
  // Bundled production layout (dist/server.cjs + copied schema).
  candidates.push(path.join(process.cwd(), 'dist', 'db', 'schema.sqlite.sql'));
  // Bundled/compiled module-relative locations. `typeof` guards against the
  // ESM ReferenceError since __dirname only exists in CommonJS.
  if (typeof __dirname === 'string' && __dirname) {
    candidates.push(path.join(__dirname, 'schema.sqlite.sql'));
    candidates.push(path.join(__dirname, 'db', 'schema.sqlite.sql'));
  }
  for (const p of candidates) {
    if (p && fs.existsSync(p)) return p;
  }
  throw new Error('schema.sqlite.sql not found. Expected at server/db/schema.sqlite.sql');
}

export function getDb(): SqlDatabase {
  if (_db) return _db;
  fs.mkdirSync(DB_DIR, { recursive: true });
  const db = createSqliteDatabase(DB_FILE);
  const schema = fs.readFileSync(resolveSchemaPath(), 'utf8');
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
  } catch {
    // Fresh database: schema exec already created the table with all columns.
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
  { id: 'rank_starter', name: 'Starter', farsiName: 'استارتر', tierOrder: 1, unlockedLevels: 3, commissionMultiplier: 1.0, leadershipPoolPercent: 0 },
  { id: 'rank_stager', name: 'Stager', farsiName: 'استیجر', tierOrder: 2, unlockedLevels: 5, commissionMultiplier: 1.0, leadershipPoolPercent: 0 },
  { id: 'rank_trainer', name: 'Trainer', farsiName: 'ترینر', tierOrder: 3, unlockedLevels: 10, commissionMultiplier: 1.0, leadershipPoolPercent: 0 },
  { id: 'rank_advisor', name: 'Advisor', farsiName: 'مشاور', tierOrder: 4, unlockedLevels: 15, commissionMultiplier: 1.0, leadershipPoolPercent: 0 },
  { id: 'rank_guide', name: 'Guide', farsiName: 'راهنما', tierOrder: 5, unlockedLevels: 20, commissionMultiplier: 1.0, leadershipPoolPercent: 0 },
  { id: 'rank_manager', name: 'Manager', farsiName: 'مدیر', tierOrder: 6, unlockedLevels: 20, commissionMultiplier: 1.1, leadershipPoolPercent: 10 },
  { id: 'rank_senior_manager', name: 'Senior Manager', farsiName: 'مدیر ارشد', tierOrder: 7, unlockedLevels: 20, commissionMultiplier: 1.25, leadershipPoolPercent: 20 },
  { id: 'rank_leader', name: 'Leader', farsiName: 'رهبر', tierOrder: 8, unlockedLevels: 20, commissionMultiplier: 1.5, leadershipPoolPercent: 30 },
  { id: 'rank_senior_leader', name: 'Senior Leader', farsiName: 'رهبر ارشد', tierOrder: 9, unlockedLevels: 20, commissionMultiplier: 2.0, leadershipPoolPercent: 40 }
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
  const effectiveRank = (override || rankStr || '').toLowerCase();
  if (
    effectiveRank.includes('guide') ||
    effectiveRank.includes('راهنما') ||
    effectiveRank.includes('manager') ||
    effectiveRank.includes('مدیر') ||
    effectiveRank.includes('leader') ||
    effectiveRank.includes('راهبر')
  ) {
    return 20;
  }
  if (effectiveRank.includes('advisor') || effectiveRank.includes('مشاور')) return 15;
  if (effectiveRank.includes('trainer') || effectiveRank.includes('ترینر')) return 10;
  if (effectiveRank.includes('stager') || effectiveRank.includes('استیجر')) return 5;
  return 3;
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
  if (count.c > 0) return;
  const insert = db.prepare(
    'INSERT INTO ranks (id, name, farsi_name, tier_order, unlocked_levels, commission_multiplier, leadership_pool_percent) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  const tx = db.transaction(() => {
    for (const r of RANKS_SEED) {
      insert.run(r.id, r.name, r.farsiName, r.tierOrder, r.unlockedLevels, r.commissionMultiplier, r.leadershipPoolPercent);
    }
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
  type: 'video' | 'pdf';
  url: string;
  rankIds: string[];
  sortOrder: number;
}> = [
  {
    id: 'edu_starter_1',
    title: 'معرفی پلتفرم تیجکس و شروع کار',
    description: 'آشنایی کلی با تیجکس، ساختار پلتفرم و مسیر شروع برای کاربران تازه‌وارد.',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4',
    rankIds: ['rank_starter'],
    sortOrder: 1
  },
  {
    id: 'edu_starter_2',
    title: 'راهنمای ثبت‌نام و احراز هویت',
    description: 'مراحل گام‌به‌گام ثبت‌نام، تأیید ایمیل و تکمیل احراز هویت (KYC).',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ElephantsDream.mp4',
    rankIds: ['rank_starter'],
    sortOrder: 2
  },
  {
    id: 'edu_starter_3',
    title: 'تنظیمات اولیه حساب کاربری',
    description: 'پیکربندی امنیت حساب، رمز عبور و تنظیمات نمایشی کاربر.',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4',
    rankIds: ['rank_starter'],
    sortOrder: 3
  },
  {
    id: 'edu_stager_1',
    title: 'اصول کپی تریدینگ در تیجکس',
    description: 'مفاهیم پایه کپی‌کردن معاملات و نحوه اتصال به صرافی.',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerEscapes.mp4',
    rankIds: ['rank_stager'],
    sortOrder: 4
  },
  {
    id: 'edu_stager_2',
    title: 'مدیریت ریسک در معاملات کپی',
    description: 'اصول مدیریت ریسک، حجم معاملات و کنترل سرمایه.',
    type: 'video',
    url: 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerFun.mp4',
    rankIds: ['rank_stager'],
    sortOrder: 5
  },
  {
    id: 'edu_stager_3',
    title: 'نحوه اتصال کلید API صرافی',
    description: 'ساخت و اتصال کلید API فقط‌خواندنی برای همگام‌سازی حساب.',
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
    `INSERT OR IGNORE INTO education_content (id, title, description, type, source, url, rank_ids, sort_order)
     VALUES (?, ?, ?, ?, 'link', ?, ?, ?)`
  );
  const tx = db.transaction(() => {
    for (const item of EDUCATION_SEED) {
      insert.run(item.id, item.title, item.description, item.type, item.url, JSON.stringify(item.rankIds), item.sortOrder);
    }
  });
  tx();
}

export function initDatabase(): SqlDatabase {
  const db = getDb();
  seedCommissionLevels(db);
  seedRanks(db);
  seedSettings(db);
  seedUsers(db);
  seedWithdrawals(db);
  seedEducationContent(db);
  return db;
}
