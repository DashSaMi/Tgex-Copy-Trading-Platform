// ============================================================
// TGEX — Authoritative, pure commission engine.
//
// This module contains NO database, DOM or network access so that the exact
// same mathematics drive both the server (server/db/repository.ts) and the
// browser cache (src/services/db/databaseService.ts), and so that it can be
// unit-tested in isolation.
//
// Contractual marketing structure (per the signed TGEX plan):
//   3%  Direct referral commission        -> sponsor of the profit source
//   14% Network / 20-level matrix         -> uplines, rates by RELATIVE level
//   3%  Leadership & performance pool     -> rank-qualified active members
//  ---------------------------------------------------------
//   20% total marketing fee on eligible, realised profit (hard cap).
//
// Corrections applied vs. the previous implementation:
//   1. Matrix rates are keyed on the BENEFICIARY'S OWN RELATIVE level
//      (L1 = 3%, L2 = 2% ...), never on the depth from the Root.
//   2. Only ACTIVE members with >= 50 USDT capital may RECEIVE a commission,
//      and only POSITIVE realistic realised profit forms a commissionable base.
//   3. Compression: inactive/skipped members are transparent — their active
//      downline "compress up" one level for the beneficiary. The sponsor /
//      placement tree is never modified.
//   4. Leadership pool is actually allocated (previously declared but unused).
//   5. The combined marketing payout is verified against the 20% cap.
// ============================================================
import type {
  StructureLevelDetailed,
  DashboardLevelCard,
  LevelMember
} from '../../types';
import {
  isPlacementActive,
  placementOffsetOf,
  getPlacementChildrenOf,
  getPlacementAncestors,
  normalizeMatrixPolicy,
  LEGACY_MATRIX_POLICY,
  type MatrixPolicy
} from './positioning';

export type { MatrixPolicy };
export { LEGACY_MATRIX_POLICY };

/** Shape shared with the server-side `Relative20LevelsResult`. */
export interface NetworkResult {
  levels: StructureLevelDetailed[];
  dashboardCards: DashboardLevelCard[];
  totalDownlineCount: number;
  activeDownlineCount: number;
  totalProfitUsdt: number;
  totalCommissionUsdt: number;
}

// ------------------------------------------------------------
// Public constants (mirrors of the contractual fee structure)
// ------------------------------------------------------------
export const TOTAL_PERFORMANCE_FEE_PERCENT = 20.0;
export const MATRIX_20_LEVELS_TOTAL_PERCENT = 14.0;
export const DIRECT_REFERRAL_BONUS_PERCENT = 3.0;
export const LEADERSHIP_POOL_BONUS_PERCENT = 3.0;
export const MAX_LEVELS = 20;
export const MIN_ACTIVE_CAPITAL_USDT = 50;
/** ماده ۹: max direct frontline (placement) slots before BFS Spillover kicks in. */
export const MAX_DIRECT_PLACEMENT_SLOTS = 20;

// ------------------------------------------------------------
// Canonical Root & Virtual-Parent Sentinels
// Virtual placeholders such as `TGEX-ROOT`, `TGEX-ROOT-01`, `ROOT`
// are boundary markers only — NEVER real users, NEVER beneficiaries,
// and NEVER counted in traversal depth, compression, or roll-up.
// ------------------------------------------------------------
export const APEX_ROOT_USER_ID = 'DX-482917';
/**
 * The apex head is the platform owner ("TGEX Head"): the single administrative
 * account that sits on TOP of the whole chain. It may sponsor members, but it is
 * a pure boundary marker for the money flow — it NEVER receives matrix, direct
 * referral, or leadership-pool commission. See `computeSystemCommissions`.
 */
export const TGEX_HEAD_DISPLAY_NAME = 'TGEX Head';
export const VIRTUAL_ROOT_SENTINELS = new Set([
  'root',
  'tgex-root',
  'tgex-root-01',
  'tgex_root'
]);

export function isVirtualRootRef(ref?: string | null): boolean {
  const clean = String(ref || '').trim().toLowerCase();
  return clean.length > 0 && VIRTUAL_ROOT_SENTINELS.has(clean);
}

/**
 * True for the apex head account (by id, email, or the "TGEX Head" aliases).
 * Used to keep the platform owner out of every commission/money calculation
 * and to render their display name as "TGEX Head" instead of a personal name.
 */
export function isApexHeadRef(ref?: string | null): boolean {
  const clean = String(ref || '').trim().toLowerCase();
  if (!clean) return false;
  return (
    clean === APEX_ROOT_USER_ID.toLowerCase() ||
    clean === 'tgex-head' ||
    clean === 'tgex_head' ||
    clean === 'saman.karimian12@gmail.com' ||
    clean === 'admin_noreply@gmail.com'
  );
}

/**
 * Human-readable name for a user, with the apex head always rendered as
 * "TGEX Head" (the platform administrator) instead of a personal name.
 */
export function resolveUserDisplayName(
  input?: { id?: string | null; email?: string | null; fullName?: string | null; name?: string | null } | null
): string {
  if (!input) return '';
  if (isApexHeadRef(input.id) || isApexHeadRef(input.email)) return TGEX_HEAD_DISPLAY_NAME;
  return (input.fullName || input.name || input.email || '').trim();
}

export function normalizeRootPlacementRef(ref?: string | null): string {
  const clean = String(ref || '').trim();
  if (!clean || isVirtualRootRef(clean)) return '';
  return clean;
}

// ------------------------------------------------------------
// Settlement period (ماده ۱۸ / Article 18)
// "هر دوره محاسبه و پرداخت برابر با یک ماه تقویمی است" — each settlement
// period is ONE CALENDAR MONTH, so the ledger key is `YYYY-MM`.
// (Legacy rows produced before the switch are ISO weeks, `YYYY-Www`.)
// ------------------------------------------------------------
export function settlementPeriodKey(d: Date = new Date()): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

/** True for the legacy ISO-week keys written before the monthly scheme (e.g. 2026-W50). */
export function isLegacyWeeklyPeriodKey(key?: string | null): boolean {
  return !!key && /^\d{4}-W\d{2}$/.test(key);
}

/**
 * ISO-week key (`YYYY-Www`) for the WEEKLY Callex profit-delta tracking.
 *
 * The authoritative commission settlement stays MONTHLY (ماده ۱۸) — this key is
 * used only by the standalone "سود هفته" figure so the admin Callex-sync button
 * can be pressed every week and report `cumulative now − cumulative at last
 * week's sync` without touching the monthly commission basis.
 */
export function settlementWeekKey(d: Date = new Date()): string {
  // Shift to the Thursday of the current ISO week, then count weeks from Jan 1st.
  const date = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = date.getUTCDay() || 7; // Mon = 1 … Sun = 7
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${date.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/** The calendar month immediately BEFORE a `YYYY-MM` key (null if the key is not monthly). */
export function previousSettlementPeriodKey(periodKey: string): string | null {
  const m = /^(\d{4})-(\d{2})$/.exec(periodKey || '');
  if (!m) return null;
  let year = parseInt(m[1], 10);
  let month = parseInt(m[2], 10);
  if (month < 1 || month > 12) return null;
  month -= 1;
  if (month === 0) { month = 12; year -= 1; }
  return `${year}-${String(month).padStart(2, '0')}`;
}

/**
 * How a newly observed cumulative-profit delta lines up with the settlement
 * calendar. Callex only exposes a CUMULATIVE copytrade profit, so we cannot see
 * when within the gap the profit was actually realised:
 *
 *  - `same`      : the previous sync was in this same month → delta is unambiguous.
 *  - `carryover` : the previous sync was in the immediately preceding month → at
 *                  most one month boundary is crossed (best-effort attribution,
 *                  flagged so admins can see it).
 *  - `initial`   : there was no previous sync (first import / baseline).
 *  - `gap`       : the previous sync was 2+ months ago (or a legacy key) → the
 *                  delta spans an unknown number of months and must NOT be
 *                  silently attributed to the current month.
 */
export type PeriodBoundary = 'same' | 'carryover' | 'initial' | 'gap';

export function classifyPeriodBoundary(
  lastPeriodKey: string | null | undefined,
  periodKey: string
): PeriodBoundary {
  if (!lastPeriodKey) return 'initial';
  if (lastPeriodKey === periodKey) return 'same';
  if (isLegacyWeeklyPeriodKey(lastPeriodKey)) return 'gap';
  if (previousSettlementPeriodKey(periodKey) === lastPeriodKey) return 'carryover';
  return 'gap';
}

/**
 * Shared exact-cent period profit calculator for Callex cumulative profit deltas.
 * Handles same-month accumulation, cross-month reset, and intra-month corrections
 * without binary floating-point drift.
 */
export function computePeriodProfit(
  cumulativeNow: number,
  prevCumulative: number,
  existingPeriodProfit: number,
  lastPeriodKey: string | null | undefined,
  periodKey: string
): { periodProfit: number; cumulative: number; prevCumulative: number; lastPeriodKey: string } {
  const cumCents = Math.max(0, toCentsExact(cumulativeNow));
  const prevCents = Math.max(0, toCentsExact(prevCumulative));
  const existingCents = Math.max(0, toCentsExact(existingPeriodProfit));
  const samePeriod = !!lastPeriodKey && lastPeriodKey === periodKey;

  const deltaCents = cumCents - prevCents;
  let periodCents: number;
  if (samePeriod) {
    periodCents = Math.max(0, existingCents + deltaCents);
  } else {
    periodCents = Math.max(0, deltaCents);
  }

  return {
    periodProfit: periodCents / 100,
    cumulative: cumCents / 100,
    prevCumulative: cumCents / 100,
    lastPeriodKey: periodKey
  };
}

/**
 * Cumulative weekly Callex profit (week 1 + week 2 + ...).
 * Within the same week only the increase over the already-recorded weekly
 * profit is added; on a new week the fresh weekly delta is appended.
 */
export function computeCumulativeWeeklyProfit(
  existingWeeklyTotal: number,
  previousWeeklyProfit: number,
  newWeeklyProfit: number,
  sameWeek: boolean
): number {
  const baseCents = Math.max(0, toCentsExact(existingWeeklyTotal));
  const prevCents = Math.max(0, toCentsExact(previousWeeklyProfit));
  const nextCents = Math.max(0, toCentsExact(newWeeklyProfit));
  const totalCents = sameWeek
    ? Math.max(0, baseCents + (nextCents - prevCents))
    : baseCents + nextCents;
  return totalCents / 100;
}

// ------------------------------------------------------------
// Minimal structural user shape required by the engine.
// Both `DbUser` (server) and `DbUserEntity` (browser) satisfy it.
// ------------------------------------------------------------
export interface EngineUser {
  id: string;
  fullName: string;
  username: string;
  email: string;
  sponsorId: string;
  sponsorName: string;
  placementParentId?: string;
  placementName?: string;
  placementSide?: string;
  /** Weighted distance from the placement parent (default 1). */
  placementOffset?: number;
  /** Canonical numeric global depth derived from the placement path (display uses the letter label). */
  placementDepth?: number | null;
  /** 'PENDING_PLACEMENT' | 'ACTIVE' — pending members never enter commission or rank calculations. */
  placementStatus?: string | null;
  rank: string;
  level: string;
  accountStatus: string;
  profitUsdt: number;
  volumeUsdt?: number;
  activeCapitalUsdt?: number;
  registrationDate?: string;
  /** Optional Article 16 tracking fields */
  inactivityStartedAt?: string | null;
  reactivatedAt?: string | null;
  previousRank?: string | null;
}

export interface EngineLevelDef {
  levelNumber: number;
  letter: string;
  rate: number;
  tierGroup: string;
  req: string;
}

export interface EngineConfig {
  levels: EngineLevelDef[];
  /** Manual rank overrides: lowercase id/email -> rank id or rank name. */
  overrides?: Record<string, string>;
  /** Whether a member may RECEIVE a commission (default: active + >= 50 USDT capital). */
  isEligible?: (u: EngineUser) => boolean;
  /** Optional strict capital threshold (e.g. 50 USDT per Article 6). */
  minActiveCapitalUsdt?: number;
  /** How many downline levels a member unlocks, given their effective rank. */
  unlockedSpanFor: (u: EngineUser, overrideRank?: string) => number;
  /** Leadership-pool weight ("points") for a member, given their effective rank. */
  leadershipPointsFor?: (u: EngineUser, overrideRank?: string) => number;
  directPercent?: number;
  leadershipPoolPercent?: number;
  totalFeePercent?: number;
  maxLevels?: number;
  /**
   * Explicit commission interpretation (matrix basis + compression + roll-up).
   * When omitted the legacy sponsor-chain policy is used so pure-engine callers
   * keep their historical semantics; production callers pass the persisted policy.
   */
  matrixPolicy?: MatrixPolicy;
}

// ------------------------------------------------------------
// Rank helpers
// ------------------------------------------------------------
/**
 * Leadership-pool weight ("points") per rank — TGEX contract V1.2, ماده ۱۴
 * (Article 14). The contract defines a POINT model, not a fee percentage:
 *
 *   Manager = 10, Senior Manager = 20, Leader = 30, Senior Leader = 40
 *
 * and the pool itself is 3% of eligible realised profit. Each qualified
 * member receives: (own points / sum of all qualified members' points) x pool.
 * Only ranks with points > 0 are contract-qualified to receive a pool share.
 */
export const RANK_LEADERSHIP_POOL_POINTS: Record<string, number> = {
  rank_starter: 0,
  rank_stager: 0,
  rank_trainer: 0,
  rank_advisor: 0,
  rank_guide: 0,
  rank_manager: 10,
  rank_senior_manager: 20,
  rank_leader: 30,
  rank_senior_leader: 40
};

/**
 * Maps the free-text rank strings used across the platform onto the nine
 * contractual rank tiers. Order matters: the most specific titles are tested
 * first so that "راهبر ارشد / Senior Leader" is never reduced to "راهبر / Leader".
 *
 * NOTE ON SPELLING: the signed contract (ماده ۱۰/۱۲/۱۴) spells the two top
 * ranks `راهبر` (Leader) and `راهبر ارشد` (Senior Leader). Some seeded/legacy
 * data uses the variant `رهبر` / `رهبر ارشد`. Both spellings are matched here
 * so contract-spelled rank strings never fall through to Starter (0 points).
 */
export function resolveRankTier(rankStr?: string, override?: string): string {
  const r = (override || rankStr || '').toLowerCase();
  if (!r) return 'rank_starter';
  const has = (id: string) => r.includes(id);
  if (has('rank_senior_leader') || r.includes('راهبر ارشد') || r.includes('رهبر ارشد') || r.includes('senior leader')) return 'rank_senior_leader';
  if (has('rank_leader') || r.includes('راهبر') || r.includes('رهبر') || r.includes('leader')) return 'rank_leader';
  if (has('rank_senior_manager') || r.includes('مدیر ارشد') || r.includes('senior manager')) return 'rank_senior_manager';
  if (has('rank_manager') || r.includes('مدیر') || r.includes('manager')) return 'rank_manager';
  if (has('rank_advisor') || r.includes('مشاور') || r.includes('advisor')) return 'rank_advisor';
  if (has('rank_guide') || r.includes('راهنما') || r.includes('guide')) return 'rank_guide';
  if (has('rank_trainer') || r.includes('ترینر') || r.includes('trainer')) return 'rank_trainer';
  if (has('rank_stager') || r.includes('استیجر') || r.includes('stager')) return 'rank_stager';
  return 'rank_starter';
}

export function leadershipPointsForRank(rankStr?: string, override?: string): number {
  return RANK_LEADERSHIP_POOL_POINTS[resolveRankTier(rankStr, override)] ?? 0;
}

/** Shared document key & constants for management-granted rank approvals (ماده ۱۱/۱۹). */
export const RANK_APPROVALS_DOC_KEY = 'tgex_rank_management_approvals';
export const APPROVAL_REQUIRED_RANK_IDS = new Set<string>(['rank_leader', 'rank_senior_leader']);
export const APPROVAL_CAP_RANK_ID = 'rank_senior_manager';

export interface RankApprovalRecord {
  id: string;
  userKey: string;
  userId: string;
  userEmail: string;
  rankId: string;
  status: 'approved' | 'rejected';
  approvedBy: string;
  approvedAt: string;
  note?: string;
}

export function extractApprovedRankIdsByUser(records: RankApprovalRecord[]): Record<string, Set<string>> {
  const map: Record<string, Set<string>> = {};
  for (const r of records || []) {
    if (!r || r.status !== 'approved' || !r.rankId) continue;
    const keys = [r.userKey, r.userId, r.userEmail]
      .filter(Boolean)
      .map(k => String(k).toLowerCase().trim());
    for (const key of keys) {
      if (!key) continue;
      (map[key] ||= new Set<string>()).add(r.rankId);
    }
  }
  return map;
}

/**
 * Ensures the commission engine never pays a member at a rank requiring
 * management approval (راهبر / راهبر ارشد) without an approved record:
 * caps unapproved ranks down to `rank_senior_manager` (20 pool points).
 */
export function capOverridesByManagementApproval(
  overrides: Record<string, string>,
  users: Pick<EngineUser, 'id' | 'email' | 'rank'>[],
  approvalRecords: RankApprovalRecord[]
): Record<string, string> {
  const approvals = extractApprovedRankIdsByUser(approvalRecords);
  const out = { ...(overrides || {}) };
  for (const u of users) {
    const idKey = (u.id || '').toLowerCase().trim();
    const emailKey = (u.email || '').toLowerCase().trim();
    const effectiveRaw = out[idKey] || out[emailKey] || u.rank || '';
    const tier = resolveRankTier(effectiveRaw);
    if (!APPROVAL_REQUIRED_RANK_IDS.has(tier)) continue;
    const approved = approvals[idKey] || approvals[emailKey];
    if (approved && approved.has(tier)) continue;
    if (idKey) out[idKey] = APPROVAL_CAP_RANK_ID;
  }
  return out;
}

// ------------------------------------------------------------
// Exact Decimal / Scaled-Integer Arithmetic (BigInt, zero IEEE-754 drift)
// 1 USDT = 1,000,000 micro-USDT (10^6); 1 cent = 10,000 micro-USDT.
// Rates expressed in hundredths of a percent (1% = 100, 0.05% = 5) out of 10,000.
// Therefore `(micros * rateScaled)` has exact denominator `100_000_000n` to cents.
// ------------------------------------------------------------
const MICROS_SCALE = 1_000_000n;
const CENTS_TO_MICROS = 10_000n;
const RATE_PERCENT_TO_CENTS_DEN = 100_000_000n; // 10^6 (micros) * 100 (percent) * 100 (rateScaled) / 100 (cents) = 10^8

/** Parses a finite number into an exact scaled BigInt with `decimals` fractional digits (half-up). */
export function toScaledBigInt(value: number, decimals: number): bigint {
  const n = Number(value);
  if (!Number.isFinite(n) || n === 0) return 0n;
  const fixed = n.toFixed(decimals + 4);
  const neg = fixed.startsWith('-');
  const unsigned = neg ? fixed.slice(1) : fixed;
  const [intPart = '0', fracPart = ''] = unsigned.split('.');
  const padded = fracPart.padEnd(decimals + 4, '0');
  const mainFrac = padded.slice(0, decimals);
  const nextDigit = Number(padded[decimals] || '0');
  let mag = BigInt(intPart + mainFrac);
  if (nextDigit >= 5) mag += 1n;
  return neg ? -mag : mag;
}

export function toMicros(n: number): bigint {
  return toScaledBigInt(n, 6);
}

export function toCentsExact(n: number): number {
  return Number(toScaledBigInt(n, 2));
}

export function centsToNumber(cents: bigint): number {
  return Number(cents) / 100;
}

/** Exact half-up division of non-negative BigInt numerator / denominator. */
export function divRoundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) return 0n;
  if (numerator <= 0n) return 0n;
  return (numerator + denominator / 2n) / denominator;
}

/**
 * Largest-remainder allocation of `totalCents` across weighted items using exact BigInt math.
 * Returns integer cents guaranteed to sum to `totalCents`.
 */
export function allocateCentsExact<T>(
  totalCents: bigint,
  items: Array<{ key: T; weight: bigint }>
): Map<T, bigint> {
  const out = new Map<T, bigint>();
  if (items.length === 0) return out;
  const totalWeight = items.reduce((a, i) => a + (i.weight > 0n ? i.weight : 0n), 0n);
  if (totalWeight <= 0n || totalCents <= 0n) {
    for (const i of items) out.set(i.key, 0n);
    return out;
  }

  const parts = items.map((i, idx) => {
    const w = i.weight > 0n ? i.weight : 0n;
    const numer = totalCents * w;
    const floorCents = numer / totalWeight;
    const rem = numer % totalWeight;
    return { key: i.key, cents: floorCents, rem, idx };
  });

  let allocated = parts.reduce((a, p) => a + p.cents, 0n);
  const order = [...parts].sort((a, b) => (b.rem > a.rem ? 1 : b.rem < a.rem ? -1 : a.idx - b.idx));
  let idx = 0;
  while (allocated < totalCents && order.length > 0) {
    if (order[idx].rem > 0n || allocated < totalCents) {
      order[idx].cents += 1n;
      allocated += 1n;
    }
    idx = (idx + 1) % order.length;
  }
  for (const p of parts) out.set(p.key, p.cents);
  return out;
}

export function round2(n: number): number {
  const num = Number(n);
  if (!Number.isFinite(num) || num === 0) return 0;
  return Number(toScaledBigInt(num, 2)) / 100;
}

/** Only positive, realised profit is commissionable (negative/zero => 0). */
export function commissionableProfit(u: Pick<EngineUser, 'profitUsdt'>): number {
  const p = Number(u.profitUsdt);
  return Number.isFinite(p) && p > 0 ? p : 0;
}

/**
 * Resolves a user's active capital from `activeCapitalUsdt` (when > 0) or
 * falls back to `volumeUsdt` (used across Callex deposit syncs & test records).
 */
export function effectiveCapitalUsdt(u: Pick<EngineUser, 'activeCapitalUsdt' | 'volumeUsdt'>): number {
  const cap = Number(u.activeCapitalUsdt);
  if (Number.isFinite(cap) && cap > 0) return cap;
  const vol = Number(u.volumeUsdt);
  return Number.isFinite(vol) && vol > 0 ? vol : 0;
}

/**
 * Default eligibility (Article 6): active account with at least
 * `MIN_ACTIVE_CAPITAL_USDT` (50 USDT) of active capital. TGEX has no KYC
 * step — identity verification is not part of auth, eligibility, or payout.
 */
export const defaultIsEligible = (u: EngineUser): boolean =>
  isPlacementActive(u) && u.accountStatus === 'active' && effectiveCapitalUsdt(u) >= MIN_ACTIVE_CAPITAL_USDT;

/**
 * Article 6 / Article 16 strict eligibility: active account + at least
 * `minCapital` USDT active capital (default 50 USDT). No KYC requirement.
 * A member still in PENDING_PLACEMENT is never eligible (cannot generate or
 * receive commission, cannot count toward rank legs / AUM).
 */
export const strictContractIsEligible = (
  u: EngineUser,
  minCapital: number = MIN_ACTIVE_CAPITAL_USDT
): boolean =>
  isPlacementActive(u) && u.accountStatus === 'active' && effectiveCapitalUsdt(u) >= minCapital;

export function cleanKey(v?: string): string {
  return (v || '').toLowerCase().trim().replace(/^usr_/, '').replace(/^dx-/, '').replace(/^tgex-/, '');
}

export function resolveOverride(u: EngineUser, overrides?: Record<string, string>): string | undefined {
  if (!overrides) return undefined;
  return overrides[u.id.toLowerCase()] || overrides[(u.email || '').toLowerCase()] || undefined;
}

/**
 * Direct referrals of `userId`, matched on the permanent sponsorId only.
 * Spillover/placement never changes this relationship.
 * Virtual root sentinels (`TGEX-ROOT`, `ROOT`, `TGEX-ROOT-01`) never match as a user.
 */
export function getDirectReferrals(users: EngineUser[], userId: string): EngineUser[] {
  if (!userId || isVirtualRootRef(userId)) return [];
  const idLower = userId.toLowerCase().trim();
  const cleanCurrent = cleanKey(userId);
  const me = users.find(u => u.id === userId);
  const myEmail = (me?.email || '').toLowerCase().trim();
  const myUsername = (me?.username || '').toLowerCase().trim();
  return users.filter(u => {
    if (!u || isVirtualRootRef(u.id)) return false;
    const sId = (u.sponsorId || '').toLowerCase().trim();
    if (!sId || isVirtualRootRef(sId)) return false;
    if (u.id.toLowerCase().trim() === idLower) return false;
    const sClean = cleanKey(sId);
    return (
      sId === idLower ||
      (cleanCurrent.length > 3 && sClean === cleanCurrent) ||
      (!!myEmail && sId === myEmail) ||
      (!!myUsername && sId === myUsername)
    );
  });
}

// ------------------------------------------------------------
// Structural (placement) helpers — used for TEAM metrics & spillover.
// The commission matrix walks the permanent sponsor tree; the team
// structure (lines, AUM, spillover) walks the placement tree.
// ------------------------------------------------------------
export interface PlacementNode {
  id: string;
  placementParentId?: string;
  placementOffset?: number;
  placementStatus?: string | null;
  rank?: string;
  volumeUsdt?: number;
}

/** Case-insensitive id match tolerant of `usr_` / `dx-` / `tgex-` prefixes. */
function sameRef(a?: string, b?: string): boolean {
  if (!a || !b || isVirtualRootRef(a) || isVirtualRootRef(b)) return false;
  const al = a.toLowerCase().trim();
  const bl = b.toLowerCase().trim();
  if (al === bl) return true;
  const ac = cleanKey(a);
  const bc = cleanKey(b);
  return ac.length > 3 && ac === bc;
}

export function getPlacementChildren<T extends PlacementNode>(users: T[], parentId: string): T[] {
  if (!parentId || isVirtualRootRef(parentId)) return [];
  // Pending-placement members have no structural seat yet and never appear as children.
  return users.filter(
    u => !isVirtualRootRef(u.id) && u.id !== parentId && isPlacementActive(u) && sameRef(u.placementParentId, parentId)
  );
}

/** All nodes strictly below `rootId` in the placement (structural) tree. */
export function collectPlacementSubtree<T extends PlacementNode>(users: T[], rootId: string): T[] {
  const out: T[] = [];
  const visited = new Set<string>([rootId]);
  const queue: string[] = [rootId];
  while (queue.length > 0) {
    const currentId = queue.shift()!;
    for (const child of getPlacementChildren(users, currentId)) {
      if (visited.has(child.id)) continue;
      visited.add(child.id);
      out.push(child);
      queue.push(child.id);
    }
  }
  return out;
}

/**
 * ماده ۹ / Article 9: a member holds at most {@link MAX_DIRECT_PLACEMENT_SLOTS}
 * DIRECT frontline (placement) slots. From the 21st direct referral onward the
 * node is structurally placed by BFS Spillover below the sponsor's frontline —
 * the actual `sponsorId` is NOT changed. Returns the placement parent id.
 */
export function resolvePlacementParent<T extends PlacementNode>(
  users: T[],
  sponsorId: string,
  maxDirectSlots: number = MAX_DIRECT_PLACEMENT_SLOTS
): string {
  const countChildren = (parentId: string) => getPlacementChildren(users, parentId).length;
  if (countChildren(sponsorId) < maxDirectSlots) return sponsorId;

  const visited = new Set<string>([sponsorId]);
  const queue: T[] = [...getPlacementChildren(users, sponsorId)];
  while (queue.length > 0) {
    const candidate = queue.shift()!;
    if (visited.has(candidate.id)) continue;
    visited.add(candidate.id);
    if (countChildren(candidate.id) < maxDirectSlots) return candidate.id;
    queue.push(...getPlacementChildren(users, candidate.id));
  }
  // No free slot in the whole sponsored structure: fall back to the sponsor.
  return sponsorId;
}

// ------------------------------------------------------------
// Rank qualification helpers (ماده ۱۱ / Article 11)
// ------------------------------------------------------------
/** Contractual rank order (Starter = 1 … Senior Leader = 9). */
export const RANK_TIER_ORDER: Record<string, number> = {
  rank_starter: 1,
  rank_stager: 2,
  rank_trainer: 3,
  rank_advisor: 4,
  rank_guide: 5,
  rank_manager: 6,
  rank_senior_manager: 7,
  rank_leader: 8,
  rank_senior_leader: 9
};

export const RANK_UNLOCKED_LEVELS: Record<string, number> = {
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

export const RANK_DISPLAY_NAMES: Record<string, string> = {
  rank_starter: 'استارتر (Starter)',
  rank_stager: 'استیجر (Stager)',
  rank_trainer: 'ترینر (Trainer)',
  rank_advisor: 'مشاور (Advisor)',
  rank_guide: 'راهنما (Guide)',
  rank_manager: 'مدیر (Manager)',
  rank_senior_manager: 'مدیر ارشد (Senior Manager)',
  rank_leader: 'راهبر (Leader)',
  rank_senior_leader: 'راهبر ارشد (Senior Leader)'
};

export function unlockedSpanForTier(tierId: string): number {
  return RANK_UNLOCKED_LEVELS[tierId] ?? 3;
}

/**
 * Number of local network layers a member may see based on their rank alone
 * (Starter 3, Stager 5, Trainer 10, Advisor 15, Guide+ 20). This is a
 * visibility/access rule, separate from commission eligibility: a member whose
 * active capital is still below the threshold keeps the same visible layers,
 * while payout status continues to be decided by the commission engine.
 */
export function accessibleLayerCountForRank(rankStr?: string, override?: string): number {
  const span = unlockedSpanForTier(resolveRankTier(rankStr, override));
  return Math.max(1, Math.min(MAX_LEVELS, span));
}

export function rankOrderOf(rankStr?: string, override?: string): number {
  return RANK_TIER_ORDER[resolveRankTier(rankStr, override)] ?? 1;
}

/**
 * ماده ۱۱ clause "۲ عضو / یکی در هر خط" (2 members / one per line): counts how
 * many DISTINCT direct structural lines (first-level placement children) contain
 * at least one member whose rank is at or above `minRankOrder`. When
 * `options.rankMap` / `options.eligibleOrGraceIds` are supplied, uses the
 * dynamically evaluated ranks and restricts to active/grace-period members.
 */
export function countQualifyingLegs<T extends PlacementNode>(
  users: T[],
  rootId: string,
  minRankOrder: number,
  options?: { rankMap?: Map<string, number>; eligibleOrGraceIds?: Set<string> }
): number {
  const legs = getPlacementChildren(users, rootId);
  let qualified = 0;
  for (const leg of legs) {
    const members = [leg, ...collectPlacementSubtree(users, leg.id)];
    const hasMatch = members.some(m => {
      if (options?.eligibleOrGraceIds && !options.eligibleOrGraceIds.has(m.id)) return false;
      const ord = options?.rankMap ? (options.rankMap.get(m.id) ?? 1) : rankOrderOf(m.rank);
      return ord >= minRankOrder;
    });
    if (hasMatch) qualified++;
  }
  return qualified;
}

export interface LegVolumeResult {
  /** Volume of each direct structural line (first-level placement child subtree). */
  legVolumes: number[];
  /** Sum of all line volumes (the team's AUM). */
  totalTeamVolume: number;
  /** Largest single line as a percentage of the total (0 when there is no volume). */
  maxLegVolumePercent: number;
}

/**
 * ماده ۱۱ (Manager+): team AUM and the "max X% from one line" concentration
 * limit, measured on the structural (placement) tree.
 */
export function computeLegVolumes<T extends PlacementNode>(users: T[], rootId: string): LegVolumeResult {
  const legs = getPlacementChildren(users, rootId);
  const legVolumes = legs.map(leg =>
    round2((Number(leg.volumeUsdt) || 0) + collectPlacementSubtree(users, leg.id).reduce((a, m) => a + (Number(m.volumeUsdt) || 0), 0))
  );
  const totalTeamVolume = round2(legVolumes.reduce((a, v) => a + v, 0));
  const maxLeg = legVolumes.length ? Math.max(...legVolumes) : 0;
  const maxLegVolumePercent = totalTeamVolume > 0 ? round2((maxLeg / totalTeamVolume) * 100) : 0;
  return { legVolumes, totalTeamVolume, maxLegVolumePercent };
}

// ------------------------------------------------------------
// Article 16 — Inactivity, 15-day Upline Grace Period & 30-day Restoration
// ------------------------------------------------------------
export const ARTICLE16_GRACE_PERIOD_DAYS = 15;
export const ARTICLE16_RESTORATION_DAYS = 30;

export interface Article16Evaluation {
  userId: string;
  isActiveNow: boolean;
  effectiveCapitalUsdt: number;
  rankPreservedInDormancy: boolean;
  /** True when user is inactive/low-capital for <= 15 days so upline rank legs don't drop yet. */
  uplineGracePeriodActive: boolean;
  /** True when user reactivated within <= 30 days and qualifies for instant previous-rank restoration. */
  restoredWithoutRequalification: boolean;
  restoredRankTier: string | null;
  requiresRequalification: boolean;
  outageDays: number | null;
  reason:
    | 'active'
    | 'pending_placement'
    | 'restored_within_30d'
    | 'requalification_required_over_30d'
    | 'inactive_within_15d_grace'
    | 'inactive_grace_expired';
}

export function evaluateArticle16UserStatus(
  u: EngineUser,
  nowIso: string = new Date().toISOString(),
  minCapital: number = MIN_ACTIVE_CAPITAL_USDT
): Article16Evaluation {
  const cap = effectiveCapitalUsdt(u);
  const preservedTier = resolveRankTier(u.previousRank || u.rank);
  const nowMs = Date.parse(nowIso) || Date.now();

  // A member still waiting for placement is NOT active in the network yet:
  // no grace period, no rank, no commission, no legs/AUM contribution.
  if (!isPlacementActive(u)) {
    return {
      userId: u.id,
      isActiveNow: false,
      effectiveCapitalUsdt: cap,
      rankPreservedInDormancy: false,
      uplineGracePeriodActive: false,
      restoredWithoutRequalification: false,
      restoredRankTier: null,
      requiresRequalification: false,
      outageDays: null,
      reason: 'pending_placement'
    };
  }

  const isActiveNow = u.accountStatus === 'active' && cap >= minCapital;

  if (!isActiveNow) {
    const startMs = u.inactivityStartedAt ? Date.parse(u.inactivityStartedAt) : nowMs;
    const daysInactive = Number.isFinite(startMs) ? Math.max(0, (nowMs - startMs) / 86400_000) : 0;
    const withinGrace = daysInactive <= ARTICLE16_GRACE_PERIOD_DAYS;
    return {
      userId: u.id,
      isActiveNow: false,
      effectiveCapitalUsdt: cap,
      rankPreservedInDormancy: true,
      uplineGracePeriodActive: withinGrace,
      restoredWithoutRequalification: false,
      restoredRankTier: preservedTier,
      requiresRequalification: daysInactive > ARTICLE16_RESTORATION_DAYS,
      outageDays: Math.round(daysInactive * 100) / 100,
      reason: withinGrace ? 'inactive_within_15d_grace' : 'inactive_grace_expired'
    };
  }

  if (u.inactivityStartedAt && u.reactivatedAt) {
    const startMs = Date.parse(u.inactivityStartedAt);
    const reactMs = Date.parse(u.reactivatedAt);
    if (Number.isFinite(startMs) && Number.isFinite(reactMs) && reactMs >= startMs) {
      const outageDays = Math.round(((reactMs - startMs) / 86400_000) * 100) / 100;
      if (outageDays <= ARTICLE16_RESTORATION_DAYS) {
        return {
          userId: u.id,
          isActiveNow: true,
          effectiveCapitalUsdt: cap,
          rankPreservedInDormancy: false,
          uplineGracePeriodActive: false,
          restoredWithoutRequalification: true,
          restoredRankTier: preservedTier,
          requiresRequalification: false,
          outageDays,
          reason: 'restored_within_30d'
        };
      }
      return {
        userId: u.id,
        isActiveNow: true,
        effectiveCapitalUsdt: cap,
        rankPreservedInDormancy: false,
        uplineGracePeriodActive: false,
        restoredWithoutRequalification: false,
        restoredRankTier: null,
        requiresRequalification: true,
        outageDays,
        reason: 'requalification_required_over_30d'
      };
    }
  }

  return {
    userId: u.id,
    isActiveNow: true,
    effectiveCapitalUsdt: cap,
    rankPreservedInDormancy: false,
    uplineGracePeriodActive: false,
    restoredWithoutRequalification: false,
    restoredRankTier: null,
    requiresRequalification: false,
    outageDays: null,
    reason: 'active'
  };
}

// ------------------------------------------------------------
// Dynamic Rank Qualification Engine (Articles 6, 10, 11 & 16)
// ------------------------------------------------------------
export interface DynamicRankEvaluation {
  userId: string;
  eligible: boolean;
  qualifiedTierId: string;
  qualifiedTierOrder: number;
  qualifiedRankName: string;
  unlockedSpan: number;
  leadershipPoints: number;
  directActiveCount: number;
  teamAumUsdt: number;
  maxLegVolumePercent: number;
  qualifyingLegsByRankOrder: Record<number, number>;
  managementApprovedRanks: string[];
  article16: Article16Evaluation;
  failureReasonsForNextRank: string[];
}

export interface DynamicRankOptions {
  approvalRecords?: RankApprovalRecord[];
  minActiveCapitalUsdt?: number;
  nowIso?: string;
}

const ORDER_TO_TIER_ID: Record<number, string> = {
  1: 'rank_starter',
  2: 'rank_stager',
  3: 'rank_trainer',
  4: 'rank_advisor',
  5: 'rank_guide',
  6: 'rank_manager',
  7: 'rank_senior_manager',
  8: 'rank_leader',
  9: 'rank_senior_leader'
};

export function evaluateAllDynamicRanks(
  users: EngineUser[],
  options: DynamicRankOptions = {}
): Map<string, DynamicRankEvaluation> {
  const minCapital = options.minActiveCapitalUsdt ?? MIN_ACTIVE_CAPITAL_USDT;
  const nowIso = options.nowIso ?? new Date().toISOString();
  const approvalsByUser = extractApprovedRankIdsByUser(options.approvalRecords || []);

  const art16Map = new Map<string, Article16Evaluation>();
  const eligibleOrGraceIds = new Set<string>();
  const directActiveMap = new Map<string, number>();
  const legVolMap = new Map<string, LegVolumeResult>();
  const placementNodes: PlacementNode[] = users
    .filter(u => isPlacementActive(u))
    .map(u => ({
      id: u.id,
      placementParentId: u.placementParentId,
      placementOffset: placementOffsetOf(u),
      placementStatus: u.placementStatus,
      rank: u.rank,
      volumeUsdt: effectiveCapitalUsdt(u)
    }));

  for (const u of users) {
    const a16 = evaluateArticle16UserStatus(u, nowIso, minCapital);
    art16Map.set(u.id, a16);
    if (a16.isActiveNow || a16.uplineGracePeriodActive) {
      eligibleOrGraceIds.add(u.id);
    }
  }

  for (const u of users) {
    const activeDirects = getDirectReferrals(users, u.id).filter(d => art16Map.get(d.id)?.isActiveNow).length;
    directActiveMap.set(u.id, activeDirects);
    legVolMap.set(u.id, computeLegVolumes(placementNodes, u.id));
  }

  // Bottom-up fixed-point convergence of dynamic rank orders
  const rankOrderMap = new Map<string, number>();
  for (const u of users) {
    const a16 = art16Map.get(u.id)!;
    if (a16.restoredWithoutRequalification && a16.restoredRankTier) {
      rankOrderMap.set(u.id, RANK_TIER_ORDER[a16.restoredRankTier] ?? 1);
    } else if (!a16.isActiveNow && a16.uplineGracePeriodActive) {
      // During 15-day grace period, downline still temporarily retains its prior rank order for upline leg calculation
      rankOrderMap.set(u.id, rankOrderOf(u.previousRank || u.rank));
    } else {
      rankOrderMap.set(u.id, 1);
    }
  }

  const maxPasses = Math.max(2, Math.min(users.length + 2, 25));
  for (let pass = 0; pass < maxPasses; pass++) {
    let changed = false;
    for (const u of users) {
      const a16 = art16Map.get(u.id)!;
      if (!a16.isActiveNow) continue;

      const directActive = directActiveMap.get(u.id) ?? 0;
      const lv = legVolMap.get(u.id)!;
      const approvedSet =
        approvalsByUser[u.id.toLowerCase().trim()] ||
        approvalsByUser[(u.email || '').toLowerCase().trim()];

      const legsOf = (minOrder: number) =>
        countQualifyingLegs(placementNodes, u.id, minOrder, { rankMap: rankOrderMap, eligibleOrGraceIds });

      let earnedOrder = 1; // Starter (active + >= $50 capital)
      if (directActive >= 2) earnedOrder = 2; // Stager
      if (earnedOrder >= 2 && legsOf(2) >= 2) earnedOrder = 3; // Trainer
      if (earnedOrder >= 3 && legsOf(3) >= 2) earnedOrder = 4; // Advisor
      if (earnedOrder >= 4 && legsOf(4) >= 2 && lv.totalTeamVolume >= 100_000) earnedOrder = 5; // Guide
      if (earnedOrder >= 5 && legsOf(5) >= 2 && lv.totalTeamVolume >= 500_000) earnedOrder = 6; // Manager
      if (
        earnedOrder >= 6 &&
        legsOf(6) >= 2 &&
        lv.totalTeamVolume >= 2_000_000 &&
        lv.maxLegVolumePercent <= 60
      ) {
        earnedOrder = 7; // Senior Manager
      }
      if (
        earnedOrder >= 7 &&
        lv.totalTeamVolume >= 10_000_000 &&
        lv.maxLegVolumePercent <= 50 &&
        approvedSet?.has('rank_leader')
      ) {
        earnedOrder = 8; // Leader
      }
      if (
        earnedOrder >= 8 &&
        lv.totalTeamVolume >= 50_000_000 &&
        lv.maxLegVolumePercent <= 40 &&
        approvedSet?.has('rank_senior_leader')
      ) {
        earnedOrder = 9; // Senior Leader
      }

      if (a16.restoredWithoutRequalification && a16.restoredRankTier) {
        const restoredOrder = RANK_TIER_ORDER[a16.restoredRankTier] ?? 1;
        if (restoredOrder > earnedOrder) earnedOrder = restoredOrder;
      }

      if (rankOrderMap.get(u.id) !== earnedOrder) {
        rankOrderMap.set(u.id, earnedOrder);
        changed = true;
      }
    }
    if (!changed) break;
  }

  const out = new Map<string, DynamicRankEvaluation>();
  for (const u of users) {
    const a16 = art16Map.get(u.id)!;
    const directActive = directActiveMap.get(u.id) ?? 0;
    const lv = legVolMap.get(u.id)!;
    const approvedSet =
      approvalsByUser[u.id.toLowerCase().trim()] ||
      approvalsByUser[(u.email || '').toLowerCase().trim()];

    const ord = a16.isActiveNow ? (rankOrderMap.get(u.id) ?? 1) : 1;
    const tierId = ORDER_TO_TIER_ID[ord] || 'rank_starter';
    const legsByOrder: Record<number, number> = {
      2: countQualifyingLegs(placementNodes, u.id, 2, { rankMap: rankOrderMap, eligibleOrGraceIds }),
      3: countQualifyingLegs(placementNodes, u.id, 3, { rankMap: rankOrderMap, eligibleOrGraceIds }),
      4: countQualifyingLegs(placementNodes, u.id, 4, { rankMap: rankOrderMap, eligibleOrGraceIds }),
      5: countQualifyingLegs(placementNodes, u.id, 5, { rankMap: rankOrderMap, eligibleOrGraceIds }),
      6: countQualifyingLegs(placementNodes, u.id, 6, { rankMap: rankOrderMap, eligibleOrGraceIds })
    };

    const failures: string[] = [];
    if (!a16.isActiveNow) {
      if (u.accountStatus !== 'active') failures.push(`accountStatus=${u.accountStatus}`);
      if (a16.effectiveCapitalUsdt < minCapital) {
        failures.push(`capital=${a16.effectiveCapitalUsdt.toFixed(2)} < ${minCapital}`);
      }
    } else if (ord === 1 && directActive < 2) {
      failures.push(`Stager needs 2 direct actives (has ${directActive})`);
    } else if (ord === 2 && legsByOrder[2] < 2) {
      failures.push(`Trainer needs 2 separate Stager legs (has ${legsByOrder[2]})`);
    } else if (ord === 3 && legsByOrder[3] < 2) {
      failures.push(`Advisor needs 2 separate Trainer legs (has ${legsByOrder[3]})`);
    } else if (ord === 4) {
      if (legsByOrder[4] < 2) failures.push(`Guide needs 2 Advisor legs (has ${legsByOrder[4]})`);
      if (lv.totalTeamVolume < 100_000) failures.push(`Guide needs $100k AUM (has $${lv.totalTeamVolume.toFixed(2)})`);
    } else if (ord === 5) {
      if (legsByOrder[5] < 2) failures.push(`Manager needs 2 Guide legs (has ${legsByOrder[5]})`);
      if (lv.totalTeamVolume < 500_000) failures.push(`Manager needs $500k AUM (has $${lv.totalTeamVolume.toFixed(2)})`);
    } else if (ord === 6) {
      if (legsByOrder[6] < 2) failures.push(`Sr Manager needs 2 Manager legs (has ${legsByOrder[6]})`);
      if (lv.totalTeamVolume < 2_000_000) failures.push(`Sr Manager needs $2M AUM (has $${lv.totalTeamVolume.toFixed(2)})`);
      if (lv.maxLegVolumePercent > 60) failures.push(`Sr Manager max leg <= 60% (has ${lv.maxLegVolumePercent}%)`);
    } else if (ord === 7) {
      if (lv.totalTeamVolume < 10_000_000) failures.push(`Leader needs $10M AUM (has $${lv.totalTeamVolume.toFixed(2)})`);
      if (lv.maxLegVolumePercent > 50) failures.push(`Leader max leg <= 50% (has ${lv.maxLegVolumePercent}%)`);
      if (!approvedSet?.has('rank_leader')) failures.push('Leader requires management approval');
    } else if (ord === 8) {
      if (lv.totalTeamVolume < 50_000_000) failures.push(`Sr Leader needs $50M AUM (has $${lv.totalTeamVolume.toFixed(2)})`);
      if (lv.maxLegVolumePercent > 40) failures.push(`Sr Leader max leg <= 40% (has ${lv.maxLegVolumePercent}%)`);
      if (!approvedSet?.has('rank_senior_leader')) failures.push('Sr Leader requires management approval');
    }

    out.set(u.id, {
      userId: u.id,
      eligible: a16.isActiveNow,
      qualifiedTierId: tierId,
      qualifiedTierOrder: ord,
      qualifiedRankName: RANK_DISPLAY_NAMES[tierId] || tierId,
      unlockedSpan: a16.isActiveNow ? unlockedSpanForTier(tierId) : 0,
      leadershipPoints: a16.isActiveNow ? (RANK_LEADERSHIP_POOL_POINTS[tierId] ?? 0) : 0,
      directActiveCount: directActive,
      teamAumUsdt: lv.totalTeamVolume,
      maxLegVolumePercent: lv.maxLegVolumePercent,
      qualifyingLegsByRankOrder: legsByOrder,
      managementApprovedRanks: approvedSet ? Array.from(approvedSet) : [],
      article16: a16,
      failureReasonsForNextRank: failures
    });
  }
  return out;
}

export interface AuthoritativeEngineOptions {
  levels: EngineLevelDef[];
  /** Explicit admin overrides from `user_rank_overrides` (lowercase id/email -> rank id). */
  overrides?: Record<string, string>;
  /** Persisted management approval records (`tgex_rank_management_approvals`). */
  approvalRecords?: RankApprovalRecord[];
  /** Contractual active-capital threshold (default: 50 USDT). */
  minActiveCapitalUsdt?: number;
  /** Reference timestamp for Article 16 evaluation. */
  nowIso?: string;
  /** Optional custom overrides for testing non-default scenarios. */
  directPercent?: number;
  leadershipPoolPercent?: number;
  totalFeePercent?: number;
  maxLevels?: number;
  /** Persisted matrix policy (`platform_settings`); defaults to the legacy sponsor-chain policy. */
  matrixPolicy?: MatrixPolicy;
}

/**
 * Single authoritative EngineConfig factory shared by both the server repository
 * and browser databaseService:
 *  1. Strict Contract V1.2 eligibility (`active + >= $50 capital`; no KYC).
 *  2. Dynamic contractual rank qualification (`evaluateAllDynamicRanks`) by default —
 *     legacy seeded `users.rank_name` strings NEVER grant unearned levels or pool shares.
 *  3. Explicit audited admin overrides (`user_rank_overrides`) apply ONLY when the
 *     user passes strict eligibility, and remain capped at Senior Manager unless
 *     explicitly approved in `tgex_rank_management_approvals`.
 */
export function buildAuthoritativeEngineConfig(
  users: EngineUser[],
  options: AuthoritativeEngineOptions
): EngineConfig {
  const minCapital = options.minActiveCapitalUsdt ?? MIN_ACTIVE_CAPITAL_USDT;
  const approvalRecords = options.approvalRecords ?? [];
  const rawOverrides = options.overrides ?? {};

  // Cap explicit overrides for Leader / Senior Leader unless management approved.
  const cappedOverrides = capOverridesByManagementApproval(
    rawOverrides,
    users.map(u => ({ id: u.id, email: u.email, rank: '' })),
    approvalRecords
  );

  const dynamicEvals = evaluateAllDynamicRanks(users, {
    approvalRecords,
    minActiveCapitalUsdt: minCapital,
    nowIso: options.nowIso
  });

  const isEligible = (u: EngineUser) => strictContractIsEligible(u, minCapital);

  return {
    levels: options.levels,
    overrides: cappedOverrides,
    minActiveCapitalUsdt: minCapital,
    isEligible,
    directPercent: options.directPercent,
    leadershipPoolPercent: options.leadershipPoolPercent,
    totalFeePercent: options.totalFeePercent,
    maxLevels: options.maxLevels,
    matrixPolicy: normalizeMatrixPolicy(options.matrixPolicy ?? LEGACY_MATRIX_POLICY),
    unlockedSpanFor: (u: EngineUser, override?: string) => {
      if (!isEligible(u)) return 0;
      if (override) {
        return unlockedSpanForTier(resolveRankTier(undefined, override));
      }
      return dynamicEvals.get(u.id)?.unlockedSpan ?? 3;
    },
    leadershipPointsFor: (u: EngineUser, override?: string) => {
      if (!isEligible(u)) return 0;
      if (override) {
        return RANK_LEADERSHIP_POOL_POINTS[resolveRankTier(undefined, override)] ?? 0;
      }
      return dynamicEvals.get(u.id)?.leadershipPoints ?? 0;
    }
  };
}

function emptyLevels(levels: EngineLevelDef[], unlockedSpan: number, maxLevels: number): StructureLevelDetailed[] {
  return levels
    .filter(def => def.levelNumber <= maxLevels)
    .map(def => ({
      letter: def.letter,
      levelNumber: def.levelNumber,
      tierGroup: def.tierGroup,
      users: 0,
      activeUsers: 0,
      inactiveUsers: 0,
      networkProfitUsdt: 0,
      commissionRatePercent: def.rate,
      commissionEarnedUsdt: 0,
      status: def.levelNumber <= unlockedSpan ? 'unlocked' : 'locked',
      qualificationRequirement: def.req,
      members: []
    }));
}

// ------------------------------------------------------------
// Per-user 20-level (compressed, relative) matrix
// ------------------------------------------------------------
export function computeUserNetwork(
  root: EngineUser,
  users: EngineUser[],
  config: EngineConfig
): NetworkResult {
  const levels = config.levels;
  const maxLevels = config.maxLevels ?? MAX_LEVELS;
  const minCap = config.minActiveCapitalUsdt;
  const isEligible =
    config.isEligible ??
    (minCap !== undefined && minCap > 0
      ? (u: EngineUser) => strictContractIsEligible(u, minCap)
      : defaultIsEligible);
  const override = resolveOverride(root, config.overrides);
  const unlockedSpan = Math.max(0, Math.min(maxLevels, config.unlockedSpanFor(root, override)));
  const rootEligible = !!root && !isVirtualRootRef(root.id) && isEligible(root);

  const buildEmpty = (): NetworkResult => {
    const lv = emptyLevels(levels, rootEligible ? unlockedSpan : 0, maxLevels);
    return {
      levels: lv,
      dashboardCards: lv.map(toDashboardCard),
      totalDownlineCount: 0,
      activeDownlineCount: 0,
      totalProfitUsdt: 0,
      totalCommissionUsdt: 0
    };
  };

  if (!root || !root.id || isVirtualRootRef(root.id)) return buildEmpty();

  const policy = normalizeMatrixPolicy(config.matrixPolicy ?? LEGACY_MATRIX_POLICY);

  // --- Relative-depth traversal (this beneficiary's own window) ---
  // Sponsor basis (legacy): compressed traversal by permanent sponsorId —
  //   `countsAsHop` is false for skipped members (inactive / <$50 capital) so
  //   their downline compresses up by one level for this beneficiary.
  // Placement basis: weighted traversal along the placement path
  //   (placementParentId + placementOffset). Pending-placement members never
  //   appear in any network. Compression, when enabled, skips ineligible nodes.
  const depthMap = new Map<string, number>(); // userId -> relative level (1..20)
  const visited = new Set<string>([root.id]);

  if (policy.basis === 'placement') {
    const queue: { user: EngineUser; level: number; countsAsHop: boolean }[] = [
      { user: root, level: 0, countsAsHop: true }
    ];
    while (queue.length > 0) {
      const node = queue.shift()!;
      for (const child of getPlacementChildrenOf(users, node.user.id)) {
        if (visited.has(child.id)) continue;
        if (!isPlacementActive(child)) continue;
        const edge = policy.compression
          ? (node.countsAsHop ? placementOffsetOf(child) : 0)
          : placementOffsetOf(child);
        const childLevel = node.level + edge;
        if (childLevel > maxLevels) {
          visited.add(child.id);
          continue;
        }
        visited.add(child.id);
        if (childLevel >= 1) depthMap.set(child.id, childLevel);
        queue.push({ user: child, level: childLevel, countsAsHop: isEligible(child) });
      }
    }
  } else {
    const queue: { id: string; level: number; countsAsHop: boolean }[] = [
      { id: root.id, level: 0, countsAsHop: true }
    ];
    while (queue.length > 0) {
      const node = queue.shift()!;
      const childLevel = node.level + (node.countsAsHop ? 1 : 0);
      if (childLevel > maxLevels) continue;
      for (const child of getDirectReferrals(users, node.id)) {
        if (visited.has(child.id)) continue;
        visited.add(child.id);
        depthMap.set(child.id, childLevel);
        queue.push({ id: child.id, level: childLevel, countsAsHop: isEligible(child) });
      }
    }
  }

  let totalDownlineCount = 0;
  let activeDownlineCount = 0;
  let totalProfitCents = 0n;
  let totalCommissionCents = 0n;

  const detailedLevels: StructureLevelDetailed[] = levels
    .filter(def => def.levelNumber <= maxLevels)
    .map(def => {
      const membersAtLevel = users.filter(u => depthMap.get(u.id) === def.levelNumber);
      const activeMembers = membersAtLevel.filter(isEligible);
      const inactiveMembers = membersAtLevel.filter(u => !isEligible(u));
      const isUnlocked = rootEligible && def.levelNumber <= unlockedSpan;

      // Exact BigInt scaled arithmetic: sum exact micro-USDT profits at this level
      // and round ONCE per beneficiary level (single rounding policy).
      const profitMicrosSum = activeMembers.reduce((acc, u) => acc + toMicros(commissionableProfit(u)), 0n);
      const profitCents = divRoundHalfUp(profitMicrosSum, CENTS_TO_MICROS);
      const profitUsdt = centsToNumber(profitCents);

      const rateScaled = toScaledBigInt(def.rate, 2); // e.g. 1.6% -> 160n
      const commissionCents = isUnlocked
        ? divRoundHalfUp(profitMicrosSum * rateScaled, RATE_PERCENT_TO_CENTS_DEN)
        : 0n;
      const commissionUsdt = centsToNumber(commissionCents);

      // Allocate level cents exactly back onto active members (largest-remainder) so
      // sum(members.commissionEarnedUsdt) === level.commissionEarnedUsdt ($0.00 variance).
      const memberAlloc = isUnlocked
        ? allocateCentsExact(
            commissionCents,
            activeMembers.map(m => ({ key: m.id, weight: toMicros(commissionableProfit(m)) }))
          )
        : new Map<string, bigint>();

      totalDownlineCount += membersAtLevel.length;
      activeDownlineCount += activeMembers.length;
      totalProfitCents += profitCents;
      totalCommissionCents += commissionCents;

      const members: LevelMember[] = membersAtLevel.map(u => ({
        id: u.id,
        name: u.fullName,
        username: u.username,
        rank: u.rank,
        sponsorName: u.sponsorName,
        volumeUsdt: u.volumeUsdt || 0,
        commissionEarnedUsdt:
          isUnlocked && isEligible(u) ? centsToNumber(memberAlloc.get(u.id) ?? 0n) : 0,
        status: isEligible(u) ? 'active' : 'inactive',
        joinedAt: u.registrationDate || ''
      }));

      return {
        letter: def.letter,
        levelNumber: def.levelNumber,
        tierGroup: def.tierGroup,
        users: membersAtLevel.length,
        activeUsers: activeMembers.length,
        inactiveUsers: inactiveMembers.length,
        networkProfitUsdt: profitUsdt,
        commissionRatePercent: def.rate,
        commissionEarnedUsdt: commissionUsdt,
        status: isUnlocked ? 'unlocked' : 'locked',
        qualificationRequirement: def.req,
        members
      };
    });

  return {
    levels: detailedLevels,
    dashboardCards: detailedLevels.map(toDashboardCard),
    totalDownlineCount,
    activeDownlineCount,
    totalProfitUsdt: centsToNumber(totalProfitCents),
    totalCommissionUsdt: centsToNumber(totalCommissionCents)
  };
}

function toDashboardCard(lvl: StructureLevelDetailed): DashboardLevelCard {
  return {
    letter: lvl.letter,
    levelNumber: lvl.levelNumber,
    users: lvl.users,
    activeUsers: lvl.activeUsers,
    networkProfit: lvl.networkProfitUsdt,
    commission: lvl.commissionEarnedUsdt,
    status: lvl.status === 'unlocked' ? 'active' : 'locked'
  };
}

// ------------------------------------------------------------
// System-wide commissions (direct + matrix + leadership pool)
// ------------------------------------------------------------
export interface DirectSource {
  sourceUserId: string;
  baseProfitUsdt: number;
  amountUsdt: number;
}

export interface MatrixAllocationEvent {
  sourceUserId: string;
  sourceProfitUsdt: number;
  compressedLevel: number;
  letter: string;
  ratePercent: number;
  naturalBeneficiaryId: string;
  recipientId: string;
  isRollUp: boolean;
  skippedLockedUplineIds: string[];
  compressedInactiveIds: string[];
  amountUsdt: number;
}

export interface UnallocatedCommissionEvent {
  category: 'direct' | 'matrix' | 'leadership_pool';
  sourceUserId: string;
  sourceProfitUsdt: number;
  compressedLevel: number | null;
  ratePercent: number;
  theoreticalAmountUsdt: number;
  reason:
    | 'ineligible_source'
    | 'non_positive_profit'
    | 'no_sponsor'
    | 'ineligible_sponsor'
    | 'beyond_chain_root'
    | 'no_upline_unlocked_level'
    | 'ineligible_beneficiary'
    | 'no_pool_qualified_members';
  detail: string;
}

export interface UserCommission {
  userId: string;
  eligible: boolean;
  rank: string;
  unlockedSpan: number;
  network: NetworkResult;
  ownMatrixCommissionUsdt: number;
  rollUpCommissionUsdt: number;
  matrixCommissionUsdt: number;
  directCommissionUsdt: number;
  leadershipPoolUsdt: number;
  leadershipPoints: number;
  totalCommissionUsdt: number;
  directSources: DirectSource[];
  rollUpSources: MatrixAllocationEvent[];
}

export interface SystemCommissionResult {
  users: Map<string, UserCommission>;
  totalEligibleProfitUsdt: number;
  totalOwnMatrixUsdt: number;
  totalRollUpMatrixUsdt: number;
  totalMatrixUsdt: number;
  totalDirectUsdt: number;
  totalLeadershipPoolUsdt: number;
  totalMarketingPayoutUsdt: number;
  marketingCapUsdt: number;
  marketingPercent: number;
  leadershipPoolReservedUsdt: number;
  unallocatedDirectUsdt: number;
  unallocatedMatrixUsdt: number;
  unallocatedPoolUsdt: number;
  matrixEvents: MatrixAllocationEvent[];
  unallocatedEvents: UnallocatedCommissionEvent[];
  capApplied: boolean;
}

/**
 * Distributes `total` across weighted items so the returned amounts sum
 * EXACTLY to `total` (to the cent) — the remainder is handed to the largest
 * fractional parts. Used for the leadership pool.
 */
export function allocateByWeight<T>(
  total: number,
  items: Array<{ key: T; weight: number }>
): Map<T, number> {
  const out = new Map<T, number>();
  const totalCents = BigInt(Math.max(0, toCentsExact(total)));
  const scaledItems = items.map(i => ({
    key: i.key,
    weight: toScaledBigInt(Math.max(0, Number(i.weight) || 0), 4)
  }));
  const allocCents = allocateCentsExact(totalCents, scaledItems);
  for (const [k, c] of allocCents) {
    out.set(k, centsToNumber(c));
  }
  return out;
}

export function computeSystemCommissions(
  users: EngineUser[],
  config: EngineConfig
): SystemCommissionResult {
  const minCap = config.minActiveCapitalUsdt;
  const isEligible: (u: EngineUser) => boolean =
    config.isEligible ??
    (minCap !== undefined && minCap > 0
      ? (u: EngineUser) => strictContractIsEligible(u, minCap)
      : defaultIsEligible);

  const directPercent = config.directPercent ?? DIRECT_REFERRAL_BONUS_PERCENT;
  const poolPercent = config.leadershipPoolPercent ?? LEADERSHIP_POOL_BONUS_PERCENT;
  const totalFeePercent = config.totalFeePercent ?? TOTAL_PERFORMANCE_FEE_PERCENT;
  const maxLevels = config.maxLevels ?? MAX_LEVELS;
  const leadershipPointsFor =
    config.leadershipPointsFor ?? ((u: EngineUser, o?: string) => leadershipPointsForRank(u.rank, o));

  const effectiveConfig: EngineConfig = { ...config, isEligible };

  // Filter out any accidental virtual-root rows so virtual sentinels never become beneficiaries.
  const realUsers = users.filter(u => u && u.id && !isVirtualRootRef(u.id));

  const byId = new Map<string, UserCommission>();
  const userMap = new Map<string, EngineUser>();
  for (const u of realUsers) userMap.set(u.id.toLowerCase().trim(), u);

  const resolveSponsor = (ref?: string): EngineUser | undefined => {
    if (!ref || isVirtualRootRef(ref)) return undefined;
    const raw = ref.toLowerCase().trim();
    const directHit = userMap.get(raw);
    if (directHit) return directHit;
    const clean = cleanKey(raw);
    if (clean.length > 3) {
      return realUsers.find(
        x =>
          cleanKey(x.id) === clean ||
          (x.email || '').toLowerCase().trim() === raw ||
          (x.username || '').toLowerCase().trim() === raw
      );
    }
    return undefined;
  };

  const directRateScaled = toScaledBigInt(directPercent, 2);

  // Initialize user commission records
  for (const u of realUsers) {
    // The apex head ("TGEX Head") is the platform administrator on top of the
    // chain: it must NEVER receive commission. Seed a permanently-zeroed record
    // so every consumer (server ledger writer, browser cache, admin UI) sees 0.
    if (isApexHeadRef(u.id)) {
      byId.set(u.id, {
        userId: u.id,
        eligible: false,
        rank: u.rank,
        unlockedSpan: 0,
        network: {
          levels: [],
          dashboardCards: [],
          totalDownlineCount: 0,
          activeDownlineCount: 0,
          totalProfitUsdt: 0,
          totalCommissionUsdt: 0
        },
        ownMatrixCommissionUsdt: 0,
        rollUpCommissionUsdt: 0,
        matrixCommissionUsdt: 0,
        directCommissionUsdt: 0,
        leadershipPoolUsdt: 0,
        leadershipPoints: 0,
        totalCommissionUsdt: 0,
        directSources: [],
        rollUpSources: []
      });
      continue;
    }
    const override = resolveOverride(u, config.overrides);
    const unlockedSpan = Math.max(0, Math.min(maxLevels, config.unlockedSpanFor(u, override)));
    const eligible = isEligible(u);
    const network = computeUserNetwork(u, realUsers, effectiveConfig);

    // --- Direct referral commission (independent of the matrix) ---
    const directSources: DirectSource[] = [];
    let directCents = 0n;
    if (eligible) {
      for (const d of getDirectReferrals(realUsers, u.id)) {
        if (!isEligible(d)) continue;
        const base = commissionableProfit(d);
        const amtCents = divRoundHalfUp(toMicros(base) * directRateScaled, RATE_PERCENT_TO_CENTS_DEN);
        if (amtCents > 0n) {
          const amt = centsToNumber(amtCents);
          directSources.push({ sourceUserId: d.id, baseProfitUsdt: base, amountUsdt: amt });
          directCents += amtCents;
        }
      }
    }

    byId.set(u.id, {
      userId: u.id,
      eligible,
      rank: u.rank,
      unlockedSpan,
      network: {
        ...network,
        totalCommissionUsdt: 0,
        levels: network.levels.map(l => ({ ...l, commissionEarnedUsdt: 0 }))
      },
      ownMatrixCommissionUsdt: 0,
      rollUpCommissionUsdt: 0,
      matrixCommissionUsdt: 0,
      directCommissionUsdt: centsToNumber(directCents),
      leadershipPoolUsdt: 0,
      leadershipPoints: 0,
      totalCommissionUsdt: centsToNumber(directCents),
      directSources,
      rollUpSources: []
    });
  }

  const matrixEvents: MatrixAllocationEvent[] = [];
  const unallocatedEvents: UnallocatedCommissionEvent[] = [];
  let unallocatedDirectCents = 0n;
  let unallocatedMatrixCents = 0n;

  // Track skipped direct commissions (e.g. no sponsor in DB or ineligible sponsor)
  for (const s of realUsers) {
    const p = commissionableProfit(s);
    if (p <= 0) continue;
    const pMicros = toMicros(p);
    const theoreticalDirectCents = divRoundHalfUp(pMicros * directRateScaled, RATE_PERCENT_TO_CENTS_DEN);
    const theoreticalDirect = centsToNumber(theoreticalDirectCents);
    if (!isEligible(s)) {
      unallocatedDirectCents += theoreticalDirectCents;
      unallocatedEvents.push({
        category: 'direct',
        sourceUserId: s.id,
        sourceProfitUsdt: p,
        compressedLevel: null,
        ratePercent: directPercent,
        theoreticalAmountUsdt: theoreticalDirect,
        reason: 'ineligible_source',
        detail: `User ${s.id} is ineligible (status=${s.accountStatus}, cap=${effectiveCapitalUsdt(s)})`
      });
      continue;
    }
    const sponsor = resolveSponsor(s.sponsorId);
    if (!sponsor) {
      unallocatedDirectCents += theoreticalDirectCents;
      unallocatedEvents.push({
        category: 'direct',
        sourceUserId: s.id,
        sourceProfitUsdt: p,
        compressedLevel: null,
        ratePercent: directPercent,
        theoreticalAmountUsdt: theoreticalDirect,
        reason: 'no_sponsor',
        detail: `Sponsor "${s.sponsorId || 'NONE'}" is apex/not present in evaluated user set`
      });
    } else if (!isEligible(sponsor)) {
      unallocatedDirectCents += theoreticalDirectCents;
      unallocatedEvents.push({
        category: 'direct',
        sourceUserId: s.id,
        sourceProfitUsdt: p,
        compressedLevel: null,
        ratePercent: directPercent,
        theoreticalAmountUsdt: theoreticalDirect,
        reason: 'ineligible_sponsor',
        detail: `Sponsor ${sponsor.id} is ineligible (status=${sponsor.accountStatus}, cap=${effectiveCapitalUsdt(sponsor)})`
      });
    }
  }

  // --- Articles 12 & 17: Compressed Sponsor-Chain Traversal + Roll-up Engine ---
  // Single rounding policy: accumulate exact unrounded numerators per
  // (recipientId, compressedLevel, isRollUp) bucket, round ONCE per bucket
  // (so own-matrix at level d matches `computeUserNetwork(recipient).levels[d]`
  // to $0.00), then allocate bucket cents back onto individual `matrixEvents`
  // via largest-remainder so `sum(matrixEvents)` === `user.matrixCommissionUsdt`.
  interface PendingMatrixBucket {
    recipientId: string;
    compressedLevel: number;
    isRollUp: boolean;
    rateScaled: bigint;
    exactNumerSum: bigint;
    events: Array<{ event: MatrixAllocationEvent; weight: bigint }>;
  }
  const buckets = new Map<string, PendingMatrixBucket>();

  // --- Matrix traversal under the explicit MatrixPolicy ---
  // Sponsor basis (legacy): compressed sponsor chain + roll-up (unchanged).
  // Placement basis: weighted placement ancestry (placementParentId +
  // placementOffset). Each beneficiary's 20-level window is evaluated
  // independently: for source S and placement ancestor U the local level is
  //   L = placementDepth(S) - placementDepth(U)
  // and U is paid from level L's rate only when 1 <= L <= maxLevels and
  // L <= unlockedSpan(U) (unless roll-up is explicitly enabled).
  const policy = normalizeMatrixPolicy(config.matrixPolicy ?? LEGACY_MATRIX_POLICY);

  const resolvePlacementParentUser = (ref?: string): EngineUser | undefined => {
    if (!ref || isVirtualRootRef(ref)) return undefined;
    const raw = ref.toLowerCase().trim();
    const directHit = userMap.get(raw);
    if (directHit) return directHit;
    const clean = cleanKey(raw);
    if (clean.length > 3) {
      return realUsers.find(x => cleanKey(x.id) === clean);
    }
    return undefined;
  };

  for (const sourceUser of realUsers) {
    const p = commissionableProfit(sourceUser);
    if (p <= 0 || !isEligible(sourceUser)) continue;
    const pMicros = toMicros(p);

    // `searchList` = ancestors ordered nearest-first (candidates for roll-up).
    // `naturalByLevel` = the natural beneficiary for each level index (1..maxLevels).
    let searchList: EngineUser[] = [];
    let naturalByLevel = new Map<number, { user: EngineUser; pos: number }>();
    let farthestLevel = 0;
    const compressedInactiveByDepth = new Map<number, string[]>();

    if (policy.basis === 'placement') {
      // Weighted placement chain (nearest-first). Stops at virtual roots,
      // missing parents, cycles, or once beyond the window.
      const chain: Array<{ user: EngineUser; level: number }> = [];
      {
        let cur: EngineUser | undefined = sourceUser;
        let dist = 0;
        let eligibleCount = 0;
        const seen = new Set<string>([sourceUser.id.toLowerCase().trim()]);
        let guard = 0;
        while (cur && guard < realUsers.length + 4) {
          guard++;
          const parent = resolvePlacementParentUser(cur.placementParentId);
          if (!parent) break;
          const key = parent.id.toLowerCase().trim();
          if (seen.has(key)) break;
          seen.add(key);
          dist += placementOffsetOf(cur);
          if (dist > maxLevels && !policy.compression) break;
          chain.push({ user: parent, level: dist });
          if (isEligible(parent)) eligibleCount++;
          cur = parent;
          if (policy.compression && eligibleCount >= maxLevels) break;
        }
      }

      if (policy.compression) {
        // Compressed levels: only eligible ancestors occupy a level; skipped
        // (ineligible) ancestors are transparent and recorded per level.
        let skipped: string[] = [];
        for (const entry of chain) {
          if (isEligible(entry.user)) {
            const level = searchList.length + 1;
            if (level > maxLevels) break;
            searchList.push(entry.user);
            naturalByLevel.set(level, { user: entry.user, pos: searchList.length - 1 });
            if (skipped.length > 0) {
              compressedInactiveByDepth.set(level, skipped);
              skipped = [];
            }
          } else {
            skipped.push(entry.user.id);
          }
        }
        farthestLevel = searchList.length;
      } else {
        // Structural levels: every placed ancestor sits at its weighted distance.
        // Ineligible ancestors keep their structural seat (they are NOT compressed).
        for (const entry of chain) {
          if (entry.level > maxLevels) break;
          searchList.push(entry.user);
          naturalByLevel.set(entry.level, { user: entry.user, pos: searchList.length - 1 });
        }
        farthestLevel = chain.length ? Math.min(maxLevels, chain[chain.length - 1].level) : 0;
      }
    } else {
      // Legacy sponsor chain (compressed) — identical to the previous engine.
      const compressedAncestors: EngineUser[] = [];
      const visited = new Set<string>([sourceUser.id.toLowerCase().trim()]);
      let cursor = resolveSponsor(sourceUser.sponsorId);
      let skippedBuffer: string[] = [];

      while (cursor) {
        const key = cursor.id.toLowerCase().trim();
        if (visited.has(key)) break;
        visited.add(key);

        if (isEligible(cursor)) {
          const depth = compressedAncestors.length + 1;
          compressedAncestors.push(cursor);
          if (skippedBuffer.length > 0) {
            compressedInactiveByDepth.set(depth, skippedBuffer);
            skippedBuffer = [];
          }
        } else {
          skippedBuffer.push(cursor.id);
        }

        cursor = resolveSponsor(cursor.sponsorId);
      }
      searchList = compressedAncestors;
      compressedAncestors.forEach((u, idx) => naturalByLevel.set(idx + 1, { user: u, pos: idx }));
      farthestLevel = compressedAncestors.length;
    }

    for (let d = 1; d <= maxLevels; d++) {
      const levelDef = config.levels.find(l => l.levelNumber === d);
      if (!levelDef) continue;
      const rateScaled = toScaledBigInt(levelDef.rate, 2);
      const exactNumer = pMicros * rateScaled;
      if (exactNumer <= 0n) continue;
      const approxSourceCents = divRoundHalfUp(exactNumer, RATE_PERCENT_TO_CENTS_DEN);

      const natural = naturalByLevel.get(d);
      if (!natural) {
        // Weighted structural gaps (no ancestor sits exactly at this level) are
        // simply empty seats — only levels beyond the farthest ancestor are
        // reported as unallocated.
        if (d > farthestLevel) {
          unallocatedMatrixCents += approxSourceCents;
          unallocatedEvents.push({
            category: 'matrix',
            sourceUserId: sourceUser.id,
            sourceProfitUsdt: p,
            compressedLevel: d,
            ratePercent: levelDef.rate,
            theoreticalAmountUsdt: centsToNumber(approxSourceCents),
            reason: 'beyond_chain_root',
            detail: `Only ${farthestLevel} ${policy.basis === 'placement' ? 'placement' : 'eligible sponsor-chain'} levels above ${sourceUser.id}; no upline exists at L${d}`
          });
        }
        continue;
      }
      const naturalBeneficiary = natural.user;

      const skippedLockedUplineIds: string[] = [];
      let recipient: EngineUser | undefined;

      const isUsableRecipient = (candidate: EngineUser): boolean => {
        if (isApexHeadRef(candidate.id)) return false;
        if (!isEligible(candidate)) return false;
        const candOverride = resolveOverride(candidate, config.overrides);
        const candUnlocked = Math.max(0, Math.min(maxLevels, config.unlockedSpanFor(candidate, candOverride)));
        return candUnlocked >= d;
      };

      if (isUsableRecipient(naturalBeneficiary)) {
        recipient = naturalBeneficiary;
      } else {
        skippedLockedUplineIds.push(naturalBeneficiary.id);
        // Roll-up is opt-in. When disabled (new default) an ineligible / locked
        // natural beneficiary simply yields no payout for this level.
        if (policy.rollUp) {
          for (let idx = natural.pos + 1; idx < searchList.length; idx++) {
            const candidate = searchList[idx];
            if (isUsableRecipient(candidate)) {
              recipient = candidate;
              break;
            }
            skippedLockedUplineIds.push(candidate.id);
          }
        }
      }

      if (!recipient) {
        unallocatedMatrixCents += approxSourceCents;
        const naturalEligible = isEligible(naturalBeneficiary) && !isApexHeadRef(naturalBeneficiary.id);
        unallocatedEvents.push({
          category: 'matrix',
          sourceUserId: sourceUser.id,
          sourceProfitUsdt: p,
          compressedLevel: d,
          ratePercent: levelDef.rate,
          theoreticalAmountUsdt: centsToNumber(approxSourceCents),
          reason: naturalEligible ? 'no_upline_unlocked_level' : 'ineligible_beneficiary',
          detail: naturalEligible
            ? `No active upline in [${naturalBeneficiary.id} -> root] unlocked L${d} (checked: ${skippedLockedUplineIds.join(' -> ')})`
            : `Natural beneficiary ${naturalBeneficiary.id} at L${d} is not an eligible recipient (status=${naturalBeneficiary.accountStatus}, placement=${naturalBeneficiary.placementStatus || 'ACTIVE'}, cap=${effectiveCapitalUsdt(naturalBeneficiary)})`
        });
        continue;
      }

      const isRollUp = recipient.id !== naturalBeneficiary.id;
      const event: MatrixAllocationEvent = {
        sourceUserId: sourceUser.id,
        sourceProfitUsdt: p,
        compressedLevel: d,
        letter: levelDef.letter,
        ratePercent: levelDef.rate,
        naturalBeneficiaryId: naturalBeneficiary.id,
        recipientId: recipient.id,
        isRollUp,
        skippedLockedUplineIds,
        compressedInactiveIds: compressedInactiveByDepth.get(d) || [],
        amountUsdt: 0
      };
      matrixEvents.push(event);

      const bKey = `${recipient.id}::${d}::${isRollUp ? 'R' : 'O'}`;
      let bucket = buckets.get(bKey);
      if (!bucket) {
        bucket = {
          recipientId: recipient.id,
          compressedLevel: d,
          isRollUp,
          rateScaled,
          exactNumerSum: 0n,
          events: []
        };
        buckets.set(bKey, bucket);
      }
      bucket.exactNumerSum += exactNumer;
      bucket.events.push({ event, weight: exactNumer });
    }
  }

  // Finalize each (recipient, level, own|rollup) bucket with single-point half-up rounding
  // and largest-remainder distribution back onto `matrixEvents`.
  const userOwnCents = new Map<string, bigint>();
  const userRollCents = new Map<string, bigint>();
  const userLevelCents = new Map<string, Map<number, bigint>>();

  for (const bucket of buckets.values()) {
    const bucketCents = divRoundHalfUp(bucket.exactNumerSum, RATE_PERCENT_TO_CENTS_DEN);
    const alloc = allocateCentsExact(
      bucketCents,
      bucket.events.map((e, idx) => ({ key: idx, weight: e.weight }))
    );
    const recComm = byId.get(bucket.recipientId);
    for (let i = 0; i < bucket.events.length; i++) {
      const ev = bucket.events[i].event;
      ev.amountUsdt = centsToNumber(alloc.get(i) ?? 0n);
      if (recComm && bucket.isRollUp) {
        recComm.rollUpSources.push(ev);
      }
    }

    if (bucket.isRollUp) {
      userRollCents.set(bucket.recipientId, (userRollCents.get(bucket.recipientId) ?? 0n) + bucketCents);
    } else {
      userOwnCents.set(bucket.recipientId, (userOwnCents.get(bucket.recipientId) ?? 0n) + bucketCents);
    }
    let lvMap = userLevelCents.get(bucket.recipientId);
    if (!lvMap) {
      lvMap = new Map<number, bigint>();
      userLevelCents.set(bucket.recipientId, lvMap);
    }
    lvMap.set(bucket.compressedLevel, (lvMap.get(bucket.compressedLevel) ?? 0n) + bucketCents);
  }

  for (const [uid, recComm] of byId) {
    const ownC = userOwnCents.get(uid) ?? 0n;
    const rollC = userRollCents.get(uid) ?? 0n;
    const matrixC = ownC + rollC;
    const directC = BigInt(toCentsExact(recComm.directCommissionUsdt));
    recComm.ownMatrixCommissionUsdt = centsToNumber(ownC);
    recComm.rollUpCommissionUsdt = centsToNumber(rollC);
    recComm.matrixCommissionUsdt = centsToNumber(matrixC);
    recComm.totalCommissionUsdt = centsToNumber(directC + matrixC);
    recComm.network.totalCommissionUsdt = centsToNumber(matrixC);

    const lvMap = userLevelCents.get(uid);
    if (lvMap) {
      for (const lvl of recComm.network.levels) {
        const c = lvMap.get(lvl.levelNumber) ?? 0n;
        lvl.commissionEarnedUsdt = centsToNumber(c);
      }
    }
  }

  // --- Leadership & performance pool (3% of eligible realised profit) ---
  const totalEligibleProfitMicros = realUsers.reduce(
    (acc, u) => acc + (isEligible(u) ? toMicros(commissionableProfit(u)) : 0n),
    0n
  );
  const totalEligibleProfitCents = divRoundHalfUp(totalEligibleProfitMicros, CENTS_TO_MICROS);
  const totalEligibleProfitUsdt = centsToNumber(totalEligibleProfitCents);
  const poolRateScaled = toScaledBigInt(poolPercent, 2);
  const leadershipPoolReservedCents = divRoundHalfUp(
    totalEligibleProfitMicros * poolRateScaled,
    RATE_PERCENT_TO_CENTS_DEN
  );
  const leadershipPoolReservedUsdt = centsToNumber(leadershipPoolReservedCents);

  const qualified = realUsers
    .filter(u => isEligible(u) && !isApexHeadRef(u.id))
    .map(u => ({ id: u.id, weight: leadershipPointsFor(u, resolveOverride(u, config.overrides)) }))
    .filter(x => x.weight > 0);

  const sharesCents = allocateCentsExact(
    leadershipPoolReservedCents,
    qualified.map(q => ({ key: q.id, weight: BigInt(q.weight) }))
  );
  for (const [userId, amtCents] of sharesCents) {
    const c = byId.get(userId);
    if (!c) continue;
    c.leadershipPoints = qualified.find(q => q.id === userId)?.weight ?? 0;
    c.leadershipPoolUsdt = centsToNumber(amtCents);
    const totalC =
      BigInt(toCentsExact(c.directCommissionUsdt)) +
      BigInt(toCentsExact(c.matrixCommissionUsdt)) +
      amtCents;
    c.totalCommissionUsdt = centsToNumber(totalC);
  }

  let unallocatedPoolCents = 0n;
  if (qualified.length === 0 && leadershipPoolReservedCents > 0n) {
    unallocatedPoolCents = leadershipPoolReservedCents;
    unallocatedEvents.push({
      category: 'leadership_pool',
      sourceUserId: 'SYSTEM_POOL',
      sourceProfitUsdt: totalEligibleProfitUsdt,
      compressedLevel: null,
      ratePercent: poolPercent,
      theoreticalAmountUsdt: leadershipPoolReservedUsdt,
      reason: 'no_pool_qualified_members',
      detail: 'No active eligible members hold rank Manager+ (leadership points > 0)'
    });
  }

  // --- Totals + 20% cap verification (exact integer cents) ---
  let totalOwnMatrixCents = 0n;
  let totalRollUpMatrixCents = 0n;
  let totalMatrixCents = 0n;
  let totalDirectCents = 0n;
  let totalLeadershipPoolCents = 0n;
  for (const c of byId.values()) {
    totalOwnMatrixCents += BigInt(toCentsExact(c.ownMatrixCommissionUsdt));
    totalRollUpMatrixCents += BigInt(toCentsExact(c.rollUpCommissionUsdt));
    totalMatrixCents += BigInt(toCentsExact(c.matrixCommissionUsdt));
    totalDirectCents += BigInt(toCentsExact(c.directCommissionUsdt));
    totalLeadershipPoolCents += BigInt(toCentsExact(c.leadershipPoolUsdt));
  }
  let totalMarketingPayoutCents = totalMatrixCents + totalDirectCents + totalLeadershipPoolCents;

  const totalFeeRateScaled = toScaledBigInt(totalFeePercent, 2);
  const marketingCapCents = divRoundHalfUp(
    totalEligibleProfitMicros * totalFeeRateScaled,
    RATE_PERCENT_TO_CENTS_DEN
  );
  const marketingCapUsdt = centsToNumber(marketingCapCents);
  let capApplied = false;

  // Defensive hard cap: the ledger must never exceed the contractual 20% budget.
  if (totalMarketingPayoutCents > marketingCapCents + 1n && totalMarketingPayoutCents > 0n) {
    capApplied = true;
    const factor = Number(marketingCapCents) / Number(totalMarketingPayoutCents);
    let om = 0n;
    let rm = 0n;
    let m = 0n;
    let d = 0n;
    let p = 0n;
    for (const c of byId.values()) {
      const ownC = BigInt(toCentsExact(c.ownMatrixCommissionUsdt * factor));
      const rollC = BigInt(toCentsExact(c.rollUpCommissionUsdt * factor));
      const matC = ownC + rollC;
      const dirC = BigInt(toCentsExact(c.directCommissionUsdt * factor));
      const poolC = BigInt(toCentsExact(c.leadershipPoolUsdt * factor));

      c.ownMatrixCommissionUsdt = centsToNumber(ownC);
      c.rollUpCommissionUsdt = centsToNumber(rollC);
      c.matrixCommissionUsdt = centsToNumber(matC);
      c.directCommissionUsdt = centsToNumber(dirC);
      c.leadershipPoolUsdt = centsToNumber(poolC);
      c.totalCommissionUsdt = centsToNumber(matC + dirC + poolC);

      for (const lvl of c.network.levels) {
        lvl.commissionEarnedUsdt = round2(lvl.commissionEarnedUsdt * factor);
        for (const mem of lvl.members) mem.commissionEarnedUsdt = round2(mem.commissionEarnedUsdt * factor);
      }
      c.network.totalCommissionUsdt = centsToNumber(matC);

      om += ownC;
      rm += rollC;
      m += matC;
      d += dirC;
      p += poolC;
    }
    totalOwnMatrixCents = om;
    totalRollUpMatrixCents = rm;
    totalMatrixCents = m;
    totalDirectCents = d;
    totalLeadershipPoolCents = p;
    totalMarketingPayoutCents = m + d + p;
  }

  const totalMarketingPayoutUsdt = centsToNumber(totalMarketingPayoutCents);
  const marketingPercent =
    totalEligibleProfitUsdt > 0 ? Math.round((totalMarketingPayoutUsdt / totalEligibleProfitUsdt) * 10000) / 100 : 0;

  return {
    users: byId,
    totalEligibleProfitUsdt,
    totalOwnMatrixUsdt: centsToNumber(totalOwnMatrixCents),
    totalRollUpMatrixUsdt: centsToNumber(totalRollUpMatrixCents),
    totalMatrixUsdt: centsToNumber(totalMatrixCents),
    totalDirectUsdt: centsToNumber(totalDirectCents),
    totalLeadershipPoolUsdt: centsToNumber(totalLeadershipPoolCents),
    totalMarketingPayoutUsdt,
    marketingCapUsdt,
    marketingPercent,
    leadershipPoolReservedUsdt,
    unallocatedDirectUsdt: centsToNumber(unallocatedDirectCents),
    unallocatedMatrixUsdt: centsToNumber(unallocatedMatrixCents),
    unallocatedPoolUsdt: centsToNumber(unallocatedPoolCents),
    matrixEvents,
    unallocatedEvents,
    capApplied
  };
}
