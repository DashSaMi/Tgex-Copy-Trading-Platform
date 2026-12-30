import React, { useState, useEffect } from 'react';
import {
  User,
  PageId,
  RankRequirementConfig,
  UserRankProgress
} from '../../types';
import { rankService } from '../../services/rankService';
import { useLanguage } from '../../context/LanguageContext';
import {
  Award,
  Crown,
  CheckCircle2,
  Lock,
  Sparkles,
  RefreshCw,
  Zap,
  Target,
  Sliders,
  Check,
  AlertCircle,
  Flame,
  ListChecks,
  X
} from 'lucide-react';

interface UserRankPageProps {
  user: User;
  onNavigate?: (page: PageId) => void;
  onUserUpdate?: (updatedUser: User) => void;
}

export const UserRankPage: React.FC<UserRankPageProps> = ({ user, onUserUpdate }) => {
  const { t, language, dir } = useLanguage();
  const isRtl = language === 'fa';

  const [progress, setProgress] = useState<UserRankProgress | null>(null);
  const [allRanks, setAllRanks] = useState<RankRequirementConfig[]>([]);
  const [selectedRankDetail, setSelectedRankDetail] = useState<RankRequirementConfig | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUpgrading, setIsUpgrading] = useState(false);
  const [showCelebrationModal, setShowCelebrationModal] = useState(false);
  const [newlyAchievedRank, setNewlyAchievedRank] = useState<RankRequirementConfig | null>(null);
  const [feedbackMsg, setFeedbackMsg] = useState<{ type: 'error' | 'info' | 'success'; text: string } | null>(null);

  // Re-evaluate modal state
  const [showReevaluateModal, setShowReevaluateModal] = useState(false);
  const [isEvaluating, setIsEvaluating] = useState(false);

  // Simulator / Sandbox state
  const [isSimulatorOpen, setIsSimulatorOpen] = useState(false);
  const [simVolume, setSimVolume] = useState<number>(user.networkVolumeUsdt ?? 0);
  const [simActiveUsers, setSimActiveUsers] = useState<number>(user.activeNetworkCount ?? 0);
  const [simTotalNetwork, setSimTotalNetwork] = useState<number>(user.totalNetworkCount ?? 0);
  const [simDirects, setSimDirects] = useState<number>(user.directReferralsCount ?? 0);

  const loadData = async (customMetrics?: {
    networkSize?: number;
    activeUsers?: number;
    networkVolume?: number;
    directQualified?: number;
  }) => {
    setIsLoading(true);
    try {
      const [prog, ranks] = await Promise.all([
        rankService.getUserRankProgress(user, customMetrics),
        rankService.getAllRanks()
      ]);
      setProgress(prog);
      setAllRanks(ranks);
      setSelectedRankDetail((prev) => prev || prog.nextRank || prog.currentRank);
    } catch (e) {
      console.error('Failed to load rank progress', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void rankService.loadRanksFromServer().finally(() => {
      void loadData();
    });
  }, [user]);

  const showFeedback = (type: 'error' | 'info' | 'success', text: string) => {
    setFeedbackMsg({ type, text });
    setTimeout(() => {
      setFeedbackMsg((curr) => (curr?.text === text ? null : curr));
    }, 5000);
  };

  const handleClaimUpgrade = async (targetRankId?: string) => {
    if (isUpgrading) return;
    setIsUpgrading(true);
    setFeedbackMsg(null);
    try {
      const res = await rankService.upgradeUserRank(user, targetRankId || progress?.nextRank?.id);
      if (res.success) {
        setNewlyAchievedRank(res.newRank);
        setShowCelebrationModal(true);
        if (onUserUpdate) {
          onUserUpdate(res.updatedUser);
        }
        await loadData();
      }
    } catch (err: any) {
      showFeedback('error', err.message || (isRtl ? 'خطا در ارتقای رتبه' : 'Rank upgrade error'));
    } finally {
      setIsUpgrading(false);
    }
  };

  const handleReevaluate = () => {
    setShowReevaluateModal(true);
    setIsEvaluating(true);
    setTimeout(async () => {
      await loadData();
      setIsEvaluating(false);
    }, 650);
  };

  const handleApplySimulation = () => {
    loadData({
      networkSize: simTotalNetwork,
      activeUsers: simActiveUsers,
      networkVolume: simVolume,
      directQualified: simDirects
    });
  };

  const handleResetToLive = () => {
    setSimVolume(user.networkVolumeUsdt ?? 0);
    setSimActiveUsers(user.activeNetworkCount ?? 0);
    setSimTotalNetwork(user.totalNetworkCount ?? 0);
    setSimDirects(user.directReferralsCount ?? 0);
    loadData();
  };

  const handleResetRankToAdvisor = async () => {
    setIsLoading(true);
    const updated = await rankService.resetUserRank(user, 'rank_advisor');
    if (onUserUpdate) onUserUpdate(updated);
    await loadData();
    setIsLoading(false);
  };

  const formatMetricValue = (val: number, format: string) => {
    if (format === 'currency') {
      return isRtl
        ? `${val.toLocaleString('fa-IR')} دلار`
        : `$${val.toLocaleString('en-US')}`;
    }
    if (format === 'percent') {
      return `${val.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}%`;
    }
    if (format === 'boolean') {
      return val >= 1 ? (isRtl ? 'تکمیل' : 'Done') : isRtl ? 'در انتظار' : 'Pending';
    }
    return isRtl ? `${val.toLocaleString('fa-IR')} نفر` : val.toLocaleString('en-US');
  };

  if (isLoading || !progress) {
    return (
      <div className="min-h-[420px] flex flex-col items-center justify-center space-y-3 text-slate-400">
        <RefreshCw className="w-7 h-7 animate-spin text-blue-500" />
        <div className="text-sm font-medium">{t('dash.rank.loading')}</div>
      </div>
    );
  }

  const isEligibleForUpgrade = progress.canUpgrade && progress.nextRank !== null;
  const completedTasksCount = progress.metrics.filter((m) => m.achieved).length;
  const totalTasksCount = progress.metrics.length;

  return (
    <div
      className="space-y-6 max-w-7xl mx-auto pb-12 text-slate-200 font-sans"
      dir={dir}
    >
      {/* Top Header */}
      <div className={`flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-5 ${isRtl ? 'text-right' : 'text-left'}`}>
        <div className="space-y-1">
          <div className="text-xs font-mono text-amber-400 font-bold flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5" />
            <span>{isRtl ? 'مسیر ارتقای رتبه و وظایف سازمانی' : 'ORGANIZATIONAL RANK & TASKS'}</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            {t('dash.rank.title')}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400">
            {t('dash.rank.subtitle')}
          </p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => setIsSimulatorOpen(!isSimulatorOpen)}
            className={`px-3.5 py-2 rounded-xl border transition flex items-center gap-2 text-xs font-semibold cursor-pointer ${
              isSimulatorOpen
                ? 'bg-blue-600 border-blue-500 text-white'
                : 'bg-slate-900 border-white/10 text-slate-300 hover:text-white hover:border-white/25'
            }`}
          >
            <Sliders className="w-4 h-4 text-blue-400" />
            <span>{isRtl ? 'شبیه‌ساز اهداف' : 'Rank Sandbox'}</span>
          </button>

          <button
            type="button"
            onClick={handleReevaluate}
            className="px-3.5 py-2 rounded-xl bg-slate-900 border border-white/10 text-slate-300 hover:text-white hover:border-white/25 transition flex items-center gap-2 text-xs font-semibold cursor-pointer"
          >
            <RefreshCw className="w-4 h-4 text-amber-400" />
            <span>{t('dash.rank.refresh_btn')}</span>
          </button>
        </div>
      </div>

      {/* Inline Feedback Notice */}
      {feedbackMsg && (
        <div
          className={`p-3.5 rounded-2xl border text-xs flex items-center justify-between gap-3 ${
            feedbackMsg.type === 'error'
              ? 'bg-rose-950/50 border-rose-500/35 text-rose-200'
              : feedbackMsg.type === 'success'
                ? 'bg-emerald-950/50 border-emerald-500/35 text-emerald-200'
                : 'bg-blue-950/50 border-blue-500/35 text-blue-200'
          }`}
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{feedbackMsg.text}</span>
          </div>
          <button type="button" onClick={() => setFeedbackMsg(null)} className="text-slate-400 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Expandable Simulator */}
      {isSimulatorOpen && (
        <div className="p-5 sm:p-6 rounded-2xl bg-slate-900/90 border border-blue-500/30 space-y-5">
          <div className="flex items-center justify-between border-b border-white/10 pb-3.5">
            <div className="flex items-center gap-2.5">
              <Sliders className="w-4 h-4 text-blue-400" />
              <div>
                <h3 className="font-bold text-white text-sm">
                  {isRtl ? 'شبیه‌ساز اهداف رتبه و حجم شبکه' : 'Rank Objectives & Volume Simulator'}
                </h3>
                <p className="text-xs text-slate-400">
                  {isRtl
                    ? 'مقادیر را تغییر دهید تا تاثیر آن بر وظایف و درصد پیشرفت ارتقا مشخص شود.'
                    : 'Adjust team metrics to preview rank progression.'}
                </p>
              </div>
            </div>
            <button type="button" onClick={() => setIsSimulatorOpen(false)} className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer">
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="p-3.5 rounded-xl bg-slate-950 border border-white/10 space-y-2">
              <label className="text-xs text-slate-400 block">{isRtl ? 'حجم فروش تیم (USDT)' : 'Team Volume (USDT)'}</label>
              <input
                type="number"
                value={simVolume}
                onChange={(e) => setSimVolume(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-900 border border-white/10 rounded-lg text-white font-mono text-xs focus:border-blue-500 outline-none"
              />
              <div className="flex gap-1.5">
                <button type="button" onClick={() => setSimVolume(100000)} className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer">100K</button>
                <button type="button" onClick={() => setSimVolume(500000)} className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer">500K</button>
                <button type="button" onClick={() => setSimVolume(2000000)} className="text-[10px] px-2 py-0.5 rounded bg-slate-800 text-slate-300 hover:bg-slate-700 cursor-pointer">2M</button>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-white/10 space-y-2">
              <label className="text-xs text-slate-400 block">{isRtl ? 'اعضای فعال شبکه' : 'Active Members'}</label>
              <input
                type="number"
                value={simActiveUsers}
                onChange={(e) => setSimActiveUsers(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-900 border border-white/10 rounded-lg text-white font-mono text-xs focus:border-blue-500 outline-none"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-white/10 space-y-2">
              <label className="text-xs text-slate-400 block">{isRtl ? 'کل جمعیت شبکه' : 'Total Network Size'}</label>
              <input
                type="number"
                value={simTotalNetwork}
                onChange={(e) => setSimTotalNetwork(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-900 border border-white/10 rounded-lg text-white font-mono text-xs focus:border-blue-500 outline-none"
              />
            </div>

            <div className="p-3.5 rounded-xl bg-slate-950 border border-white/10 space-y-2">
              <label className="text-xs text-slate-400 block">{isRtl ? 'معرف‌های مستقیم فعال' : 'Direct Qualified'}</label>
              <input
                type="number"
                value={simDirects}
                onChange={(e) => setSimDirects(Number(e.target.value))}
                className="w-full px-3 py-2 bg-slate-900 border border-white/10 rounded-lg text-white font-mono text-xs focus:border-blue-500 outline-none"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/10 flex-wrap">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleApplySimulation}
                className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
              >
                <Zap className="w-3.5 h-3.5" />
                <span>{isRtl ? 'محاسبه شبیه‌سازی' : 'Calculate Simulation'}</span>
              </button>
              <button
                type="button"
                onClick={handleResetToLive}
                className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-bold transition cursor-pointer"
              >
                {isRtl ? 'بازنشانی به مقادیر واقعی' : 'Reset to Live'}
              </button>
            </div>
            <button
              type="button"
              onClick={handleResetRankToAdvisor}
              className="text-xs text-rose-400 hover:text-rose-300 underline cursor-pointer"
            >
              {isRtl ? 'بازنشانی به رنک Advisor برای تست' : 'Reset to Advisor for re-test'}
            </button>
          </div>
        </div>
      )}

      {/* 1. CLEAN OVERVIEW: CURRENT RANK vs NEXT RANK GOAL */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Current Rank */}
        <div className="lg:col-span-5 p-6 rounded-2xl bg-gradient-to-br from-amber-500/10 via-[#0B0F17] to-slate-950 border border-amber-500/25 space-y-5 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-amber-300 flex items-center gap-1.5">
                <Award className="w-4 h-4" />
                <span>{t('dash.rank.current_rank_label')}</span>
              </span>
              <span className="font-mono text-slate-400 tabular-nums">
                {isRtl ? `سطح ${progress.currentRank.tierOrder}` : `Tier ${progress.currentRank.tierOrder}`}
              </span>
            </div>

            <div className="flex items-center gap-3.5">
              <div className="w-12 h-12 rounded-xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shrink-0">
                <Crown className="w-6 h-6" />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  {isRtl ? progress.currentRank.farsiName : progress.currentRank.name}
                </h2>
                <div className="text-xs text-amber-300/80 mt-0.5">
                  {isRtl
                    ? (progress.currentRank.farsiRequiredLevel || progress.currentRank.requiredLevel)
                    : progress.currentRank.requiredLevel}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-300 leading-relaxed">
              {isRtl
                ? (progress.currentRank.farsiDescription || progress.currentRank.description)
                : progress.currentRank.description}
            </p>
          </div>

          <div className="pt-4 border-t border-white/10 space-y-2">
            <div className="text-xs font-bold text-slate-300">{t('dash.rank.privileges_label')}</div>
            <div className="space-y-1.5">
              {(isRtl ? (progress.currentRank.farsiPrivileges || progress.currentRank.privileges) : progress.currentRank.privileges).map((p, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs text-slate-200">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{p}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Next Rank & Overall Progress */}
        <div className="lg:col-span-7 p-6 rounded-2xl bg-[#0B0F17] border border-white/10 space-y-5 flex flex-col justify-between">
          {progress.nextRank ? (
            <>
              <div className="space-y-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-blue-300 flex items-center gap-1.5">
                    <Target className="w-4 h-4" />
                    <span>{t('dash.rank.next_rank_title')}</span>
                  </span>
                  <span className={`font-mono font-bold tabular-nums ${isEligibleForUpgrade ? 'text-emerald-400' : 'text-blue-400'}`}>
                    {isRtl
                      ? `${completedTasksCount.toLocaleString('fa-IR')} از ${totalTasksCount.toLocaleString('fa-IR')} وظیفه تکمیل‌شده`
                      : `${completedTasksCount} / ${totalTasksCount} tasks completed`}
                  </span>
                </div>

                <div className="flex items-center justify-between gap-4 flex-wrap">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-blue-500/15 border border-blue-500/35 text-blue-400 flex items-center justify-center shrink-0">
                      <Sparkles className="w-6 h-6" />
                    </div>
                    <div>
                      <h2 className="text-xl sm:text-2xl font-black text-white">
                        {isRtl ? progress.nextRank.farsiName : progress.nextRank.name}
                      </h2>
                      <div className="text-xs text-blue-300/80 mt-0.5">
                        {isRtl
                          ? (progress.nextRank.farsiRequiredLevel || progress.nextRank.requiredLevel)
                          : progress.nextRank.requiredLevel}
                      </div>
                    </div>
                  </div>

                  <div className="text-left sm:text-right">
                    <div className={`text-2xl sm:text-3xl font-black font-mono tabular-nums ${isEligibleForUpgrade ? 'text-emerald-400' : 'text-white'}`}>
                      {progress.overallProgressPercent.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}%
                    </div>
                    <div className="text-[11px] text-slate-400">
                      {isRtl ? 'پیشرفت کلی ارتقا' : 'Overall readiness'}
                    </div>
                  </div>
                </div>

                {/* Single Clean Overall Progress Bar */}
                <div className="space-y-2">
                  <div className="w-full h-3 rounded-lg bg-slate-950 border border-white/10 overflow-hidden">
                    <div
                      className={`h-full transition-all duration-500 ${
                        isEligibleForUpgrade
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                          : 'bg-gradient-to-r from-blue-600 to-cyan-400'
                      }`}
                      style={{ width: `${Math.max(0, Math.min(100, progress.overallProgressPercent))}%` }}
                    />
                  </div>
                  <p className="text-xs text-slate-400">
                    {isRtl
                      ? (progress.nextRank.farsiDescription || progress.nextRank.description)
                      : progress.nextRank.description}
                  </p>
                </div>
              </div>

              <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="text-xs text-slate-400">
                  {isEligibleForUpgrade
                    ? isRtl
                      ? 'تمام وظایف این رتبه با موفقیت تکمیل شده است.'
                      : 'All required tasks are complete.'
                    : isRtl
                      ? `برای باز شدن ${progress.nextRank.farsiName}، وظایف بخش پایین را تکمیل کنید.`
                      : `Complete the tasks below to unlock ${progress.nextRank.name}.`}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    if (!progress.canUpgrade || progress.overallProgressPercent < 100) {
                      showFeedback(
                        'info',
                        isRtl
                          ? `هنوز ${(totalTasksCount - completedTasksCount).toLocaleString('fa-IR')} وظیفه تا تکمیل ۱۰۰٪ شرایط ارتقا به «${progress.nextRank?.farsiName}» باقی مانده است.`
                          : `${totalTasksCount - completedTasksCount} task(s) remaining before upgrading to ${progress.nextRank?.name}.`
                      );
                      return;
                    }
                    handleClaimUpgrade(progress.nextRank?.id);
                  }}
                  disabled={isUpgrading}
                  className={`px-5 py-2.5 rounded-xl font-bold text-xs flex items-center justify-center gap-2 transition cursor-pointer shrink-0 disabled:opacity-50 ${
                    isEligibleForUpgrade
                      ? 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 shadow-lg shadow-emerald-500/20'
                      : 'bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10'
                  }`}
                >
                  {isUpgrading ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>{isRtl ? 'در حال ارتقا...' : 'Upgrading...'}</span>
                    </>
                  ) : isEligibleForUpgrade ? (
                    <>
                      <Flame className="w-4 h-4" />
                      <span>{isRtl ? `ارتقا به ${progress.nextRank.farsiName}` : `Promote to ${progress.nextRank.name}`}</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5 text-amber-400" />
                      <span>{isRtl ? `تکمیل‌شده: ${progress.overallProgressPercent.toLocaleString('fa-IR')}٪` : `Progress: ${progress.overallProgressPercent}%`}</span>
                    </>
                  )}
                </button>
              </div>
            </>
          ) : (
            <div className="text-center py-8 space-y-2 my-auto">
              <Crown className="w-10 h-10 text-amber-400 mx-auto" />
              <h3 className="text-lg font-bold text-white">{t('dash.rank.max_rank_reached')}</h3>
              <p className="text-xs text-slate-400">{t('dash.rank.max_rank_desc')}</p>
            </div>
          )}
        </div>
      </section>

      {/* 2. CLEAR TASKS & SIMPLE PROGRESS BARS SECTION */}
      <section className="p-5 sm:p-7 rounded-2xl bg-[#0B0F17] border border-white/10 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-white/10 pb-4">
          <div className="space-y-1">
            <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
              <ListChecks className="w-5 h-5 text-cyan-400 shrink-0" />
              <span>
                {progress.nextRank
                  ? isRtl
                    ? `وظایف و پیش‌نیازهای ارتقا به ${progress.nextRank.farsiName}`
                    : `Tasks to Unlock ${progress.nextRank.name}`
                  : isRtl
                    ? 'وظایف و پیش‌نیازهای رتبه فعلی'
                    : 'Current Rank Tasks'}
              </span>
            </h2>
            <p className="text-xs text-slate-400">
              {isRtl
                ? 'برای رسیدن به رتبه بعدی، هر کدام از موارد زیر باید به ۱۰۰٪ برسد.'
                : 'Reach 100% on each task below to qualify for the next rank.'}
            </p>
          </div>

          <div className="flex items-center gap-3 text-xs bg-slate-950 border border-white/10 px-3.5 py-2 rounded-xl shrink-0">
            <span className="text-slate-400">{isRtl ? 'وضعیت کلی وظایف:' : 'Tasks Status:'}</span>
            <span className={`font-mono font-bold tabular-nums ${completedTasksCount === totalTasksCount ? 'text-emerald-400' : 'text-cyan-300'}`}>
              {isRtl
                ? `${completedTasksCount.toLocaleString('fa-IR')} از ${totalTasksCount.toLocaleString('fa-IR')} انجام شده`
                : `${completedTasksCount} / ${totalTasksCount} done`}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {progress.metrics.map((metric, idx) => {
            const pct = Math.max(0, Math.min(100, metric.percent));
            const remaining = Math.max(0, metric.required - metric.current);
            return (
              <div
                key={metric.id}
                className={`p-4 sm:p-5 rounded-2xl border transition-colors space-y-3.5 ${
                  metric.achieved
                    ? 'bg-emerald-950/15 border-emerald-500/30'
                    : 'bg-slate-950/80 border-white/10'
                }`}
              >
                {/* Row 1: Step # + Task Title + Simple Status */}
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    {metric.achieved ? (
                      <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
                        <CheckCircle2 className="w-4 h-4" />
                      </div>
                    ) : (
                      <div className="w-7 h-7 rounded-lg bg-blue-500/15 text-blue-300 border border-blue-500/30 flex items-center justify-center text-xs font-mono font-bold shrink-0">
                        {idx + 1}
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-sm font-bold text-white truncate">
                        {isRtl ? metric.farsiName : metric.name}
                      </div>
                    </div>
                  </div>

                  <span
                    className={`text-xs font-bold font-mono tabular-nums shrink-0 ${
                      metric.achieved ? 'text-emerald-400' : 'text-blue-300'
                    }`}
                  >
                    {metric.achieved
                      ? isRtl
                        ? 'تکمیل شد ✓'
                        : 'Done ✓'
                      : `${pct.toLocaleString(isRtl ? 'fa-IR' : 'en-US')}%`}
                  </span>
                </div>

                {/* Row 2: Single Clean Progress Bar */}
                <div className="w-full h-2.5 rounded-lg bg-slate-900 border border-white/5 overflow-hidden">
                  <div
                    className={`h-full transition-all duration-500 ${
                      metric.achieved
                        ? 'bg-emerald-500'
                        : 'bg-gradient-to-r from-blue-500 to-cyan-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {/* Row 3: Simple Current vs Required Readout */}
                <div className="flex items-center justify-between gap-2 text-xs font-sans tabular-nums text-slate-400">
                  <span>
                    {isRtl ? 'انجام‌شده:' : 'Current:'}{' '}
                    <strong className="text-white font-semibold">
                      {formatMetricValue(metric.current, metric.format)}
                    </strong>
                  </span>
                  <span>
                    {metric.achieved
                      ? isRtl
                        ? `هدف: ${formatMetricValue(metric.required, metric.format)}`
                        : `Target: ${formatMetricValue(metric.required, metric.format)}`
                      : metric.format === 'boolean'
                        ? isRtl
                          ? 'نیازمند تایید مدیریت'
                          : 'Requires approval'
                        : isRtl
                          ? `باقی‌مانده: ${formatMetricValue(remaining, metric.format)} (از ${formatMetricValue(metric.required, metric.format)})`
                          : `Remaining: ${formatMetricValue(remaining, metric.format)} (Goal: ${formatMetricValue(metric.required, metric.format)})`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* 3. ALL RANKS ROADMAP */}
      <section className="p-5 sm:p-7 rounded-2xl bg-[#0B0F17] border border-white/10 space-y-5">
        <div className="border-b border-white/10 pb-4">
          <h2 className="text-lg sm:text-xl font-black text-white flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-400" />
            <span>{t('dash.rank.roadmap_title')}</span>
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            {t('dash.rank.roadmap_subtitle')}
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {allRanks.map((rank) => {
            const isCurrent = rank.id === progress.currentRank.id;
            const isUnlocked = rank.tierOrder <= progress.currentRank.tierOrder;
            const isNext = progress.nextRank && rank.id === progress.nextRank.id;
            const isSelected = selectedRankDetail?.id === rank.id;

            return (
              <button
                type="button"
                key={rank.id}
                onClick={() => setSelectedRankDetail(rank)}
                className={`p-4 sm:p-5 rounded-2xl border transition text-start flex flex-col justify-between space-y-3.5 cursor-pointer ${
                  isCurrent
                    ? 'bg-gradient-to-b from-amber-500/15 to-slate-950 border-amber-500/40'
                    : isNext
                      ? 'bg-gradient-to-b from-blue-500/15 to-slate-950 border-blue-500/40'
                      : isUnlocked
                        ? 'bg-slate-950/80 border-white/15 hover:border-white/30'
                        : 'bg-slate-950/40 border-white/10 opacity-75 hover:opacity-100'
                } ${isSelected ? 'ring-2 ring-cyan-400/70' : ''}`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span
                    className="w-7 h-7 rounded-lg bg-slate-900 border border-white/10 flex items-center justify-center text-xs font-mono font-bold"
                    style={{ color: rank.badgeColor }}
                  >
                    {rank.tierOrder}
                  </span>

                  <span
                    className={`text-[11px] font-bold ${
                      isCurrent
                        ? 'text-amber-300'
                        : isNext
                          ? 'text-blue-300'
                          : isUnlocked
                            ? 'text-emerald-400'
                            : 'text-slate-500'
                    }`}
                  >
                    {isCurrent
                      ? t('dash.rank.current_rank_tag')
                      : isNext
                        ? isRtl
                          ? 'هدف بعدی'
                          : 'Next Goal'
                        : isUnlocked
                          ? t('dash.rank.achieved_tag')
                          : t('dash.rank.locked_tag')}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-white">{isRtl ? rank.farsiName : rank.name}</h3>
                  <div className="text-xs text-slate-400 mt-0.5">
                    {isRtl ? (rank.farsiRequiredLevel || rank.requiredLevel) : rank.requiredLevel}
                  </div>
                </div>

                <div className="space-y-1.5 text-xs pt-3 border-t border-white/10 text-slate-300 w-full">
                  {rank.requiredCapital !== undefined && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">{isRtl ? 'سرمایه فعال:' : 'Capital:'}</span>
                      <span className="font-semibold tabular-nums text-white">
                        {formatMetricValue(rank.requiredCapital, 'currency')}
                      </span>
                    </div>
                  )}
                  {rank.requiredDirectActive !== undefined && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">{isRtl ? 'معرف مستقیم:' : 'Direct:'}</span>
                      <span className="font-semibold tabular-nums text-cyan-400">
                        {formatMetricValue(rank.requiredDirectActive, 'number')}
                      </span>
                    </div>
                  )}
                  {rank.requiredLegRank && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">{isRtl ? 'شرط خط زیرمجموعه:' : 'Leg Rank:'}</span>
                      <span className="font-semibold tabular-nums text-blue-400">
                        {rank.requiredLegRank.count} × {rank.requiredLegRank.rankName}
                      </span>
                    </div>
                  )}
                  {rank.requiredTeamAum !== undefined && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">{isRtl ? 'حجم AUM تیم:' : 'Team AUM:'}</span>
                      <span className="font-semibold tabular-nums text-white">
                        {formatMetricValue(rank.requiredTeamAum, 'currency')}
                      </span>
                    </div>
                  )}
                  {rank.leadershipPoolSharePercent > 0 && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">{t('dash.rank.leadership_share') || 'سهم رهبری'}:</span>
                      <span className="font-mono text-amber-400 font-bold tabular-nums">
                        {rank.leadershipPoolSharePercent.toLocaleString(isRtl ? 'fa-IR' : 'en-US')} {isRtl ? 'امتیاز' : 'pts'}
                      </span>
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Rank Details Drawer */}
        {selectedRankDetail && (
          <div className="p-5 rounded-2xl bg-slate-950 border border-white/10 space-y-4">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2.5">
                <Crown className="w-5 h-5" style={{ color: selectedRankDetail.badgeColor }} />
                <h3 className="font-bold text-white text-sm sm:text-base">
                  {t('dash.rank.detailed_rules')} — {isRtl ? selectedRankDetail.farsiName : selectedRankDetail.name}
                </h3>
              </div>
              <span className="text-xs text-slate-400 font-mono">#{selectedRankDetail.tierOrder}</span>
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-slate-900/60 border border-white/5">
                <span className="text-slate-400 block mb-1">{t('dash.rank.required_matrix_level')}:</span>
                <span className="font-bold text-white">
                  {isRtl ? (selectedRankDetail.farsiRequiredLevel || selectedRankDetail.requiredLevel) : selectedRankDetail.requiredLevel}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-white/5">
                <span className="text-slate-400 block mb-1">{isRtl ? 'حداقل سرمایه فعال:' : 'Min Capital:'}</span>
                <span className="font-bold text-emerald-400 tabular-nums">
                  {formatMetricValue(selectedRankDetail.requiredCapital ?? 50, 'currency')}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-white/5">
                <span className="text-slate-400 block mb-1">{isRtl ? 'حداقل معرفی مستقیم:' : 'Min Direct Active:'}</span>
                <span className="font-bold text-cyan-400 tabular-nums">
                  {formatMetricValue(selectedRankDetail.requiredDirectActive ?? 0, 'number')}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-slate-900/60 border border-white/5">
                <span className="text-slate-400 block mb-1">{isRtl ? 'حداقل حجم AUM تیم:' : 'Min Team AUM:'}</span>
                <span className="font-bold text-purple-400 tabular-nums">
                  {formatMetricValue(selectedRankDetail.requiredTeamAum ?? 0, 'currency')}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {(isRtl ? (selectedRankDetail.farsiPrivileges || selectedRankDetail.privileges) : selectedRankDetail.privileges).map((priv, idx) => (
                <div key={idx} className="flex items-center gap-2 text-xs text-slate-300 bg-slate-900/40 p-2.5 rounded-xl">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{priv}</span>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-white/10 flex items-center justify-between flex-wrap gap-3">
              <div className="text-xs text-slate-400">
                {isRtl
                  ? 'در صورت تکمیل بودن تمام پیش‌نیازها، می‌توانید ارتقا را ثبت کنید.'
                  : 'Once all prerequisites are met, submit your promotion here.'}
              </div>
              <button
                type="button"
                onClick={() => handleClaimUpgrade(selectedRankDetail.id)}
                disabled={isUpgrading}
                className="px-5 py-2.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isUpgrading ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    <span>{isRtl ? 'در حال ثبت...' : 'Upgrading...'}</span>
                  </>
                ) : (
                  <>
                    <Flame className="w-4 h-4" />
                    <span>{isRtl ? `ثبت ارتقا به ${selectedRankDetail.farsiName}` : `Promote to ${selectedRankDetail.name}`}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* CELEBRATION MODAL */}
      {showCelebrationModal && newlyAchievedRank && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="max-w-md w-full p-7 rounded-3xl bg-gradient-to-b from-slate-900 to-slate-950 border border-emerald-500/40 shadow-2xl space-y-5 text-center">
            <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center mx-auto">
              <Crown className="w-8 h-8" />
            </div>

            <div className="space-y-2">
              <div className="text-emerald-300 font-bold text-xs flex items-center justify-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isRtl ? 'ارتقای رسمی رنک ثبت شد' : 'Rank Promotion Confirmed'}</span>
              </div>
              <h2 className="text-xl font-black text-white">
                {isRtl ? `تبریک! به رنک «${newlyAchievedRank.farsiName}» ارتقا یافتید.` : `Congratulations! You reached ${newlyAchievedRank.name}.`}
              </h2>
              <p className="text-xs text-slate-300 leading-relaxed">
                {isRtl
                  ? 'رتبه جدید و لایه‌های کمیسیون متناظر آن با موفقیت برای حساب شما فعال شد.'
                  : 'Your new rank and unlocked matrix commission depth are now active.'}
              </p>
            </div>

            <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 text-xs text-start space-y-2">
              {(isRtl ? (newlyAchievedRank.farsiPrivileges || newlyAchievedRank.privileges) : newlyAchievedRank.privileges).map((p, idx) => (
                <div key={idx} className="text-slate-300 flex items-center gap-2">
                  <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>{p}</span>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowCelebrationModal(false)}
              className="w-full py-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs transition cursor-pointer"
            >
              {isRtl ? 'بازگشت به داشبورد' : 'Continue'}
            </button>
          </div>
        </div>
      )}

      {/* RE-EVALUATION MODAL */}
      {showReevaluateModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-md">
          <div className="max-w-md w-full p-6 rounded-2xl bg-slate-900 border border-white/15 shadow-2xl space-y-5">
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <div className="flex items-center gap-2">
                <RefreshCw className={`w-4 h-4 text-amber-400 ${isEvaluating ? 'animate-spin' : ''}`} />
                <h3 className="font-bold text-white text-sm">
                  {isRtl ? 'بررسی وضعیت فعلی شاخص‌ها' : 'Live Criteria Check'}
                </h3>
              </div>
              <button type="button" onClick={() => setShowReevaluateModal(false)} className="text-slate-400 hover:text-white cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>

            {isEvaluating ? (
              <div className="py-6 text-center space-y-2.5">
                <RefreshCw className="w-7 h-7 animate-spin text-blue-400 mx-auto" />
                <p className="text-xs text-slate-300">{isRtl ? 'در حال به‌روزرسانی وظایف و شاخص‌ها...' : 'Refreshing live network metrics...'}</p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="space-y-2">
                  {progress.metrics.map((m) => (
                    <div key={m.id} className="p-3 rounded-xl bg-slate-950 border border-white/5 flex items-center justify-between text-xs">
                      <span className="text-slate-300">{isRtl ? m.farsiName : m.name}</span>
                      <span className={`font-mono font-bold flex items-center gap-1 ${m.achieved ? 'text-emerald-400' : 'text-amber-300'}`}>
                        {m.achieved ? <Check className="w-3.5 h-3.5" /> : <Lock className="w-3 h-3" />}
                        <span>
                          {formatMetricValue(m.current, m.format)} / {formatMetricValue(m.required, m.format)}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={() => setShowReevaluateModal(false)}
                  className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition cursor-pointer"
                >
                  {isRtl ? 'بستن' : 'Close'}
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
