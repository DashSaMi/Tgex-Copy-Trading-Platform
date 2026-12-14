// ============================================================
// Repository: all reads/writes for users, commissions, withdrawals.
// Returns camelCase objects identical to the frontend's DbUserEntity
// so UI components do not change.
// ============================================================
import crypto from 'crypto';
import { getDb, getLevelIndexFromLevelString } from './database';
import { LEVEL_COMMISSION_RATES } from '../../src/services/db/databaseService';
import {
  computeUserNetwork,
  computeSystemCommissions,
  computePeriodProfit,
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
  type RankApprovalRecord,
  type EngineConfig
} from '../../src/services/db/commissionEngine';
import type {
  DbUser,
  CommissionLevelRow,
  Relative20LevelsResult,
  WithdrawalRow,
  CommissionLedgerEntry
} from './types';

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
export function getAllUsers(): DbUser[] {
  return (getDb().prepare('SELECT * FROM users').all() as any[]).map(rowToUser);
}

export function getUserById(idOrEmail: string): DbUser | null {
  if (!idOrEmail) return null;
  const row = getDb()
    .prepare('SELECT * FROM users WHERE id = ? OR lower(email) = lower(?) LIMIT 1')
    .get(idOrEmail, idOrEmail) as any;
  return row ? rowToUser(row) : null;
}

export function getUserByEmail(email: string): DbUser | null {
  if (!email) return null;
  const row = getDb()
    .prepare('SELECT * FROM users WHERE lower(email) = lower(?) LIMIT 1')
    .get(email.trim()) as any;
  return row ? rowToUser(row) : null;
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

export function upsertUser(user: Partial<DbUser> & { id: string; email: string }): DbUser {
  const db = getDb();
  const existing = getUserById(user.id) || getUserById(user.email);
  const canonicalId = existing?.id ?? user.id;
  if (isVirtualRootRef(canonicalId)) {
    throw new Error(`Virtual root sentinel "${canonicalId}" cannot be persisted as a user row.`);
  }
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

  let resolvedPlacementId = user.placementParentId ?? existing?.placementParentId ?? '';
  if (wouldCreateParentCycle(canonicalId, resolvedPlacementId, 'placementParentId')) {
    resolvedPlacementId = existing?.placementParentId && !wouldCreateParentCycle(canonicalId, existing.placementParentId, 'placementParentId')
      ? existing.placementParentId
      : (isVirtualRootRef(resolvedSponsorId) ? 'TGEX-ROOT-01' : resolvedSponsorId);
  }

  const values = {
    id: canonicalId,
    full_name: user.fullName ?? existing?.fullName ?? '',
    username: user.username ?? existing?.username ?? canonicalId,
    email: user.email,
    phone: user.phone ?? existing?.phone ?? '',
    country: user.country ?? existing?.country ?? '',
    role: user.role ?? existing?.role ?? 'user',
    is_verified: (user.isVerified ?? existing?.isVerified) ? 1 : 0,
    referral_code: user.referralCode ?? existing?.referralCode ?? null,
    sponsor_id: resolvedSponsorId,
    sponsor_name: resolvedSponsorName,
    placement_parent_id: resolvedPlacementId,
    placement_name: user.placementName ?? existing?.placementName ?? '',
    placement_side: user.placementSide ?? existing?.placementSide ?? 'center',
    rank_name: user.rank ?? existing?.rank ?? 'Starter',
    level: user.level ?? existing?.level ?? '',
    level_letter: letter,
    level_number: levelNumber,
    global_position: globalPosition,
    kyc_status: user.kycStatus ?? existing?.kycStatus ?? 'not_submitted',
    kyc_rejection_reason: user.kycRejectionReason ?? existing?.kycRejectionReason ?? null,
    account_status: user.accountStatus ?? existing?.accountStatus ?? 'pending',
    account_mode: user.accountMode ?? existing?.accountMode ?? 'live',
    active_capital_usdt: user.activeCapitalUsdt ?? existing?.activeCapitalUsdt ?? 0,
    volume_usdt: user.volumeUsdt ?? existing?.volumeUsdt ?? 0,
    profit_usdt: user.profitUsdt ?? existing?.profitUsdt ?? 0,
    total_earnings_usdt: user.totalEarningsUsdt ?? existing?.totalEarningsUsdt ?? 0,
    current_month_earnings_usdt: user.currentMonthEarningsUsdt ?? existing?.currentMonthEarningsUsdt ?? 0,
    token_balance: user.tokenBalance ?? existing?.tokenBalance ?? 0,
    wallet_address: user.walletAddress ?? existing?.walletAddress ?? null,
    two_factor_enabled: (user.twoFactorEnabled ?? existing?.twoFactorEnabled) ? 1 : 0,
    callex_deposits_usdt: user.callexDepositsUsdt ?? existing?.callexDepositsUsdt ?? 0,
    callex_copy_profit_usdt: user.callexCopyProfitUsdt ?? existing?.callexCopyProfitUsdt ?? 0,
    callex_total_balance_usdt: user.callexTotalBalanceUsdt ?? existing?.callexTotalBalanceUsdt ?? 0,
    callex_synced_at: user.callexSyncedAt ?? existing?.callexSyncedAt ?? null,
    callex_registered: (user.callexRegistered ?? existing?.callexRegistered) ? 1 : 0,
    callex_cumulative_profit_usdt: user.callexCumulativeProfitUsdt ?? existing?.callexCumulativeProfitUsdt ?? 0,
    callex_week_profit_usdt: user.callexWeekProfitUsdt ?? existing?.callexWeekProfitUsdt ?? 0,
    callex_prev_cumulative_usdt: user.callexPrevCumulativeUsdt ?? existing?.callexPrevCumulativeUsdt ?? 0,
    callex_last_period_key: user.callexLastPeriodKey ?? existing?.callexLastPeriodKey ?? null,
    callex_week_key: user.callexWeekKey ?? existing?.callexWeekKey ?? null,
    callex_weekly_profit_usdt: user.callexWeeklyProfitUsdt ?? existing?.callexWeeklyProfitUsdt ?? 0,
    callex_sync_status: user.callexSyncStatus ?? existing?.callexSyncStatus ?? null,
    callex_pending_review_profit_usdt: user.callexPendingReviewProfitUsdt ?? existing?.callexPendingReviewProfitUsdt ?? 0,
    registration_date: user.registrationDate ?? existing?.registrationDate ?? new Date().toISOString(),
    last_login: user.lastLogin ?? existing?.lastLogin ?? ''
  };

  db.prepare(
    `INSERT INTO users (id, full_name, username, email, phone, country, role, is_verified, referral_code,
      sponsor_id, sponsor_name, placement_parent_id, placement_name, placement_side, rank_name, level, level_letter,
      level_number, global_position, kyc_status, kyc_rejection_reason, account_status, account_mode, active_capital_usdt, volume_usdt,
      profit_usdt, total_earnings_usdt, current_month_earnings_usdt, token_balance, wallet_address, two_factor_enabled,
      callex_deposits_usdt, callex_copy_profit_usdt, callex_total_balance_usdt, callex_synced_at, callex_registered,
      callex_cumulative_profit_usdt, callex_week_profit_usdt, callex_prev_cumulative_usdt, callex_last_period_key,
      callex_week_key, callex_weekly_profit_usdt,
      callex_sync_status, callex_pending_review_profit_usdt,
      registration_date, last_login)
    VALUES (@id, @full_name, @username, @email, @phone, @country, @role, @is_verified, @referral_code,
      @sponsor_id, @sponsor_name, @placement_parent_id, @placement_name, @placement_side, @rank_name, @level, @level_letter,
      @level_number, @global_position, @kyc_status, @kyc_rejection_reason, @account_status, @account_mode, @active_capital_usdt, @volume_usdt,
      @profit_usdt, @total_earnings_usdt, @current_month_earnings_usdt, @token_balance, @wallet_address, @two_factor_enabled,
      @callex_deposits_usdt, @callex_copy_profit_usdt, @callex_total_balance_usdt, @callex_synced_at, @callex_registered,
      @callex_cumulative_profit_usdt, @callex_week_profit_usdt, @callex_prev_cumulative_usdt, @callex_last_period_key,
      @callex_week_key, @callex_weekly_profit_usdt,
      @callex_sync_status, @callex_pending_review_profit_usdt,
      @registration_date, @last_login)
    ON CONFLICT(id) DO UPDATE SET
      full_name=excluded.full_name, username=excluded.username, email=excluded.email, phone=excluded.phone,
      country=excluded.country, role=excluded.role, is_verified=excluded.is_verified, referral_code=excluded.referral_code,
      sponsor_id=excluded.sponsor_id, sponsor_name=excluded.sponsor_name, placement_parent_id=excluded.placement_parent_id,
      placement_name=excluded.placement_name, placement_side=excluded.placement_side, rank_name=excluded.rank_name,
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
      callex_sync_status=excluded.callex_sync_status, callex_pending_review_profit_usdt=excluded.callex_pending_review_profit_usdt,
      registration_date=excluded.registration_date, last_login=excluded.last_login, updated_at=datetime('now')`
  ).run(values);

  return getUserById(canonicalId)!;
}

export function bulkUpsertUsers(users: any[]): number {
  const db = getDb();
  const tx = db.transaction(() => {
    for (const u of users) upsertUser(u);
  });
  tx();
  return users.length;
}

export function markUserDeleted(keys: string[]): void {
  const db = getDb();
  const insert = db.prepare('INSERT OR IGNORE INTO deleted_users (user_key) VALUES (?)');
  const tx = db.transaction(() => {
    for (const k of keys.filter(Boolean)) insert.run(k.toLowerCase().trim());
  });
  tx();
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
export function getAllDocuments(): Record<string, any> {
  const rows = getDb().prepare('SELECT doc_key, doc_value FROM documents').all() as any[];
  const out: Record<string, any> = {};
  for (const r of rows) {
    try {
      out[r.doc_key] = r.doc_value ? JSON.parse(r.doc_value) : null;
    } catch {
      out[r.doc_key] = null;
    }
  }
  return out;
}

export function putDocument(key: string, value: any): void {
  if (!key) return;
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
    approvalRecords: getRankApprovalRecords()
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

/** Recomputes 20-level + direct-sponsor + leadership-pool commissions for EVERY user and writes the ledger. */
export function recalculateAllNetworkEarnings(periodKeyOverride?: string): void {
  const db = getDb();
  const users = getAllUsers();
  const periodKey = periodKeyOverride || settlementPeriodKey();
  const config = buildEngineConfig(users);
  const result = computeSystemCommissions(users, config);

  const tx = db.transaction(() => {
    // Idempotency: only THIS period's ENGINE-GENERATED rows are replaced, inside
    // one transaction, so re-running the calculation can never duplicate payouts
    // and can never delete manually imported/adjusted ledger rows (origin='manual')
    // or rows belonging to another period (e.g. historical weekly 2026-Wnn rows).
    db.prepare("DELETE FROM commission_ledger WHERE period_key = ? AND origin = 'engine'").run(periodKey);
    const insertLedger = db.prepare(
      `INSERT INTO commission_ledger (beneficiary_id, source_user_id, source_type, level_letter, level_number,
        base_profit_usdt, rate_percent, amount_usdt, period_key, status, origin)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', 'engine')`
    );
    const updateEarnings = db.prepare(
      'UPDATE users SET total_earnings_usdt = ?, current_month_earnings_usdt = ?, updated_at = datetime(\'now\') WHERE id = ?'
    );

    for (const u of users) {
      const c = result.users.get(u.id);
      if (!c) continue;

      // Matrix (network) levels — one ledger row per level with commission.
      for (const lvl of c.network.levels) {
        if (lvl.commissionEarnedUsdt > 0) {
          insertLedger.run(u.id, '', 'level_commission', lvl.letter, lvl.levelNumber, lvl.networkProfitUsdt, lvl.commissionRatePercent, lvl.commissionEarnedUsdt, periodKey);
        }
      }

      // Direct referral commission — one ledger row per eligible direct source.
      for (const d of c.directSources) {
        insertLedger.run(u.id, d.sourceUserId, 'direct_referral', null, null, d.baseProfitUsdt, config.directPercent ?? DIRECT_REFERRAL_BONUS_PERCENT, d.amountUsdt, periodKey);
      }

      // Leadership & performance pool allocation.
      if (c.leadershipPoolUsdt > 0) {
        insertLedger.run(u.id, '', 'leadership_pool', null, null, result.totalEligibleProfitUsdt, config.leadershipPoolPercent ?? LEADERSHIP_POOL_BONUS_PERCENT, c.leadershipPoolUsdt, periodKey);
      }

      updateEarnings.run(c.totalCommissionUsdt, c.totalCommissionUsdt, u.id);
    }
  });
  tx();
}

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
      callex_week_key=?, callex_weekly_profit_usdt=?,
      callex_sync_status=?, callex_pending_review_profit_usdt=?,
      updated_at=datetime('now')
     WHERE id=?`
  ).run(deposits, periodProfit, deposits, computed.cumulative, totalBalance, syncedAt, summary.registered ? 1 : 0,
    computed.cumulative, periodProfit, prevCumulative, periodKey,
    weekKey, computedWeekly.periodProfit,
    syncStatus, pendingReview, user.id);

  db.prepare(
    `INSERT INTO exchange_sync_log (email, registered, total_deposits, total_copytrade_profit, total_balance, period_key, status)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(email.toLowerCase(), summary.registered ? 1 : 0, deposits, computed.cumulative, totalBalance, periodKey, syncStatus);

  recalculateAllNetworkEarnings(periodKey);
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
    hidden_at_iso: w.hiddenAtIso ?? null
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

export { LEADERSHIP_POOL_BONUS_PERCENT };
