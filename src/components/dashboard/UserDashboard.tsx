import React, { useState, useEffect, useMemo, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  User,
  DashboardTab,
  PageId
} from '../../types';
import { DASHBOARD_20_LEVELS } from '../../data/mockData';
import { databaseService, DIRECT_REFERRAL_BONUS_PERCENT, formatReferralCode, resolveGlobalPositionNumber, globalPositionLetterFromNumber, getAccessibleLocalLayerCount } from '../../services/db/databaseService';
import { formatGlobalPositionCode, formatGlobalPositionLabel, formatLocalPositionLabel, formatLocalOwnerLabel } from '../../services/db/positioning';
import { dbClient } from '../../services/db/dbClient';
import { rankService } from '../../services/rankService';
import { callexService } from '../../services/callexService';
import { DashboardSidebar } from './DashboardSidebar';
import { LanguageSwitcher } from '../LanguageSwitcher';
import { UserNetworkPage } from '../network/UserNetworkPage';
import { TwentyLevelsPage } from '../levels/TwentyLevelsPage';
import { UserEarningsPage } from '../earnings/UserEarningsPage';
import { UserRankPage } from '../rank/UserRankPage';
import { UserWithdrawalsSection } from './UserWithdrawalsSection';
import { UserSupportTicketsSection } from './UserSupportTicketsSection';
import { PendingReferralsSection } from './PendingReferralsSection';
import { HybridNetworkTreeCard } from './HybridNetworkTreeCard';
import { AdCanvasPage } from './AdCanvasPage';
import { EducationPage } from '../pages/EducationPage';
import { useLanguage } from '../../context/LanguageContext';
import { localizeBilingualLabel } from '../../services/displayLabels';
import { useChartTheme } from '../../context/ThemeContext';
import {
  Users,
  Layers,
  TrendingUp,
  DollarSign,
  Copy,
  Check,
  ShieldCheck,
  Clock,
  ChevronRight,
  ChevronLeft,
  PanelLeftOpen,
  Lock,
  Bell,
  Wallet,
  CheckCircle2,
  UserPlus,
  RefreshCw,
  Settings
} from 'lucide-react';
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer
} from 'recharts';

interface UserDashboardProps {
  user: User;
  onNavigatePage: (page: PageId) => void;
  onLogout: () => void;
  onUserUpdate: (updatedUser: User) => void;
  initialTab?: DashboardTab;
}

export const UserDashboard: React.FC<UserDashboardProps> = ({
  user,
  onNavigatePage,
  onLogout,
  onUserUpdate,
  initialTab
}) => {
  const { language, dir, t } = useLanguage();
  const chartTheme = useChartTheme();
  const isFa = language === 'fa';
  const [dbTick, setDbTick] = useState(0);

  useEffect(() => {
    const handleDbUpdate = () => {
      setDbTick((prev) => prev + 1);
    };
    window.addEventListener('tgex_database_updated', handleDbUpdate);
    window.addEventListener('tgex_db_updated', handleDbUpdate);
    return () => {
      window.removeEventListener('tgex_database_updated', handleDbUpdate);
      window.removeEventListener('tgex_db_updated', handleDbUpdate);
    };
  }, []);

  const relationalData = useMemo(() => {
    return databaseService.getUserRelationalData(user.id || user.email);
  }, [user.id, user.email, dbTick]);

  const totalNet = relationalData ? relationalData.totalNetworkCount : (user.totalNetworkCount ?? 0);
  const activeNet = relationalData ? relationalData.activeNetworkCount : (user.activeNetworkCount ?? 0);
  const inactiveNet = relationalData ? relationalData.inactiveNetworkCount : Math.max(0, totalNet - activeNet);
  const directNet = relationalData ? relationalData.directReferralsCount : (user.directReferralsCount ?? 0);
  const indirectNet = Math.max(0, totalNet - directNet);
  const totalEarn = relationalData ? relationalData.totalEarningsUsdt : (user.totalEarningsUsdt ?? 0);
  const currentMonthEarn = relationalData ? relationalData.currentMonthEarningsUsdt : (user.currentMonthEarningsUsdt ?? 0);
  const netProfit = relationalData ? relationalData.networkProfitUsdt : (user.networkProfitUsdt ?? 0);
  const netVolume = relationalData ? relationalData.networkVolumeUsdt : (user.networkVolumeUsdt ?? 0);
  const activityRate = totalNet > 0 ? ((activeNet / totalNet) * 100).toFixed(1) : '0';

  const userReferralCode = formatReferralCode(
    user.referralCode ||
    relationalData?.user?.referralCode ||
    user.id ||
    'DX-482917'
  );
  const userPlacementId = user.placementParentId || relationalData?.user?.placementParentId || '—';

  const currentRankObj = rankService.getUserCurrentRank(user);
  const activeRankDisplayName =
    currentRankObj.name + (isFa ? ` (${currentRankObj.farsiName.split(' ')[0]})` : '');
  const accessibleLayerCount = getAccessibleLocalLayerCount(
    currentRankObj.id,
    relationalData?.user?.id || user.id,
    relationalData?.user?.email || user.email
  );

  const callexDeposits =
    relationalData?.user?.callexDepositsUsdt ?? user.callexDepositsUsdt ?? relationalData?.user?.volumeUsdt ?? user.networkVolumeUsdt ?? 0;
  const callexProfit =
    relationalData?.user?.callexCopyProfitUsdt ?? user.callexCopyProfitUsdt ?? relationalData?.user?.profitUsdt ?? 0;
  const callexWeekProfit =
    relationalData?.user?.callexWeekProfitUsdt ?? user.callexWeekProfitUsdt ?? user.profitUsdt ?? 0;
  // «سود هفته»: تفاضل سود تجمعیِ کلکس از هفتهٔ گذشته تاکنون (سود کل الان − سود کل تا هفتهٔ گذشته).
  const callexWeeklyProfit =
    relationalData?.user?.callexWeeklyProfitUsdt ?? user.callexWeeklyProfitUsdt ?? callexWeekProfit ?? 0;
  // «سود هفتگی تجمعی»: مجموع سود همه هفته‌های ثبت‌شده (هفته ۱ + هفته ۲ + ...).
  const callexWeeklyTotalProfit =
    relationalData?.user?.callexWeeklyTotalProfitUsdt ??
    user.callexWeeklyTotalProfitUsdt ??
    callexProfit ??
    0;
  const callexBalance =
    relationalData?.user?.callexTotalBalanceUsdt ??
    user.callexTotalBalanceUsdt ??
    Math.round((callexDeposits + callexProfit) * 100) / 100;
  const accountMode = relationalData?.user?.accountMode || user.accountMode || 'live';
  const callexRegistered = relationalData?.user?.callexRegistered ?? user.callexRegistered;
  const callexSyncedAt = relationalData?.user?.callexSyncedAt || user.callexSyncedAt;

  const viewerGlobalPosNumber = resolveGlobalPositionNumber({
    globalPosition: (relationalData?.user as any)?.globalPosition || (user as any).globalPosition,
    placementDepth: (relationalData?.user as any)?.placementDepth ?? (user as any).placementDepth,
    placementStatus: (relationalData?.user as any)?.placementStatus || (user as any).placementStatus,
    level: relationalData?.user?.level || user.networkLevel
  } as any);
  const viewerGlobalPosLetter = viewerGlobalPosNumber > 0 ? globalPositionLetterFromNumber(viewerGlobalPosNumber) : '';
  const viewerGlobalLabel = viewerGlobalPosLetter
    ? formatGlobalPositionLabel(viewerGlobalPosLetter, viewerGlobalPosNumber, isFa)
    : '';

  const activeUser = {
    ...user,
    fullName:
      user.fullName ||
      relationalData?.user?.fullName ||
      user.email?.split('@')[0] ||
      t('dash.overview.welcome'),
    username: user.username || relationalData?.user?.username || user.email?.split('@')[0] || 'user',
    rankName: activeRankDisplayName || relationalData?.user?.rank || user.rankName || t('dash.overview.rank_default'),
    rankTier: currentRankObj.id,
    networkLevel: relationalData?.user?.level || user.networkLevel || t('dash.overview.level_default'),
    globalPosition: viewerGlobalPosLetter,
    globalPositionNumber: viewerGlobalPosNumber,
    placementStatus: (((relationalData?.user as any)?.placementStatus || (user as any).placementStatus || 'ACTIVE') as 'PENDING_PLACEMENT' | 'ACTIVE'),
    placementDepth: ((relationalData?.user as any)?.placementDepth ?? (user as any).placementDepth ?? null) as number | null,
    referralCode: userReferralCode,
    placementParentId: userPlacementId,
    totalNetworkCount: totalNet,
    activeNetworkCount: activeNet,
    inactiveNetworkCount: inactiveNet,
    directReferralsCount: directNet,
    totalEarningsUsdt: totalEarn,
    currentMonthEarningsUsdt: currentMonthEarn,
    networkProfitUsdt: netProfit,
    networkVolumeUsdt: netVolume,
    accountMode,
    callexDepositsUsdt: callexDeposits,
    callexCopyProfitUsdt: callexProfit,
    callexWeekProfitUsdt: callexWeekProfit,
    callexWeeklyProfitUsdt: callexWeeklyProfit,
    callexWeeklyTotalProfitUsdt: callexWeeklyTotalProfit,
    callexTotalBalanceUsdt: callexBalance,
    callexRegistered,
    callexSyncedAt
  };

  const [activeTab, setActiveTab] = useState<DashboardTab>(initialTab || 'overview');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  const [copiedCode, setCopiedCode] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isSyncingCallex, setIsSyncingCallex] = useState(false);
  const [callexSyncFeedback, setCallexSyncFeedback] = useState<string | null>(null);
  const liveSyncInFlightRef = useRef(false);

  // Listen for real-time user updates triggered by admin actions
  useEffect(() => {
    const handleUserUpdateEvent = (e: any) => {
      const detail = e.detail;
      if (detail && (detail.id === user.id || detail.email?.toLowerCase() === user.email?.toLowerCase())) {
        setTimeout(() => {
          onUserUpdate({
            ...user,
            ...detail
          });
        }, 0);
      }
    };

    window.addEventListener('tgex_user_updated', handleUserUpdateEvent);

    return () => {
      window.removeEventListener('tgex_user_updated', handleUserUpdateEvent);
    };
  }, [user, onUserUpdate]);

  const handleSyncCallex = async (silent = false) => {
    if (!activeUser.email || activeUser.accountMode === 'test' || liveSyncInFlightRef.current) return;
    liveSyncInFlightRef.current = true;
    setIsSyncingCallex(true);
    if (!silent) setCallexSyncFeedback(null);
    try {
      // Live mode: refresh deposits / Callex account balance only. Copy-trading
      // profit and weekly profit are updated solely by the admin weekly sync.
      const res = await callexService.fetchUserSummary(activeUser.email);
      if (res.success && res.data && res.registered) {
        const updatedDb = databaseService.applyCallexLiveSnapshot(activeUser.email, {
          total_deposits: res.data.total_deposits,
          total_balance: res.data.total_balance,
          registered: res.registered,
          syncedAt: res.syncedAt
        });
        const nextUser: User = {
          ...user,
          accountMode: 'live',
          networkVolumeUsdt: updatedDb?.volumeUsdt ?? res.data.total_deposits,
          callexDepositsUsdt: updatedDb?.callexDepositsUsdt ?? res.data.total_deposits,
          callexCopyProfitUsdt:
            updatedDb?.callexCumulativeProfitUsdt ??
            updatedDb?.callexCopyProfitUsdt ??
            user.callexCopyProfitUsdt ??
            0,
          callexWeekProfitUsdt: updatedDb?.callexWeekProfitUsdt ?? user.callexWeekProfitUsdt ?? 0,
          callexWeeklyProfitUsdt: updatedDb?.callexWeeklyProfitUsdt ?? user.callexWeeklyProfitUsdt ?? 0,
          callexWeeklyTotalProfitUsdt:
            updatedDb?.callexWeeklyTotalProfitUsdt ?? user.callexWeeklyTotalProfitUsdt ?? 0,
          callexTotalBalanceUsdt: updatedDb?.callexTotalBalanceUsdt ?? res.data.total_balance,
          callexRegistered: res.registered,
          callexSyncedAt: res.syncedAt,
          totalEarningsUsdt: updatedDb?.totalEarningsUsdt ?? user.totalEarningsUsdt,
          currentMonthEarningsUsdt: updatedDb?.currentMonthEarningsUsdt ?? user.currentMonthEarningsUsdt
        };
        onUserUpdate(nextUser);
        setDbTick((prev) => prev + 1);
        if (!silent) {
          setCallexSyncFeedback(
            isFa
              ? 'اطلاعات حساب و واریز از کلکس همگام‌سازی شد (سود کپی‌ترید هفتگی توسط مدیریت به‌روزرسانی می‌شود)'
              : 'Account and deposit info synced from Callex (copy-trading profit updates weekly via admin sync)'
          );
          setTimeout(() => setCallexSyncFeedback(null), 4000);
        }
      } else if (!silent) {
        setCallexSyncFeedback(
          res.success && !res.registered
            ? isFa
              ? 'حساب در کلکس ثبت نشده است'
              : 'Not registered on Callex'
            : res.message || (isFa ? 'خطا در ارتباط با کلکس' : 'Callex sync failed')
        );
        setTimeout(() => setCallexSyncFeedback(null), 4000);
      }
    } catch {
      if (!silent) {
        setCallexSyncFeedback(isFa ? 'خطا در ارتباط با کلکس' : 'Callex sync failed');
        setTimeout(() => setCallexSyncFeedback(null), 4000);
      }
    } finally {
      liveSyncInFlightRef.current = false;
      setIsSyncingCallex(false);
    }
  };

  // Every dashboard visit refreshes live deposit/account info from Callex.
  // Profit fields stay untouched until the admin weekly sync runs.
  useEffect(() => {
    if (accountMode !== 'test' && user.email) {
      void handleSyncCallex(true);
    }
  }, [user.email, accountMode]);

  const referralCode = activeUser.referralCode;
  const placementCode = activeUser.placementParentId;

  const directReferralsList = useMemo(() => {
    if (!relationalData || !relationalData.directReferrals) return [];
    return relationalData.directReferrals.map((ref) => {
      const globalNumber = resolveGlobalPositionNumber(ref as any);
      const globalLetter = globalNumber > 0 ? globalPositionLetterFromNumber(globalNumber) : '';
      const globalLabel = globalLetter
        ? formatGlobalPositionCode(globalLetter, globalNumber)
        : '—';
      return {
        id: ref.id,
        name: ref.fullName,
        email: ref.email,
        joinDate: ref.registrationDate,
        level: ref.level || (isFa ? 'سطح ۱ (Level A)' : 'Level A'),
        globalPositionLabel: globalLabel,
        volumeUsdt: ref.volumeUsdt || 0,
        commissionEarnedUsdt: Math.round((ref.profitUsdt || 0) * (DIRECT_REFERRAL_BONUS_PERCENT / 100) * 100) / 100
      };
    });
  }, [relationalData, isFa]);

  const userActivities = useMemo(() => {
    const items: Array<{ id: string; title: string; description: string; timeAgo: string; amount?: string }> = [];
    if (callexSyncedAt) {
      items.push({
        id: 'act_callex_sync',
        title: accountMode === 'test'
          ? isFa ? 'حساب آزمایشی (Test Mode)' : 'Test Mode Account'
          : isFa ? 'همگام‌سازی زنده کلکس (Callex)' : 'Live Callex Sync',
        description:
          accountMode === 'test'
            ? isFa
              ? `واریزی تست: $${callexDeposits.toLocaleString()} · سود: $${callexProfit.toLocaleString()}`
              : `Test Deposits: $${callexDeposits.toLocaleString()} · Profit: $${callexProfit.toLocaleString()}`
            : callexRegistered
              ? isFa
                ? `موجودی کل کلکس: $${callexBalance.toLocaleString()} (واریز: $${callexDeposits.toLocaleString()} · سود کپی‌ترید: $${callexProfit.toLocaleString()})`
                : `Callex Balance: $${callexBalance.toLocaleString()} (Deposits: $${callexDeposits.toLocaleString()} · Copy-Trade Profit: $${callexProfit.toLocaleString()})`
              : isFa
                ? 'ایمیل شما در کلکس ثبت نشده است — موجودی فعلی $0.00 می‌باشد.'
                : 'Email not registered on Callex — balance defaults to $0.00.',
        timeAgo: callexSyncedAt.slice(0, 16).replace('T', ' '),
        amount: `$${callexBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
      });
    }
    if (directReferralsList.length > 0) {
      directReferralsList.slice(0, 4).forEach((d, idx) => {
        items.push({
          id: `act_${d.id}_${idx}`,
          title: isFa ? `عضو مستقیم جدید: ${d.name}` : `Direct Referral: ${d.name}`,
          description: d.email,
          timeAgo: d.joinDate,
          amount: d.commissionEarnedUsdt > 0 ? `+$${d.commissionEarnedUsdt.toFixed(2)}` : undefined
        });
      });
      return items;
    }
    items.push(
      {
        id: 'act_user_welcome',
        title: t('dash.overview.activity.welcome_title'),
        description: t('dash.overview.activity.welcome_desc')
          .replace('{level}', activeUser.networkLevel || '')
          .replace('{sponsor}', formatReferralCode(user.sponsorId || 'DX-482917'))
          .replace('{placement}', placementCode),
        timeAgo: t('dash.overview.activity.just_now'),
        amount: undefined
      },
      {
        id: 'act_user_referral',
        title: t('dash.overview.activity.referral_title'),
        description: t('dash.overview.activity.referral_desc').replace('{code}', referralCode),
        timeAgo: t('dash.overview.activity.today'),
        amount: undefined
      }
    );
    return items;
  }, [directReferralsList, activeUser.networkLevel, user.sponsorId, placementCode, referralCode, isFa, callexSyncedAt, callexBalance, callexDeposits, callexProfit, callexRegistered, accountMode]);

  const dynamic20Levels = useMemo(() => {
    if (relationalData?.relative20Levels?.dashboardCards) {
      return relationalData.relative20Levels.dashboardCards;
    }
    // Commission matrix fallback: layers are relative to the viewer (owner =
    // 0/20 outside the matrix; first placed member = layer 1 / local 1/20).
    // NEVER derived from the viewer's Global Position.
    return DASHBOARD_20_LEVELS.map((lvl) => ({
      ...lvl,
      users: 0,
      activeUsers: 0,
      commission: 0,
      status: lvl.levelNumber === 1 ? 'active' : 'locked'
    }));
  }, [relationalData]);

  // Real weekly earnings series pulled from the SQL commission ledger (grouped by ISO week period)
  const [ledgerRows, setLedgerRows] = useState<Array<{ periodKey: string; sourceType: string; amountUsdt: number }>>([]);
  const ledgerBeneficiaryId = relationalData?.user?.id || user.id;

  useEffect(() => {
    let cancelled = false;
    if (!ledgerBeneficiaryId) return;
    (async () => {
      const res: any = await dbClient.ledger(ledgerBeneficiaryId);
      if (cancelled) return;
      const rows = Array.isArray(res?.data) ? res.data : [];
      setLedgerRows(rows.map((r: any) => ({
        periodKey: String(r.periodKey || ''),
        sourceType: String(r.sourceType || ''),
        amountUsdt: Number(r.amountUsdt) || 0
      })));
    })();
    return () => { cancelled = true; };
  }, [ledgerBeneficiaryId, dbTick]);

  const earningsSeries = useMemo(() => {
    const byPeriod = new Map<string, { matrix: number; direct: number }>();
    for (const r of ledgerRows) {
      if (!r.periodKey) continue;
      const bucket = byPeriod.get(r.periodKey) || { matrix: 0, direct: 0 };
      if (r.sourceType === 'direct_referral') bucket.direct += r.amountUsdt;
      else bucket.matrix += r.amountUsdt;
      byPeriod.set(r.periodKey, bucket);
    }
    const recentPeriods = Array.from(byPeriod.keys()).sort().slice(-6);
    return recentPeriods.map((period) => {
      const b = byPeriod.get(period)!;
      return {
        period,
        matrix: Math.round(b.matrix * 100) / 100,
        direct: Math.round(b.direct * 100) / 100
      };
    });
  }, [ledgerRows]);

  // Average week-over-week growth computed strictly from the real ledger series
  const averageGrowthPct = useMemo(() => {
    const totals = earningsSeries.map((d) => d.matrix + d.direct);
    const rates: number[] = [];
    for (let i = 1; i < totals.length; i++) {
      if (totals[i - 1] > 0) rates.push(((totals[i] - totals[i - 1]) / totals[i - 1]) * 100);
    }
    if (rates.length === 0) return null;
    return Math.round((rates.reduce((a, b) => a + b, 0) / rates.length) * 10) / 10;
  }, [earningsSeries]);

  const fallbackCopy = (text: string) => {
    try {
      const textArea = document.createElement('textarea');
      textArea.value = text;
      textArea.style.position = 'fixed';
      textArea.style.opacity = '0';
      textArea.style.left = '-9999px';
      document.body.appendChild(textArea);
      textArea.focus();
      textArea.select();
      document.execCommand('copy');
      document.body.removeChild(textArea);
    } catch (e) {
      console.warn('Clipboard fallback error:', e);
    }
  };

  const copyToClipboard = (text: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => {
          fallbackCopy(text);
        });
      } else {
        fallbackCopy(text);
      }
    } catch {
      fallbackCopy(text);
    }
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const activeTabTitle: Record<DashboardTab, string> = {
    overview: t('dash.nav.overview'),
    network: t('dash.nav.network'),
    referrals: t('dash.nav.referrals'),
    levels: t('dash.nav.levels'),
    earnings: t('dash.nav.earnings'),
    withdrawals: t('dash.nav.withdrawals'),
    rank: t('dash.nav.rank'),
    'copy-trading': isFa ? 'کپی تریدینگ' : 'Copy Trading',
    security: isFa ? 'پروفایل و امنیت' : 'Profile & Security',
    notifications: t('dash.nav.notifications'),
    'support-tickets': t('dash.nav.support_tickets', isFa ? 'تیکت‌های پشتیبانی' : 'Support Tickets'),
    ads: t('dash.nav.ads', isFa ? 'تبلیغات و بورد شخصی' : 'Ads & Personal Board'),
    education: t('dash.nav.education', isFa ? 'آموزش‌ها' : 'Education'),
    settings: t('dash.nav.settings', isFa ? 'تنظیمات' : 'Settings'),
    profile: isFa ? 'پروفایل' : 'Profile'
  };

  const directCapacityPct = Math.min(100, Math.round((directNet / 20) * 100));

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-[#05070A] text-slate-100 flex flex-col md:flex-row w-full min-w-0" dir={dir}>
      {/* Docked Sidebar */}
      <DashboardSidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={activeUser}
        onLogout={onLogout}
        isOpenMobile={isMobileMenuOpen}
        onCloseMobile={() => setIsMobileMenuOpen(false)}
        onNavigatePage={onNavigatePage}
        isCollapsed={isSidebarCollapsed}
        onToggleCollapse={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
      />

      {/* Main Workspace Canvas */}
      <div className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 pt-0 pb-6 md:py-7">
        <div className="max-w-[1320px] mx-auto space-y-6">
          {/* Mobile Bar — sticky directly below mobile navbar, with sidebar toggle aligned directly below navbar collapse button */}
          <div className="md:hidden sticky top-[73px] z-40 -mx-4 sm:-mx-6 px-4 sm:px-6 py-2.5 bg-[#070A11]/95 backdrop-blur-xl border-b border-white/[0.08] shadow-lg shadow-black/40 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
              <span className="font-semibold text-sm text-white truncate">
                {activeTabTitle[activeTab]}
              </span>
              <span className="text-[11px] text-blue-400 font-mono shrink-0" dir="ltr">
                @{activeUser.username} · {viewerGlobalLabel || '—'}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 hover:text-white transition cursor-pointer shrink-0"
              aria-label={isFa ? 'باز کردن منوی داشبورد' : 'Open Dashboard Menu'}
              title={isFa ? 'منوی داشبورد' : 'Dashboard Menu'}
            >
              <PanelLeftOpen className="w-4 h-4 text-blue-400" />
              <span className="text-[11px] font-semibold">
                {isFa ? 'منوی داشبورد' : 'Sidebar'}
              </span>
            </button>
          </div>

          {/* Clean Top Workspace Header (Zero-Pill, Unboxed Metadata + 2 Actions) */}
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-5 border-b border-white/[0.08]">
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-11 h-11 rounded-xl bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center text-base font-black text-white font-mono shrink-0">
                {activeUser.fullName ? activeUser.fullName[0] : 'T'}
              </div>

              <div className="min-w-0 space-y-1">
                <div className="flex items-center gap-2 text-xs text-slate-400">
                  <span>{t('dash.nav.title')}</span>
                  <span aria-hidden="true">/</span>
                  <span className="text-slate-200 font-medium">{activeTabTitle[activeTab]}</span>
                </div>
                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                  <h1 className="text-lg sm:text-xl font-bold text-white tracking-tight truncate">
                    {activeUser.fullName}
                  </h1>
                  <span className="px-2 py-0.5 rounded-lg bg-blue-500/10 border border-blue-500/25 text-[11px] font-mono text-blue-300" dir="ltr" title={isFa ? 'نام کاربری انتخابی شما' : 'Your chosen username'}>
                    @{activeUser.username}
                  </span>
                  <span className="text-slate-600 hidden sm:inline" aria-hidden="true">·</span>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-400">
                    <span className="text-amber-300/90 font-medium">{activeUser.rankName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono text-blue-400">
                      {viewerGlobalLabel || '—'}
                    </span>
                    {user.sponsorName && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>
                          {isFa ? `حامی: ${user.sponsorName}` : `Sponsor: ${localizeBilingualLabel(user.sponsorName, isFa)}`}
                        </span>
                      </>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* At most 2 concise single-line actions */}
            <div className="flex items-center gap-2.5 shrink-0 flex-wrap sm:flex-nowrap">
              {activeUser.placementStatus !== 'PENDING_PLACEMENT' && (
              <button
                type="button"
                onClick={() => copyToClipboard(referralCode)}
                className="px-3.5 py-2 rounded-lg bg-[#0B0F17] hover:bg-slate-800/80 border border-white/10 text-xs font-medium text-slate-200 flex items-center gap-2 transition whitespace-nowrap shrink-0 cursor-pointer"
              >
                {copiedCode ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <Copy className="w-3.5 h-3.5 text-blue-400" />
                )}
                <span>
                  {copiedCode
                    ? t('dash.overview.invite.copied')
                    : isFa
                      ? 'کپی کد معرف'
                      : 'Copy Referral Code'}
                </span>
              </button>
              )}

              {activeTab !== 'withdrawals' && (
                <button
                  type="button"
                  onClick={() => setActiveTab('withdrawals')}
                  className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white flex items-center gap-2 transition whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Wallet className="w-3.5 h-3.5" />
                  <span>{t('dash.nav.withdrawals')}</span>
                </button>
              )}
            </div>
          </header>

          {/* Pending Placement banner — the sponsor has not assigned this member's seat yet */}
          {activeUser.placementStatus === 'PENDING_PLACEMENT' && (
            <div
              data-testid="pending-placement-banner"
              className="flex items-start gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-400/25 text-amber-100"
            >
              <Clock className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
              <div className="text-xs sm:text-sm leading-6">
                <div className="font-bold text-amber-200 mb-0.5">
                  {isFa ? 'جایگاه کمیسیون‌دهی شما در حال تعیین است' : 'Your commission placement is being assigned'}
                </div>
                <p>
                  {isFa
                    ? 'جایگاه کمیسیون‌دهی شما توسط فرد بالادستی در حال تعیین است. پس از تعیین جایگاه، ساختار شبکه و وضعیت کمیسیون شما به‌روزرسانی خواهد شد.'
                    : 'Your commission seat is being assigned by your sponsor. Once the placement is confirmed, your network structure and commission status will be updated.'}
                </p>
              </div>
            </div>
          )}

          {/* Animated Tab Views */}
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
              className="w-full min-w-0"
            >
              {/* TAB 1: OVERVIEW */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  {/* Pending Referrals — sponsor assigns seats for new sign-ups */}
                  <PendingReferralsSection user={activeUser} />

                  {/* 4 High-Signal Primary KPIs */}
                  <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
                    {/* KPI 1: Callex Account Balance (Live Deposits + Copy-Trade Profit) */}
                    <div className="p-5 rounded-2xl bg-[#0B0F17] border border-white/[0.08] flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="truncate">
                          {accountMode === 'test'
                            ? isFa ? 'موجودی تستی حساب (Test)' : 'Test Account Balance'
                            : isFa ? 'موجودی کل حساب کلکس' : 'Callex Account Balance'}
                        </span>
                        {accountMode !== 'test' ? (
                          <button
                            type="button"
                            onClick={() => handleSyncCallex(false)}
                            disabled={isSyncingCallex}
                            title={isFa ? 'همگام‌سازی با کلکس' : 'Sync with Callex'}
                            className="text-cyan-400 hover:text-cyan-300 transition cursor-pointer disabled:opacity-50 shrink-0"
                          >
                            <RefreshCw className={`w-4 h-4 ${isSyncingCallex ? 'animate-spin' : ''}`} />
                          </button>
                        ) : (
                          <Wallet className="w-4 h-4 text-amber-400 shrink-0" />
                        )}
                      </div>
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="text-2xl sm:text-[26px] font-bold text-white font-mono tabular-nums" dir="ltr">
                          ${callexBalance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        <span className={`text-[11px] font-mono ${accountMode === 'test' ? 'text-amber-400' : callexRegistered ? 'text-emerald-400' : 'text-slate-400'}`}>
                          {accountMode === 'test'
                            ? 'TEST'
                            : callexRegistered
                              ? 'Callex Live'
                              : isFa ? 'ثبت‌نشده' : 'Unlinked'}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 border-t border-white/[0.06] pt-2.5 space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono tabular-nums" dir="ltr" title={isFa ? 'پول اولیه واریز شده' : 'Initial deposit'}>
                            {isFa ? 'واریز اولیه:' : 'Dep:'} ${callexDeposits.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2 text-[10px] text-slate-500">
                          <span>{isFa ? 'واریز و موجودی: همگام‌سازی زنده' : 'Deposit & balance: live sync'}</span>
                          <span>{isFa ? 'سود کپی‌ترید: همگام‌سازی هفتگی' : 'Copy profit: weekly sync'}</span>
                        </div>
                      </div>
                      {callexSyncFeedback && (
                        <div className="text-[11px] text-cyan-300">{callexSyncFeedback}</div>
                      )}
                    </div>

                    {/* KPI 2: Total Network Commissions */}
                    <div className="p-5 rounded-2xl bg-[#0B0F17] border border-white/[0.08] flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>{t('dash.overview.stats.total_earnings')}</span>
                        <DollarSign className="w-4 h-4 text-emerald-400 shrink-0" />
                      </div>
                      <div className="text-2xl sm:text-[26px] font-bold text-white font-mono tabular-nums" dir="ltr">
                        ${activeUser.totalEarningsUsdt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-xs text-slate-400 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                        <span>{t('dash.overview.stats.current_month')}</span>
                        <span className="font-mono tabular-nums text-emerald-400 font-semibold" dir="ltr">
                          +${activeUser.currentMonthEarningsUsdt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>

                    {/* KPI 3: Network Copy-Trade Profit & Volume */}
                    <div className="p-5 rounded-2xl bg-[#0B0F17] border border-white/[0.08] flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>{t('dash.overview.stats.network_profit')}</span>
                        <TrendingUp className="w-4 h-4 text-blue-400 shrink-0" />
                      </div>
                      <div className="text-2xl sm:text-[26px] font-bold text-white font-mono tabular-nums" dir="ltr">
                        ${activeUser.networkProfitUsdt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-xs text-slate-400 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                        <span>{isFa ? 'سرمایه در گردش شبکه' : 'Network Capital'}</span>
                        <span className="font-mono tabular-nums text-slate-200 font-medium" dir="ltr">
                          ${activeUser.networkVolumeUsdt.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </span>
                      </div>
                    </div>

                    {/* KPI 3: Network Members */}
                    <div className="p-5 rounded-2xl bg-[#0B0F17] border border-white/[0.08] flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>{t('dash.overview.stats.total_network')}</span>
                        <Users className="w-4 h-4 text-cyan-400 shrink-0" />
                      </div>
                      <div className="flex items-baseline gap-2.5">
                        <span className="text-2xl sm:text-[26px] font-bold text-white font-mono tabular-nums">
                          {activeUser.totalNetworkCount.toLocaleString(isFa ? 'fa-IR' : 'en-US')}
                        </span>
                        <span className="text-xs text-emerald-400 font-mono tabular-nums">
                          {activityRate}% {isFa ? 'فعال' : 'active'}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 flex items-center justify-between border-t border-white/[0.06] pt-2.5 font-mono tabular-nums">
                        <span>
                          {isFa
                            ? `مستقیم: ${directNet.toLocaleString('fa-IR')}`
                            : `Direct: ${directNet}`}
                        </span>
                        <span>
                          {isFa
                            ? `غیرمستقیم: ${indirectNet.toLocaleString('fa-IR')}`
                            : `Indirect: ${indirectNet}`}
                        </span>
                      </div>
                    </div>

                    {/* KPI 4: Rank & Level Capacity */}
                    <div className="p-5 rounded-2xl bg-[#0B0F17] border border-white/[0.08] flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span>{t('dash.overview.stats.rank_level')}</span>
                        <Layers className="w-4 h-4 text-amber-400 shrink-0" />
                      </div>
                      <div className="text-xl sm:text-2xl font-bold text-white truncate">
                        {viewerGlobalLabel || '—'}
                      </div>
                      <div className="text-xs text-slate-400 flex items-center justify-between border-t border-white/[0.06] pt-2.5">
                        <span className="truncate text-amber-300/90 font-medium">{activeUser.rankName}</span>
                        <span className="font-mono tabular-nums text-slate-300 shrink-0">
                          {directNet}/20 {isFa ? 'جایگاه' : 'slots'}
                        </span>
                      </div>
                    </div>
                  </section>

                  {/* Callex Copy-Trading Profit Breakdown: total, cumulative weekly, current week */}
                  <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {/* Total Copy-Trading Profit */}
                    <div className="p-5 rounded-2xl bg-[#0B0F17] border border-white/[0.08] flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="truncate">
                          {isFa ? 'سود کل کپی‌ترید' : 'Total Copy-Trading Profit'}
                        </span>
                        <TrendingUp className="w-4 h-4 text-emerald-400 shrink-0" />
                      </div>
                      <div className="text-2xl sm:text-[26px] font-bold text-emerald-400 font-mono tabular-nums" dir="ltr">
                        ${callexProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-[11px] text-slate-400 border-t border-white/[0.06] pt-2.5 leading-relaxed">
                        {isFa
                          ? 'سود تجمعی کپی‌ترید کلکس — با همگام‌سازی هفتگی مدیریت به‌روزرسانی می‌شود.'
                          : 'Cumulative Callex copy-trading profit — updated by the admin weekly sync.'}
                      </div>
                    </div>

                    {/* Cumulative Weekly Profit */}
                    <div className="p-5 rounded-2xl bg-[#0B0F17] border border-white/[0.08] flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="truncate">
                          {isFa ? 'سود هفتگی تجمعی' : 'Cumulative Weekly Profit'}
                        </span>
                        <Layers className="w-4 h-4 text-cyan-400 shrink-0" />
                      </div>
                      <div className="text-2xl sm:text-[26px] font-bold text-cyan-300 font-mono tabular-nums" dir="ltr">
                        ${callexWeeklyTotalProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-[11px] text-slate-400 border-t border-white/[0.06] pt-2.5 leading-relaxed">
                        {isFa
                          ? 'مجموع سود هفته‌های ثبت‌شده (هفته ۱ + هفته ۲ + هفته ۳ + ...)'
                          : 'Sum of recorded weeks (Week 1 + Week 2 + Week 3 + ...)'}
                      </div>
                    </div>

                    {/* Current Week Profit */}
                    <div className="p-5 rounded-2xl bg-[#0B0F17] border border-white/[0.08] flex flex-col justify-between gap-3">
                      <div className="flex items-center justify-between text-xs text-slate-400">
                        <span className="truncate">
                          {isFa ? 'سود هفته جاری' : 'Current Week Profit'}
                        </span>
                        <Clock className="w-4 h-4 text-amber-400 shrink-0" />
                      </div>
                      <div className="text-2xl sm:text-[26px] font-bold text-amber-300 font-mono tabular-nums" dir="ltr">
                        +${callexWeeklyProfit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </div>
                      <div className="text-[11px] text-slate-400 border-t border-white/[0.06] pt-2.5 leading-relaxed">
                        {isFa
                          ? 'سود ثبت‌شده در هفته جاری (از آخرین همگام‌سازی هفتگی)'
                          : 'Profit recorded in the current week (since the last weekly sync)'}
                      </div>
                    </div>
                  </section>

                  {/* Hybrid Network Tree — upline, referral code/link, network KPIs */}
                  <HybridNetworkTreeCard
                    user={activeUser}
                    onOpenNetwork={() => setActiveTab('network')}
                  />

                  {/* 12-Column Main Bento Workspace: Chart (8) + Invite & Activity (4) */}
                  <section className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-stretch">
                    {/* Earnings Chart (8 cols) */}
                    <div className="xl:col-span-8 p-5 sm:p-6 rounded-2xl bg-[#0B0F17] border border-white/[0.08] flex flex-col justify-between space-y-5">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div>
                          <h2 className="text-base font-bold text-white">{t('dash.overview.chart.title')}</h2>
                          <p className="text-xs text-slate-400 mt-0.5">{t('dash.overview.chart.desc')}</p>
                        </div>

                        <div className="flex items-center gap-4 text-xs text-slate-300">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-0.5 bg-blue-500 inline-block" />
                            {t('dash.overview.chart.matrix')}
                          </span>
                          <span className="flex items-center gap-1.5">
                            <span className="w-2.5 h-0.5 bg-cyan-400 inline-block" />
                            {t('dash.overview.chart.direct')}
                          </span>
                          <span
                            className={`font-mono tabular-nums font-semibold ${
                              averageGrowthPct === null
                                ? 'text-slate-500'
                                : averageGrowthPct >= 0
                                  ? 'text-emerald-400'
                                  : 'text-rose-400'
                            }`}
                          >
                            {averageGrowthPct === null
                              ? (isFa ? 'داده کافی برای رشد نیست' : 'No growth data yet')
                              : `${averageGrowthPct >= 0 ? '+' : ''}${averageGrowthPct}% ${isFa ? 'میانگین رشد ماهانه' : 'Avg Monthly Growth'}`}
                          </span>
                        </div>
                      </div>

                      <div className="h-72 w-full relative" dir="ltr">
                        {earningsSeries.length === 0 && (
                          <div className="absolute inset-0 z-10 flex items-center justify-center text-center px-6">
                            <p className="text-xs text-slate-500">
                              {isFa
                                ? 'هنوز داده کمیسیون واقعی ثبت نشده است. پس از به‌روزرسانی سود ماهانه، نمودار پر خواهد شد.'
                                : 'No real commission data recorded yet. The chart populates once monthly profits are synced.'}
                            </p>
                          </div>
                        )}
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart data={earningsSeries} margin={{ top: 8, right: 12, left: -16, bottom: 0 }}>
                            <defs>
                              <linearGradient id="colorMatrix" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.32} />
                                <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                              </linearGradient>
                              <linearGradient id="colorDirect" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#06b6d4" stopOpacity={0.28} />
                                <stop offset="95%" stopColor="#06b6d4" stopOpacity={0} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} vertical={false} />
                            <XAxis
                              dataKey="period"
                              stroke={chartTheme.axis}
                              tick={{ fontSize: 11, fill: chartTheme.axis }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <YAxis
                              stroke={chartTheme.axis}
                              tick={{ fontSize: 11, fill: chartTheme.axis }}
                              axisLine={false}
                              tickLine={false}
                            />
                            <Tooltip
                              contentStyle={{
                                ...chartTheme.tooltip,
                                borderRadius: '10px'
                              }}
                            />
                            <Area
                              type="monotone"
                              dataKey="matrix"
                              name={t('dash.overview.chart.matrix')}
                              stroke="#3b82f6"
                              strokeWidth={2}
                              fillOpacity={1}
                              fill="url(#colorMatrix)"
                            />
                            <Area
                              type="monotone"
                              dataKey="direct"
                              name={t('dash.overview.chart.direct')}
                              stroke="#06b6d4"
                              strokeWidth={2}
                              fillOpacity={1}
                              fill="url(#colorDirect)"
                            />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    </div>

                    {/* Unified Invite & Activity Side Column (4 cols) */}
                    <div className="xl:col-span-4 rounded-2xl bg-[#0B0F17] border border-white/[0.08] divide-y divide-white/[0.07] flex flex-col justify-between">
                      {/* Invite & Capacity Section */}
                      <div className="p-5 sm:p-6 space-y-4">
                        <div className="flex items-center justify-between gap-2">
                          <h2 className="text-sm font-bold text-white">{t('dash.overview.invite.title')}</h2>
                          <span className="text-xs font-mono tabular-nums text-blue-400">
                            {directNet}/20
                          </span>
                        </div>

                        {/* Frontline capacity indicator */}
                        <div className="space-y-1.5">
                          <div className="h-1.5 w-full bg-slate-800/80 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full transition-all duration-300"
                              style={{ width: `${directCapacityPct}%` }}
                            />
                          </div>
                          <p className="text-[11px] text-slate-400">
                            {isFa
                              ? 'ظرفیت معرفی مستقیم لایه اول (پس از ۲۰ نفر، سرریز خودکار فعال می‌شود).'
                              : 'Layer 1 direct slots (auto-spillover activates after 20 direct invites).'}
                          </p>
                        </div>

                        {/* Referral Code input — locked until the sponsor assigns a seat */}
                        {activeUser.placementStatus === 'PENDING_PLACEMENT' ? (
                          <div className="p-3 rounded-xl bg-amber-500/5 border border-amber-500/25 space-y-1.5">
                            <div className="text-[11px] font-bold text-amber-300">
                              {isFa ? 'کد معرف شما پس از تأیید جایگاه فعال می‌شود' : 'Referral code activates after your placement is confirmed'}
                            </div>
                            <p className="text-[10px] text-slate-400 leading-relaxed">
                              {isFa
                                ? 'تا زمانی که اسپانسر یا مدیریت جایگاه شما را تعیین نکرده، کد معرف و لینک دعوت شما غیرفعال است.'
                                : 'Until your sponsor (or an admin) assigns your seat, your referral code and invite link stay disabled.'}
                            </p>
                          </div>
                        ) : (
                        <div className="space-y-2.5 pt-1">
                          <div>
                            <label className="text-[11px] text-slate-400 block mb-1">
                              {t('dash.overview.invite.code_label')}
                            </label>
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                readOnly
                                value={referralCode}
                                dir="ltr"
                                className="w-full bg-slate-950/90 border border-white/10 rounded-lg px-3 py-1.5 text-sm font-bold text-white font-mono tracking-wider focus:outline-none"
                              />
                              <button
                                type="button"
                                onClick={() => copyToClipboard(referralCode)}
                                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs font-medium text-slate-200 border border-white/10 transition shrink-0 cursor-pointer"
                              >
                                {copiedCode ? t('dash.overview.invite.copied') : t('dash.overview.invite.copy_code_btn')}
                              </button>
                            </div>
                          </div>
                        </div>
                        )}
                      </div>

                      {/* Recent Activity List (Flat with hairline dividers) */}
                      <div className="p-5 sm:p-6 space-y-3 flex-1">
                        <div className="flex items-center justify-between">
                          <h3 className="text-sm font-bold text-white">{t('dash.overview.activity.title')}</h3>
                          <button
                            type="button"
                            onClick={() => setActiveTab('notifications')}
                            className="text-xs text-slate-400 hover:text-white transition cursor-pointer"
                          >
                            {isFa ? 'همه' : 'All'}
                          </button>
                        </div>

                        <div className="divide-y divide-white/[0.06]">
                          {userActivities.slice(0, 3).map((act) => (
                            <div key={act.id} className="py-2.5 first:pt-0 last:pb-0 space-y-0.5 text-xs">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-semibold text-slate-100 truncate">{act.title}</span>
                                {act.amount && (
                                  <span className="font-mono tabular-nums text-emerald-400 font-semibold shrink-0" dir="ltr">
                                    {act.amount}
                                  </span>
                                )}
                              </div>
                              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                                <span className="truncate">{act.description}</span>
                                <span className="shrink-0 text-slate-500 font-mono">{act.timeAgo}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Compact 20-Level Matrix Summary Strip */}
                  <section className="p-5 sm:p-6 rounded-2xl bg-[#0B0F17] border border-white/[0.08] space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h2 className="text-base font-bold text-white">{t('dash.overview.matrix.title')}</h2>
                        <p className="text-xs text-slate-400 mt-0.5">{t('dash.overview.matrix.desc')}</p>
                        <div className="mt-2 inline-flex flex-wrap items-center gap-2 text-[10px] font-mono">
                          <span className="px-2 py-0.5 rounded-lg bg-amber-500/15 text-amber-200 border border-amber-500/25 font-bold">
                            {isFa ? 'شما مالک شبکه محلی خود هستید' : 'You own your local network'}
                          </span>
                          <span className="px-2 py-0.5 rounded-lg bg-blue-500/15 text-blue-200 border border-blue-500/25 font-bold">
                            {isFa ? 'جایگاه محلی: ' : 'Local position: '}{formatLocalOwnerLabel(isFa)}
                          </span>
                          <span className="text-slate-500">
                            {isFa ? 'خارج از ماتریس ۲۰ لایه' : 'outside the 20-layer matrix'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveTab('levels')}
                        className="text-xs text-blue-400 hover:text-blue-300 font-semibold flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <span>{t('dash.overview.matrix.view_details')}</span>
                        {dir === 'rtl' ? <ChevronLeft className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                      </button>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-5 lg:grid-cols-10 gap-2.5">
                      {dynamic20Levels.slice(0, accessibleLayerCount).map((lvl) => (
                        <button
                          key={lvl.letter}
                          type="button"
                          onClick={() => setActiveTab('levels')}
                          className={`p-3 rounded-xl border text-start transition cursor-pointer ${
                            lvl.status === 'active'
                              ? 'bg-slate-950/70 border-white/[0.08] hover:border-blue-500/40'
                              : 'bg-slate-950/30 border-white/[0.04] opacity-55 hover:opacity-80'
                          }`}
                        >
                          <div className="flex items-center justify-between mb-2">
                            <span className="font-mono font-bold text-sm text-blue-400">{lvl.letter}</span>
                            <span className="text-[11px] font-mono text-slate-500">{formatLocalPositionLabel(lvl.levelNumber, lvl.letter, isFa)}</span>
                          </div>
                          <div className="text-xs font-mono tabular-nums font-semibold text-white" dir="ltr">
                            ${lvl.commission.toLocaleString()}
                          </div>
                          <div className="text-[11px] text-slate-400 font-mono tabular-nums mt-0.5">
                            {lvl.activeUsers}/{lvl.users} {isFa ? 'فعال' : 'act'}
                          </div>
                        </button>
                      ))}
                    </div>
                  </section>
                </div>
              )}

              {/* TAB 2: MY NETWORK */}
              {activeTab === 'network' && (
                <UserNetworkPage user={user} onNavigate={onNavigatePage} />
              )}

              {/* TAB 3: MY REFERRALS */}
              {activeTab === 'referrals' && (
                <div className="space-y-5">
                  <div className="p-5 sm:p-6 rounded-2xl bg-[#0B0F17] border border-white/[0.08]">
                    <PendingReferralsSection user={activeUser} compact />
                  </div>
                  <div className="p-5 sm:p-6 rounded-2xl bg-[#0B0F17] border border-white/[0.08] space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-white/[0.06]">
                    <div>
                      <h2 className="text-lg font-bold text-white">{t('dash.referrals.title')}</h2>
                      <p className="text-xs text-slate-400 mt-0.5">{t('dash.referrals.desc')}</p>
                    </div>
                    <span className="text-xs font-mono tabular-nums text-blue-400 font-semibold">
                      {t('dash.referrals.count_badge').replace('{count}', directReferralsList.length.toString())}
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className={`w-full text-xs ${isFa ? 'text-right' : 'text-left'}`}>
                      <thead className="text-slate-400 border-b border-white/[0.08]">
                        <tr>
                          <th className="py-3 px-3 font-medium">{t('dash.referrals.table.user')}</th>
                          <th className="py-3 px-3 font-medium">{t('dash.referrals.table.join_date')}</th>
                          <th className="py-3 px-3 font-medium">{isFa ? 'وضعیت حساب' : 'Status'}</th>
                          <th className="py-3 px-3 font-medium">{isFa ? 'جایگاه سراسری' : 'Global Position'}</th>
                          <th className="py-3 px-3 font-medium">{t('dash.referrals.table.volume')}</th>
                          <th className="py-3 px-3 font-medium">{t('dash.referrals.table.commission')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/[0.06]">
                        {directReferralsList.length === 0 ? (
                          <tr>
                            <td colSpan={6} className="py-14 text-center text-slate-400">
                              <div className="flex flex-col items-center justify-center space-y-3 max-w-sm mx-auto">
                                <UserPlus className="w-8 h-8 text-slate-600" />
                                <div className="text-sm font-semibold text-slate-200">
                                  {isFa ? 'هنوز کاربری با کد دعوت شما ثبت‌نام نکرده است' : 'No direct referrals registered yet'}
                                </div>
                                <p className="text-xs text-slate-500">
                                  {isFa
                                    ? 'کد معرف خود را به اشتراک بگذارید تا کاربران مستقیم شما در این جدول نمایش داده شوند.'
                                    : 'Share your referral code so direct members appear here and in your matrix.'}
                                </p>
                                {activeUser.placementStatus === 'PENDING_PLACEMENT' ? (
                                  <div className="text-[11px] text-amber-300 font-medium">
                                    {isFa ? 'کد معرف شما پس از تأیید جایگاه فعال می‌شود' : 'Your referral code activates after placement is confirmed'}
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => copyToClipboard(referralCode)}
                                    className="px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition cursor-pointer"
                                  >
                                    {copiedCode ? t('dash.overview.invite.copied') : isFa ? 'کپی کد معرف' : 'Copy Referral Code'}
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        ) : (
                          directReferralsList.map((ref) => (
                            <tr key={ref.id} className="hover:bg-white/[0.02] transition-colors">
                              <td className="py-3 px-3">
                                <div className="font-semibold text-white">{ref.name}</div>
                                <div className="text-[11px] text-slate-400 font-mono">{ref.email}</div>
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-slate-400">{ref.joinDate}</td>
                              <td className="py-3 px-3">
                                <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                                  <CheckCircle2 className="w-3.5 h-3.5" />
                                  {isFa ? 'فعال' : 'Active'}
                                </span>
                              </td>
                              <td className="py-3 px-3 font-mono text-blue-400">{ref.globalPositionLabel}</td>
                              <td className="py-3 px-3 font-mono tabular-nums text-white" dir="ltr">
                                ${ref.volumeUsdt.toLocaleString()}
                              </td>
                              <td className="py-3 px-3 font-mono tabular-nums text-emerald-400 font-semibold" dir="ltr">
                                +${ref.commissionEarnedUsdt}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                  </div>
                </div>
              )}

              {/* TAB 4: 20 LEVELS */}
              {activeTab === 'levels' && (
                <TwentyLevelsPage user={activeUser} onNavigate={onNavigatePage} isAuthenticatedViewer={true} />
              )}

              {/* TAB 5: EARNINGS */}
              {activeTab === 'earnings' && (
                <UserEarningsPage user={user} onNavigate={onNavigatePage} />
              )}

              {/* TAB 6: WITHDRAWALS */}
              {activeTab === 'withdrawals' && <UserWithdrawalsSection user={user} />}

              {/* TAB 7: RANK */}
              {activeTab === 'rank' && (
                <UserRankPage user={activeUser} onNavigate={onNavigatePage} onUserUpdate={onUserUpdate} />
              )}

              {/* TAB 8: PROFILE & 2FA SECURITY */}
              {activeTab === 'security' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                  {/* Profile Details */}
                  <div className="lg:col-span-5 p-5 sm:p-6 rounded-2xl bg-[#0B0F17] border border-white/[0.08] space-y-4">
                    <h2 className="text-base font-bold text-white pb-3 border-b border-white/[0.06]">
                      {t('dash.profile.title')}
                    </h2>

                    <div className="divide-y divide-white/[0.06] text-xs">
                      <div className="py-3 flex items-center justify-between gap-3">
                        <span className="text-slate-400">{t('dash.profile.full_name')}</span>
                        <span className="text-white font-semibold">{user.fullName || t('dash.profile.not_set')}</span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-3">
                        <span className="text-slate-400">{t('dash.profile.username')}</span>
                        <span className="text-blue-400 font-mono font-semibold">{user.username || 'user'}</span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-3">
                        <span className="text-slate-400">{t('dash.profile.email')}</span>
                        <span className="text-white font-mono truncate">{user.email}</span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-3">
                        <span className="text-slate-400">{t('dash.profile.sponsor')}</span>
                        <span className="text-white font-mono">{user.sponsorId}</span>
                      </div>
                      <div className="py-3 flex items-center justify-between gap-3">
                        <span className="text-slate-400">{t('dash.security.last_login')}</span>
                        <span className="font-mono text-slate-300" dir="ltr">
                          {user.lastLoginAt ? user.lastLoginAt.slice(0, 19).replace('T', ' ') : '2026-08-21 00:30 UTC'}
                        </span>
                      </div>
                      <div className="pt-3 flex items-center justify-between gap-3">
                        <span className="text-slate-400">{t('dash.security.encryption')}</span>
                        <span className="font-mono text-blue-400">TLS 1.3 · AES-256-GCM</span>
                      </div>
                    </div>
                  </div>

                  {/* 2FA Security Controls */}
                  <div className="lg:col-span-7 p-5 sm:p-6 rounded-2xl bg-[#0B0F17] border border-white/[0.08] space-y-5">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
                      <div className="flex items-center gap-3.5">
                        <div
                          className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                            user.twoFactorEnabled
                              ? 'bg-emerald-500/15 text-emerald-400 border border-emerald-500/25'
                              : 'bg-slate-800 text-slate-400 border border-white/10'
                          }`}
                        >
                          <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="flex items-center gap-2 text-sm font-bold text-white">
                            <span>{t('dash.security.totp_title')}</span>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`text-xs font-medium ${
                                user.twoFactorEnabled ? 'text-emerald-400' : 'text-slate-400'
                              }`}
                            >
                              {user.twoFactorEnabled
                                ? t('dash.security.status_enabled')
                                : t('dash.security.status_disabled')}
                            </span>
                          </div>
                          <p className="text-xs text-slate-400 mt-0.5">{t('dash.security.totp_desc')}</p>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={async () => {
                          const next = !user.twoFactorEnabled;
                          const saved = await databaseService.updateMyProfile(user.id || user.email, { twoFactorEnabled: next });
                          if (saved) {
                            onUserUpdate({ ...user, twoFactorEnabled: next });
                          }
                        }}
                        className={`px-4 py-2 rounded-lg text-xs font-semibold transition flex items-center justify-center gap-2 shrink-0 cursor-pointer ${
                          user.twoFactorEnabled
                            ? 'bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 border border-rose-500/25'
                            : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>
                          {user.twoFactorEnabled ? t('dash.security.disable_2fa') : t('dash.security.enable_2fa')}
                        </span>
                      </button>
                    </div>

                    {user.twoFactorEnabled ? (
                      <div className="space-y-3 text-xs">
                        <div className="flex items-center gap-2 text-emerald-400 font-semibold">
                          <Check className="w-4 h-4" />
                          <span>{t('dash.security.layer2_active')}</span>
                        </div>
                        <p className="text-slate-400 leading-relaxed">{t('dash.security.recovery_key_desc')}</p>
                        <div className="font-mono text-xs text-slate-200 bg-slate-950 px-3.5 py-2 rounded-lg border border-white/10 w-fit" dir="ltr">
                          {t('dash.security.recovery_key_label')} TA-8921-74GA
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5 text-xs">
                        <div className="text-amber-300 font-semibold">{t('dash.security.guide_title')}</div>
                        <ol className="list-decimal list-inside space-y-1.5 text-slate-400 leading-relaxed">
                          <li>{t('dash.security.guide_step1')}</li>
                          <li>{t('dash.security.guide_step2')}</li>
                          <li>{t('dash.security.guide_step3')}</li>
                        </ol>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* TAB 9: NOTIFICATIONS */}
              {activeTab === 'notifications' && (
                <div className="p-5 sm:p-6 rounded-2xl bg-[#0B0F17] border border-white/[0.08] space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-white/[0.06]">
                    <h2 className="text-base font-bold text-white flex items-center gap-2">
                      <Bell className="w-4 h-4 text-blue-400" />
                      <span>{t('dash.notifications.title')}</span>
                    </h2>
                    <span className="text-xs text-slate-400 font-mono tabular-nums">
                      {userActivities.length} {isFa ? 'مورد' : 'items'}
                    </span>
                  </div>

                  <div className="divide-y divide-white/[0.06]">
                    {userActivities.map((act) => (
                      <div key={act.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1 text-xs">
                        <div className="flex items-center justify-between gap-3">
                          <span className="font-semibold text-white">{act.title}</span>
                          <span className="text-[11px] text-slate-500 font-mono shrink-0">{act.timeAgo}</span>
                        </div>
                        <p className="text-slate-400 text-xs leading-relaxed">{act.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* TAB: SETTINGS (language switcher lives here) */}
              {activeTab === 'settings' && (
                <div className="max-w-2xl space-y-5">
                  <div className="p-5 sm:p-6 rounded-2xl bg-[#0B0F17] border border-white/[0.08] space-y-4">
                    <h2 className="text-base font-bold text-white flex items-center gap-2 pb-3 border-b border-white/[0.06]">
                      <Settings className="w-4 h-4 text-blue-400" />
                      <span>{t('dash.nav.settings', isFa ? 'تنظیمات' : 'Settings')}</span>
                    </h2>
                    <div className="space-y-1.5">
                      <div className="text-sm font-semibold text-white">
                        {isFa ? 'زبان نمایش' : 'Display Language'}
                      </div>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        {isFa
                          ? 'زبان کل رابط کاربری پلتفرم را انتخاب کنید. این تنظیم در همه صفحه‌ها اعمال می‌شود.'
                          : 'Choose the language for the entire platform interface. This preference applies across the site.'}
                      </p>
                    </div>
                    <LanguageSwitcher variant="mobile" />
                  </div>
                </div>
              )}

              {/* TAB 9B: EDUCATION CENTER */}
              {activeTab === 'education' && (
                <EducationPage currentUser={activeUser} onNavigate={onNavigatePage} />
              )}

              {/* TAB 10: SUPPORT TICKETS */}
              {activeTab === 'support-tickets' && <UserSupportTicketsSection user={activeUser} />}

              {/* TAB 11: AD CANVAS */}
              {activeTab === 'ads' && (
                <AdCanvasPage userId={activeUser.id || relationalData?.user?.id || user.email} />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </div>
    </div>
  );
};
