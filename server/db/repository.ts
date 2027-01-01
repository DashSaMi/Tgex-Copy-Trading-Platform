// ============================================================
// Repository: all reads/writes for users, commissions, withdrawals.
// Returns camelCase objects identical to the frontend's DbUserEntity
// so UI components do not change.
// ============================================================
import crypto from 'crypto';
import { getDb, getLevelIndexFromLevelString, backfillPlacementData } from './database';
import { LEVEL_COMMISSION_RATES } from '../../src/services/db/databaseService';
import {
  computeUserNetwork,
  computeSystemCommissions,
  computePeriodProfit,
  computeCumulativeWeeklyProfit,
  buildAuthoritativeEngineConfig,
  settlementPeriodKey,
  settlementWeekKey,
  classifyPeriodBoundary,
  isVirtualRootRef,
  APEX_ROOT_USER_ID,
  RANK_TIER_ORDER,
  RANK_APPROVALS_DOC_KEY,
  APPROVAL_REQUIRED_RANK_IDS,
  APPROVAL_CAP_RANK_ID,
  toCentsExact,
  resolveRankTier,
  type RankApprovalRecord,
  type EngineConfig
} from '../../src/services/db/commissionEngine';
import type {
  DbUser,
  CommissionLevelRow,
  Relative20LevelsResult,
  WithdrawalRow,
  CommissionLedgerEntry,
  EducationContentRow
} from './types';
import {
  computePlacementDepths,
  getPlacementAncestors,
  placementOffsetOf,
  resolveLocalPosition,
  resolveReferralAttribution,
  findUserByRef,
  isPlacementActive,
  positionLabelFromNumber,
  matrixPolicyFromSettings,
  matrixPolicyToSettings,
  normalizeMatrixPolicy,
  DEFAULT_PLATFORM_MATRIX_POLICY,
  MATRIX_POLICY_SETTING_KEYS,
  LEGACY_MATRIX_POLICY,
  PLACEMENT_STATUS,
  type MatrixPolicy,
  type PlacementStatus
} from '../../src/services/db/positioning';

const DIRECT_REFERRAL_BONUS_PERCENT = 3;
const LEADERSHIP_POOL_BONUS_PERCENT = 3;

function rowToUser(row: any): DbUser {
  return {
    id: row.id,
    fullName: row.full_name,
    username: row.username,
    email: row.email,
    phone: row.phone || '',
    country: row.country || '',
    role: row.role || 'user',
    isVerified: Boolean(row.is_verified),
    referralCode: row.referral_code || undefined,
    sponsorId: row.sponsor_id || '',
    sponsorName: row.sponsor_name || '',
    placementParentId: row.placement_parent_id || '',
    placementName: row.placement_name || '',
    placementSide: row.placement_side || 'center',
    placementStatus: row.placement_status === 'PENDING_PLACEMENT' ? 'PENDING_PLACEMENT' : 'ACTIVE',
    placementOffset: row.placement_offset === null || row.placement_offset === undefined ? 1 : Number(row.placement_offset),
    placementDepth: row.placement_depth === null || row.placement_depth === undefined ? null : Number(row.placement_depth),
    placedBy: row.placed_by || undefined,
    placedAt: row.placed_at || undefined,
    rank: row.rank_name || 'Starter',
    level: row.level || '',
    levelLetter: row.level_letter || undefined,
    levelNumber: row.level_number ?? 0,
    globalPosition: row.global_position || undefined,
    kycStatus: row.kyc_status,
    kycRejectionReason: row.kyc_rejection_reason || undefined,
    accountStatus: row.account_status,
    accountMode: row.account_mode || 'live',
    activeCapitalUsdt: row.active_capital_usdt ?? 0,
    volumeUsdt: row.volume_usdt ?? 0,
    profitUsdt: row.profit_usdt ?? 0,
    totalEarningsUsdt: row.total_earnings_usdt ?? 0,
    currentMonthEarningsUsdt: row.current_month_earnings_usdt ?? 0,
    tokenBalance: row.token_balance ?? 0,
    walletAddress: row.wallet_address || undefined,
    twoFactorEnabled: Boolean(row.two_factor_enabled),
    callexDepositsUsdt: row.callex_deposits_usdt ?? 0,
    callexCopyProfitUsdt: row.callex_copy_profit_usdt ?? 0,
    callexTotalBalanceUsdt: row.callex_total_balance_usdt ?? 0,
    callexSyncedAt: row.callex_synced_at || undefined,
    callexRegistered: Boolean(row.callex_registered),
    callexCumulativeProfitUsdt: row.callex_cumulative_profit_usdt ?? 0,
    callexWeekProfitUsdt: row.callex_week_profit_usdt ?? 0,
    callexPrevCumulativeUsdt: row.callex_prev_cumulative_usdt ?? 0,
    callexLastPeriodKey: row.callex_last_period_key || null,
    callexWeekKey: row.callex_week_key || null,
    callexWeeklyProfitUsdt: row.callex_weekly_profit_usdt ?? 0,
    callexWeeklyTotalProfitUsdt: row.callex_weekly_total_profit_usdt ?? 0,
    callexSyncStatus: row.callex_sync_status || null,
    callexPendingReviewProfitUsdt: row.callex_pending_review_profit_usdt ?? 0,
    registrationDate: row.registration_date || '',
    lastLogin: row.last_login || ''
  };
}

function cleanKey(v?: string): string {
  return (v || '').toLowerCase().trim().replace(/^usr_/, '').replace(/^dx-/, '').replace(/^tgex-/, '');
}

const round2 = (n: number): number => toCentsExact(n) / 100;

export { computePeriodProfit };

// ------------------------------------------------------------
// Users
// ------------------------------------------------------------
function deletedKeySet(): Set<string> {
  return new Set(getDeletedKeys().map(k => String(k || '').toLowerCase().trim()).filter(Boolean));
}

function userMatchesDeletedKeys(user: { id?: string; email?: string }, deleted: Set<string>): boolean {
  if (deleted.size === 0) return false;
  const id = String(user.id || '').toLowerCase().trim();
  const email = String(user.email || '').toLowerCase().trim();
  const clean = cleanKey(id);
  const candidates = [id, email, clean];
  if (clean) {
    candidates.push(`dx-${clean}`, `usr_${clean}`, `tgex-${clean}`);
  }
  return candidates.some(k => k && deleted.has(k));
}

export function getAllUsers(): DbUser[] {
  const deleted = deletedKeySet();
  return (getDb().prepare('SELECT * FROM users').all() as any[])
    .map(rowToUser)
    .filter(u => !userMatchesDeletedKeys(u, deleted));
}

export function getUserById(idOrEmail: string): DbUser | null {
  if (!idOrEmail) return null;
  const row = getDb()
    .prepare('SELECT * FROM users WHERE id = ? OR lower(email) = lower(?) LIMIT 1')
    .get(idOrEmail, idOrEmail) as any;
  if (!row) return null;
  const user = rowToUser(row);
  return userMatchesDeletedKeys(user, deletedKeySet()) ? null : user;
}

export function getUserByEmail(email: string): DbUser | null {
  if (!email) return null;
  const row = getDb()
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1')
    .get(email.trim()) as any;
  if (!row) return null;
  const user = rowToUser(row);
  return userMatchesDeletedKeys(user, deletedKeySet()) ? null : user;
}

export function getUserByUsername(username: string): DbUser | null {
  if (!username) return null;
  const row = getDb()
    .prepare('SELECT * FROM users WHERE lower(username) = lower(?) LIMIT 1')
    .get(String(username).trim()) as any;
  if (!row) return null;
  const user = rowToUser(row);
  return userMatchesDeletedKeys(user, deletedKeySet()) ? null : user;
}

/* ------------------------------------------------------------
   Password credentials (user_credentials table) — server-side only.
   Format: salt:scryptHex (same scheme used by admin login in server.ts)
   ------------------------------------------------------------ */
const SCRYPT_KEYLEN = 64;

function hashPassword(password: string): { hash: string; salt: string } {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  return { salt, hash: derived.toString('hex') };
}

export function verifyPassword(attempt: string, storedSaltHash: string): boolean {
  const parts = storedSaltHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  try {
    const derived = crypto.scryptSync(attempt, salt, SCRYPT_KEYLEN);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export interface UserCredentialRow {
  user_id: string;
  email: string;
  password_hash: string;
  password_salt: string | null;
  role: string;
}

export function getUserCredential(userIdOrEmail: string): UserCredentialRow | null {
  if (!userIdOrEmail) return null;
  const row = getDb()
    .prepare(
      `SELECT uc.user_id, uc.email, uc.password_hash, uc.password_salt, uc.role
       FROM user_credentials uc
       LEFT JOIN users u ON u.id = uc.user_id
       WHERE uc.user_id = ? OR lower(uc.email) = lower(?) OR lower(u.email) = lower(?)
       LIMIT 1`
    )
    .get(userIdOrEmail, userIdOrEmail, userIdOrEmail) as any;
  return row ? (row as UserCredentialRow) : null;
}

export function setUserCredential(
  userId: string,
  email: string,
  password: string,
  role: string = 'user'
): UserCredentialRow {
  const { salt, hash } = hashPassword(password);
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO user_credentials (user_id, email, password_hash, password_salt, role, created_at, updated_at)
     VALUES (@user_id, @email, @password_hash, @password_salt, @role, @now, @now)
     ON CONFLICT(user_id) DO UPDATE SET
       email=excluded.email, password_hash=excluded.password_hash, password_salt=excluded.password_salt,
       role=excluded.role, updated_at=excluded.updated_at`
  ).run({ user_id: userId, email: email.toLowerCase().trim(), password_hash: `${salt}:${hash}`, password_salt: salt, role, now });
  return getUserCredential(userId)!;
}

export function removeUserCredential(userId: string): void {
  if (!userId) return;
  getDb().prepare('DELETE FROM user_credentials WHERE user_id = ?').run(userId);
}

/* ------------------------------------------------------------
   Auth sessions (auth_sessions table)
   ------------------------------------------------------------ */
export interface AuthSessionRow {
  token: string;
  refresh_token: string | null;
  user_id: string;
  expires_at: string;
}

export function createAuthSession(token: string, refreshToken: string | null, userId: string, ttlMs: number): AuthSessionRow {
  const db = getDb();
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);
  db.prepare(
    `INSERT INTO auth_sessions (token, refresh_token, user_id, expires_at, created_at)
     VALUES (@token, @refresh_token, @user_id, @expires_at, @created_at)`
  ).run({
    token,
    refresh_token: refreshToken,
    user_id: userId,
    expires_at: expiresAt.toISOString(),
    created_at: now.toISOString()
  });
  return { token, refresh_token: refreshToken, user_id: userId, expires_at: expiresAt.toISOString() };
}

export function getAuthSession(token: string): AuthSessionRow | null {
  if (!token) return null;
  const row = getDb().prepare('SELECT * FROM auth_sessions WHERE token = ?').get(token) as any;
  if (!row) return null;
  if (Date.now() > new Date(row.expires_at).getTime()) {
    getDb().prepare('DELETE FROM auth_sessions WHERE token = ?').run(token);
    return null;
  }
  return row;
}

export function deleteAuthSession(token: string): void {
  if (!token) return;
  getDb().prepare('DELETE FROM auth_sessions WHERE token = ?').run(token);
}

export function deleteAuthSessionsForUser(userId: string): void {
  if (!userId) return;
  getDb().prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(userId);
}

export function deleteExpiredAuthSessions(): void {
  getDb().prepare("DELETE FROM auth_sessions WHERE datetime(expires_at) <= datetime('now')").run();
}

/* ------------------------------------------------------------
   OTP / pending verifications (pending_verifications table)
   ------------------------------------------------------------ */
export interface OtpRecord {
  email: string;
  otp_hash: string;
  expires_at: string;
}

export function storeOtp(email: string, otpHash: string, expiresAt: Date): void {
  const db = getDb();
  db.prepare(
    `INSERT INTO pending_verifications (email, otp_hash, expires_at, created_at)
     VALUES (@email, @otp_hash, @expires_at, @created_at)
     ON CONFLICT(email) DO UPDATE SET otp_hash=excluded.otp_hash, expires_at=excluded.expires_at, created_at=excluded.created_at`
  ).run({ email: email.toLowerCase().trim(), otp_hash: otpHash, expires_at: expiresAt.toISOString(), created_at: new Date().toISOString() });
}

export function getOtp(email: string): OtpRecord | null {
  if (!email) return null;
  const row = getDb().prepare('SELECT * FROM pending_verifications WHERE lower(email) = lower(?) LIMIT 1').get(email.trim()) as any;
  if (!row) return null;
  if (Date.now() > new Date(row.expires_at).getTime()) {
    getDb().prepare('DELETE FROM pending_verifications WHERE lower(email) = lower(?)').run(email.trim());
    return null;
  }
  return row;
}

export function deleteOtp(email: string): void {
  if (!email) return;
  getDb().prepare('DELETE FROM pending_verifications WHERE lower(email) = lower(?)').run(email.trim());
}

export function deleteExpiredOtps(): void {
  getDb().prepare("DELETE FROM pending_verifications WHERE datetime(expires_at) <= datetime('now')").run();
}

function wouldCreateParentCycle(
  userId: string,
  candidateParentId: string,
  field: 'sponsorId' | 'placementParentId'
): boolean {
  if (!candidateParentId || isVirtualRootRef(candidateParentId)) return false;
  const target = userId.toLowerCase().trim();
  if (candidateParentId.toLowerCase().trim() === target) return true;
  const all = getAllUsers();
  const byId = new Map(all.map(u => [u.id.toLowerCase().trim(), u]));
  const seen = new Set<string>([target]);
  let curId: string | undefined = candidateParentId.toLowerCase().trim();
  while (curId && !isVirtualRootRef(curId)) {
    if (seen.has(curId)) return true;
    seen.add(curId);
    const parent = byId.get(curId);
    if (!parent) break;
    curId = (field === 'sponsorId' ? parent.sponsorId : parent.placementParentId)?.toLowerCase().trim();
  }
  return false;
}

export interface UpsertUserOptions {
  /**
   * Internal/trusted writers only (seed, migrations, tests, placement engine).
   * Normal upserts — especially `PUT /api/db/users` from the browser — MUST NOT
   * write placement fields; those change exclusively through the authorized
   * placement operations (`assignPlacement`).
   */
  trustedPlacementWrite?: boolean;
  /**
   * Set on every write that originates from an HTTP client (even an admin HTTP
   * client). When true, authoritative server-owned fields — financial values,
   * rank / eligibility / KYC status, and placement fields — are NEVER taken
   * from the request body. Only the server's own internal writers (Callex sync,
   * recalculation, test seeding, migrations) may set those values.
   */
  clientWrite?: boolean;
}

export function upsertUser(
  user: Partial<DbUser> & { id: string; email: string },
  options: UpsertUserOptions = {}
): DbUser {
  const db = getDb();
  const existing = getUserById(user.id) || getUserById(user.email);
  const canonicalId = existing?.id ?? user.id;
  if (isVirtualRootRef(canonicalId)) {
    throw new Error(`Virtual root sentinel "${canonicalId}" cannot be persisted as a user row.`);
  }
  const trustedPlacement = options.trustedPlacementWrite === true;
  const clientWrite = options.clientWrite === true;
  // Server-owned fields: an HTTP client may never supply them. For a brand-new
  // row they default to safe values; for an existing row the stored value wins.
  const serverField = <K extends keyof DbUser>(field: K, fallback: DbUser[K]): DbUser[K] =>
    clientWrite ? ((existing?.[field] ?? fallback) as DbUser[K]) : ((user[field] ?? existing?.[field] ?? fallback) as DbUser[K]);
  const levelNumber = user.levelNumber ?? getLevelIndexFromLevelString(user.level);
  const letter = user.levelLetter || LEVEL_COMMISSION_RATES.find(l => l.levelNumber === levelNumber)?.letter || null;
  // Global Position is an INDEPENDENT field: the member's seat in the whole TGEX
  // Hybrid System (A..Z, no 20-layer cap). When a caller omits it we fall back to
  // the stored value, then to the derived level letter, so it never silently regresses.
  const globalPosition = user.globalPosition ?? existing?.globalPosition ?? letter;

  // Permanent Sponsor Immutability Guard:
  // Once a user has a valid non-empty sponsor that still exists in DB (or virtual root on apex),
  // a registration retry / profile upsert must NEVER silently overwrite sponsor_id.
  let resolvedSponsorId = user.sponsorId ?? existing?.sponsorId ?? '';
  let resolvedSponsorName = user.sponsorName ?? existing?.sponsorName ?? '';
  if (existing?.sponsorId) {
    const existingSponsorIsRootApex =
      existing.id === APEX_ROOT_USER_ID && isVirtualRootRef(existing.sponsorId);
    const existingSponsorPresent =
      existingSponsorIsRootApex || !!getUserById(existing.sponsorId);
    if (existingSponsorPresent && resolvedSponsorId !== existing.sponsorId) {
      resolvedSponsorId = existing.sponsorId;
      resolvedSponsorName = existing.sponsorName || resolvedSponsorName;
    }
  }
  if (wouldCreateParentCycle(canonicalId, resolvedSponsorId, 'sponsorId')) {
    throw new Error(`Invalid sponsorId "${resolvedSponsorId}" for ${canonicalId}: cycle or self-reference detected.`);
  }

  // --- Placement fields (sponsor relationship ≠ placement relationship) ---
  // A brand-new member always enters PENDING_PLACEMENT with no structural seat.
  // An existing member's placement is NEVER touched by a generic upsert — only
  // `assignPlacement` (or a trusted internal writer) may change it.
  let resolvedPlacementId = '';
  let resolvedPlacementName = '';
  let resolvedPlacementSide: 'left' | 'center' | 'right' = 'center';
  let resolvedPlacementStatus: 'PENDING_PLACEMENT' | 'ACTIVE' = 'PENDING_PLACEMENT';
  let resolvedPlacementOffset = 1;
  let resolvedPlacementDepth: number | null = null;
  let resolvedPlacedBy: string | null = null;
  let resolvedPlacedAt: string | null = null;

  if (existing) {
    resolvedPlacementId = existing.placementParentId || '';
    resolvedPlacementName = existing.placementName || '';
    resolvedPlacementSide = existing.placementSide || 'center';
    resolvedPlacementStatus = existing.placementStatus === 'PENDING_PLACEMENT' ? 'PENDING_PLACEMENT' : 'ACTIVE';
    resolvedPlacementOffset = existing.placementOffset ?? 1;
    resolvedPlacementDepth = existing.placementDepth ?? null;
    resolvedPlacedBy = existing.placedBy ?? null;
    resolvedPlacedAt = existing.placedAt ?? null;
  }

  if (trustedPlacement) {
    resolvedPlacementId = user.placementParentId ?? existing?.placementParentId ?? '';
    resolvedPlacementName = user.placementName ?? existing?.placementName ?? '';
    resolvedPlacementSide = user.placementSide ?? existing?.placementSide ?? 'center';
    resolvedPlacementOffset = Math.max(1, Math.floor(Number(user.placementOffset ?? existing?.placementOffset ?? 1) || 1));
    resolvedPlacementStatus =
      user.placementStatus === 'PENDING_PLACEMENT' || user.placementStatus === 'ACTIVE'
        ? user.placementStatus
        : existing?.placementStatus ?? (resolvedPlacementId ? 'ACTIVE' : 'PENDING_PLACEMENT');
    resolvedPlacementDepth =
      user.placementDepth !== undefined
        ? user.placementDepth
        : existing?.placementDepth ?? null;
    resolvedPlacedBy = user.placedBy ?? existing?.placedBy ?? null;
    resolvedPlacedAt = user.placedAt ?? existing?.placedAt ?? null;
    if (wouldCreateParentCycle(canonicalId, resolvedPlacementId, 'placementParentId')) {
      resolvedPlacementId = existing?.placementParentId && !wouldCreateParentCycle(canonicalId, existing.placementParentId, 'placementParentId')
        ? existing.placementParentId
        : '';
    }
    if (resolvedPlacementStatus === 'PENDING_PLACEMENT') {
      resolvedPlacementDepth = null;
    }
  }

  const values = {
    id: canonicalId,
    full_name: user.fullName ?? existing?.fullName ?? '',
    username: user.username ?? existing?.username ?? canonicalId,
    email: user.email,
    phone: user.phone ?? existing?.phone ?? '',
    country: user.country ?? existing?.country ?? '',
    role: serverField('role', 'user'),
    is_verified: serverField('isVerified', false) ? 1 : 0,
    referral_code: serverField('referralCode', undefined) ?? null,
    sponsor_id: resolvedSponsorId,
    sponsor_name: resolvedSponsorName,
    placement_parent_id: resolvedPlacementId,
    placement_name: resolvedPlacementName,
    placement_side: resolvedPlacementSide,
    placement_status: resolvedPlacementStatus,
    placement_offset: resolvedPlacementOffset,
    placement_depth: resolvedPlacementDepth,
    placed_by: resolvedPlacedBy,
    placed_at: resolvedPlacedAt || null,
    rank_name: serverField('rank', 'Starter'),
    level: serverField('level', ''),
    level_letter: clientWrite ? (existing?.levelLetter ?? letter) : letter,
    level_number: clientWrite ? (existing?.levelNumber ?? levelNumber) : levelNumber,
    global_position: clientWrite ? (existing?.globalPosition ?? globalPosition) : globalPosition,
    kyc_status: serverField('kycStatus', 'not_submitted'),
    kyc_rejection_reason: serverField('kycRejectionReason', undefined) ?? null,
    account_status: serverField('accountStatus', 'pending'),
    account_mode: serverField('accountMode', 'live'),
    active_capital_usdt: serverField('activeCapitalUsdt', 0),
    volume_usdt: serverField('volumeUsdt', 0),
    profit_usdt: serverField('profitUsdt', 0),
    total_earnings_usdt: serverField('totalEarningsUsdt', 0),
    current_month_earnings_usdt: serverField('currentMonthEarningsUsdt', 0),
    token_balance: serverField('tokenBalance', 0),
    wallet_address: user.walletAddress ?? existing?.walletAddress ?? null,
    two_factor_enabled: (user.twoFactorEnabled ?? existing?.twoFactorEnabled) ? 1 : 0,
    callex_deposits_usdt: serverField('callexDepositsUsdt', 0),
    callex_copy_profit_usdt: serverField('callexCopyProfitUsdt', 0),
    callex_total_balance_usdt: serverField('callexTotalBalanceUsdt', 0),
    callex_synced_at: serverField('callexSyncedAt', undefined) || null,
    callex_registered: serverField('callexRegistered', false) ? 1 : 0,
    callex_cumulative_profit_usdt: serverField('callexCumulativeProfitUsdt', 0),
    callex_week_profit_usdt: serverField('callexWeekProfitUsdt', 0),
    callex_prev_cumulative_usdt: serverField('callexPrevCumulativeUsdt', 0),
    callex_last_period_key: serverField('callexLastPeriodKey', null) ?? null,
    callex_week_key: serverField('callexWeekKey', null) ?? null,
    callex_weekly_profit_usdt: serverField('callexWeeklyProfitUsdt', 0),
    callex_weekly_total_profit_usdt: serverField('callexWeeklyTotalProfitUsdt', 0),
    callex_sync_status: serverField('callexSyncStatus', null) ?? null,
    callex_pending_review_profit_usdt: serverField('callexPendingReviewProfitUsdt', 0),
    registration_date: user.registrationDate || existing?.registrationDate || new Date().toISOString(),
    last_login: user.lastLogin || existing?.lastLogin || null
  };

  db.prepare(
    `INSERT INTO users (id, full_name, username, email, phone, country, role, is_verified, referral_code,
      sponsor_id, sponsor_name, placement_parent_id, placement_name, placement_side,
      placement_status, placement_offset, placement_depth, placed_by, placed_at, rank_name, level, level_letter,
      level_number, global_position, kyc_status, kyc_rejection_reason, account_status, account_mode, active_capital_usdt, volume_usdt,
      profit_usdt, total_earnings_usdt, current_month_earnings_usdt, token_balance, wallet_address, two_factor_enabled,
      callex_deposits_usdt, callex_copy_profit_usdt, callex_total_balance_usdt, callex_synced_at, callex_registered,
      callex_cumulative_profit_usdt, callex_week_profit_usdt, callex_prev_cumulative_usdt, callex_last_period_key,
      callex_week_key, callex_weekly_profit_usdt, callex_weekly_total_profit_usdt,
      callex_sync_status, callex_pending_review_profit_usdt,
      registration_date, last_login)
    VALUES (@id, @full_name, @username, @email, @phone, @country, @role, @is_verified, @referral_code,
      @sponsor_id, @sponsor_name, @placement_parent_id, @placement_name, @placement_side,
      @placement_status, @placement_offset, @placement_depth, @placed_by, @placed_at, @rank_name, @level, @level_letter,
      @level_number, @global_position, @kyc_status, @kyc_rejection_reason, @account_status, @account_mode, @active_capital_usdt, @volume_usdt,
      @profit_usdt, @total_earnings_usdt, @current_month_earnings_usdt, @token_balance, @wallet_address, @two_factor_enabled,
      @callex_deposits_usdt, @callex_copy_profit_usdt, @callex_total_balance_usdt, @callex_synced_at, @callex_registered,
      @callex_cumulative_profit_usdt, @callex_week_profit_usdt, @callex_prev_cumulative_usdt, @callex_last_period_key,
      @callex_week_key, @callex_weekly_profit_usdt, @callex_weekly_total_profit_usdt,
      @callex_sync_status, @callex_pending_review_profit_usdt,
      @registration_date, @last_login)
    ON CONFLICT(id) DO UPDATE SET
      full_name=excluded.full_name, username=excluded.username, email=excluded.email, phone=excluded.phone,
      country=excluded.country, role=excluded.role, is_verified=excluded.is_verified, referral_code=excluded.referral_code,
      sponsor_id=excluded.sponsor_id, sponsor_name=excluded.sponsor_name, placement_parent_id=excluded.placement_parent_id,
      placement_name=excluded.placement_name, placement_side=excluded.placement_side,
      placement_status=excluded.placement_status, placement_offset=excluded.placement_offset,
      placement_depth=excluded.placement_depth, placed_by=excluded.placed_by, placed_at=excluded.placed_at,
      rank_name=excluded.rank_name,
      level=excluded.level, level_letter=excluded.level_letter, level_number=excluded.level_number,
      global_position=excluded.global_position,
      kyc_status=excluded.kyc_status, kyc_rejection_reason=excluded.kyc_rejection_reason,
      account_status=excluded.account_status, account_mode=excluded.account_mode,
      active_capital_usdt=excluded.active_capital_usdt, volume_usdt=excluded.volume_usdt, profit_usdt=excluded.profit_usdt,
      total_earnings_usdt=excluded.total_earnings_usdt, current_month_earnings_usdt=excluded.current_month_earnings_usdt,
      token_balance=excluded.token_balance, wallet_address=excluded.wallet_address,
      two_factor_enabled=excluded.two_factor_enabled, callex_deposits_usdt=excluded.callex_deposits_usdt,
      callex_copy_profit_usdt=excluded.callex_copy_profit_usdt, callex_total_balance_usdt=excluded.callex_total_balance_usdt,
      callex_synced_at=excluded.callex_synced_at, callex_registered=excluded.callex_registered,
      callex_cumulative_profit_usdt=excluded.callex_cumulative_profit_usdt, callex_week_profit_usdt=excluded.callex_week_profit_usdt,
      callex_prev_cumulative_usdt=excluded.callex_prev_cumulative_usdt, callex_last_period_key=excluded.callex_last_period_key,
      callex_week_key=excluded.callex_week_key, callex_weekly_profit_usdt=excluded.callex_weekly_profit_usdt,
      callex_weekly_total_profit_usdt=excluded.callex_weekly_total_profit_usdt,
      callex_sync_status=excluded.callex_sync_status, callex_pending_review_profit_usdt=excluded.callex_pending_review_profit_usdt,
      registration_date=excluded.registration_date, last_login=excluded.last_login, updated_at=datetime('now')`
  ).run(values);

  if (trustedPlacement) {
    syncPlacementDerived(canonicalId);
  }

  return getUserById(canonicalId)!;
}

/**
 * Recomputes `placement_depth` from the live placement chain and refreshes the
 * derived `placement_closure` rows for one member. Pending members keep a NULL
 * depth and own no closure rows.
 */
export function syncPlacementDerived(userId: string): void {
  const db = getDb();
  const all = getAllUsers();
  const target = all.find(u => u.id === userId);
  if (!target) return;
  const refs = all.map(u => ({
    id: u.id,
    placementParentId: u.placementParentId || '',
    placementOffset: placementOffsetOf(u),
    placementStatus: u.placementStatus || PLACEMENT_STATUS.ACTIVE
  }));
  const depths = computePlacementDepths(refs);
  const tx = db.transaction(() => {
    if ((target.placementStatus || PLACEMENT_STATUS.ACTIVE) === PLACEMENT_STATUS.PENDING) {
      db.prepare('UPDATE users SET placement_depth = NULL WHERE id = ?').run(userId);
      db.prepare('DELETE FROM placement_closure WHERE descendant_id = ? OR ancestor_id = ?').run(userId, userId);
      return;
    }
    db.prepare('UPDATE users SET placement_depth = ? WHERE id = ?').run(depths.get(userId) ?? 0, userId);
    db.prepare('DELETE FROM placement_closure WHERE descendant_id = ?').run(userId);
    db.prepare('INSERT OR REPLACE INTO placement_closure (ancestor_id, descendant_id, depth) VALUES (?, ?, 0)').run(userId, userId);
    for (const a of getPlacementAncestors(refs, userId, 1_000_000, { includePending: false })) {
      db.prepare('INSERT OR REPLACE INTO placement_closure (ancestor_id, descendant_id, depth) VALUES (?, ?, ?)').run(
        a.ancestor.id,
        userId,
        a.level
      );
    }
  });
  tx();
}

export function bulkUpsertUsers(users: any[], options: UpsertUserOptions = {}): number {
  const db = getDb();
  const tx = db.transaction(() => {
    for (const u of users) upsertUser(u, options);
  });
  tx();
  return users.length;
}

export function markUserDeleted(keys: string[]): void {
  const db = getDb();
  const clean = Array.from(new Set(keys.filter(Boolean).map(k => String(k).toLowerCase().trim())));
  const insert = db.prepare('INSERT OR IGNORE INTO deleted_users (user_key) VALUES (?)');
  const tx = db.transaction(() => {
    for (const k of clean) insert.run(k);
    const deleted = new Set(clean);
    const rows = db.prepare('SELECT id, email, sponsor_id, sponsor_name, placement_parent_id, placement_name FROM users').all() as Array<{
      id: string; email: string; sponsor_id?: string; sponsor_name?: string; placement_parent_id?: string; placement_name?: string;
    }>;
    for (const row of rows) {
      if (!userMatchesDeletedKeys(row, deleted)) continue;
      const fallbackSponsorId = row.sponsor_id && row.sponsor_id !== row.id ? row.sponsor_id : APEX_ROOT_USER_ID;
      const fallbackSponsorName = row.sponsor_name || 'Tgex Academy-ROOT';
      const fallbackPlacementId = row.placement_parent_id && row.placement_parent_id !== row.id ? row.placement_parent_id : fallbackSponsorId;
      const fallbackPlacementName = row.placement_name || fallbackSponsorName;
      // Reparent direct children so the hybrid tree stays connected after deletion.
      db.prepare(
        `UPDATE users SET sponsor_id = ?, sponsor_name = ?, updated_at = datetime('now')
         WHERE lower(sponsor_id) = lower(?) OR lower(sponsor_id) = lower(?)`
      ).run(fallbackSponsorId, fallbackSponsorName, row.id, row.email || '');
      db.prepare(
        `UPDATE users SET placement_parent_id = ?, placement_name = ?, updated_at = datetime('now')
         WHERE lower(placement_parent_id) = lower(?) OR lower(placement_parent_id) = lower(?)`
      ).run(fallbackPlacementId, fallbackPlacementName, row.id, row.email || '');
      db.prepare('DELETE FROM users WHERE id = ?').run(row.id);
      db.prepare('DELETE FROM user_credentials WHERE user_id = ? OR lower(email) = lower(?)').run(row.id, row.email || '');
      db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(row.id);
      db.prepare('DELETE FROM user_rank_overrides WHERE lower(user_key) = lower(?) OR lower(user_key) = lower(?)').run(row.id, row.email || '');
      db.prepare('DELETE FROM documents WHERE doc_key IN (?, ?)').run(
        `user_notifications_v1_${row.id}`,
        `user_notifications_v1_${row.email || ''}`
      );
    }
  });
  tx();
  try {
    backfillPlacementData(db);
  } catch {
    // Derived placement data will be rebuilt on the next boot if needed.
  }
}

export function getDeletedKeys(): string[] {
  return (getDb().prepare('SELECT user_key FROM deleted_users').all() as any[]).map(r => r.user_key);
}

export function unmarkUserDeleted(keys: string[]): void {
  const clean = keys.filter(Boolean).map(k => k.toLowerCase().trim());
  if (clean.length === 0) return;
  const placeholders = clean.map(() => '?').join(',');
  getDb().prepare(`DELETE FROM deleted_users WHERE user_key IN (${placeholders})`).run(...clean);
}

// ------------------------------------------------------------
// Rank overrides (manual rank assignment by admins)
// ------------------------------------------------------------
export function getAllRankOverrides(): Record<string, string> {
  return getRankOverrides();
}

export const RANK_OVERRIDE_AUDIT_DOC_KEY = 'tgex_rank_override_audit';

export interface RankOverrideAuditRecord {
  id: string;
  userKey: string;
  previousRankId: string | null;
  newRankId: string | null;
  actor: string;
  reason?: string;
  timestamp: string;
}

export function getRankOverrideAuditLog(): RankOverrideAuditRecord[] {
  const raw = getAllDocuments()[RANK_OVERRIDE_AUDIT_DOC_KEY];
  if (raw && Array.isArray(raw.records)) return raw.records;
  return [];
}

export function setRankOverride(userKey: string, rankId: string, actor: string = 'admin', reason?: string): void {
  if (!userKey) return;
  const key = userKey.toLowerCase().trim();
  const cleanRank = String(rankId || '').trim();
  if (cleanRank && !Object.prototype.hasOwnProperty.call(RANK_TIER_ORDER, cleanRank)) {
    throw new Error(`Invalid contractual rankId "${cleanRank}" for rank override.`);
  }
  const db = getDb();
  const prevRow = db.prepare('SELECT rank_id FROM user_rank_overrides WHERE user_key = ?').get(key) as { rank_id?: string } | undefined;
  const prevRankId = prevRow?.rank_id ?? null;

  if (!cleanRank) {
    db.prepare('DELETE FROM user_rank_overrides WHERE user_key = ?').run(key);
  } else {
    db.prepare(
      `INSERT INTO user_rank_overrides (user_key, rank_id, updated_at) VALUES (?, ?, datetime('now'))
       ON CONFLICT(user_key) DO UPDATE SET rank_id=excluded.rank_id, updated_at=datetime('now')`
    ).run(key, cleanRank);
  }

  const audit = getRankOverrideAuditLog();
  audit.push({
    id: `ROA-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userKey: key,
    previousRankId: prevRankId,
    newRankId: cleanRank || null,
    actor: (actor || 'admin').toLowerCase(),
    reason,
    timestamp: new Date().toISOString()
  });
  putDocument(RANK_OVERRIDE_AUDIT_DOC_KEY, { records: audit.slice(-500) });
}

// ------------------------------------------------------------
// Management rank approvals (ماده ۱۱/۱۹) — persistent, audited workflow.
// Only ranks flagged `requiresManagementApproval` (راهبر / راهبر ارشد) need this.
// Records live in the synced `documents` store under a single key so the browser
// rank UI and the server-side commission engine read exactly the same source.
// ------------------------------------------------------------
export { RANK_APPROVALS_DOC_KEY, APPROVAL_REQUIRED_RANK_IDS, APPROVAL_CAP_RANK_ID };
export type { RankApprovalRecord };

export function getRankApprovalRecords(): RankApprovalRecord[] {
  const raw = getAllDocuments()[RANK_APPROVALS_DOC_KEY];
  if (!raw) return [];
  if (Array.isArray(raw?.records)) {
    return raw.records.filter((r: any) => r && typeof r === 'object' && r.rankId);
  }
  return [];
}

/**
 * Records a management decision for a user's rank. The latest decision for a
 * given (user, rank) pair wins; the full history is preserved as separate records
 * for audit purposes (older decisions for the same pair are kept when their
 * status differs).
 */
export function recordRankApproval(
  input: { userId?: string; userEmail?: string; rankId: string; status: 'approved' | 'rejected'; note?: string },
  adminEmail: string
): RankApprovalRecord {
  const records = getRankApprovalRecords();
  const userKey = String(input.userId || input.userEmail || '').toLowerCase().trim();
  if (!userKey) throw new Error('userId or userEmail is required');
  if (!input.rankId) throw new Error('rankId is required');

  const record: RankApprovalRecord = {
    id: `RA-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    userKey,
    userId: input.userId || '',
    userEmail: input.userEmail || '',
    rankId: input.rankId,
    status: input.status,
    approvedBy: (adminEmail || '').toLowerCase(),
    approvedAt: new Date().toISOString(),
    note: input.note || ''
  };

  // A single current decision per (userKey, rankId); keep history for the others.
  const superseded = records.filter(r => r.userKey === userKey && r.rankId === input.rankId);
  const next = records.filter(r => !(r.userKey === userKey && r.rankId === input.rankId));
  next.push(record);
  // Retain a compact audit trail of the replaced decisions.
  for (const old of superseded) {
    if (old.status !== record.status) {
      next.push({ ...old, id: `${old.id}-superseded-${record.id}` });
    }
  }
  putDocument(RANK_APPROVALS_DOC_KEY, { records: next });
  return record;
}

// Approval constants & capping live in commissionEngine.ts for client/server parity.

// ------------------------------------------------------------
// Documents: generic JSON store for content-style datasets
// (KYC applications, support tickets, CMS, SEO, Blog, admin
// registries). Keeps the exact frontend JSON shape.
// ------------------------------------------------------------
/**
 * Document keys that must NEVER be readable or writable through the generic
 * document store. `user_credentials` is the deprecated plaintext-password
 * document (S-2); `auth_session*` rows hold browser login sessions. Passwords
 * live exclusively in the `user_credentials` SQL table as scrypt hashes.
 */
export function isProtectedDocumentKey(key: string): boolean {
  const k = String(key || '').toLowerCase();
  return k === LEGACY_CREDENTIALS_DOC_KEY || k.startsWith('auth_session') || k.startsWith('user_credential');
}

export function getAllDocuments(): Record<string, any> {
  const rows = getDb().prepare('SELECT doc_key, doc_value FROM documents').all() as any[];
  const out: Record<string, any> = {};
  for (const r of rows) {
    if (isProtectedDocumentKey(r.doc_key)) continue;
    try {
      out[r.doc_key] = r.doc_value ? JSON.parse(r.doc_value) : null;
    } catch {
      out[r.doc_key] = null;
    }
  }
  return out;
}

export function putDocument(key: string, value: any): void {
  if (!key || isProtectedDocumentKey(key)) return;
  getDb().prepare(
    `INSERT INTO documents (doc_key, doc_value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(doc_key) DO UPDATE SET doc_value=excluded.doc_value, updated_at=datetime('now')`
  ).run(key, JSON.stringify(value ?? null));
}

export function putDocuments(map: Record<string, any>): void {
  const db = getDb();
  const tx = db.transaction(() => {
    for (const k of Object.keys(map || {})) putDocument(k, map[k]);
  });
  tx();
}

// ------------------------------------------------------------
// Commission config
// ------------------------------------------------------------
export function getCommissionLevels(): CommissionLevelRow[] {
  return (getDb().prepare('SELECT * FROM commission_levels ORDER BY level_number').all() as any[]).map(r => ({
    levelNumber: r.level_number,
    letter: r.letter,
    rate: r.rate_percent,
    tierGroup: r.tier_group,
    req: r.requirement
  }));
}

function getRankOverrides(): Record<string, string> {
  const rows = getDb().prepare('SELECT user_key, rank_id FROM user_rank_overrides').all() as any[];
  const map: Record<string, string> = {};
  for (const r of rows) map[r.user_key.toLowerCase()] = r.rank_id;
  return map;
}

function getDirectReferrals(users: DbUser[], userId: string): DbUser[] {
  const idLower = userId.toLowerCase().trim();
  const cleanCurrent = cleanKey(userId);
  const me = users.find(u => u.id === userId);
  const myEmail = (me?.email || '').toLowerCase().trim();
  const myUsername = (me?.username || '').toLowerCase().trim();
  return users.filter(u => {
    const sId = (u.sponsorId || '').toLowerCase().trim();
    if (!sId) return false;
    const sClean = cleanKey(sId);
    return (
      sId === idLower ||
      (cleanCurrent.length > 3 && sClean === cleanCurrent) ||
      (myEmail && sId === myEmail) ||
      (myUsername && sId === myUsername)
    );
  });
}

// ------------------------------------------------------------
// Platform settings — the persisted MatrixPolicy lives here so the server
// and the browser cache evaluate the exact same commission interpretation.
// ------------------------------------------------------------
export function getPlatformSettings(): Record<string, string> {
  const rows = getDb().prepare('SELECT setting_key, setting_value FROM platform_settings').all() as any[];
  const out: Record<string, string> = {};
  for (const r of rows) out[r.setting_key] = r.setting_value ?? '';
  return out;
}

export function setPlatformSetting(key: string, value: string): void {
  getDb().prepare(
    `INSERT INTO platform_settings (setting_key, setting_value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now')`
  ).run(key, String(value));
}

export function getMatrixPolicy(): MatrixPolicy {
  const settings = getPlatformSettings();
  const hasAny = Object.values(MATRIX_POLICY_SETTING_KEYS).some(k => settings[k] !== undefined && settings[k] !== '');
  if (!hasAny) return normalizeMatrixPolicy(DEFAULT_PLATFORM_MATRIX_POLICY);
  return matrixPolicyFromSettings(settings);
}

export function setMatrixPolicy(policy: Partial<MatrixPolicy>): MatrixPolicy {
  const next = normalizeMatrixPolicy({ ...getMatrixPolicy(), ...policy });
  const tx = getDb().transaction(() => {
    for (const [k, v] of Object.entries(matrixPolicyToSettings(next))) setPlatformSetting(k, v);
  });
  tx();
  return next;
}

// ------------------------------------------------------------
// Settlement period finalization — a finalized period is never rewritten.
// ------------------------------------------------------------
export interface CommissionPeriodRow {
  periodKey: string;
  status: 'open' | 'finalized';
  finalizedAt?: string;
  finalizedBy?: string;
  note?: string;
}

function rowToPeriod(row: any): CommissionPeriodRow {
  return {
    periodKey: row.period_key,
    status: row.status === 'finalized' ? 'finalized' : 'open',
    finalizedAt: row.finalized_at || undefined,
    finalizedBy: row.finalized_by || undefined,
    note: row.note || undefined
  };
}

export function getCommissionPeriod(periodKey: string): CommissionPeriodRow {
  const row = getDb().prepare('SELECT * FROM commission_periods WHERE period_key = ?').get(periodKey) as any;
  return row ? rowToPeriod(row) : { periodKey, status: 'open' };
}

export function listCommissionPeriods(): CommissionPeriodRow[] {
  return (getDb().prepare('SELECT * FROM commission_periods ORDER BY period_key DESC').all() as any[]).map(rowToPeriod);
}

export function finalizeCommissionPeriod(periodKey: string, actor: string, note?: string): CommissionPeriodRow {
  const key = String(periodKey || '').trim();
  if (!/^\d{4}-\d{2}$/.test(key)) throw new Error('periodKey must be a monthly key (YYYY-MM)');
  getDb().prepare(
    `INSERT INTO commission_periods (period_key, status, finalized_at, finalized_by, note, updated_at)
     VALUES (?, 'finalized', datetime('now'), ?, ?, datetime('now'))
     ON CONFLICT(period_key) DO UPDATE SET status='finalized', finalized_at=datetime('now'),
       finalized_by=excluded.finalized_by, note=excluded.note, updated_at=datetime('now')`
  ).run(key, actor || 'admin', note ?? null);
  return getCommissionPeriod(key);
}

// ------------------------------------------------------------
// 20-level engine — thin adapter over the shared, pure commission engine
// (src/services/db/commissionEngine.ts). All contractual mathematics live
// there so the browser and the server can never diverge again.
// ------------------------------------------------------------
function buildEngineConfig(users: DbUser[] = getAllUsers()): EngineConfig {
  return buildAuthoritativeEngineConfig(users, {
    levels: getCommissionLevels().map(l => ({
      levelNumber: l.levelNumber,
      letter: l.letter,
      rate: l.rate,
      tierGroup: l.tierGroup,
      req: l.req
    })),
    overrides: getRankOverrides(),
    approvalRecords: getRankApprovalRecords(),
    matrixPolicy: getMatrixPolicy()
  });
}

export function getRelative20LevelsForUser(rootUserId: string): Relative20LevelsResult {
  if (!rootUserId || isVirtualRootRef(rootUserId)) {
    return { levels: [], dashboardCards: [], totalDownlineCount: 0, activeDownlineCount: 0, totalProfitUsdt: 0, totalCommissionUsdt: 0 };
  }
  const users = getAllUsers();
  const rootUser =
    getUserById(rootUserId) ||
    (rootUserId.toUpperCase() === APEX_ROOT_USER_ID ? users.find(u => u.id === APEX_ROOT_USER_ID) : undefined);
  if (!rootUser) {
    return { levels: [], dashboardCards: [], totalDownlineCount: 0, activeDownlineCount: 0, totalProfitUsdt: 0, totalCommissionUsdt: 0 };
  }
  return computeUserNetwork(rootUser, users, buildEngineConfig(users));
}

/** Viewer-relative Local Position + independent Global Position + referral attribution. */
export function getLocalPositionForViewer(viewerId: string, targetId: string) {
  const users = getAllUsers();
  const local = resolveLocalPosition(viewerId, targetId, users);
  if (!local) return null;
  const referral = resolveReferralAttribution(viewerId, targetId, users);
  return {
    ...local,
    referralStatus: referral?.status || 'unknown',
    referrerId: referral?.referrerId || '',
    referrerUsername: referral?.referrerUsername || '',
    referrerName: referral?.referrerName || ''
  };
}

export interface RecalculateResult {
  periodKey: string;
  skipped: boolean;
  reason?: 'PERIOD_FINALIZED';
  basis?: MatrixPolicy['basis'];
}

/** Recomputes 20-level + direct-sponsor + leadership-pool commissions for EVERY user and writes the ledger. */
export function recalculateAllNetworkEarnings(periodKeyOverride?: string): RecalculateResult {
  const db = getDb();
  const users = getAllUsers();
  const periodKey = periodKeyOverride || settlementPeriodKey();

  // Finalized periods are immutable: never silently delete/recreate their rows.
  const period = getCommissionPeriod(periodKey);
  if (period.status === 'finalized') {
    return { periodKey, skipped: true, reason: 'PERIOD_FINALIZED' };
  }

  const config = buildEngineConfig(users);
  const result = computeSystemCommissions(users, config);
  const policy = normalizeMatrixPolicy(config.matrixPolicy ?? LEGACY_MATRIX_POLICY);
  const depthById = new Map<string, number | null>();
  for (const u of users) depthById.set(u.id, u.placementDepth ?? null);

  const tx = db.transaction(() => {
    // Idempotency: only THIS period's ENGINE-GENERATED rows are replaced, inside
    // one transaction, so re-running the calculation can never duplicate payouts
    // and can never delete manually imported/adjusted ledger rows (origin='manual')
    // or rows belonging to another period (e.g. historical weekly 2026-Wnn rows).
    db.prepare("DELETE FROM commission_ledger WHERE period_key = ? AND origin = 'engine'").run(periodKey);
    const insertLedger = db.prepare(
      `INSERT INTO commission_ledger (beneficiary_id, source_user_id, source_type, level_letter, level_number,
        base_profit_usdt, rate_percent, amount_usdt, period_key, status, origin,
        idempotency_key, basis, placement_depth)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'engine', ?, ?, ?)`
    );
    const updateEarnings = db.prepare(
      'UPDATE users SET total_earnings_usdt = ?, current_month_earnings_usdt = ?, updated_at = datetime(\'now\') WHERE id = ?'
    );
    const idemKey = (beneficiaryId: string, sourceType: string, sourceUserId: string, levelNumber: number | null) =>
      `${periodKey}|${beneficiaryId}|${sourceType}|${sourceUserId || '-'}|${levelNumber ?? 0}`;

    for (const u of users) {
      const c = result.users.get(u.id);
      if (!c) continue;
      const depth = depthById.get(u.id) ?? null;

      // Matrix (network) levels — one ledger row per level with commission.
      for (const lvl of c.network.levels) {
        if (lvl.commissionEarnedUsdt > 0) {
          insertLedger.run(
            u.id, '', 'level_commission', lvl.letter, lvl.levelNumber, lvl.networkProfitUsdt, lvl.commissionRatePercent,
            lvl.commissionEarnedUsdt, periodKey,
            idemKey(u.id, 'level_commission', '', lvl.levelNumber), policy.basis, depth
          );
        }
      }

      // Direct referral commission — one ledger row per eligible direct source.
      for (const d of c.directSources) {
        insertLedger.run(
          u.id, d.sourceUserId, 'direct_referral', null, null, d.baseProfitUsdt,
          config.directPercent ?? DIRECT_REFERRAL_BONUS_PERCENT, d.amountUsdt, periodKey,
          idemKey(u.id, 'direct_referral', d.sourceUserId, null), policy.basis, depth
        );
      }

      // Leadership & performance pool allocation.
      if (c.leadershipPoolUsdt > 0) {
        insertLedger.run(
          u.id, '', 'leadership_pool', null, null, result.totalEligibleProfitUsdt,
          config.leadershipPoolPercent ?? LEADERSHIP_POOL_BONUS_PERCENT, c.leadershipPoolUsdt, periodKey,
          idemKey(u.id, 'leadership_pool', '', null), policy.basis, depth
        );
      }

      updateEarnings.run(c.totalCommissionUsdt, c.totalCommissionUsdt, u.id);
    }
  });
  tx();
  return { periodKey, skipped: false, basis: policy.basis };
}

// ============================================================
// Positioning operations (server-authoritative)
// ============================================================

export interface PositioningRuleRow {
  id: string;
  rankId: string | null;
  colorKey: string | null;
  maxPlacementDepth: number;
  maxGlobalDepth: number | null;
  maxDirectPlacements: number | null;
  isActive: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

function rowToRule(r: any): PositioningRuleRow {
  return {
    id: r.id,
    rankId: r.rank_id || null,
    colorKey: r.color_key || null,
    maxPlacementDepth: Number(r.max_placement_depth),
    maxGlobalDepth: r.max_global_depth === null || r.max_global_depth === undefined ? null : Number(r.max_global_depth),
    maxDirectPlacements: r.max_direct_placements === null || r.max_direct_placements === undefined ? null : Number(r.max_direct_placements),
    isActive: Boolean(r.is_active),
    updatedBy: r.updated_by || undefined,
    updatedAt: r.updated_at || undefined
  };
}

export function listPositioningRules(): PositioningRuleRow[] {
  return (getDb().prepare('SELECT * FROM positioning_rules ORDER BY rank_id, color_key, id').all() as any[]).map(rowToRule);
}

export function getPositioningRule(id: string): PositioningRuleRow | null {
  if (!id) return null;
  const row = getDb().prepare('SELECT * FROM positioning_rules WHERE id = ?').get(id) as any;
  return row ? rowToRule(row) : null;
}

export function upsertPositioningRule(
  input: Partial<PositioningRuleRow> & { maxPlacementDepth: number },
  actor: string
): PositioningRuleRow {
  const maxDepth = Math.floor(Number(input.maxPlacementDepth));
  if (!Number.isFinite(maxDepth) || maxDepth < 1 || maxDepth > 10_000) {
    throw new Error('maxPlacementDepth must be an integer between 1 and 10000');
  }
  const rankId = input.rankId ? String(input.rankId).trim() : null;
  const colorKey = input.colorKey ? String(input.colorKey).trim() : null;
  if (!rankId && !colorKey) throw new Error('A positioning rule needs a rankId and/or a colorKey');
  const maxGlobal =
    input.maxGlobalDepth === null || input.maxGlobalDepth === undefined || (input.maxGlobalDepth as any) === ''
      ? null
      : Math.floor(Number(input.maxGlobalDepth));
  if (maxGlobal !== null && (!Number.isFinite(maxGlobal) || maxGlobal < 1)) {
    throw new Error('maxGlobalDepth must be a positive integer or null');
  }
  const maxDirect =
    input.maxDirectPlacements === null || input.maxDirectPlacements === undefined || (input.maxDirectPlacements as any) === ''
      ? null
      : Math.floor(Number(input.maxDirectPlacements));
  if (maxDirect !== null && (!Number.isFinite(maxDirect) || maxDirect < 1)) {
    throw new Error('maxDirectPlacements must be a positive integer or null');
  }
  const id = input.id && String(input.id).trim() ? String(input.id).trim() : `rule_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  getDb().prepare(
    `INSERT INTO positioning_rules (id, rank_id, color_key, max_placement_depth, max_global_depth, max_direct_placements, is_active, updated_by, updated_at)
     VALUES (@id, @rank_id, @color_key, @max_placement_depth, @max_global_depth, @max_direct_placements, @is_active, @updated_by, datetime('now'))
     ON CONFLICT(id) DO UPDATE SET
       rank_id=excluded.rank_id, color_key=excluded.color_key, max_placement_depth=excluded.max_placement_depth,
       max_global_depth=excluded.max_global_depth, max_direct_placements=excluded.max_direct_placements,
       is_active=excluded.is_active, updated_by=excluded.updated_by, updated_at=datetime('now')`
  ).run({
    id,
    rank_id: rankId,
    color_key: colorKey,
    max_placement_depth: maxDepth,
    max_global_depth: maxGlobal,
    max_direct_placements: maxDirect,
    is_active: input.isActive === false ? 0 : 1,
    updated_by: actor || 'admin'
  });
  return getPositioningRule(id)!;
}

export function deletePositioningRule(id: string): boolean {
  const res = getDb().prepare('DELETE FROM positioning_rules WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export interface ResolvedPositioningRule {
  rule: PositioningRuleRow | null;
  source: 'rank' | 'color' | 'none';
  rankId: string;
  colorKey: string | null;
  maxPlacementDepth: number | null;
  maxGlobalDepth: number | null;
  maxDirectPlacements: number | null;
}

/**
 * Resolves the active placement rule for a member: rank-specific rule first,
 * then a colour-keyed rule (ranks.badge_color — currently NULL for every rank
 * in the seed, so colour rules stay dormant until the owner defines colours).
 * No rule => null (placement is then refused: fail-closed, never guessed).
 */
export function resolvePositioningRuleForUser(
  user: DbUser,
  rules: PositioningRuleRow[] = listPositioningRules()
): ResolvedPositioningRule {
  const overrides = getRankOverrides();
  const override = overrides[(user.id || '').toLowerCase()] || overrides[(user.email || '').toLowerCase()];
  const rankId = resolveRankTier(user.rank, override);
  let colorKey: string | null = null;
  try {
    const row = getDb().prepare('SELECT badge_color FROM ranks WHERE id = ?').get(rankId) as any;
    colorKey = row?.badge_color || null;
  } catch {
    colorKey = null;
  }
  const active = rules.filter(r => r.isActive);
  const byRank = active.find(r => r.rankId && r.rankId.toLowerCase() === rankId.toLowerCase());
  if (byRank) {
    return {
      rule: byRank,
      source: 'rank',
      rankId,
      colorKey,
      maxPlacementDepth: byRank.maxPlacementDepth,
      maxGlobalDepth: byRank.maxGlobalDepth,
      maxDirectPlacements: byRank.maxDirectPlacements
    };
  }
  const byColor = colorKey
    ? active.find(r => r.colorKey && r.colorKey.toLowerCase() === colorKey!.toLowerCase())
    : undefined;
  if (byColor) {
    return {
      rule: byColor,
      source: 'color',
      rankId,
      colorKey,
      maxPlacementDepth: byColor.maxPlacementDepth,
      maxGlobalDepth: byColor.maxGlobalDepth,
      maxDirectPlacements: byColor.maxDirectPlacements
    };
  }
  return { rule: null, source: 'none', rankId, colorKey, maxPlacementDepth: null, maxGlobalDepth: null, maxDirectPlacements: null };
}

export interface PlacementHistoryRow {
  id: string;
  userId: string;
  action: string;
  sponsorId: string | null;
  previousParentId: string | null;
  newParentId: string | null;
  previousDepth: number | null;
  newDepth: number | null;
  placementOffset: number | null;
  localLevel: number | null;
  actorId: string;
  actorRole: string;
  reason: string | null;
  requestId: string | null;
  createdAt: string;
}

function rowToHistory(r: any): PlacementHistoryRow {
  return {
    id: r.id,
    userId: r.user_id,
    action: r.action,
    sponsorId: r.sponsor_id || null,
    previousParentId: r.previous_parent_id || null,
    newParentId: r.new_parent_id || null,
    previousDepth: r.previous_depth === null || r.previous_depth === undefined ? null : Number(r.previous_depth),
    newDepth: r.new_depth === null || r.new_depth === undefined ? null : Number(r.new_depth),
    placementOffset: r.placement_offset === null || r.placement_offset === undefined ? null : Number(r.placement_offset),
    localLevel: r.local_level === null || r.local_level === undefined ? null : Number(r.local_level),
    actorId: r.actor_id,
    actorRole: r.actor_role,
    reason: r.reason || null,
    requestId: r.request_id || null,
    createdAt: r.created_at
  };
}

/** Append-only audit trail. Newest first. */
export function getPlacementHistory(userId?: string, limit: number = 200): PlacementHistoryRow[] {
  const db = getDb();
  const lim = Math.max(1, Math.min(1000, Math.floor(limit) || 200));
  const rows = userId
    ? (db.prepare('SELECT * FROM placement_history WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?').all(userId, lim) as any[])
    : (db.prepare('SELECT * FROM placement_history ORDER BY created_at DESC, rowid DESC LIMIT ?').all(lim) as any[]);
  return rows.map(rowToHistory);
}

/** Members waiting for their sponsor to pick a seat (optionally scoped to one sponsor). */
export function getPendingPlacements(sponsorId?: string): DbUser[] {
  const pending = getAllUsers().filter(u => u.placementStatus === PLACEMENT_STATUS.PENDING);
  if (!sponsorId) return pending;
  const clean = cleanKey(sponsorId);
  return pending.filter(
    u => u.sponsorId && (u.sponsorId.toLowerCase() === sponsorId.toLowerCase() || cleanKey(u.sponsorId) === clean)
  );
}

export interface AssignPlacementInput {
  actorId: string;
  actorRole: 'sponsor' | 'admin';
  targetUserId: string;
  /** Placement parent; defaults to the sponsor themselves ("under self"). */
  parentId?: string;
  /** Local level of the target relative to the parent (= weighted placementOffset, >= 1). */
  level?: number;
  requestId: string;
  reason?: string;
  /** Admin override: bypasses rule limits and (if policy allows) reassigns an ACTIVE member. */
  override?: boolean;
}

export interface AssignPlacementOutcome {
  ok: boolean;
  status: number;
  code?: string;
  message?: string;
  idempotentReplay?: boolean;
  user?: DbUser;
  historyId?: string;
  placement?: { parentId: string; level: number; depth: number; label: string };
}

function isReassignEnabled(): boolean {
  const settings = getPlatformSettings();
  return settings.PLACEMENT_REASSIGN_ENABLED === '1';
}

export function assignPlacement(input: AssignPlacementInput): AssignPlacementOutcome {
  const db = getDb();
  const requestId = String(input.requestId || '').trim();
  if (!requestId || requestId.length > 128) {
    return { ok: false, status: 400, code: 'REQUEST_ID_REQUIRED', message: 'requestId is required (max 128 chars)' };
  }

  const target = getUserById(input.targetUserId);
  if (!target) {
    return { ok: false, status: 404, code: 'USER_NOT_FOUND', message: 'Target user was not found' };
  }

  // Idempotent replay: ONLY the same authenticated actor AND the same target
  // may receive the stored outcome. A different actor or target must never see
  // another request's result (S-3 cross-actor replay).
  const prev = db.prepare('SELECT * FROM placement_requests WHERE request_id = ?').get(requestId) as any;
  if (prev) {
    const sameActor = String(prev.actor_id || '').toLowerCase() === String(input.actorId || '').toLowerCase();
    const sameTarget = String(prev.target_user_id || '').toLowerCase() === target.id.toLowerCase();
    if (!sameActor || !sameTarget) {
      return {
        ok: false,
        status: 403,
        code: 'REQUEST_ACTOR_MISMATCH',
        message: 'This requestId belongs to a different actor or target user'
      };
    }
    try {
      const parsed = JSON.parse(prev.response_json || '{}') as AssignPlacementOutcome;
      return { ...parsed, idempotentReplay: true };
    } catch {
      return { ok: false, status: 500, code: 'REQUEST_REPLAY_CORRUPT', message: 'Stored request outcome is unreadable' };
    }
  }

  const recordRejection = (
    status: number,
    code: string,
    message: string,
    extra?: { parentId?: string; level?: number }
  ): AssignPlacementOutcome => {
    const outcome: AssignPlacementOutcome = { ok: false, status, code, message };
    try {
      const tx = db.transaction(() => {
        db.prepare(
          `INSERT INTO placement_history (id, user_id, action, sponsor_id, previous_parent_id, new_parent_id,
             previous_depth, new_depth, placement_offset, local_level, actor_id, actor_role, reason, request_id)
           VALUES (?, ?, 'REJECTED_ATTEMPT', ?, ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?)`
        ).run(
          `ph_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
          target.id,
          target.sponsorId || null,
          target.placementParentId || null,
          extra?.parentId || input.parentId || input.actorId || null,
          target.placementDepth ?? null,
          extra?.level ?? (Number.isFinite(Number(input.level)) ? Math.floor(Number(input.level)) : null),
          extra?.level ?? null,
          input.actorId,
          input.actorRole,
          `${code}: ${message}`.slice(0, 500),
          requestId
        );
        db.prepare(
          `INSERT INTO placement_requests (request_id, actor_id, target_user_id, action, status, http_status, response_json)
           VALUES (?, ?, ?, 'REJECTED_ATTEMPT', 'rejected', ?, ?)`
        ).run(requestId, input.actorId, target.id, status, JSON.stringify(outcome));
      });
      tx();
    } catch {
      // Audit of a rejected attempt must never mask the real rejection reason.
    }
    return outcome;
  };

  const isAdminOverride = input.actorRole === 'admin' && input.override === true;

  // --- Authorization ---
  if (!isAdminOverride) {
    if (input.actorRole !== 'sponsor') {
      return recordRejection(403, 'NOT_AUTHORIZED', 'Only the sponsor or an authorized administrator may assign placement');
    }
    const actorIsSponsor = !!target.sponsorId && cleanKey(target.sponsorId) === cleanKey(input.actorId);
    if (!actorIsSponsor) {
      return recordRejection(403, 'NOT_THE_SPONSOR', 'Only the direct sponsor of this member may assign their placement');
    }
  }

  // --- Target state ---
  const targetStatus: PlacementStatus = target.placementStatus === PLACEMENT_STATUS.PENDING ? PLACEMENT_STATUS.PENDING : PLACEMENT_STATUS.ACTIVE;
  const isReplacement = targetStatus !== PLACEMENT_STATUS.PENDING;
  if (isReplacement) {
    if (!isAdminOverride) {
      return recordRejection(409, 'ALREADY_PLACED', 'This member already has a finalized placement');
    }
    if (!isReassignEnabled()) {
      return recordRejection(409, 'REASSIGN_DISABLED', 'Changing a finalized placement is disabled by policy (PLACEMENT_REASSIGN_ENABLED=0)');
    }
    const descendants = db
      .prepare('SELECT COUNT(*) AS c FROM placement_closure WHERE ancestor_id = ? AND descendant_id <> ?')
      .get(target.id, target.id) as { c: number };
    if (Number(descendants.c) > 0) {
      return recordRejection(409, 'NOT_A_LEAF', 'A member with descendants cannot be moved (only leaves may be reassigned)');
    }
  }

  // --- Parent ---
  // Sponsor default: place under themselves ("under self").
  // Admin override default: place under the target's sponsor (explicit parentId preferred).
  const defaultParentRef = input.actorRole === 'admin' ? target.sponsorId || '' : input.actorId;
  const parentRef = input.parentId && String(input.parentId).trim() ? String(input.parentId).trim() : defaultParentRef;
  const parent = getUserById(parentRef);
  if (!parent) {
    return recordRejection(422, 'PARENT_NOT_FOUND', `Placement parent "${parentRef}" does not exist`);
  }
  if (parent.id === target.id) {
    return recordRejection(422, 'CYCLE', 'A member cannot be placed under themselves');
  }
  if (parent.placementStatus === PLACEMENT_STATUS.PENDING) {
    return recordRejection(422, 'PARENT_NOT_ACTIVE', 'The placement parent is itself still pending placement');
  }
  if (!isAdminOverride && parent.id !== input.actorId) {
    const ancestorRow = db
      .prepare('SELECT 1 AS ok FROM placement_closure WHERE ancestor_id = ? AND descendant_id = ?')
      .get(input.actorId, parent.id) as any;
    if (!ancestorRow) {
      return recordRejection(403, 'PARENT_NOT_IN_SPONSOR_NETWORK', 'The sponsor may only place referrals inside their own placement network');
    }
  }
  if (isReplacement) {
    const wouldCycle = db
      .prepare('SELECT 1 AS ok FROM placement_closure WHERE ancestor_id = ? AND descendant_id = ?')
      .get(target.id, parent.id) as any;
    if (wouldCycle) {
      return recordRejection(422, 'CYCLE', 'This placement would create a cycle (parent is a descendant of the target)');
    }
  }

  // --- Level / offset ---
  const rawLevel = input.level === undefined || input.level === null ? 1 : Number(input.level);
  if (!Number.isFinite(rawLevel) || Math.floor(rawLevel) !== rawLevel || rawLevel < 1 || rawLevel > 10_000) {
    return recordRejection(422, 'INVALID_LEVEL', 'level must be a positive integer (>= 1)', { parentId: parent.id });
  }
  const level = Math.floor(rawLevel);

  // --- Positioning rules (rank / colour) — fail closed when no rule is configured ---
  if (!isAdminOverride) {
    const actor = getUserById(input.actorId);
    if (!actor) {
      return recordRejection(403, 'NOT_AUTHORIZED', 'Acting sponsor account was not found');
    }
    const resolved = resolvePositioningRuleForUser(actor);
    if (!resolved.rule) {
      return recordRejection(
        403,
        'NO_ACTIVE_POSITIONING_RULE',
        `No active positioning rule is configured for rank "${resolved.rankId}" — ask an administrator to define positioning_rules first`,
        { parentId: parent.id, level }
      );
    }
    if (level > resolved.maxPlacementDepth!) {
      return recordRejection(
        422,
        'PLACEMENT_DEPTH_EXCEEDS_RULE',
        `Level ${level} exceeds the maximum placement depth (${resolved.maxPlacementDepth}) for rank ${resolved.rankId}`,
        { parentId: parent.id, level }
      );
    }
    if (resolved.maxGlobalDepth !== null && resolved.maxGlobalDepth !== undefined) {
      const parentDepthPreview = parent.placementDepth ?? 0;
      if (parentDepthPreview + level > resolved.maxGlobalDepth) {
        return recordRejection(
          422,
          'GLOBAL_DEPTH_EXCEEDS_RULE',
          `Resulting global depth ${parentDepthPreview + level} exceeds maxGlobalDepth ${resolved.maxGlobalDepth}`,
          { parentId: parent.id, level }
        );
      }
    }
    if (resolved.maxDirectPlacements !== null && resolved.maxDirectPlacements !== undefined) {
      const childCount = db
        .prepare("SELECT COUNT(*) AS c FROM users WHERE placement_parent_id = ? AND placement_status = 'ACTIVE' AND id <> ?")
        .get(parent.id, parent.id) as { c: number };
      if (Number(childCount.c) >= resolved.maxDirectPlacements) {
        return recordRejection(
          422,
          'PARENT_CAPACITY_REACHED',
          `Placement parent ${parent.id} already holds the maximum of ${resolved.maxDirectPlacements} direct placements`,
          { parentId: parent.id, level }
        );
      }
    }
  }

  // --- Depth calculation (weighted: parent depth + level) ---
  const parentDepth = (() => {
    if (typeof parent.placementDepth === 'number') return parent.placementDepth;
    const all = getAllUsers();
    const refs = all.map(u => ({
      id: u.id,
      placementParentId: u.placementParentId || '',
      placementOffset: placementOffsetOf(u),
      placementStatus: u.placementStatus || PLACEMENT_STATUS.ACTIVE
    }));
    return computePlacementDepths(refs).get(parent.id) ?? 0;
  })();
  const newDepth = parentDepth + level;
  const label = positionLabelFromNumber(newDepth);
  const historyId = `ph_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const action = isReplacement ? 'REPLACEMENT' : isAdminOverride ? 'ADMIN_OVERRIDE' : 'INITIAL_PLACEMENT';
  const nowIso = new Date().toISOString();

  let outcome: AssignPlacementOutcome;
  try {
    const tx = db.transaction(() => {
      // Optimistic transition guard: only one request can move the target out of its current state.
      const upd = db.prepare(
        `UPDATE users SET placement_parent_id = ?, placement_name = ?, placement_offset = ?, placement_depth = ?,
           placement_status = 'ACTIVE', placed_by = ?, placed_at = ?,
           level = ?, level_letter = ?, level_number = ?, global_position = ?, updated_at = datetime('now')
         WHERE id = ? AND placement_status = ?`
      ).run(
        parent.id,
        parent.fullName || parent.id,
        level,
        newDepth,
        input.actorId,
        nowIso,
        `سطح ${newDepth} (Level ${label})`,
        label,
        newDepth,
        label,
        target.id,
        targetStatus
      );
      if (Number(upd.changes) !== 1) {
        throw new Error('PLACEMENT_STATE_CHANGED');
      }

      // Rebuild the target's closure rows: itself (depth 0) + every ancestor of the parent.
      db.prepare('DELETE FROM placement_closure WHERE descendant_id = ?').run(target.id);
      db.prepare('INSERT OR REPLACE INTO placement_closure (ancestor_id, descendant_id, depth) VALUES (?, ?, 0)').run(target.id, target.id);
      const parentAncestors = db
        .prepare('SELECT ancestor_id, depth FROM placement_closure WHERE descendant_id = ?')
        .all(parent.id) as Array<{ ancestor_id: string; depth: number }>;
      const insClosure = db.prepare('INSERT OR REPLACE INTO placement_closure (ancestor_id, descendant_id, depth) VALUES (?, ?, ?)');
      for (const a of parentAncestors) {
        insClosure.run(a.ancestor_id, target.id, Number(a.depth) + level);
      }
      // Defensive: if the parent had no closure rows yet, at least link the parent itself.
      if (!parentAncestors.some(a => a.ancestor_id === parent.id)) {
        insClosure.run(parent.id, target.id, level);
      }

      db.prepare(
        `INSERT INTO placement_history (id, user_id, action, sponsor_id, previous_parent_id, new_parent_id,
           previous_depth, new_depth, placement_offset, local_level, actor_id, actor_role, reason, request_id)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        historyId,
        target.id,
        action,
        target.sponsorId || null,
        target.placementParentId || null,
        parent.id,
        target.placementDepth ?? null,
        newDepth,
        level,
        level,
        input.actorId,
        input.actorRole,
        input.reason || null,
        requestId
      );

      const updated = getUserById(target.id)!;
      outcome = {
        ok: true,
        status: 200,
        user: updated,
        historyId,
        placement: { parentId: parent.id, level, depth: newDepth, label },
        idempotentReplay: false
      };
      db.prepare(
        `INSERT INTO placement_requests (request_id, actor_id, target_user_id, action, status, http_status, response_json)
         VALUES (?, ?, ?, ?, 'applied', 200, ?)`
      ).run(requestId, input.actorId, target.id, action, JSON.stringify(outcome));
    });
    tx();
  } catch (e: any) {
    if (String(e?.message || '').includes('PLACEMENT_STATE_CHANGED')) {
      return recordRejection(409, 'ALREADY_PLACED', 'This member placement was changed concurrently');
    }
    throw e;
  }

  // Recalculate after the placement commit (never inside the transaction).
  try {
    recalculateAllNetworkEarnings();
  } catch (e) {
    console.warn('[placement] recalculation after placement failed:', e);
  }

  return outcome!;
}

/** Server-side password check used to mint a real user session (placement endpoints). */
export function verifyUserPassword(email: string, password: string): DbUser | null {
  if (!email || !password) return null;
  const user = getUserByEmail(email) || getUserById(email);
  if (!user) return null;
  if (user.accountStatus === 'suspended') return null;
  const cred = getUserCredential(user.id) || getUserCredential(user.email);
  // Scrypt-only verification. The legacy plaintext `user_credentials` document
  // fallback has been removed; migrateLegacyCredentials() upgrades all legacy
  // passwords into this table at boot before any login is accepted.
  if (cred && verifyPassword(password, cred.password_hash)) {
    return user;
  }
  return null;
}

export const LEGACY_CREDENTIALS_DOC_KEY = 'user_credentials';
export { migrateLegacyCredentials } from './database';

export { computeSystemCommissions } from '../../src/services/db/commissionEngine';

// ------------------------------------------------------------
// Calex integration
// ------------------------------------------------------------
export function applyCallexSummary(
  email: string,
  summary: { total_deposits: number; total_copytrade_profit: number; total_balance?: number; registered?: boolean; syncedAt?: string },
  options?: { periodKey?: string }
): DbUser | null {
  const db = getDb();
  const user = getUserById(email);
  if (!user) return null;
  if (user.accountMode === 'test') return user;

  // Out-of-order sync protection: reject stale events older than the last applied syncedAt
  if (summary.syncedAt && user.callexSyncedAt) {
    const incomingMs = Date.parse(summary.syncedAt);
    const existingMs = Date.parse(user.callexSyncedAt);
    if (Number.isFinite(incomingMs) && Number.isFinite(existingMs) && incomingMs < existingMs) {
      return user;
    }
  }

  const deposits = round2(Math.max(0, Number(summary.total_deposits) || 0));
  const copyProfit = round2(Number(summary.total_copytrade_profit) || 0);
  const periodKey = options?.periodKey || settlementPeriodKey();

  // Callex exposes only a CUMULATIVE copytrade profit, so the delta since the last
  // sync cannot always be mapped to a single calendar month. Classify the boundary
  // explicitly instead of silently attributing an unknown cross-month delta.
  const boundary = classifyPeriodBoundary(user.callexLastPeriodKey, periodKey);
  const prevBase = user.callexPrevCumulativeUsdt ?? user.callexCumulativeProfitUsdt ?? 0;
  const computed = computePeriodProfit(
    copyProfit,
    prevBase,
    user.callexWeekProfitUsdt ?? 0,
    user.callexLastPeriodKey,
    periodKey
  );
  const prevCumulative = computed.prevCumulative;

  // Weekly "سود هفته" = cumulative now − cumulative at the last WEEKLY sync.
  // Kept SEPARATE from the monthly commission basis (ماده ۱۸) so the admin can fire
  // the sync every week; pressing it again within the same week is a no-op because
  // the previous cumulative is already advanced (delta becomes 0).
  const weekKey = settlementWeekKey();
  const computedWeekly = computePeriodProfit(
    copyProfit,
    prevBase,
    user.callexWeeklyProfitUsdt ?? 0,
    user.callexWeekKey,
    weekKey
  );
  const sameWeek = !!user.callexWeekKey && user.callexWeekKey === weekKey;
  const previousWeeklyProfit = sameWeek ? (user.callexWeeklyProfitUsdt ?? 0) : 0;
  const weeklyTotalProfit = computeCumulativeWeeklyProfit(
    user.callexWeeklyTotalProfitUsdt ?? 0,
    previousWeeklyProfit,
    computedWeekly.periodProfit,
    sameWeek
  );

  let periodProfit: number;
  let pendingReview = round2(user.callexPendingReviewProfitUsdt || 0);
  let syncStatus: string;
  if (boundary === 'gap') {
    // The previous sync was 2+ months ago (or a legacy weekly key): the delta spans
    // an unknown number of months. Hold it OUT of the current period and flag it
    // for explicit admin review rather than attributing it to the wrong month.
    const rawDelta = Math.max(0, round2(computed.cumulative - Math.max(0, round2(prevBase))));
    periodProfit = 0;
    pendingReview = round2(pendingReview + rawDelta);
    syncStatus = 'gap_review';
  } else {
    periodProfit = computed.periodProfit;
    syncStatus = boundary === 'same' ? 'ok' : boundary; // 'initial' | 'carryover'
  }

  const totalBalance = summary.total_balance !== undefined
    ? round2(Number(summary.total_balance) || 0)
    : round2(deposits + computed.cumulative);
  const syncedAt = summary.syncedAt || new Date().toISOString();

  db.prepare(
    `UPDATE users SET account_mode='live', volume_usdt=?, profit_usdt=?, callex_deposits_usdt=?,
      callex_copy_profit_usdt=?, callex_total_balance_usdt=?, callex_synced_at=?, callex_registered=?,
      callex_cumulative_profit_usdt=?, callex_week_profit_usdt=?, callex_prev_cumulative_usdt=?, callex_last_period_key=?,
      callex_week_key=?, callex_weekly_profit_usdt=?, callex_weekly_total_profit_usdt=?,
      callex_sync_status=?, callex_pending_review_profit_usdt=?,
      updated_at=datetime('now')
     WHERE id=?`
  ).run(deposits, periodProfit, deposits, computed.cumulative, totalBalance, syncedAt, summary.registered ? 1 : 0,
    computed.cumulative, periodProfit, prevCumulative, periodKey,
    weekKey, computedWeekly.periodProfit, weeklyTotalProfit,
    syncStatus, pendingReview, user.id);

  db.prepare(
    `INSERT INTO exchange_sync_log (email, registered, total_deposits, total_copytrade_profit, total_balance, period_key, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(email.toLowerCase(), summary.registered ? 1 : 0, deposits, computed.cumulative, totalBalance, periodKey, syncStatus);

  recalculateAllNetworkEarnings(periodKey);
  return getUserById(email);
}

/**
 * Live account snapshot sync (dashboard visit / login / register).
 * Updates only deposit, total account balance, registration status and sync
 * timestamp. Copy-trading profit, weekly/monthly profit and commissions are
 * intentionally left untouched — those are refreshed exclusively by the
 * admin «همگام‌سازی کلکس» weekly sync.
 */
export function applyCallexLiveSnapshot(
  email: string,
  summary: { total_deposits: number; total_balance?: number; registered?: boolean; syncedAt?: string }
): DbUser | null {
  const db = getDb();
  const user = getUserById(email);
  if (!user) return null;
  if (user.accountMode === 'test') return user;
  if (summary.registered === false) return user;

  if (summary.syncedAt && user.callexSyncedAt) {
    const incomingMs = Date.parse(summary.syncedAt);
    const existingMs = Date.parse(user.callexSyncedAt);
    if (Number.isFinite(incomingMs) && Number.isFinite(existingMs) && incomingMs < existingMs) {
      return user;
    }
  }

  const deposits = round2(Math.max(0, Number(summary.total_deposits) || 0));
  const storedCopyProfit = user.callexCumulativeProfitUsdt ?? user.callexCopyProfitUsdt ?? 0;
  const totalBalance = summary.total_balance !== undefined
    ? round2(Number(summary.total_balance) || 0)
    : round2(deposits + storedCopyProfit);
  const syncedAt = summary.syncedAt || new Date().toISOString();

  db.prepare(
    `UPDATE users SET account_mode='live', volume_usdt=?, callex_deposits_usdt=?,
      callex_total_balance_usdt=?, callex_synced_at=?, callex_registered=?,
      updated_at=datetime('now')
     WHERE id=?`
  ).run(deposits, deposits, totalBalance, syncedAt, summary.registered ? 1 : 0, user.id);

  return getUserById(email);
}

/**
 * Admin decision on a held-out Callex delta (boundary 'gap_review').
 *  - 'accept': attributes the pending amount to the CURRENT settlement period and
 *              recalculates commissions.
 *  - 'dismiss': clears the pending amount WITHOUT attributing it.
 * Both actions reset the sync status to 'ok'.
 */
export function resolveCallexPendingReview(email: string, action: 'accept' | 'dismiss'): DbUser | null {
  const db = getDb();
  const user = getUserById(email);
  if (!user) return null;
  const pending = Math.round((user.callexPendingReviewProfitUsdt || 0) * 100) / 100;
  const periodKey = settlementPeriodKey();

  if (action === 'accept') {
    const newPeriodProfit = Math.round(((user.callexWeekProfitUsdt || 0) + pending) * 100) / 100;
    db.prepare(
      `UPDATE users SET callex_week_profit_usdt=?, profit_usdt=?, callex_pending_review_profit_usdt=0,
        callex_sync_status='ok', callex_last_period_key=?, updated_at=datetime('now') WHERE id=?`
    ).run(newPeriodProfit, newPeriodProfit, periodKey, user.id);
    recalculateAllNetworkEarnings();
  } else {
    db.prepare(
      `UPDATE users SET callex_pending_review_profit_usdt=0, callex_sync_status='ok', updated_at=datetime('now') WHERE id=?`
    ).run(user.id);
  }
  return getUserById(email);
}

export function seedTestAccountBalance(email: string, depositUsdt: number, profitUsdt: number): DbUser | null {
  const db = getDb();
  const user = getUserById(email);
  if (!user) return null;
  const deposit = Math.max(0, Math.round((Number(depositUsdt) || 0) * 100) / 100);
  const profit = Math.max(0, Math.round((Number(profitUsdt) || 0) * 100) / 100);
  db.prepare(
    `UPDATE users SET account_mode='test', volume_usdt=?, profit_usdt=?, callex_deposits_usdt=?,
      callex_copy_profit_usdt=?, callex_total_balance_usdt=?, callex_synced_at=?, updated_at=datetime('now') WHERE id=?`
  ).run(deposit, profit, deposit, profit, Math.round((deposit + profit) * 100) / 100, new Date().toISOString(), user.id);
  recalculateAllNetworkEarnings();
  return getUserById(email);
}

// ------------------------------------------------------------
// Commission ledger
// ------------------------------------------------------------
export function getCommissionLedger(beneficiaryId?: string, periodKey?: string): CommissionLedgerEntry[] {
  const db = getDb();
  const clauses: string[] = [];
  const params: any[] = [];
  if (beneficiaryId) { clauses.push('beneficiary_id = ?'); params.push(beneficiaryId); }
  if (periodKey) { clauses.push('period_key = ?'); params.push(periodKey); }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const rows = db.prepare(`SELECT * FROM commission_ledger ${where} ORDER BY id DESC LIMIT 1000`).all(...params) as any[];
  return rows.map(r => ({
    id: r.id,
    beneficiaryId: r.beneficiary_id,
    sourceUserId: r.source_user_id,
    sourceType: r.source_type,
    levelLetter: r.level_letter,
    levelNumber: r.level_number,
    baseProfitUsdt: r.base_profit_usdt,
    ratePercent: r.rate_percent,
    amountUsdt: r.amount_usdt,
    periodKey: r.period_key,
    status: r.status,
    txHash: r.tx_hash,
    createdAt: r.created_at
  }));
}

// ------------------------------------------------------------
// Withdrawals
// ------------------------------------------------------------
function rowToWithdrawal(r: any): WithdrawalRow {
  return {
    id: r.id,
    userId: r.user_id,
    userFullName: r.user_full_name || '',
    username: r.username || '',
    userEmail: r.user_email || '',
    walletAddress: r.wallet_address,
    walletLink: r.wallet_link || undefined,
    networkType: r.network_type || 'TRC20',
    amountUsdt: r.amount_usdt || 0,
    submittedAtPersian: r.submitted_at_persian || '',
    submittedAtIso: r.submitted_at_iso || '',
    status: r.status,
    rejectionReason: r.rejection_reason || undefined,
    reviewedByAdminEmail: r.reviewed_by_admin_email || undefined,
    reviewedAtPersian: r.reviewed_at_persian || undefined,
    txHash: r.tx_hash || undefined,
    hiddenByAdmin: Boolean(r.hidden_by_admin),
    hiddenAtIso: r.hidden_at_iso || undefined
  };
}

export function listWithdrawals(): WithdrawalRow[] {
  return (getDb().prepare('SELECT * FROM withdrawals ORDER BY submitted_at_iso DESC').all() as any[]).map(rowToWithdrawal);
}

export function upsertWithdrawal(w: WithdrawalRow): WithdrawalRow {
  getDb().prepare(
    `INSERT INTO withdrawals (id, user_id, user_full_name, username, user_email, wallet_address, wallet_link, network_type,
      amount_usdt, submitted_at_persian, submitted_at_iso, status, rejection_reason, reviewed_by_admin_email,
      reviewed_at_persian, tx_hash, hidden_by_admin, hidden_at_iso)
     VALUES (@id, @user_id, @user_full_name, @username, @user_email, @wallet_address, @wallet_link, @network_type,
      @amount_usdt, @submitted_at_persian, @submitted_at_iso, @status, @rejection_reason, @reviewed_by_admin_email,
      @reviewed_at_persian, @tx_hash, @hidden_by_admin, @hidden_at_iso)
     ON CONFLICT(id) DO UPDATE SET
      wallet_address=excluded.wallet_address, wallet_link=excluded.wallet_link, network_type=excluded.network_type,
      amount_usdt=excluded.amount_usdt, status=excluded.status, rejection_reason=excluded.rejection_reason,
      reviewed_by_admin_email=excluded.reviewed_by_admin_email, reviewed_at_persian=excluded.reviewed_at_persian,
      tx_hash=excluded.tx_hash, hidden_by_admin=excluded.hidden_by_admin, hidden_at_iso=excluded.hidden_at_iso`
  ).run({
    id: w.id,
    user_id: w.userId,
    user_full_name: w.userFullName || null,
    username: w.username || null,
    user_email: w.userEmail || null,
    wallet_address: w.walletAddress,
    wallet_link: w.walletLink ?? null,
    network_type: w.networkType || null,
    amount_usdt: w.amountUsdt || 0,
    submitted_at_persian: w.submittedAtPersian || null,
    submitted_at_iso: w.submittedAtIso || null,
    status: w.status || 'pending',
    rejection_reason: w.rejectionReason ?? null,
    reviewed_by_admin_email: w.reviewedByAdminEmail ?? null,
    reviewed_at_persian: w.reviewedAtPersian ?? null,
    tx_hash: w.txHash ?? null,
    hidden_by_admin: w.hiddenByAdmin ? 1 : 0,
    hidden_at_iso: w.hiddenAtIso || null
  });
  return listWithdrawals().find(x => x.id === w.id)!;
}

export function replaceWithdrawals(list: WithdrawalRow[]): number {
  const db = getDb();
  const tx = db.transaction(() => {
    db.prepare('DELETE FROM withdrawals').run();
    for (const w of list) upsertWithdrawal(w);
  });
  tx();
  return list.length;
}

// ------------------------------------------------------------
// Snapshot (one payload the frontend caches on boot)
// ------------------------------------------------------------
export function getSnapshot() {
  return {
    users: getAllUsers(),
    withdrawals: listWithdrawals(),
    commissionLevels: getCommissionLevels(),
    deletedKeys: getDeletedKeys(),
    rankOverrides: getAllRankOverrides(),
    documents: getAllDocuments(),
    matrixPolicy: getMatrixPolicy(),
    positioningRules: listPositioningRules(),
    commissionPeriods: listCommissionPeriods(),
    updatedAt: new Date().toISOString()
  };
}

/** Document keys safe to expose to any authenticated member (public content only). */
export const PUBLIC_DOCUMENT_KEYS = new Set([
  'blog_posts',
  'blog_viewed_slugs',
  'blog_liked_slugs',
  'blog_visitor_id',
  'tgex_seo_manager_v1',
  'tgex_cms_content',
  'cms_data_v2',
  'admin_referral_code_setting',
  'placement_migration_report'
]);

export function getPublicDocuments(): Record<string, any> {
  const all = getAllDocuments();
  const out: Record<string, any> = {};
  for (const key of Object.keys(all)) {
    if (PUBLIC_DOCUMENT_KEYS.has(key) || key.startsWith('tgex_cms_') || key.startsWith('ad_board_')) {
      out[key] = all[key];
    }
  }
  return out;
}

/** A member's own ledger rows: payouts TO them or commissions FROM their own profit. */
export function getCommissionLedgerForUser(userId: string, periodKey?: string): CommissionLedgerEntry[] {
  const db = getDb();
  const clauses = ['(beneficiary_id = ? OR source_user_id = ?)'];
  const params: any[] = [userId, userId];
  if (periodKey) {
    clauses.push('period_key = ?');
    params.push(periodKey);
  }
  const rows = db.prepare(
    `SELECT * FROM commission_ledger WHERE ${clauses.join(' AND ')} ORDER BY id DESC LIMIT 1000`
  ).all(...params) as any[];
  return rows.map(r => ({
    id: r.id,
    beneficiaryId: r.beneficiary_id,
    sourceUserId: r.source_user_id,
    sourceType: r.source_type,
    levelLetter: r.level_letter,
    levelNumber: r.level_number,
    baseProfitUsdt: r.base_profit_usdt,
    ratePercent: r.rate_percent,
    amountUsdt: r.amount_usdt,
    periodKey: r.period_key,
    status: r.status,
    txHash: r.tx_hash,
    createdAt: r.created_at
  }));
}

export function getWithdrawalsForUser(userId: string, userEmail?: string): WithdrawalRow[] {
  return listWithdrawals().filter(w =>
    w.userId?.toLowerCase() === userId.toLowerCase() ||
    (!!userEmail && w.userEmail?.toLowerCase() === userEmail.toLowerCase())
  );
}

/**
 * Scoped snapshot for an authenticated ordinary member: never includes other
 * members' private rows, documents, rank overrides or withdrawal requests.
 */
export function getSnapshotForUser(user: DbUser) {
  const documents = getPublicDocuments();
  const allDocs = getAllDocuments();
  const clean = cleanKey(user.id);
  const idVariants = Array.from(new Set([
    user.id,
    user.email,
    clean,
    clean ? `dx-${clean}` : '',
    clean ? `usr_${clean}` : ''
  ].filter(Boolean).map(k => String(k).toLowerCase())));
  // Own notification feed + own ad-board cache (documents keyed per user id/email).
  // Match suffixes case-insensitively so DX-/usr_/email variants all resolve.
  for (const key of Object.keys(allDocs)) {
    const lowerKey = key.toLowerCase();
    for (const prefix of ['user_notifications_v1_', 'user_board_']) {
      if (lowerKey.startsWith(prefix) && idVariants.includes(lowerKey.slice(prefix.length))) {
        documents[key] = allDocs[key];
      }
    }
  }
  // Own rank-management approvals only (never other members' records).
  const approvalsRaw = allDocs[RANK_APPROVALS_DOC_KEY];
  if (approvalsRaw && Array.isArray((approvalsRaw as any).records)) {
    documents[RANK_APPROVALS_DOC_KEY] = {
      records: ((approvalsRaw as any).records as any[]).filter(r =>
        idVariants.includes(String(r?.userKey || r?.userId || r?.userEmail || '').toLowerCase())
      )
    };
  }
  // Own rank override only.
  const overrides = getRankOverrides();
  const ownOverride: Record<string, string> = {};
  for (const k of idVariants) {
    if (overrides[k]) ownOverride[k] = overrides[k];
  }
  return {
    users: [user],
    networkUsers: getNetworkUsersForUser(user),
    withdrawals: getWithdrawalsForUser(user.id, user.email),
    commissionLevels: getCommissionLevels(),
    deletedKeys: [],
    rankOverrides: ownOverride,
    documents,
    matrixPolicy: getMatrixPolicy(),
    positioningRules: [],
    commissionPeriods: listCommissionPeriods(),
    updatedAt: new Date().toISOString()
  };
}

// ---- payout log helpers (used by withdrawal review flows) ----
export function recordPayout(entry: { userId: string; payoutType: string; periodKey?: string; amountUsdt: number; walletAddress?: string; txHash?: string; status?: string; processedBy?: string; note?: string }) {
  getDb().prepare(
    `INSERT INTO payouts (user_id, payout_type, period_key, amount_usdt, wallet_address, tx_hash, status, processed_by, note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.userId, entry.payoutType, entry.periodKey ?? settlementPeriodKey(), entry.amountUsdt,
    entry.walletAddress ?? null, entry.txHash ?? null, entry.status ?? 'pending', entry.processedBy ?? null, entry.note ?? null
  );
}

// ------------------------------------------------------------
// آموزش‌ها (Education center): rank-gated videos & PDF files.
// Access is enforced HERE (server-side), never in the browser only:
// `listEducationForRank` is the single source of truth for what a
// member is allowed to see.
// ------------------------------------------------------------
/** Sentinel rank id that makes an item visible to every rank. */
export const GLOBAL_RANK_ID = 'global';

function rowToEducation(row: any): EducationContentRow {
  let rankIds: string[] = [];
  try {
    const parsed = JSON.parse(row.rank_ids || '[]');
    if (Array.isArray(parsed)) rankIds = parsed.map((r: any) => String(r));
  } catch {
    rankIds = [];
  }
  return {
    id: row.id,
    title: row.title,
    description: row.description || '',
    titleEn: row.title_en || '',
    descriptionEn: row.description_en || '',
    coverImage: row.cover_image || '',
    type: row.type === 'pdf' ? 'pdf' : 'video',
    source: row.source === 'upload' ? 'upload' : 'link',
    url: row.url,
    rankIds,
    sortOrder: row.sort_order ?? 0,
    createdAt: row.created_at || '',
    updatedAt: row.updated_at || ''
  };
}

export function listEducationContent(): EducationContentRow[] {
  return (getDb()
    .prepare('SELECT * FROM education_content ORDER BY sort_order ASC, created_at ASC')
    .all() as any[]).map(rowToEducation);
}

export function getEducationContent(id: string): EducationContentRow | null {
  const row = getDb().prepare('SELECT * FROM education_content WHERE id = ?').get(id) as any;
  return row ? rowToEducation(row) : null;
}

/**
 * Server-side rank gate. Returns only the items tagged with the member's own
 * contractual rank (or `global`). Never trust a client-supplied filter.
 */
export function listEducationForRank(rankId: string): EducationContentRow[] {
  const target = (rankId || '').trim();
  return listEducationContent().filter(
    item => item.rankIds.includes(GLOBAL_RANK_ID) || (!!target && item.rankIds.includes(target))
  );
}

export function upsertEducationContent(item: EducationContentRow): EducationContentRow {
  const now = new Date().toISOString();
  getDb().prepare(
    `INSERT INTO education_content (id, title, description, title_en, description_en, cover_image, type, source, url, rank_ids, sort_order, created_at, updated_at)
     VALUES (@id, @title, @description, @title_en, @description_en, @cover_image, @type, @source, @url, @rank_ids, @sort_order, @created_at, @updated_at)
     ON CONFLICT(id) DO UPDATE SET
      title=excluded.title, description=excluded.description, title_en=excluded.title_en,
      description_en=excluded.description_en, cover_image=excluded.cover_image, type=excluded.type,
      source=excluded.source, url=excluded.url, rank_ids=excluded.rank_ids,
      sort_order=excluded.sort_order, updated_at=excluded.updated_at`
  ).run({
    id: item.id,
    title: item.title,
    description: item.description || '',
    title_en: item.titleEn || '',
    description_en: item.descriptionEn || '',
    cover_image: item.coverImage || '',
    type: item.type,
    source: item.source,
    url: item.url,
    rank_ids: JSON.stringify(item.rankIds || []),
    sort_order: item.sortOrder ?? 0,
    created_at: item.createdAt || now,
    updated_at: now
  });
  return getEducationContent(item.id)!;
}

export function deleteEducationContent(id: string): boolean {
  const result = getDb().prepare('DELETE FROM education_content WHERE id = ?').run(id);
  return Number(result.changes) > 0;
}

export { LEADERSHIP_POOL_BONUS_PERCENT };

// ============================================================
// Admin user management (profile / status) — server-authoritative
// ============================================================
export function updateUserByAdmin(
  idOrEmail: string,
  patch: {
    fullName?: string;
    phone?: string;
    country?: string;
    email?: string;
    username?: string;
    rank?: string;
    level?: string;
    accountStatus?: string;
    walletAddress?: string;
    twoFactorEnabled?: boolean;
    kycStatus?: string;
    kycRejectionReason?: string;
  }
): DbUser | null {
  const existing = getUserById(idOrEmail);
  if (!existing) return null;
  const db = getDb();
  const sets: string[] = [];
  const params: any[] = [];
  const add = (col: string, value: any) => { sets.push(`${col} = ?`); params.push(value); };

  if (typeof patch.fullName === 'string') add('full_name', patch.fullName.trim());
  if (typeof patch.phone === 'string') add('phone', patch.phone.trim());
  if (typeof patch.country === 'string') add('country', patch.country.trim());
  if (typeof patch.email === 'string' && patch.email.trim()) add('email', patch.email.trim().toLowerCase());
  if (typeof patch.username === 'string' && patch.username.trim()) add('username', patch.username.trim());
  if (typeof patch.rank === 'string' && patch.rank.trim()) add('rank_name', patch.rank.trim());
  if (typeof patch.level === 'string') {
    add('level', patch.level);
    const levelNumber = getLevelIndexFromLevelString(patch.level);
    if (levelNumber > 0) {
      const letter = LEVEL_COMMISSION_RATES.find(l => l.levelNumber === levelNumber)?.letter || existing.levelLetter || null;
      add('level_number', levelNumber);
      add('level_letter', letter);
      add('global_position', letter);
    }
  }
  if (typeof patch.accountStatus === 'string' && ['active', 'suspended', 'pending'].includes(patch.accountStatus)) {
    add('account_status', patch.accountStatus);
  }
  if (typeof patch.walletAddress === 'string') add('wallet_address', patch.walletAddress.trim());
  if (typeof patch.twoFactorEnabled === 'boolean') add('two_factor_enabled', patch.twoFactorEnabled ? 1 : 0);
  if (typeof patch.kycStatus === 'string') add('kyc_status', patch.kycStatus);
  if (typeof patch.kycRejectionReason === 'string') add('kyc_rejection_reason', patch.kycRejectionReason);

  if (sets.length === 0) return existing;
  db.prepare(`UPDATE users SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...params, existing.id);
  if (patch.accountStatus === 'suspended') {
    db.prepare('DELETE FROM auth_sessions WHERE user_id = ?').run(existing.id);
  }
  return getUserById(existing.id);
}

export function updateOwnProfile(
  userId: string,
  patch: {
    fullName?: string;
    phone?: string;
    country?: string;
    walletAddress?: string;
    twoFactorEnabled?: boolean;
  }
): DbUser | null {
  const existing = getUserById(userId);
  if (!existing) return null;
  const sets: string[] = [];
  const params: any[] = [];
  const add = (col: string, value: any) => { sets.push(`${col} = ?`); params.push(value); };
  if (typeof patch.fullName === 'string') add('full_name', patch.fullName.trim());
  if (typeof patch.phone === 'string') add('phone', patch.phone.trim());
  if (typeof patch.country === 'string') add('country', patch.country.trim());
  if (typeof patch.walletAddress === 'string') add('wallet_address', patch.walletAddress.trim());
  if (typeof patch.twoFactorEnabled === 'boolean') add('two_factor_enabled', patch.twoFactorEnabled ? 1 : 0);
  if (sets.length === 0) return existing;
  getDb().prepare(`UPDATE users SET ${sets.join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...params, existing.id);
  return getUserById(existing.id);
}

// ============================================================
// User-scoped network roster (own downline + upline + parents)
// Returned inside the scoped snapshot so the member dashboard can render
// their own tree without exposing the whole users table.
// ============================================================
export function getNetworkUsersForUser(user: DbUser): DbUser[] {
  const all = getAllUsers();
  const byId = new Map(all.map(u => [u.id.toLowerCase(), u]));
  const byEmail = new Map(all.map(u => [u.email.toLowerCase(), u]));
  const byClean = new Map<string, DbUser>();
  for (const u of all) {
    const c = cleanKey(u.id);
    if (c) byClean.set(c, u);
  }
  const resolve = (ref?: string): DbUser | undefined => {
    if (!ref) return undefined;
    const lower = ref.toLowerCase().trim();
    return byId.get(lower) || byEmail.get(lower) || byClean.get(cleanKey(ref)) || findUserByRef(all, ref);
  };

  const included = new Map<string, DbUser>();
  const add = (u?: DbUser | null) => { if (u) included.set(u.id, u); };
  add(user);

  // Downline by placement and by sponsor (both relationships are shown in the UI).
  const queue: DbUser[] = [user];
  const visited = new Set<string>([user.id]);
  while (queue.length > 0) {
    const cur = queue.shift()!;
    const curLower = cur.id.toLowerCase();
    const curClean = cleanKey(cur.id);
    for (const candidate of all) {
      if (visited.has(candidate.id)) continue;
      const p = (candidate.placementParentId || '').toLowerCase();
      const s = (candidate.sponsorId || '').toLowerCase();
      const pClean = cleanKey(candidate.placementParentId || '');
      const sClean = cleanKey(candidate.sponsorId || '');
      const isChild =
        p === curLower || s === curLower ||
        (curClean.length > 3 && (pClean === curClean || sClean === curClean));
      if (isChild) {
        visited.add(candidate.id);
        add(candidate);
        queue.push(candidate);
      }
    }
  }

  // Full upline ancestry (sponsor + placement chains all the way to the apex).
  // Global Position depends on this chain, so every ancestor must be present in
  // the member snapshot even when the viewer is deep in the tree.
  const upQueue: DbUser[] = [user];
  const upVisited = new Set<string>([user.id.toLowerCase()]);
  while (upQueue.length > 0) {
    const cur = upQueue.shift()!;
    for (const ref of [cur.sponsorId, cur.placementParentId]) {
      const parent = resolve(ref);
      if (!parent) continue;
      const key = parent.id.toLowerCase();
      if (upVisited.has(key)) continue;
      upVisited.add(key);
      add(parent);
      upQueue.push(parent);
    }
  }

  return Array.from(included.values());
}

// ============================================================
// Public content (unauthenticated boot) — public documents only.
// ============================================================
export function getPublicContent() {
  return {
    documents: getPublicDocuments(),
    commissionLevels: getCommissionLevels(),
    matrixPolicy: getMatrixPolicy(),
    updatedAt: new Date().toISOString()
  };
}

// ============================================================
// Commission level rate editing (admin)
// ============================================================
export function updateCommissionLevel(levelNumber: number, ratePercent: number): CommissionLevelRow | null {
  const n = Math.floor(Number(levelNumber));
  const r = Number(ratePercent);
  if (!Number.isFinite(n) || n < 1 || n > 20) throw new Error('Invalid commission level number');
  if (!Number.isFinite(r) || r < 0 || r > 100) throw new Error('Invalid commission rate');
  getDb().prepare('UPDATE commission_levels SET rate_percent = ? WHERE level_number = ?').run(r, n);
  return getCommissionLevels().find(l => l.levelNumber === n) || null;
}

// ============================================================
// Support tickets (SQL tables: support_tickets + ticket_messages)
// ============================================================
export interface SupportTicketMessageRow {
  id: string;
  sender: 'user' | 'admin';
  senderName: string;
  message: string;
  createdAt: string;
}

export interface SupportTicketRow {
  id: string;
  userId: string;
  userEmail: string;
  userFullName: string;
  category: string;
  description: string;
  imageUrl?: string;
  createdAt: string;
  updatedAt: string;
  status: 'pending' | 'read_and_answered' | 'ended';
  ratingPoints?: number;
  messages: SupportTicketMessageRow[];
}

function rowToTicketMessage(r: any): SupportTicketMessageRow {
  return {
    id: r.id,
    sender: r.sender === 'admin' ? 'admin' : 'user',
    senderName: r.sender_name || '',
    message: r.message || '',
    createdAt: r.created_at || ''
  };
}

function rowToTicket(r: any, messages: SupportTicketMessageRow[]): SupportTicketRow {
  return {
    id: r.id,
    userId: r.user_id,
    userEmail: r.user_email || '',
    userFullName: r.user_full_name || '',
    category: r.category || '',
    description: r.description || '',
    imageUrl: r.image_url || undefined,
    createdAt: r.created_at || '',
    updatedAt: r.updated_at || '',
    status: r.status === 'ended' ? 'ended' : r.status === 'read_and_answered' ? 'read_and_answered' : 'pending',
    ratingPoints: r.rating_points === null || r.rating_points === undefined ? undefined : Number(r.rating_points),
    messages
  };
}

export function listSupportTickets(filter?: { userId?: string; userEmail?: string }): SupportTicketRow[] {
  const db = getDb();
  const rows = filter?.userId
    ? db.prepare('SELECT * FROM support_tickets WHERE user_id = ? OR lower(user_email) = lower(?) ORDER BY created_at DESC').all(filter.userId, filter.userEmail || filter.userId) as any[]
    : db.prepare('SELECT * FROM support_tickets ORDER BY created_at DESC').all() as any[];
  const msgStmt = db.prepare('SELECT * FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC');
  return rows.map(r => rowToTicket(r, (msgStmt.all(r.id) as any[]).map(rowToTicketMessage)));
}

export function getSupportTicket(id: string): SupportTicketRow | null {
  const row = getDb().prepare('SELECT * FROM support_tickets WHERE id = ?').get(id) as any;
  if (!row) return null;
  const messages = (getDb().prepare('SELECT * FROM ticket_messages WHERE ticket_id = ? ORDER BY created_at ASC').all(id) as any[]).map(rowToTicketMessage);
  return rowToTicket(row, messages);
}

export function createSupportTicket(input: {
  id?: string;
  userId: string;
  userEmail: string;
  userFullName: string;
  category: string;
  description: string;
  imageUrl?: string;
}): SupportTicketRow {
  const db = getDb();
  const now = new Date().toISOString();
  const id = input.id || `TCK-${Math.floor(1000 + Math.random() * 9000)}`;
  const createdAt = now;
  db.prepare(
    `INSERT INTO support_tickets (id, user_id, user_email, user_full_name, category, description, image_url, status, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
  ).run(id, input.userId, input.userEmail, input.userFullName, input.category, input.description, input.imageUrl || null, createdAt, createdAt);
  db.prepare(
    `INSERT INTO ticket_messages (id, ticket_id, sender, sender_name, message, created_at) VALUES (?, ?, 'user', ?, ?, ?)`
  ).run(`msg-${Date.now()}`, id, input.userFullName, input.description, createdAt);
  return getSupportTicket(id)!;
}

export function addSupportTicketMessage(ticketId: string, sender: 'user' | 'admin', senderName: string, message: string): SupportTicketRow | null {
  const db = getDb();
  const existing = getSupportTicket(ticketId);
  if (!existing) return null;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT INTO ticket_messages (id, ticket_id, sender, sender_name, message, created_at) VALUES (?, ?, ?, ?, ?, ?)`
  ).run(`msg-${Date.now()}-${Math.floor(Math.random() * 1000)}`, ticketId, sender, senderName, message, now);
  const nextStatus = sender === 'admin' ? 'read_and_answered' : 'pending';
  db.prepare('UPDATE support_tickets SET status = ?, updated_at = ? WHERE id = ?').run(nextStatus, now, ticketId);
  return getSupportTicket(ticketId);
}

export function endSupportTicket(ticketId: string): SupportTicketRow | null {
  const existing = getSupportTicket(ticketId);
  if (!existing) return null;
  getDb().prepare("UPDATE support_tickets SET status = 'ended', updated_at = ? WHERE id = ?").run(new Date().toISOString(), ticketId);
  return getSupportTicket(ticketId);
}

export function rateSupportTicket(ticketId: string, points: number): SupportTicketRow | null {
  const existing = getSupportTicket(ticketId);
  if (!existing) return null;
  const clean = Math.max(0, Math.min(5, Math.round(Number(points) || 0)));
  getDb().prepare('UPDATE support_tickets SET rating_points = ?, updated_at = ? WHERE id = ?').run(clean, new Date().toISOString(), ticketId);
  return getSupportTicket(ticketId);
}

// ============================================================
// Admin accounts (admin_users table)
// ============================================================
export interface AdminAccountRow {
  id: string;
  email: string;
  username: string;
  fullName: string;
  role: string;
  roleTitle: string;
  status: 'active' | 'inactive';
  lastLogin: string;
  createdAt: string;
  permissions: string[];
  avatar: string;
  allowedTabs: string[];
  permissionLevel: 'read' | 'write' | 'delete';
}

function parseJsonArray(raw: any): string[] {
  if (Array.isArray(raw)) return raw.map(String);
  if (typeof raw === 'string' && raw.trim()) {
    try {
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }
  return [];
}

function rowToAdminAccount(r: any): AdminAccountRow {
  return {
    id: r.id,
    email: r.email,
    username: r.username || r.email.split('@')[0],
    fullName: r.full_name || r.email,
    role: r.role || 'admin',
    roleTitle: r.role_title || r.role || 'admin',
    status: r.status === 'inactive' ? 'inactive' : 'active',
    lastLogin: r.last_login || '',
    createdAt: r.created_at || '',
    permissions: parseJsonArray(r.permissions),
    avatar: r.avatar || (r.full_name || r.email || 'AD').slice(0, 2).toUpperCase(),
    allowedTabs: parseJsonArray(r.allowed_tabs),
    permissionLevel: r.permission_level === 'read' || r.permission_level === 'delete' ? r.permission_level : 'write'
  };
}

export function listAdminAccounts(): AdminAccountRow[] {
  return (getDb().prepare('SELECT * FROM admin_users ORDER BY created_at ASC').all() as any[]).map(rowToAdminAccount);
}

export function createAdminAccount(input: {
  email: string;
  password: string;
  fullName?: string;
  username?: string;
  role?: string;
  roleTitle?: string;
  permissions?: string[];
  allowedTabs?: string[];
  permissionLevel?: string;
  avatar?: string;
}): AdminAccountRow {
  const db = getDb();
  const email = String(input.email || '').trim().toLowerCase();
  if (!email || !email.includes('@')) throw new Error('Valid email is required');
  if (!input.password || input.password.length < 6) throw new Error('Password must be at least 6 characters');
  const existing = db.prepare('SELECT id FROM admin_users WHERE lower(email) = lower(?)').get(email) as any;
  if (existing) throw new Error('An admin with this email already exists');
  const { salt, hash } = hashPassword(input.password);
  const now = new Date().toISOString();
  const id = `ADM-${Date.now().toString(36).toUpperCase()}`;
  const fullName = String(input.fullName || email.split('@')[0]).trim();
  db.prepare(
    `INSERT INTO admin_users (id, email, password_hash, password_salt, role, permissions, full_name, username, role_title, status, avatar, allowed_tabs, permission_level, last_login, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, NULL, ?, ?)`
  ).run(
    id, email, `${salt}:${hash}`, salt,
    input.role || 'admin',
    JSON.stringify(input.permissions || []),
    fullName,
    input.username || email.split('@')[0],
    input.roleTitle || input.role || 'admin',
    input.avatar || fullName.slice(0, 2).toUpperCase(),
    JSON.stringify(input.allowedTabs || []),
    input.permissionLevel || 'write',
    now, now
  );
  return listAdminAccounts().find(a => a.id === id)!;
}

export function setAdminAccountStatus(id: string, status: 'active' | 'inactive'): AdminAccountRow | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM admin_users WHERE id = ?').get(id) as any;
  if (!row) return null;
  if (row.role === 'super_admin') throw new Error('The super admin account cannot be disabled');
  db.prepare("UPDATE admin_users SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status === 'inactive' ? 'inactive' : 'active', id);
  return listAdminAccounts().find(a => a.id === id) || null;
}

export function verifyAdminAccountPassword(identifier: string, password: string): AdminAccountRow | null {
  const db = getDb();
  const clean = String(identifier || '').trim().toLowerCase();
  if (!clean || !password) return null;
  const row = db.prepare('SELECT * FROM admin_users WHERE lower(email) = lower(?) OR lower(username) = lower(?) LIMIT 1').get(clean, clean) as any;
  if (!row) return null;
  if (row.status === 'inactive') return null;
  const stored = String(row.password_hash || '');
  const saltHash = stored.includes(':') ? stored : `${row.password_salt || ''}:${stored}`;
  if (!verifyPassword(password, saltHash)) return null;
  db.prepare("UPDATE admin_users SET last_login = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(row.id);
  return listAdminAccounts().find(a => a.id === row.id) || null;
}

// ============================================================
// Blog engagement (blog_engagement table)
// ============================================================
export function getBlogEngagementStats(visitorId?: string): Record<string, { viewsCount: number; likesCount: number; likedByMe: boolean }> {
  const db = getDb();
  const rows = db.prepare(
    `SELECT slug, kind, COUNT(*) AS c FROM blog_engagement GROUP BY slug, kind`
  ).all() as Array<{ slug: string; kind: string; c: number }>;
  const stats: Record<string, { viewsCount: number; likesCount: number; likedByMe: boolean }> = {};
  for (const r of rows) {
    if (!stats[r.slug]) stats[r.slug] = { viewsCount: 0, likesCount: 0, likedByMe: false };
    if (r.kind === 'view') stats[r.slug].viewsCount = Number(r.c) || 0;
    if (r.kind === 'like') stats[r.slug].likesCount = Number(r.c) || 0;
  }
  if (visitorId) {
    const liked = db.prepare("SELECT slug FROM blog_engagement WHERE visitor_id = ? AND kind = 'like'").all(visitorId) as Array<{ slug: string }>;
    for (const r of liked) {
      if (!stats[r.slug]) stats[r.slug] = { viewsCount: 0, likesCount: 0, likedByMe: false };
      stats[r.slug].likedByMe = true;
    }
  }
  return stats;
}

export function recordBlogView(slug: string, visitorId: string): { viewsCount: number; likesCount: number; likedByMe: boolean; newlyRecorded: boolean } {
  const db = getDb();
  const existing = db.prepare("SELECT 1 AS ok FROM blog_engagement WHERE slug = ? AND visitor_id = ? AND kind = 'view'").get(slug, visitorId) as any;
  if (!existing) {
    db.prepare("INSERT OR IGNORE INTO blog_engagement (slug, visitor_id, kind) VALUES (?, ?, 'view')").run(slug, visitorId);
  }
  const views = db.prepare("SELECT COUNT(*) AS c FROM blog_engagement WHERE slug = ? AND kind = 'view'").get(slug) as any;
  const likes = db.prepare("SELECT COUNT(*) AS c FROM blog_engagement WHERE slug = ? AND kind = 'like'").get(slug) as any;
  const liked = db.prepare("SELECT 1 AS ok FROM blog_engagement WHERE slug = ? AND visitor_id = ? AND kind = 'like'").get(slug, visitorId) as any;
  return {
    viewsCount: Number(views?.c) || 0,
    likesCount: Number(likes?.c) || 0,
    likedByMe: !!liked,
    newlyRecorded: !existing
  };
}

export function toggleBlogLike(slug: string, visitorId: string): { viewsCount: number; likesCount: number; likedByMe: boolean } {
  const db = getDb();
  const existing = db.prepare("SELECT 1 AS ok FROM blog_engagement WHERE slug = ? AND visitor_id = ? AND kind = 'like'").get(slug, visitorId) as any;
  if (existing) {
    db.prepare("DELETE FROM blog_engagement WHERE slug = ? AND visitor_id = ? AND kind = 'like'").run(slug, visitorId);
  } else {
    db.prepare("INSERT OR IGNORE INTO blog_engagement (slug, visitor_id, kind) VALUES (?, ?, 'like')").run(slug, visitorId);
  }
  const views = db.prepare("SELECT COUNT(*) AS c FROM blog_engagement WHERE slug = ? AND kind = 'view'").get(slug) as any;
  const likes = db.prepare("SELECT COUNT(*) AS c FROM blog_engagement WHERE slug = ? AND kind = 'like'").get(slug) as any;
  return {
    viewsCount: Number(views?.c) || 0,
    likesCount: Number(likes?.c) || 0,
    likedByMe: !existing
  };
}

// ============================================================
// Ad boards (documents table, key `ad_board_<id>`)
// ============================================================
export function getAdBoard(boardId: string): any | null {
  const key = `ad_board_${boardId}`;
  const docs = getAllDocuments();
  return docs[key] ?? null;
}

export function putAdBoard(boardId: string, board: any): any {
  const key = `ad_board_${boardId}`;
  putDocument(key, board);
  return board;
}

// ============================================================
// Rank configuration (ranks table)
// ============================================================
export interface RankConfigRow {
  id: string;
  name: string;
  farsiName: string;
  tierOrder: number;
  badgeColor: string;
  unlockedLevels: number;
  commissionMultiplier: number;
  leadershipPoolPercent: number;
  requiredCapital: number;
  requiredDirectActive: number;
  requiredLegRankId: string | null;
  requiredLegCount: number;
  requiresApproval: boolean;
  badge: string;
  badgeBg: string;
  description: string;
  requiredTeamAum: number;
  maxLegVolumePercent: number;
  requiredLegRankName: string;
  requiredLegRankOrder: number;
  unlockedMatrixLevels: string;
  leadershipPoolPoints: number;
}

function rowToRankConfig(r: any): RankConfigRow {
  return {
    id: r.id,
    name: r.name,
    farsiName: r.farsi_name || r.name,
    tierOrder: Number(r.tier_order) || 1,
    badgeColor: r.badge_color || '#64748b',
    unlockedLevels: Number(r.unlocked_levels) || 3,
    commissionMultiplier: Number(r.commission_multiplier) || 1,
    leadershipPoolPercent: Number(r.leadership_pool_percent) || 0,
    requiredCapital: Number(r.required_capital) || 0,
    requiredDirectActive: Number(r.required_direct_active) || 0,
    requiredLegRankId: r.required_leg_rank_id || null,
    requiredLegCount: Number(r.required_leg_count) || 0,
    requiresApproval: Boolean(r.requires_approval),
    badge: r.badge || '',
    badgeBg: r.badge_bg || '',
    description: r.description || '',
    requiredTeamAum: Number(r.required_team_aum) || 0,
    maxLegVolumePercent: Number(r.max_leg_volume_percent) || 100,
    requiredLegRankName: r.required_leg_rank_name || '',
    requiredLegRankOrder: Number(r.required_leg_rank_order) || 0,
    unlockedMatrixLevels: r.unlocked_matrix_levels || '',
    leadershipPoolPoints: Number(r.leadership_pool_points) || 0
  };
}

export function listRankConfigs(): RankConfigRow[] {
  return (getDb().prepare('SELECT * FROM ranks ORDER BY tier_order ASC').all() as any[]).map(rowToRankConfig);
}

export function updateRankConfig(id: string, patch: Partial<RankConfigRow>): RankConfigRow | null {
  const db = getDb();
  const existing = db.prepare('SELECT * FROM ranks WHERE id = ?').get(id) as any;
  if (!existing) return null;
  const sets: string[] = [];
  const params: any[] = [];
  const add = (col: string, value: any) => { sets.push(`${col} = ?`); params.push(value); };
  if (typeof patch.name === 'string') add('name', patch.name);
  if (typeof patch.farsiName === 'string') add('farsi_name', patch.farsiName);
  if (typeof patch.tierOrder === 'number') add('tier_order', patch.tierOrder);
  if (typeof patch.badgeColor === 'string') add('badge_color', patch.badgeColor);
  if (typeof patch.unlockedLevels === 'number') add('unlocked_levels', patch.unlockedLevels);
  if (typeof patch.commissionMultiplier === 'number') add('commission_multiplier', patch.commissionMultiplier);
  if (typeof patch.leadershipPoolPercent === 'number') add('leadership_pool_percent', patch.leadershipPoolPercent);
  if (typeof patch.requiredCapital === 'number') add('required_capital', patch.requiredCapital);
  if (typeof patch.requiredDirectActive === 'number') add('required_direct_active', patch.requiredDirectActive);
  if (typeof patch.requiredLegRankId === 'string' || patch.requiredLegRankId === null) add('required_leg_rank_id', patch.requiredLegRankId);
  if (typeof patch.requiredLegCount === 'number') add('required_leg_count', patch.requiredLegCount);
  if (typeof patch.requiresApproval === 'boolean') add('requires_approval', patch.requiresApproval ? 1 : 0);
  if (typeof patch.badge === 'string') add('badge', patch.badge);
  if (typeof patch.badgeBg === 'string') add('badge_bg', patch.badgeBg);
  if (typeof patch.description === 'string') add('description', patch.description);
  if (typeof patch.requiredTeamAum === 'number') add('required_team_aum', patch.requiredTeamAum);
  if (typeof patch.maxLegVolumePercent === 'number') add('max_leg_volume_percent', patch.maxLegVolumePercent);
  if (typeof patch.requiredLegRankName === 'string') add('required_leg_rank_name', patch.requiredLegRankName);
  if (typeof patch.requiredLegRankOrder === 'number') add('required_leg_rank_order', patch.requiredLegRankOrder);
  if (typeof patch.unlockedMatrixLevels === 'string') add('unlocked_matrix_levels', patch.unlockedMatrixLevels);
  if (typeof patch.leadershipPoolPoints === 'number') add('leadership_pool_points', patch.leadershipPoolPoints);
  if (sets.length === 0) return rowToRankConfig(existing);
  db.prepare(`UPDATE ranks SET ${sets.join(', ')} WHERE id = ?`).run(...params, id);
  return listRankConfigs().find(r => r.id === id) || null;
}


export function touchUserLastLogin(userId: string): void {
  if (!userId) return;
  getDb().prepare("UPDATE users SET last_login = datetime('now'), updated_at = datetime('now') WHERE id = ?").run(userId);
}
