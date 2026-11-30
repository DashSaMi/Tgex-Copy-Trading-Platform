import React, { useState, useEffect, useCallback } from 'react';
import { PageId } from '../../types';
import { callexService, CallexStatusResponse } from '../../services/callexService';
import { databaseService } from '../../services/db/databaseService';
import { adminAuthService } from '../../services/adminAuthService';
import {
  Terminal,
  RefreshCw,
  CheckCircle2,
  AlertCircle,
  Lock,
  Activity
} from 'lucide-react';

export const AdminApiPage: React.FC<{ onNavigate?: (page: PageId) => void }> = () => {
  const [status, setStatus] = useState<CallexStatusResponse | null>(null);
  const [isLoadingStatus, setIsLoadingStatus] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [liveUserStats, setLiveUserStats] = useState({ totalLive: 0, linkedOnCallex: 0 });

  const refreshLocalStats = useCallback(() => {
    const users = databaseService.getUsers();
    const live = users.filter(u => u.accountMode !== 'test');
    const linked = live.filter(u => u.callexRegistered);
    setLiveUserStats({ totalLive: live.length, linkedOnCallex: linked.length });
  }, []);

  const loadGatewayStatus = useCallback(async () => {
    setIsLoadingStatus(true);
    try {
      const st = await callexService.getStatus();
      setStatus(st);
    } finally {
      setIsLoadingStatus(false);
    }
    refreshLocalStats();
  }, [refreshLocalStats]);

  useEffect(() => {
    loadGatewayStatus();
    const onDb = () => refreshLocalStats();
    window.addEventListener('tgex_db_updated', onDb);
    window.addEventListener('tgex_database_updated', onDb);
    return () => {
      window.removeEventListener('tgex_db_updated', onDb);
      window.removeEventListener('tgex_database_updated', onDb);
    };
  }, [loadGatewayStatus, refreshLocalStats]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  const handleTriggerSync = async () => {
    const adminToken = adminAuthService.getSession()?.token || '';
    const liveEmails = databaseService
      .getUsers()
      .filter(u => u.accountMode !== 'test' && u.email)
      .map(u => u.email);

    if (liveEmails.length === 0) {
      showToast('هیچ کاربر لایو (غیرتستی) برای همگام‌سازی یافت نشد.');
      return;
    }

    setIsSyncing(true);
    try {
      const res = await callexService.syncUsersBatch(liveEmails, adminToken);
      if (res.success && Array.isArray(res.results)) {
        const applied = databaseService.applyBatchCallexSummaries(res.results);
        const registeredCount = res.results.filter(r => r.registered).length;
        await loadGatewayStatus();
        showToast(`همگام‌سازی زنده کلیکس انجام شد: ${applied} کاربر به‌روزرسانی گردید (${registeredCount} حساب فعال در کلیکس).`);
      } else {
        showToast(res.message || 'خطا در همگام‌سازی با کلیکس.');
      }
    } catch {
      showToast('خطا در ارتباط با سرور پراکسی کلیکس.');
    } finally {
      setIsSyncing(false);
    }
  };

  const isConnected = !!status?.connected;
  const lastSyncFormatted = status?.lastSyncAt
    ? status.lastSyncAt.replace('T', ' ').slice(0, 19) + ' UTC'
    : 'هنوز همگام‌سازی نشده';

  return (
    <div className="space-y-6" dir="rtl">
      {toastMsg && (
        <div className="fixed bottom-6 left-6 z-50 p-4 rounded-2xl bg-emerald-500 text-slate-950 font-bold text-xs shadow-2xl flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{toastMsg}</span>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-6 rounded-3xl bg-slate-900/80 border border-white/10">
        <div>
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-blue-500/10 text-blue-300 text-xs font-mono mb-1.5 border border-blue-500/20">
            <Terminal className="w-3.5 h-3.5" />
            <span>CALLEX EXCHANGE API GATEWAY</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white">
            مدیریت اتصال API و همگام‌سازی زنده با صرافی کلیکس (Callex)
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            دریافت امن و سمت سروری موجودی واریزی‌ها و سود کپی‌ترید کاربران از اندپوینت رسمی Callex.
          </p>
        </div>

        <button
          onClick={handleTriggerSync}
          disabled={isSyncing || isLoadingStatus}
          className="px-5 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg shadow-blue-600/30 transition flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-4 h-4 ${isSyncing ? 'animate-spin' : ''}`} />
          <span>{isSyncing ? 'در حال همگام‌سازی با کلیکس...' : 'همگام‌سازی همه کاربران (Trigger Sync)'}</span>
        </button>
      </div>

      {/* Status Matrix */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-5 rounded-3xl bg-slate-900/90 border border-white/10 space-y-2">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>وضعیت اتصال کلیکس:</span>
            <span className={`w-2.5 h-2.5 rounded-full ${isConnected ? 'bg-emerald-400 animate-pulse' : 'bg-amber-400'}`} />
          </div>
          <div className={`text-xl font-bold flex items-center gap-2 ${isConnected ? 'text-emerald-400' : 'text-amber-400'}`}>
            {isConnected ? <CheckCircle2 className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
            <span>{isLoadingStatus ? 'در حال بررسی...' : isConnected ? 'متصل و فعال (ONLINE)' : 'کلید تنظیم نشده'}</span>
          </div>
          <div className="text-[11px] text-slate-500 font-mono truncate" dir="ltr">
            {status?.endpoint || 'https://callex.exchange/api/v1/user/summary'}
          </div>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900/90 border border-white/10 space-y-2">
          <div className="text-xs text-slate-400">آخرین همگام‌سازی دسته‌ای:</div>
          <div className="text-sm sm:text-base font-bold font-mono text-white" dir="ltr">{lastSyncFormatted}</div>
          <div className="text-[11px] text-emerald-400">POST multipart/form-data · x-token</div>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900/90 border border-white/10 space-y-2">
          <div className="text-xs text-slate-400">کاربران لایو همگام‌سازی شده:</div>
          <div className="text-2xl font-black font-mono text-cyan-400 tabular-nums">
            {liveUserStats.totalLive} کاربر
          </div>
          <div className="text-[11px] text-slate-500">
            آخرین بچ سرور: {status?.lastSyncCount ?? 0} درخواست
          </div>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900/90 border border-white/10 space-y-2">
          <div className="text-xs text-slate-400">حساب‌های تاییدشده در کلیکس:</div>
          <div className="text-2xl font-black font-mono text-amber-400 tabular-nums">
            {liveUserStats.linkedOnCallex} حساب
          </div>
          <div className="text-[11px] text-slate-500">سایر ایمیل‌ها با موجودی $0.00 نمایش داده می‌شوند</div>
        </div>
      </div>

      {/* Security Architecture & Masked Key Manager */}
      <div className="p-6 rounded-3xl bg-slate-900/80 border border-white/10 space-y-6">
        <div className="flex items-center justify-between border-b border-white/10 pb-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-white flex items-center gap-2">
              <Lock className="w-4 h-4 text-rose-400" />
              <span>سیاست امنیت توکن کلیکس (Server-Side Proxy Only)</span>
            </h2>
            <p className="text-xs text-slate-400">
              هدر محرمانه x-token فقط در سمت سرور (server.ts) از متغیر محیطی EXCHANGE_API_KEY خوانده می‌شود و هرگز به مرورگر ارسال نمی‌گردد.
            </p>
          </div>
          <span className="px-3 py-1 rounded-full bg-rose-500/10 text-rose-300 border border-rose-500/20 text-xs font-mono font-bold">
            ZERO EXPOSURE
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs font-mono">
          <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-slate-400">
              <span className="font-sans font-bold text-white">x-token (ماسک‌شده):</span>
              <span className={status?.configured ? 'text-emerald-400 text-[10px]' : 'text-amber-400 text-[10px]'}>
                {status?.configured ? 'CONFIGURED IN ENV' : 'MISSING ENV'}
              </span>
            </div>
            <div className="p-3 bg-slate-900 rounded-xl text-slate-300 flex items-center justify-between" dir="ltr">
              <span>{status?.maskedToken || 'not_configured'}</span>
              <span className="text-[10px] text-slate-500 font-sans">Read-Only Summary</span>
            </div>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-2">
            <div className="flex items-center justify-between text-slate-400">
              <span className="font-sans font-bold text-white">Callex Proxy Endpoint:</span>
              <span className="text-cyan-400 text-[10px]">SERVER ROUTE</span>
            </div>
            <div className="p-3 bg-slate-900 rounded-xl text-slate-400 flex items-center justify-between" dir="ltr">
              <span>POST /api/exchange/user-summary</span>
              <span className="text-[10px] text-emerald-400 font-sans font-bold">ACTIVE</span>
            </div>
          </div>
        </div>

        {/* Live Callex Request Log Streams */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-white flex items-center gap-2">
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              <span>لاگ زنده درخواست‌های همگام‌سازی کلیکس (Live Callex Request Log)</span>
            </h3>
            <span className="text-[10px] text-slate-500 font-mono">
              {status?.recentEvents?.length ?? 0} EVENTS
            </span>
          </div>

          <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 font-mono text-[11px] space-y-2 text-slate-300" dir="ltr">
            {!status?.recentEvents || status.recentEvents.length === 0 ? (
              <div className="text-slate-500 text-center py-3 font-sans">
                هنوز درخواستی به سرور کلیکس ارسال نشده است. دکمه همگام‌سازی را بزنید یا با یک ایمیل وارد شوید.
              </div>
            ) : (
              status.recentEvents.slice(0, 12).map((ev, idx) => (
                <div key={`${ev.timestamp}_${idx}`} className="flex items-center justify-between gap-3 text-slate-400 border-b border-white/5 last:border-b-0 pb-1 last:pb-0">
                  <span className="truncate">
                    [{ev.timestamp}] {ev.action}
                  </span>
                  <span className={ev.status === 'success' ? 'text-emerald-400 shrink-0' : 'text-amber-400 shrink-0'}>
                    {ev.detail}
                  </span>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
