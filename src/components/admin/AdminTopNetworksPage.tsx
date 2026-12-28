import React, { useState, useEffect, useMemo } from 'react';
import { AdminTab, TopNetworkAdminItem } from '../../types';
import { adminService } from '../../services/adminService';
import {
  GitFork,
  Search,
  RefreshCw,
  ArrowUpDown,
  ArrowRight,
  Download,
  FilterX,
  ChevronLeft,
  ChevronRight,
  Network,
  Users,
  DollarSign,
  Layers
} from 'lucide-react';

interface AdminTopNetworksPageProps {
  onSwitchTab: (tab: AdminTab) => void;
  onSelectUser?: (userId: string) => void;
}

type NetworkSortKey =
  | 'networkSize'
  | 'activeUsers'
  | 'depth'
  | 'teamVolumeUsdt'
  | 'generatedProfit'
  | 'commission';

export const AdminTopNetworksPage: React.FC<AdminTopNetworksPageProps> = ({
  onSwitchTab,
  onSelectUser
}) => {
  const [rows, setRows] = useState<TopNetworkAdminItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState('');
  const [sizeFilter, setSizeFilter] = useState<'all' | 'has_downline' | 'depth_5_plus'>('all');
  const [sortKey, setSortKey] = useState<NetworkSortKey>('networkSize');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');

  // Pagination (10 items per page)
  const [currentPage, setCurrentPage] = useState<number>(1);
  const PAGE_SIZE = 10;

  const loadData = async () => {
    setIsLoading(true);
    try {
      const data = await adminService.getAllTopNetworks();
      setRows(data);
    } catch (e) {
      console.error('Failed to load top networks', e);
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

  const filteredAndSorted = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = rows.filter(r => {
      if (sizeFilter === 'has_downline' && r.networkSize <= 0) return false;
      if (sizeFilter === 'depth_5_plus' && (r.networkSize <= 0 || r.depth < 5)) return false;
      if (!q) return true;
      return (
        r.id.toLowerCase().includes(q) ||
        r.userName.toLowerCase().includes(q) ||
        r.username.toLowerCase().includes(q) ||
        (r.sponsorName || '').toLowerCase().includes(q) ||
        (r.rank || '').toLowerCase().includes(q)
      );
    });

    const valueOf = (n: TopNetworkAdminItem): number => {
      switch (sortKey) {
        case 'activeUsers':
          return n.activeUsers;
        case 'depth':
          return n.depth;
        case 'teamVolumeUsdt':
          return n.teamVolumeUsdt ?? 0;
        case 'generatedProfit':
          return n.generatedProfit;
        case 'commission':
          return n.commission;
        case 'networkSize':
        default:
          return n.networkSize;
      }
    };

    return [...list].sort((a, b) => {
      const diff = valueOf(a) - valueOf(b);
      if (diff !== 0) return sortDir === 'desc' ? -diff : diff;
      return b.generatedProfit - a.generatedProfit;
    });
  }, [rows, searchQuery, sizeFilter, sortKey, sortDir]);

  const summary = useMemo(() => {
    const withNetwork = filteredAndSorted.filter(r => r.networkSize > 0);
    const largest = withNetwork[0];
    const highestProfit = [...filteredAndSorted].sort((a, b) => b.generatedProfit - a.generatedProfit)[0];
    const maxDepth = filteredAndSorted.reduce((m, r) => Math.max(m, r.depth), 0);
    const totalActiveRatio = (() => {
      const totSize = withNetwork.reduce((a, r) => a + r.networkSize, 0);
      const totAct = withNetwork.reduce((a, r) => a + r.activeUsers, 0);
      return totSize > 0 ? Math.round((totAct / totSize) * 100) : 0;
    })();
    return {
      leadersWithTeam: withNetwork.length,
      largestSize: largest?.networkSize ?? 0,
      largestName: largest?.userName ?? '—',
      highestProfit: highestProfit?.generatedProfit ?? 0,
      highestProfitName: highestProfit?.userName ?? '—',
      maxDepth,
      totalActiveRatio
    };
  }, [filteredAndSorted]);

  useEffect(() => {
    setCurrentPage(1);
  }, [searchQuery, sizeFilter]);

  const totalPages = Math.max(1, Math.ceil(filteredAndSorted.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedNetworks = filteredAndSorted.slice((safeCurrentPage - 1) * PAGE_SIZE, safeCurrentPage * PAGE_SIZE);

  const handleSort = (key: NetworkSortKey) => {
    if (sortKey === key) {
      setSortDir(prev => (prev === 'desc' ? 'asc' : 'desc'));
    } else {
      setSortKey(key);
      setSortDir('desc');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Rank_Pos', 'Leader_ID', 'Leader_Name', 'Username', 'Rank_Title', 'Sponsor_Name',
      'Subtree_Size', 'Active_Members', 'Inactive_Members', 'Max_Depth',
      'Direct_Referrals', 'Team_AUM_USDT', 'Team_Profit_USDT',
      'Direct_Comm_USDT', 'Matrix_Comm_USDT', 'Leadership_Pool_USDT', 'Total_Comm_USDT'
    ];
    const csvLines = [
      headers.join(','),
      ...filteredAndSorted.map((net, idx) =>
        [
          idx + 1,
          net.id,
          `"${(net.userName || '').replace(/"/g, '""')}"`,
          net.username,
          `"${(net.rank || '').replace(/"/g, '""')}"`,
          `"${(net.sponsorName || '').replace(/"/g, '""')}"`,
          net.networkSize,
          net.activeUsers,
          net.inactiveUsers ?? Math.max(0, net.networkSize - net.activeUsers),
          net.depth,
          net.directReferralsCount ?? 0,
          (net.teamVolumeUsdt ?? 0).toFixed(2),
          net.generatedProfit.toFixed(2),
          (net.directCommissionUsdt ?? 0).toFixed(2),
          (net.matrixCommissionUsdt ?? 0).toFixed(2),
          (net.leadershipPoolUsdt ?? 0).toFixed(2),
          net.commission.toFixed(2)
        ].join(',')
      )
    ];
    const blob = new Blob(['\ufeff' + csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `tgex_top_networks_${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const resetFilters = () => {
    setSearchQuery('');
    setSizeFilter('all');
    setSortKey('networkSize');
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
            <GitFork className="w-6 h-6 text-purple-400 shrink-0" />
            <span>بزرگترین شبکه‌های تیمی — تحلیل جامع ساختار و بازدهی تیم‌ها</span>
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            پایش عمق شاخه‌ها، تعداد اعضای فعال و غیرفعال زیرمجموعه، سرمایه در گردش تیمی (Team AUM)، سود تیم و پورسانت خالص سرشاخه‌ها.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            onClick={() => onSwitchTab('network')}
            className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-purple-300 text-xs font-semibold transition flex items-center gap-2"
          >
            <Network className="w-4 h-4" />
            <span>درخت گرافیکی شبکه</span>
          </button>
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
            <span>بزرگترین ساختار تیمی</span>
            <Network className="w-4 h-4 text-purple-400" />
          </div>
          <div className="text-2xl font-black text-purple-300 font-mono tabular-nums" dir="ltr">
            {summary.largestSize.toLocaleString()} nodes
          </div>
          <div className="text-[11px] text-slate-400 truncate">سرشاخه: {summary.largestName}</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>بیشترین سودآوری تیمی</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-400 font-mono tabular-nums" dir="ltr">
            ${summary.highestProfit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </div>
          <div className="text-[11px] text-slate-400 truncate">تیم: {summary.highestProfitName}</div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>سرشاخه‌های دارای تیم فعال</span>
            <Users className="w-4 h-4 text-cyan-400" />
          </div>
          <div className="text-2xl font-black text-cyan-300 font-mono tabular-nums" dir="ltr">
            {summary.leadersWithTeam.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400 font-mono tabular-nums">
            نرخ فعالیت کل زیرمجموعه‌ها: {summary.totalActiveRatio}%
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>بیشترین عمق ثبت‌شده</span>
            <Layers className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-300 font-mono tabular-nums" dir="ltr">
            {summary.maxDepth} Levels
          </div>
          <div className="text-[11px] text-slate-400">ساختار ماتریس جایگذاری ۲۰ لایه</div>
        </div>
      </div>

      {/* Search & Filter Controls */}
      <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={e => setSearchQuery(e.target.value)}
            placeholder="جستجو سرشاخه با شناسه، نام، یوزرنیم، رتبه یا حامی..."
            className="w-full bg-slate-950 border border-white/10 rounded-xl pr-9 pl-3 py-2 text-xs text-slate-200 placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex items-center rounded-xl bg-slate-950 border border-white/10 p-1 text-xs">
          <button
            onClick={() => setSizeFilter('all')}
            className={`px-3 py-1 rounded-lg transition ${sizeFilter === 'all' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'}`}
          >
            همه حساب‌ها
          </button>
          <button
            onClick={() => setSizeFilter('has_downline')}
            className={`px-3 py-1 rounded-lg transition ${sizeFilter === 'has_downline' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'}`}
          >
            دارای زیرمجموعه
          </button>
          <button
            onClick={() => setSizeFilter('depth_5_plus')}
            className={`px-3 py-1 rounded-lg transition ${sizeFilter === 'depth_5_plus' ? 'bg-blue-600 text-white font-semibold' : 'text-slate-400 hover:text-white'}`}
          >
            عمق ۵+ سطح
          </button>
        </div>
      </div>

      {/* Main Networks Table */}
      <div className="rounded-2xl bg-slate-900/60 border border-white/10 overflow-hidden">
        {isLoading ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs">
            <RefreshCw className="w-6 h-6 animate-spin text-purple-400" />
            <span>در حال استخراج ساختار شبکه‌های تیمی...</span>
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div className="py-16 flex flex-col items-center justify-center gap-3 text-slate-400 text-xs">
            <FilterX className="w-7 h-7 text-slate-500" />
            <span>هیچ شبکه‌ای مطابق فیلتر انتخابی یافت نشد.</span>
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
                  <th className="py-3.5 px-3 font-semibold">سرشاخه / لیدر</th>
                  <th className="py-3.5 px-3 font-semibold">حامی (Sponsor)</th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('networkSize')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>کل شبکه</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('activeUsers')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>فعال / غیرفعال</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('depth')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>عمق</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('teamVolumeUsdt')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>حجم تیم (AUM)</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('generatedProfit')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>سود تیمی</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">
                    <button onClick={() => handleSort('commission')} className="inline-flex items-center gap-1 hover:text-white transition">
                      <span>پورسانت سرشاخه</span>
                      <ArrowUpDown className="w-3 h-3" />
                    </button>
                  </th>
                  <th className="py-3.5 px-3 font-semibold">بررسی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {paginatedNetworks.map((net, idx) => {
                  const inactive = net.inactiveUsers ?? Math.max(0, net.networkSize - net.activeUsers);
                  return (
                    <tr
                      key={net.id}
                      onClick={() => onSelectUser && onSelectUser(net.id)}
                      className="hover:bg-slate-800/40 transition cursor-pointer"
                    >
                      <td className="py-3 px-3 font-mono tabular-nums text-slate-400">{(safeCurrentPage - 1) * PAGE_SIZE + idx + 1}</td>
                      <td className="py-3 px-3">
                        <div className="font-bold text-white">{net.userName}</div>
                        <div className="text-[11px] text-slate-400 font-mono">
                          {net.id} · {net.rank || 'Starter'}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="text-slate-300">{net.sponsorName || 'Tgex Academy Head'}</div>
                        <div className="text-[11px] text-slate-500 font-mono">
                          {net.directReferralsCount ?? 0} معرفی مستقیم
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums font-bold text-purple-300">
                        {net.networkSize.toLocaleString()} کاربر
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums">
                        <span className="text-cyan-400 font-semibold">{net.activeUsers} فعال</span>
                        <span className="text-slate-500 mx-1">/</span>
                        <span className="text-slate-400">{inactive} غیرفعال</span>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-amber-300">
                        {net.depth} سطح
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-cyan-300" dir="ltr">
                        ${(net.teamVolumeUsdt ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-emerald-400" dir="ltr">
                        ${net.generatedProfit.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums" dir="ltr">
                        <div className="font-bold text-white">
                          ${net.commission.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          D:${(net.directCommissionUsdt ?? 0).toFixed(2)} · M:${(net.matrixCommissionUsdt ?? 0).toFixed(2)} · P:${(net.leadershipPoolUsdt ?? 0).toFixed(2)}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <span className="inline-flex items-center gap-1 text-blue-400 font-semibold">
                          <span>جزئیات</span>
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination Bar (10 items per page) */}
        {!isLoading && filteredAndSorted.length > 0 && (
          <div className="px-4 py-3 bg-slate-950/90 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
            <div>
              نمایش {(safeCurrentPage - 1) * PAGE_SIZE + 1} تا {Math.min(safeCurrentPage * PAGE_SIZE, filteredAndSorted.length)} از {filteredAndSorted.length} شبکه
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
