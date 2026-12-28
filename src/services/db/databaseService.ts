import { 
  AdminUserItem, 
  User, 
  NetworkTreeNode, 
  StructureLevelDetailed, 
  DashboardLevelCard,
  DirectReferralUser,
  WithdrawalRequest,
  UplineUser
} from '../../types';
import { dbClient } from './dbClient';
import { hydrateDocuments, getDoc, setDoc, clearSessionsForUser } from './docStore';
import {
  computeUserNetwork,
  computeSystemCommissions,
  leadershipPointsForRank,
  settlementPeriodKey,
  settlementWeekKey,
  classifyPeriodBoundary,
  resolvePlacementParent,
  getPlacementChildren,
  capOverridesByManagementApproval,
  buildAuthoritativeEngineConfig,
  defaultIsEligible,
  commissionableProfit,
  round2,
  RANK_APPROVALS_DOC_KEY,
  MAX_DIRECT_PLACEMENT_SLOTS,
  type RankApprovalRecord,
  type EngineConfig,
  type SystemCommissionResult
} from './commissionEngine';

// ============================================================
// Server-backed in-memory cache.
// When a Node backend is present, the SQL store (SQLite) is the single
// source of truth. On static/serverless hosting (e.g. Vercel), where
// /api/db is unavailable, the cache is backed by localStorage instead
// so registrations, sessions and admin changes survive reloads.
// ============================================================
interface DbCache {
  users: DbUserEntity[];
  withdrawals: WithdrawalRequest[];
  deletedKeys: string[];
  rankOverrides: Record<string, string>;
  hydrated: boolean;
  /** True only when the cache was loaded from the server SQL snapshot. */
  serverBacked: boolean;
}

const _cache: DbCache = {
  users: [],
  withdrawals: [],
  deletedKeys: [],
  rankOverrides: {},
  hydrated: false,
  serverBacked: false,
};

const LOCAL_USERS_KEY = 'tgex_cache_users_v1';
const LOCAL_WITHDRAWALS_KEY = 'tgex_cache_withdrawals_v1';
const LOCAL_DELETED_KEY = 'tgex_cache_deleted_keys_v1';
const LOCAL_RANK_OVERRIDES_KEY = 'tgex_cache_rank_overrides_v1';

function readLocalJson<T>(key: string): T | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function writeLocalJson(key: string, value: any): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    // Quota errors must never break the UI.
    console.warn('[databaseService] localStorage write skipped for', key, err);
  }
}

function persistUsersLocal(users: DbUserEntity[]): void {
  writeLocalJson(LOCAL_USERS_KEY, users);
}
function persistWithdrawalsLocal(withdrawals: WithdrawalRequest[]): void {
  writeLocalJson(LOCAL_WITHDRAWALS_KEY, withdrawals);
}
function persistDeletedKeysLocal(keys: string[]): void {
  writeLocalJson(LOCAL_DELETED_KEY, keys);
}
function persistRankOverridesLocal(map: Record<string, string>): void {
  writeLocalJson(LOCAL_RANK_OVERRIDES_KEY, map);
}

/** Reads any per-browser mirror saved by an earlier static-hosting session. */
function readLocalCache(): void {
  const users = readLocalJson<DbUserEntity[]>(LOCAL_USERS_KEY);
  if (Array.isArray(users) && users.length > 0) _cache.users = users;
  const withdrawals = readLocalJson<WithdrawalRequest[]>(LOCAL_WITHDRAWALS_KEY);
  if (Array.isArray(withdrawals)) _cache.withdrawals = withdrawals;
  const deleted = readLocalJson<string[]>(LOCAL_DELETED_KEY);
  if (Array.isArray(deleted)) _cache.deletedKeys = deleted.map(k => String(k).toLowerCase());
  const overrides = readLocalJson<Record<string, string>>(LOCAL_RANK_OVERRIDES_KEY);
  if (overrides && typeof overrides === 'object') {
    for (const k of Object.keys(overrides)) _cache.rankOverrides[k.toLowerCase()] = overrides[k];
  }
}

readLocalCache();

export function isDatabaseHydrated(): boolean {
  return _cache.hydrated;
}

/** True when this browser is running without the SQL backend (static hosting). */
export function isLocalDatabaseMode(): boolean {
  return _cache.hydrated && !_cache.serverBacked;
}

export function hydrateDatabaseFromSnapshot(snap: {
  users?: any[];
  withdrawals?: any[];
  deletedKeys?: string[];
  rankOverrides?: Record<string, string>;
  documents?: Record<string, any>;
}): void {
  _cache.users = Array.isArray(snap.users) ? (snap.users as DbUserEntity[]) : [];
  _cache.withdrawals = Array.isArray(snap.withdrawals) ? (snap.withdrawals as WithdrawalRequest[]) : [];
  _cache.deletedKeys = Array.isArray(snap.deletedKeys)
    ? snap.deletedKeys.map(k => String(k).toLowerCase())
    : [];
  _cache.rankOverrides = {};
  if (snap.rankOverrides && typeof snap.rankOverrides === 'object') {
    for (const k of Object.keys(snap.rankOverrides)) {
      _cache.rankOverrides[k.toLowerCase()] = snap.rankOverrides[k];
    }
  }
  hydrateDocuments(snap.documents, true);
  _cache.hydrated = true;
  _cache.serverBacked = true;
  // Keep a browser-side backup of the authoritative snapshot.
  persistUsersLocal(_cache.users);
  persistWithdrawalsLocal(_cache.withdrawals);
  persistDeletedKeysLocal(_cache.deletedKeys);
  persistRankOverridesLocal(_cache.rankOverrides);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('tgex_db_updated'));
    window.dispatchEvent(new Event('tgex_database_updated'));
    window.dispatchEvent(new Event('tgex_documents_hydrated'));
  }
}

/**
 * Static/serverless hosting fallback: there is no SQL backend, so seed the
 * in-memory cache from the browser mirror (or from the seed data on a first
 * visit) and persist every later change to localStorage.
 */
export function hydrateDatabaseFromLocal(): void {
  if (!Array.isArray(_cache.users) || _cache.users.length === 0) {
    _cache.users = SEED_REAL_USERS.map(u => ({ ...u }));
  }
  if (!Array.isArray(_cache.withdrawals) || _cache.withdrawals.length === 0) {
    _cache.withdrawals = SEED_WITHDRAWAL_REQUESTS.map(w => ({ ...w }));
  }
  persistUsersLocal(_cache.users);
  persistWithdrawalsLocal(_cache.withdrawals);
  persistDeletedKeysLocal(_cache.deletedKeys);
  persistRankOverridesLocal(_cache.rankOverrides);
  _cache.hydrated = true;
  _cache.serverBacked = false;
  hydrateDocuments(undefined, false);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('tgex_db_updated'));
    window.dispatchEvent(new Event('tgex_database_updated'));
    window.dispatchEvent(new Event('tgex_documents_hydrated'));
  }
}

/**
 * Loads the full snapshot from the server SQL store into memory.
 * If the backend is unreachable (static/serverless deploy), falls back to the
 * browser-persisted cache so the site remains fully usable.
 */
export async function hydrateDatabase(): Promise<boolean> {
  const snap = await dbClient.snapshot();
  if (!snap || !Array.isArray(snap.users)) {
    hydrateDatabaseFromLocal();
    return false;
  }
  hydrateDatabaseFromSnapshot(snap);
  return true;
}

/** Read a rank override (manual admin assignment) from the hydrated store. */
export function getStoredRankOverride(userKey: string): string | null {
  if (!userKey) return null;
  return _cache.rankOverrides[userKey.toLowerCase()] ?? null;
}

/** Persist a rank override to the server SQL store. */
export function setStoredRankOverride(userKey: string, rankId: string): void {
  if (!userKey) return;
  const key = userKey.toLowerCase();
  if (rankId) _cache.rankOverrides[key] = rankId;
  else delete _cache.rankOverrides[key];
  persistRankOverridesLocal(_cache.rankOverrides);
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('tgex_db_updated'));
  }
  if (_cache.serverBacked) void dbClient.setRankOverride(userKey, rankId);
}

/**
 * Interface representing a pure SQL/MySQL Relational User Entity
 * Ready for 1:1 migration to MySQL / MariaDB in cPanel
 */
export interface DbUserEntity {
  id: string;                      // PRIMARY KEY VARCHAR(32)
  fullName: string;                // VARCHAR(100)
  username: string;                // VARCHAR(50) UNIQUE
  email: string;                   // VARCHAR(100) UNIQUE
  phone: string;                   // VARCHAR(20)
  sponsorId: string;               // VARCHAR(32) REFERENCES users(id)
  sponsorName: string;             // Denormalized sponsor name
  placementParentId: string;       // VARCHAR(32) REFERENCES users(id)
  placementName: string;           // Human-readable placement label
  placementSide: 'left' | 'center' | 'right'; // ENUM('left', 'center', 'right')
  rank: string;                    // VARCHAR(50)
  level: string;                   // VARCHAR(50)
  /**
   * Global Position: the member's absolute seat in the WHOLE TGEX Hybrid System
   * (A -> Z, extendable, NO 20-layer cap). Independent of Local Network Level
   * (the relative 1..20 depth inside the member's own downline) which is what
   * drives commission. Persisted in the `global_position` column.
   */
  globalPosition?: string;
  /**
   * True when the member registered with the TGEX Head (admin) referral code.
   * Such members are auto-placed at Global Position 1 (A) and require NO manual
   * location/position verification by an admin.
   */
  usedAdminReferral?: boolean;
  accountStatus: 'active' | 'suspended' | 'pending'; // ENUM('active', 'suspended', 'pending')
  volumeUsdt: number;              // DECIMAL(14,2) (Defaults to 0.00 until external API is connected)
  profitUsdt: number;              // DECIMAL(14,2) (Defaults to 0.00 until external API is connected)
  totalEarningsUsdt: number;       // DECIMAL(14,2) (Defaults to 0.00 until external API is connected)
  currentMonthEarningsUsdt: number;// DECIMAL(14,2) (Defaults to 0.00 until external API is connected)
  referralCode?: string;          // VARCHAR(32) Optional referral code
  walletAddress?: string;          // VARCHAR(64)
  twoFactorEnabled: boolean;       // BOOLEAN
  country: string;                 // VARCHAR(50)
  registrationDate: string;        // DATETIME
  lastLogin: string;               // DATETIME
  accountMode?: 'live' | 'test';   // 'live' (Callex API) vs 'test' (Sign Up Dev Toggle)
  callexDepositsUsdt?: number;     // Callex total_deposits
  callexCopyProfitUsdt?: number;   // Callex total_copytrade_profit
  callexTotalBalanceUsdt?: number; // total_deposits + total_copytrade_profit
  callexSyncedAt?: string;         // ISO timestamp of last Callex sync
  callexRegistered?: boolean;      // Whether email exists on Callex
  callexCumulativeProfitUsdt?: number; // Raw cumulative total_copytrade_profit from Callex
  callexWeekProfitUsdt?: number;   // This ISO week's profit delta (cumulative now - cumulative prev)
  callexPrevCumulativeUsdt?: number; // Cumulative value captured at the previous refresh round
  callexLastPeriodKey?: string | null; // ISO week key of the last applied refresh
  callexWeekKey?: string | null;       // ISO-week key (YYYY-Www) of the last WEEKLY Callex sync
  callexWeeklyProfitUsdt?: number;     // This week's profit delta (cumulative now - cumulative at last weekly sync)
  callexSyncStatus?: string | null;    // boundary classification: ok|initial|carryover|gap_review
  callexPendingReviewProfitUsdt?: number; // delta held out of the period on gap_review
}

// Fixed 20 Level commission rate table (%) totaling exactly 14.00% (Calculated strictly from Monthly Realized Profit)
export const TOTAL_PERFORMANCE_FEE_PERCENT = 20.0; // 20% Total fee from monthly realized profit
export const MATRIX_20_LEVELS_TOTAL_PERCENT = 14.0; // 14.00% allocated across 20 hybrid levels (3.00% down to 0.05%)
export const DIRECT_REFERRAL_BONUS_PERCENT = 3.0; // 3% Direct Master Referral (پورسانت معرف مستقیم L1)
export const LEADERSHIP_POOL_BONUS_PERCENT = 3.0;  // 3% Leadership & Performance Pool (استخر پاداش لیدرشیپ)
// Re-exported from the shared engine so there is a single source of truth for
// the Article 9 direct-placement-slot cap (see commissionEngine.ts).
export { MAX_DIRECT_PLACEMENT_SLOTS };

/**
 * Formats any internal user ID or numeric code with the canonical DX- prefix
 */
export function formatReferralCode(raw?: string): string {
  const trimmed = (raw || '').trim();
  if (!trimmed) return 'DX-482917';
  if (/^ROOT$/i.test(trimmed) || /^TGEX-ROOT$/i.test(trimmed)) return 'ROOT';
  if (/^DX-/i.test(trimmed)) return `DX-${trimmed.slice(3)}`;
  if (/^usr_/i.test(trimmed)) return `DX-${trimmed.slice(4)}`;
  if (/^TGEX-/i.test(trimmed)) return `DX-${trimmed.slice(5)}`;
  return `DX-${trimmed}`;
}

export const LEVEL_COMMISSION_RATES = [
  { levelNumber: 1, letter: 'A', rate: 3.0, tierGroup: 'پایه‌ای (Foundation)', req: '۱ معرف مستقیم فعال' },
  { levelNumber: 2, letter: 'B', rate: 2.0, tierGroup: 'پایه‌ای (Foundation)', req: '۲ معرف مستقیم' },
  { levelNumber: 3, letter: 'C', rate: 1.6, tierGroup: 'پایه‌ای (Foundation)', req: '۳ معرف مستقیم فعال' },
  { levelNumber: 4, letter: 'D', rate: 1.2, tierGroup: 'پایه‌ای (Foundation)', req: '۵ معرف مستقیم' },
  { levelNumber: 5, letter: 'E', rate: 0.9, tierGroup: 'توسعه (Expansion)', req: '۸ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 6, letter: 'F', rate: 0.8, tierGroup: 'توسعه (Expansion)', req: '۱۰ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 7, letter: 'G', rate: 0.7, tierGroup: 'توسعه (Expansion)', req: '۱۲ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 8, letter: 'H', rate: 0.6, tierGroup: 'توسعه (Expansion)', req: '۱۵ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 9, letter: 'I', rate: 0.5, tierGroup: 'رهبری (Leadership)', req: '۱۸ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 10, letter: 'J', rate: 0.45, tierGroup: 'رهبری (Leadership)', req: '۲۰ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 11, letter: 'K', rate: 0.4, tierGroup: 'رهبری (Leadership)', req: '۲۲ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 12, letter: 'L', rate: 0.35, tierGroup: 'رهبری (Leadership)', req: '۲۵ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 13, letter: 'M', rate: 0.3, tierGroup: 'مدیریتی (Executive)', req: '۲۸ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 14, letter: 'N', rate: 0.25, tierGroup: 'مدیریتی (Executive)', req: '۳۰ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 15, letter: 'O', rate: 0.25, tierGroup: 'مدیریتی (Executive)', req: '۳۵ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 16, letter: 'P', rate: 0.2, tierGroup: 'مدیریتی (Executive)', req: '۴۰ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 17, letter: 'Q', rate: 0.2, tierGroup: 'حاکمیتی (Sovereign)', req: '۴۵ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 18, letter: 'R', rate: 0.15, tierGroup: 'حاکمیتی (Sovereign)', req: '۵۰ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 19, letter: 'S', rate: 0.1, tierGroup: 'حاکمیتی (Sovereign)', req: '۶۰ معرف مستقیم در سیستم هیبرید' },
  { levelNumber: 20, letter: 'T', rate: 0.05, tierGroup: 'حاکمیتی (Sovereign)', req: '۷۰ معرف مستقیم در سیستم هیبرید' }
];

export function getLevelIndexFromLevelString(levelStr?: string): number {
  if (!levelStr) return 0;
  const str = levelStr.toUpperCase();
  
  if (
    str.includes('ROOT') || 
    str.includes('ADMIN') || 
    str.includes('MASTER') || 
    str.includes('TGEX-ROOT') ||
    str.includes('ریشه')
  ) {
    return 0; // Root sponsor -> Direct children are Level 1 (A)
  }

  // Match Level A..T (e.g., Level A, Level B, Level C, etc.)
  const letterMatch = str.match(/LEVEL\s*([A-T])/i) || str.match(/\b([A-T])\b/i);
  if (letterMatch && letterMatch[1]) {
    const letter = letterMatch[1].toUpperCase();
    const idx = LEVEL_COMMISSION_RATES.findIndex(l => l.letter === letter);
    if (idx >= 0) return idx + 1; // 1 for A, 2 for B, 3 for C, etc.
  }

  // Match Persian/English numbers (e.g. سطح ۱, سطح ۲, Level 1, Level 2)
  const numberMatch = str.match(/سطح\s*(\d+)/) || str.match(/LEVEL\s*(\d+)/i);
  if (numberMatch && numberMatch[1]) {
    const num = parseInt(numberMatch[1], 10);
    if (num >= 1 && num <= 20) return num;
  }

  return 0;
}

export function getLevelCommissionRate(levelNumber: number): number {
  if (levelNumber < 1) return 0;
  const config = LEVEL_COMMISSION_RATES.find(l => l.levelNumber === levelNumber);
  return config ? config.rate : 0.05;
}

// ============================================================
// GLOBAL POSITION vs LOCAL NETWORK LEVEL
// ------------------------------------------------------------
// GLOBAL POSITION  = the member's absolute seat in the WHOLE TGEX Hybrid System.
//                    A -> Z (and beyond). NO 20-layer cap: the global structure
//                    keeps growing past Z with AA, AB, ... It is used ONLY to
//                    describe the member's place in the overall system, never to
//                    compute network depth or commission.
//
// LOCAL NETWORK LEVEL = the relative depth of a member inside ANOTHER member's
//                    personal (local) network: self = Level 1, direct downline =
//                    Level 2, ... This is what drives the 20-layer commission and
//                    it is capped at 20 (MAX_LOCAL_NETWORK_LEVELS).
// ============================================================
export const GLOBAL_POSITION_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
/** The 20-layer cap applies to the LOCAL network depth only — never to Global Position. */
export const MAX_LOCAL_NETWORK_LEVELS = 20;

/**
 * Global Position letter for a 1-based seat in the whole system.
 * 1 -> A, 2 -> B, ... 26 -> Z, 27 -> AA, ... (never capped).
 */
export function globalPositionLetterFromNumber(n: number): string {
  if (!Number.isFinite(n) || n < 1) return '';
  let num = Math.floor(n);
  let out = '';
  while (num > 0) {
    const rem = (num - 1) % 26;
    out = GLOBAL_POSITION_ALPHABET[rem] + out;
    num = Math.floor((num - 1) / 26);
  }
  return out;
}

/** Inverse of {@link globalPositionLetterFromNumber}: 'A' -> 1, 'Z' -> 26, 'AA' -> 27. */
export function globalPositionNumberFromLetter(letter?: string): number {
  const l = (letter || '').trim().toUpperCase();
  if (!l || !/^[A-Z]+$/.test(l)) return 0;
  let n = 0;
  for (const ch of l) n = n * 26 + (GLOBAL_POSITION_ALPHABET.indexOf(ch) + 1);
  return n;
}

/**
 * Resolves a member's Global Position NUMBER (1-based; 0 = apex/root) from their
 * stored fields. Prefers the explicit `globalPosition` letter, then the level
 * letter, then a numeric parse of the level string. Uncapped (values beyond 20
 * are valid — this is not a Local network level).
 */
export function resolveGlobalPositionNumber(user?: Partial<DbUserEntity> & Partial<User> | null): number {
  if (!user) return 0;
  const explicit = (user as any).globalPosition as string | undefined;
  const byLetter = globalPositionNumberFromLetter(explicit);
  if (byLetter > 0) return byLetter;
  const levelLetterNum = globalPositionNumberFromLetter((user as any).levelLetter);
  if (levelLetterNum > 0) return levelLetterNum;
  const levelStr = (user as any).level || (user as any).networkLevel || '';
  return resolveGlobalPositionNumberFromLevelString(levelStr);
}

/** Parses a Global Position number from a human label like 'سطح ۳ (Level C)' or 'جایگاه H'. */
export function resolveGlobalPositionNumberFromLevelString(levelStr?: string): number {
  if (!levelStr) return 0;
  const str = levelStr.toUpperCase();
  if (
    str.includes('ROOT') ||
    str.includes('ADMIN') ||
    str.includes('MASTER') ||
    str.includes('TGEX-ROOT') ||
    str.includes('ریشه')
  ) {
    return 0; // Apex root -> its direct children are Global Position A (1)
  }
  // 'LEVEL C' / 'جایگاه H' / bare single letter A..Z
  const letterMatch = str.match(/LEVEL\s*([A-Z])\b/i) || str.match(/جایگاه\s*([A-Z])\b/i) || str.match(/\b([A-Z])\b/);
  if (letterMatch && letterMatch[1]) {
    const n = globalPositionNumberFromLetter(letterMatch[1]);
    if (n > 0) return n;
  }
  // 'سطح ۳' / 'Level 3' — global numbers are not capped at 20.
  const numberMatch = str.match(/سطح\s*(\d+)/) || str.match(/LEVEL\s*(\d+)/i);
  if (numberMatch && numberMatch[1]) {
    const num = parseInt(numberMatch[1], 10);
    if (num >= 1) return num;
  }
  return 0;
}

/** Human-readable Global Position label, e.g. 'جایگاه C (Global Position C)'. */
export function formatGlobalPosition(user?: Partial<DbUserEntity> & Partial<User> | null): string {
  const n = resolveGlobalPositionNumber(user);
  if (n <= 0) return '';
  const letter = globalPositionLetterFromNumber(n);
  return `${letter} (جایگاه ${n})`;
}

/**
 * The TGEX Head / apex admin account. Registering with its referral code places
 * the member directly at Global Position 1 (A) and skips manual location
 * verification (they already sit on the apex's first seat).
 */
export const HEAD_ADMIN_USER_ID = 'DX-482917';

/** Persisted admin switch: whether the TGEX Head referral code may be used. Default: active. */
export const ADMIN_REFERRAL_SETTING_KEY = 'admin_referral_code_setting';

/** Reads the admin-referral switch. Defaults to ACTIVE when never configured. */
export function getAdminReferralActive(): boolean {
  const saved = getDoc<{ active?: boolean } | null>(ADMIN_REFERRAL_SETTING_KEY, null);
  return saved?.active !== false; // default active
}

/** Persists the admin-referral switch (active / deactive). */
export function setAdminReferralActive(active: boolean): void {
  setDoc(ADMIN_REFERRAL_SETTING_KEY, { active: !!active });
}

export function getUnlockedDownlineDepthForRank(rankStr?: string, userId?: string, email?: string, override?: string): number {
  let effectiveRank = override || rankStr || '';
  if (!override) {
    const byId = userId ? getStoredRankOverride(userId) : null;
    const byEmail = email ? getStoredRankOverride(email) : null;
    if (byId) effectiveRank = byId;
    else if (byEmail) effectiveRank = byEmail;
  }

  const lower = effectiveRank.toLowerCase();
  if (
    lower.includes('guide') ||
    lower.includes('راهنما') ||
    lower.includes('manager') ||
    lower.includes('مدیر') ||
    lower.includes('leader') ||
    lower.includes('راهبر')
  ) {
    return 20;
  }
  if (lower.includes('advisor') || lower.includes('مشاور')) return 15;
  if (lower.includes('trainer') || lower.includes('ترینر')) return 10;
  if (lower.includes('stager') || lower.includes('استیجر')) return 5;
  return 3; // Starter default: 3 downline tiers unlocked
}

export function getRequiredRankForRelativeTier(relativeTier: number): { id: string; fa: string; en: string } {
  if (relativeTier <= 3) return { id: 'rank_starter', fa: 'استارتر (Starter)', en: 'Starter' };
  if (relativeTier <= 5) return { id: 'rank_stager', fa: 'استیجر (Stager)', en: 'Stager' };
  if (relativeTier <= 10) return { id: 'rank_trainer', fa: 'ترینر (Trainer)', en: 'Trainer' };
  if (relativeTier <= 15) return { id: 'rank_advisor', fa: 'مشاور (Advisor)', en: 'Advisor' };
  return { id: 'rank_guide', fa: 'راهنما (Guide)', en: 'Guide' };
}

/**
 * Calculates inherited downline level and commission rate from a sponsor
 * - If sponsor is Root/Admin (Tier 0) -> new user becomes Level A (Level 1, 12%)
 * - If sponsor is on Level A (Level 1) -> new user becomes Level B (Level 2, 8%)
 * - If sponsor is on Level B (Level 2) -> new user becomes Level C (Level 3, 5%)
 * - If sponsor is on Level C (Level 3) -> new user becomes Level D (Level 4, 3.5%)
 * - ... and so on sequentially through Z and beyond.
 *
 * IMPORTANT: this computes the member's GLOBAL POSITION (their seat in the whole
 * TGEX Hybrid System). It is NOT a Local Network Level. The 20-layer cap does NOT
 * apply here — the global chain keeps growing past 20 (A..Z, then AA, AB, ...).
 * The 20-layer cap applies only to a member's LOCAL network depth, which is
 * computed relative to each beneficiary (see computeUserNetwork / getRelative20LevelsForUser).
 */
export function getLayerFromSponsor(sponsorUser: DbUserEntity | User | undefined): {
  networkLevel: string;
  rankName: string;
  levelLetter: string;
  levelNumber: number;
  commissionRate: number;
} {
  // Global Position of the sponsor (0 = apex/root). The child sits exactly one
  // seat deeper in the global chain — with NO 20-layer cap.
  const sponsorNumber = resolveGlobalPositionNumber(sponsorUser);
  const childNumber = sponsorNumber + 1;
  const letter = globalPositionLetterFromNumber(childNumber);
  const rateDef =
    childNumber <= LEVEL_COMMISSION_RATES.length
      ? LEVEL_COMMISSION_RATES[childNumber - 1]
      : LEVEL_COMMISSION_RATES[LEVEL_COMMISSION_RATES.length - 1];

  return {
    networkLevel: `سطح ${childNumber} (Level ${letter})`,
    rankName: `عضو لایه ${letter} (Level ${letter})`,
    levelLetter: letter,
    levelNumber: childNumber,
    commissionRate: rateDef.rate
  };
}

/**
 * THE 9 REAL SYSTEM USERS IN THE DATABASE
 * Follows the clean sequential hybrid multilevel referral architecture:
 * Admin/Root (Apex) -> Level A -> Level B -> Level C -> Level D ...
 */
export const SEED_REAL_USERS: DbUserEntity[] = [
  {
    id: 'DX-482917',
    fullName: 'TGEX Head',
    username: 'tgex_head',
    email: 'saman.karimian12@gmail.com',
    phone: '+989121112233',
    sponsorId: 'TGEX-ROOT',
    sponsorName: 'ریشه شبکه تیجکس (Tgex Root)',
    placementParentId: 'TGEX-ROOT-01',
    placementName: 'شاخه اصلی سیستم هیبرید (Root Node)',
    placementSide: 'center',
    rank: 'Platinum Executive (مدیر ارشد و ریشه شبکه)',
    level: 'ریشه سیستم هیبرید (Master Root)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2024-11-01 09:00',
    lastLogin: '2026-08-23 10:30'
  },
  {
    id: 'DX-102948',
    fullName: 'علی محمدی',
    username: 'ali_mohammadi',
    email: 'ali.mohammadi@gmail.com',
    phone: '+989123456789',
    sponsorId: 'DX-482917',
    sponsorName: 'TGEX Head',
    placementParentId: 'DX-482917',
    placementName: 'TGEX Head (شاخه چپ)',
    placementSide: 'left',
    rank: 'Gold Leader (رهبر طلایی - Level A)',
    level: 'سطح ۱ (Level A)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: 'TXj2k7U8g6H4Y1Nm9vL0pQ5wR3tZ8sB1aC',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-01-14 10:30',
    lastLogin: '2026-08-22 14:22'
  },
  {
    id: 'DX-772109',
    fullName: 'سارا امینی',
    username: 'sara_amini',
    email: 'sara.amini@techcorp.io',
    phone: '+989128883322',
    sponsorId: 'DX-482917',
    sponsorName: 'TGEX Head',
    placementParentId: 'DX-482917',
    placementName: 'TGEX Head (شاخه راست)',
    placementSide: 'right',
    rank: 'Silver Leader (رهبر نقره‌ای - Level A)',
    level: 'سطح ۱ (Level A)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x71C8363837918fbF326eB0D6F189F82088f12345',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-04-12 14:10',
    lastLogin: '2026-08-22 12:45'
  },
  {
    id: 'DX-449210',
    fullName: 'مهدی حسینی',
    username: 'mehdi_hoseini',
    email: 'ali.reza@gmail.com',
    phone: '+989351234567',
    sponsorId: 'DX-482917',
    sponsorName: 'TGEX Head',
    placementParentId: 'DX-482917',
    placementName: 'TGEX Head (شاخه میانی)',
    placementSide: 'center',
    rank: 'Bronze Leader (رهبر برنزی - Level A)',
    level: 'سطح ۱ (Level A)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x12B...445e',
    twoFactorEnabled: false,
    country: 'ایران',
    registrationDate: '2025-02-18 09:15',
    lastLogin: '2026-08-22 11:20'
  },
  {
    id: 'DX-551029',
    fullName: 'رضا کمالی',
    username: 'reza_kamali',
    email: 'reza.kamali@yahoo.com',
    phone: '+989354445566',
    sponsorId: 'DX-102948',
    sponsorName: 'علی محمدی',
    placementParentId: 'DX-102948',
    placementName: 'علی محمدی (شاخه راست)',
    placementSide: 'right',
    rank: 'Silver Leader (رهبر نقره‌ای - Level B)',
    level: 'سطح ۲ (Level B)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-03-20 18:45',
    lastLogin: '2026-08-21 19:40'
  },
  {
    id: 'DX-663910',
    fullName: 'پرهام شایان',
    username: 'parham_shayan',
    email: 'parham.sh@gmail.com',
    phone: '+989127771199',
    sponsorId: 'DX-772109',
    sponsorName: 'سارا امینی',
    placementParentId: 'DX-772109',
    placementName: 'سارا امینی (شاخه راست)',
    placementSide: 'right',
    rank: 'Bronze Leader (رهبر برنزی - Level B)',
    level: 'سطح ۲ (Level B)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x22C...990d',
    twoFactorEnabled: false,
    country: 'ایران',
    registrationDate: '2025-05-02 16:30',
    lastLogin: '2026-08-21 21:00'
  },
  {
    id: 'DX-331084',
    fullName: 'مریم کاظمی',
    username: 'maryam_kazemi',
    email: 'maryam.k@yahoo.com',
    phone: '+989352223344',
    sponsorId: 'DX-772109',
    sponsorName: 'سارا امینی',
    placementParentId: 'DX-772109',
    placementName: 'سارا امینی (شاخه چپ)',
    placementSide: 'left',
    rank: 'Bronze Leader (رهبر برنزی - Level B)',
    level: 'سطح ۲ (Level B)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x44D...112a',
    twoFactorEnabled: false,
    country: 'ایران',
    registrationDate: '2025-05-18 11:20',
    lastLogin: '2026-08-20 18:15'
  },
  {
    id: 'DX-809531',
    fullName: 'فرهاد نصیری',
    username: 'farhad_nasiri',
    email: 'unverified@tgex.io',
    phone: '+989120000099',
    sponsorId: 'DX-551029',
    sponsorName: 'رضا کمالی',
    placementParentId: 'DX-551029',
    placementName: 'رضا کمالی (شاخه چپ)',
    placementSide: 'left',
    rank: 'Member (عضو فعال - Level C)',
    level: 'سطح ۳ (Level C)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x33A...771e',
    twoFactorEnabled: false,
    country: 'ایران',
    registrationDate: '2026-08-19 07:00',
    lastLogin: '2026-08-23 09:10'
  },
  {
    id: 'DX-999000',
    fullName: 'کامران نجفی',
    username: 'kamran_najafi',
    email: 'disabled@tgex.io',
    phone: '+989129998877',
    sponsorId: 'DX-809531',
    sponsorName: 'فرهاد نصیری',
    placementParentId: 'DX-809531',
    placementName: 'فرهاد نصیری (شاخه چپ)',
    placementSide: 'left',
    rank: 'Member (عضو معلق - Level D)',
    level: 'سطح ۴ (Level D)',
    accountStatus: 'suspended',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: undefined,
    twoFactorEnabled: false,
    country: 'ایران',
    registrationDate: '2025-02-10 11:00',
    lastLogin: '2025-02-10 11:05'
  },
  {
    id: 'DX-518290',
    fullName: 'سینا ابراهیمی',
    username: 'sina_ebrahimi',
    email: 'sina.eb@gmail.com',
    phone: '+989125551122',
    sponsorId: 'DX-999000',
    sponsorName: 'کامران نجفی',
    placementParentId: 'DX-999000',
    placementName: 'شاخه توسعه ماتریس',
    placementSide: 'right',
    rank: 'Expansion Leader (رهبر توسعه - Level E)',
    level: 'سطح ۵ (Level E)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x55A...991e',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-06-01 10:00',
    lastLogin: '2026-08-20 14:00'
  },
  {
    id: 'DX-619283',
    fullName: 'نوید شمس',
    username: 'navid_shams',
    email: 'navid.shams@gmail.com',
    phone: '+989126662233',
    sponsorId: 'DX-518290',
    sponsorName: 'سینا ابراهیمی',
    placementParentId: 'DX-518290',
    placementName: 'سینا ابراهیمی (شاخه راست)',
    placementSide: 'right',
    rank: 'Regional Coordinator (هماهنگ‌کننده منطقه‌ای - Level F)',
    level: 'سطح ۶ (Level F)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x66B...882c',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-06-15 12:00',
    lastLogin: '2026-08-19 11:30'
  },
  {
    id: 'DX-728192',
    fullName: 'نگار یزدانی',
    username: 'negar_yazdani',
    email: 'negar.y@yahoo.com',
    phone: '+989127773344',
    sponsorId: 'DX-619283',
    sponsorName: 'نوید شمس',
    placementParentId: 'DX-619283',
    placementName: 'نوید شمس (شاخه چپ)',
    placementSide: 'left',
    rank: 'Accelerator Lead (شتاب‌دهنده شبکه - Level G)',
    level: 'سطح ۷ (Level G)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x77C...773d',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-07-02 09:30',
    lastLogin: '2026-08-18 16:20'
  },
  {
    id: 'DX-819203',
    fullName: 'حسام تقوی',
    username: 'hesam_taghavi',
    email: 'hesam.taghavi@gmail.com',
    phone: '+989128884455',
    sponsorId: 'DX-728192',
    sponsorName: 'نگار یزدانی',
    placementParentId: 'DX-728192',
    placementName: 'شاخه پایداری تیم',
    placementSide: 'right',
    rank: 'Core Leader (کانون پایداری تیم - Level H)',
    level: 'سطح ۸ (Level H)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x88D...664e',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-07-20 14:15',
    lastLogin: '2026-08-17 10:10'
  },
  {
    id: 'DX-918234',
    fullName: 'آرمان درخشان',
    username: 'arman_derakhshan',
    email: 'arman.d@gmail.com',
    phone: '+989129995566',
    sponsorId: 'DX-819203',
    sponsorName: 'حسام تقوی',
    placementParentId: 'DX-819203',
    placementName: 'باشگاه رهبران',
    placementSide: 'center',
    rank: 'Leadership Initiate (رهبر ورودی - Level I)',
    level: 'سطح ۹ (Level I)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x99E...555f',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-08-05 16:40',
    lastLogin: '2026-08-16 19:00'
  },
  {
    id: 'DX-109281',
    fullName: 'امیررضا صادقی',
    username: 'amirreza_sadeghi',
    email: 'amirreza.s@gmail.com',
    phone: '+989121116677',
    sponsorId: 'DX-918234',
    sponsorName: 'آرمان درخشان',
    placementParentId: 'DX-918234',
    placementName: 'معماران ساختار',
    placementSide: 'right',
    rank: 'Structure Architect (معمار ساختار - Level J)',
    level: 'سطح ۱۰ (Level J)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x10F...446a',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-08-25 11:20',
    lastLogin: '2026-08-15 15:45'
  },
  {
    id: 'DX-119283',
    fullName: 'پگاه نوری',
    username: 'pegah_noori',
    email: 'pegah.noori@yahoo.com',
    phone: '+989122227788',
    sponsorId: 'DX-109281',
    sponsorName: 'امیررضا صادقی',
    placementParentId: 'DX-109281',
    placementName: 'استراتژیست‌های کلان',
    placementSide: 'left',
    rank: 'Macro Strategist (استراتژیست کلان - Level K)',
    level: 'سطح ۱۱ (Level K)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x11A...337b',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-09-10 13:10',
    lastLogin: '2026-08-14 09:30'
  },
  {
    id: 'DX-128392',
    fullName: 'دانیال اکبری',
    username: 'danial_akbari',
    email: 'danial.ak@gmail.com',
    phone: '+989123338899',
    sponsorId: 'DX-119283',
    sponsorName: 'پگاه نوری',
    placementParentId: 'DX-119283',
    placementName: 'پیشگامان ارشد',
    placementSide: 'right',
    rank: 'Senior Pioneer (پیشگام ارشد - Level L)',
    level: 'سطح ۱۲ (Level L)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x12B...228c',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-09-28 17:50',
    lastLogin: '2026-08-13 18:20'
  },
  {
    id: 'DX-139281',
    fullName: 'نیلوفر رستمی',
    username: 'niloufar_rostami',
    email: 'niloufar.r@gmail.com',
    phone: '+989124449900',
    sponsorId: 'DX-128392',
    sponsorName: 'دانیال اکبری',
    placementParentId: 'DX-128392',
    placementName: 'مدیران اجرایی ماتریس',
    placementSide: 'left',
    rank: 'Executive Director (مدیر اجرایی - Level M)',
    level: 'سطح ۱۳ (Level M)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x13C...119d',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-10-14 10:00',
    lastLogin: '2026-08-12 11:00'
  },
  {
    id: 'DX-149281',
    fullName: 'میلاد خسروی',
    username: 'milad_khosravi',
    email: 'milad.kh@gmail.com',
    phone: '+989125550011',
    sponsorId: 'DX-139281',
    sponsorName: 'نیلوفر رستمی',
    placementParentId: 'DX-139281',
    placementName: 'مدیران ارشد توسعه',
    placementSide: 'right',
    rank: 'Senior Development Director (مدیر ارشد توسعه - Level N)',
    level: 'سطح ۱۴ (Level N)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x14D...001e',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-11-02 15:30',
    lastLogin: '2026-08-11 14:15'
  },
  {
    id: 'DX-159281',
    fullName: 'مهسا غفاری',
    username: 'mahsa_ghaffari',
    email: 'mahsa.gh@yahoo.com',
    phone: '+989126661122',
    sponsorId: 'DX-149281',
    sponsorName: 'میلاد خسروی',
    placementParentId: 'DX-149281',
    placementName: 'مدیریت منطقه‌ای',
    placementSide: 'left',
    rank: 'Regional Director (مدیر منطقه‌ای - Level O)',
    level: 'سطح ۱۵ (Level O)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x15E...992f',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-11-20 09:15',
    lastLogin: '2026-08-10 16:40'
  },
  {
    id: 'DX-169281',
    fullName: 'آرش جهانگیری',
    username: 'arash_jahangiri',
    email: 'arash.j@gmail.com',
    phone: '+989127772233',
    sponsorId: 'DX-159281',
    sponsorName: 'مهسا غفاری',
    placementParentId: 'DX-159281',
    placementName: 'شورای عالی مدیریت',
    placementSide: 'right',
    rank: 'Grand Executive (مدیر عالی‌رتبه - Level P)',
    level: 'سطح ۱۶ (Level P)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x16F...883a',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-12-05 12:45',
    lastLogin: '2026-08-09 13:00'
  },
  {
    id: 'DX-179281',
    fullName: 'شیدا مرادی',
    username: 'sheida_moradi',
    email: 'sheida.m@gmail.com',
    phone: '+989128883344',
    sponsorId: 'DX-169281',
    sponsorName: 'آرش جهانگیری',
    placementParentId: 'DX-169281',
    placementName: 'سفیران عالی پلتفرم',
    placementSide: 'center',
    rank: 'Platform Ambassador (سفیر عالی پلتفرم - Level Q)',
    level: 'سطح ۱۷ (Level Q)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x17A...774b',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2025-12-22 14:00',
    lastLogin: '2026-08-08 17:30'
  },
  {
    id: 'DX-189281',
    fullName: 'سروش بهرامی',
    username: 'soroush_bahrami',
    email: 'soroush.b@yahoo.com',
    phone: '+989129994455',
    sponsorId: 'DX-179281',
    sponsorName: 'شیدا مرادی',
    placementParentId: 'DX-179281',
    placementName: 'معتمدان کلان شبکه',
    placementSide: 'right',
    rank: 'Network Trustee (معتمد کلان شبکه - Level R)',
    level: 'سطح ۱۸ (Level R)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x18B...665c',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2026-01-10 11:30',
    lastLogin: '2026-08-07 10:15'
  },
  {
    id: 'DX-199281',
    fullName: 'کیانوش پیروزی',
    username: 'kianoush_pirouzi',
    email: 'kianoush.p@gmail.com',
    phone: '+989121115566',
    sponsorId: 'DX-189281',
    sponsorName: 'سروش بهرامی',
    placementParentId: 'DX-189281',
    placementName: 'هیئت امنای شبکه',
    placementSide: 'left',
    rank: 'Trustee Board Senior (عضو ارشد هیئت امنا - Level S)',
    level: 'سطح ۱۹ (Level S)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x19C...556d',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2026-02-01 16:00',
    lastLogin: '2026-08-06 12:20'
  },
  {
    id: 'DX-209281',
    fullName: 'کیارش تهرانی',
    username: 'kiarash_tehrani',
    email: 'kiarash.t@tgex.io',
    phone: '+989122226677',
    sponsorId: 'DX-199281',
    sponsorName: 'کیانوش پیروزی',
    placementParentId: 'DX-199281',
    placementName: 'نقطه اوج ماتریس تیجکس',
    placementSide: 'center',
    rank: 'Titan Sovereign (نقطه اوج ماتریس - Level T Titan)',
    level: 'سطح ۲۰ (Level T)',
    accountStatus: 'active',
    volumeUsdt: 0,
    profitUsdt: 0,
    totalEarningsUsdt: 0,
    currentMonthEarningsUsdt: 0,
    walletAddress: '0x20D...447e',
    twoFactorEnabled: true,
    country: 'ایران',
    registrationDate: '2026-02-15 18:30',
    lastLogin: '2026-08-05 14:00'
  }
];

export const SEED_WITHDRAWAL_REQUESTS: WithdrawalRequest[] = [
  {
    id: 'wreq_101',
    userId: 'DX-482917',
    userFullName: 'TGEX Head',
    username: 'tgex_head',
    userEmail: 'saman.karimian12@gmail.com',
    walletAddress: 'TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    walletLink: 'https://tronscan.org/#/address/TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t',
    networkType: 'TRC20 (USDT)',
    amountUsdt: 250,
    submittedAtPersian: '۱۴۰۵/۰۶/۰۲ - ساعت ۱۸:۳۵',
    submittedAtIso: '2026-08-23T18:35:00Z',
    status: 'pending',
  },
  {
    id: 'wreq_102',
    userId: 'DX-102948',
    userFullName: 'علی محمدی',
    username: 'ali_mohammadi',
    userEmail: 'ali.mohammadi@gmail.com',
    walletAddress: 'TXj2k7U8g6H4Y1Nm9vL0pQ5wR3tZ8sB1aC',
    walletLink: 'https://tronscan.org/#/address/TXj2k7U8g6H4Y1Nm9vL0pQ5wR3tZ8sB1aC',
    networkType: 'TRC20 (USDT)',
    amountUsdt: 145,
    submittedAtPersian: '۱۴۰۵/۰۶/۰۱ - ساعت ۱۴:۲۰',
    submittedAtIso: '2026-08-22T14:20:00Z',
    status: 'approved',
    reviewedByAdminEmail: 'financial@tgex.io',
    reviewedAtPersian: '۱۴۰۵/۰۶/۰۱ - ساعت ۱۶:۰۰',
    txHash: '0x9482bf...318e'
  },
  {
    id: 'wreq_103',
    userId: 'DX-772109',
    userFullName: 'سارا امینی',
    username: 'sara_amini',
    userEmail: 'sara.amini@techcorp.io',
    walletAddress: '0x71C8363837918fbF326eB0D6F189F82088f12345',
    walletLink: 'https://etherscan.io/address/0x71C8363837918fbF326eB0D6F189F82088f12345',
    networkType: 'ERC20 (USDT)',
    amountUsdt: 320.5,
    submittedAtPersian: '۱۴۰۵/۰۵/۳۰ - ساعت ۱۱:۱۵',
    submittedAtIso: '2026-08-21T11:15:00Z',
    status: 'rejected',
    rejectionReason: 'آدرس ولت ثبت شده متعلق به شبکه اتریوم است در حالی که درخواست با شبکه ترون ثبت شده بود.',
    reviewedByAdminEmail: 'compliance@tgex.io',
    reviewedAtPersian: '۱۴۰۵/۰۵/۳۰ - ساعت ۱۳:۳۰'
  },
  {
    id: 'wreq_104',
    userId: 'DX-551029',
    userFullName: 'رضا کمالی',
    username: 'reza_kamali',
    userEmail: 'reza.kamali@yahoo.com',
    walletAddress: 'TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
    walletLink: 'https://tronscan.org/#/address/TQn9Y2khEsLJW1ChVWFMSMeRDow5KcbLSE',
    networkType: 'TRC20 (USDT)',
    amountUsdt: 88.75,
    submittedAtPersian: '۱۴۰۵/۰۶/۰۲ - ساعت ۱۰:۴۵',
    submittedAtIso: '2026-08-23T10:45:00Z',
    status: 'pending'
  }
];

const STORAGE_UNIFIED_DB_KEY = 'tgex_unified_relational_db_v3';
const STORAGE_WITHDRAWALS_KEY = 'tgex_withdrawals_requests_db_v1';
const STORAGE_DELETED_USER_IDS_KEY = 'tgex_deleted_user_ids_v1';
const STORAGE_DB_INITIALIZED_KEY = 'tgex_unified_db_initialized_v3';

/** Settlement period key (`YYYY-MM`, ماده ۱۸: one calendar month) — single-sourced in the engine. */
export { settlementPeriodKey };

/**
 * Callex sends a CUMULATIVE copytrade profit (it keeps doing total += period_profit).
 * This period's profit is therefore (cumulativeNow - cumulativeAtLastRound). Deltas
 * accumulate while we stay in the same settlement period and reset when a new period
 * begins, so repeated admin refreshes never erase an already-applied period.
 */
export function computePeriodProfit(
  cumulativeNow: number,
  prevCumulative: number,
  existingPeriodProfit: number,
  lastPeriodKey: string | null | undefined,
  periodKey: string
): { periodProfit: number; cumulative: number; prevCumulative: number; lastPeriodKey: string } {
  const round2 = (n: number) => Math.round((Number(n) || 0) * 100) / 100;
  const cumulative = round2(Math.max(0, cumulativeNow));
  const prev = round2(Math.max(0, prevCumulative));
  const delta = Math.max(0, round2(cumulative - prev));
  const samePeriod = !!lastPeriodKey && lastPeriodKey === periodKey;
  const periodProfit = samePeriod ? round2((existingPeriodProfit || 0) + delta) : delta;
  return { periodProfit, cumulative, prevCumulative: cumulative, lastPeriodKey: periodKey };
}

export function getPersianDateTimeNow(): string {
  try {
    const now = new Date();
    const formatter = new Intl.DateTimeFormat('fa-IR', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    });
    return formatter.format(now).replace(',', ' - ساعت');
  } catch {
    return '۱۴۰۵/۰۶/۰۲ - ساعت ۱۸:۳۵';
  }
}

/**
 * One row of the admin "branch & network earnings" table: who sits under whom
 * (sponsor + placement branch) and how much commission this member earns FROM
 * the network, split by matrix / direct / leadership-pool, straight from the
 * shared commission engine so it matches the ledger exactly.
 */
export interface NetworkEarningsRow {
  id: string;
  fullName: string;
  username: string;
  email: string;
  rank: string;
  level: string;
  accountStatus: string;
  sponsorId: string;
  sponsorName: string;
  placementParentId: string;
  placementName: string;
  directReferralsCount: number;
  networkSize: number;
  eligible: boolean;
  matrixCommissionUsdt: number;
  directCommissionUsdt: number;
  leadershipPoolUsdt: number;
  totalCommissionUsdt: number;
  /** Structural depth in the PLACEMENT tree (0 = apex root). */
  depth: number;
  /** Human-readable placement ancestry, root → self. */
  branchPath: string;
}

/**
 * Pure join used by `getNetworkEarningsTable`, separated so it can be tested
 * without a live cache. Given the roster and the engine result it computes each
 * member's placement depth, subtree size, sponsor/placement labels and the
 * commission they earn from the network (matrix + direct + leadership pool).
 */
export function buildNetworkEarningsRows(
  users: DbUserEntity[],
  result: SystemCommissionResult
): NetworkEarningsRow[] {
  const byId = new Map(users.map(u => [u.id, u]));

  // Placement-tree children (the structural "branch").
  const childrenOf = new Map<string, DbUserEntity[]>();
  for (const u of users) {
    const pid = u.placementParentId;
    if (!pid) continue;
    if (!childrenOf.has(pid)) childrenOf.set(pid, []);
    childrenOf.get(pid)!.push(u);
  }

  // Subtree size (downline count), memoised and cycle-safe.
  const subtreeSize = new Map<string, number>();
  const sizeOf = (id: string, stack: Set<string>): number => {
    if (subtreeSize.has(id)) return subtreeSize.get(id)!;
    if (stack.has(id)) return 0;
    stack.add(id);
    let total = 0;
    for (const c of childrenOf.get(id) || []) {
      total += 1 + sizeOf(c.id, stack);
    }
    stack.delete(id);
    subtreeSize.set(id, total);
    return total;
  };
  for (const u of users) {
    if (!u.placementParentId || !byId.has(u.placementParentId)) {
      sizeOf(u.id, new Set());
    }
  }

  // Structural depth = distance from the placement apex root.
  const depthCache = new Map<string, number>();
  const depthFor = (u: DbUserEntity): number => {
    const cached = depthCache.get(u.id);
    if (cached !== undefined) return cached;
    let depth = 0;
    let cur: DbUserEntity | undefined = u;
    const seen = new Set<string>();
    while (cur && cur.placementParentId && byId.has(cur.placementParentId) && !seen.has(cur.id)) {
      seen.add(cur.id);
      cur = byId.get(cur.placementParentId);
      depth += 1;
    }
    depthCache.set(u.id, depth);
    return depth;
  };

  const pathFor = (u: DbUserEntity): string => {
    const names: string[] = [];
    let cur: DbUserEntity | undefined = u;
    const seen = new Set<string>();
    while (cur && !seen.has(cur.id)) {
      seen.add(cur.id);
      names.unshift(cur.fullName || cur.username || cur.id);
      cur = cur.placementParentId ? byId.get(cur.placementParentId) : undefined;
    }
    return names.join(' › ');
  };

  // Direct-referral counts by sponsor id (one pass).
  const directCounts = new Map<string, number>();
  for (const u of users) {
    if (u.sponsorId) directCounts.set(u.sponsorId, (directCounts.get(u.sponsorId) || 0) + 1);
  }

  return users.map(u => {
    const c = result.users.get(u.id);
    const sponsor = u.sponsorId ? byId.get(u.sponsorId) : undefined;
    const placement = u.placementParentId ? byId.get(u.placementParentId) : undefined;
    return {
      id: u.id,
      fullName: u.fullName,
      username: u.username,
      email: u.email,
      rank: u.rank,
      level: u.level,
      accountStatus: u.accountStatus,
      sponsorId: u.sponsorId || '',
      sponsorName: u.sponsorName || sponsor?.fullName || '',
      placementParentId: u.placementParentId || '',
      placementName: u.placementName || placement?.fullName || '',
      directReferralsCount: directCounts.get(u.id) || 0,
      networkSize: subtreeSize.get(u.id) ?? 0,
      eligible: c?.eligible ?? false,
      matrixCommissionUsdt: c?.matrixCommissionUsdt ?? 0,
      directCommissionUsdt: c?.directCommissionUsdt ?? 0,
      leadershipPoolUsdt: c?.leadershipPoolUsdt ?? 0,
      totalCommissionUsdt: c?.totalCommissionUsdt ?? 0,
      depth: depthFor(u),
      branchPath: pathFor(u)
    };
  });
}

class DatabaseService {
  private getDeletedKeys(): string[] {
    return _cache.deletedKeys;
  }

  private saveDeletedKeys(keys: string[]): void {
    _cache.deletedKeys = Array.from(new Set(keys.map(k => k.toLowerCase())));
    persistDeletedKeysLocal(_cache.deletedKeys);
  }

  isUserDeleted(idOrEmail: string): boolean {
    if (!idOrEmail) return false;
    const q = idOrEmail.trim().toLowerCase();
    const clean = q.replace(/^usr_/, '').replace(/^dx-/, '').replace(/^tgex-/, '');
    const deleted = new Set(this.getDeletedKeys());
    return (
      deleted.has(q) ||
      (clean.length > 0 && (deleted.has(clean) || deleted.has(`dx-${clean}`) || deleted.has(`usr_${clean}`)))
    );
  }

  private markUserDeleted(keys: string[]): void {
    const current = new Set(this.getDeletedKeys());
    keys.filter(Boolean).forEach(k => {
      const clean = k.trim().toLowerCase();
      current.add(clean);
      if (_cache.serverBacked) void dbClient.deleteUser(clean);
    });
    this.saveDeletedKeys(Array.from(current));
  }

  private unmarkUserDeleted(keys: string[]): void {
    const toRemove = new Set(keys.filter(Boolean).map(k => k.trim().toLowerCase()));
    if (toRemove.size === 0) return;
    const filtered = this.getDeletedKeys().filter(k => !toRemove.has(k));
    this.saveDeletedKeys(filtered);
    // Mirror the tombstone removal server-side; otherwise the snapshot re-hydrates
    // the tombstone and the re-added user disappears again on the next reload.
    if (_cache.serverBacked) void dbClient.restoreUsers(Array.from(toRemove));
  }

  /**
   * Loads all real users from local database storage
   */
  getUsers(): DbUserEntity[] {
    // Once hydrated, the server SQL store is authoritative.
    if (_cache.hydrated) {
      const deletedSet = new Set(_cache.deletedKeys);
      return _cache.users.filter(
        u => !deletedSet.has((u.id || '').toLowerCase()) && !deletedSet.has((u.email || '').toLowerCase())
      );
    }

    // Pre-hydration fallback (server unreachable): seed data only, read-only.
    // No localStorage is used as a store anymore.
    const deletedSet = new Set(this.getDeletedKeys());
    const isDeletedEntity = (u: DbUserEntity) =>
      deletedSet.has(u.id.toLowerCase()) || deletedSet.has(u.email.toLowerCase());

    const hasStoredKey = false;
    const isInitialized = false;
    let users: DbUserEntity[] = SEED_REAL_USERS.filter(s => !isDeletedEntity(s));

    // Reset all users rank (except root) to the first rank 'استارتر (Starter)' per user request
    let updated = !isInitialized;
    users = users.map(u => {
      const isRoot = u.id === 'DX-482917' || u.id === 'TGEX-ROOT';
      if (!isRoot && u.rank !== 'استارتر (Starter)') {
        updated = true;
        return { ...u, rank: 'استارتر (Starter)' };
      }
      return u;
    });

    const activeSeedUsers = SEED_REAL_USERS.filter(s => !isDeletedEntity(s));
    const aliUser = users.find(u => u.id === 'DX-102948');
    const hasAllActiveSeedUsers = activeSeedUsers.every(s => users.some(p => p.id === s.id));
    if (!hasAllActiveSeedUsers || (aliUser && aliUser.level !== 'سطح ۱ (Level A)')) {
      const merged = activeSeedUsers.concat(
        users.filter(p => !activeSeedUsers.some(s => s.id === p.id))
      );
      users = merged.map(u => {
        const isRoot = u.id === 'DX-482917' || u.id === 'TGEX-ROOT';
        if (!isRoot) return { ...u, rank: 'استارتر (Starter)' };
        return u;
      });
      updated = true;
    }

    // Server SQL store is authoritative; this seed fallback is read-only and
    // is only reached if the snapshot has not been hydrated yet.
    void updated;

    return users;
  }

  saveUsers(users: DbUserEntity[]): void {
    _cache.users = users;
    persistUsersLocal(users);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('tgex_db_updated'));
      window.dispatchEvent(new Event('tgex_database_updated'));
    }
    // Persist to the server SQL store only when it is the active backend.
    // On static hosting the localStorage mirror above is the store.
    if (_cache.serverBacked) void dbClient.pushUsers(users);
  }

  /**
   * Strict validation of a Referral (Sponsor) Code against all users in the system
   */
  validateReferralCode(code: string): {
    valid: boolean;
    user?: DbUserEntity;
    error?: string;
  } {
    if (!code || !code.trim()) {
      return { valid: false, error: 'وارد کردن کد معرف الزامی است.' };
    }

    const trimmed = code.trim();

    // Special Root bypass for apex network initialization if needed
    const isRootAlias =
      trimmed.toUpperCase() === 'ROOT' ||
      trimmed.toUpperCase() === 'TGEX-ROOT' ||
      trimmed.toUpperCase() === HEAD_ADMIN_USER_ID;
    const matchedUser = isRootAlias ? this.getUserById(HEAD_ADMIN_USER_ID) : this.getUserById(trimmed);
    if (!matchedUser) {
      return { 
        valid: false, 
        error: `کد معرف «${trimmed}» در سامانه تیجکس یافت نشد. لطفاً کد معرف واقعی حامی خود را بررسی و مجدداً وارد فرمایید.` 
      };
    }

    // The TGEX Head (admin) referral code can be switched off from the admin panel.
    if (matchedUser.id === HEAD_ADMIN_USER_ID && !getAdminReferralActive()) {
      return {
        valid: false,
        error: 'استفاده از کد معرف مدیر (TGEX Head) در حال حاضر توسط مدیریت غیرفعال شده است.'
      };
    }

    if (matchedUser.accountStatus === 'suspended') {
      return {
        valid: false,
        error: `حساب کاربری معرف «${matchedUser.fullName}» در حال حاضر غیرفعال/مسدود است. لطفاً از کد معرف دیگری استفاده فرمایید.`
      };
    }

    return { valid: true, user: matchedUser };
  }

  /**
   * Strict validation of an Apply / Placement Code against all tree nodes in the system
   */
  validatePlacementCode(code: string): {
    valid: boolean;
    user?: DbUserEntity;
    error?: string;
  } {
    if (!code || !code.trim()) {
      return { valid: false, error: 'وارد کردن کد جایگاه / اپلای الزامی است.' };
    }

    const trimmed = code.trim();

    // Direct match with any registered user or tree parent
    if (trimmed.toUpperCase() === 'ROOT' || trimmed.toUpperCase() === 'TGEX-ROOT' || trimmed.toUpperCase() === 'TGEX-ROOT-01') {
      const rootUser = this.getUserById('DX-482917');
      if (rootUser) {
        return { valid: true, user: rootUser };
      }
    }

    const matchedUser = this.getUserById(trimmed);
    if (!matchedUser) {
      return { 
        valid: false, 
        error: `کد جایگاه / اپلای «${trimmed}» در سامانه معتبر نیست. لطفاً کد گره یا شناسه جایگاه بالادست خود را صحیح وارد نمایید.` 
      };
    }

    return { valid: true, user: matchedUser };
  }

  /**
   * Gets a clean list of all real active referral codes for the guide
   */
  getRealActiveReferralGuides() {
    const users = this.getUsers().filter(u => u.accountStatus === 'active');
    return users.map(u => ({
      id: u.id,
      referralCode: formatReferralCode(u.id),
      cleanCode: formatReferralCode(u.id),
      fullName: u.fullName,
      username: u.username,
      level: u.level,
      rank: u.rank,
      email: u.email
    }));
  }

  /**
   * Flexible User Lookup: Matches ID (with or without DX-/usr_), username, or email
   */
  getUserById(idOrEmail: string): DbUserEntity | undefined {
    if (!idOrEmail) return undefined;
    const users = this.getUsers();
    const query = idOrEmail.trim().toLowerCase();
    const cleanId = query.replace('usr_', '').replace('dx-', '').replace('tgex-', '');

    return users.find(u => {
      const uId = u.id.toLowerCase();
      const uCleanId = uId.replace('usr_', '').replace('dx-', '').replace('tgex-', '');
      const uEmail = u.email.toLowerCase();
      const uUsername = u.username.toLowerCase();

      return (
        uId === query ||
        uCleanId === cleanId ||
        uEmail === query ||
        uUsername === query ||
        uId === `dx-${cleanId}` ||
        uId === `usr_${cleanId}`
      );
    });
  }

  /**
   * Traces the complete upline sponsorship chain from a user up to Root
   */
  getUplineChain(userId: string): {
    id: string;
    fullName: string;
    username: string;
    level: string;
    rank: string;
    referralCode: string;
  }[] {
    const chain: {
      id: string;
      fullName: string;
      username: string;
      level: string;
      rank: string;
      referralCode: string;
    }[] = [];

    let current = this.getUserById(userId);
    const visited = new Set<string>();

    while (current && current.sponsorId && !visited.has(current.id)) {
      visited.add(current.id);
      if (
        current.sponsorId === 'TGEX-ROOT' || 
        current.sponsorId.toUpperCase().includes('ROOT')
      ) {
        chain.unshift({
          id: 'TGEX-ROOT',
          fullName: 'ریشه پلتفرم تیجکس (Tgex Master Root)',
          username: 'tgex_root',
          level: 'ریشه کل (Apex)',
          rank: 'Global Master Root',
          referralCode: 'ROOT'
        });
        break;
      }

      const sponsor = this.getUserById(current.sponsorId);
      if (sponsor) {
        chain.unshift({
          id: sponsor.id,
          fullName: sponsor.fullName,
          username: sponsor.username,
          level: sponsor.level,
          rank: sponsor.rank,
          referralCode: formatReferralCode(sponsor.id)
        });
        current = sponsor;
      } else {
        chain.unshift({
          id: current.sponsorId,
          fullName: current.sponsorName || 'حامی ارشد',
          username: current.sponsorId,
          level: 'اسپانسر مستقیم',
          rank: 'Sponsor',
          referralCode: formatReferralCode(current.sponsorId)
        });
        break;
      }
    }

    return chain;
  }

  /**
   * Retrieves direct referrals with enriched hybrid metrics
   */
  getDirectReferralsDetailed(userId: string) {
    const directs = this.getDirectReferrals(userId);
    return directs.map(d => {
      const subtree = this.getSubtreeUsers(d.id);
      return {
        ...d,
        downlineCount: subtree.length,
        activeDownlineCount: subtree.filter(s => s.accountStatus === 'active').length,
        referralCode: formatReferralCode(d.id)
      };
    });
  }

  getUserByEmail(email: string): DbUserEntity | undefined {
    if (!email) return undefined;
    const users = this.getUsers();
    return users.find(u => u.email.toLowerCase() === email.trim().toLowerCase());
  }

  upsertUser(user: DbUserEntity): void {
    const cleanNum = user.id.replace(/^usr_/i, '').replace(/^dx-/i, '');
    this.unmarkUserDeleted([user.id, user.email, cleanNum, `dx-${cleanNum}`, `usr_${cleanNum}`]);
    const users = this.getUsers();
    const idx = users.findIndex(u => 
      u.id === user.id || 
      u.email.toLowerCase() === user.email.toLowerCase() ||
      u.id.replace('usr_', '').replace('DX-', '') === user.id.replace('usr_', '').replace('DX-', '')
    );
    if (idx >= 0) {
      users[idx] = { ...users[idx], ...user };
    } else {
      users.push(user);
    }
    this.saveUsers(users);
  }

  /**
   * Resolves the permanent sponsor (from the referral code) and the structural
   * placement parent.
   *
   * ماده ۹ / Article 9: a member holds at most {@link MAX_DIRECT_PLACEMENT_SLOTS}
   * direct frontline placement slots. From referral 21 onward the node is placed
   * by BFS Spillover below the sponsor's frontline — the permanent `sponsorId`
   * is never changed. This method DELEGATES to the single shared engine helper
   * (`resolvePlacementParent`) so registration and the commission engine can
   * never diverge on the spillover rule.
   *
   * @param users optional roster override (batch flows / tests). When omitted the
   *              hydrated user store is used.
   */
  resolveSponsorAndPlacement(
    referralCode?: string,
    placementCode?: string,
    users: DbUserEntity[] = this.getUsers()
  ): {
    sponsorId: string;
    sponsorName: string;
    sponsorUser: DbUserEntity;
    placementParentId: string;
    placementName: string;
    placementSide: 'left' | 'center' | 'right';
  } {
    const findUser = (ref?: string): DbUserEntity | undefined => {
      if (!ref || !ref.trim()) return undefined;
      const key = ref.trim().toLowerCase();
      return users.find(
        u =>
          (u.id || '').toLowerCase() === key ||
          (u.email || '').toLowerCase() === key ||
          (u.username || '').toLowerCase() === key
      );
    };

    const sponsor = findUser(referralCode) || users.find(u => u.id === 'DX-482917') || users[0];
    if (!sponsor) {
      // Empty roster: keep the caller-supplied code as both sponsor and placement
      // so registration can still persist a self-consistent row.
      const fallback = (referralCode || 'TGEX-ROOT').trim() || 'TGEX-ROOT';
      return {
        sponsorId: fallback,
        sponsorName: fallback,
        sponsorUser: undefined as unknown as DbUserEntity,
        placementParentId: fallback,
        placementName: fallback,
        placementSide: 'center'
      };
    }

    let placementParentId = sponsor.id;
    let placementName = sponsor.fullName;

    const explicitPlacement = findUser(placementCode);
    if (explicitPlacement) {
      placementParentId = explicitPlacement.id;
      placementName = explicitPlacement.fullName;
    } else {
      // Single shared BFS Spillover rule (Article 9) — same helper the engine uses.
      const resolved = resolvePlacementParent(users, sponsor.id);
      if (resolved !== sponsor.id) {
        const parent = users.find(u => u.id === resolved);
        placementParentId = resolved;
        placementName = parent ? `${parent.fullName} (Spillover)` : resolved;
      }
    }

    // Deterministic structural side (display field only — not a payout rule).
    const existingSiblings = getPlacementChildren(users, placementParentId).length;
    const sides: Array<'left' | 'center' | 'right'> = ['left', 'center', 'right'];
    const placementSide = sides[existingSiblings % sides.length];

    return {
      sponsorId: sponsor.id,
      sponsorName: sponsor.fullName,
      sponsorUser: sponsor,
      placementParentId,
      placementName,
      placementSide
    };
  }

  /**
   * Direct Referrals Query: Finds all users who were sponsored directly by sponsorId
   * (Matches multiple ID formats: DX-482917, usr_482917, 482917, or username)
   */
  getDirectReferrals(sponsorIdOrUsername: string): DbUserEntity[] {
    if (!sponsorIdOrUsername) return [];
    const users = this.getUsers();
    const cleanKey = sponsorIdOrUsername.toLowerCase().replace('usr_', '').replace('dx-', '').replace('tgex-', '');

    return users.filter(u => {
      if (!u.sponsorId) return false;
      const sId = u.sponsorId.toLowerCase();
      const sClean = sId.replace('usr_', '').replace('dx-', '').replace('tgex-', '');
      return (
        sId === sponsorIdOrUsername.toLowerCase() ||
        sClean === cleanKey ||
        (u.sponsorName && u.sponsorName.toLowerCase() === sponsorIdOrUsername.toLowerCase())
      );
    });
  }

  /** True when the given code resolves to the TGEX Head (admin) account. */
  isAdminReferralCode(code?: string): boolean {
    if (!code || !code.trim()) return false;
    const u = this.getUserById(code.trim());
    return !!u && u.id === HEAD_ADMIN_USER_ID;
  }

  /**
   * How many members joined using the TGEX Head (admin) referral code — directly
   * sponsored by the Head. Used by the admin panel referral counter.
   */
  getAdminReferralUsageCount(): number {
    return this.getDirectReferrals(HEAD_ADMIN_USER_ID).length;
  }

  /** Whether the TGEX Head (admin) referral code may currently be used. Default: active. */
  getAdminReferralActive(): boolean {
    return getAdminReferralActive();
  }

  /** Enable / disable the TGEX Head (admin) referral code. */
  setAdminReferralActive(active: boolean): void {
    setAdminReferralActive(active);
  }

  /**
   * Tree Subtree Query: Recursively retrieves all downline nodes under a parent placement
   */
  getSubtreeUsers(rootId: string): DbUserEntity[] {
    const users = this.getUsers();
    const rootUser = this.getUserById(rootId);
    if (!rootUser) return [];

    const result: DbUserEntity[] = [];
    const queue: string[] = [rootUser.id];
    const visited = new Set<string>([rootUser.id]);

    while (queue.length > 0) {
      const currentId = queue.shift()!;
      const cleanCurrent = currentId.toLowerCase().replace('usr_', '').replace('dx-', '');
      
      const children = users.filter(u => {
        if (visited.has(u.id)) return false;
        const pId = (u.placementParentId || '').toLowerCase();
        const pClean = pId.replace('usr_', '').replace('dx-', '');
        return (
          pId === currentId.toLowerCase() ||
          (pClean === cleanCurrent && cleanCurrent.length > 3)
        );
      });

      for (const child of children) {
        visited.add(child.id);
        result.push(child);
        queue.push(child.id);
      }
    }

    return result;
  }

  private getRankApprovalRecords(): RankApprovalRecord[] {
    try {
      const doc = getDoc<{ records?: RankApprovalRecord[] } | RankApprovalRecord[]>(
        RANK_APPROVALS_DOC_KEY,
        { records: [] }
      );
      if (Array.isArray(doc)) return doc.filter(r => r && r.rankId);
      if (doc && typeof doc === 'object' && Array.isArray((doc as any).records)) {
        return ((doc as any).records as RankApprovalRecord[]).filter(r => r && r.rankId);
      }
      return [];
    } catch {
      return [];
    }
  }

  /**
   * Shared engine config so the browser and the server use identical maths:
   * the SAME authoritative builder the SQL repository uses (strict Article 6
   * eligibility — active + >= 50 USDT capital, no KYC — plus dynamic rank
   * evaluation). The browser cache can therefore never diverge from the
   * server ledger.
   */
  private buildEngineConfig(): EngineConfig {
    return buildAuthoritativeEngineConfig(this.getUsers(), {
      levels: LEVEL_COMMISSION_RATES.map(l => ({
        levelNumber: l.levelNumber,
        letter: l.letter,
        rate: l.rate,
        tierGroup: l.tierGroup,
        req: l.req
      })),
      overrides: _cache.rankOverrides,
      approvalRecords: this.getRankApprovalRecords()
    });
  }

  /**
   * After a local Callex apply, push users to the SQL store (awaited, so the
   * order is deterministic) and ask the SERVER to recalculate: it rewrites
   * the commission_ledger for the current period and syncs
   * total_earnings_usdt from the shared engine. The returned snapshot is
   * then hydrated back into the local cache.
   */
  private syncServerRecalculate(): void {
    if (!_cache.serverBacked) return;
    void (async () => {
      await dbClient.pushUsers(this.getUsers());
      const snap = await dbClient.recalculate();
      if (snap) hydrateDatabaseFromSnapshot(snap);
    })();
  }

  /**
   * Hybrid System Depth Traversal — RELATIVE levels.
   *
   * A member earns on their OWN downline levels L1..L20 (L1 = 3%, L2 = 2%, …),
   * never on the depth measured from the Root. Inactive / below-minimum-capital
   * members are skipped (compressed) for commission purposes without touching the actual
   * sponsor / placement tree, and only positive, realised profit of eligible
   * members forms the commissionable base. Delegates to the shared engine.
   */
  getRelative20LevelsForUser(
    rootUserId: string,
    fallbackLevelStr?: string,
    fallbackRankStr?: string
  ) {
    const users = this.getUsers();
    const rootUser = this.getUserById(rootUserId) || (rootUserId === 'DX-482917' ? users[0] : undefined);

    // Synthetic placeholder for a not-yet-persisted user (sign-up preview):
    // it owns no downline, so only the unlocked/locked level cards matter.
    const engineRoot: DbUserEntity = rootUser ?? {
      id: rootUserId,
      fullName: rootUserId,
      username: rootUserId,
      email: `${rootUserId}@user.tgex.io`,
      phone: '',
      sponsorId: '',
      sponsorName: '',
      placementParentId: '',
      placementName: '',
      placementSide: 'center',
      rank: fallbackRankStr || 'Starter',
      level: fallbackLevelStr || '',
      accountStatus: 'active',
      volumeUsdt: 0,
      profitUsdt: 0,
      totalEarningsUsdt: 0,
      currentMonthEarningsUsdt: 0,
      twoFactorEnabled: false,
      country: 'ایران',
      registrationDate: '',
      lastLogin: ''
    };

    return computeUserNetwork(engineRoot, users, this.buildEngineConfig());
  }

  /**
   * Generates the hierarchical NetworkTreeNode structure dynamically for ANY specific user
   * (Ensures a user only sees their own tree and downlines, with empty children if they have no downline)
   */
  buildNetworkTree(rootUserIdOrEmail: string): NetworkTreeNode {
    const users = this.getUsers();
    let rootUser = this.getUserById(rootUserIdOrEmail);

    if (!rootUser) {
      // Fallback: create a temporary DbUserEntity for this user
      rootUser = {
        id: rootUserIdOrEmail.startsWith('DX-') ? rootUserIdOrEmail : `DX-${rootUserIdOrEmail.replace('usr_', '')}`,
        fullName: rootUserIdOrEmail.includes('@') ? rootUserIdOrEmail.split('@')[0] : rootUserIdOrEmail,
        username: rootUserIdOrEmail.includes('@') ? rootUserIdOrEmail.split('@')[0] : rootUserIdOrEmail,
        email: rootUserIdOrEmail.includes('@') ? rootUserIdOrEmail : `${rootUserIdOrEmail}@user.tgex.io`,
        phone: '+989000000000',
        sponsorId: 'DX-482917',
        sponsorName: 'TGEX Head',
        placementParentId: 'DX-482917',
        placementName: 'TGEX Head (شاخه مستقیم)',
        placementSide: 'left',
        rank: 'Member (عضو جدید)',
        level: 'سطح ۱ (Level A)',
        accountStatus: 'active',
        volumeUsdt: 0,
        profitUsdt: 0,
        totalEarningsUsdt: 0,
        currentMonthEarningsUsdt: 0,
        twoFactorEnabled: false,
        country: 'ایران',
        registrationDate: new Date().toISOString().replace('T', ' ').slice(0, 19),
        lastLogin: new Date().toISOString().replace('T', ' ').slice(0, 19)
      };
      // NOTE: intentionally NOT persisted. This is a read-only display
      // placeholder for a session that is not yet provisioned. Persisting it
      // wrote a fabricated `@user.tgex.io` row whose (wrong) placement parent
      // then overwrote the REAL member row (the server keeps the permanent
      // sponsor but not the placement), which is what pushed users such as
      // teamupai.support directly under the apex root instead of their sponsor.
    }

    const buildNode = (user: DbUserEntity, depth: number, isRoot: boolean): NetworkTreeNode => {
      const cleanUserId = user.id.toLowerCase().replace('usr_', '').replace('dx-', '');
      
      const childrenEntities = users.filter(u => {
        if (u.id === user.id) return false;
        const pId = (u.placementParentId || '').toLowerCase();
        const pClean = pId.replace('usr_', '').replace('dx-', '');
        return pId === user.id.toLowerCase() || (pClean === cleanUserId && cleanUserId.length > 3);
      });

      const directCount = this.getDirectReferrals(user.id).length;
      const subtree = this.getSubtreeUsers(user.id);
      const networkSize = subtree.length;
      const networkVolumeUsdt = subtree.reduce((acc, c) => acc + (c.volumeUsdt || 0), 0) + (user.volumeUsdt || 0);
      const networkProfitUsdt = subtree.reduce((acc, c) => acc + (c.profitUsdt || 0), 0) + (user.profitUsdt || 0);

      // LOCAL Network Level = the relative depth inside THIS member's own tree
      // (root = Level 1, direct downline = Level 2, ...), capped at 20. This is
      // exactly the depth the 20-layer commission engine uses. The member's
      // GLOBAL Position (their seat in the whole system, A..Z, uncapped) is
      // carried separately and is NEVER used as the local depth here.
      const nodeLevelNumber = Math.min(Math.max(depth, 1), MAX_LOCAL_NETWORK_LEVELS);
      const letter = globalPositionLetterFromNumber(nodeLevelNumber);
      const globalPositionNumber = resolveGlobalPositionNumber(user);
      const globalPosition = globalPositionNumber > 0 ? globalPositionLetterFromNumber(globalPositionNumber) : '';

      const node: NetworkTreeNode = {
        id: user.id,
        name: isRoot ? `${user.fullName} (شما)` : user.fullName,
        username: user.username,
        rank: user.rank,
        levelLetter: letter,
        levelNumber: nodeLevelNumber,
        globalPosition: globalPosition || undefined,
        globalPositionNumber: globalPositionNumber > 0 ? globalPositionNumber : undefined,
        status: user.accountStatus === 'active' ? 'active' : 'inactive',
        networkSize: networkSize,
        directCount: directCount,
        networkVolumeUsdt: networkVolumeUsdt,
        networkProfitUsdt: networkProfitUsdt,
        sponsorName: user.sponsorName,
        sponsorId: user.sponsorId,
        placementId: user.placementParentId,
        placementSide: user.placementSide,
        joinedDate: user.registrationDate,
        children: childrenEntities.map(child => buildNode(child, depth + 1, false))
      };

      return node;
    };

    return buildNode(rootUser, 1, true);
  }

  /**
   * Returns the chain of sponsors / referrers above the specified user (Upline Lineage)
   * e.g., Direct Sponsor (depth 1), Grand Sponsor (depth 2), etc.
   */
  getUplineLineage(userIdOrEmail: string): UplineUser[] {
    const user = this.getUserById(userIdOrEmail);
    if (!user) return [];

    const uplines: UplineUser[] = [];
    let current = user;
    let depth = 1;
    const visited = new Set<string>([current.id.toLowerCase()]);

    while (current && current.sponsorId && depth <= 10) {
      const sponsorId = current.sponsorId.trim();
      if (!sponsorId || sponsorId === 'TGEX-ROOT' || sponsorId === 'ROOT') break;
      
      const sponsor = this.getUserById(sponsorId);
      if (!sponsor) {
        // Fallback sponsor representation
        uplines.push({
          id: sponsorId,
          fullName: current.sponsorName || sponsorId,
          username: current.sponsorName ? current.sponsorName.replace(/\s+/g, '_') : sponsorId,
          email: `${sponsorId.toLowerCase()}@tgex.io`,
          referralCode: formatReferralCode(sponsorId),
          rank: 'Direct Sponsor',
          level: 'سطح معرف',
          isDirectSponsor: depth === 1,
          depthAbove: depth
        });
        break;
      }

      if (visited.has(sponsor.id.toLowerCase())) break;
      visited.add(sponsor.id.toLowerCase());

      uplines.push({
        id: sponsor.id,
        fullName: sponsor.fullName,
        username: sponsor.username,
        email: sponsor.email,
        referralCode: formatReferralCode(sponsor.id),
        rank: sponsor.rank,
        level: sponsor.level,
        isDirectSponsor: depth === 1,
        depthAbove: depth
      });

      current = sponsor;
      depth++;
    }

    return uplines;
  }

  /**
   * Complete Relational Profile & Analytics for ANY User
   */
  getUserRelationalData(userIdOrEmail: string) {
    const user = this.getUserById(userIdOrEmail);
    if (!user) {
      return null;
    }

    const directReferrals = this.getDirectReferrals(user.id);
    const subtreeUsers = this.getSubtreeUsers(user.id);
    const totalNetworkCount = subtreeUsers.length;
    const directReferralsCount = directReferrals.length;
    const indirectReferralsCount = Math.max(0, totalNetworkCount - directReferralsCount);
    const activeNetworkCount = subtreeUsers.filter(u => u.accountStatus === 'active').length;
    const inactiveNetworkCount = totalNetworkCount - activeNetworkCount;
    
    const users = this.getUsers();
    const systemResult = computeSystemCommissions(users, this.buildEngineConfig());
    const userComm = systemResult.users.get(user.id);
    const rel20 = userComm?.network ?? this.getRelative20LevelsForUser(user.id);
    const tree = this.buildNetworkTree(user.id);
    
    const sponsorUser = this.getUserById(user.sponsorId);
    const placementParentUser = this.getUserById(user.placementParentId);
    const uplines = this.getUplineLineage(user.id);

    const computedTotalEarnings = userComm
      ? round2(userComm.totalCommissionUsdt)
      : round2(rel20.totalCommissionUsdt);

    // "Network Profit" = the share of network copy-trade profit that actually accrues to THIS
    // user (direct referral bonus + 20-level matrix + leadership pool) — based on eligible
    // positive realized profit only. Never falls back to stale DB values over live calculation.
    const networkProfitUsdt = computedTotalEarnings;
    // "Network Capital" = capital circulating in the user's downline only (excludes own capital).
    const networkVolumeUsdt = Math.round(subtreeUsers.reduce((acc, u) => acc + (u.volumeUsdt || 0), 0) * 100) / 100;

    return {
      user,
      directReferrals,
      subtreeUsers,
      totalNetworkCount,
      directReferralsCount,
      indirectReferralsCount,
      activeNetworkCount,
      inactiveNetworkCount,
      networkProfitUsdt,
      networkVolumeUsdt,
      totalEarningsUsdt: computedTotalEarnings,
      currentMonthEarningsUsdt: computedTotalEarnings,
      relative20Levels: rel20,
      tree,
      sponsorUser,
      placementParentUser,
      placementUser: placementParentUser,
      uplines
    };
  }

  updateUser(id: string, updates: Partial<DbUserEntity>): DbUserEntity | null {
    const users = this.getUsers();
    const idx = users.findIndex(u => u.id === id);
    if (idx === -1) return null;
    users[idx] = { ...users[idx], ...updates };
    this.saveUsers(users);
    return users[idx];
  }

  deleteUser(id: string): boolean {
    const users = this.getUsers();
    const query = (id || '').trim().toLowerCase();
    const target = users.find(
      u => u.id.toLowerCase() === query || u.email.toLowerCase() === query
    );
    if (!target) return false;

    const cleanNum = target.id.replace(/^usr_/i, '').replace(/^dx-/i, '');
    this.markUserDeleted([
      target.id,
      target.email,
      cleanNum,
      `dx-${cleanNum}`,
      `usr_${cleanNum}`
    ]);

    const fallbackSponsorId =
      target.sponsorId && target.sponsorId !== target.id ? target.sponsorId : 'TGEX-ROOT';
    const fallbackSponsorName = target.sponsorName || 'ریشه پلتفرم تیجکس';
    const fallbackPlacementId =
      target.placementParentId && target.placementParentId !== target.id
        ? target.placementParentId
        : fallbackSponsorId;
    const fallbackPlacementName = target.placementName || fallbackSponsorName;

    const remaining = users
      .filter(u => u.id !== target.id)
      .map(u => {
        const needsSponsorReparent =
          u.sponsorId.toLowerCase() === target.id.toLowerCase() ||
          (cleanNum.length > 3 && u.sponsorId.toLowerCase().replace(/^usr_|^dx-/, '') === cleanNum);
        const needsPlacementReparent =
          u.placementParentId.toLowerCase() === target.id.toLowerCase() ||
          (cleanNum.length > 3 && u.placementParentId.toLowerCase().replace(/^usr_|^dx-/, '') === cleanNum);

        if (!needsSponsorReparent && !needsPlacementReparent) return u;
        return {
          ...u,
          ...(needsSponsorReparent ? { sponsorId: fallbackSponsorId, sponsorName: fallbackSponsorName } : {}),
          ...(needsPlacementReparent ? { placementParentId: fallbackPlacementId, placementName: fallbackPlacementName } : {})
        };
      });

    // Clean up stored login credentials and active session if this user was logged in
    try {
      const creds = getDoc<Record<string, any>>('user_credentials', {});
      if (creds && typeof creds === 'object' && creds[target.email.toLowerCase()]) {
        delete creds[target.email.toLowerCase()];
        setDoc('user_credentials', creds);
      }
      const session = getDoc<any>('auth_session', null);
      if (
        session?.user?.email?.toLowerCase() === target.email.toLowerCase() ||
        session?.user?.id === target.id
      ) {
        setDoc('auth_session', null);
      }
      // Clear this user's session on every browser profile, not just the shared key.
      clearSessionsForUser(target.email, target.id);
    } catch (e) {
      console.error('Failed to clean up auth artifacts for deleted user', e);
    }

    this.saveUsers(remaining);
    if (remaining.length > 0) {
      this.recalculateAllNetworkEarnings();
    }
    return true;
  }

  addUser(newUser: DbUserEntity): DbUserEntity {
    const cleanNum = newUser.id.replace(/^usr_/i, '').replace(/^dx-/i, '');
    this.unmarkUserDeleted([newUser.id, newUser.email, cleanNum, `dx-${cleanNum}`, `usr_${cleanNum}`]);
    const users = this.getUsers();
    users.push(newUser);
    this.saveUsers(users);
    return newUser;
  }

  getAdminUsersList(): AdminUserItem[] {
    const users = this.getUsers();
    return users.map(u => {
      const directs = users.filter(c => c.sponsorId === u.id).length;
      const subtree = this.getSubtreeUsers(u.id);
      const activeCount = subtree.filter(s => defaultIsEligible(s)).length;
      const totalProfit = subtree.reduce((acc, s) => acc + (s.profitUsdt || 0), 0) + (u.profitUsdt || 0);
      const relData = this.getRelative20LevelsForUser(u.id);

      const mappedAccountStatus: 'active' | 'suspended' | 'inactive' | 'pending_verification' = 
        u.accountStatus === 'pending' ? 'pending_verification' : u.accountStatus;

      return {
        id: u.id,
        referralCode: formatReferralCode(u.id),
        fullName: u.fullName,
        username: u.username,
        email: u.email,
        phone: u.phone,
        registrationDate: u.registrationDate,
        sponsorName: u.sponsorName,
        sponsorId: u.sponsorId,
        placementName: u.placementName,
        placementId: u.placementParentId,
        rank: u.rank,
        level: u.level,
        accountStatus: mappedAccountStatus,
        networkSize: subtree.length,
        activeUsers: activeCount,
        generatedProfitUsdt: totalProfit,
        totalEarningsUsdt: u.totalEarningsUsdt,
        lastLogin: u.lastLogin,
        twoFactorEnabled: u.twoFactorEnabled,
        directReferralsCount: directs,
        country: u.country,
        walletAddress: u.walletAddress,
        accountMode: u.accountMode || 'live',
        callexDepositsUsdt: u.callexDepositsUsdt ?? u.volumeUsdt ?? 0,
        callexCopyProfitUsdt: u.callexCumulativeProfitUsdt ?? u.callexCopyProfitUsdt ?? 0,
        callexWeekProfitUsdt: u.callexWeekProfitUsdt ?? u.profitUsdt ?? 0,
        callexWeekKey: u.callexWeekKey ?? null,
        callexWeeklyProfitUsdt: u.callexWeeklyProfitUsdt ?? 0,
        callexTotalBalanceUsdt: u.callexTotalBalanceUsdt ?? ((u.volumeUsdt || 0) + (u.profitUsdt || 0)),
        callexSyncedAt: u.callexSyncedAt,
        callexRegistered: u.callexRegistered,
        callexSyncStatus: u.callexSyncStatus ?? null,
        callexPendingReviewProfitUsdt: u.callexPendingReviewProfitUsdt ?? 0,
        levelBreakdown: relData.levels.map(l => ({
          levelLetter: l.letter,
          levelNumber: l.levelNumber,
          users: l.users,
          active: l.activeUsers,
          profitUsdt: l.networkProfitUsdt,
          commissionUsdt: l.commissionEarnedUsdt,
          ratePercent: l.commissionRatePercent
        }))
      };
    });
  }

  /**
   * Applies a single user's Callex summary (deposits + copytrade profit) to the local database
   * unless the account is marked as 'test' mode, then recalculates all upline commissions.
   */
  applyCallexSummary(
    email: string,
    summary: {
      total_deposits: number;
      total_copytrade_profit: number;
      total_balance?: number;
      registered?: boolean;
      syncedAt?: string;
    }
  ): DbUserEntity | null {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return null;

    const users = this.getUsers();
    const idx = users.findIndex(u => u.email.toLowerCase() === cleanEmail);
    if (idx === -1) return null;

    if (users[idx].accountMode === 'test') {
      return users[idx];
    }

    const deposits = Math.round((Number(summary.total_deposits) || 0) * 100) / 100;
    const cumulativeNow = Math.round((Number(summary.total_copytrade_profit) || 0) * 100) / 100;
    const totalBalance =
      summary.total_balance !== undefined
        ? Math.round((Number(summary.total_balance) || 0) * 100) / 100
        : Math.round((deposits + cumulativeNow) * 100) / 100;

    const periodKey = settlementPeriodKey();
    const boundary = classifyPeriodBoundary(users[idx].callexLastPeriodKey, periodKey);
    const { periodProfit: computedPeriodProfit, prevCumulative } = computePeriodProfit(
      cumulativeNow,
      users[idx].callexPrevCumulativeUsdt ?? users[idx].callexCumulativeProfitUsdt ?? 0,
      users[idx].callexWeekProfitUsdt ?? 0,
      users[idx].callexLastPeriodKey,
      periodKey
    );

    // Boundary handling mirrors the server: a 'gap' (unknown cross-month delta) is
    // held out of the period instead of being silently attributed to this month.
    const prevBase = users[idx].callexPrevCumulativeUsdt ?? users[idx].callexCumulativeProfitUsdt ?? 0;
    let periodProfit = computedPeriodProfit;
    let pendingReview = Math.round((users[idx].callexPendingReviewProfitUsdt || 0) * 100) / 100;
    let syncStatus = boundary === 'same' ? 'ok' : boundary; // 'initial' | 'carryover'
    if (boundary === 'gap') {
      const rawDelta = Math.max(0, Math.round((cumulativeNow - Math.max(0, Math.round(prevBase * 100) / 100)) * 100) / 100);
      periodProfit = 0;
      pendingReview = Math.round((pendingReview + rawDelta) * 100) / 100;
      syncStatus = 'gap_review';
    }

    // Weekly "سود هفته" = cumulative now − cumulative at the last WEEKLY sync.
    // Kept SEPARATE from the monthly commission basis so the admin can fire the
    // sync every week; within the same week the advanced previous cumulative makes
    // the delta 0, so re-pressing the button never double-counts.
    const weekKey = settlementWeekKey();
    const { periodProfit: weeklyProfit } = computePeriodProfit(
      cumulativeNow,
      users[idx].callexPrevCumulativeUsdt ?? users[idx].callexCumulativeProfitUsdt ?? 0,
      users[idx].callexWeeklyProfitUsdt ?? 0,
      users[idx].callexWeekKey,
      weekKey
    );

    users[idx] = {
      ...users[idx],
      accountMode: 'live',
      volumeUsdt: deposits,
      profitUsdt: periodProfit,
      callexDepositsUsdt: deposits,
      callexCopyProfitUsdt: cumulativeNow,
      callexCumulativeProfitUsdt: cumulativeNow,
      callexWeekProfitUsdt: periodProfit,
      callexWeekKey: weekKey,
      callexWeeklyProfitUsdt: weeklyProfit,
      callexPrevCumulativeUsdt: prevCumulative,
      callexLastPeriodKey: periodKey,
      callexSyncStatus: syncStatus,
      callexPendingReviewProfitUsdt: pendingReview,
      callexTotalBalanceUsdt: totalBalance,
      callexSyncedAt: summary.syncedAt || new Date().toISOString(),
      callexRegistered: summary.registered ?? false
    };

    this.saveUsers(users);
    this.recalculateAllNetworkEarnings();
    this.syncServerRecalculate();
    return this.getUserByEmail(cleanEmail) || users[idx];
  }

  /**
   * Batch-applies Callex summaries for multiple live users in one pass,
   * followed by a single network commission recalculation.
   */
  applyBatchCallexSummaries(
    results: Array<{
      email: string;
      registered?: boolean;
      total_deposits?: number;
      total_copytrade_profit?: number;
      total_balance?: number;
      data?: {
        total_deposits?: number;
        total_copytrade_profit?: number;
        total_balance?: number;
      };
      syncedAt?: string;
    }>
  ): number {
    if (!Array.isArray(results) || results.length === 0) return 0;
    const users = this.getUsers();
    const byEmail = new Map<string, number>();
    users.forEach((u, i) => byEmail.set(u.email.toLowerCase(), i));

    let updatedCount = 0;
    for (const item of results) {
      const cleanEmail = (item.email || '').trim().toLowerCase();
      const idx = byEmail.get(cleanEmail);
      if (idx === undefined) continue;
      if (users[idx].accountMode === 'test') continue;

      const rawDeposits = item.total_deposits ?? item.data?.total_deposits;
      const rawCumulative = item.total_copytrade_profit ?? item.data?.total_copytrade_profit;
      const rawBalance = item.total_balance ?? item.data?.total_balance;
      const deposits = Math.round((Number(rawDeposits) || 0) * 100) / 100;
      const cumulativeNow = Math.round((Number(rawCumulative) || 0) * 100) / 100;
      const totalBalance =
        rawBalance !== undefined
          ? Math.round((Number(rawBalance) || 0) * 100) / 100
          : Math.round((deposits + cumulativeNow) * 100) / 100;

      const periodKey = settlementPeriodKey();
      const boundary = classifyPeriodBoundary(users[idx].callexLastPeriodKey, periodKey);
      const { periodProfit: computedPeriodProfit, prevCumulative } = computePeriodProfit(
        cumulativeNow,
        users[idx].callexPrevCumulativeUsdt ?? users[idx].callexCumulativeProfitUsdt ?? 0,
        users[idx].callexWeekProfitUsdt ?? 0,
        users[idx].callexLastPeriodKey,
        periodKey
      );

      const prevBase = users[idx].callexPrevCumulativeUsdt ?? users[idx].callexCumulativeProfitUsdt ?? 0;
      let periodProfit = computedPeriodProfit;
      let pendingReview = Math.round((users[idx].callexPendingReviewProfitUsdt || 0) * 100) / 100;
      let syncStatus = boundary === 'same' ? 'ok' : boundary; // 'initial' | 'carryover'
      if (boundary === 'gap') {
        const rawDelta = Math.max(0, Math.round((cumulativeNow - Math.max(0, Math.round(prevBase * 100) / 100)) * 100) / 100);
        periodProfit = 0;
        pendingReview = Math.round((pendingReview + rawDelta) * 100) / 100;
        syncStatus = 'gap_review';
      }

      // Weekly "سود هفته" (see applyCallexSummary): independent weekly delta.
      const weekKey = settlementWeekKey();
      const { periodProfit: weeklyProfit } = computePeriodProfit(
        cumulativeNow,
        users[idx].callexPrevCumulativeUsdt ?? users[idx].callexCumulativeProfitUsdt ?? 0,
        users[idx].callexWeeklyProfitUsdt ?? 0,
        users[idx].callexWeekKey,
        weekKey
      );

      users[idx] = {
        ...users[idx],
        accountMode: 'live',
        volumeUsdt: deposits,
        profitUsdt: periodProfit,
        callexDepositsUsdt: deposits,
        callexCopyProfitUsdt: cumulativeNow,
        callexCumulativeProfitUsdt: cumulativeNow,
        callexWeekProfitUsdt: periodProfit,
        callexWeekKey: weekKey,
        callexWeeklyProfitUsdt: weeklyProfit,
        callexPrevCumulativeUsdt: prevCumulative,
        callexLastPeriodKey: periodKey,
        callexSyncStatus: syncStatus,
        callexPendingReviewProfitUsdt: pendingReview,
        callexTotalBalanceUsdt: totalBalance,
        callexSyncedAt: item.syncedAt || new Date().toISOString(),
        callexRegistered: item.registered ?? false
      };
      updatedCount += 1;
    }

    if (updatedCount > 0) {
      this.saveUsers(users);
      this.recalculateAllNetworkEarnings();
      this.syncServerRecalculate();
    }
    return updatedCount;
  }

  /**
   * ماده ۱۸ (مرز دوره): an admin decision on a held-out cross-month Callex delta
   * (sync status 'gap_review'). 'accept' attributes the pending amount to the
   * CURRENT monthly period and recalculates; 'dismiss' clears it without
   * attributing it. Both reset the sync status to 'ok'. The authoritative
   * decision is persisted server-side; this keeps the local cache in step.
   */
  resolveCallexPendingReview(email: string, action: 'accept' | 'dismiss'): DbUserEntity | null {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return null;
    const users = this.getUsers();
    const idx = users.findIndex(u => u.email.toLowerCase() === cleanEmail);
    if (idx === -1) return null;

    const pending = Math.round((users[idx].callexPendingReviewProfitUsdt || 0) * 100) / 100;
    const periodKey = settlementPeriodKey();

    if (action === 'accept') {
      const newPeriodProfit = Math.round(((users[idx].callexWeekProfitUsdt || 0) + pending) * 100) / 100;
      users[idx] = {
        ...users[idx],
        profitUsdt: newPeriodProfit,
        callexWeekProfitUsdt: newPeriodProfit,
        callexPendingReviewProfitUsdt: 0,
        callexSyncStatus: 'ok',
        callexLastPeriodKey: periodKey
      };
    } else {
      users[idx] = {
        ...users[idx],
        callexPendingReviewProfitUsdt: 0,
        callexSyncStatus: 'ok'
      };
    }

    this.saveUsers(users);
    this.recalculateAllNetworkEarnings();
    if (_cache.serverBacked) void dbClient.resolveCallexPending(cleanEmail, action);
    this.syncServerRecalculate();
    return this.getUserByEmail(cleanEmail) || users[idx];
  }

  /**
   * Recalculates direct + 20-level matrix + leadership-pool commissions for
   * every user from live copy-trade profit. Delegates to the shared pure engine
   * so the browser cache can never diverge from the server ledger.
   */
  recalculateAllNetworkEarnings(): void {
    const users = this.getUsers();
    const result = computeSystemCommissions(users, this.buildEngineConfig());
    const updated = users.map(u => {
      const c = result.users.get(u.id);
      const totalEarnings = c ? c.totalCommissionUsdt : 0;
      return {
        ...u,
        totalEarningsUsdt: totalEarnings,
        currentMonthEarningsUsdt: totalEarnings
      };
    });
    this.saveUsers(updated);
  }

  /**
   * Admin "branch & network earnings" table. For every member it reports who
   * they sit under (sponsor + placement branch), their branch depth, direct
   * referrals, subtree size, and the commission they earn FROM the network —
   * computed by the SAME shared engine that writes the ledger, so the numbers
   * are consistent with `totalEarningsUsdt` and the commission report.
   */
  getNetworkEarningsTable(): NetworkEarningsRow[] {
    const users = this.getUsers();
    const result = computeSystemCommissions(users, this.buildEngineConfig());
    return buildNetworkEarningsRows(users, result);
  }

  /**
   * Isolated Sign-Up Test/Dev Mode helper: assigns simulated balance for 'test' accounts
   */
  seedTestAccountBalance(email: string, depositUsdt: number, profitUsdt: number): DbUserEntity | null {
    const cleanEmail = email.trim().toLowerCase();
    const users = this.getUsers();
    const idx = users.findIndex(u => u.email.toLowerCase() === cleanEmail);
    if (idx === -1) return null;

    const cleanDeposit = Math.max(0, Math.round((Number(depositUsdt) || 0) * 100) / 100);
    const cleanProfit = Math.max(0, Math.round((Number(profitUsdt) || 0) * 100) / 100);
    const totalBalance = Math.round((cleanDeposit + cleanProfit) * 100) / 100;

    users[idx] = {
      ...users[idx],
      accountMode: 'test',
      volumeUsdt: cleanDeposit,
      profitUsdt: cleanProfit,
      callexDepositsUsdt: cleanDeposit,
      callexCopyProfitUsdt: cleanProfit,
      callexTotalBalanceUsdt: totalBalance,
      callexRegistered: false,
      callexSyncedAt: new Date().toISOString()
    };

    this.saveUsers(users);
    this.recalculateAllNetworkEarnings();
    this.syncServerRecalculate();
    return this.getUserByEmail(cleanEmail) || users[idx];
  }

  getDirectReferralsForDashboard(userId: string): DirectReferralUser[] {
    const owner = this.getUserById(userId);
    const ownerEligible = owner ? defaultIsEligible(owner) : false;
    const directs = this.getDirectReferrals(userId);
    return directs.map(d => {
      const eligible = ownerEligible && defaultIsEligible(d);
      const baseProfit = eligible ? commissionableProfit(d) : 0;
      return {
        id: d.id,
        email: d.email,
        name: d.fullName,
        joinDate: d.registrationDate.split(' ')[0],
        level: d.level,
        volumeUsdt: d.volumeUsdt,
        commissionEarnedUsdt: round2(baseProfit * (DIRECT_REFERRAL_BONUS_PERCENT / 100)),
        isActive: defaultIsEligible(d)
      };
    });
  }

  // ==========================================
  // Withdrawal Requests Management
  // ==========================================
  getWithdrawalRequests(): WithdrawalRequest[] {
    if (_cache.hydrated) return _cache.withdrawals;
    return SEED_WITHDRAWAL_REQUESTS;
  }

  saveWithdrawalRequests(requests: WithdrawalRequest[]): void {
    _cache.withdrawals = requests;
    persistWithdrawalsLocal(requests);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('tgex_withdrawals_updated'));
    }
    if (_cache.serverBacked) void dbClient.pushWithdrawals(requests);
  }

  addWithdrawalRequest(req: {
    userId: string;
    userFullName: string;
    username: string;
    userEmail: string;
    walletAddress: string;
    walletLink?: string;
    networkType?: string;
    amountUsdt?: number;
  }): WithdrawalRequest {
    const requests = this.getWithdrawalRequests();
    const newReq: WithdrawalRequest = {
      id: 'wreq_' + Date.now().toString(36),
      userId: req.userId,
      userFullName: req.userFullName,
      username: req.username,
      userEmail: req.userEmail,
      walletAddress: req.walletAddress,
      walletLink: req.walletLink || (req.walletAddress.startsWith('0x') ? `https://etherscan.io/address/${req.walletAddress}` : `https://tronscan.org/#/address/${req.walletAddress}`),
      networkType: req.networkType || (req.walletAddress.startsWith('0x') ? 'ERC20 (USDT)' : 'TRC20 (USDT)'),
      amountUsdt: req.amountUsdt || 0,
      submittedAtPersian: getPersianDateTimeNow(),
      submittedAtIso: new Date().toISOString(),
      status: 'pending'
    };
    requests.unshift(newReq);
    this.saveWithdrawalRequests(requests);
    return newReq;
  }

  approveWithdrawalRequest(id: string, adminEmail: string, txHash?: string): boolean {
    const requests = this.getWithdrawalRequests();
    const idx = requests.findIndex(r => r.id === id);
    if (idx === -1) return false;
    requests[idx].status = 'approved';
    requests[idx].reviewedByAdminEmail = adminEmail;
    requests[idx].reviewedAtPersian = getPersianDateTimeNow();
    requests[idx].txHash = txHash || '';
    this.saveWithdrawalRequests(requests);
    return true;
  }

  rejectWithdrawalRequest(id: string, reason: string, adminEmail: string): boolean {
    const requests = this.getWithdrawalRequests();
    const idx = requests.findIndex(r => r.id === id);
    if (idx === -1) return false;
    requests[idx].status = 'rejected';
    requests[idx].rejectionReason = reason;
    requests[idx].reviewedByAdminEmail = adminEmail;
    requests[idx].reviewedAtPersian = getPersianDateTimeNow();
    this.saveWithdrawalRequests(requests);
    return true;
  }

  resetWithdrawalRequestStatus(id: string): boolean {
    const requests = this.getWithdrawalRequests();
    const idx = requests.findIndex(r => r.id === id);
    if (idx === -1) return false;
    requests[idx].status = 'pending';
    requests[idx].rejectionReason = undefined;
    requests[idx].reviewedByAdminEmail = undefined;
    requests[idx].reviewedAtPersian = undefined;
    requests[idx].hiddenByAdmin = false;
    requests[idx].hiddenAtIso = undefined;
    this.saveWithdrawalRequests(requests);
    return true;
  }

  hideWithdrawalRequest(id: string): boolean {
    const requests = this.getWithdrawalRequests();
    const idx = requests.findIndex(r => r.id === id);
    if (idx === -1) return false;
    requests[idx].hiddenByAdmin = true;
    requests[idx].hiddenAtIso = new Date().toISOString();
    this.saveWithdrawalRequests(requests);
    return true;
  }

  restoreHiddenWithdrawalRequests(): number {
    const requests = this.getWithdrawalRequests();
    let restoredCount = 0;
    const updated = requests.map(r => {
      if (r.hiddenByAdmin) {
        restoredCount++;
        return { ...r, hiddenByAdmin: false, hiddenAtIso: undefined };
      }
      return r;
    });
    if (restoredCount > 0) {
      this.saveWithdrawalRequests(updated);
    }
    return restoredCount;
  }

  getLevelCommissionRate(levelNumber: number): number {
    return getLevelCommissionRate(levelNumber);
  }

  generateMySqlExportScript(): string {
    const users = this.getUsers();
    
    let sql = `-- =======================================================
-- TGEX PLATFORM DATABASE SCHEMA & SEED DATA (HYBRID SYSTEM)
-- Target Engine: MySQL 8.0+ / MariaDB 10.4+ (cPanel Compatible)
-- Character Set: utf8mb4 / Collation: utf8mb4_unicode_ci
-- Generated at: ${new Date().toISOString()}
-- =======================================================

SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;

-- -------------------------------------------------------
-- 1. Table structure for table \`users\`
-- -------------------------------------------------------
DROP TABLE IF EXISTS \`users\`;
CREATE TABLE \`users\` (
  \`id\` VARCHAR(32) NOT NULL COMMENT 'Unique user code (e.g. DX-482917)',
  \`full_name\` VARCHAR(100) NOT NULL COMMENT 'Full Legal Name',
  \`username\` VARCHAR(50) NOT NULL COMMENT 'Unique username',
  \`email\` VARCHAR(100) NOT NULL COMMENT 'Email address',
  \`phone\` VARCHAR(20) DEFAULT NULL COMMENT 'International Phone Number',
  \`sponsor_id\` VARCHAR(32) NOT NULL DEFAULT 'TGEX-ROOT' COMMENT 'Direct Sponsor ID',
  \`sponsor_name\` VARCHAR(100) DEFAULT NULL COMMENT 'Sponsor display name',
  \`placement_parent_id\` VARCHAR(32) NOT NULL DEFAULT 'TGEX-ROOT' COMMENT 'Tree Placement Parent ID',
  \`placement_name\` VARCHAR(100) DEFAULT NULL COMMENT 'Placement display label',
  \`placement_side\` ENUM('left','center','right') NOT NULL DEFAULT 'left' COMMENT 'Hybrid Branch Side',
  \`rank\` VARCHAR(50) NOT NULL DEFAULT 'Member' COMMENT 'Organizational Rank Title',
  \`level\` VARCHAR(50) NOT NULL DEFAULT 'سطح ۱ (Level A)' COMMENT 'Current Hybrid Level',
  \`account_status\` ENUM('active','suspended','pending') NOT NULL DEFAULT 'active',
  \`volume_usdt\` DECIMAL(14,2) NOT NULL DEFAULT 0.00 COMMENT 'Trading volume in USDT',
  \`profit_usdt\` DECIMAL(14,2) NOT NULL DEFAULT 0.00 COMMENT 'Generated profit in USDT',
  \`total_earnings_usdt\` DECIMAL(14,2) NOT NULL DEFAULT 0.00 COMMENT 'Total lifetime commissions',
  \`current_month_earnings_usdt\` DECIMAL(14,2) NOT NULL DEFAULT 0.00 COMMENT 'Current month commissions',
  \`wallet_address\` VARCHAR(64) DEFAULT NULL COMMENT 'USDT (TRC20/ERC20) Wallet Address',
  \`two_factor_enabled\` TINYINT(1) NOT NULL DEFAULT 0 COMMENT '2FA status',
  \`country\` VARCHAR(50) NOT NULL DEFAULT 'Iran',
  \`registration_date\` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  \`last_login\` DATETIME DEFAULT NULL,
  PRIMARY KEY (\`id\`),
  UNIQUE KEY \`idx_username\` (\`username\`),
  UNIQUE KEY \`idx_email\` (\`email\`),
  KEY \`idx_sponsor\` (\`sponsor_id\`),
  KEY \`idx_placement\` (\`placement_parent_id\`),
  KEY \`idx_status\` (\`account_status\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='Core user accounts & hybrid system placement table';

-- -------------------------------------------------------
-- 2. Table structure for table \`hybrid_levels_config\`
-- -------------------------------------------------------
DROP TABLE IF EXISTS \`hybrid_levels_config\`;
CREATE TABLE \`hybrid_levels_config\` (
  \`level_number\` INT(11) NOT NULL COMMENT 'Level 1 to 20',
  \`letter\` CHAR(1) NOT NULL COMMENT 'A to T',
  \`commission_rate_percent\` DECIMAL(5,2) NOT NULL COMMENT 'Commission payout percentage',
  \`tier_group\` VARCHAR(50) NOT NULL,
  \`qualification_desc\` TEXT NOT NULL,
  PRIMARY KEY (\`level_number\`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------
-- Seed 20 Levels Commission Config
-- -------------------------------------------------------
INSERT INTO \`hybrid_levels_config\` (\`level_number\`, \`letter\`, \`commission_rate_percent\`, \`tier_group\`, \`qualification_desc\`) VALUES
(1, 'A', 3.00, 'پایه‌ای (Foundation)', '۱ معرف مستقیم فعال'),
(2, 'B', 2.00, 'پایه‌ای (Foundation)', '۲ معرف مستقیم'),
(3, 'C', 1.60, 'پایه‌ای (Foundation)', '۳ معرف مستقیم فعال'),
(4, 'D', 1.20, 'پایه‌ای (Foundation)', '۵ معرف مستقیم'),
(5, 'E', 0.90, 'توسعه (Expansion)', '۸ معرف مستقیم در سیستم هیبرید'),
(6, 'F', 0.80, 'توسعه (Expansion)', '۱۰ معرف مستقیم در سیستم هیبرید'),
(7, 'G', 0.70, 'توسعه (Expansion)', '۱۲ معرف مستقیم در سیستم هیبرید'),
(8, 'H', 0.60, 'توسعه (Expansion)', '۱۵ معرف مستقیم در سیستم هیبرید'),
(9, 'I', 0.50, 'رهبری (Leadership)', '۱۸ معرف مستقیم در سیستم هیبرید'),
(10, 'J', 0.45, 'رهبری (Leadership)', '۲۰ معرف مستقیم در سیستم هیبرید'),
(11, 'K', 0.40, 'رهبری (Leadership)', '۲۲ معرف مستقیم در سیستم هیبرید'),
(12, 'L', 0.35, 'رهبری (Leadership)', '۲۵ معرف مستقیم در سیستم هیبرید'),
(13, 'M', 0.30, 'مدیریتی (Executive)', '۲۸ معرف مستقیم در سیستم هیبرید'),
(14, 'N', 0.25, 'مدیریتی (Executive)', '۳۰ معرف مستقیم در سیستم هیبرید'),
(15, 'O', 0.25, 'مدیریتی (Executive)', '۳۵ معرف مستقیم در سیستم هیبرید'),
(16, 'P', 0.20, 'مدیریتی (Executive)', '۴۰ معرف مستقیم در سیستم هیبرید'),
(17, 'Q', 0.20, 'حاکمیتی (Sovereign)', '۴۵ معرف مستقیم در سیستم هیبرید'),
(18, 'R', 0.15, 'حاکمیتی (Sovereign)', '۵۰ معرف مستقیم در سیستم هیبرید'),
(19, 'S', 0.10, 'حاکمیتی (Sovereign)', '۶۰ معرف مستقیم در سیستم هیبرید'),
(20, 'T', 0.05, 'حاکمیتی (Sovereign)', '۷۰ معرف مستقیم در سیستم هیبرید');

-- -------------------------------------------------------
-- 3. Seed Real User Records (Exact ${users.length} Active System Users)
-- -------------------------------------------------------
INSERT INTO \`users\` (
  \`id\`, \`full_name\`, \`username\`, \`email\`, \`phone\`, \`sponsor_id\`, \`sponsor_name\`,
  \`placement_parent_id\`, \`placement_name\`, \`placement_side\`, \`rank\`, \`level\`,
  \`account_status\`, \`volume_usdt\`, \`profit_usdt\`, \`total_earnings_usdt\`,
  \`current_month_earnings_usdt\`, \`wallet_address\`, \`two_factor_enabled\`, \`country\`,
  \`registration_date\`, \`last_login\`
) VALUES
`;

    const userRows = users.map(u => {
      const esc = (s?: string) => s ? `'${s.replace(/'/g, "\\'")}'` : 'NULL';
      return `(${esc(u.id)}, ${esc(u.fullName)}, ${esc(u.username)}, ${esc(u.email)}, ${esc(u.phone)}, ${esc(u.sponsorId)}, ${esc(u.sponsorName)}, ${esc(u.placementParentId)}, ${esc(u.placementName)}, '${u.placementSide}', ${esc(u.rank)}, ${esc(u.level)}, '${u.accountStatus}', ${(u.volumeUsdt || 0).toFixed(2)}, ${(u.profitUsdt || 0).toFixed(2)}, ${(u.totalEarningsUsdt || 0).toFixed(2)}, ${(u.currentMonthEarningsUsdt || 0).toFixed(2)}, ${esc(u.walletAddress)}, ${u.twoFactorEnabled ? 1 : 0}, ${esc(u.country)}, '${u.registrationDate}', '${u.lastLogin}')`;
    }).join(',\n');

    sql += userRows + ';\n\nSET FOREIGN_KEY_CHECKS = 1;\n-- End of Export Script\n';
    return sql;
  }
}

export const databaseService = new DatabaseService();

