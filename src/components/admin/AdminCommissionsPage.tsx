import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { PageId } from '../../types';
import { databaseService, LEVEL_COMMISSION_RATES, hydrateDatabaseFromSnapshot, applyCommissionLevels } from '../../services/db/databaseService';
import { dbClient } from '../../services/db/dbClient';
import { 
  DollarSign, 
  Layers, 
  TrendingUp, 
  Calendar, 
  UserCheck, 
  ShieldCheck, 
  Edit3, 
  Save, 
  CheckCircle2, 
  AlertCircle, 
  ArrowUpRight, 
  Calculator,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Clock
} from 'lucide-react';

interface CommissionLevelConfig {
  letter: string;
  levelNumber: number;
  ratePercent: number;
  status: 'active' | 'paused';
  effectiveDate: string;
  updatedBy: string;
  totalDistributedUsdt: number;
  pendingPayoutUsdt: number;
  tierGroup: string;
}

const buildLiveCommissions = (): CommissionLevelConfig[] => {
  const rel = databaseService.getRelative20LevelsForUser('DX-482917');
  const pendingWithdrawals = databaseService
    .getWithdrawalRequests()
    .filter(w => w.status === 'pending')
    .reduce((acc, w) => acc + (w.amountUsdt || 0), 0);

  return LEVEL_COMMISSION_RATES.map((def, idx) => {
    const levelStat = rel.levels[idx];
    const earned = levelStat?.commissionEarnedUsdt || 0;
    return {
      letter: def.letter,
      levelNumber: def.levelNumber,
      ratePercent: def.rate,
      status: 'active',
      effectiveDate: new Date().toISOString().slice(0, 10),
      updatedBy: 'callex-sync@tgex.io',
      totalDistributedUsdt: earned,
      pendingPayoutUsdt: idx === 0 ? Math.round(pendingWithdrawals * 100) / 100 : 0,
      tierGroup: def.tierGroup.split(' ')[0]
    };
  });
};

export const AdminCommissionsPage: React.FC<{ onNavigate?: (page: PageId) => void }> = () => {
  const [commissions, setCommissions] = useState<CommissionLevelConfig[]>(() => buildLiveCommissions());
  const [editingLetter, setEditingLetter] = useState<string | null>(null);
  const [newRate, setNewRate] = useState<number>(0);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [isSettling, setIsSettling] = useState(false);

  // Pagination (10 items per page)
  const [currentPage, setCurrentPage] = useState<number>(1);
  const PAGE_SIZE = 10;

  const refreshFromDb = useCallback(() => {
    setCommissions(buildLiveCommissions());
  }, []);

  useEffect(() => {
    window.addEventListener('tgex_db_updated', refreshFromDb);
    window.addEventListener('tgex_database_updated', refreshFromDb);
    window.addEventListener('tgex_withdrawals_updated', refreshFromDb);
    return () => {
      window.removeEventListener('tgex_db_updated', refreshFromDb);
      window.removeEventListener('tgex_database_updated', refreshFromDb);
      window.removeEventListener('tgex_withdrawals_updated', refreshFromDb);
    };
  }, [refreshFromDb]);

  const totalDistributed = Math.round(commissions.reduce((acc, c) => acc + c.totalDistributedUsdt, 0) * 100) / 100;
  const totalPending = Math.round(commissions.reduce((acc, c) => acc + c.pendingPayoutUsdt, 0) * 100) / 100;
  const totalPercentage = commissions.reduce((acc, c) => acc + (c.status === 'active' ? c.ratePercent : 0), 0);

  const totalPages = Math.max(1, Math.ceil(commissions.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedCommissions = useMemo(
    () => commissions.slice((safeCurrentPage - 1) * PAGE_SIZE, safeCurrentPage * PAGE_SIZE),
    [commissions, safeCurrentPage]
  );

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const handleStartEdit = (item: CommissionLevelConfig) => {
    setEditingLetter(item.letter);
    setNewRate(item.ratePercent);
  };

  const handleSaveEdit = async (letter: string) => {
    const target = commissions.find(c => c.letter === letter);
    if (!target) return;
    const res = await dbClient.updateCommissionLevel(target.levelNumber, newRate);
    if (!res.ok || !res.body?.data) {
      showToast(res.body?.message || 'ذخیره نرخ پورسانت در پایگاه داده ناموفق بود.');
      return;
    }
    applyCommissionLevels([res.body.data]);
    setCommissions(commissions.map(c => {
      if (c.letter === letter) {
        return {
          ...c,
          ratePercent: newRate,
          effectiveDate: new Date().toISOString().slice(0, 10),
          updatedBy: 'super.admin@tgex.io'
        };
      }
      return c;
    }));
    setEditingLetter(null);
    showToast(`نرخ پورسانت سطح ${letter} با موفقیت به ${newRate}% تغییر یافت و در پایگاه داده ذخیره شد.`);
  };

  // Real settlement: recompute earnings with the shared engine, push users to
  // the SQL store, then ask the SERVER to recalculate (rewrites the
  // commission_ledger for the current period and syncs total_earnings_usdt).
  // The returned snapshot is hydrated back so the table shows server truth.
  const handleExecuteSettlement = async () => {
    setIsSettling(true);
    try {
      databaseService.recalculateAllNetworkEarnings();
      await dbClient.pushUsers(databaseService.getUsers());
      const snap = await dbClient.recalculate();
      if (snap) hydrateDatabaseFromSnapshot(snap);
      refreshFromDb();
      showToast('عملیات تسویه و محاسبه مجدد پورسانت‌ها در لایه سرور با موفقیت انجام شد.');
    } catch {
      refreshFromDb();
      showToast('خطا در ارتباط با سرور؛ تسویه انجام نشد. لطفاً دوباره تلاش کنید.');
    } finally {
      setIsSettling(false);
    }
  };

  return (
    <div className="space-y-6" dir="rtl">
      
      {/* Toast */}
      {toastMsg && (
        <div className="fixed bottom-6 left-6 z-50 p-4 rounded-2xl bg-emerald-500 text-slate-950 font-bold text-xs shadow-2xl flex items-center gap-2 animate-in fade-in">
          <CheckCircle2 className="w-4 h-4" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-6 rounded-3xl bg-slate-900/80 border border-white/10">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 text-emerald-300 text-xs font-mono mb-1.5 border border-emerald-500/20">
            <DollarSign className="w-3.5 h-3.5" />
            <span>COMMISSION ENGINE & 20-LEVEL MATRIX SETTLEMENTS</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white">
            مدیریت نرخ‌های پورسانت و تسویه‌های مالی ۲۰ سطح
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            تعیین درصدهای پاداش شبکه‌ای از سطح A تا T، مانیتورینگ کارمزدهای تریدینگ و پردازش تسویه‌ها.
          </p>
        </div>

        <button
          onClick={handleExecuteSettlement}
          disabled={isSettling || totalPending === 0}
          className="px-5 py-2.5 rounded-2xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-lg shadow-emerald-600/30 transition flex items-center gap-2 cursor-pointer disabled:opacity-40"
        >
          <RefreshCw className={`w-4 h-4 ${isSettling ? 'animate-spin' : ''}`} />
          <span>{isSettling ? 'در حال تسویه سرور...' : `تسویه پورسانت‌های جاری ($${totalPending.toLocaleString()})`}</span>
        </button>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="p-5 rounded-3xl bg-slate-900/90 border border-white/10 space-y-1">
          <div className="text-xs text-slate-400">مجموع پورسانت‌های توزیع‌شده:</div>
          <div className="text-2xl font-black font-mono text-emerald-400" dir="ltr">
            ${totalDistributed.toLocaleString()} USDT
          </div>
          <div className="text-[11px] text-slate-500">حاصل از گردش سود تریدرها در بروکرهای همکار</div>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900/90 border border-white/10 space-y-1">
          <div className="text-xs text-slate-400">پورسانت‌های در انتظار تسویه:</div>
          <div className="text-2xl font-black font-mono text-amber-400" dir="ltr">
            ${totalPending.toLocaleString()} USDT
          </div>
          <div className="text-[11px] text-slate-500">آماده پرداخت به کیف‌پول‌های اعضا</div>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900/90 border border-white/10 space-y-1">
          <div className="text-xs text-slate-400">مجموع درصدهای توزیع ماتریس (A to T):</div>
          <div className="text-2xl font-black font-mono text-cyan-400">
            {totalPercentage.toFixed(2)}%
          </div>
          <div className="text-[11px] text-slate-500">سقف مجاز ماتریس ۲۰ سطحی: ۱۴.۰۰٪</div>
        </div>
      </div>

      {/* 20% Profit Pool Allocation Architecture Banner */}
      <div className="p-5 rounded-3xl bg-slate-900/70 border border-blue-500/20 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/10 pb-3">
          <div className="flex items-center gap-2 text-white font-bold text-sm">
            <Calculator className="w-4 h-4 text-blue-400" />
            <span>معماری توزیع ۲۰٪ سود محقق‌شده ماهانه پلتفرم مرجع (Callex / کلکس)</span>
          </div>
          <span className="text-[11px] text-emerald-400 font-mono font-bold bg-emerald-500/10 border border-emerald-500/20 px-2.5 py-1 rounded-full">
            مبنای محاسبه: فقط سود محقق‌شده ماهانه (Realized Profit Only)
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-white/5 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-bold">۱. ساختار ۲۰ سطحی هیبرید</span>
              <span className="text-cyan-400 font-mono font-bold">14.00%</span>
            </div>
            <p className="text-[11px] text-slate-400">توزیع پله‌ای بر اساس جدول مصوب از Level 01 (3.00%) تا Level 20 (0.05%)</p>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-white/5 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-bold">۲. پورسانت معرف مستقیم (Direct Sponsor)</span>
              <span className="text-blue-400 font-mono font-bold">3.00%</span>
            </div>
            <p className="text-[11px] text-slate-400">تخصیص اختصاصی به معرف مستقیم کاربر از سود محقق‌شده</p>
          </div>

          <div className="p-3.5 rounded-2xl bg-slate-950/80 border border-white/5 space-y-1">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-300 font-bold">۳. استخر لیدرشیپ و توسعه (Leadership Pool)</span>
              <span className="text-purple-400 font-mono font-bold">3.00%</span>
            </div>
            <p className="text-[11px] text-slate-400">پاداش‌های ماهانه ویژه راهبران ارشد و استخرهای ارزی پلتفرم</p>
          </div>
        </div>
      </div>

      {/* Matrix Table */}
      <div className="rounded-3xl bg-slate-900/80 border border-white/10 overflow-hidden shadow-xl">
        <div className="p-4 border-b border-white/10 flex items-center justify-between">
          <div className="font-bold text-white text-sm flex items-center gap-2">
            <Layers className="w-4 h-4 text-blue-400" />
            <span>جدول نرخ‌ها و وضعیت ۲۰ سطح (Levels A to T)</span>
          </div>
          <span className="text-xs text-slate-400 font-mono">SERVER CONFIG: SECURE</span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-950/70 text-slate-400 font-medium border-b border-white/5">
              <tr>
                <th className="p-3.5">سطح ماتریس</th>
                <th className="p-3.5">دسته‌بندی</th>
                <th className="p-3.5">درصد پورسانت (Rate %)</th>
                <th className="p-3.5">وضعیت</th>
                <th className="p-3.5">کل پرداخت شده</th>
                <th className="p-3.5">در انتظار</th>
                <th className="p-3.5">تاریخ اعمال</th>
                <th className="p-3.5">تغییر دهنده</th>
                <th className="p-3.5 text-center">'Actions'</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5 font-mono">
              {paginatedCommissions.map((item) => (
                <tr key={item.letter} className="hover:bg-white/5 transition">
                  <td className="p-3.5">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-blue-600/20 border border-blue-500/30 text-blue-300 flex items-center justify-center font-bold font-mono">
                        {item.letter}
                      </div>
                      <span className="font-sans text-slate-300 font-semibold">Level {item.levelNumber}</span>
                    </div>
                  </td>

                  <td className="p-3.5 font-sans text-slate-400">
                    {item.tierGroup}
                  </td>

                  <td className="p-3.5">
                    {editingLetter === item.letter ? (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          step="0.1"
                          value={newRate}
                          onChange={(e) => setNewRate(Number(e.target.value))}
                          className="w-20 px-2 py-1 bg-slate-950 border border-blue-500 rounded text-white font-mono text-xs"
                        />
                        <span className="text-slate-400">%</span>
                      </div>
                    ) : (
                      <span className="text-emerald-400 font-bold text-sm">{item.ratePercent}%</span>
                    )}
                  </td>

                  <td className="p-3.5 font-sans">
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                      فعال
                    </span>
                  </td>

                  <td className="p-3.5 text-slate-300" dir="ltr">
                    ${item.totalDistributedUsdt.toLocaleString()}
                  </td>

                  <td className="p-3.5 text-amber-400 font-bold" dir="ltr">
                    ${item.pendingPayoutUsdt.toLocaleString()}
                  </td>

                  <td className="p-3.5 text-slate-400 text-[11px]">
                    {item.effectiveDate}
                  </td>

                  <td className="p-3.5 text-slate-500 text-[10px]">
                    {item.updatedBy}
                  </td>

                  <td className="p-3.5 text-center font-sans">
                    {editingLetter === item.letter ? (
                      <button
                        onClick={() => handleSaveEdit(item.letter)}
                        className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition flex items-center gap-1 mx-auto"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>ذخیره</span>
                      </button>
                    ) : (
                      <button
                        onClick={() => handleStartEdit(item)}
                        className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition"
                        title="ویرایش نرخ"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination Bar (10 items per page) */}
        {commissions.length > 0 && (
          <div className="px-4 py-3 bg-slate-950/90 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
            <div>
              نمایش {(safeCurrentPage - 1) * PAGE_SIZE + 1} تا {Math.min(safeCurrentPage * PAGE_SIZE, commissions.length)} از {commissions.length} سطح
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
