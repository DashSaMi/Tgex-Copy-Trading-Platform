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
import { createSqliteDatabase, type SqlDatabase } from './sqliteDriver';
import { LEVEL_COMMISSION_RATES, SEED_REAL_USERS, SEED_WITHDRAWAL_REQUESTS } from '../../src/services/db/databaseService';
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
  db.exec(schema);
  migrateSchema(db);
  _db = db;
  return db;
}

/**
 * Forward-only, idempotent migrations. `CREATE TABLE IF NOT EXISTS` never adds
 * columns to an already-created table, so new columns are appended here for
 * databases created by older schema versions (SQLite local dev).
 */
function migrateSchema(db: SqlDatabase): void {
  try {
    const cols = db.prepare('PRAGMA table_info(users)').all() as Array<{ name: string }>;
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
      ['global_position', 'TEXT']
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
    if (!ledgerCols.some(c => c.name === 'origin')) {
      db.exec("ALTER TABLE commission_ledger ADD COLUMN origin TEXT NOT NULL DEFAULT 'manual'");
    }
  } catch {
    // Table missing on a fresh exec path — schema already created it correctly.
  }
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
    MAX_DIRECT_PLACEMENT_SLOTS: '20'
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
    'sponsor_id', 'sponsor_name', 'placement_parent_id', 'placement_name', 'placement_side', 'rank_name',
    'level', 'level_letter', 'level_number', 'global_position', 'kyc_status', 'account_status', 'account_mode', 'volume_usdt',
    'profit_usdt', 'total_earnings_usdt', 'current_month_earnings_usdt', 'wallet_address', 'two_factor_enabled',
    'registration_date', 'last_login'
  ];
  const placeholders = cols.map(() => '?').join(', ');
  const insert = db.prepare(`INSERT INTO users (${cols.join(', ')}) VALUES (${placeholders})`);
  const tx = db.transaction(() => {
    for (const raw of SEED_REAL_USERS) {
      const u = seedEntityToRow(raw);
      insert.run(
        u.id, u.fullName, u.username, u.email, u.phone, u.country, u.role, u.isVerified ? 1 : 0, u.referralCode ?? null,
        u.sponsorId, u.sponsorName, u.placementParentId, u.placementName, u.placementSide, u.rank,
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

export function initDatabase(): SqlDatabase {
  const db = getDb();
  seedCommissionLevels(db);
  seedRanks(db);
  seedSettings(db);
  seedUsers(db);
  seedWithdrawals(db);
  return db;
}
