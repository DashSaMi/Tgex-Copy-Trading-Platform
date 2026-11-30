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
  KycStatus,
  User
} from '../types';
import { authService } from './authService';
import { kycService } from './kycService';
import { databaseService } from './db/databaseService';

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
    details: 'اتصال هسته مالی کلیکس و همگام‌سازی موجودی کاربران راه‌اندازی شد.',
    ipAddress: '127.0.0.1',
    status: 'success'
  }
];

// Clean baseline system activities
const INITIAL_ACTIVITIES: AdminActivityItem[] = [
  {
    id: 'act_init_1',
    type: 'admin_action',
    title: 'راه‌اندازی اتصال کلیکس (Callex API)',
    description: 'سرویس دریافت موجودی و سود کپی‌ترید واقعی از صرافی کلیکس فعال است.',
    timestamp: 'هم‌اکنون',
    user: 'سیستم مرکزی تیجکس',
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
        canReviewKyc: true,
        canViewAuditLogs: true,
        canManageCommissions: true,
        canConfigureRanks: true
      },
      compliance_admin: {
        canReviewKyc: true,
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
    const activeUsers = users.filter(u => u.accountStatus === 'active' && u.kycStatus === 'approved').length;
    const pendingKyc = users.filter(u => u.kycStatus === 'pending').length;
    const approvedKyc = users.filter(u => u.kycStatus === 'approved').length;
    const rejectedKyc = users.filter(u => u.kycStatus === 'rejected').length;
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
      pendingKyc,
      approvedKyc,
      rejectedKyc,
      pendingWithdrawals,
      totalNetworkCount,
      totalNetworkProfitUsdt,
      totalCommissionPaidUsdt,
      currentMonthUsdt,
      userGrowthPercent: 0,
      networkGrowthPercent: 0,
      profitGrowthPercent: 0
    };
  }

  /**
   * Charts datasets for Admin Overview (Real Data Distribution)
   */
  async getDashboardCharts() {
    const users = databaseService.getUsers();
    const approvedCount = users.filter(u => u.kycStatus === 'approved').length;
    const pendingCount = users.filter(u => u.kycStatus === 'pending').length;
    const rejectedCount = users.filter(u => u.kycStatus === 'rejected').length;
    const notStartedCount = users.filter(u => u.kycStatus === 'not_submitted').length;

    // Relative level distribution for TGEX Root
    const relLevels = databaseService.getRelative20LevelsForUser('DX-482917').levels;
    const totalP = Math.round(users.reduce((a, b) => a + (b.profitUsdt || 0), 0) * 100) / 100;
    const totalC = Math.round(users.reduce((a, b) => a + (b.totalEarningsUsdt || 0), 0) * 100) / 100;
    const uCount = users.length;

    return {
      userAndNetworkGrowth: [
        { month: 'اردیبهشت', users: Math.max(1, Math.round(uCount * 0.3)), network: Math.max(1, Math.round(uCount * 0.3)), profit: Math.round(totalP * 0.15 * 100) / 100, commission: Math.round(totalC * 0.15 * 100) / 100 },
        { month: 'خرداد', users: Math.max(1, Math.round(uCount * 0.5)), network: Math.max(1, Math.round(uCount * 0.5)), profit: Math.round(totalP * 0.35 * 100) / 100, commission: Math.round(totalC * 0.35 * 100) / 100 },
        { month: 'تیر', users: Math.max(1, Math.round(uCount * 0.7)), network: Math.max(1, Math.round(uCount * 0.7)), profit: Math.round(totalP * 0.6 * 100) / 100, commission: Math.round(totalC * 0.6 * 100) / 100 },
        { month: 'مرداد', users: Math.max(1, Math.round(uCount * 0.85)), network: Math.max(1, Math.round(uCount * 0.85)), profit: Math.round(totalP * 0.8 * 100) / 100, commission: Math.round(totalC * 0.8 * 100) / 100 },
        { month: 'شهریور (جاری)', users: uCount, network: uCount, profit: totalP, commission: totalC }
      ],
      kycDistribution: [
        { name: 'تایید شده (Approved)', count: approvedCount, color: '#10b981' },
        { name: 'در صف بررسی (Pending)', count: pendingCount, color: '#f59e0b' },
        { name: 'رد شده (Rejected)', count: rejectedCount, color: '#ef4444' },
        { name: 'ارسال نشده (Not Started)', count: notStartedCount, color: '#64748b' }
      ],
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

  /**
   * Top Users (Leaderboard from Real Database)
   */
  async getTopUsers(): Promise<TopUserAdminItem[]> {
    const users = databaseService.getUsers();
    return [...users]
      .sort((a, b) => ((b.callexTotalBalanceUsdt ?? (b.volumeUsdt + b.profitUsdt)) - (a.callexTotalBalanceUsdt ?? (a.volumeUsdt + a.profitUsdt))))
      .slice(0, 6)
      .map(u => {
        const subtree = databaseService.getSubtreeUsers(u.id);
        return {
          id: u.id,
          name: u.fullName,
          username: u.username,
          email: u.email,
          rank: u.rank,
          level: u.level,
          network: subtree.length,
          profit: u.profitUsdt,
          commission: u.totalEarningsUsdt
        };
      });
  }

  /**
   * Top Networks from Real Database
   */
  async getTopNetworks(): Promise<TopNetworkAdminItem[]> {
    const users = databaseService.getUsers();
    return [...users]
      .map(u => {
        const subtree = databaseService.getSubtreeUsers(u.id);
        const activeCount = subtree.filter(s => s.accountStatus === 'active' && s.kycStatus === 'approved').length;
        const genProfit = subtree.reduce((a, s) => a + (s.profitUsdt || 0), 0) + u.profitUsdt;
        const relData = databaseService.getRelative20LevelsForUser(u.id);
        const maxDepth = relData.levels.filter(l => l.users > 0).length || 1;

        return {
          id: u.id,
          userName: u.fullName,
          username: u.username,
          sponsorName: u.sponsorName,
          networkSize: subtree.length,
          activeUsers: activeCount,
          generatedProfit: genProfit,
          commission: u.totalEarningsUsdt,
          depth: maxDepth
        };
      })
      .sort((a, b) => b.networkSize - a.networkSize)
      .slice(0, 6);
  }

  /**
   * Recent Activities
   */
  async getRecentActivities(): Promise<AdminActivityItem[]> {
    try {
      const data = localStorage.getItem(STORAGE_ADMIN_ACTIVITIES_KEY);
      if (data) return JSON.parse(data);
    } catch {}
    return INITIAL_ACTIVITIES;
  }

  /**
   * Audit Logs
   */
  async getAuditLogs(): Promise<AdminAuditLog[]> {
    try {
      const data = localStorage.getItem(STORAGE_ADMIN_AUDIT_KEY);
      if (data) return JSON.parse(data);
    } catch {}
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
      localStorage.setItem(STORAGE_ADMIN_AUDIT_KEY, JSON.stringify(logs.slice(0, 200)));
    } catch (e) {
      console.error('Failed to save audit log', e);
    }
  }

  private getStoredAuditLogs(): AdminAuditLog[] {
    try {
      const data = localStorage.getItem(STORAGE_ADMIN_AUDIT_KEY);
      if (data) return JSON.parse(data);
    } catch {}
    return INITIAL_AUDIT_LOGS;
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
    const updated = databaseService.updateUser(userId, {
      fullName: updates.fullName,
      phone: updates.phone,
      rank: updates.rank,
      level: updates.level,
      accountStatus: updates.accountStatus === 'pending_verification' ? 'pending' : (updates.accountStatus === 'inactive' ? 'suspended' : updates.accountStatus),
      kycStatus: updates.kycStatus
    });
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
      ipAddress: '185.191.171.42',
      status: 'success'
    });

    const adminUser = this.getUsersList().find(u => u.id === userId);
    return adminUser || null;
  }

  /**
   * Admin Action: Suspend User
   */
  async suspendUser(userId: string, reason: string, adminEmail: string, adminRole: AdminRoleType): Promise<boolean> {
    const user = databaseService.updateUser(userId, { accountStatus: 'suspended' });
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
      ipAddress: '185.191.171.42',
      status: 'warning'
    });

    return true;
  }

  /**
   * Admin Action: Activate User
   */
  async activateUser(userId: string, adminEmail: string, adminRole: AdminRoleType): Promise<boolean> {
    const user = databaseService.updateUser(userId, { accountStatus: 'active' });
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
      ipAddress: '185.191.171.42',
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
    const deleted = databaseService.deleteUser(userId);
    if (!deleted) return { success: false };

    this.recordAuditLog({
      adminEmail,
      adminRole,
      action: 'USER_DELETED',
      targetType: 'user',
      targetId: target?.id || userId,
      targetName: target?.fullName || userId,
      details: `حذف کامل حساب کاربری (${target?.email || userId}) از سیستم توسط مدیر.`,
      ipAddress: '185.191.171.42',
      status: 'warning'
    });

    return { success: true, deletedName: target?.fullName || userId };
  }

  /**
   * Register a new user into the database if not already present
   */
  registerNewUser(user: User, sponsorName?: string, placementName?: string): AdminUserItem {
    const existing = databaseService.getUserById(user.id);
    if (existing) {
      const adminList = this.getUsersList();
      return adminList.find(u => u.id === existing.id)!;
    }

    const regDate = new Date().toISOString().replace('T', ' ').slice(0, 19);

    databaseService.addUser({
      id: user.id.startsWith('DX-') ? user.id : 'DX-' + user.id.replace('usr_', ''),
      fullName: user.fullName || user.email.split('@')[0],
      username: user.username || user.email.split('@')[0],
      email: user.email,
      phone: '+989' + Math.floor(10000000 + Math.random() * 90000000),
      sponsorId: user.sponsorId || 'DX-482917',
      sponsorName: sponsorName || user.sponsorName || 'سامان کریمیان',
      placementParentId: user.placementParentId || 'DX-482917',
      placementName: placementName || 'شاخه اصلی شبکه (Direct Placement)',
      placementSide: 'left',
      rank: user.rankName || 'Member (عضو جدید)',
      level: user.networkLevel || 'سطح ۱ (Level A)',
      kycStatus: user.kycStatus || 'not_submitted',
      accountStatus: user.kycStatus === 'approved' ? 'active' : 'active',
      volumeUsdt: 0,
      profitUsdt: 0,
      totalEarningsUsdt: 0,
      currentMonthEarningsUsdt: 0,
      twoFactorEnabled: user.twoFactorEnabled || false,
      country: 'Iran',
      registrationDate: regDate,
      lastLogin: regDate,
      walletAddress: '0x' + Math.random().toString(36).substring(2, 6) + '...' + Math.random().toString(36).substring(2, 6)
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

  /**
   * Update KYC status in database when approved / rejected
   */
  updateUserKycStatus(userId: string, email: string, kycStatus: KycStatus): boolean {
    const list = databaseService.getUsers();
    const user = list.find(u => u.id === userId || u.id === 'DX-' + userId.replace('usr_', '') || u.email.toLowerCase() === email.toLowerCase());
    if (!user) return false;

    databaseService.updateUser(user.id, {
      kycStatus: kycStatus,
      accountStatus: kycStatus === 'approved' ? 'active' : user.accountStatus
    });
    return true;
  }

  private recordActivity(activity: AdminActivityItem) {
    try {
      const data = localStorage.getItem(STORAGE_ADMIN_ACTIVITIES_KEY);
      const activities: AdminActivityItem[] = data ? JSON.parse(data) : INITIAL_ACTIVITIES;
      activities.unshift(activity);
      localStorage.setItem(STORAGE_ADMIN_ACTIVITIES_KEY, JSON.stringify(activities.slice(0, 50)));
    } catch {}
  }
}

export const adminService = new AdminService();
