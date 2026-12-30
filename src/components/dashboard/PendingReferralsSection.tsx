import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, UserPlus, CheckCircle2, AlertTriangle, RefreshCw, Network } from 'lucide-react';
import type { User } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { dbClient } from '../../services/db/dbClient';
import { authService } from '../../services/authService';
import { hydrateDatabase } from '../../services/db/databaseService';
import { positionLabelFromNumber } from '../../services/db/positioning';

interface PendingUserRow {
  id: string;
  fullName?: string;
  username?: string;
  email?: string;
  sponsorId?: string;
  sponsorName?: string;
  registrationDate?: string;
  placementStatus?: string;
}

interface PlacementOptions {
  rankId: string;
  colorKey: string | null;
  source: 'rank' | 'color' | 'none';
  maxPlacementDepth: number | null;
  maxGlobalDepth: number | null;
  maxDirectPlacements: number | null;
}

interface Props {
  user: User;
  /** Optional compact mode used inside the referrals tab. */
  compact?: boolean;
}

function newRequestId(targetId: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `pl_${targetId}_${Date.now()}_${rand}`;
}

/**
 * Sponsor dashboard section: lists referrals that are still in
 * PENDING_PLACEMENT and lets the sponsor assign each one a placement level.
 * All validation is performed by the backend — this UI only offers the levels
 * the backend says are valid (`maxPlacementDepth` from the positioning rule).
 */
export const PendingReferralsSection: React.FC<Props> = ({ user, compact }) => {
  const { language } = useLanguage();
  const isFa = language === 'fa';
  const [loading, setLoading] = useState(true);
  const [pending, setPending] = useState<PendingUserRow[]>([]);
  const [options, setOptions] = useState<PlacementOptions | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [levels, setLevels] = useState<Record<string, number>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [requestIds, setRequestIds] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Make sure the server-issued session token is restored after a reload.
      authService.getCurrentSession();
      const res = await dbClient.placementPending();
      if (res.status === 401) {
        setAuthError(isFa ? 'برای تعیین جایگاه، لطفاً دوباره وارد حساب کاربری خود شوید.' : 'Please sign in again to assign placements.');
        setPending([]);
        setOptions(null);
        return;
      }
      setAuthError(null);
      if (res.ok && res.body?.data) {
        const rows: PendingUserRow[] = Array.isArray(res.body.data.pending) ? res.body.data.pending : [];
        setPending(rows);
        setOptions(res.body.data.options || null);
      }
    } finally {
      setLoading(false);
    }
  }, [isFa]);

  useEffect(() => {
    void load();
    const onDb = () => void load();
    window.addEventListener('tgex_db_updated', onDb);
    return () => window.removeEventListener('tgex_db_updated', onDb);
  }, [load]);

  const maxLevel = useMemo(() => {
    const m = options?.maxPlacementDepth;
    if (!m || m < 1) return 0;
    return Math.min(m, 100);
  }, [options]);

  const assign = async (target: PendingUserRow) => {
    const level = levels[target.id] ?? 1;
    const requestId = requestIds[target.id] || newRequestId(target.id);
    setRequestIds(prev => ({ ...prev, [target.id]: requestId }));
    setBusyId(target.id);
    setError(null);
    setSuccess(null);
    try {
      const res = await dbClient.assignPlacement({ targetUserId: target.id, level, requestId });
      if (res.ok && res.body?.success) {
        const depth = res.body.placement?.depth;
        const label = res.body.placement?.label || (typeof depth === 'number' ? positionLabelFromNumber(depth) : '');
        setSuccess(
          isFa
            ? `جایگاه «${target.fullName || target.username || target.id}» در سطح ${level} ثبت شد (جایگاه جهانی ${depth}${label ? ` — ${label}` : ''}).`
            : `Placement for "${target.fullName || target.username || target.id}" saved at level ${level} (global depth ${depth}${label ? ` — ${label}` : ''}).`
        );
        setRequestIds(prev => {
          const next = { ...prev };
          delete next[target.id];
          return next;
        });
        await hydrateDatabase();
        await load();
      } else {
        const code = res.body?.code || '';
        let msg = res.body?.message || (isFa ? 'ثبت جایگاه ناموفق بود.' : 'Placement failed.');
        if (res.status === 401) {
          msg = isFa ? 'نشست شما منقضی شده است. لطفاً دوباره وارد شوید.' : 'Your session expired. Please sign in again.';
        } else if (code === 'NO_ACTIVE_POSITIONING_RULE') {
          msg = isFa
            ? 'قاعده جایگاه‌گذاری برای رتبه شما توسط مدیریت تعریف نشده است؛ تا زمان تعریف قاعده، ثبت جایگاه مجاز نیست.'
            : 'No positioning rule is configured for your rank yet; placement stays disabled until an administrator defines one.';
        } else if (code === 'PLACEMENT_DEPTH_EXCEEDS_RULE') {
          msg = isFa ? `سطح ${level} از سقف مجاز شما بیشتر است.` : `Level ${level} exceeds your allowed placement depth.`;
        } else if (code === 'ALREADY_PLACED') {
          msg = isFa ? 'این کاربر قبلاً جایگاه نهایی گرفته است.' : 'This member already has a finalized placement.';
        }
        setError(msg);
      }
    } finally {
      setBusyId(null);
    }
  };

  const cardClass = compact ? 'space-y-4' : 'p-5 sm:p-6 rounded-2xl bg-[#0B0F17] border border-white/[0.08] space-y-4';

  // The section only exists for sponsors who actually have referrals waiting for
  // a seat. An active member with an empty queue sees nothing at all — no empty
  // state, no "sign in again" banner.
  if (!loading && pending.length === 0) return null;

  return (
    <section className={cardClass} data-testid="pending-referrals-section">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-400/20 flex items-center justify-center shrink-0">
            <Clock className="w-4 h-4 text-amber-300" />
          </span>
          <div>
            <h2 className="text-base font-bold text-white">{isFa ? 'درخواست‌های تعیین جایگاه (Pending Referrals)' : 'Pending Referrals'}</h2>
            <p className="text-[11px] text-slate-400 mt-0.5">
              {isFa
                ? 'افرادی که با کد شما ثبت‌نام کرده‌اند اما هنوز جایگاه کمیسیون‌دهی آن‌ها تعیین نشده است.'
                : 'Members who registered with your code but do not have a commission seat yet.'}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 border border-white/10 text-[11px] text-slate-300 transition cursor-pointer self-start sm:self-auto"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          {isFa ? 'به‌روزرسانی' : 'Refresh'}
        </button>
      </div>

      {authError && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-400/20 text-amber-200 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{authError}</span>
        </div>
      )}

      {!authError && options && options.source === 'none' && pending.length > 0 && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-amber-500/10 border border-amber-400/20 text-amber-200 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            {isFa
              ? 'قاعده جایگاه‌گذاری برای رتبه شما تعریف نشده است. تا زمانی که مدیریت سقف مجاز را تعیین نکند، ثبت جایگاه امکان‌پذیر نیست.'
              : 'No positioning rule is configured for your rank. Placement stays disabled until an administrator defines your allowed depth.'}
          </span>
        </div>
      )}

      {error && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-400/20 text-rose-200 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className="flex items-start gap-2 p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/20 text-emerald-200 text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{success}</span>
        </div>
      )}

      {loading && pending.length === 0 ? (
        <div className="text-xs text-slate-500 py-6 text-center">{isFa ? 'در حال بارگذاری…' : 'Loading…'}</div>
      ) : pending.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-8 text-center space-y-2">
          <Network className="w-7 h-7 text-slate-700" />
          <div className="text-xs text-slate-400">
            {isFa ? 'در حال حاضر هیچ کاربری در انتظار تعیین جایگاه نیست.' : 'No referrals are waiting for placement right now.'}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {pending.map((p) => {
            const selected = levels[p.id] ?? 1;
            const busy = busyId === p.id;
            return (
              <div
                key={p.id}
                className="flex flex-col md:flex-row md:items-center gap-3 p-3.5 rounded-xl bg-slate-900/60 border border-white/[0.06]"
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="w-9 h-9 rounded-full bg-blue-600/15 border border-blue-400/20 flex items-center justify-center shrink-0">
                    <UserPlus className="w-4 h-4 text-blue-300" />
                  </span>
                  <div className="min-w-0">
                    <div className="text-sm font-semibold text-white truncate">
                      {p.fullName || p.username || p.id}
                    </div>
                    <div className="text-[11px] text-slate-400 font-mono truncate" dir="ltr">
                      {p.email || p.id}
                      {p.registrationDate ? ` · ${String(p.registrationDate).slice(0, 10)}` : ''}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <label className="text-[11px] text-slate-400 whitespace-nowrap" htmlFor={`lvl-${p.id}`}>
                    {isFa ? 'سطح جایگاه:' : 'Level:'}
                  </label>
                  <select
                    id={`lvl-${p.id}`}
                    value={selected}
                    disabled={maxLevel < 1 || busy}
                    onChange={(e) => setLevels(prev => ({ ...prev, [p.id]: Number(e.target.value) }))}
                    className="px-2.5 py-1.5 rounded-lg bg-[#0B0F17] border border-white/10 text-xs text-white font-mono disabled:opacity-40"
                  >
                    {Array.from({ length: Math.max(1, maxLevel) }, (_, i) => i + 1).map((n) => (
                      <option key={n} value={n}>
                        {n} — {positionLabelFromNumber(n)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={maxLevel < 1 || busy}
                    onClick={() => void assign(p)}
                    className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-semibold text-white transition cursor-pointer"
                  >
                    {busy ? (isFa ? 'در حال ثبت…' : 'Saving…') : isFa ? 'ثبت جایگاه' : 'Assign Position'}
                  </button>
                </div>
              </div>
            );
          })}
          {maxLevel > 0 && (
            <p className="text-[11px] text-slate-500">
              {isFa
                ? `حداکثر سطح مجاز شما برای جایگاه‌گذاری: ${maxLevel} (جایگاه ${positionLabelFromNumber(maxLevel)}) — اعتبارسنجی نهایی در سرور انجام می‌شود.`
                : `Your maximum allowed placement level is ${maxLevel} (${positionLabelFromNumber(maxLevel)}). Final validation happens on the server.`}
            </p>
          )}
        </div>
      )}
    </section>
  );
};
