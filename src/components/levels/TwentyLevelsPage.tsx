import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { User, PageId } from '../../types';
import {
  databaseService,
  getLevelIndexFromLevelString,
  getUnlockedDownlineDepthForRank,
  getRequiredRankForRelativeTier,
  LEVEL_COMMISSION_RATES
} from '../../services/db/databaseService';
import { adminAuthService } from '../../services/adminAuthService';
import { authService } from '../../services/authService';
import { rankService } from '../../services/rankService';
import { useLanguage } from '../../context/LanguageContext';
import {
  Layers,
  TrendingUp,
  DollarSign,
  Users,
  Unlock,
  Info,
  ChevronDown,
  ChevronUp,
  GitBranch,
  Award,
  Sparkles,
  Lock
} from 'lucide-react';

interface TwentyLevelsPageProps {
  user: User;
  onNavigate: (page: PageId) => void;
  isAuthenticatedViewer?: boolean;
}

export const TwentyLevelsPage: React.FC<TwentyLevelsPageProps> = ({
  user,
  onNavigate,
  isAuthenticatedViewer = false
}) => {
  const { language, dir } = useLanguage();
  const isRtl = language === 'fa';
  const isFa = language === 'fa';
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    const handleSync = () => setRefreshTick((t) => t + 1);
    window.addEventListener('tgex_db_updated', handleSync);
    window.addEventListener('tgex_rank_upgraded', handleSync);
    window.addEventListener('tgex_user_updated', handleSync);
    return () => {
      window.removeEventListener('tgex_db_updated', handleSync);
      window.removeEventListener('tgex_rank_upgraded', handleSync);
      window.removeEventListener('tgex_user_updated', handleSync);
    };
  }, []);

  const allUsers = useMemo(() => databaseService.getUsers(), [refreshTick]);

  const [selectedUserId, setSelectedUserId] = useState<string>(user?.id || user?.email || 'DX-482917');
  const [expandedLevels, setExpandedLevels] = useState<Set<string>>(new Set());
  const [tierFilter, setTierFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');

  useEffect(() => {
    if (user?.id || user?.email) {
      setSelectedUserId(user.id || user.email);
    }
  }, [user?.id, user?.email]);

  const targetDbUser = useMemo(() => {
    return (
      databaseService.getUserById(selectedUserId) ||
      allUsers.find((u) => u.id === selectedUserId || u.email === selectedUserId)
    );
  }, [selectedUserId, allUsers]);

  const targetUserObj = targetDbUser || user;
  const targetLevelStr =
    targetDbUser?.level ||
    (targetUserObj as any)?.level ||
    (targetUserObj as any)?.networkLevel ||
    '';

  const isTargetRoot =
    targetUserObj?.id === 'DX-482917' ||
    targetUserObj?.id === 'TGEX-ROOT' ||
    (targetUserObj as any)?.role === 'admin' ||
    targetLevelStr.includes('Master Root') ||
    targetLevelStr.includes('ریشه');

  const userLayerNumber = isTargetRoot ? 0 : getLevelIndexFromLevelString(targetLevelStr);
  const currentRank = useMemo(
    () =>
      rankService.getUserCurrentRank({
        ...user,
        id: targetUserObj?.id || user.id,
        email: targetUserObj?.email || user.email,
        rankName: targetDbUser?.rank || (targetUserObj as any)?.rankName,
        rankTier: (targetUserObj as any)?.rankTier
      }),
    [user, targetUserObj, targetDbUser, refreshTick]
  );

  const unlockedSpan = isTargetRoot
    ? 20
    : getUnlockedDownlineDepthForRank(currentRank.id, targetUserObj?.id, targetUserObj?.email);

  const relativeData = useMemo(() => {
    return databaseService.getRelative20LevelsForUser(
      selectedUserId,
      targetLevelStr,
      currentRank.id
    );
  }, [selectedUserId, targetLevelStr, currentRank.id, refreshTick]);

  const visibleLevels = useMemo(() => {
    return relativeData.levels.filter((lvl) => lvl.levelNumber > userLayerNumber);
  }, [relativeData.levels, userLayerNumber]);

  useEffect(() => {
    const firstUnlocked = visibleLevels
      .filter((lvl) => lvl.status === 'unlocked')
      .slice(0, 3)
      .map((lvl) => lvl.letter);
    setExpandedLevels(new Set(firstUnlocked));
  }, [selectedUserId, userLayerNumber]);

  const toggleLevelExpand = (letter: string) => {
    setExpandedLevels((prev) => {
      const next = new Set(prev);
      if (next.has(letter)) {
        next.delete(letter);
      } else {
        next.add(letter);
      }
      return next;
    });
  };

  const focusLevel = (letter: string) => {
    setTierFilter('all');
    setStatusFilter('all');
    setExpandedLevels(new Set([letter]));
    const el = document.getElementById(`level-card-${letter}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  };

  const filteredLevels = visibleLevels.filter((lvl) => {
    const matchesTier = tierFilter === 'all' || lvl.tierGroup.toLowerCase().includes(tierFilter.toLowerCase());
    const matchesStatus = statusFilter === 'all' || lvl.status === statusFilter;
    return matchesTier && matchesStatus;
  });

  const totalCommissionsEarned = visibleLevels.reduce(
    (acc, curr) => acc + (curr.status === 'unlocked' ? curr.commissionEarnedUsdt : 0),
    0
  );
  const totalNetworkProfitGenerated = visibleLevels.reduce((acc, curr) => acc + curr.networkProfitUsdt, 0);
  const unlockedLevelsCount = visibleLevels.filter((lvl) => lvl.status === 'unlocked').length;

  const sessionUser = authService.getCurrentSession()?.user || null;
  const loggedInUser = sessionUser || (isAuthenticatedViewer ? user : null);
  const isAdmin = adminAuthService.isAuthenticated() || loggedInUser?.role === 'admin';

  const cleanIdToken = (val?: string) =>
    (val || '').toLowerCase().replace(/^usr_/, '').replace(/^dx-/, '').trim();

  const isSameIdentity = (candidate: { id?: string; username?: string; email?: string; name?: string; fullName?: string }) => {
    if (!loggedInUser) return false;
    if (candidate.id && loggedInUser.id) {
      if (candidate.id === loggedInUser.id) return true;
      const a = cleanIdToken(candidate.id);
      const b = cleanIdToken(loggedInUser.id);
      if (a && b && a === b) return true;
    }
    if (candidate.email && loggedInUser.email && candidate.email.toLowerCase() === loggedInUser.email.toLowerCase()) {
      return true;
    }
    if (candidate.username && loggedInUser.username && candidate.username.toLowerCase() === loggedInUser.username.toLowerCase()) {
      return true;
    }
    const candidateName = (candidate.name || candidate.fullName || '').trim();
    if (candidateName && loggedInUser.fullName && candidateName === loggedInUser.fullName.trim()) {
      return true;
    }
    return false;
  };

  const canSeeOwnerName = isAdmin || isSameIdentity(targetUserObj);

  const userLayerLetter =
    userLayerNumber > 0 ? LEVEL_COMMISSION_RATES[userLayerNumber - 1]?.letter || '' : '';

  const tierFilters = useMemo(() => {
    const defs = [
      { id: 'all', label: isFa ? `همه لایه‌های زیرمجموعه (${visibleLevels.length})` : `All Downline (${visibleLevels.length})`, maxLevel: 20 },
      { id: 'Foundation', label: isFa ? 'پایه‌ای (۱ تا ۴)' : 'Foundation (1–4)', maxLevel: 4 },
      { id: 'Expansion', label: isFa ? 'توسعه (۵ تا ۸)' : 'Expansion (5–8)', maxLevel: 8 },
      { id: 'Leadership', label: isFa ? 'رهبری (۹ تا ۱۲)' : 'Leadership (9–12)', maxLevel: 12 },
      { id: 'Executive', label: isFa ? 'مدیریتی (۱۳ تا ۱۶)' : 'Executive (13–16)', maxLevel: 16 },
      { id: 'Sovereign', label: isFa ? 'اوج (۱۷ تا ۲۰)' : 'Apex (17–20)', maxLevel: 20 }
    ].filter((f) => f.id === 'all' || userLayerNumber < f.maxLevel);

    return defs.map((f) => {
      const matching = visibleLevels.filter((lvl) => {
        const matchesTier = f.id === 'all' || lvl.tierGroup.toLowerCase().includes(f.id.toLowerCase());
        const matchesStatus = statusFilter === 'all' || lvl.status === statusFilter;
        return matchesTier && matchesStatus;
      });
      const memberCount = matching.reduce((sum, lvl) => sum + (lvl.users || 0), 0);
      const activeCount = matching.reduce((sum, lvl) => sum + (lvl.activeUsers || 0), 0);
      return { ...f, memberCount, activeCount };
    });
  }, [visibleLevels, userLayerNumber, statusFilter, isFa]);

  const sectionSummary = useMemo(() => {
    const totalInSection = filteredLevels.reduce((sum, lvl) => sum + (lvl.users || 0), 0);
    const activeInSection = filteredLevels.reduce((sum, lvl) => sum + (lvl.activeUsers || 0), 0);
    const firstDownline = visibleLevels[0];
    const directInvitedCount = firstDownline ? firstDownline.users || 0 : 0;
    const directActiveCount = firstDownline ? firstDownline.activeUsers || 0 : 0;
    const indirectInvitedCount = Math.max(0, relativeData.totalDownlineCount - directInvitedCount);
    const sectionCommissionUsdt = filteredLevels.reduce(
      (sum, lvl) => sum + (lvl.status === 'unlocked' ? lvl.commissionEarnedUsdt : 0),
      0
    );
    return {
      totalInSection,
      activeInSection,
      directInvitedCount,
      directActiveCount,
      firstLayerNumber: firstDownline?.levelNumber ?? Math.min(20, userLayerNumber + 1),
      indirectInvitedCount,
      sectionCommissionUsdt
    };
  }, [filteredLevels, visibleLevels, relativeData.totalDownlineCount, userLayerNumber]);

  return (
    <div className="space-y-10 py-10 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto text-slate-200" dir={dir}>

      {/* SECTION 1: EDITORIAL MASTHEAD & MARKETING ALLOCATION SUMMARY */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4 }}
        className="rounded-3xl bg-gradient-to-br from-slate-900/90 via-[#070B14] to-slate-950 border border-white/10 p-7 sm:p-10 shadow-2xl space-y-6"
      >
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 border-b border-white/10 pb-6">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-400">
              <span className="text-cyan-400 font-bold">
                {isFa ? 'ساختار خورشیدی ۲۰ سطحی' : '20-TIER SUN SYSTEM'}
              </span>
              <span aria-hidden="true" className="text-slate-600">·</span>
              <span className={!canSeeOwnerName ? 'inline-flex items-center gap-1.5' : undefined}>
                <span>{isFa ? 'محاسبه اختصاصی شاخه‌های' : 'Personal Branch Scope:'}</span>{' '}
                <span
                  className={
                    canSeeOwnerName
                      ? 'text-slate-200 font-semibold'
                      : 'blur-[5px] select-none pointer-events-none opacity-80 inline-block'
                  }
                  aria-label={!canSeeOwnerName ? (isFa ? 'نام مخفی شده' : 'Hidden name') : undefined}
                >
                  {targetUserObj.fullName || targetUserObj.email}
                </span>
              </span>
              {userLayerNumber > 0 && (
                <>
                  <span aria-hidden="true" className="text-slate-600">·</span>
                  <span className="text-blue-300 font-semibold">
                    {isFa
                      ? `موقعیت شما: سطح ${userLayerNumber} (${userLayerLetter})`
                      : `Your Tier: Level ${userLayerNumber} (${userLayerLetter})`}
                  </span>
                </>
              )}
            </div>

            <h1 className="text-3xl sm:text-4xl font-black text-white flex items-center gap-3 tracking-tight">
              <Layers className="w-7 h-7 text-cyan-400 shrink-0" />
              <span>{isFa ? 'طرح درآمدی و سطوح ۲۰ گانه شبکه' : '20-Level Network Plan & Your Tiers'}</span>
            </h1>

            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl leading-relaxed">
              {userLayerNumber > 0
                ? isFa
                  ? `شما در سطح ${userLayerNumber} (${userLayerLetter}) قرار دارید؛ سطوح بالاتر و سطح فعلی شما پنهان شده و تنها لایه‌های زیرمجموعه (${userLayerNumber + 1} تا ۲۰) نمایش داده می‌شوند. بر اساس رتبه فعلی شما (${currentRank.farsiName})، ${unlockedLevelsCount} لایه باز و مابقی تا زمان ارتقای رتبه قفل هستند.`
                  : `You are on Level ${userLayerNumber} (${userLayerLetter}). Levels at or above yours are hidden, showing your ${visibleLevels.length} downline tiers (${userLayerNumber + 1}–20). Your ${currentRank.name} rank unlocks ${unlockedLevelsCount} tiers; deeper profit layers remain locked until rank promotion.`
                : isFa
                  ? 'ساختار پورسانت ۱۴٪ در ۲۰ سطح به‌همراه ۳٪ معرفی مستقیم و ۳٪ استخر رهبری (مجموع ۲۰٪ تخصیص بازاریابی). حداکثر ۲۰ معرفی مستقیم در جایگاه اول و سرریز خودکار (Spillover) بر مبنای Sponsor واقعی.'
                  : '14% distributed across 20 network layers plus 3% Direct Sponsor and 3% Leadership Pool (20% total marketing allocation), with a 20-direct frontline cap and Sponsor-anchored Spillover.'}
            </p>
          </div>

          {/* Scope Owner / Admin Selector */}
          {isAdmin ? (
            <div className="flex items-center gap-2 bg-slate-950 border border-amber-500/30 p-3 rounded-2xl shrink-0">
              <Users className="w-4 h-4 text-amber-400 shrink-0" />
              <span className="text-xs text-amber-300 font-bold">
                {isFa ? 'بازبینی شاخه:' : 'Inspect Branch:'}
              </span>
              <select
                value={selectedUserId}
                onChange={(e) => setSelectedUserId(e.target.value)}
                className="bg-slate-900 border border-white/10 rounded-xl px-3 py-1.5 text-xs text-white focus:outline-none focus:border-amber-500 font-medium"
              >
                {allUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.fullName} ({u.rank}) - {u.id}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-3 bg-slate-950/90 border border-white/10 px-4 py-3 rounded-2xl shrink-0">
              <div className="w-9 h-9 rounded-xl bg-cyan-500/15 text-cyan-400 flex items-center justify-center">
                <GitBranch className="w-4 h-4" />
              </div>
              <div>
                <div className="text-[10px] text-slate-400 font-mono">
                  {isFa ? 'مالک ساختار شبکه' : 'NETWORK OWNER'}
                </div>
                <div className="text-xs font-bold text-white font-mono flex items-center gap-1.5">
                  <span
                    className={
                      canSeeOwnerName
                        ? ''
                        : 'blur-[5px] select-none pointer-events-none opacity-80'
                    }
                    aria-label={!canSeeOwnerName ? (isFa ? 'نام مخفی شده' : 'Hidden name') : undefined}
                  >
                    {targetUserObj.fullName}
                  </span>
                  <span className="text-slate-400">({targetUserObj.id})</span>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Profit & Marketing Allocation Strip */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-white/10 flex items-center justify-between">
            <div>
              <div className="text-[11px] text-slate-400">{isFa ? 'پورسانت معرفی مستقیم' : 'Direct Sponsor Bonus'}</div>
              <div className="text-xs text-slate-300 mt-0.5">{isFa ? 'پاداش مستقیم معرف واقعی' : 'Anchored to true Sponsor'}</div>
            </div>
            <div className="text-2xl font-black text-blue-400 font-mono tabular-nums">3.00%</div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-cyan-500/25 flex items-center justify-between">
            <div>
              <div className="text-[11px] text-slate-400">{isFa ? 'پورسانت شبکه — ۲۰ سطح' : 'Network Commission — 20 Levels'}</div>
              <div className="text-xs text-slate-300 mt-0.5">
                {userLayerNumber > 0
                  ? isFa
                    ? `نمایش لایه‌های ${userLayerNumber + 1} تا ۲۰ زیرمجموعه شما`
                    : `Showing layers ${userLayerNumber + 1} to 20 below you`
                  : isFa
                    ? 'سطح ۱ (۳٪) تا سطح ۲۰ (۰.۰۵٪)'
                    : 'Level 1 (3.00%) to 20 (0.05%)'}
              </div>
            </div>
            <div className="text-2xl font-black text-cyan-400 font-mono tabular-nums">14.00%</div>
          </div>
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-white/10 flex items-center justify-between">
            <div>
              <div className="text-[11px] text-slate-400">{isFa ? 'استخر رهبری' : 'Leadership Pool'}</div>
              <div className="text-xs text-slate-300 mt-0.5">{isFa ? 'تخصیص به رتبه‌های مدیر به بالا' : 'Manager rank & above'}</div>
            </div>
            <div className="text-2xl font-black text-amber-400 font-mono tabular-nums">3.00%</div>
          </div>
        </div>
      </motion.section>

      {/* SECTION 2: 4 KPI METRICS FOR THIS USER'S DOWNLINE */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        {[
          {
            label: isFa ? 'کل اعضای زیرمجموعه شما' : 'Your Downline Members',
            value: relativeData.totalDownlineCount.toLocaleString(isRtl ? 'fa-IR' : 'en-US'),
            sub: isFa
              ? `${relativeData.activeDownlineCount.toLocaleString('fa-IR')} عضو فعال در ${visibleLevels.length.toLocaleString('fa-IR')} لایه زیرمجموعه`
              : `${relativeData.activeDownlineCount} active across ${visibleLevels.length} downline tiers`,
            icon: Users,
            color: 'text-blue-400 bg-blue-500/15',
            valueColor: 'text-white'
          },
          {
            label: isFa ? 'مجموع پورسانت دریافتی شما' : 'Your Unlocked Commissions',
            value: `${totalCommissionsEarned.toFixed(2)} USDT`,
            sub: isFa ? 'محاسبه‌شده از لایه‌های باز شاخه شما' : 'Earned from unlocked downline tiers',
            icon: DollarSign,
            color: 'text-emerald-400 bg-emerald-500/15',
            valueColor: 'text-emerald-400',
            ltr: true
          },
          {
            label: isFa ? 'سود کل معاملات تیم شما' : 'Your Team Profit Base',
            value: `${totalNetworkProfitGenerated.toFixed(2)} USDT`,
            sub: isFa ? 'مجموع سود ثبت‌شده در زیرمجموعه شما' : 'Gross profit across your downline',
            icon: TrendingUp,
            color: 'text-cyan-400 bg-cyan-500/15',
            valueColor: 'text-cyan-300',
            ltr: true
          },
          (() => {
            const firstDownlineLayer = visibleLevels[0]?.levelNumber;
            const lastDownlineLayer = visibleLevels[visibleLevels.length - 1]?.levelNumber;
            const unlockedList = visibleLevels.filter((l) => l.status === 'unlocked');
            const firstUnlockedLayer = unlockedList[0]?.levelNumber;
            const lastUnlockedLayer = unlockedList[unlockedList.length - 1]?.levelNumber;

            const kpiValue =
              visibleLevels.length === 0
                ? isFa
                  ? 'لایه ۲۰ (پایانی)'
                  : 'Layer 20 (Final)'
                : isFa
                  ? `لایه ${firstDownlineLayer.toLocaleString('fa-IR')} تا ${lastDownlineLayer.toLocaleString('fa-IR')}`
                  : `Layers ${firstDownlineLayer}–${lastDownlineLayer}`;

            const kpiSub =
              visibleLevels.length === 0
                ? isFa
                  ? `رتبه فعلی: ${currentRank.farsiName}`
                  : `Current rank: ${currentRank.name}`
                : unlockedLevelsCount === visibleLevels.length
                  ? isFa
                    ? `رتبه فعلی: ${currentRank.farsiName} · همه ${unlockedLevelsCount.toLocaleString('fa-IR')} لایه باز است`
                    : `Rank: ${currentRank.name} · All ${unlockedLevelsCount} tiers unlocked`
                  : unlockedLevelsCount > 0
                    ? isFa
                      ? `رتبه فعلی: ${currentRank.farsiName} · باز: لایه ${firstUnlockedLayer?.toLocaleString('fa-IR')} تا ${lastUnlockedLayer?.toLocaleString('fa-IR')} (${unlockedLevelsCount.toLocaleString('fa-IR')} لایه)`
                      : `Rank: ${currentRank.name} · Unlocked: Layers ${firstUnlockedLayer}–${lastUnlockedLayer} (${unlockedLevelsCount} tiers)`
                    : isFa
                      ? `رتبه فعلی: ${currentRank.farsiName} · برای باز شدن ارتقا دهید`
                      : `Rank: ${currentRank.name} · Upgrade rank to unlock`;

            return {
              label: isFa ? 'لایه‌های زیرمجموعه و وضعیت رتبه' : 'Downline Range & Unlocked Tiers',
              value: kpiValue,
              sub: kpiSub,
              icon: Unlock,
              color: 'text-amber-400 bg-amber-500/15',
              valueColor: 'text-white'
            };
          })()
        ].map((kpi, idx) => (
          <motion.div
            key={idx}
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true }}
            transition={{ delay: idx * 0.06, duration: 0.4 }}
            className="p-5 rounded-3xl bg-slate-900/65 border border-white/10 hover:border-white/20 transition-colors"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-bold text-slate-400">{kpi.label}</span>
              <div className={`w-8 h-8 rounded-xl flex items-center justify-center ${kpi.color}`}>
                <kpi.icon className="w-4 h-4" />
              </div>
            </div>
            <div className={`text-2xl sm:text-3xl font-black font-mono tabular-nums ${kpi.valueColor}`} dir={kpi.ltr ? 'ltr' : undefined}>
              {kpi.value}
            </div>
            <p className="text-[11px] text-slate-400 mt-2">{kpi.sub}</p>
          </motion.div>
        ))}
      </section>

      {/* SECTION 3: INTERACTIVE PAYOUT CURVE + SEGMENTED FILTERS */}
      <motion.section
        initial={{ opacity: 0, y: 18 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true }}
        className="rounded-3xl bg-slate-900/60 border border-white/10 p-6 sm:p-8 space-y-6"
      >
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-cyan-400" />
              <span>
                {userLayerNumber > 0
                  ? isFa
                    ? `نمودار لایه‌های زیرمجموعه شما (سطح ${userLayerNumber + 1} تا ۲۰)`
                    : `Your Downline Payout Curve (Levels ${userLayerNumber + 1}–20)`
                  : isFa
                    ? 'نمودار توزیع ۱۴٪ پورسانت در ۲۰ سطح'
                    : '14% Payout Distribution Curve Across 20 Levels'}
              </span>
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {isFa
                ? 'روی هر سطح کلیک کنید تا به جزئیات همان لایه در جدول پایین هدایت شوید. درصد سود لایه‌های قفل شده پس از ارتقای رتبه فعال می‌شود.'
                : 'Click any bar below to inspect that tier. Locked profit percentages unlock as you promote your rank.'}
            </p>
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setStatusFilter(statusFilter === 'unlocked' ? 'all' : 'unlocked')}
              className={`px-3 py-1.5 rounded-xl font-bold transition cursor-pointer ${
                statusFilter === 'unlocked'
                  ? 'bg-emerald-600 text-white'
                  : 'bg-slate-950 text-slate-300 border border-white/10 hover:border-white/25'
              }`}
            >
              {isFa ? 'فقط لایه‌های باز' : 'Unlocked Tiers Only'}
            </button>
          </div>
        </div>

        {/* Interactive Payout Bars + Per-Layer Member Calculation */}
        {visibleLevels.length > 0 && (
          <div className="grid grid-cols-4 sm:grid-cols-6 md:flex md:items-end gap-1.5 pt-4 pb-1" dir="ltr">
            {visibleLevels.map((lvl) => {
              const isLocked = lvl.status === 'locked';
              const heightPct = Math.max(18, Math.round((lvl.commissionRatePercent / 3.0) * 100));
              const isSelected = expandedLevels.has(lvl.letter);
              const matchesCurrentFilter =
                (tierFilter === 'all' || lvl.tierGroup.toLowerCase().includes(tierFilter.toLowerCase())) &&
                (statusFilter === 'all' || lvl.status === statusFilter);
              const layerUsers = lvl.users ?? 0;
              const layerActive = lvl.activeUsers ?? 0;
              return (
                <button
                  key={lvl.letter}
                  type="button"
                  onClick={() => focusLevel(lvl.letter)}
                  className={`group md:flex-1 flex flex-col items-center gap-1 cursor-pointer transition-opacity ${
                    matchesCurrentFilter ? 'opacity-100' : 'opacity-35 hover:opacity-80'
                  }`}
                  title={
                    isFa
                      ? `لایه ${lvl.levelNumber} (${lvl.letter}): ${layerUsers} دعوت‌شده (${layerActive} فعال) · ${
                          isLocked ? 'قفل (نیازمند ارتقای رتبه)' : `${lvl.commissionRatePercent.toFixed(2)}% پورسانت`
                        }`
                      : `Layer ${lvl.levelNumber} (${lvl.letter}): ${layerUsers} invited (${layerActive} active) · ${
                          isLocked ? 'Locked — Upgrade rank to unlock' : `${lvl.commissionRatePercent.toFixed(2)}%`
                        }`
                  }
                >
                  <span className="text-[9px] font-mono tabular-nums transition-colors flex items-center justify-center min-h-[14px]">
                    {isLocked ? (
                      <Lock className="w-2.5 h-2.5 text-amber-400/80" />
                    ) : (
                      <span className="text-slate-400 group-hover:text-cyan-300">
                        {lvl.commissionRatePercent.toFixed(2)}%
                      </span>
                    )}
                  </span>
                  <div className="w-full h-24 rounded-lg bg-slate-950/90 border border-white/5 flex items-end p-0.5 overflow-hidden relative">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-md transition-all duration-300 ${
                        isLocked
                          ? isSelected
                            ? 'bg-amber-500/40 border border-amber-400/40'
                            : 'bg-slate-800/75 group-hover:bg-amber-500/30'
                          : isSelected
                            ? 'bg-gradient-to-t from-blue-500 to-cyan-400 shadow-[0_0_12px_rgba(34,211,238,0.45)]'
                            : 'bg-blue-600/45 group-hover:bg-cyan-500/75'
                      }`}
                    />
                  </div>
                  <span className={`text-[10px] font-mono font-bold ${isLocked ? 'text-slate-500' : 'text-slate-300 group-hover:text-white'}`}>
                    L{lvl.levelNumber}
                  </span>
                  <span
                    className={`text-[10px] font-mono tabular-nums px-1.5 py-0.5 rounded-md border leading-none ${
                      layerUsers > 0
                        ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300 font-bold'
                        : 'bg-slate-950/80 border-white/5 text-slate-500'
                    }`}
                  >
                    {layerUsers.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}
                    {isFa ? ' ن' : 'p'}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Calculated Headcount Breakdown for Selected Section & Layers Below You */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 pt-2">
          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-white/10">
            <div className="text-[11px] text-slate-400">
              {isFa ? 'دعوت‌شده در بخش انتخابی' : 'Invited in Selected Section'}
            </div>
            <div className="text-lg font-black text-white font-mono tabular-nums mt-0.5">
              {sectionSummary.totalInSection.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}{' '}
              <span className="text-xs font-semibold text-slate-400">{isFa ? 'نفر' : 'members'}</span>
            </div>
            <div className="text-[10px] text-emerald-400 font-mono tabular-nums mt-0.5">
              {isFa
                ? `${sectionSummary.activeInSection.toLocaleString('fa-IR')} عضو فعال در ${filteredLevels.length.toLocaleString('fa-IR')} لایه`
                : `${sectionSummary.activeInSection} active across ${filteredLevels.length} layers`}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-white/10">
            <div className="text-[11px] text-slate-400">
              {isFa
                ? `دعوت مستقیم شما (لایه ${sectionSummary.firstLayerNumber.toLocaleString('fa-IR')})`
                : `Your Direct Invites (Layer ${sectionSummary.firstLayerNumber})`}
            </div>
            <div className="text-lg font-black text-cyan-300 font-mono tabular-nums mt-0.5">
              {sectionSummary.directInvitedCount.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}{' '}
              <span className="text-xs font-semibold text-slate-400">{isFa ? 'نفر' : 'direct'}</span>
            </div>
            <div className="text-[10px] text-slate-400 font-mono tabular-nums mt-0.5">
              {isFa
                ? `${sectionSummary.directActiveCount.toLocaleString('fa-IR')} فعال در ردیف اول زیرمجموعه`
                : `${sectionSummary.directActiveCount} active on frontline`}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-white/10">
            <div className="text-[11px] text-slate-400">
              {isFa ? 'دعوت غیرمستقیم (لایه‌های بعدی)' : 'Indirect Below Frontline'}
            </div>
            <div className="text-lg font-black text-blue-300 font-mono tabular-nums mt-0.5">
              {sectionSummary.indirectInvitedCount.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}{' '}
              <span className="text-xs font-semibold text-slate-400">{isFa ? 'نفر' : 'indirect'}</span>
            </div>
            <div className="text-[10px] text-slate-400 font-mono tabular-nums mt-0.5">
              {isFa
                ? `مجموع کل زیرمجموعه شما: ${relativeData.totalDownlineCount.toLocaleString('fa-IR')} نفر`
                : `Total downline below you: ${relativeData.totalDownlineCount}`}
            </div>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-white/10">
            <div className="text-[11px] text-slate-400">
              {isFa ? 'پورسانت بخش انتخابی' : 'Selected Section Commission'}
            </div>
            <div className="text-lg font-black text-emerald-400 font-mono tabular-nums mt-0.5" dir="ltr">
              {sectionSummary.sectionCommissionUsdt.toFixed(2)} USDT
            </div>
            <div className="text-[10px] text-slate-400 mt-0.5">
              {isFa ? 'محاسبه‌شده از لایه‌های باز همین بخش' : 'From unlocked layers in section'}
            </div>
          </div>
        </div>

        {/* Tier Group Filter Bar with Calculated People Per Section */}
        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-white/10">
          {tierFilters.map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setTierFilter(f.id)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold transition cursor-pointer flex items-center gap-2 ${
                tierFilter === f.id
                  ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25'
                  : 'bg-slate-950 text-slate-400 hover:text-white border border-white/10'
              }`}
            >
              <span>{f.label}</span>
              <span
                className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono tabular-nums ${
                  tierFilter === f.id
                    ? 'bg-white/20 text-white'
                    : f.memberCount > 0
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-slate-900 text-slate-500'
                }`}
              >
                {f.memberCount.toLocaleString(isRtl ? 'fa-IR' : 'en-US')} {isFa ? 'نفر' : 'ppl'}
              </span>
            </button>
          ))}
        </div>
      </motion.section>

      {/* CORE RULE EXPLANATION STRIP */}
      <div className="p-5 rounded-2xl bg-slate-900/80 border border-cyan-500/25 flex items-start gap-4">
        <div className="p-2.5 rounded-xl bg-cyan-500/15 text-cyan-400 shrink-0 mt-0.5">
          <Info className="w-5 h-5" />
        </div>
        <div className="space-y-1">
          <h3 className="text-xs sm:text-sm font-bold text-white">
            {isFa
              ? 'قانون ظرفیت ۲۰ معرفی مستقیم و منطق Spillover'
              : '20-Direct Cap & Sponsor-Anchored Spillover Logic'}
          </h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            {isFa
              ? 'هر عضو می‌تواند حداکثر ۲۰ معرفی مستقیم در لایه اول داشته باشد. از معرفی مستقیم نفر بیست‌ویکم به بعد، ساختار Spillover فعال شده و جایگاه عضو به شاخه‌های زیرین سرریز می‌شود؛ با این حال، پورسانت همواره بر اساس Sponsor واقعی محاسبه می‌گردد نه محل فیزیکی قرارگیری عضو در شبکه.'
              : 'Each member holds up to 20 direct frontline slots. Starting from the 21st direct referral, automated Spillover assigns node placement below while commissions remain permanently credited to the actual Sponsor.'}
          </p>
        </div>
      </div>

      {/* SECTION 4: ANIMATED DOWNLINE LEVEL ACCORDIONS */}
      <section className="space-y-3.5">
        {filteredLevels.length === 0 ? (
          <div className="p-8 rounded-3xl bg-slate-950/70 border border-white/10 text-center space-y-2">
            <Lock className="w-7 h-7 text-amber-400 mx-auto" />
            <div className="text-sm font-bold text-white">
              {userLayerNumber >= 20
                ? isFa
                  ? 'شما در آخرین سطح ماتریس (لایه ۲۰) قرار دارید'
                  : 'You are at the final matrix tier (Level 20)'
                : isFa
                  ? 'لایه فعالی با فیلتر انتخاب‌شده یافت نشد'
                  : 'No tiers match the selected filter'}
            </div>
            <p className="text-xs text-slate-400">
              {userLayerNumber >= 20
                ? isFa
                  ? 'لایه زیرمجموعه‌ای پایین‌تر از سطح ۲۰ وجود ندارد.'
                  : 'There are no downline tiers below Level 20.'
                : isFa
                  ? 'فیلتر را روی همه لایه‌ها قرار دهید تا سطوح قفل‌شده و باز را مشاهده کنید.'
                  : 'Reset filter to view all unlocked and locked downline tiers.'}
            </p>
          </div>
        ) : (
          filteredLevels.map((lvl) => {
            const isExpanded = expandedLevels.has(lvl.letter);
            const isLocked = lvl.status === 'locked';
            const relativeDepth = Math.max(1, lvl.levelNumber - userLayerNumber);
            const reqRank = getRequiredRankForRelativeTier(relativeDepth);

            return (
              <div
                id={`level-card-${lvl.letter}`}
                key={lvl.letter}
                className={`rounded-3xl border transition-colors duration-200 overflow-hidden ${
                  isLocked
                    ? 'bg-slate-950/60 border-amber-500/15 opacity-75'
                    : lvl.users > 0
                      ? 'bg-slate-900/75 border-white/10 hover:border-cyan-500/35'
                      : 'bg-slate-950/70 border-white/10'
                }`}
              >
                <button
                  type="button"
                  onClick={() => toggleLevelExpand(lvl.letter)}
                  className="w-full p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 cursor-pointer text-start"
                >
                  <div className="flex items-center gap-4">
                    <div
                      className={`w-12 h-12 rounded-2xl flex items-center justify-center font-black font-mono text-lg shrink-0 relative ${
                        isLocked
                          ? 'bg-slate-900 text-slate-500 border border-white/10'
                          : lvl.users > 0
                            ? 'bg-gradient-to-tr from-blue-600 to-cyan-500 text-white shadow-lg shadow-blue-500/20'
                            : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {lvl.letter}
                      {isLocked && (
                        <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-slate-950 border border-amber-500/40 flex items-center justify-center">
                          <Lock className="w-2.5 h-2.5 text-amber-400" />
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className={`font-bold text-base ${isLocked ? 'text-slate-300' : 'text-white'}`}>
                          {isFa ? `سطح ${lvl.letter} (لایه ${lvl.levelNumber})` : `Tier ${lvl.letter} (Layer ${lvl.levelNumber})`}
                        </span>
                        {isLocked ? (
                          <span className="inline-flex items-center gap-1 text-xs text-amber-400 font-bold">
                            <Lock className="w-3 h-3" />
                            <span>
                              {isFa
                                ? `درصد سود قفل شده · نیازمند رتبه ${reqRank.fa}`
                                : `Profit % Locked · Requires ${reqRank.en}`}
                            </span>
                          </span>
                        ) : (
                          <span className="text-xs font-mono text-cyan-400 font-bold tabular-nums">
                            {isFa ? `نرخ: ${lvl.commissionRatePercent}%` : `Rate: ${lvl.commissionRatePercent}%`}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-400 mt-1 flex items-center gap-2.5 flex-wrap tabular-nums">
                        <span>
                          {isFa ? 'اعضای شبکه:' : 'Members:'}{' '}
                          <strong className="text-slate-200">{(lvl.users ?? 0).toLocaleString(isRtl ? 'fa-IR' : 'en-US')}</strong>
                        </span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span>
                          {isFa ? 'کاربران فعال:' : 'Active:'}{' '}
                          <strong className="text-emerald-400">{(lvl.activeUsers ?? 0).toLocaleString(isRtl ? 'fa-IR' : 'en-US')}</strong>
                        </span>
                        <span aria-hidden="true" className="text-slate-600">·</span>
                        <span>
                          {isFa ? 'سود لایه:' : 'Layer Profit:'}{' '}
                          <strong className="text-white font-mono">{(lvl.networkProfitUsdt ?? 0).toFixed(2)} USDT</strong>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4">
                    <div className={dir === 'rtl' ? 'text-left' : 'text-right'}>
                      <div className="text-[11px] text-slate-400">
                        {isLocked
                          ? isFa
                            ? 'وضعیت پورسانت'
                            : 'Commission Status'
                          : isFa
                            ? 'پورسانت دریافتی شما'
                            : 'Your Commission'}
                      </div>
                      {isLocked ? (
                        <div className="text-sm font-bold text-amber-400 flex items-center gap-1.5 justify-end">
                          <Lock className="w-3.5 h-3.5" />
                          <span>{isFa ? 'قفل شده' : 'Locked'}</span>
                        </div>
                      ) : (
                        <div className="text-lg font-black text-emerald-400 font-mono tabular-nums" dir="ltr">
                          {lvl.commissionEarnedUsdt.toFixed(2)} USDT
                        </div>
                      )}
                    </div>

                    <div className="p-2 rounded-xl bg-slate-800 text-slate-300 shrink-0">
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </div>
                  </div>
                </button>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      transition={{ duration: 0.25, ease: 'easeOut' }}
                      className="overflow-hidden"
                    >
                      <div className="p-5 border-t border-white/10 bg-slate-950/60 space-y-4">
                        {isLocked && (
                          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                            <div className="flex items-start gap-2.5 text-xs text-amber-200">
                              <Lock className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                              <span>
                                {isFa
                                  ? `پورسانت و درصد سود لایه ${lvl.levelNumber} (${lvl.letter}) با رتبه فعلی شما (${currentRank.farsiName}) قفل است. با ارتقا به رتبه «${reqRank.fa}»، این لایه و درصد سود آن برای شما باز می‌شود.`
                                  : `Profit percentage for Layer ${lvl.levelNumber} (${lvl.letter}) is locked at your current rank (${currentRank.name}). Upgrade to ${reqRank.en} to unlock commission payouts on this tier.`}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => onNavigate('ranks')}
                              className="px-3.5 py-2 rounded-xl bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-xs font-bold transition shrink-0 cursor-pointer"
                            >
                              {isFa ? `ارتقا به ${reqRank.fa}` : `Upgrade to ${reqRank.en}`}
                            </button>
                          </div>
                        )}

                        <div className="text-xs text-slate-400 flex items-center justify-between flex-wrap gap-2">
                          <span>
                            {isFa
                              ? `اعضای اختصاصی زیرشاخه شما در لایه ${lvl.levelNumber} (${lvl.letter}):`
                              : `Members under your downline hierarchy in Layer ${lvl.levelNumber} (${lvl.letter}):`}
                          </span>
                          <div className="flex items-center gap-3">
                            {!isAdmin && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-slate-400">
                                <Lock className="w-3 h-3 text-cyan-400" />
                                <span>
                                  {isFa
                                    ? 'حفظ حریم خصوصی: نام سایر کاربران محو شده است'
                                    : 'Privacy: other members’ names are blurred'}
                                </span>
                              </span>
                            )}
                            <span className={`text-[11px] font-mono tabular-nums ${isLocked ? 'text-amber-400' : 'text-cyan-400'}`}>
                              {isLocked
                                ? isFa
                                  ? 'درصد پورسانت: قفل شده'
                                  : 'Payout Rate: Locked'
                                : isFa
                                  ? `درصد پورسانت: ${lvl.commissionRatePercent}%`
                                  : `Payout Rate: ${lvl.commissionRatePercent}%`}
                            </span>
                          </div>
                        </div>

                        {lvl.members.length === 0 ? (
                          <div className="p-6 rounded-2xl bg-slate-900/50 text-center text-xs text-slate-400 border border-white/5">
                            {isFa
                              ? 'در حال حاضر عضوی در این لایه از زیرشاخه‌های شما ثبت نشده است.'
                              : 'No downline members currently registered in this tier under your network.'}
                          </div>
                        ) : (
                          <div className="overflow-x-auto">
                            <table className="w-full text-xs text-slate-300">
                              <thead>
                                <tr className="border-b border-white/10 text-slate-400">
                                  <th className={`p-2.5 ${dir === 'rtl' ? 'text-right' : 'text-left'}`}>{isFa ? 'عضو شبکه' : 'Member'}</th>
                                  <th className="p-2.5 text-center">{isFa ? 'شناسه' : 'User ID'}</th>
                                  <th className="p-2.5 text-center">{isFa ? 'رتبه' : 'Rank'}</th>
                                  <th className="p-2.5 text-center">{isFa ? 'سود زیرمجموعه' : 'Member Profit'}</th>
                                  <th className="p-2.5 text-center">{isFa ? 'پورسانت شما' : 'Your Commission'}</th>
                                  <th className={`p-2.5 ${dir === 'rtl' ? 'text-left' : 'text-right'}`}>{isFa ? 'وضعیت' : 'Status'}</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-white/5 tabular-nums">
                                {lvl.members.map((m) => {
                                  const isSelfMember = isSameIdentity(m);
                                  const canSeeMemberName = isAdmin || isSelfMember;
                                  return (
                                    <tr key={m.id} className="hover:bg-white/5 transition-colors">
                                      <td className="p-2.5 font-bold text-white">
                                        <span
                                          className={
                                            canSeeMemberName
                                              ? 'inline-flex items-center gap-1.5'
                                              : 'inline-block blur-[5px] select-none pointer-events-none opacity-80'
                                          }
                                          aria-label={!canSeeMemberName ? (isFa ? 'نام عضو مخفی شده' : 'Hidden member name') : undefined}
                                        >
                                          {m.name}
                                          {isSelfMember && !isAdmin && (
                                            <span className="text-[10px] font-mono text-cyan-400 font-normal">
                                              ({isFa ? 'شما' : 'You'})
                                            </span>
                                          )}
                                        </span>
                                      </td>
                                      <td className="p-2.5 text-center font-mono text-slate-400">{m.id}</td>
                                      <td className="p-2.5 text-center font-medium text-blue-300">{m.rank}</td>
                                      <td className="p-2.5 text-center font-mono text-slate-200">{(m.volumeUsdt || 0).toFixed(2)} USDT</td>
                                      <td className={`p-2.5 text-center font-mono font-bold ${isLocked ? 'text-amber-400' : 'text-emerald-400'}`}>
                                        {isLocked ? (isFa ? 'قفل شده' : 'Locked') : `${m.commissionEarnedUsdt.toFixed(2)} USDT`}
                                      </td>
                                      <td className={`p-2.5 ${dir === 'rtl' ? 'text-left' : 'text-right'} font-bold`}>
                                        <span className={m.status === 'active' ? 'text-emerald-400' : 'text-slate-500'}>
                                          {m.status === 'active' ? (isFa ? 'فعال' : 'Active') : (isFa ? 'غیرفعال' : 'Inactive')}
                                        </span>
                                      </td>
                                    </tr>
                                  );
                                })}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })
        )}
      </section>

      {/* Bottom Ranks Cross-Link */}
      <div className="pt-2 flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-900/60 border border-white/10 p-5">
        <div className="flex items-center gap-3">
          <Award className="w-5 h-5 text-amber-400 shrink-0" />
          <span className="text-xs sm:text-sm text-slate-300">
            {isFa
              ? 'آماده ارتقا به رتبه‌های لیدری و دریافت سهم از استخر ۳٪ هستید؟'
              : 'Ready to advance your Leadership Rank and unlock the 3% Leadership Pool?'}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('ranks')}
          className="px-4 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold transition cursor-pointer"
        >
          {isFa ? 'مشاهده رتبه‌ها و پاداش‌ها' : 'Explore Ranks & Pool'}
        </button>
      </div>

    </div>
  );
};

