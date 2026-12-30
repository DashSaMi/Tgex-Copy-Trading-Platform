import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Clock,
  Copy,
  ExternalLink,
  GitBranch,
  Link2,
  Network,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX,
  Users
} from 'lucide-react';
import { User } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { localizeBilingualLabel } from '../../services/displayLabels';
import {
  databaseService,
  formatReferralCode,
  getAccessibleLocalLayerCount,
  globalPositionLetterFromNumber,
  resolveGlobalPositionNumber
} from '../../services/db/databaseService';
import { formatGlobalPositionCode, formatGlobalPositionLabel, formatLocalOwnerLabel } from '../../services/db/positioning';

interface HybridNetworkTreeCardProps {
  user: User;
  onOpenNetwork?: () => void;
}

type CopyTarget = 'code' | 'link' | null;

/**
 * Hybrid Network Tree overview card shown on the user dashboard.
 * Surfaces the upline sponsor, referral code + shareable referral link,
 * network KPIs and the pending-placement notice in one container.
 */
export const HybridNetworkTreeCard: React.FC<HybridNetworkTreeCardProps> = ({ user, onOpenNetwork }) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';
  const [dbTick, setDbTick] = useState(0);
  const [copied, setCopied] = useState<CopyTarget>(null);

  useEffect(() => {
    const refresh = () => setDbTick((prev) => prev + 1);
    window.addEventListener('tgex_database_updated', refresh);
    window.addEventListener('tgex_db_updated', refresh);
    return () => {
      window.removeEventListener('tgex_database_updated', refresh);
      window.removeEventListener('tgex_db_updated', refresh);
    };
  }, []);

  const relationalData = useMemo(
    () => databaseService.getUserRelationalData(user.id || user.email),
    [user.id, user.email, dbTick]
  );

  const myDbUser = useMemo(
    () => databaseService.getUserById(user.id || user.email),
    [user.id, user.email, dbTick]
  );

  const totalNet = relationalData ? relationalData.totalNetworkCount : (user.totalNetworkCount ?? 0);
  const activeNet = relationalData ? relationalData.activeNetworkCount : (user.activeNetworkCount ?? 0);
  const inactiveNet = relationalData
    ? relationalData.inactiveNetworkCount
    : Math.max(0, totalNet - activeNet);
  const directNet = relationalData ? relationalData.directReferralsCount : (user.directReferralsCount ?? 0);
  const indirectNet = relationalData
    ? relationalData.indirectReferralsCount
    : Math.max(0, totalNet - directNet);
  const activityRate = totalNet > 0 ? ((activeNet / totalNet) * 100).toFixed(1) : '0';

  const referralCode = formatReferralCode(
    user.referralCode || relationalData?.user?.referralCode || user.id || 'DX-482917'
  );

  const referralLink = useMemo(() => {
    const origin =
      typeof window !== 'undefined' && window.location.origin && window.location.origin !== 'null'
        ? window.location.origin
        : 'https://tgex.online';
    return `${origin}/signup?ref=${encodeURIComponent(referralCode)}`;
  }, [referralCode]);

  const sponsorUser =
    relationalData?.sponsorUser ||
    (user.sponsorId ? databaseService.getUserById(user.sponsorId) : undefined);

  const sponsor = {
    name: sponsorUser?.fullName || user.sponsorName || 'Tgex Academy Head',
    username: sponsorUser?.username || 'academy_head',
    rank: localizeBilingualLabel(
      sponsorUser?.rank || (isFa ? 'Platinum Executive (مدیر ارشد و ریشه آکادمی)' : 'Platinum Executive (Academy Root)'),
      isFa
    ),
    level: localizeBilingualLabel(
      sponsorUser?.level || (isFa ? 'ریشه سیستم آکادمی (Academy Master Root)' : 'Academy Master Root'),
      isFa
    )
  };

  const placementStatus =
    (relationalData?.user as any)?.placementStatus ||
    myDbUser?.placementStatus ||
    user.placementStatus ||
    'ACTIVE';
  const isPendingPlacement = placementStatus === 'PENDING_PLACEMENT';

  const globalPosNumber = resolveGlobalPositionNumber({
    globalPosition:
      (relationalData?.user as any)?.globalPosition || myDbUser?.globalPosition || user.globalPosition,
    placementDepth:
      (relationalData?.user as any)?.placementDepth ?? myDbUser?.placementDepth ?? user.placementDepth,
    placementStatus,
    level: relationalData?.user?.level || myDbUser?.level || user.networkLevel,
    levelLetter: myDbUser?.levelLetter
  } as any);
  const globalPosLetter = globalPosNumber > 0 ? globalPositionLetterFromNumber(globalPosNumber) : '';
  const globalPositionDisplay = isPendingPlacement || !globalPosLetter
    ? '—'
    : formatGlobalPositionLabel(globalPosLetter, globalPosNumber, isFa);
  const globalPositionCode = isPendingPlacement || !globalPosLetter
    ? '—'
    : formatGlobalPositionCode(globalPosLetter, globalPosNumber);

  const rankName =
    relationalData?.user?.rank || myDbUser?.rank || user.rankName || 'استارتر (Starter)';
  const accessibleLayerCount = getAccessibleLocalLayerCount(
    rankName,
    myDbUser?.id || user.id,
    myDbUser?.email || user.email
  );
  // In your OWN local network you are the owner of your personal local
  // network, OUTSIDE the 20-layer commission matrix. The global seat
  // (جایگاه سراسری) is shown separately above and never changes with the viewer.
  const localLevel = formatLocalOwnerLabel(isFa);
  const displayName = user.fullName || relationalData?.user?.fullName || user.email?.split('@')[0] || (isFa ? 'کاربر گرامی' : 'Valued User');
  const displayUsername = myDbUser?.username || (user as any).username || user.email?.split('@')[0] || 'user';

  const fmt = (value: number) => value.toLocaleString(isFa ? 'fa-IR' : 'en-US');
  const rateLabel = isFa ? `${activityRate.replace('.', '٫')}٪` : `${activityRate}%`;

  const copyText = (text: string, target: Exclude<CopyTarget, null>) => {
    const fallback = () => {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.style.position = 'fixed';
        area.style.opacity = '0';
        area.style.left = '-9999px';
        document.body.appendChild(area);
        area.focus();
        area.select();
        document.execCommand('copy');
        document.body.removeChild(area);
      } catch {
        // ignore clipboard failures
      }
    };
    try {
      if (navigator?.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(fallback);
      } else {
        fallback();
      }
    } catch {
      fallback();
    }
    setCopied(target);
    window.setTimeout(() => setCopied((prev) => (prev === target ? null : prev)), 2000);
  };

  const stats = [
    {
      key: 'total',
      label: isFa ? 'مجموع اعضای شبکه' : 'Total Network Members',
      hint: isFa ? 'پوشش اعضای زیرمجموعه در لایه‌های فعال' : 'Downline coverage across active layers',
      value: fmt(totalNet),
      icon: Users,
      accent: 'text-blue-400',
      border: 'border-blue-500/20'
    },
    {
      key: 'direct',
      label: isFa ? 'معرفی مستقیم (Direct)' : 'Direct Referrals',
      hint: isFa ? 'ثبت‌نام مستقیم با کد معرف شما' : 'Signed up directly with your referral code',
      value: fmt(directNet),
      icon: UserPlus,
      accent: 'text-cyan-400',
      border: 'border-cyan-500/20'
    },
    {
      key: 'indirect',
      label: isFa ? 'غیرمستقیم (Indirect)' : 'Indirect Members',
      hint: isFa
        ? `توسط شما دعوت نشده (لایه‌های ۲ تا ${accessibleLayerCount.toLocaleString('fa-IR')})`
        : `Not invited by you (layers 2 to ${accessibleLayerCount})`,
      value: fmt(indirectNet),
      icon: Network,
      accent: 'text-purple-400',
      border: 'border-purple-500/20'
    },
    {
      key: 'active',
      label: isFa ? 'کاربران فعال (Active)' : 'Active Users',
      hint: isFa ? `${rateLabel} نرخ فعالیت کپی ترید` : `${rateLabel} copy-trade activity rate`,
      value: fmt(activeNet),
      icon: UserCheck,
      accent: 'text-emerald-400',
      border: 'border-emerald-500/20'
    },
    {
      key: 'inactive',
      label: isFa ? 'غیرفعال (Inactive)' : 'Inactive Users',
      hint: isFa ? 'حساب‌های بدون واریز یا کپی غیرفعال' : 'Accounts without deposits or inactive copy trading',
      value: fmt(inactiveNet),
      icon: UserX,
      accent: 'text-slate-400',
      border: 'border-white/10'
    }
  ];

  const ArrowIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;

  return (
    <section
      data-testid="hybrid-network-tree-card"
      className="rounded-3xl bg-[#0B0F17] border border-white/[0.08] overflow-hidden"
    >
      {/* Header */}
      <div className="p-5 sm:p-6 border-b border-white/[0.06] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-600/25 to-cyan-500/15 border border-blue-500/30 text-blue-400 flex items-center justify-center shrink-0">
            <GitBranch className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-white leading-snug">
              {isFa
                ? 'مدیریت و تحلیل سیستم هیبرید (Hybrid Network Tree)'
                : 'Hybrid Network Tree Management & Analytics'}
            </h2>
            <p className="text-xs text-slate-400 mt-1 leading-relaxed">
              {isFa
                ? 'مشاهده سلسله‌مراتب درختی، زنجیره معرف‌های بالادستی، و مانیتورینگ عملکرد زیرشاخه‌ها.'
                : 'View the tree hierarchy, upline sponsor chain, and monitor downline performance.'}
            </p>
          </div>
        </div>

        {onOpenNetwork && (
          <button
            type="button"
            onClick={onOpenNetwork}
            className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold transition shrink-0 cursor-pointer"
          >
            <span>{isFa ? 'مشاهده درخت کامل شبکه' : 'Open Full Network Tree'}</span>
            <ArrowIcon className="w-3.5 h-3.5" />
          </button>
        )}
      </div>

      {/* Pending placement notice */}
      {isPendingPlacement && (
        <div className="mx-5 sm:mx-6 mt-5 flex items-start gap-3 p-4 rounded-2xl bg-amber-500/10 border border-amber-400/25 text-amber-100">
          <Clock className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
          <p className="text-xs sm:text-sm leading-6">
            {isFa
              ? 'جایگاه کمیسیون‌دهی شما توسط فرد بالادستی در حال تعیین است. پس از تعیین جایگاه، ساختار شبکه و وضعیت کمیسیون شما به‌روزرسانی خواهد شد.'
              : 'Your commission placement is being assigned by your upline sponsor. Once the placement is confirmed, your network structure and commission status will be updated.'}
          </p>
        </div>
      )}

      {/* Compact tree strip */}
      <div className="px-5 sm:px-6 pt-5">
        <div className="rounded-2xl border border-white/[0.06] bg-slate-950/50 p-4 flex flex-col lg:flex-row items-stretch lg:items-center gap-3">
          {/* Upline */}
          <div className="flex-1 min-w-0 rounded-xl border border-amber-500/30 bg-amber-500/[0.06] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-amber-300">
                {isFa ? 'بالادستی شما (Upline)' : 'Your Upline'}
              </span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 font-mono">SP</span>
            </div>
            <div className="mt-1.5 text-xs font-bold text-white font-mono truncate">@{sponsor.username}</div>
            <div className="text-[10px] text-slate-400 truncate">{sponsor.name}</div>
          </div>

          <div className="hidden lg:flex items-center justify-center text-slate-600 shrink-0">
            <ArrowIcon className="w-4 h-4" />
          </div>

          {/* You */}
          <div className="flex-1 min-w-0 rounded-xl border border-blue-500/35 bg-blue-500/[0.07] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-blue-300">
                {isFa ? 'جایگاه شما (You)' : 'Your Node'}
              </span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 font-mono">
                {globalPositionDisplay}
              </span>
            </div>
            <div className="mt-1.5 text-xs font-bold text-white font-mono truncate">@{displayUsername}</div>
            <div className="text-[10px] text-slate-400 truncate">{displayName}</div>
            <div className="text-[10px] text-blue-300/90 font-mono truncate">
              {isPendingPlacement ? (isFa ? 'کد معرف: در انتظار فعال‌سازی' : 'Referral code: pending activation') : referralCode}
            </div>
          </div>

          <div className="hidden lg:flex items-center justify-center text-slate-600 shrink-0">
            <ArrowIcon className="w-4 h-4" />
          </div>

          {/* Downline summary */}
          <div className="flex-1 min-w-0 rounded-xl border border-emerald-500/25 bg-emerald-500/[0.05] p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-bold text-emerald-300">
                {isFa ? 'زیرشاخه‌های شما (Downline)' : 'Your Downline'}
              </span>
              <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 font-mono">
                {fmt(totalNet)}
              </span>
            </div>
            <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-400">
              <span>
                {isFa ? 'مستقیم' : 'Direct'}: <strong className="text-cyan-300 font-mono">{fmt(directNet)}</strong>
              </span>
              <span>
                {isFa ? 'غیرمستقیم' : 'Indirect'}: <strong className="text-purple-300 font-mono">{fmt(indirectNet)}</strong>
              </span>
              <span>
                {isFa ? 'فعال' : 'Active'}: <strong className="text-emerald-300 font-mono">{fmt(activeNet)}</strong>
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* KPI grid */}
      <div className="p-5 sm:p-6 grid grid-cols-2 lg:grid-cols-5 gap-3">
        {stats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.key}
              className={`p-4 rounded-2xl bg-slate-950/60 border ${stat.border} min-w-0 ${
                stat.key === 'inactive' ? 'col-span-2 lg:col-span-1' : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2 text-[11px] text-slate-400">
                <span className="truncate">{stat.label}</span>
                <Icon className={`w-4 h-4 shrink-0 ${stat.accent}`} />
              </div>
              <div className={`mt-2 text-2xl font-black font-mono tabular-nums ${stat.accent}`}>
                {stat.value}
              </div>
              <div className="mt-1 text-[10px] text-slate-500 leading-relaxed">{stat.hint}</div>
            </div>
          );
        })}
      </div>

      {/* Sponsor + Referral cards */}
      <div className="px-5 sm:px-6 pb-5 sm:pb-6 grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* SP card */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900/90 to-slate-950 border border-blue-500/20 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-blue-600/20 text-blue-400 border border-blue-500/30 flex items-center justify-center font-bold font-mono shrink-0">
                SP
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  {isFa ? 'بالادستی شما (Your Upline / Top Sponsor)' : 'Your Upline / Top Sponsor'}
                </h3>
                <span className="text-[11px] text-slate-400 block leading-relaxed">
                  {isFa
                    ? 'فردی که کد معرف خود را به شما داده و در بالای ساختار شبکه شما قرار دارد'
                    : 'The person who gave you their referral code and sits above you in the network'}
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-[10px] font-bold shrink-0">
              {isFa ? 'حامی فعال' : 'Active Sponsor'}
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950/70 border border-white/5 space-y-3 text-xs">
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400 shrink-0">{isFa ? 'نام و نام خانوادگی:' : 'Full Name:'}</span>
              <span className="font-bold text-white truncate">{sponsor.name}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400 shrink-0">{isFa ? 'نام کاربری حامی:' : 'Sponsor Username:'}</span>
              <span className="font-mono text-blue-400 font-bold truncate">@{sponsor.username}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400 shrink-0">{isFa ? 'رتبه سازمانی:' : 'Organizational Rank:'}</span>
              <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 font-bold border border-amber-500/20 text-end">
                {sponsor.rank}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400 shrink-0">{isFa ? 'سطح در کل شبکه:' : 'System-wide Level:'}</span>
              <span className="font-mono text-white text-end">{sponsor.level}</span>
            </div>
          </div>
        </div>

        {/* REF card */}
        <div className="p-5 rounded-2xl bg-gradient-to-br from-slate-900/90 via-slate-900/95 to-slate-950 border border-cyan-500/30 space-y-4 min-w-0">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-2xl bg-cyan-600/20 text-cyan-400 border border-cyan-500/30 flex items-center justify-center font-bold font-mono shrink-0">
                REF
              </div>
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-white truncate">
                  {isFa ? 'کد معرف اختصاصی شما' : 'Your Exclusive Referral Code'}
                </h3>
                <span className="text-[11px] text-slate-400 block">
                  {isFa ? 'مشخصات اختصاصی دعوت شما' : 'Your exclusive invite details'}
                </span>
              </div>
            </div>
            <span className="px-2.5 py-1 rounded-full bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 text-xs font-bold font-mono shrink-0">
              {referralCode}
            </span>
          </div>

          {isPendingPlacement ? (
            <div className="p-4 rounded-2xl bg-amber-500/5 border border-amber-500/25 space-y-2 text-xs">
              <div className="flex items-center gap-2 text-amber-300 font-bold">
                <Clock className="w-4 h-4" />
                <span>{isFa ? 'کد معرف شما هنوز فعال نشده است' : 'Your referral code is not active yet'}</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                {isFa
                  ? 'حساب شما در انتظار تعیین جایگاه توسط اسپانسر (یا مدیریت) است. بلافاصله پس از تأیید جایگاه، کد معرف و لینک دعوت اختصاصی شما در همین بخش فعال و قابل استفاده می‌شود.'
                  : 'Your account is waiting for its sponsor (or an admin) to assign your network seat. As soon as the placement is confirmed, your referral code and invite link will activate right here.'}
              </p>
            </div>
          ) : (
          <div className="p-4 rounded-2xl bg-slate-950/70 border border-white/5 space-y-3.5 text-xs">
            {/* Referral code */}
            <div className="space-y-1.5 min-w-0">
              <span className="text-slate-400 text-[11px] block">
                {isFa ? 'کد معرف اختصاصی شما:' : 'Your Referral Code:'}
              </span>
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="text"
                  readOnly
                  value={referralCode}
                  dir="ltr"
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full min-w-0 bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-sm font-mono font-bold text-emerald-400 focus:outline-none truncate"
                />
                <button
                  type="button"
                  onClick={() => copyText(referralCode, 'code')}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 border border-white/10 transition cursor-pointer"
                >
                  {copied === 'code' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-300" />
                  )}
                  <span>{copied === 'code' ? (isFa ? 'کپی شد' : 'Copied') : isFa ? 'کپی کد' : 'Copy Code'}</span>
                </button>
              </div>
            </div>

            {/* Referral link */}
            <div className="space-y-1.5 min-w-0">
              <span className="text-slate-400 text-[11px] flex items-center gap-1.5">
                <Link2 className="w-3.5 h-3.5 text-cyan-400" />
                {isFa ? 'لینک دعوت اختصاصی شما:' : 'Your Referral Link:'}
              </span>
              <div className="flex items-center gap-2 min-w-0">
                <input
                  type="text"
                  readOnly
                  value={referralLink}
                  dir="ltr"
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full min-w-0 bg-slate-900 border border-white/10 rounded-xl px-3 py-2 text-[11px] font-mono font-semibold text-cyan-300 focus:outline-none truncate"
                />
                <button
                  type="button"
                  onClick={() => copyText(referralLink, 'link')}
                  className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-1.5 shrink-0 border border-white/10 transition cursor-pointer"
                >
                  {copied === 'link' ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 text-slate-300" />
                  )}
                  <span>{copied === 'link' ? (isFa ? 'کپی شد' : 'Copied') : isFa ? 'کپی لینک' : 'Copy Link'}</span>
                </button>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <span className="text-[10px] text-slate-500 leading-relaxed">
                  {isFa
                    ? 'با باز کردن این لینک، صفحه ثبت‌نام با کد معرف شما به‌صورت خودکار پر می‌شود.'
                    : 'Opening this link takes new users to signup with your referral code pre-filled.'}
                </span>
                <a
                  href={referralLink}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 text-cyan-300 border border-cyan-500/25 text-[11px] font-bold transition shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isFa ? 'باز کردن صفحه ثبت‌نام' : 'Open Signup Page'}</span>
                </a>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3 pt-2 border-t border-white/5">
              <span className="text-slate-400">{isFa ? 'تعداد افراد دعوت‌شده مستقیم:' : 'Direct Referrals Count:'}</span>
              <span className="font-bold text-cyan-300 font-mono">
                {fmt(directNet)} {isFa ? 'نفر' : 'Users'}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">{isFa ? 'جایگاه سراسری:'  : 'Global Position:'}</span>
             
              <span className="font-mono text-white font-bold">{globalPositionCode}</span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">{isFa ? 'رتبه سازمانی شما:' : 'Your Organizational Rank:'}</span>
              <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 font-bold border border-amber-500/20 truncate max-w-[60%]">
                {localizeBilingualLabel(rankName, isFa)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-400">{isFa ? 'جایگاه محلی:' : 'Local Position:'}</span>
              <span className="font-mono text-white font-bold">{localLevel}</span>
            </div>
            <p className="text-[11px] text-slate-400 leading-relaxed pt-2 border-t border-white/5">
              {isFa
                ? 'کلیه کاربرانی که با کد معرف شما ثبت‌نام نمایند، به طور مستقیم و خودکار در ساختار زیرمجموعه شما قرار می‌گیرند.'
                : 'All users who register with your referral code are automatically placed directly inside your downline structure.'}
            </p>
          </div>
          )}

          {/* Own node chip: hide the code for pending members */}
        </div>
      </div>

      {/* Footer hint */}
      <div className="px-5 sm:px-6 pb-5 sm:pb-6">
        <div className="flex items-start gap-2.5 rounded-2xl border border-blue-500/20 bg-blue-950/30 p-3.5 text-[11px] text-blue-200 leading-relaxed">
          <ShieldCheck className="w-4 h-4 text-blue-400 shrink-0 mt-0.5" />
          <span>
            {isFa
              ? 'کد معرف و لینک دعوت شما دو شکل از یک شناسه هستند: کد برای درج دستی در فرم ثبت‌نام و لینک برای ارسال به دیگران که کد معرف را به‌صورت خودکار در صفحه ثبت‌نام پر می‌کند.'
              : 'Your referral code and referral link are two forms of the same identifier: the code is for manual entry, while the link opens signup with the code pre-filled automatically.'}
          </span>
        </div>
      </div>
    </section>
  );
};
