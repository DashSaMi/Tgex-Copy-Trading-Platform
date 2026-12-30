import React from 'react';
import {
  Award,
  BadgeDollarSign,
  Bell,
  Info,
  Layers,
  LayoutDashboard,
  Megaphone,
  MessageSquare,
  RefreshCw,
  Settings,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';

interface PreviewNavItem {
  icon: LucideIcon;
  label: string;
  active?: boolean;
}

interface PreviewNavGroup {
  label: string;
  items: PreviewNavItem[];
}

const BAR_HEIGHTS = [34, 46, 40, 58, 50, 68, 56, 74, 62, 82, 70, 88];

/**
 * Schematic preview of the real user dashboard. Labels come from the actual
 * dashboard tabs and KPIs, while every figure and chart bar is a neutral
 * placeholder (— / decorative bars) so no fictional account data is shown.
 */
export const DashboardPreviewMock: React.FC<{ isFa: boolean; dir: 'rtl' | 'ltr' }> = ({
  isFa,
  dir,
}) => {
  const L = (fa: string, en: string) => (isFa ? fa : en);

  const navGroups: PreviewNavGroup[] = [
    {
      label: L('نمای کلی و مالی', 'Workspace'),
      items: [
        { icon: LayoutDashboard, label: L('نمای کلی', 'Overview'), active: true },
        { icon: TrendingUp, label: L('درآمدها و گزارش مالی', 'Earnings & Ledgers') },
        { icon: Wallet, label: L('برداشت و ثبت ولت', 'Wallet & Withdrawals') },
      ],
    },
    {
      label: L('شبکه و جایگاه', 'Network & Growth'),
      items: [
        { icon: Users, label: L('شبکه و ساختار من', 'My Network & Tree') },
        { icon: UserPlus, label: L('معرفی‌های مستقیم', 'Direct Referrals') },
        { icon: Layers, label: L('سیستم هیبرید ۲۰ سطحی', '20 Hybrid Levels') },
        { icon: Award, label: L('رتبه سازمانی', 'Rank Milestones') },
        { icon: Megaphone, label: L('تبلیغات و بورد شخصی', 'Ads & Personal Board') },
      ],
    },
    {
      label: L('حساب و پشتیبانی', 'Account'),
      items: [
        { icon: ShieldCheck, label: L('پروفایل و امنیت', 'Profile & Security') },
        { icon: Bell, label: L('اعلان‌ها', 'Notifications') },
        { icon: MessageSquare, label: L('تیکت‌های پشتیبانی', 'Support Tickets') },
        { icon: Settings, label: L('تنظیمات', 'Settings') },
      ],
    },
  ];

  const mobileTabs = [
    L('نمای کلی', 'Overview'),
    L('درآمدها', 'Earnings'),
    L('شبکه', 'Network'),
    L('رتبه', 'Rank'),
    L('امنیت', 'Security'),
  ];

  const quickAccess = [
    { icon: MessageSquare, label: L('ثبت تیکت پشتیبانی', 'Submit a support ticket') },
    { icon: ShieldCheck, label: L('احراز هویت دو مرحله‌ای (TOTP)', 'Two-factor authentication (TOTP)') },
    { icon: Settings, label: L('تنظیمات زبان رابط', 'Interface language settings') },
  ];

  return (
    <div
      dir={dir}
      className="relative overflow-hidden rounded-[1.9rem] border border-white/10 bg-[#060913] shadow-2xl shadow-blue-950/40"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-28 end-8 h-64 w-64 rounded-full bg-blue-600/20 blur-[100px]"
      />

      {/* Window bar */}
      <div className="relative flex items-center justify-between gap-3 border-b border-white/[0.07] bg-white/[0.025] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
          </div>
          <span className="truncate text-[11px] font-bold text-slate-300">
            {L('پیش‌نمایش شماتیک پنل کاربری', 'Schematic user dashboard preview')}
          </span>
        </div>
        <span className="hidden shrink-0 items-center gap-1.5 rounded-full border border-amber-400/20 bg-amber-400/10 px-2.5 py-1 text-[10px] font-bold text-amber-200 sm:inline-flex">
          <Info className="h-3 w-3" />
          {L('شماتیک؛ بدون داده واقعی', 'Schematic; no real data')}
        </span>
      </div>

      <div className="relative flex">
        {/* Sidebar (sm+) */}
        <aside className="hidden w-[184px] shrink-0 flex-col gap-3.5 border-e border-white/[0.06] bg-[#070B17] p-3 sm:flex lg:w-[198px] lg:p-3.5">
          <div className="flex items-center gap-2 px-1">
            <span className="flex h-7 w-7 items-center justify-center rounded-xl bg-gradient-to-tr from-blue-600 via-blue-500 to-cyan-400 font-mono text-[10px] font-black text-white">
              TG
            </span>
            <div className="min-w-0">
              <div className="truncate text-[10.5px] font-black text-white">
                {L('پنل کاربری', 'User Dashboard')}
              </div>
              <div className="truncate text-[9px] text-slate-500">
                {L('پیش‌نمایش شماتیک', 'Schematic preview')}
              </div>
            </div>
          </div>

          {navGroups.map((group) => (
            <div key={group.label}>
              <div className="mb-1.5 px-1.5 text-[9px] font-bold text-slate-500">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[10px] font-semibold ${
                        item.active
                          ? 'border border-cyan-400/20 bg-cyan-400/[0.1] text-cyan-100'
                          : 'border border-transparent text-slate-400'
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5 shrink-0" />
                      <span className="truncate">{item.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </aside>

        {/* Main workspace */}
        <div className="min-w-0 flex-1 p-3.5 sm:p-4 lg:p-5">
          {/* Mobile tab strip */}
          <div className="mb-3 flex gap-1.5 overflow-hidden sm:hidden" aria-hidden="true">
            {mobileTabs.map((tab, index) => (
              <span
                key={tab}
                className={`shrink-0 rounded-lg border px-2 py-1 text-[9.5px] font-bold ${
                  index === 0
                    ? 'border-cyan-400/25 bg-cyan-400/10 text-cyan-100'
                    : 'border-white/[0.07] bg-white/[0.025] text-slate-400'
                }`}
              >
                {tab}
              </span>
            ))}
          </div>

          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-black text-white">{L('نمای کلی', 'Overview')}</h3>
            <span className="rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[9.5px] font-bold text-slate-400">
              {L('پیش‌نمایش', 'Preview')}
            </span>
          </div>

          {/* KPI grid */}
          <div className="mt-3 grid grid-cols-2 gap-2.5">
            {/* Callex balance */}
            <div className="flex flex-col rounded-xl border border-white/[0.07] bg-[#0B101D] p-3">
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span className="truncate">{L('موجودی کل حساب کلکس', 'Callex Account Balance')}</span>
                <RefreshCw className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-white/90" dir="ltr">
                —
              </div>
              <div className="mt-2 space-y-1 border-t border-white/[0.06] pt-2 text-[9.5px] text-slate-500">
                <div className="flex items-center justify-between gap-2">
                  <span>{L('واریز اولیه', 'Initial deposit')}</span>
                  <span className="font-mono">—</span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span>{L('سود کل / سود هفته', 'Total / weekly profit')}</span>
                  <span className="font-mono">—</span>
                </div>
              </div>
            </div>

            {/* Total rewards */}
            <div className="flex flex-col rounded-xl border border-white/[0.07] bg-[#0B101D] p-3">
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span className="truncate">{L('مجموع پاداش‌ها', 'Total Rewards')}</span>
                <BadgeDollarSign className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-white/90" dir="ltr">
                —
              </div>
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 text-[9.5px] text-slate-500">
                <span>{L('درآمد ماه جاری', 'Current month')}</span>
                <span className="font-mono">—</span>
              </div>
            </div>

            {/* Network profit */}
            <div className="flex flex-col rounded-xl border border-white/[0.07] bg-[#0B101D] p-3">
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span className="truncate">{L('سود کل معاملات شبکه', 'Network Trading Profit')}</span>
                <TrendingUp className="h-3.5 w-3.5 shrink-0 text-blue-400" />
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-white/90" dir="ltr">
                —
              </div>
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 text-[9.5px] text-slate-500">
                <span>{L('سرمایه در گردش شبکه', 'Network capital')}</span>
                <span className="font-mono">—</span>
              </div>
            </div>

            {/* Network members */}
            <div className="flex flex-col rounded-xl border border-white/[0.07] bg-[#0B101D] p-3">
              <div className="flex items-center justify-between gap-2 text-[10px] text-slate-400">
                <span className="truncate">{L('مجموع شبکه', 'Total Network')}</span>
                <Users className="h-3.5 w-3.5 shrink-0 text-cyan-400" />
              </div>
              <div className="mt-1.5 font-mono text-lg font-bold text-white/90" dir="ltr">
                —
              </div>
              <div className="mt-auto flex items-center justify-between gap-2 border-t border-white/[0.06] pt-2 text-[9.5px] text-slate-500">
                <span>{L('مستقیم', 'Direct')}: —</span>
                <span>{L('غیرمستقیم', 'Indirect')}: —</span>
              </div>
            </div>
          </div>

          {/* Rank & slot strip */}
          <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-[#0B101D] px-3 py-2.5">
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              <Layers className="h-3.5 w-3.5 shrink-0 text-amber-400" />
              <span>{L('رتبه و ظرفیت جایگاه', 'Rank & Level Capacity')}</span>
            </div>
            <div className="flex items-center gap-3 text-[9.5px] text-slate-500">
              <span>
                {L('رتبه', 'Rank')}: <span className="font-mono text-slate-300">—</span>
              </span>
              <span>
                {L('جایگاه‌ها', 'Slots')}: <span className="font-mono text-slate-300">{L('—/۲۰', '—/20')}</span>
              </span>
            </div>
          </div>

          {/* Chart + quick access */}
          <div className="mt-2.5 grid gap-2.5 lg:grid-cols-5">
            <div className="rounded-xl border border-white/[0.07] bg-[#0B101D] p-3 lg:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="text-[10px] font-bold text-slate-300">
                  {L('نمودار پاداش‌ها و درآمد ماهانه', 'Monthly rewards & earnings chart')}
                </span>
                <span className="text-[9px] text-slate-500">{L('نمایش شماتیک', 'Schematic')}</span>
              </div>
              <div className="mt-2 flex items-center gap-3 text-[9px] text-slate-500">
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-3 rounded-full bg-blue-500" />
                  {L('سیستم هیبرید', 'Hybrid system')}
                </span>
                <span className="flex items-center gap-1">
                  <span className="h-1.5 w-3 rounded-full bg-cyan-400" />
                  {L('معرفی مستقیم', 'Direct referral')}
                </span>
              </div>
              <div className="mt-2.5 flex h-16 items-end gap-1.5" aria-hidden="true">
                {BAR_HEIGHTS.map((height, index) => (
                  <span
                    key={index}
                    style={{ height: `${height}%` }}
                    className={`flex-1 rounded-t-sm ${
                      index % 2 === 0
                        ? 'bg-gradient-to-t from-blue-600/35 to-blue-400/70'
                        : 'bg-gradient-to-t from-cyan-600/30 to-cyan-300/70'
                    }`}
                  />
                ))}
              </div>
            </div>

            <div className="rounded-xl border border-white/[0.07] bg-[#0B101D] p-3 lg:col-span-2">
              <span className="text-[10px] font-bold text-slate-300">
                {L('دسترسی سریع', 'Quick access')}
              </span>
              <div className="mt-2 space-y-1.5">
                {quickAccess.map((item) => {
                  const Icon = item.icon;
                  return (
                    <div
                      key={item.label}
                      className="flex items-center gap-1.5 rounded-lg border border-white/[0.05] bg-white/[0.025] px-2 py-1.5 text-[9.5px] leading-4 text-slate-400"
                    >
                      <Icon className="h-3 w-3 shrink-0 text-cyan-300/80" />
                      <span>{item.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Honest disclaimer strip */}
      <div className="relative flex items-start gap-2 border-t border-white/[0.06] bg-amber-400/[0.04] px-4 py-2.5 text-[10.5px] leading-5 text-amber-100/80">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
        <span>
          {L(
            'پیش‌نمایش شماتیک؛ اعداد نمونه نمایش داده نمی‌شود. این تصویر فقط بخش‌های واقعی پنل را نشان می‌دهد و داده حساب شما نمایش داده نمی‌شود.',
            'Schematic preview; no sample figures are shown. This image only illustrates real dashboard sections and shows no account data.'
          )}
        </span>
      </div>
    </div>
  );
};
