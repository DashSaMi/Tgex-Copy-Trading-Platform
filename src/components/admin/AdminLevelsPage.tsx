import React, { useState, useEffect, useMemo } from 'react';
import { PageId } from '../../types';
import {
  databaseService,
  LEVEL_COMMISSION_RATES,
  getLevelIndexFromLevelString
} from '../../services/db/databaseService';
import {
  Layers,
  Users,
  ChevronLeft,
  ChevronRight,
  HelpCircle
} from 'lucide-react';

interface AdminLevelSummary {
  letter: string;
  number: number;
  ratePercent: number;
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  profitUsdt: number;
  commissionUsdt: number;
  topPerformers: string[];
  members: ReturnType<typeof databaseService.getUsers>;
}

interface AdminLevelsPageProps {
  onNavigate?: (page: PageId) => void;
  onSelectUserForDetail?: (userId: string) => void;
}

const PAGE_SIZE = 10;

export const AdminLevelsPage: React.FC<AdminLevelsPageProps> = () => {
  const [selectedLetter, setSelectedLetter] = useState<string>('A');
  const [refreshTick, setRefreshTick] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    const sync = () => setRefreshTick((t) => t + 1);
    window.addEventListener('tgex_db_updated', sync);
    window.addEventListener('tgex_database_updated', sync);
    return () => {
      window.removeEventListener('tgex_db_updated', sync);
      window.removeEventListener('tgex_database_updated', sync);
    };
  }, []);

  const dbUsers = useMemo(() => databaseService.getUsers(), [refreshTick]);

  const allLevelsSummary: AdminLevelSummary[] = useMemo(() => {
    return LEVEL_COMMISSION_RATES.map((def) => {
      const members = dbUsers.filter((u) => {
        const lvl = u.level || '';
        const isRoot = lvl.includes('Master Root') || lvl.includes('ریشه');
        if (isRoot) return false;
        return (
          getLevelIndexFromLevelString(lvl) === def.levelNumber ||
          lvl.toUpperCase().includes(`LEVEL ${def.letter}`)
        );
      });
      const activeUsers = members.filter((u) => u.accountStatus === 'active').length;
      const inactiveUsers = members.length - activeUsers;
      const profitUsdt = Math.round(members.reduce((sum, u) => sum + (u.profitUsdt || 0), 0) * 100) / 100;
      const commissionUsdt = Math.round(profitUsdt * (def.rate / 100) * 100) / 100;
      const topPerformers = members.slice(0, 3).map((u) => u.fullName);

      return {
        letter: def.letter,
        number: def.levelNumber,
        ratePercent: def.rate,
        totalUsers: members.length,
        activeUsers,
        inactiveUsers,
        profitUsdt,
        commissionUsdt,
        topPerformers,
        members
      };
    });
  }, [dbUsers]);

  const selectedLevel = useMemo(() => {
    return allLevelsSummary.find((l) => l.letter === selectedLetter) || allLevelsSummary[0];
  }, [allLevelsSummary, selectedLetter]);

  const currentLevelUsers = selectedLevel.members;
  const totalPages = Math.max(1, Math.ceil(currentLevelUsers.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedUsers = currentLevelUsers.slice(
    (safeCurrentPage - 1) * PAGE_SIZE,
    safeCurrentPage * PAGE_SIZE
  );

  const handleSelectLevel = (letter: string) => {
    setSelectedLetter(letter);
    setCurrentPage(1);
  };

  return (
    <div className="space-y-6 pb-12 text-slate-200 text-right" dir="rtl">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-6">
        <div>
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-purple-500/10 border border-purple-500/20 text-purple-400 text-xs font-mono mb-2">
            <Layers className="w-3.5 h-3.5" />
            <span>20-LEVEL HYBRID SYSTEM DEPTH (LEVELS A → T)</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            مدیریت و تحلیل سیستم هیبرید ۲۰ سطحی (Admin 20 Levels Audit)
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            نمایش آمار واقعی کاربران ثبت‌شده در وب‌سایت، نرخ پورسانت و توزیع اعضا در لایه‌های ۲۰ گانه سیستم هیبرید.
          </p>
        </div>

        {/* Critical Level vs Rank Notice Banner */}
        <div className="p-3 rounded-2xl bg-slate-900 border border-purple-500/20 text-xs text-purple-300 flex items-center gap-2">
          <HelpCircle className="w-4 h-4 flex-shrink-0 text-purple-400" />
          <span>
            توجه: <strong>سطح (Level A–T)</strong> نشان‌دهنده عمق جایگاه سیستم هیبرید است و با <strong>رتبه (Rank)</strong> تفاوت ساختاری دارد.
          </span>
        </div>
      </div>

      {/* 1. 20 LEVELS GRID (LIVE REAL COUNTS) */}
      <div className="p-6 rounded-3xl bg-slate-900/60 border border-white/10 space-y-4 shadow-xl">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <h3 className="font-bold text-white text-sm flex items-center gap-2">
            <Layers className="w-4 h-4 text-purple-400" />
            <span>انتخاب و بازرسی لایه‌های سیستم هیبرید (A تا T)</span>
          </h3>
          <span className="text-xs text-slate-400">
            کل کاربران لایه‌بندی‌شده در وب‌سایت: <strong className="text-white font-mono">{allLevelsSummary.reduce((s, l) => s + l.totalUsers, 0)} نفر</strong>
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-10 gap-2.5">
          {allLevelsSummary.map((lvl) => {
            const isSelected = selectedLevel.letter === lvl.letter;
            return (
              <button
                key={lvl.letter}
                type="button"
                onClick={() => handleSelectLevel(lvl.letter)}
                className={`p-3 rounded-2xl border text-center transition flex flex-col items-center justify-center space-y-1 cursor-pointer ${
                  isSelected
                    ? 'bg-purple-600 border-purple-400 text-white shadow-lg shadow-purple-600/30 scale-105'
                    : 'bg-slate-950/80 border-white/5 text-slate-300 hover:border-white/20 hover:bg-slate-800'
                }`}
              >
                <div className="font-mono font-black text-sm">Level {lvl.letter}</div>
                <div className="text-[10px] opacity-80 font-mono">سطح {lvl.number}</div>
                <div
                  className={`text-[10px] font-bold px-1.5 py-0.5 rounded font-mono ${
                    isSelected ? 'bg-black/30 text-purple-200' : 'bg-purple-500/10 text-purple-400'
                  }`}
                >
                  {lvl.ratePercent}%
                </div>
                <div className={`text-[10px] font-mono ${lvl.totalUsers > 0 ? (isSelected ? 'text-white font-bold' : 'text-emerald-400 font-bold') : 'text-slate-500'}`}>
                  {lvl.totalUsers} نفر
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 2. SELECTED LEVEL SUMMARY KPI BAR (REAL DB DATA ONLY) */}
      <div className="p-6 rounded-3xl bg-slate-900 border border-purple-500/30 shadow-2xl space-y-6 animate-in fade-in duration-200">
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-purple-600 text-white font-black text-xl flex items-center justify-center shadow-lg shadow-purple-600/20">
              {selectedLevel.letter}
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h2 className="text-xl font-black text-white">
                  جزئیات عملکرد لایه {selectedLevel.letter} (Level {selectedLevel.number}) در سیستم هیبرید
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-purple-500/20 text-purple-300 font-mono text-xs font-bold">
                  نرخ پورسانت: {selectedLevel.ratePercent}%
                </span>
              </div>
              <div className="text-xs text-slate-400 mt-0.5">
                {selectedLevel.topPerformers.length > 0
                  ? `اعضای ثبت‌شده در این سطح: ${selectedLevel.topPerformers.join('، ')}`
                  : 'هنوز عضوی در این لایه ثبت نشده است'}
              </div>
            </div>
          </div>
        </div>

        {/* 4 Real Metric Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 rounded-2xl bg-slate-950 border border-white/5 space-y-1">
            <span className="text-slate-400 text-xs">تعداد اعضای واقعی لایه:</span>
            <div className="text-2xl font-black font-mono text-white">{selectedLevel.totalUsers} نفر</div>
            <div className="text-[10px] text-purple-300 font-mono">آمار واقعی کاربران در دیتابیس</div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950 border border-white/5 space-y-1">
            <span className="text-slate-400 text-xs">اعضای فعال / غیرفعال:</span>
            <div className="text-2xl font-black font-mono text-emerald-400">{selectedLevel.activeUsers} فعال</div>
            <div className="text-[10px] text-slate-400 font-mono">{selectedLevel.inactiveUsers} غیرفعال</div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950 border border-white/5 space-y-1">
            <span className="text-slate-400 text-xs">سود کل معاملات لایه:</span>
            <div className="text-2xl font-black font-mono text-blue-400" dir="ltr">
              {selectedLevel.profitUsdt.toFixed(2)} USDT
            </div>
            <div className="text-[10px] text-blue-400 font-mono">مجموع سود کاربران این لایه</div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950 border border-white/5 space-y-1">
            <span className="text-slate-400 text-xs">کل پورسانت محاسبه‌شده سطح:</span>
            <div className="text-2xl font-black font-mono text-emerald-400" dir="ltr">
              {selectedLevel.commissionUsdt.toFixed(2)} USDT
            </div>
            <div className="text-[10px] text-slate-400">سهم {selectedLevel.ratePercent}% از سود لایه</div>
          </div>
        </div>

        {/* Table of Members (Real Members Only, 10 per page) */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-bold text-white flex items-center gap-2">
              <Users className="w-4 h-4 text-cyan-400" />
              <span>کاربران واقعی ثبت‌شده در لایه {selectedLevel.letter} ({currentLevelUsers.length} نفر)</span>
            </h4>
          </div>

          <div className="rounded-2xl border border-white/10 overflow-hidden bg-slate-950">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-900/90 text-slate-400 border-b border-white/10 font-mono">
                <tr>
                  <th className="p-3.5">نام و شناسه کاربر</th>
                  <th className="p-3.5">رتبه سازمانی (Rank)</th>
                  <th className="p-3.5">اسپانسر مستقیم</th>
                  <th className="p-3.5">سطح هیبرید</th>
                  <th className="p-3.5">وضعیت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {paginatedUsers.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-slate-500">
                      در حال حاضر کاربری در لایه {selectedLevel.letter} (سطح {selectedLevel.number}) در وب‌سایت ثبت نشده است.
                    </td>
                  </tr>
                ) : (
                  paginatedUsers.map((user) => (
                    <tr key={user.id} className="hover:bg-slate-900/50 transition">
                      <td className="p-3.5">
                        <div className="font-bold text-white">{user.fullName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">@{user.username} • {user.id}</div>
                      </td>
                      <td className="p-3.5">
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-300 border border-amber-500/20 text-[10px] font-bold">
                          {user.rank}
                        </span>
                      </td>
                      <td className="p-3.5">
                        <div className="text-white font-medium">{user.sponsorName}</div>
                        <div className="text-[10px] text-slate-400 font-mono">{user.sponsorId}</div>
                      </td>
                      <td className="p-3.5">
                        <div className="text-cyan-300 font-medium">{user.level}</div>
                        <div className="text-[10px] text-slate-400 font-mono">نرخ لایه: {selectedLevel.ratePercent}%</div>
                      </td>
                      <td className="p-3.5">
                        <span
                          className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                            user.accountStatus === 'active'
                              ? 'bg-emerald-500/10 text-emerald-300'
                              : 'bg-rose-500/10 text-rose-300'
                          }`}
                        >
                          {user.accountStatus === 'active' ? 'فعال' : 'معلق'}
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            {currentLevelUsers.length > PAGE_SIZE && (
              <div className="px-4 py-3 bg-slate-900/70 border-t border-white/10 flex items-center justify-between text-xs text-slate-400">
                <span>
                  نمایش {(safeCurrentPage - 1) * PAGE_SIZE + 1} تا {Math.min(safeCurrentPage * PAGE_SIZE, currentLevelUsers.length)} از {currentLevelUsers.length} کاربر
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safeCurrentPage <= 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg bg-slate-950 border border-white/10 text-slate-300 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                    <span>قبلی</span>
                  </button>
                  <button
                    type="button"
                    disabled={safeCurrentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="px-2.5 py-1 rounded-lg bg-slate-950 border border-white/10 text-slate-300 disabled:opacity-40 cursor-pointer flex items-center gap-1"
                  >
                    <span>بعدی</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
