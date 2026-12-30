import { 
  AdminKPISummary, 
  AdminUserItem, 
  TopUserAdminItem, 
  TopNetworkAdminItem, 
  AdminActivityItem, 
  AdminAuditLog, 
  AdminRolePermission, 
  AdminRoleType,
  LevelBreakdownItem,
  User
} from '../types';
import { databaseService, getAdminReferralActive, setAdminReferralActive } from './db/databaseService';
import { defaultIsEligible } from './db/commissionEngine';
import { getDoc, setDoc } from './db/docStore';
import { dbClient, hasAdminToken } from './db/dbClient';

const DOC_ADMIN_AUDIT_KEY = 'admin_audit_logs';
const DOC_ADMIN_ACTIVITIES_KEY = 'admin_activities';

const STORAGE_ADMIN_USERS_KEY = 'tgex_admin_users_db';
const STORAGE_ADMIN_AUDIT_KEY = 'tgex_admin_audit_logs_db';
const STORAGE_ADMIN_ACTIVITIES_KEY = 'tgex_admin_activities_db';

// Clean baseline audit logs (actual admin actions are prepended in localStorage)
const INITIAL_AUDIT_LOGS: AdminAuditLog[] = [
  {
    id: 'audit_init_1',
    timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
    adminEmail: 'system@tgex.io',
    adminRole: 'super_admin',
    action: 'CALLEX_BRIDGE_INITIALIZED',
    targetType: 'system',
    targetId: 'callex_v1',
    targetName: 'Callex Exchange API Proxy',
    details: 'اتصال هسته مالی کلکس و همگام‌سازی موجودی کاربران راه‌اندازی شد.',
    ipAddress: '127.0.0.1',
    status: 'success'
  }
];

// Clean baseline system activities
const INITIAL_ACTIVITIES: AdminActivityItem[] = [
  {
    id: 'act_init_1',
    type: 'admin_action',
    title: 'راه‌اندازی اتصال کلکس (Callex API)',
    description: 'سرویس دریافت موجودی و سود کپی‌ترید واقعی از صرافی کلکس فعال است.',
    timestamp: 'هم‌اکنون',
    user: 'سیستم مرکزی آکادمی تیجکس',
    userId: 'DX-482917',
    badgeColor: '#10b981'
  }
];

class AdminService {
  /**
   * RBAC Permissions Check
   */
  hasPermission(currentAdminRole: AdminRoleType, permission: keyof AdminRolePermission['permissions']): boolean {
    if (currentAdminRole === 'super_admin') return true;

    const roleMap: Record<AdminRoleType, Partial<Record<keyof AdminRolePermission['permissions'], boolean>>> = {
      super_admin: {},
      admin: {
        canManageUsers: true,
        canEditProfiles: true,
        canViewAuditLogs: true,
        canManageCommissions: true,
        canConfigureRanks: true
      },
      compliance_admin: {
        canManageUsers: true,
        canViewAuditLogs: true
      },
      financial_admin: {
        canManageCommissions: true,
        canConfigureRanks: true,
        canViewAuditLogs: true
      },
      support_admin: {
        canManageUsers: true,
        canEditProfiles: true,
        canViewAuditLogs: true
      },
      viewer: {
        canViewAuditLogs: true
      }
    };

    return !!roleMap[currentAdminRole]?.[permission];
  }

  /**
   * Retrieves top KPI cards for Admin Dashboard from Real Database
   */
  async getDashboardKPIs(): Promise<AdminKPISummary> {
    const users = databaseService.getUsers();
    const totalUsers = users.length;
    const activeUsers = users.filter(u => u.accountStatus === 'active').length;
    const pendingWithdrawals = databaseService
      .getWithdrawalRequests()
      .filter(w => w.status === 'pending').length;

    const totalNetworkCount = users.length;
    const totalNetworkProfitUsdt = Math.round(users.reduce((acc, u) => acc + (u.profitUsdt || 0), 0) * 100) / 100;
    const totalCommissionPaidUsdt = Math.round(users.reduce((acc, u) => acc + (u.totalEarningsUsdt || 0), 0) * 100) / 100;
    const currentMonthUsdt = Math.round(users.reduce((acc, u) => acc + (u.currentMonthEarningsUsdt || 0), 0) * 100) / 100;

    return {
      totalUsers,
      activeUsers,
      pendingWithdrawals,
      totalNetworkCount,
      totalNetworkProfitUsdt,
      totalCommissionPaidUsdt,
      currentMonthUsdt,
      userGrowthPercent: 0,
      networkGrowthPercent: 0,
      profitGrowthPercent: 0,
      adminReferralUsageCount: databaseService.getAdminReferralUsageCount(),
      adminReferralActive: getAdminReferralActive(),
      pendingPlacementCount: databaseService.getPendingPlacementsCount()
    };
  }

  /** How many members joined using the TGEX Head (admin) referral code. */
  getAdminReferralUsageCount(): number {
    return databaseService.getAdminReferralUsageCount();
  }

  /** Whether the TGEX Head (admin) referral code is currently active. Default: active. */
  isAdminReferralActive(): boolean {
    return getAdminReferralActive();
  }

  /** Enable / disable the TGEX Head (admin) referral code. */
  setAdminReferralActive(active: boolean): void {
    setAdminReferralActive(active);
  }

  /**
   * Charts datasets for Admin Overview (Real Data Distribution)
   */
  async getDashboardCharts() {
    const users = databaseService.getUsers();

    // Relative level distribution for Tgex Academy Root
    const relLevels = databaseService.getRelative20LevelsForUser('DX-482917').levels;
    const totalP = Math.round(users.reduce((a, b) => a + (b.profitUsdt || 0), 0) * 100) / 100;
    const totalC = Math.round(users.reduce((a, b) => a + (b.totalEarningsUsdt || 0), 0) * 100) / 100;
    const uCount = users.length;

    // Real growth series: cumulative registrations per month, derived from each
    // user's actual registrationDate. No fabricated ratios.
    const monthKeyOf = (raw: string): { y: number; m: number } | null => {
      const dt = new Date(String(raw || '').replace(' ', 'T'));
      if (isNaN(dt.getTime())) return null;
      return { y: dt.getFullYear(), m: dt.getMonth() };
    };
    const registrationMonths = users
      .map(u => monthKeyOf(u.registrationDate))
      .filter((x): x is { y: number; m: number } => !!x)
      .sort((a, b) => a.y - b.y || a.m - b.m);

    const distinctMonths: Array<{ y: number; m: number }> = [];
    for (const mk of registrationMonths) {
      const last = distinctMonths[distinctMonths.length - 1];
      if (!last || last.y !== mk.y || last.m !== mk.m) distinctMonths.push(mk);
    }

    const nowRef = new Date();
    const currentMonth = { y: nowRef.getFullYear(), m: nowRef.getMonth() };
    const seriesMonths = distinctMonths.slice(-5);
    const hasCurrent = seriesMonths.some(s => s.y === currentMonth.y && s.m === currentMonth.m);
    if (!hasCurrent) seriesMonths.push(currentMonth);

    const faMonthLabel = (mk: { y: number; m: number }) =>
      new Intl.DateTimeFormat('fa-IR', { month: 'long', year: 'numeric' }).format(new Date(mk.y, mk.m, 1));

    const userAndNetworkGrowth = (seriesMonths.length > 0 ? seriesMonths : [currentMonth]).map((mk, idx, arr) => {
      const cumulative = registrationMonths.filter(r => r.y < mk.y || (r.y === mk.y && r.m === mk.m)).length;
      const isLast = idx === arr.length - 1;
      return {
        month: faMonthLabel(mk),
        users: cumulative,
        network: cumulative,
        // Only the current cumulative totals are known; historical profit is not stored.
        profit: isLast ? totalP : 0,
        commission: isLast ? totalC : 0
      };
    });

    return {
      userAndNetworkGrowth: userAndNetworkGrowth.length > 0
        ? userAndNetworkGrowth
        : [{ month: faMonthLabel(currentMonth), users: uCount, network: uCount, profit: totalP, commission: totalC }],

      rankDistribution: [
        { rank: 'Starter/Member', users: users.filter(u => u.rank.includes('Member') || u.rank.includes('Starter')).length, color: '#64748b' },
        { rank: 'Bronze', users: users.filter(u => u.rank.includes('Bronze')).length, color: '#cd7f32' },
        { rank: 'Silver', users: users.filter(u => u.rank.includes('Silver')).length, color: '#94a3b8' },
        { rank: 'Gold', users: users.filter(u => u.rank.includes('Gold')).length, color: '#eab308' },
        { rank: 'Platinum', users: users.filter(u => u.rank.includes('Platinum')).length, color: '#38bdf8' }
      ],
      level20Distribution: relLevels.slice(0, 8).map(l => ({
        level: l.letter,
        users: l.users,
        commissionUsdt: l.commissionEarnedUsdt
      }))
    };
  }

  private computePlacementSubtreeStats(users: ReturnType<typeof databaseService.getUsers>) {
    const byId = new Map(users.map(u => [u.id, u]));
    const childrenMap = new Map<string, typeof users>();
    for (const u of users) {
      const pid = (u.placementParentId || '').trim();
      if (!pid || !byId.has(pid) || pid === u.id) continue;
      const list = childrenMap.get(pid) || [];
      list.push(u);
      childrenMap.set(pid, list);
    }

    const statsMap = new Map<
      string,
      {
        networkSize: number;
        activeUsers: number;
        inactiveUsers: number;
        teamVolumeUsdt: number;
        teamProfitOnlyUsdt: number;
        maxSubtreeDepth: number;
      }
    >();

    for (const root of users) {
      let networkSize = 0;
      let activeUsers = 0;
      let teamVolumeUsdt = 0;
      let teamProfitOnlyUsdt = 0;
      let maxSubtreeDepth = 0;

      const visited = new Set<string>([root.id]);
      const queue: Array<{ id: string; depth: number }> = [{ id: root.id, depth: 0 }];
      while (queue.length > 0) {
        const cur = queue.shift()!;
        const children = childrenMap.get(cur.id) || [];
        for (const ch of children) {
          if (visited.has(ch.id)) continue;
          visited.add(ch.id);
          const d = cur.depth + 1;
          networkSize++;
          if (ch.accountStatus === 'active') activeUsers++;
          teamVolumeUsdt += Number(ch.callexDepositsUsdt ?? ch.volumeUsdt ?? 0) || 0;
          teamProfitOnlyUsdt += Number(ch.profitUsdt ?? 0) || 0;
          if (d > maxSubtreeDepth) maxSubtreeDepth = d;
          queue.push({ id: ch.id, depth: d });
        }
      }

      statsMap.set(root.id, {
        networkSize,
        activeUsers,
        inactiveUsers: Math.max(0, networkSize - activeUsers),
        teamVolumeUsdt: Math.round(teamVolumeUsdt * 100) / 100,
        teamProfitOnlyUsdt: Math.round(teamProfitOnlyUsdt * 100) / 100,
        maxSubtreeDepth
      });
    }

    return statsMap;
  }

  /**
   * Full Top Users Leaderboard Dataset from Real Database & Commission Engine
   */
  async getAllTopUsers(): Promise<TopUserAdminItem[]> {
    const users = databaseService.getUsers();
    const earningsRows = databaseService.getNetworkEarningsTable();
    const earningsById = new Map(earningsRows.map(r => [r.id, r]));
    const subtreeStats = this.computePlacementSubtreeStats(users);

    return [...users]
      .map(u => {
        const er = earningsById.get(u.id);
        const st = subtreeStats.get(u.id);
        const activeCap = Math.round((Number(u.callexDepositsUsdt ?? u.volumeUsdt ?? 0) || 0) * 100) / 100;
        const profit = Math.round((Number(u.profitUsdt ?? 0) || 0) * 100) / 100;
        const totalBalance = Math.round((Number(u.callexTotalBalanceUsdt ?? (activeCap + profit)) || 0) * 100) / 100;
        const totalCommission = er ? er.totalCommissionUsdt : Math.round((Number(u.totalEarningsUsdt ?? 0) || 0) * 100) / 100;

        return {
          id: u.id,
          name: u.fullName,
          username: u.username,
          email: u.email,
          rank: u.rank,
          level: u.level,
          network: st?.networkSize ?? 0,
          profit,
          commission: totalCommission,
          activeCapitalUsdt: activeCap,
          callexTotalBalanceUsdt: totalBalance,
          directReferralsCount: er?.directReferralsCount ?? 0,
          activeNetworkUsers: st?.activeUsers ?? 0,
          inactiveNetworkUsers: st?.inactiveUsers ?? 0,
          sponsorId: u.sponsorId,
          sponsorName: u.sponsorName,
          placementParentId: u.placementParentId,
          directCommissionUsdt: er?.directCommissionUsdt ?? 0,
          matrixCommissionUsdt: er?.matrixCommissionUsdt ?? 0,
          leadershipPoolUsdt: er?.leadershipPoolUsdt ?? 0,
          teamVolumeUsdt: st?.teamVolumeUsdt ?? 0,
          accountStatus: u.accountStatus,
          eligible: er?.eligible ?? defaultIsEligible(u)
        };
      })
      .sort((a, b) => (b.callexTotalBalanceUsdt ?? 0) - (a.callexTotalBalanceUsdt ?? 0));
  }

  /**
   * Top Users (Overview 6-row preview)
   */
  async getTopUsers(): Promise<TopUserAdminItem[]> {
    const all = await this.getAllTopUsers();
    return all.slice(0, 6);
  }

  /**
   * Full Top Networks Dataset from Real Database & Commission Engine
   */
  async getAllTopNetworks(): Promise<TopNetworkAdminItem[]> {
    const users = databaseService.getUsers();
    const earningsRows = databaseService.getNetworkEarningsTable();
    const earningsById = new Map(earningsRows.map(r => [r.id, r]));
    const subtreeStats = this.computePlacementSubtreeStats(users);

    return [...users]
      .map(u => {
        const er = earningsById.get(u.id);
        const st = subtreeStats.get(u.id);
        const activeCap = Math.round((Number(u.callexDepositsUsdt ?? u.volumeUsdt ?? 0) || 0) * 100) / 100;
        const ownProfit = Math.round((Number(u.profitUsdt ?? 0) || 0) * 100) / 100;
        const generatedProfit = Math.round(((st?.teamProfitOnlyUsdt ?? 0) + ownProfit) * 100) / 100;
        const totalCommission = er ? er.totalCommissionUsdt : Math.round((Number(u.totalEarningsUsdt ?? 0) || 0) * 100) / 100;

        return {
          id: u.id,
          userName: u.fullName,
          username: u.username,
          sponsorName: u.sponsorName,
          networkSize: st?.networkSize ?? 0,
          activeUsers: st?.activeUsers ?? 0,
          inactiveUsers: st?.inactiveUsers ?? 0,
          generatedProfit,
          commission: totalCommission,
          depth: Math.max(1, st?.maxSubtreeDepth ?? 0),
          rank: u.rank,
          activeCapitalUsdt: activeCap,
          directReferralsCount: er?.directReferralsCount ?? 0,
          teamVolumeUsdt: st?.teamVolumeUsdt ?? 0,
          directCommissionUsdt: er?.directCommissionUsdt ?? 0,
          matrixCommissionUsdt: er?.matrixCommissionUsdt ?? 0,
          leadershipPoolUsdt: er?.leadershipPoolUsdt ?? 0,
          accountStatus: u.accountStatus,
          eligible: er?.eligible ?? defaultIsEligible(u)
        };
      })
      .sort((a, b) => b.networkSize - a.networkSize || b.generatedProfit - a.generatedProfit);
  }

  /**
   * Top Networks (Overview 6-row preview)
   */
  async getTopNetworks(): Promise<TopNetworkAdminItem[]> {
    const all = await this.getAllTopNetworks();
    return all.slice(0, 6);
  }

  /**
   * Recent Activities
   */
  async getRecentActivities(): Promise<AdminActivityItem[]> {
    const data = getDoc<AdminActivityItem[] | null>(DOC_ADMIN_ACTIVITIES_KEY, null);
    if (Array.isArray(data)) return data;
    return INITIAL_ACTIVITIES;
  }

  /**
   * Audit Logs
   */
  async getAuditLogs(): Promise<AdminAuditLog[]> {
    const data = getDoc<AdminAuditLog[] | null>(DOC_ADMIN_AUDIT_KEY, null);
    if (Array.isArray(data)) return data;
    return INITIAL_AUDIT_LOGS;
  }

  /**
   * Record Audit Log for any administrative operation
   */
  recordAuditLog(log: Omit<AdminAuditLog, 'id' | 'timestamp'>) {
    try {
      const logs = this.getStoredAuditLogs();
      const newLog: AdminAuditLog = {
        id: 'audit_' + Math.random().toString(36).substring(2, 9),
        timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19),
        ...log
      };
      logs.unshift(newLog);
      setDoc(DOC_ADMIN_AUDIT_KEY, logs.slice(0, 200));
    } catch (e) {
      console.error('Failed to save audit log', e);
    }
  }

  private getStoredAuditLogs(): AdminAuditLog[] {
    const data = getDoc<AdminAuditLog[] | null>(DOC_ADMIN_AUDIT_KEY, null);
    return Array.isArray(data) ? data : INITIAL_AUDIT_LOGS;
  }

  /**
   * Users Management List (from Central Database Service)
   */
  getUsersList(): AdminUserItem[] {
    return databaseService.getAdminUsersList();
  }

  async getAllUsers(): Promise<AdminUserItem[]> {
    return this.getUsersList();
  }

  async getUserById(id: string): Promise<AdminUserItem | null> {
    const list = this.getUsersList();
    return list.find(u => u.id === id || u.username === id || u.email.toLowerCase() === id.toLowerCase()) || null;
  }

  /**
   * Admin Action: Edit Allowed User Profile Fields
   */
  async updateUserProfile(
    userId: string, 
    updates: Partial<AdminUserItem>, 
    adminEmail: string,
    adminRole: AdminRoleType
  ): Promise<AdminUserItem | null> {
    const payload = {
      fullName: updates.fullName,
      phone: updates.phone,
      rank: updates.rank,
      level: updates.level,
      accountStatus: updates.accountStatus === 'pending_verification' ? 'pending' : (updates.accountStatus === 'inactive' ? 'suspended' : updates.accountStatus),
    };
    let updated = null as ReturnType<typeof databaseService.updateUser>;
    if (hasAdminToken()) {
      const res = await dbClient.adminUpdateUser(userId, payload);
      if (!res.ok || !res.body?.data) return null;
      updated = databaseService.applyServerUser(res.body.data);
    } else {
      updated = databaseService.updateUser(userId, payload as any);
    }
    if (!updated) return null;

    // Record Audit
    this.recordAuditLog({
      adminEmail,
      adminRole,
      action: 'USER_PROFILE_EDITED',
      targetType: 'user',
      targetId: userId,
      targetName: updated.fullName,
      details: `ویرایش اطلاعات کاربری شامل نام: ${updated.fullName}، تلفن: ${updated.phone}، رتبه: ${updated.rank}`,
      ipAddress: 'server-verified',
      status: 'success'
    });

    const adminUser = this.getUsersList().find(u => u.id === userId);
    return adminUser || null;
  }

  /**
   * Admin Action: Suspend User
   */
  async suspendUser(userId: string, reason: string, adminEmail: string, adminRole: AdminRoleType): Promise<boolean> {
    let user = null as ReturnType<typeof databaseService.updateUser>;
    if (hasAdminToken()) {
      const res = await dbClient.adminUpdateUser(userId, { accountStatus: 'suspended' });
      if (!res.ok || !res.body?.data) return false;
      user = databaseService.applyServerUser(res.body.data);
    } else {
      user = databaseService.updateUser(userId, { accountStatus: 'suspended' });
    }
    if (!user) return false;

    // Audit log
    this.recordAuditLog({
      adminEmail,
      adminRole,
      action: 'USER_SUSPENDED',
      targetType: 'user',
      targetId: userId,
      targetName: user.fullName,
      details: `تعلیق حساب کاربری به دلیل: ${reason}`,
      ipAddress: 'server-verified',
      status: 'warning'
    });

    return true;
  }

  /**
   * Admin Action: Activate User
   */
  async activateUser(userId: string, adminEmail: string, adminRole: AdminRoleType): Promise<boolean> {
    let user = null as ReturnType<typeof databaseService.updateUser>;
    if (hasAdminToken()) {
      const res = await dbClient.adminUpdateUser(userId, { accountStatus: 'active' });
      if (!res.ok || !res.body?.data) return false;
      user = databaseService.applyServerUser(res.body.data);
    } else {
      user = databaseService.updateUser(userId, { accountStatus: 'active' });
    }
    if (!user) return false;

    // Audit log
    this.recordAuditLog({
      adminEmail,
      adminRole,
      action: 'USER_ACTIVATED',
      targetType: 'user',
      targetId: userId,
      targetName: user.fullName,
      details: 'فعال‌سازی مجدد حساب کاربری و بازگرداندن کلیه دسترسی‌های سیستمی.',
      ipAddress: 'server-verified',
      status: 'success'
    });

    return true;
  }

  /**
   * Admin Action: Permanently Delete User
   */
  async deleteUser(
    userId: string,
    adminEmail: string,
    adminRole: AdminRoleType
  ): Promise<{ success: boolean; deletedName?: string }> {
    const target = databaseService.getUserById(userId);
    const deleted = await databaseService.deleteUser(userId);
    if (!deleted) return { success: false };

    this.recordAuditLog({
      adminEmail,
      adminRole,
      action: 'USER_DELETED',
      targetType: 'user',
      targetId: target?.id || userId,
      targetName: target?.fullName || userId,
      details: `حذف کامل حساب کاربری (${target?.email || userId}) از سیستم توسط مدیر.`,
      ipAddress: 'server-verified',
      status: 'warning'
    });

    return { success: true, deletedName: target?.fullName || userId };
  }

  /**
   * Register a new user into the database if not already present
   */
  registerNewUser(user: User, sponsorName?: string, placementName?: string): AdminUserItem {
    const existing = databaseService.getUserById(user.id) || databaseService.getUserByEmail(user.email);
    if (existing) {
      const adminList = this.getUsersList();
      return adminList.find(u => u.id === existing.id) || adminList[0];
    }

    const regDate = new Date().toISOString().replace('T', ' ').slice(0, 19);

    databaseService.addUser({
      id: user.id.startsWith('DX-') ? user.id : 'DX-' + user.id.replace('usr_', ''),
      fullName: user.fullName || user.email.split('@')[0],
      username: user.username || user.email.split('@')[0],
      email: user.email,
      phone: (user as any).phone || '',
      sponsorId: user.sponsorId || 'DX-482917',
      sponsorName: sponsorName || user.sponsorName || 'TGEX Head',
      // Placement is assigned later by the sponsor (Pending Placement workflow);
      // registration never auto-assigns a structural seat.
      placementParentId: '',
      placementName: '',
      placementSide: 'center',
      placementStatus: 'PENDING_PLACEMENT',
      placementOffset: 1,
      rank: user.rankName || 'استارتر (Starter)',
      level: '',
      accountStatus: 'active',
      volumeUsdt: 0,
      profitUsdt: 0,
      totalEarningsUsdt: 0,
      currentMonthEarningsUsdt: 0,
      twoFactorEnabled: user.twoFactorEnabled || false,
      country: 'Iran',
      registrationDate: regDate,
      lastLogin: regDate,
      walletAddress: (user as any).walletAddress || ''
    });

    // Add activity
    this.recordActivity({
      id: 'act_' + Math.random().toString(36).substring(2, 9),
      type: 'new_user',
      title: 'ثبت‌نام کاربر جدید در سامانه',
      description: `کاربر ${user.fullName || user.email} با کد معرف ${user.sponsorId || 'DX-482917'} ثبت‌نام کرد.`,
      timestamp: 'هم‌اکنون',
      user: user.fullName || user.email,
      userId: user.id,
      badgeColor: '#3b82f6'
    });

    const adminList = this.getUsersList();
    return adminList.find(u => u.email === user.email) || adminList[0];
  }


  private recordActivity(activity: AdminActivityItem) {
    try {
      // Activity documents are admin-owned; a member registration must not try
      // to write them with a user session.
      if (!hasAdminToken()) return;
      const activities = getDoc<AdminActivityItem[] | null>(DOC_ADMIN_ACTIVITIES_KEY, null) ?? INITIAL_ACTIVITIES;
      activities.unshift(activity);
      setDoc(DOC_ADMIN_ACTIVITIES_KEY, activities.slice(0, 50));
    } catch {}
  }
}

export const adminService = new AdminService();
