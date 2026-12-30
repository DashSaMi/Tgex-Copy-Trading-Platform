import React, { useCallback, useEffect, useState } from 'react';
import { Clock, RefreshCw, ShieldCheck, SlidersHorizontal, History, Plus, Trash2, Save, AlertTriangle } from 'lucide-react';
import { adminAuthService } from '../../services/adminAuthService';

type Tab = 'pending' | 'rules' | 'policy' | 'history';

const RANK_OPTIONS = [
  { id: 'rank_starter', label: 'استارتر (Starter)' },
  { id: 'rank_stager', label: 'استیجر (Stager)' },
  { id: 'rank_trainer', label: 'ترینر (Trainer)' },
  { id: 'rank_advisor', label: 'مشاور (Advisor)' },
  { id: 'rank_guide', label: 'راهنما (Guide)' },
  { id: 'rank_manager', label: 'مدیر (Manager)' },
  { id: 'rank_senior_manager', label: 'مدیر ارشد (Senior Manager)' },
  { id: 'rank_leader', label: 'راهبر (Leader)' },
  { id: 'rank_senior_leader', label: 'راهبر ارشد (Senior Leader)' }
];

async function adminApi(path: string, init?: RequestInit) {
  const token = adminAuthService.getSession()?.token || '';
  const res = await fetch(`/api/db${path}`, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
      ...(init?.headers as Record<string, string> | undefined)
    }
  });
  const body: any = await res.json().catch(() => null);
  return { ok: res.ok, status: res.status, body };
}

interface RuleRow {
  id: string;
  rankId: string | null;
  colorKey: string | null;
  maxPlacementDepth: number;
  maxGlobalDepth: number | null;
  maxDirectPlacements: number | null;
  isActive: boolean;
  updatedBy?: string;
  updatedAt?: string;
}

interface PolicyRow {
  basis: 'sponsor' | 'placement';
  compression: boolean;
  rollUp: boolean;
  windowLevels: number;
}

/**
 * Admin panel for the Positioning system:
 *  - pending members (awaiting a seat),
 *  - positioning rules per rank / colour,
 *  - matrix policy (basis / compression / roll-up / reassignment) + period finalization,
 *  - placement history lookup.
 * Every mutation goes through the authenticated admin endpoints; overrides are audited.
 */
export const AdminPlacementPanel: React.FC = () => {
  const [tab, setTab] = useState<Tab>('pending');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [pending, setPending] = useState<any[]>([]);
  const [rules, setRules] = useState<RuleRow[]>([]);
  const [policy, setPolicy] = useState<PolicyRow | null>(null);
  const [reassignEnabled, setReassignEnabled] = useState(false);
  const [periods, setPeriods] = useState<any[]>([]);

  const [assignDraft, setAssignDraft] = useState<Record<string, { parentId: string; level: number; reason: string }>>({});
  const [ruleDraft, setRuleDraft] = useState({
    id: '',
    rankId: 'rank_starter',
    colorKey: '',
    maxPlacementDepth: 5,
    maxGlobalDepth: '',
    maxDirectPlacements: '',
    isActive: true
  });
  const [historyUserId, setHistoryUserId] = useState('');
  const [historyRows, setHistoryRows] = useState<any[]>([]);

  const loadPending = useCallback(async () => {
    const res = await adminApi('/placement/pending');
    if (res.ok) setPending(res.body?.data?.pending || []);
    else setError(res.body?.message || 'Failed to load pending placements');
  }, []);

  const loadRules = useCallback(async () => {
    const res = await adminApi('/placement/rules');
    if (res.ok) setRules(res.body?.data || []);
    else setError(res.body?.message || 'Failed to load positioning rules');
  }, []);

  const loadPolicy = useCallback(async () => {
    const res = await adminApi('/placement/policy');
    if (res.ok) {
      setPolicy(res.body?.data?.policy || null);
      setReassignEnabled(res.body?.data?.settings?.PLACEMENT_REASSIGN_ENABLED === '1');
    }
    const per = await adminApi('/commissions/periods');
    if (per.ok) setPeriods(per.body?.data || []);
  }, []);

  useEffect(() => {
    setError(null);
    setNotice(null);
    setLoading(true);
    (async () => {
      try {
        if (tab === 'pending') await loadPending();
        if (tab === 'rules') await loadRules();
        if (tab === 'policy') await loadPolicy();
      } finally {
        setLoading(false);
      }
    })();
  }, [tab, loadPending, loadRules, loadPolicy]);

  const draftFor = (p: any) =>
    assignDraft[p.id] || { parentId: p.sponsorId || '', level: 1, reason: 'admin placement' };

  const assignPending = async (p: any) => {
    const d = draftFor(p);
    setError(null);
    setNotice(null);
    const requestId = `adm_${p.id}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const res = await adminApi('/placement/assign', {
      method: 'POST',
      body: JSON.stringify({
        targetUserId: p.id,
        parentId: d.parentId || undefined,
        level: Number(d.level) || 1,
        requestId,
        override: true,
        reason: d.reason || 'admin override'
      })
    });
    if (res.ok && res.body?.success) {
      setNotice(`جایگاه ${p.fullName || p.id} ثبت شد — عمق جهانی ${res.body.placement?.depth} (${res.body.placement?.label || ''})`);
      await loadPending();
    } else {
      setError(res.body?.message || 'خطا در ثبت جایگاه');
    }
  };

  const saveRule = async () => {
    setError(null);
    setNotice(null);
    const payload = {
      id: ruleDraft.id || undefined,
      rankId: ruleDraft.rankId || null,
      colorKey: ruleDraft.colorKey.trim() || null,
      maxPlacementDepth: Number(ruleDraft.maxPlacementDepth),
      maxGlobalDepth: ruleDraft.maxGlobalDepth === '' ? null : Number(ruleDraft.maxGlobalDepth),
      maxDirectPlacements: ruleDraft.maxDirectPlacements === '' ? null : Number(ruleDraft.maxDirectPlacements),
      isActive: ruleDraft.isActive
    };
    const res = await adminApi('/placement/rules', { method: 'PUT', body: JSON.stringify(payload) });
    if (res.ok) {
      setNotice('قاعده جایگاه‌گذاری ذخیره شد.');
      setRuleDraft({ id: '', rankId: 'rank_starter', colorKey: '', maxPlacementDepth: 5, maxGlobalDepth: '', maxDirectPlacements: '', isActive: true });
      await loadRules();
    } else {
      setError(res.body?.message || 'خطا در ذخیره قاعده');
    }
  };

  const deleteRule = async (id: string) => {
    const res = await adminApi(`/placement/rules/${encodeURIComponent(id)}`, { method: 'DELETE' });
    if (res.ok) await loadRules();
  };

  const savePolicy = async () => {
    if (!policy) return;
    setError(null);
    setNotice(null);
    const res = await adminApi('/placement/policy', {
      method: 'PUT',
      body: JSON.stringify({ ...policy, reassignEnabled })
    });
    if (res.ok) {
      setNotice('سیاست کمیسیون ذخیره شد. برای اعمال روی دوره جاری، بازمحاسبه را اجرا کنید.');
      await loadPolicy();
    } else {
      setError(res.body?.message || 'خطا در ذخیره سیاست');
    }
  };

  const recalculate = async () => {
    setNotice(null);
    const res = await adminApi('/recalculate', { method: 'POST' });
    if (res.ok) setNotice('بازمحاسبه دوره جاری انجام شد (دوره‌های نهایی‌شده دست‌نخورده می‌مانند).');
    else setError(res.body?.message || 'بازمحاسبه ناموفق بود.');
  };

  const finalizePeriod = async (periodKey: string) => {
    const res = await adminApi(`/commissions/periods/${encodeURIComponent(periodKey)}/finalize`, { method: 'POST', body: JSON.stringify({}) });
    if (res.ok) {
      setNotice(`دوره ${periodKey} نهایی شد؛ دیگر بازنویسی نخواهد شد.`);
      await loadPolicy();
    } else setError(res.body?.message || 'خطا در نهایی‌سازی دوره');
  };

  const loadHistory = async () => {
    if (!historyUserId.trim()) return;
    const res = await adminApi(`/placement/history/${encodeURIComponent(historyUserId.trim())}`);
    if (res.ok) setHistoryRows(res.body?.data || []);
    else setError(res.body?.message || 'تاریخچه یافت نشد');
  };

  const tabBtn = (id: Tab, label: string, Icon: any) => (
    <button
      key={id}
      type="button"
      onClick={() => setTab(id)}
      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
        tab === id ? 'bg-blue-600 text-white' : 'bg-slate-900 text-slate-300 hover:bg-slate-800 border border-white/10'
      }`}
    >
      <Icon className="w-3.5 h-3.5" />
      {label}
    </button>
  );

  return (
    <section className="p-5 rounded-2xl bg-slate-900/80 border border-white/10 space-y-4" data-testid="admin-placement-panel">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-white">سیستم جایگاه‌گذاری (Global &amp; Local Positioning)</h2>
          <p className="text-[11px] text-slate-400 mt-0.5">
            مدیریت کاربران در انتظار جایگاه، قواعد جایگاه‌گذاری بر اساس رتبه/رنگ، سیاست ماتریس کمیسیون و تاریخچه تغییرات.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {tabBtn('pending', 'در انتظار جایگاه', Clock)}
          {tabBtn('rules', 'قواعد جایگاه‌گذاری', SlidersHorizontal)}
          {tabBtn('policy', 'سیاست کمیسیون و دوره‌ها', ShieldCheck)}
          {tabBtn('history', 'تاریخچه', History)}
        </div>
      </div>

      {error && (
        <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-400/20 text-rose-200 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0" /> {error}
        </div>
      )}
      {notice && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/20 text-emerald-200 text-xs">{notice}</div>
      )}
      {loading && <div className="text-xs text-slate-500 py-3 text-center">در حال بارگذاری…</div>}

      {tab === 'pending' && (
        <div className="space-y-3">
          {pending.length === 0 ? (
            <div className="text-xs text-slate-400 py-4 text-center">هیچ کاربری در انتظار تعیین جایگاه نیست.</div>
          ) : (
            pending.map((p) => {
              const d = draftFor(p);
              return (
                <div key={p.id} className="p-3.5 rounded-xl bg-slate-950/60 border border-white/10 flex flex-col lg:flex-row lg:items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-white truncate">{p.fullName || p.id}</div>
                    <div className="text-[11px] text-slate-400 font-mono truncate" dir="ltr">
                      {p.id} · {p.email} · sponsor: {p.sponsorId || '—'}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      value={d.parentId}
                      onChange={(e) => setAssignDraft(prev => ({ ...prev, [p.id]: { ...d, parentId: e.target.value } }))}
                      placeholder="parent id"
                      className="w-32 px-2 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs font-mono text-white"
                      dir="ltr"
                    />
                    <input
                      type="number"
                      min={1}
                      value={d.level}
                      onChange={(e) => setAssignDraft(prev => ({ ...prev, [p.id]: { ...d, level: Number(e.target.value) } }))}
                      className="w-20 px-2 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs font-mono text-white"
                    />
                    <input
                      value={d.reason}
                      onChange={(e) => setAssignDraft(prev => ({ ...prev, [p.id]: { ...d, reason: e.target.value } }))}
                      placeholder="reason"
                      className="w-40 px-2 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-xs text-white"
                    />
                    <button
                      type="button"
                      onClick={() => void assignPending(p)}
                      className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white"
                    >
                      ثبت جایگاه (Override)
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}

      {tab === 'rules' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>رتبه (Rank)</span>
              <select
                value={ruleDraft.rankId}
                onChange={(e) => setRuleDraft({ ...ruleDraft, rankId: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
              >
                <option value="">— بدون رتبه (فقط رنگ) —</option>
                {RANK_OPTIONS.map(r => (
                  <option key={r.id} value={r.id}>{r.label}</option>
                ))}
              </select>
            </label>
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>کلید رنگ (اختیاری)</span>
              <input
                value={ruleDraft.colorKey}
                onChange={(e) => setRuleDraft({ ...ruleDraft, colorKey: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
                dir="ltr"
              />
            </label>
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>حداکثر سطح جایگاه‌گذاری *</span>
              <input
                type="number"
                min={1}
                value={ruleDraft.maxPlacementDepth}
                onChange={(e) => setRuleDraft({ ...ruleDraft, maxPlacementDepth: Number(e.target.value) })}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
              />
            </label>
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>حداکثر عمق جهانی (اختیاری)</span>
              <input
                type="number"
                min={1}
                value={ruleDraft.maxGlobalDepth}
                onChange={(e) => setRuleDraft({ ...ruleDraft, maxGlobalDepth: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
              />
            </label>
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>حداکثر جایگاه مستقیم هر والد (اختیاری)</span>
              <input
                type="number"
                min={1}
                value={ruleDraft.maxDirectPlacements}
                onChange={(e) => setRuleDraft({ ...ruleDraft, maxDirectPlacements: e.target.value })}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
              />
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 pt-5">
              <input
                type="checkbox"
                checked={ruleDraft.isActive}
                onChange={(e) => setRuleDraft({ ...ruleDraft, isActive: e.target.checked })}
              />
              فعال
            </label>
            <div className="pt-5">
              <button type="button" onClick={() => void saveRule()} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white">
                <Plus className="w-3.5 h-3.5" /> ذخیره قاعده
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs text-right">
              <thead className="text-slate-400 border-b border-white/10">
                <tr>
                  <th className="py-2 px-2">رتبه</th>
                  <th className="py-2 px-2">رنگ</th>
                  <th className="py-2 px-2">حداکثر سطح</th>
                  <th className="py-2 px-2">حداکثر عمق جهانی</th>
                  <th className="py-2 px-2">ظرفیت هر والد</th>
                  <th className="py-2 px-2">وضعیت</th>
                  <th className="py-2 px-2">به‌روزرسان</th>
                  <th className="py-2 px-2"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {rules.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-6 text-center text-slate-500">
                      هنوز هیچ قاعده‌ای تعریف نشده است — تا زمان تعریف قاعده، جایگاه‌گذاری برای کاربران مسدود می‌ماند (fail-closed).
                    </td>
                  </tr>
                ) : (
                  rules.map(r => (
                    <tr key={r.id}>
                      <td className="py-2 px-2 font-mono text-slate-200">{r.rankId || '—'}</td>
                      <td className="py-2 px-2 font-mono text-slate-300">{r.colorKey || '—'}</td>
                      <td className="py-2 px-2 font-mono text-blue-300">{r.maxPlacementDepth}</td>
                      <td className="py-2 px-2 font-mono text-slate-300">{r.maxGlobalDepth ?? '—'}</td>
                      <td className="py-2 px-2 font-mono text-slate-300">{r.maxDirectPlacements ?? '—'}</td>
                      <td className="py-2 px-2">{r.isActive ? 'فعال' : 'غیرفعال'}</td>
                      <td className="py-2 px-2 font-mono text-[10px] text-slate-500">{r.updatedBy || '—'}</td>
                      <td className="py-2 px-2">
                        <div className="flex items-center gap-1.5 justify-end">
                          <button
                            type="button"
                            onClick={() =>
                              setRuleDraft({
                                id: r.id,
                                rankId: r.rankId || '',
                                colorKey: r.colorKey || '',
                                maxPlacementDepth: r.maxPlacementDepth,
                                maxGlobalDepth: r.maxGlobalDepth === null ? '' : String(r.maxGlobalDepth),
                                maxDirectPlacements: r.maxDirectPlacements === null ? '' : String(r.maxDirectPlacements),
                                isActive: r.isActive
                              })
                            }
                            className="text-blue-400 hover:text-blue-300"
                          >
                            ویرایش
                          </button>
                          <button type="button" onClick={() => void deleteRule(r.id)} className="text-rose-400 hover:text-rose-300">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'policy' && policy && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <label className="text-[11px] text-slate-400 space-y-1">
              <span>مبنای ماتریس ۲۰ لایه</span>
              <select
                value={policy.basis}
                onChange={(e) => setPolicy({ ...policy, basis: e.target.value as 'sponsor' | 'placement' })}
                className="w-full px-2 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs text-white"
              >
                <option value="placement">Placement (مسیر جایگاه‌گذاری)</option>
                <option value="sponsor">Sponsor (زنجیره معرف — legacy)</option>
              </select>
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 pt-5">
              <input type="checkbox" checked={policy.compression} onChange={(e) => setPolicy({ ...policy, compression: e.target.checked })} />
              فشرده‌سازی اعضای غیرواجد شرایط (Compression)
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 pt-5">
              <input type="checkbox" checked={policy.rollUp} onChange={(e) => setPolicy({ ...policy, rollUp: e.target.checked })} />
              انتقال به بالادست باز (Roll-up)
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 pt-5">
              <input type="checkbox" checked={reassignEnabled} onChange={(e) => setReassignEnabled(e.target.checked)} />
              اجازه تغییر جایگاه نهایی‌شده (فقط برگ‌ها)
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={() => void savePolicy()} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white">
              <Save className="w-3.5 h-3.5" /> ذخیره سیاست
            </button>
            <button type="button" onClick={() => void recalculate()} className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-200">
              <RefreshCw className="w-3.5 h-3.5" /> بازمحاسبه دوره جاری
            </button>
            <span className="text-[11px] text-slate-500">
              Compression و Roll-up قواعد تأییدنشده هستند؛ پیش‌فرض هر دو خاموش است.
            </span>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold text-slate-300">دوره‌های مالی (Finalization)</h3>
            {periods.length === 0 ? (
              <div className="text-[11px] text-slate-500">هنوز دوره‌ای نهایی نشده است.</div>
            ) : (
              periods.map((per: any) => (
                <div key={per.periodKey} className="flex items-center justify-between p-2.5 rounded-lg bg-slate-950/60 border border-white/10 text-xs">
                  <span className="font-mono text-slate-200">{per.periodKey}</span>
                  <span className={per.status === 'finalized' ? 'text-emerald-400' : 'text-amber-300'}>
                    {per.status === 'finalized' ? `نهایی‌شده (${per.finalizedBy || 'admin'})` : 'باز'}
                  </span>
                  {per.status !== 'finalized' && (
                    <button type="button" onClick={() => void finalizePeriod(per.periodKey)} className="px-3 py-1 rounded-lg bg-amber-600/80 hover:bg-amber-500 text-[11px] font-semibold text-white">
                      نهایی‌سازی دوره
                    </button>
                  )}
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-3">
          <div className="flex items-center gap-2">
            <input
              value={historyUserId}
              onChange={(e) => setHistoryUserId(e.target.value)}
              placeholder="User ID (e.g. DX-102948)"
              className="flex-1 max-w-sm px-3 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-xs font-mono text-white"
              dir="ltr"
            />
            <button type="button" onClick={() => void loadHistory()} className="px-4 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-semibold text-white">
              نمایش تاریخچه
            </button>
          </div>
          {historyRows.length > 0 && (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] text-right">
                <thead className="text-slate-400 border-b border-white/10">
                  <tr>
                    <th className="py-2 px-2">زمان</th>
                    <th className="py-2 px-2">اقدام</th>
                    <th className="py-2 px-2">والد جدید</th>
                    <th className="py-2 px-2">آفست جایگذاری</th>
                    <th className="py-2 px-2">عمق جدید</th>
                    <th className="py-2 px-2">انجام‌دهنده</th>
                    <th className="py-2 px-2">دلیل</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {historyRows.map((h: any) => (
                    <tr key={h.id}>
                      <td className="py-1.5 px-2 font-mono text-slate-400">{String(h.createdAt).slice(0, 19)}</td>
                      <td className="py-1.5 px-2 font-mono text-blue-300">{h.action}</td>
                      <td className="py-1.5 px-2 font-mono text-slate-300">{h.newParentId || '—'}</td>
                      <td className="py-1.5 px-2 font-mono text-slate-300">{h.localLevel ?? '—'}</td>
                      <td className="py-1.5 px-2 font-mono text-slate-300">{h.newDepth ?? '—'}</td>
                      <td className="py-1.5 px-2 font-mono text-slate-400">{h.actorId} ({h.actorRole})</td>
                      <td className="py-1.5 px-2 text-slate-400">{h.reason || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </section>
  );
};
