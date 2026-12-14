import React, { useState, useEffect, useMemo } from 'react';
import { AdminTab, TopUserAdminItem } from '../../types';
import { adminService } from '../../services/adminService';
import {
  Trophy,
  Search,
  RefreshCw,
  ArrowUpDown,
  ArrowRight,
  Download,
  FilterX,
  ChevronLeft,
  ChevronRight,
  DollarSign,
  Users,
  TrendingUp,
  Award
} from 'lucide-react';

interface AdminTopUsersPageProps {
  onSwitchTab: (tab: AdminTab) => void;
  onSelectUser?: (userId: string) => void;
}

type SortKey =
  | 'balance'
  | 'capital'
  | 'profit'
  | 'directComm'
  | 'matrixComm'
  | 'poolComm'
  | 'commission'
  | 'network';

export const AdminTopUsersPage: React.FC<AdminTopUsersPageProps> = ({
  onSwitchTab,
  onSelectUser
}) => {
  const [rows, setRows] = useState<TopUserAdminItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [eligibilityFilter, setEligibilityFilter] = useState<'all' | 'eligible' | 'ineligible'>('all');
  const [rankFilter, setRankFilter] = useState<string>('all');
  const [sortKey, setSortKey] = useState<SortKey>('balance');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Pagination (10 items per page)
  const [currentPage, setCurrentPage] = useState<number>(1);
  const PAGE_SIZE = 10;

  const loadData = async () => {
    setIsLoading(true);
    try {
      const data = await adminService.getAllTopUsers();
      setRows(data);
    } catch (e) {
      console.error('Failed to load top users', e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const onDbUpdate = () => loadData();
    window.addEventListener('tgex_database_updated', onDbUpdate);
    window.addEventListener('tgex_db_updated', onDbUpdate);
    return () => {
      window.removeEventListener('tgex_database_updated', onDbUpdate);
      window.removeEventListener('tgex_db_updated', onDbUpdate);
    };
  }, []);

  const distinctRanks = useMemo(() => {
    const set = new Set<string>();
    for (const r of rows) {
      if (r.rank) set.add(r.rank);
    }
    return Array.from(set).sort();
  }, [rows]);

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = rows.filter(r => {
      if (eligibilityFilter === 'eligible' && !r.eligible) return false;
      if (eligibilityFilter === 'ineligible' && r.eligible) return false;
      if (rankFilter !== 'all' && r.rank !== rankFilter) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.name.toLowerCase().includes(q) ||
        r.username.toLowerCase().includes(q) ||
        r.email.toLowerCase().includes(q) ||
        (r.sponsorName || '').toLowerCase().includes(q) ||
        (r.rank || '').toLowerCase().includes(q)
      );
    });

    const valueOf = (u: TopUserAdminItem): number => {
      switch (sortKey) {
        case 'capital':
          return u.activeCapitalUsdt ?? 0;
        case 'profit':
          return u.profit ?? 0;
        case 'directComm':
          return u.directCommissionUsdt ?? 0;
        case 'matrixComm':
          return u.matrixCommissionUsdt ?? 0;
        case 'poolComm':
          return u.leadershipPoolUsdt ?? 0;
        case 'commission':
          return u.commission ?? 0;
        case 'network':
          return u.network ?? 0;
        case 'balance':
        default:
          return u.callexTotalBalanceUsdt ?? (u.activeCapitalUsdt ?? 0) + (u.profit ?? 0);
      }
    };

    return [...list].sort((a, b) => {
      const diff = valueOf(a) - valueOf(b);
      return sortDir === 'desc' ? -diff : diff;
    });
  }, [rows, searchQuery, eligibilityFilter, rankFilter, sortKey, sortDir]);

  const summary = useMemo(() => {
    const totalCapital = filteredAndSorted.reduce((a, r) => a + (r.activeCapitalUsdt ?? 0), 0);
    const totalProfit = filteredAndSorted.reduce((a, r) => a + (r.profit ?? 0), 0);
    const totalCommission = filteredAndSorted.reduce((a, r) => a + (r.commission ?? 0), 0);
    const eligibleCount = filteredAndSorted.filter(r => r.eligible).length;
    return {
      count: filteredAndSorted.length,
      eligibleCount,
      totalCapital: Math.round(totalCapital * 100) / 100,
      totalProfit: Math.round(totalProfit * 100) / 100,
      totalCommission: Math.round(totalCommission * 100) / 100
    };
  }, [filteredAndSorted]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, eligibilityFilter, rankFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedUsers = filteredAndSorted.slice((safeCurrentPage - 1) * PAGE_SIZE, safeCurrentPage * PAGE_SIZE);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Rank_Pos', 'User_ID', 'Full_Name', 'Username', 'Email', 'Rank_Title',
      'Eligible', 'Active_Capital_USDT', 'Realized_Profit_USDT',
      'Direct_Comm_USDT', 'Matrix_Comm_USDT', 'Leadership_Pool_USDT', 'Total_Comm_USDT',
      'Direct_Referrals', 'Network_Size', 'Active_Network', 'Team_AUM_USDT'
    ];
    const csvLines = [
      headers.join(','),
      ...filteredAndSorted.map((u, idx) =>
        [
          idx + 1,
          u.id,
          `"${(u.name || '').replace(/"/g, '""')}"`,
          u.username,
          u.email,
          `"${(u.rank || '').replace(/"/g, '""')}"`,
          u.eligible ? 'YES' : 'NO',
          (u.activeCapitalUsdt ?? 0).toFixed(2),
          (u.profit ?? 0).toFixed(2),
          (u.directCommissionUsdt ?? 0).toFixed(2),
          (u.matrixCommissionUsdt ?? 0).toFixed(2),
          (u.leadershipPoolUsdt ?? 0).toFixed(2),
          (u.commission ?? 0).toFixed(2),
          u.directReferralsCount ?? 0,
          u.network ?? 0,
          u.activeNetworkUsers ?? 0,
          (u.teamVolumeUsdt ?? 0).toFixed(2)
        ].join(',')
      )
    ];
    const blob = new Blob(['\ufeff' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tgex_top_users_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setEligibilityFilter('all');
    setRankFilter('all');
    setSortKey('balance');
    setSortDir('desc');
  };

  return (
    <div className="space-y-6 pb-12 text-slate-200">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 border-b border-white/10 pb-5">
        <div>
          <button
            onClick={() => onSwitchTab('dashboard')}
            className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-white mb-2 transition"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>بازگشت به داشبورد کلان</span>
          </button>
          <h1 className="text-2xl sm:text-3xl font-black text-white flex items-center gap-2.5">
            <Trophy className="w-6 h-6 text-amber-400 shrink-0" />
            <span>برترین کاربران پلتفرم — جدول جامع رتبه‌بندی و عملکرد مالی</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            رتبه‌بندی کامل تمام حساب‌ها بر اساس موجودی کل، سرمایه فعال، سود محقق‌شده، تفکیک پورسانت (معرف/ماتریس/لیدرشیپ) و حجم شبکه.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={handleExportCsv}
            disabled={filteredAndSorted.length === 0}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 text-xs font-semibold transition flex items-center gap-2 disabled:opacity-40"
          >
            <Download className="w-4 h-4 text-emerald-400" />
            <span>خروجی CSV</span>
          </button>
          <button
            onClick={loadData}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-200 text-xs font-semibold transition flex items-center gap-2"
          >
            <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin text-blue-400' : ''}`} />
            <span>بروزرسانی</span>
          </button>
        </div>
      </div>

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>تعداد کاربران نمایش‌داده‌شده</span>
            <Users className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-black text-white font-mono tabular-nums" dir="ltr">
            {summary.count.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            {summary.eligibleCount} واجد شرایط دریافت پورسانت
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>مجموع سرمایه فعال (Active Capital)</span>
            <DollarSign className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-black text-cyan-300 font-mono tabular-nums" dir="ltr">
            ${summary.totalCapital.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400">حجم تجمیعی واریزی کپی‌ترید</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>مجموع سود محقق‌شده (Realized Profit)</span>
            <TrendingUp className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-400 font-mono tabular-nums" dir="ltr">
            ${summary.totalProfit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400">مبنای محاسبه ۲۰٪ پورسانت</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>کل پورسانت محاسبه‌شده (Commission)</span>
            <Award className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-300 font-mono tabular-nums" dir="ltr">
            ${summary.totalCommission.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400">معرف ۳٪ + ماتریس ۱۴٪ + لیدرشیپ ۳٪</div>
        </div>
      </div>

      {/* Filter & Sort Controls */}
      <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="جستجو با شناسه، نام، یوزرنیم، ایمیل، رتبه یا حامی..."
            className="w-full bg-slate-950 border border-white/10 rounded-xl pr-9 pl-3 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center rounded-xl bg-slate-950 border border-white/10 p-1 text-xs">
            <button
              onClick={() => setEligibilityFilter('all')}
              className={`px-3 py-1 rounded-lg transition ${eligibilityFilter === 'all' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'}`}
            >
              همه
            </button>
            <button
              onClick={() => setEligibilityFilter('eligible')}
              className={`px-3 py-1 rounded-lg transition ${eligibilityFilter === 'eligible' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'}`}
            >
              واجد شرایط
            </button>
            <button
              onClick={() => setEligibilityFilter('ineligible')}
              className={`px-3 py-1 rounded-lg transition ${eligibilityFilter === 'ineligible' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'}`}
            >
              غیرفعال / در انتظار KYC
            </button>
          </div>

          <select
            value={rankFilter}
            onChange={e => setRankFilter(e.target.value)}
            className="bg-slate-950 border border-white/10 rounded-xl px-3 py-2 text-xs text-slate-200 focus:outline-none focus:border-blue-500 max-w-[210px]"
          >
            <option value="all">همه رتبه‌های سازمانی</option>
            {distinctRanks.map(rk => (
              <option key={rk} value={rk}>{rk}</option>
            ))}
          </select>
        </div>
      </div>

      {/* Main Leaderboard Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-white/10 overflow-hidden">
        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs">
            <RefreshCw className="w-6 h-6 animate-spin text-blue-400" />
            <span>در حال محاسبه رتبه‌بندی کامل کاربران...</span>
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs">
            <FilterX className="w-7 h-7 text-slate-500" />
            <span>هیچ کاربری مطابق فیلترهای انتخابی یافت نشد.</span>
            <button
              onClick={resetFilters}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition"
            >
              پاک کردن فیلترها
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="bg-slate-950 text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-3.5 px-3 font-semibold">#</th>
                  <th className="py-3.5 px-3 font-semibold">کاربر و شناسه</th>
                  <th className="py-3.5 px-3 font-semibold">رتبه و وضعیت</th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('capital')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>سرمایه فعال</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('profit')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>سود شخصی</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('directComm')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>معرف (۳٪)</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('matrixComm')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>ماتریس (۱۴٪)</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('poolComm')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>لیدرشیپ (۳٪)</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('commission')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>جمع پورسانت</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('network')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>شبکه / معرف</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">جزئیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {paginatedUsers.map((u, idx) => (
                  <tr
                    key={u.id}
                    onClick={() => onSelectUser && onSelectUser(u.id)}
                    className="hover:bg-slate-800/40 transition cursor-pointer"
                  >
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-400">
                      {(safeCurrentPage - 1) * PAGE_SIZE + idx + 1}
                    </td>
                    <td className="py-3 px-3">
                      <div className="font-bold text-white">{u.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {u.id} · @{u.username}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      <div className="text-amber-300 font-semibold">{u.rank}</div>
                      <div className={`text-[11px] ${u.eligible ? 'text-emerald-400' : 'text-rose-400'}`}>
                        {u.eligible ? 'فعال و احراز شده' : `غیرمشمول (${u.accountStatus || 'pending'} / ${u.kycStatus || 'pending'})`}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-cyan-300" dir="ltr">
                      ${(u.activeCapitalUsdt ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-emerald-400" dir="ltr">
                      ${(u.profit ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-300" dir="ltr">
                      ${(u.directCommissionUsdt ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-300" dir="ltr">
                      ${(u.matrixCommissionUsdt ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-300" dir="ltr">
                      ${(u.leadershipPoolUsdt ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums font-bold text-white" dir="ltr">
                      ${(u.commission ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-300">
                      <div>{u.network} زیرمجموعه</div>
                      <div className="text-[11px] text-slate-400">{u.directReferralsCount ?? 0} مستقیم</div>
                    </td>
                    <td className="py-3 px-3">
                      <span className="inline-flex items-center gap-1 text-blue-400 font-semibold">
                        <span>بررسی</span>
                        <ChevronLeft className="w-3.5 h-3.5" />
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar (10 items per page) */}
        {!isLoading && filteredAndSorted.length > 0 && (
          <div className="px-4 py-3 bg-slate-950/90 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
            <div>
              نمایش {(safeCurrentPage - 1) * PAGE_SIZE + 1} تا {Math.min(safeCurrentPage * PAGE_SIZE, filteredAndSorted.length)} از {filteredAndSorted.length} کاربر
            </div>
            <div className="flex items-center gap-1.5">
              <button type="button" disabled={safeCurrentPage <= 1} onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer">
                <ChevronRight className="w-3.5 h-3.5" />
                <span>قبلی</span>
              </button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                <button key={pageNum} type="button" onClick={() => setCurrentPage(pageNum)} className={`w-8 h-8 rounded-lg font-mono font-bold text-xs transition cursor-pointer ${ pageNum === safeCurrentPage ? 'bg-blue-600 text-white' : 'bg-slate-900 border border-white/10 text-slate-400 hover:text-white' }`}>{pageNum}</button>
              ))}
              <button type="button" disabled={safeCurrentPage >= totalPages} onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer">
                <span>بعدی</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
