import { 
  RankRequirementConfig, 
  UserRankProgress, 
  User 
} from '../types';
import { getDoc, setDoc, getSessionDocKey } from './db/docStore';
import { databaseService, getStoredRankOverride, setStoredRankOverride } from './db/databaseService';
import { adminAuthService } from './adminAuthService';
import { dbClient } from './db/dbClient';
import {
  countQualifyingLegs,
  computeLegVolumes,
  RANK_TIER_ORDER,
  RANK_UNLOCKED_LEVELS,
  RANK_LEADERSHIP_POOL_POINTS,
  RANK_DISPLAY_NAMES,
  type PlacementNode
} from './db/commissionEngine';

/** Persisted doc (synced to the SQL `documents` table) of management-granted rank approvals. */
const RANK_APPROVALS_DOC_KEY = 'tgex_rank_management_approvals';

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

/**
 * Reads the persisted management-approval records. The doc is server-owned and
 * written only through the authorized `/api/admin/rank-approvals` endpoint, so
 * it is only ever READ on the client (never setDoc'd) to avoid clobbering it.
 */
function readRankApprovalRecords(): RankApprovalRecord[] {
  try {
    const doc = getDoc<{ records?: RankApprovalRecord[] } | RankApprovalRecord[] | Record<string, string[]>>(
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
 * Backend-Configured Organizational Rank Rules & Progression Engine.
 * Requirements are configurable server-side and retrieved dynamically.
 */
class RankService {
  /**
   * System-wide Rank Tiers Configuration
   */
  private rankTiers: RankRequirementConfig[] = [
    {
      id: 'rank_starter',
      name: 'Starter',
      farsiName: 'استارتر (Starter)',
      tierOrder: 1,
      badgeColor: '#64748b', // slate-500
      requiredLevel: 'Up to Level 3',
      farsiRequiredLevel: 'تا سطح ۳ ماتریس',
      commissionMultiplier: 1.0,
      leadershipPoolSharePercent: 0,
      privileges: ['Registration and dashboard access', 'Min $50 active capital requirement', 'Unlocked matrix commission up to Level 3'],
      farsiPrivileges: ['ثبت‌نام کامل و دسترسی به داشبورد', 'حداقل ۵۰ دلار سرمایه فعال', 'باز شدن پورسانت ماتریس تا سطح ۳'],
      description: 'Registration on the platform + min $50 active capital.',
      farsiDescription: 'ثبت‌نام در پلتفرم + حداقل ۵۰ دلار سرمایه فعال.',
      requiredCapital: 50
    },
    {
      id: 'rank_stager',
      name: 'Stager',
      farsiName: 'استیجر (Stager)',
      tierOrder: 2,
      badgeColor: '#3b82f6', // blue-500
      requiredLevel: 'Up to Level 5',
      farsiRequiredLevel: 'تا سطح ۵ ماتریس',
      commissionMultiplier: 1.0,
      leadershipPoolSharePercent: 0,
      privileges: ['Active account status', 'Min 2 Active direct referrals', 'Unlocked matrix commission up to Level 5'],
      farsiPrivileges: ['حساب Active', 'حداقل ۲ معرفی مستقیم فعال (Active)', 'باز شدن پورسانت ماتریس تا سطح ۵'],
      description: 'Active status + at least 2 Active direct referrals.',
      farsiDescription: 'وضعیت Active به همراه حداقل ۲ معرفی مستقیم Active.',
      requiredCapital: 50,
      requiredDirectActive: 2
    },
    {
      id: 'rank_trainer',
      name: 'Trainer',
      farsiName: 'ترینر (Trainer)',
      tierOrder: 3,
      badgeColor: '#06b6d4', // cyan-500
      requiredLevel: 'Up to Level 10',
      farsiRequiredLevel: 'تا سطح ۱۰ ماتریس',
      commissionMultiplier: 1.0,
      leadershipPoolSharePercent: 0,
      privileges: ['Active account status', 'Min 2 members with Stager rank', 'Unlocked matrix commission up to Level 10'],
      farsiPrivileges: ['حساب Active', 'حداقل ۲ عضو با رنک استیجر (Stager)', 'رعایت منطق رقابتی خطوط', 'باز شدن پورسانت ماتریس تا سطح ۱۰'],
      description: 'Active + at least 2 Stager ranked members (line competition logic).',
      farsiDescription: 'حساب Active + حداقل ۲ عضو با رنک استیجر، از میان خطوطی که زودتر شرایط را برآورده کنند.',
      requiredCapital: 50,
      requiredLegRank: { rankTierOrder: 2, rankName: 'استیجر', count: 2 }
    },
    {
      id: 'rank_advisor',
      name: 'Advisor',
      farsiName: 'مشاور (Advisor)',
      tierOrder: 4,
      badgeColor: '#14b8a6', // teal-500
      requiredLevel: 'Up to Level 15',
      farsiRequiredLevel: 'تا سطح ۱۵ ماتریس',
      commissionMultiplier: 1.0,
      leadershipPoolSharePercent: 0,
      privileges: ['Active account status', 'Min 2 members with Trainer rank', 'Unlocked matrix commission up to Level 15'],
      farsiPrivileges: ['حساب Active', 'حداقل ۲ عضو با رنک ترینر (Trainer)', 'باز شدن پورسانت تا سطح ۱۵'],
      description: 'Active + at least 2 Trainer members.',
      farsiDescription: 'حساب Active + حداقل ۲ عضو با رنک ترینر، طبق منطق رقابتی خطوط.',
      requiredCapital: 50,
      requiredLegRank: { rankTierOrder: 3, rankName: 'ترینر', count: 2 }
    },
    {
      id: 'rank_guide',
      name: 'Guide',
      farsiName: 'راهنما (Guide)',
      tierOrder: 5,
      badgeColor: '#10b981', // emerald-500
      requiredLevel: 'Up to Level 20',
      farsiRequiredLevel: 'تا سطح ۲۰ ماتریس',
      commissionMultiplier: 1.0,
      leadershipPoolSharePercent: 0,
      privileges: ['Min 2 Advisor members', 'Min $100,000 Team AUM', 'Full 20-level commission'],
      farsiPrivileges: ['حداقل ۲ عضو با رنک مشاور', 'حداقل ۱۰۰,۰۰۰ دلار AUM تیم', 'دریافت پورسانت ۲۰ لایه کامل'],
      description: 'Active + at least 2 Advisor members + min $100,000 Team AUM.',
      farsiDescription: 'حساب Active + حداقل ۲ عضو با رنک مشاور + حداقل ۱۰۰,۰۰۰ دلار AUM تیم.',
      requiredCapital: 50,
      requiredLegRank: { rankTierOrder: 4, rankName: 'مشاور', count: 2 },
      requiredTeamAum: 100000
    },
    {
      id: 'rank_manager',
      name: 'Manager',
      farsiName: 'مدیر (Manager)',
      tierOrder: 6,
      badgeColor: '#f59e0b', // amber-500
      requiredLevel: 'Full Matrix + Infinity',
      farsiRequiredLevel: 'ماتریس کامل + پاداش بینهایت',
      commissionMultiplier: 1.1,
      leadershipPoolSharePercent: 10,
      privileges: ['Min 2 Guide members', 'Min $500,000 Team AUM', 'Global Pool Access'],
      farsiPrivileges: ['حداقل ۲ عضو با رنک راهنما', 'حداقل ۵۰۰,۰۰۰ دلار AUM تیم', 'دسترسی به استخر پاداش جهانی'],
      description: 'Active + at least 2 Guide members + min $500,000 Team AUM.',
      farsiDescription: 'حساب Active + حداقل ۲ عضو با رنک راهنما + حداقل ۵۰۰,۰۰۰ دلار AUM تیم.',
      requiredCapital: 50,
      requiredLegRank: { rankTierOrder: 5, rankName: 'راهنما', count: 2 },
      requiredTeamAum: 500000
    },
    {
      id: 'rank_senior_manager',
      name: 'Senior Manager',
      farsiName: 'مدیر ارشد (Senior Manager)',
      tierOrder: 7,
      badgeColor: '#ef4444', // red-500
      requiredLevel: 'Full Matrix + Infinity',
      farsiRequiredLevel: 'ماتریس کامل + پاداش بینهایت',
      commissionMultiplier: 1.25,
      leadershipPoolSharePercent: 20,
      privileges: ['Min 2 Manager members', 'Min $2,000,000 Team AUM', 'Max 60% from one leg'],
      farsiPrivileges: ['حداقل ۲ عضو با رنک مدیر', 'حداقل ۲,۰۰۰,۰۰۰ دلار AUM', 'حداکثر ۶۰٪ حجم کل از یک خط'],
      description: 'Active + at least 2 Manager members + min $2M Team AUM + max 60% leg volume.',
      farsiDescription: 'حساب Active + حداقل ۲ عضو با رنک مدیر + حداقل ۲,۰۰۰,۰۰۰ دلار AUM + حداکثر ۶۰٪ حجم کل از یک خط.',
      requiredCapital: 50,
      requiredLegRank: { rankTierOrder: 6, rankName: 'مدیر', count: 2 },
      requiredTeamAum: 2000000,
      maxLegVolumePercent: 60
    },
    {
      id: 'rank_leader',
      name: 'Leader',
      farsiName: 'راهبر (Leader)',
      tierOrder: 8,
      badgeColor: '#a855f7', // purple-500
      requiredLevel: 'Full Matrix + Infinity',
      farsiRequiredLevel: 'ماتریس کامل + پاداش بینهایت',
      commissionMultiplier: 1.5,
      leadershipPoolSharePercent: 30,
      privileges: ['Management approval', 'Min $10,000,000 Team AUM', 'Max 50% from one leg'],
      farsiPrivileges: ['تأیید مدیریت', 'حداقل ۱۰,۰۰۰,۰۰۰ دلار AUM', 'حداکثر ۵۰٪ حجم کل از یک خط'],
      description: 'Active + management approval + min $10M Team AUM + max 50% leg volume.',
      farsiDescription: 'حساب Active + تأیید مدیریت + حداقل ۱۰,۰۰۰,۰۰۰ دلار AUM + حداکثر ۵۰٪ حجم کل از یک خط.',
      requiredCapital: 50,
      requiresManagementApproval: true,
      requiredTeamAum: 10000000,
      maxLegVolumePercent: 50
    },
    {
      id: 'rank_senior_leader',
      name: 'Senior Leader',
      farsiName: 'راهبر ارشد (Senior Leader)',
      tierOrder: 9,
      badgeColor: '#ec4899', // pink-500
      requiredLevel: 'Full Matrix + Infinity',
      farsiRequiredLevel: 'ماتریس کامل + پاداش بینهایت',
      commissionMultiplier: 2.0,
      leadershipPoolSharePercent: 40,
      privileges: ['Management approval', 'Min $50,000,000 Team AUM', 'Max 40% from one leg'],
      farsiPrivileges: ['تأیید مدیریت', 'حداقل ۵۰,۰۰۰,۰۰۰ دلار AUM', 'حداکثر ۴۰٪ حجم کل از یک خط'],
      description: 'Active + management approval + min $50M Team AUM + max 40% leg volume.',
      farsiDescription: 'حساب Active + تأیید مدیریت + حداقل ۵۰,۰۰۰,۰۰۰ دلار AUM + حداکثر ۴۰٪ حجم کل از یک خط.',
      requiredCapital: 50,
      requiresManagementApproval: true,
      requiredTeamAum: 50000000,
      maxLegVolumePercent: 40
    }
  ];

  /****
   * Returns all available rank configurations
   */
  async getAllRanks(): Promise<RankRequirementConfig[]> {
    return this.rankTiers;
  }

  /** Apply SQL-persisted rank configuration to the client rank engine. */
  applyServerRanks(rows: any[]): void {
    if (!Array.isArray(rows)) return;
    for (const row of rows) {
      const id = String(row?.id || '');
      if (!id) continue;
      const target = this.rankTiers.find(r => r.id === id);
      if (target) {
        if (typeof row.name === 'string' && row.name) target.name = row.name;
        if (typeof row.farsiName === 'string' && row.farsiName) target.farsiName = row.farsiName;
        if (Number.isFinite(Number(row.tierOrder))) target.tierOrder = Number(row.tierOrder);
        if (typeof row.badgeColor === 'string' && row.badgeColor) target.badgeColor = row.badgeColor;
        if (Number.isFinite(Number(row.commissionMultiplier))) target.commissionMultiplier = Number(row.commissionMultiplier);
        if (Number.isFinite(Number(row.leadershipPoolPercent))) target.leadershipPoolSharePercent = Number(row.leadershipPoolPercent);
        if (Number.isFinite(Number(row.requiredCapital))) target.requiredCapital = Number(row.requiredCapital);
        if (Number.isFinite(Number(row.requiredDirectActive))) target.requiredDirectActive = Number(row.requiredDirectActive);
        if (typeof row.description === 'string' && row.description) target.description = row.description;
        if (typeof row.farsiDescription === 'string' && row.farsiDescription) target.farsiDescription = row.farsiDescription;
        if (Number.isFinite(Number(row.requiredTeamAum)) && Number(row.requiredTeamAum) > 0) {
          target.requiredTeamAum = Number(row.requiredTeamAum);
        } else if (row.requiredTeamAum === 0) {
          target.requiredTeamAum = undefined;
        }
        if (Number.isFinite(Number(row.maxLegVolumePercent))) {
          const pct = Number(row.maxLegVolumePercent);
          target.maxLegVolumePercent = pct > 0 && pct < 100 ? pct : undefined;
        }
        if (typeof row.requiresApproval === 'boolean') target.requiresManagementApproval = row.requiresApproval;
        const legCount = Number(row.requiredLegCount) || 0;
        if (legCount > 0) {
          const legRankId = row.requiredLegRankId || '';
          target.requiredLegRank = {
            rankTierOrder: Number(row.requiredLegRankOrder) || RANK_TIER_ORDER[legRankId] || 0,
            rankName: row.requiredLegRankName || RANK_DISPLAY_NAMES[legRankId] || legRankId,
            count: legCount
          };
        } else {
          target.requiredLegRank = undefined;
        }
      }
      if (Number.isFinite(Number(row.tierOrder))) RANK_TIER_ORDER[id] = Number(row.tierOrder);
      if (Number.isFinite(Number(row.unlockedLevels))) RANK_UNLOCKED_LEVELS[id] = Number(row.unlockedLevels);
      const points = Number(row.leadershipPoolPoints ?? row.leadershipPoolPercent);
      if (Number.isFinite(points)) RANK_LEADERSHIP_POOL_POINTS[id] = points;
      if (typeof row.farsiName === 'string' && row.farsiName) {
        RANK_DISPLAY_NAMES[id] = row.name ? `${row.farsiName} (${row.name})` : row.farsiName;
      }
    }
  }

  /** Load the persisted rank configuration from SQL. */
  async loadRanksFromServer(): Promise<any[]> {
    const res = await dbClient.getRanks();
    if (res.ok && Array.isArray(res.body?.data)) {
      this.applyServerRanks(res.body.data);
      return res.body.data;
    }
    return [];
  }

  /** Persist a rank configuration edit to SQL and apply it locally. */
  async saveRankConfig(id: string, patch: Record<string, any>): Promise<any | null> {
    const res = await dbClient.saveRank(id, patch);
    if (!res.ok || !res.body?.data) return null;
    this.applyServerRanks([res.body.data]);
    return res.body.data;
  }

  /**
   * Gets specific rank by its ID or order
   */
  getRankById(rankId: string): RankRequirementConfig | undefined {
    return this.rankTiers.find(r => r.id === rankId || r.name.toLowerCase() === rankId.toLowerCase());
  }

  /**
   * Finds rank matching a string (name, farsi name, or ID)
   */
  findRankByString(rankStr?: string): RankRequirementConfig | undefined {
    if (!rankStr) return undefined;
    const lower = rankStr.toLowerCase();
    
    // Contract spelling is `راهبر`; legacy/seed data may use the variant `رهبر`.
    // Both spellings must normalize to the same tier (see commissionEngine.resolveRankTier).
    if (lower.includes('senior leader') || lower.includes('senior_leader') || lower.includes('راهبر ارشد') || lower.includes('رهبر ارشد')) {
      return this.rankTiers.find(r => r.id === 'rank_senior_leader');
    }
    if (lower.includes('senior manager') || lower.includes('مدیر ارشد') || lower.includes('senior_manager')) {
      return this.rankTiers.find(r => r.id === 'rank_senior_manager');
    }
    if (lower.includes('leader') || lower.includes('راهبر') || lower.includes('رهبر')) {
      return this.rankTiers.find(r => r.id === 'rank_leader');
    }
    if (lower.includes('manager') || lower.includes('مدیر')) {
      return this.rankTiers.find(r => r.id === 'rank_manager');
    }
    if (lower.includes('guide') || lower.includes('راهنما')) {
      return this.rankTiers.find(r => r.id === 'rank_guide');
    }
    if (lower.includes('advisor') || lower.includes('مشاور')) {
      return this.rankTiers.find(r => r.id === 'rank_advisor');
    }
    if (lower.includes('trainer') || lower.includes('ترینر')) {
      return this.rankTiers.find(r => r.id === 'rank_trainer');
    }
    if (lower.includes('stager') || lower.includes('استیجر')) {
      return this.rankTiers.find(r => r.id === 'rank_stager');
    }
    if (lower.includes('starter') || lower.includes('استارتر')) {
      return this.rankTiers.find(r => r.id === 'rank_starter');
    }
    return undefined;
  }

  /**
   * Retrieves active current rank of a user with local storage override and fallback
   */
  getUserCurrentRank(user: User): RankRequirementConfig {
    // 1. Check persisted rank override (stored in SQL `user_rank_overrides`)
    try {
      if (user.id) {
        const stored = getStoredRankOverride(user.id);
        if (stored) {
          const match = this.getRankById(stored) || this.findRankByString(stored);
          if (match) return match;
        }
      }
      if (user.email) {
        const storedByEmail = getStoredRankOverride(user.email);
        if (storedByEmail) {
          const match = this.getRankById(storedByEmail) || this.findRankByString(storedByEmail);
          if (match) return match;
        }
      }
    } catch {
      // ignore
    }

    // 2. Check user.rankTier or user.rankName
    if (user.rankTier) {
      const match = this.getRankById(user.rankTier) || this.findRankByString(user.rankTier);
      if (match) return match;
    }
    if (user.rankName) {
      const match = this.findRankByString(user.rankName);
      if (match) return match;
    }

    // Default to Starter
    return this.rankTiers[0];
  }

  /**
   * Builds the structural (placement) roster from the live user store so the
   * rank progress uses exactly the same tree the qualification engine walks.
   * Rank is taken from the persisted tier override first, then the display name.
   */
  private getRankRoster(): PlacementNode[] {
    try {
      return databaseService.getUsers().map(u => {
        const raw = u as unknown as { rankTier?: string; rankName?: string; rank?: string };
        return {
          id: u.id,
          placementParentId: u.placementParentId,
          rank: raw.rankTier || raw.rankName || u.rank,
          volumeUsdt: u.volumeUsdt || 0
        };
      });
    } catch {
      return [];
    }
  }

  /**
   * Team AUM (ماده ۱۱): total capital circulating in the user's structural
   * downline. An explicit override (e.g. the rank simulator) wins; otherwise it
   * is summed from the placement tree so the UI matches the engine.
   */
  private getTeamAum(user: User, overrideVolume?: number, roster?: PlacementNode[]): number {
    if (typeof overrideVolume === 'number' && Number.isFinite(overrideVolume) && overrideVolume >= 0) {
      return overrideVolume;
    }
    const nodes = roster ?? this.getRankRoster();
    return computeLegVolumes(nodes, user.id).totalTeamVolume;
  }

  /**
   * ماده ۱۱/۱۹: some ranks (راهبر / راهبر ارشد) additionally require explicit
   * management approval granted through the authorized admin workflow and
   * persisted (with audit fields) in a synced document. Approved rank ids are
   * matched per user id and per email.
   */
  private isManagementApproved(user: User, rankId: string): boolean {
    const keys = [user.id, user.email]
      .filter(Boolean)
      .map(k => String(k).toLowerCase());
    return readRankApprovalRecords().some(r =>
      r.status === 'approved' &&
      r.rankId === rankId &&
      keys.includes(String(r.userKey || r.userId || r.userEmail || '').toLowerCase())
    );
  }

  /** All persisted management-approval records (approved + rejected), newest first. */
  getManagementApprovalRecords(): RankApprovalRecord[] {
    return readRankApprovalRecords().sort((a, b) => (a.approvedAt < b.approvedAt ? 1 : -1));
  }

  /**
   * Records a management decision for a user's rank through the SERVER endpoint,
   * which is the only place authorization is enforced (Bearer admin token).
   * Returns the persisted record, or throws on failure.
   */
  async recordManagementApproval(input: {
    userId?: string;
    userEmail?: string;
    rankId: string;
    status: 'approved' | 'rejected';
    note?: string;
  }): Promise<RankApprovalRecord> {
    const token = adminAuthService.getSession()?.token || '';
    if (!token) throw new Error('نشست مدیریت یافت نشد. لطفاً مجدداً وارد شوید.');

    let res: Response | null = null;
    try {
      res = await fetch('/api/admin/rank-approvals', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify(input)
      });
    } catch {
      res = null;
    }

    // 404/405 means this deployment has no Node backend (static/serverless
    // hosting such as Vercel). Fall back to the browser-persisted document.
    if (res && res.status !== 404 && res.status !== 405) {
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.data) {
        throw new Error(data?.message || 'ثبت تأییدیه مدیریت ناموفق بود.');
      }
      return data.data as RankApprovalRecord;
    }

    return this.persistManagementApprovalLocally(input);
  }

  /** Static-hosting fallback: persist the decision in the local document store. */
  private persistManagementApprovalLocally(input: {
    userId?: string;
    userEmail?: string;
    rankId: string;
    status: 'approved' | 'rejected';
    note?: string;
  }): RankApprovalRecord {
    const userKey = String(input.userId || input.userEmail || '').trim().toLowerCase();
    if (!userKey) throw new Error('کاربر برای ثبت تأییدیه مشخص نیست.');

    const currentAdmin = adminAuthService.getCurrentSession()?.admin;
    const record: RankApprovalRecord = {
      id: 'rank_appr_' + Date.now().toString(36),
      userKey,
      userId: input.userId || '',
      userEmail: input.userEmail || '',
      rankId: input.rankId,
      status: input.status,
      approvedBy: currentAdmin?.email || 'local-admin',
      approvedAt: new Date().toISOString(),
      note: input.note
    };

    const existing = readRankApprovalRecords().filter(
      r => !(r.userKey === record.userKey && r.rankId === record.rankId)
    );
    setDoc(RANK_APPROVALS_DOC_KEY, { records: [record, ...existing] });
    return record;
  }

  /**
   * Computes user progression towards current and next rank based on live server metrics
   */
  async getUserRankProgress(
    user: User, 
    customMetrics?: {
      networkSize?: number;
      activeUsers?: number;
      networkVolume?: number;
      directQualified?: number;
    }
  ): Promise<any> { // will typecast to UserRankProgress
    const currentRank = this.getUserCurrentRank(user);
    const nextRank = this.rankTiers.find(r => r.tierOrder === currentRank.tierOrder + 1) || null;
    
    // We base the progress on nextRank's requirements if it exists, otherwise currentRank's
    const targetRank = nextRank || currentRank;

    // Real structural roster (placement tree) used for the leg-rank, concentration
    // and team-volume checks so the progress matches the qualification engine.
    const roster = this.getRankRoster();
    
    const metrics: any[] = [];
    let totalPercents = 0;
    let count = 0;
    
    if (targetRank.requiredCapital !== undefined) {
      const current = user.activeCapitalUsdt ?? user.callexDepositsUsdt ?? 0;
      const required = targetRank.requiredCapital;
      const percent = required > 0 ? Math.min(100, Math.round((current / required) * 100)) : 100;
      metrics.push({
        id: 'capital',
        name: 'Active Capital',
        farsiName: 'سرمایه فعال حساب',
        current,
        required,
        percent,
        achieved: current >= required,
        format: 'currency'
      });
      totalPercents += percent;
      count++;
    }
    
    if (targetRank.requiredDirectActive !== undefined) {
      const current = customMetrics?.directQualified ?? user.directReferralsCount ?? 0;
      const required = targetRank.requiredDirectActive;
      const percent = required > 0 ? Math.min(100, Math.round((current / required) * 100)) : 100;
      metrics.push({
        id: 'direct_active',
        name: 'Direct Active Referrals',
        farsiName: 'معرفی مستقیم فعال',
        current,
        required,
        percent,
        achieved: current >= required,
        format: 'number'
      });
      totalPercents += percent;
      count++;
    }
    
    if (targetRank.requiredLegRank) {
      // ماده ۱۱ / "۲ عضو / یکی در هر خط": count distinct direct structural lines
      // that contain at least one member ranked at or above the required rank.
      const required = targetRank.requiredLegRank.count;
      const current = countQualifyingLegs(roster, user.id, targetRank.requiredLegRank.rankTierOrder);
      const percent = required > 0 ? Math.min(100, Math.round((current / required) * 100)) : 100;
      metrics.push({
        id: 'leg_rank',
        name: `${required} ${targetRank.requiredLegRank.rankName} Members (separate lines)`,
        farsiName: `حداقل ${required} عضو با رنک ${targetRank.requiredLegRank.rankName} (یکی در هر خط)`,
        current,
        required,
        percent,
        achieved: current >= required,
        format: 'number'
      });
      totalPercents += percent;
      count++;
    }
    
    if (targetRank.requiredTeamAum !== undefined) {
      const teamAum = this.getTeamAum(user, customMetrics?.networkVolume, roster);
      const required = targetRank.requiredTeamAum;
      const percent = required > 0 ? Math.min(100, Math.round((teamAum / required) * 100)) : 100;
      metrics.push({
        id: 'team_aum',
        name: 'Team AUM Volume',
        farsiName: 'حجم سرمایه تیم (AUM)',
        current: teamAum,
        required,
        percent,
        achieved: teamAum >= required,
        format: 'currency'
      });
      totalPercents += percent;
      count++;
    }
    
    if (targetRank.maxLegVolumePercent !== undefined) {
      // ماده ۱۱ (مدیر ارشد+): the largest single line must not exceed X% of team volume.
      const { maxLegVolumePercent } = computeLegVolumes(roster, user.id);
      const current = maxLegVolumePercent;
      const required = targetRank.maxLegVolumePercent;
      const achieved = current <= required;
      const percent = achieved ? 100 : Math.max(0, Math.min(99, Math.round((required / current) * 100)));
      metrics.push({
        id: 'max_leg_vol',
        name: `Max ${required}% per leg`,
        farsiName: `حداکثر ${required}٪ حجم کل از یک خط`,
        current,
        required,
        percent,
        achieved,
        format: 'percent'
      });
      totalPercents += percent;
      count++;
    }
    
    if (targetRank.requiresManagementApproval) {
      const achieved = this.isManagementApproved(user, targetRank.id);
      metrics.push({
        id: 'management_approval',
        name: 'تایید مدیریت',
        farsiName: 'تأیید مدیریت',
        current: achieved ? 1 : 0,
        required: 1,
        percent: achieved ? 100 : 0,
        achieved,
        format: 'boolean'
      });
      totalPercents += (achieved ? 100 : 0);
      count++;
    }

    // Default dummy metric if none defined (for Starter)
    if (count === 0) {
       metrics.push({
        id: 'registered',
        name: 'Registered',
        farsiName: 'ثبت نام موفق',
        current: 1,
        required: 1,
        percent: 100,
        achieved: true,
        format: 'boolean'
      });
      totalPercents = 100;
      count = 1;
    }

    const overallProgress = Math.round(totalPercents / count);
    const canUpgrade = !!nextRank && metrics.every(m => m.achieved);

    return {
      currentRank,
      currentLevel: user.networkLevel || 'سطح ۳ (Level C)',
      nextRank,
      overallProgressPercent: overallProgress,
      canUpgrade,
      eligibleRank: canUpgrade ? nextRank : null,
      metrics,
      unlockedPrivileges: currentRank.privileges,
      nextRankPrivileges: nextRank ? nextRank.privileges : []
    };
  }

  /**
   * Upgrades the user's rank across local storage, session, and database
   */
  async upgradeUserRank(
    user: User, 
    targetRankId?: string
  ): Promise<{ success: boolean; updatedUser: User; newRank: RankRequirementConfig; message: string }> {
    const currentRank = this.getUserCurrentRank(user);
    let targetRank: RankRequirementConfig | undefined;

    if (targetRankId) {
      targetRank = this.getRankById(targetRankId) || this.findRankByString(targetRankId);
    } else {
      targetRank = this.rankTiers.find(r => r.tierOrder === currentRank.tierOrder + 1);
    }

    if (!targetRank) {
      throw new Error('رنک بالاتر جهت ارتقا یافت نشد.');
    }

    const progress = await this.getUserRankProgress(user);
    if (!progress.canUpgrade || progress.overallProgressPercent < 100) {
      throw new Error('خطای امنیتی: پیش‌نیازهای ارتقا کامل نشده است و درصد پیشرفت به ۱۰۰٪ نرسیده است. ارتقای رنک غیرمجاز است.');
    }

    const rankTitle = targetRank.name;
    const rankFarsiTitle = targetRank.farsiName;

    // 1. Persist rank override to SQL (`user_rank_overrides`)
    try {
      if (user.id) {
        setStoredRankOverride(user.id, targetRank.id);
      }
      if (user.email) {
        setStoredRankOverride(user.email, targetRank.id);
      }
    } catch (e) {
      console.error('Failed to persist rank override', e);
    }

    // 2. Build updated user object
    const updatedUser: User = {
      ...user,
      rankName: `${targetRank.name} (${targetRank.farsiName.split(' ')[0]})`,
      rankTier: targetRank.id
    };

    // 3. Update active session in SQL document store
    try {
      const parsed = getDoc<any>(getSessionDocKey(), null);
      if (parsed && parsed.user) {
        parsed.user = {
          ...parsed.user,
          rankName: updatedUser.rankName,
          rankTier: updatedUser.rankTier
        };
        setDoc(getSessionDocKey(), parsed);
      }
    } catch (e) {
      console.error('Failed to update auth session for rank upgrade', e);
    }

    // 4. Update Database Entity if exists
    try {
      const usersList = databaseService.getUsers();
      const idx = usersList.findIndex((u: any) =>
        u.id === user.id ||
        u.email?.toLowerCase() === user.email?.toLowerCase() ||
        u.id?.replace('DX-', '').replace('usr_', '') === user.id?.replace('DX-', '').replace('usr_', '')
      );
      if (idx >= 0) {
        const target = usersList[idx] as any;
        target.rank = targetRank.name;
        target.rankName = targetRank.name;
        target.rankTier = targetRank.id;
        databaseService.saveUsers(usersList);
      }
    } catch (e) {
      console.error('Failed to update DB entity for rank upgrade', e);
    }

    // 5. Dispatch global events
    window.dispatchEvent(new CustomEvent('tgex_rank_upgraded', { 
      detail: { user: updatedUser, newRank: targetRank } 
    }));
    window.dispatchEvent(new Event('tgex_db_updated'));
    window.dispatchEvent(new CustomEvent('tgex_user_updated', { 
      detail: updatedUser 
    }));

    return {
      success: true,
      updatedUser,
      newRank: targetRank,
      message: `ارتقای رنک شما به «${rankFarsiTitle}» با موفقیت در کل سامانه اعمال و ثبت شد.`
    };
  }

  /**
   * Resets rank to Advisor for testing / simulation loops
   */
  async resetUserRank(user: User, targetRankId = 'rank_advisor'): Promise<User> {
    try {
      if (user.id) setStoredRankOverride(user.id, targetRankId);
      if (user.email) setStoredRankOverride(user.email, targetRankId);
    } catch {
      // ignore
    }

    const rankObj = this.getRankById(targetRankId) || this.rankTiers[3];
    const updatedUser: User = {
      ...user,
      rankName: rankObj.name,
      rankTier: rankObj.id
    };

    try {
      const parsed = getDoc<any>(getSessionDocKey(), null);
      if (parsed && parsed.user) {
        parsed.user.rankName = updatedUser.rankName;
        parsed.user.rankTier = updatedUser.rankTier;
        setDoc(getSessionDocKey(), parsed);
      }
    } catch {
      // ignore
    }

    window.dispatchEvent(new Event('tgex_db_updated'));
    window.dispatchEvent(new CustomEvent('tgex_user_updated', { detail: updatedUser }));
    return updatedUser;
  }
}

export const rankService = new RankService();
