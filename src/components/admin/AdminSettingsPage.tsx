import React, { useState, useEffect } from 'react';
import { PageId } from '../../types';
import { databaseService } from '../../services/db/databaseService';
import { dbClient } from '../../services/db/dbClient';
import { 
  Settings as SettingsIcon, 
  ShieldCheck, 
  Lock, 
  Save, 
  CheckCircle2, 
  AlertCircle, 
  Server, 
  Globe, 
  Clock, 
  Terminal, 
  Database,
  Layers,
  Key,
  UserPlus
} from 'lucide-react';

export const AdminSettingsPage: React.FC<{ onNavigate?: (page: PageId) => void }> = () => {
  const [platformName, setPlatformName] = useState('Tgex Academy');
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [sessionTimeoutHours, setSessionTimeoutHours] = useState(8);
  const [requireAdmin2FA, setRequireAdmin2FA] = useState(true);
  const [oracleSyncIntervalSec, setOracleSyncIntervalSec] = useState(15);
  const [maxMatrixDepth, setMaxMatrixDepth] = useState(20);
  const [kycAutoApproval, setKycAutoApproval] = useState(false);
  const [adminReferralActive, setAdminReferralActiveState] = useState<boolean>(() => databaseService.getAdminReferralActive());
  const [adminReferralUsageCount, setAdminReferralUsageCount] = useState<number>(() => databaseService.getAdminReferralUsageCount());
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void dbClient.getSettings().then((res) => {
      if (cancelled || !res.ok || !res.body?.data) return;
      const s = res.body.data as Record<string, string>;
      if (s.PLATFORM_NAME) setPlatformName(s.PLATFORM_NAME);
      if (s.MAINTENANCE_MODE !== undefined) setMaintenanceMode(s.MAINTENANCE_MODE === '1' || s.MAINTENANCE_MODE === 'true');
      if (s.SESSION_TIMEOUT_HOURS) setSessionTimeoutHours(Number(s.SESSION_TIMEOUT_HOURS) || 8);
      if (s.REQUIRE_ADMIN_2FA !== undefined) setRequireAdmin2FA(s.REQUIRE_ADMIN_2FA === '1' || s.REQUIRE_ADMIN_2FA === 'true');
      if (s.ORACLE_SYNC_INTERVAL_SEC) setOracleSyncIntervalSec(Number(s.ORACLE_SYNC_INTERVAL_SEC) || 15);
      if (s.KYC_AUTO_APPROVAL !== undefined) setKycAutoApproval(s.KYC_AUTO_APPROVAL === '1' || s.KYC_AUTO_APPROVAL === 'true');
      if (s.MAX_MATRIX_DEPTH) setMaxMatrixDepth(Number(s.MAX_MATRIX_DEPTH) || 20);
    });
    return () => { cancelled = true; };
  }, []);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3000);
  };

  const handleToggleAdminReferral = () => {
    const next = !adminReferralActive;
    databaseService.setAdminReferralActive(next);
    setAdminReferralActiveState(next);
    setAdminReferralUsageCount(databaseService.getAdminReferralUsageCount());
    showToast(next ? 'کد معرف مدیر (TGEX Head) فعال شد.' : 'کد معرف مدیر (TGEX Head) غیرفعال شد.');
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await dbClient.saveSettings({
      PLATFORM_NAME: platformName,
      MAINTENANCE_MODE: maintenanceMode ? '1' : '0',
      SESSION_TIMEOUT_HOURS: String(sessionTimeoutHours),
      REQUIRE_ADMIN_2FA: requireAdmin2FA ? '1' : '0',
      ORACLE_SYNC_INTERVAL_SEC: String(oracleSyncIntervalSec),
      KYC_AUTO_APPROVAL: kycAutoApproval ? '1' : '0',
      MAX_MATRIX_DEPTH: String(maxMatrixDepth)
    });
    showToast(res.ok
      ? 'تنظیمات امنیتی و زیرساختی سیستم با موفقیت در سرور ذخیره شدند.'
      : 'ذخیره تنظیمات در سرور ناموفق بود. لطفاً دوباره تلاش کنید.');
  };

  return (
    <div className="space-y-6 text-right" dir="rtl">
      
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
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-500/10 text-slate-300 text-xs font-mono mb-1.5 border border-slate-500/20">
            <SettingsIcon className="w-3.5 h-3.5" />
            <span>CORE SYSTEM CONFIGURATION & SECURITY POLICIES</span>
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white">
            تنظیمات کلان سامانه و خط‌مشی‌های امنیتی
          </h1>
          <p className="text-xs text-slate-400 mt-1">
            پیکربندی پارامترهای زیرساخت، امنیت نشست‌ها، دوره‌های همگام‌سازی و پارامترهای شبکه.
          </p>
        </div>

        <button
          onClick={handleSaveSettings}
          className="px-5 py-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg shadow-blue-600/30 transition flex items-center gap-2 cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>ذخیره کلیه تنظیمات (Save Configuration)</span>
        </button>
      </div>

      <form onSubmit={handleSaveSettings} className="grid grid-cols-1 md:grid-cols-2 gap-6">
        
        {/* Section 1: Security & Sessions */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-white/10 space-y-4">
          <div className="flex items-center gap-2 text-rose-400 font-bold text-sm border-b border-white/10 pb-3">
            <Lock className="w-4 h-4" />
            <span>امنیت، نشست‌ها و احراز هویت سرپرستان</span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between p-3 bg-slate-950 rounded-2xl border border-white/5">
              <div>
                <div className="font-bold text-white">احراز هویت دو مرحله‌ای الزامی (2FA):</div>
                <div className="text-[11px] text-slate-400">اجبار استفاده از Google Authenticator برای تمامی مدیران</div>
              </div>
              <input
                type="checkbox"
                checked={requireAdmin2FA}
                onChange={(e) => setRequireAdmin2FA(e.target.checked)}
                className="w-5 h-5 rounded bg-slate-900 border-white/20 text-rose-600"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300">مدت انقضای نشست مدیریت (Session Timeout):</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={sessionTimeoutHours}
                  onChange={(e) => setSessionTimeoutHours(Number(e.target.value))}
                  className="w-28 p-2.5 bg-slate-950 border border-white/10 rounded-xl text-white font-mono text-xs"
                />
                <span className="text-slate-400">ساعت پس از عدم فعالیت</span>
              </div>
            </div>

            <div className="p-3 bg-slate-950 rounded-2xl border border-white/5 text-[11px] text-slate-400 space-y-1">
              <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>رمزنگاری کوکی‌ها: HTTP-Only Secure Cookies فعال است</span>
              </div>
              <div>توکن‌های احراز هویت مدیریت به صورت ایزوله از دسترسی جاوااسکریپت ناامن محافظت می‌شوند.</div>
            </div>
          </div>
        </div>

        {/* Section 2: Platform & Maintenance */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-white/10 space-y-4">
          <div className="flex items-center gap-2 text-blue-400 font-bold text-sm border-b border-white/10 pb-3">
            <Globe className="w-4 h-4" />
            <span>تنظیمات عمومی پلتفرم و حالت نگهداری</span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300">نام تجاری پلتفرم:</label>
              <input
                type="text"
                value={platformName}
                onChange={(e) => setPlatformName(e.target.value)}
                className="w-full p-2.5 bg-slate-950 border border-white/10 rounded-xl text-white font-mono text-xs"
              />
            </div>

            <div className="flex items-center justify-between p-3 bg-slate-950 rounded-2xl border border-white/5">
              <div>
                <div className="font-bold text-white">حالت نگهداری سرور (Maintenance Mode):</div>
                <div className="text-[11px] text-slate-400">مسدودسازی موقت دسترسی کاربران جهت به‌روزرسانی زیرساخت</div>
              </div>
              <input
                type="checkbox"
                checked={maintenanceMode}
                onChange={(e) => setMaintenanceMode(e.target.checked)}
                className="w-5 h-5 rounded bg-slate-900 border-white/20 text-amber-600"
              />
            </div>
          </div>
        </div>

        {/* Section 3: 20-Level Matrix & Commission Engine */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-white/10 space-y-4">
          <div className="flex items-center gap-2 text-emerald-400 font-bold text-sm border-b border-white/10 pb-3">
            <Layers className="w-4 h-4" />
            <span>پارامترهای ماتریس ۲۰ سطحی و اسپیل‌اور</span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300">حداکثر عمق قابل محاسبه (Levels):</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  disabled
                  value={maxMatrixDepth}
                  className="w-28 p-2.5 bg-slate-950 border border-white/10 rounded-xl text-slate-400 font-mono text-xs"
                />
                <span className="text-slate-400">سطوح ثابت ماتریس (A تا T = ۲۰ سطح)</span>
              </div>
            </div>

            <div className="p-3 bg-slate-950 rounded-2xl border border-white/5 text-[11px] text-slate-400">
              محاسبات کمیسیون به صورت آنی پس از بسته شدن هر معامله توسط اوراکل قیمت در سرور انجام می‌شود.
            </div>
          </div>
        </div>

        {/* Section 4: Exchange API & Oracle Integration */}
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-white/10 space-y-4">
          <div className="flex items-center gap-2 text-cyan-400 font-bold text-sm border-b border-white/10 pb-3">
            <Terminal className="w-4 h-4" />
            <span>نرخ همگام‌سازی اوراکل صرافی (Exchange Oracle Sync)</span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-300">فاصله زمانی همگام‌سازی پوزیشن‌ها (ثانیه):</label>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  value={oracleSyncIntervalSec}
                  onChange={(e) => setOracleSyncIntervalSec(Number(e.target.value))}
                  className="w-28 p-2.5 bg-slate-950 border border-white/10 rounded-xl text-white font-mono text-xs"
                />
                <span className="text-slate-400">ثانیه (Real-time polling)</span>
              </div>
            </div>

            <div className="p-3 bg-slate-950 rounded-2xl border border-white/5 text-[11px] text-slate-400">
              پروتکل امنیتی: تمام اتصالات به صرافی دارای امضای دیجیتال HMAC-SHA256 هستند.
            </div>
          </div>
        </div>

        {/* Section 5: Admin (TGEX Head) Referral Code Control */}
        <div className="md:col-span-2 p-6 rounded-3xl bg-slate-900/80 border border-white/10 space-y-4">
          <div className="flex items-center gap-2 text-cyan-400 font-bold text-sm border-b border-white/10 pb-3">
            <Key className="w-4 h-4" />
            <span>کد معرف مدیر (Admin Referral Code) — TGEX Head</span>
          </div>

          <div className="space-y-3 text-xs">
            <div className="flex items-center justify-between gap-4 p-3 bg-slate-950 rounded-2xl border border-white/5">
              <div>
                <div className="font-bold text-white">استفاده از کد معرف مدیر:</div>
                <div className="text-[11px] text-slate-400">
                  وقتی فعال باشد، کاربرانی که با کد معرف مدیر ثبت‌نام کنند مستقیماً در «جایگاه سراسری ۱ (A)» قرار می‌گیرند و نیازی به تأیید موقعیت/جایگاه توسط مدیر ندارند.
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={adminReferralActive}
                onClick={handleToggleAdminReferral}
                className={`shrink-0 relative w-12 h-6 rounded-full transition ${adminReferralActive ? 'bg-emerald-500' : 'bg-slate-700'}`}
                title={adminReferralActive ? 'غیرفعال کردن' : 'فعال کردن'}
              >
                <span className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${adminReferralActive ? 'left-0.5' : 'right-0.5'}`} />
              </button>
            </div>

            <div className="flex items-center gap-2 p-3 bg-slate-950 rounded-2xl border border-white/5 text-[11px] text-slate-300">
              <UserPlus className="w-4 h-4 text-cyan-400 shrink-0" />
              <span>
                تعداد کاربرانی که تاکنون با کد معرف مدیر ثبت‌نام کرده‌اند:{' '}
                <strong className="text-white font-mono">{adminReferralUsageCount}</strong> کاربر
              </span>
            </div>

            <div
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-[11px] font-bold ${
                adminReferralActive
                  ? 'text-emerald-400 border-emerald-500/30 bg-emerald-500/10'
                  : 'text-rose-400 border-rose-500/30 bg-rose-500/10'
              }`}
            >
              <span>وضعیت فعلی:</span>
              <span>{adminReferralActive ? 'فعال (Active)' : 'غیرفعال (Deactivated)'}</span>
            </div>
          </div>
        </div>

      </form>

    </div>
  );
};
