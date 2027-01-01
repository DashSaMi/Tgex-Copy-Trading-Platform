// ============================================================
// Server-side DB row types.
// The API returns users in the SAME camelCase shape the frontend
// already uses (DbUserEntity), so no UI component has to change.
// ============================================================

export type KycStatus = 'not_submitted' | 'pending' | 'approved' | 'rejected';
export type AccountStatus = 'active' | 'suspended' | 'pending';
export type AccountMode = 'live' | 'test';
export type PlacementSide = 'left' | 'center' | 'right';

export interface DbUser {
  id: string;
  fullName: string;
  username: string;
  email: string;
  phone: string;
  country: string;
  role: 'user' | 'leader' | 'admin';
  isVerified: boolean;
  referralCode?: string;
  sponsorId: string;
  sponsorName: string;
  placementParentId: string;
  placementName: string;
  placementSide: PlacementSide;
  /** Positioning lifecycle: PENDING_PLACEMENT (awaiting sponsor's seat choice) | ACTIVE. */
  placementStatus?: 'PENDING_PLACEMENT' | 'ACTIVE';
  /** Weighted edge length to placementParentId (>= 1, default 1). */
  placementOffset?: number;
  /** Canonical numeric global depth from the apex root (null while pending). */
  placementDepth?: number | null;
  placedBy?: string;
  placedAt?: string;
  rank: string;
  level: string;
  levelLetter?: string;
  levelNumber: number;
  /**
   * Global Position: the member's absolute seat in the WHOLE TGEX Hybrid System
   * (A -> Z, no 20-layer cap). Independent of Local Network Level (the relative
   * 1..20 depth inside a member's own downline that drives commission).
   */
  globalPosition?: string;
  kycStatus: KycStatus;
  kycRejectionReason?: string;
  accountStatus: AccountStatus;
  accountMode: AccountMode;
  activeCapitalUsdt?: number;
  volumeUsdt: number;
  profitUsdt: number;
  totalEarningsUsdt: number;
  currentMonthEarningsUsdt: number;
  tokenBalance?: number;
  walletAddress?: string;
  twoFactorEnabled: boolean;
  callexDepositsUsdt?: number;
  callexCopyProfitUsdt?: number;
  callexTotalBalanceUsdt?: number;
  callexSyncedAt?: string;
  callexRegistered?: boolean;
  callexCumulativeProfitUsdt?: number;
  callexWeekProfitUsdt?: number;
  callexPrevCumulativeUsdt?: number;
  callexLastPeriodKey?: string | null;
  /** ISO-week key (YYYY-Www) of the last WEEKLY Callex sync ("سود هفته"). */
  callexWeekKey?: string | null;
  /** This week's Callex profit delta (cumulative now − cumulative at last weekly sync). */
  callexWeeklyProfitUsdt?: number;
  /** Cumulative weekly Callex profit (week 1 + week 2 + ...), admin-sync only. */
  callexWeeklyTotalProfitUsdt?: number;
  /** Callex sync boundary classification: 'ok' | 'initial' | 'carryover' | 'gap_review'. */
  callexSyncStatus?: string | null;
  /** Cumulative delta held out of the period on a 'gap_review' boundary (admin review). */
  callexPendingReviewProfitUsdt?: number;
  registrationDate: string;
  lastLogin: string;
}

export interface CommissionLevelRow {
  levelNumber: number;
  letter: string;
  rate: number;
  tierGroup: string;
  req: string;
}

export interface RankRow {
  id: string;
  name: string;
  farsiName: string;
  tierOrder: number;
  unlockedLevels: number;
  commissionMultiplier: number;
  leadershipPoolPercent: number;
  badge?: string;
  badgeBg?: string;
  description?: string;
  requiredCapital?: number;
  requiredDirectActive?: number;
  requiredLegRankId?: string | null;
  requiredLegCount?: number;
  requiresApproval?: boolean;
  requiredTeamAum?: number;
  maxLegVolumePercent?: number;
  requiredLegRankName?: string;
  requiredLegRankOrder?: number;
  unlockedMatrixLevels?: string;
  leadershipPoolPoints?: number;
}

export interface WithdrawalRow {
  id: string;
  userId: string;
  userFullName: string;
  username: string;
  userEmail: string;
  walletAddress: string;
  walletLink?: string;
  networkType: string;
  amountUsdt: number;
  submittedAtPersian: string;
  submittedAtIso: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  reviewedByAdminEmail?: string;
  reviewedAtPersian?: string;
  txHash?: string;
  hiddenByAdmin?: boolean;
  hiddenAtIso?: string;
}

export interface LevelMember {
  id: string;
  name: string;
  username: string;
  rank: string;
  sponsorName: string;
  volumeUsdt: number;
  commissionEarnedUsdt: number;
  status: 'active' | 'inactive';
  joinedAt: string;
}

export interface StructureLevelDetailed {
  letter: string;
  levelNumber: number;
  tierGroup: string;
  users: number;
  activeUsers: number;
  inactiveUsers: number;
  networkProfitUsdt: number;
  commissionRatePercent: number;
  commissionEarnedUsdt: number;
  status: 'unlocked' | 'locked';
  qualificationRequirement: string;
  members: LevelMember[];
}

export interface DashboardLevelCard {
  letter: string;
  levelNumber: number;
  users: number;
  activeUsers: number;
  networkProfit: number;
  commission: number;
  status: 'active' | 'locked';
}

export interface Relative20LevelsResult {
  levels: StructureLevelDetailed[];
  dashboardCards: DashboardLevelCard[];
  totalDownlineCount: number;
  activeDownlineCount: number;
  totalProfitUsdt: number;
  totalCommissionUsdt: number;
}

export interface CommissionLedgerEntry {
  id?: number;
  beneficiaryId: string;
  sourceUserId: string;
  sourceType: 'direct_referral' | 'level_commission' | 'leadership_pool' | 'copy_trading_performance' | 'fast_start_bonus';
  levelLetter?: string | null;
  levelNumber?: number | null;
  baseProfitUsdt: number;
  ratePercent: number;
  amountUsdt: number;
  periodKey?: string | null;
  status?: 'pending' | 'paid' | 'processing' | 'cancelled';
  txHash?: string | null;
  createdAt?: string;
}

/**
 * آموزش‌ها (Education center) row.
 * `rankIds` is either `['global']` (visible to every rank) or a list of
 * contractual rank ids (e.g. `['rank_starter','rank_stager']`).
 */
export interface EducationContentRow {
  id: string;
  title: string;
  description: string;
  titleEn: string;
  descriptionEn: string;
  coverImage: string;
  type: 'video' | 'pdf';
  source: 'upload' | 'link';
  url: string;
  rankIds: string[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}
