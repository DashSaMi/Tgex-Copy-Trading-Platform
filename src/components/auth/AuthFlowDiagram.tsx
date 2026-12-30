import React, { useState } from 'react';
import { PageId, AuthStateType } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { 
  ShieldCheck, 
  Lock, 
  Server, 
  Layers, 
  KeyRound, 
  ArrowLeft, 
  ArrowRight, 
  CheckCircle2, 
  AlertTriangle, 
  RefreshCw, 
  Cpu, 
  Database,
  Globe,
  FileCode2,
  Terminal,
  Play
} from 'lucide-react';

interface AuthFlowDiagramProps {
  onNavigate: (page: PageId) => void;
}

export const AuthFlowDiagram: React.FC<AuthFlowDiagramProps> = ({ onNavigate }) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';
  const L = (fa: string, en: string) => (isFa ? fa : en);

  const [selectedTab, setSelectedTab] = useState<'lifecycle' | 'architecture' | 'states' | 'security'>('lifecycle');
  const [activeSimState, setActiveSimState] = useState<AuthStateType>('success');

  const authStatesList: { type: AuthStateType; title: string; desc: string; badge: string; color: string }[] = [
    {
      type: 'loading',
      title: L('در حال بارگذاری (Loading)', 'Loading'),
      desc: L(
        'ارسال درخواست به سرور، مسدودسازی کلیک‌های مکرر و نمایش لودر اسپینر.',
        'Sends the request to the server, blocks duplicate clicks, and shows a spinner loader.'
      ),
      badge: 'REQUEST_IN_FLIGHT',
      color: 'border-blue-500/40 text-blue-400 bg-blue-500/10'
    },
    {
      type: 'success',
      title: L('موفقیت‌آمیز (Success)', 'Success'),
      desc: L(
        'اعتبارسنجی تایید شد، نشست امن ایجاد گردید و هدایت خودکار انجام می‌شود.',
        'Validation passed, a secure session was created, and automatic redirection runs.'
      ),
      badge: 'HTTP 200 OK',
      color: 'border-emerald-500/40 text-emerald-400 bg-emerald-500/10'
    },
    {
      type: 'invalid_credentials',
      title: L('اطلاعات نامعتبر (Invalid Credentials)', 'Invalid Credentials'),
      desc: L(
        'ایمیل یا کلمه عبور نادرست بوده و بازخورد امنیتی بدون افشای وجود یا عدم وجود کاربر ارایه می‌شود.',
        'The email or password is incorrect; security feedback is returned without revealing whether the account exists.'
      ),
      badge: 'HTTP 401 UNAUTHORIZED',
      color: 'border-rose-500/40 text-rose-400 bg-rose-500/10'
    },
    {
      type: 'email_not_verified',
      title: L('ایمیل تأیید نشده (Email Not Verified)', 'Email Not Verified'),
      desc: L(
        'حساب ایجاد شده اما دسترسی به ورود مسدود است تا کاربر به /verify-email هدایت شود.',
        'The account exists but sign-in is blocked until the user is redirected to /verify-email.'
      ),
      badge: 'REQUIRES_OTP_VERIFICATION',
      color: 'border-amber-500/40 text-amber-400 bg-amber-500/10'
    },
    {
      type: 'account_disabled',
      title: L('حساب مسدود (Account Disabled)', 'Account Disabled'),
      desc: L(
        'مسدودسازی موقت یا دائم توسط ادمین و هدایت کاربر به میز پشتیبانی و انطباق.',
        'Temporary or permanent suspension by an admin, with the user redirected to the support and compliance desk.'
      ),
      badge: 'HTTP 403 FORBIDDEN',
      color: 'border-rose-500/40 text-rose-400 bg-rose-500/10'
    },
    {
      type: 'session_expired',
      title: L('انقضای نشست (Session Expired)', 'Session Expired'),
      desc: L(
        'توکن JWT منقضی شده، پاکسازی حافظه نشست و درخواست ورود مجدد کاربر.',
        'The JWT has expired, session storage is cleared, and the user is asked to sign in again.'
      ),
      badge: 'JWT_EXPIRED',
      color: 'border-purple-500/40 text-purple-400 bg-purple-500/10'
    },
    {
      type: 'server_error',
      title: L('خطای سرور (Server Error)', 'Server Error'),
      desc: L(
        'مدیریت خطاهای غیرمنتظره شبکه با مکانیزم تلاش مجدد (Retry).',
        'Handles unexpected network errors with a retry mechanism.'
      ),
      badge: 'HTTP 500 ERROR',
      color: 'border-slate-500/40 text-slate-400 bg-slate-500/10'
    }
  ];

  return (
    <div className="space-y-16 py-16 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto text-slate-200" dir={dir}>
      
      {/* Header */}
      <div className="text-center max-w-2xl mx-auto space-y-5">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-300 text-[11px] font-bold font-mono tracking-widest uppercase">
          <ShieldCheck className="w-3.5 h-3.5" />
          {L('معماری کامل احراز هویت آکادمی تیجکس', 'Tgex Academy Authentication Architecture')}
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
          {L('سند معماری سیستم امنیت', 'Security System Architecture Document')}
        </h1>
        <p className="text-sm text-slate-400 leading-relaxed max-w-xl mx-auto">
          {L(
            'جداسازی کامل لایه‌های احراز هویت فرانت‌اند، سرور میانی آکادمی تیجکس و رابط کاربری اتصال به صرافی خارجی با استانداردهای امنیتی بدون افشای کلیدها.',
            'Full separation of the frontend authentication layer, Tgex Academy middleware server, and external exchange connection interface under security standards that never expose keys.'
          )}
        </p>
      </div>

      {/* Interactive Tabs */}
      <div className="flex flex-wrap items-center justify-center gap-1 p-1 bg-slate-950 border border-slate-800 rounded-lg max-w-fit mx-auto">
        {[
          { id: 'lifecycle', label: L('۱. چرخه ثبت‌نام', '1. Registration Flow') },
          { id: 'architecture', label: L('۲. معماری واسط', '2. Interface Architecture') },
          { id: 'states', label: L('۳. وضعیت‌ها', '3. States') },
          { id: 'security', label: L('۴. امنیت', '4. Security') }
        ].map(tab => (
          <button
            key={tab.id}
            onClick={() => setSelectedTab(tab.id as any)}
            className={`px-5 py-2 rounded-md text-xs font-semibold transition-colors ${
              selectedTab === tab.id
                ? 'bg-slate-800 text-white shadow-sm'
                : 'text-slate-400 hover:text-slate-200 hover:bg-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Registration Lifecycle */}
      {selectedTab === 'lifecycle' && (
        <div className="space-y-12 animate-in fade-in duration-300">
          <div className="text-center space-y-2">
            <h2 className="text-lg font-bold text-white">
              {L('مسیر گام‌به‌گام احراز هویت', 'Step-by-Step Authentication Flow')}
            </h2>
            <p className="text-xs font-mono text-slate-500">
              Registration → OTP → Account Created → Login → KYC
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-5 gap-px bg-slate-800 border border-slate-800 rounded-2xl overflow-hidden">
            {[
              { num: isFa ? '۰۱' : '01', title: L('ثبت‌نام اولیه', 'Initial Registration'), desc: L('ورود ایمیل، کلمه عبور و کد معرف دائمی.', 'Enter email, password, and permanent referral code.'), route: '/register' },
              { num: isFa ? '۰۲' : '02', title: L('تأیید ایمیل', 'Email Verification'), desc: L('ارسال کد یکبار مصرف جهت اعتبارسنجی.', 'Send a one-time code for validation.'), route: '/verify-email' },
              { num: isFa ? '۰۳' : '03', title: L('ایجاد حساب', 'Account Creation'), desc: L('ثبت در پایگاه داده و تخصیص جایگاه.', 'Store in the database and assign placement.'), route: 'Verified' },
              { num: isFa ? '۰۴' : '04', title: L('ورود امن', 'Secure Login'), desc: L('صدور توکن JWT و ذخیره کوکی.', 'Issue JWT token and store cookie.'), route: '/login' },
              { num: isFa ? '۰۵' : '05', title: L('احراز KYC', 'KYC Verification'), desc: L('ارسال مدارک برای بازگشایی برداشت‌ها.', 'Submit documents to unlock withdrawals.'), route: '/kyc' }
            ].map((step, idx) => (
              <div key={idx} className="bg-slate-950 p-6 space-y-4 flex flex-col">
                <span className="text-slate-600 font-mono font-bold text-sm">
                  {step.num}
                </span>
                <h3 className="text-sm font-bold text-white">{step.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed flex-1">
                  {step.desc}
                </p>
                <div className="text-[10px] font-mono text-slate-500 pt-3 border-t border-slate-800/50 mt-auto">
                  {step.route}
                </div>
              </div>
            ))}
          </div>

          <div className="flex justify-center gap-4 pt-4">
            <button
              onClick={() => onNavigate('register')}
              className="px-6 py-2.5 rounded-lg bg-white text-slate-950 text-xs font-bold hover:bg-slate-200 transition"
            >
              {L('تست ثبت‌نام', 'Test Registration')}
            </button>
            <button
              onClick={() => onNavigate('login')}
              className="px-6 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-bold border border-slate-700 hover:bg-slate-800 transition"
            >
              {L('تست ورود', 'Test Login')}
            </button>
          </div>
        </div>
      )}

      {/* Tab 2: Future Exchange API Abstraction */}
      {selectedTab === 'architecture' && (
        <div className="space-y-10 animate-in fade-in duration-300">
          <div className="text-center space-y-2">
            <h2 className="text-lg font-bold text-white">
              {L('معماری اتصال سه‌لایه‌ای امن', 'Secure Three-Tier Connection Architecture')}
            </h2>
            <p className="text-xs font-mono text-slate-500">
              Frontend → Tgex Academy Backend → External Exchange
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 font-mono text-xs max-w-5xl mx-auto">
            {/* Tier 1 */}
            <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 space-y-5">
              <div className="flex items-center gap-2.5 text-white font-bold text-sm border-b border-slate-800 pb-4">
                <Globe className="w-4 h-4 text-slate-400" />
                <span>{L('۱. لایه کلاینت', '1. Client Layer')}</span>
              </div>
              <ul className="space-y-3 text-slate-400 text-xs font-sans">
                <li>• {L('کامپوننت‌های رابط کاربری', 'User interface components')}</li>
                <li>• {L('استفاده از', 'Uses')} <code className="text-slate-300 bg-slate-900 px-1 rounded">IAuthService</code></li>
                <li>• {L('عدم دسترسی مستقیم به صرافی', 'No direct access to the exchange')}</li>
                <li>• {L('ایزوله کامل از کلیدهای خصوصی', 'Fully isolated from private keys')}</li>
              </ul>
            </div>

            {/* Tier 2 */}
            <div className="p-6 rounded-2xl bg-slate-900 border border-slate-700 space-y-5 relative overflow-hidden">
              <div className="flex items-center gap-2.5 text-white font-bold text-sm border-b border-slate-800 pb-4 relative z-10">
                <Server className="w-4 h-4 text-slate-400" />
                <span>{L('۲. سرور واسط (Tgex Academy)', '2. Middleware Server (Tgex Academy)')}</span>
              </div>
              <ul className="space-y-3 text-slate-300 text-xs font-sans relative z-10">
                <li>• {L('هشینگ پسوردها با الگوریتم bcrypt', 'Password hashing with bcrypt algorithm')}</li>
                <li>• {L('مدیریت کوکی‌های امن HTTP-Only', 'Secure HTTP-Only cookie management')}</li>
                <li>• {L('محافظت حملات (Rate Limiting)', 'Attack protection (Rate Limiting)')}</li>
                <li>• {L('محاسبات بازاریابی سطوح', 'Network marketing calculations')}</li>
              </ul>
            </div>

            {/* Tier 3 */}
            <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 space-y-5">
              <div className="flex items-center gap-2.5 text-white font-bold text-sm border-b border-slate-800 pb-4">
                <Cpu className="w-4 h-4 text-slate-400" />
                <span>{L('۳. موتور صرافی خارجی', '3. External Exchange Engine')}</span>
              </div>
              <ul className="space-y-3 text-slate-400 text-xs font-sans">
                <li>• {L('اجرای معاملات کپی ترید', 'Executes copy-trade orders')}</li>
                <li>• {L('مدیریت کلیدهای Read/Trade', 'Manages Read/Trade keys')}</li>
                <li>• {L('مسدودسازی برداشت (No Withdrawal)', 'Blocks withdrawals (No Withdrawal)')}</li>
                <li>• {L('استریم لحظه‌ای سود و زیان', 'Real-time profit/loss streaming')}</li>
              </ul>
            </div>
          </div>
        </div>
      )}

      {/* Tab 3: Auth States Sandbox */}
      {selectedTab === 'states' && (
        <div className="space-y-10 animate-in fade-in duration-300">
          <div className="text-center space-y-2">
            <h2 className="text-lg font-bold text-white">
              {L('وضعیت‌های احراز هویت', 'Authentication States')}
            </h2>
            <p className="text-xs text-slate-500">
              {L('بررسی رفتارهای بصری پروتکل در شرایط مختلف', "Review the protocol's visual behavior under different conditions")}
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-px bg-slate-800 border border-slate-800 rounded-2xl overflow-hidden">
            {authStatesList.map((item) => (
              <div
                key={item.type}
                onClick={() => setActiveSimState(item.type)}
                className={`p-5 cursor-pointer transition-colors space-y-3 ${
                  activeSimState === item.type 
                    ? 'bg-slate-800' 
                    : 'bg-slate-950 hover:bg-slate-900'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className={`text-[10px] font-mono font-bold ${item.color.replace('border-', 'text-').replace('bg-', 'bg-transparent text-').split(' ')[1] || 'text-slate-400'}`}>
                    {item.badge}
                  </span>
                </div>
                <h3 className={`text-xs font-bold ${activeSimState === item.type ? 'text-white' : 'text-slate-300'}`}>{item.title}</h3>
                <p className="text-[11px] text-slate-500 leading-relaxed">{item.desc}</p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Security Protocols */}
      {selectedTab === 'security' && (
        <div className="space-y-10 animate-in fade-in duration-300">
          <div className="text-center space-y-2">
            <h2 className="text-lg font-bold text-white">
              {L('اصول امنیتی پیاده‌سازی شده', 'Implemented Security Principles')}
            </h2>
            <p className="text-xs text-slate-500">
              {L('مطابق با برترین الزامات فین‌تک بین‌المللی', 'Aligned with leading international fintech requirements')}
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs max-w-5xl mx-auto">
            <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
              <div className="w-8 h-8 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-300">
                <Lock className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-sm font-bold text-white">{L('کوکی‌های ایمن', 'Secure Cookies')}</h3>
              <p className="text-slate-400 leading-relaxed">
                {L(
                  'جلوگیری از حملات XSS با ذخیره‌سازی توکن‌های نشست در کوکی‌های امن با فلگ‌های',
                  'Prevents XSS attacks by storing session tokens in secure cookies with'
                )}{' '}
                <code className="text-slate-300 font-mono text-[10px] bg-slate-900 px-1 rounded">HttpOnly, Secure</code>
                {L('.', ' flags.')}
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
              <div className="w-8 h-8 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-300">
                <KeyRound className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-sm font-bold text-white">{L('هشینگ کلمه عبور', 'Password Hashing')}</h3>
              <p className="text-slate-400 leading-relaxed">
                {L(
                  'عدم ذخیره کلمات عبور به صورت متن ساده و استفاده از الگوریتم‌های هش با فاکتور سختی بالا و Salting.',
                  'Never stores passwords in plain text and uses high-cost hashing algorithms with salting.'
                )}
              </p>
            </div>

            <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 space-y-4">
              <div className="w-8 h-8 rounded-full bg-slate-900 border border-slate-700 flex items-center justify-center text-slate-300">
                <ShieldCheck className="w-3.5 h-3.5" />
              </div>
              <h3 className="text-sm font-bold text-white">{L('محدودیت نرخ (Rate Limiting)', 'Rate Limiting')}</h3>
              <p className="text-slate-400 leading-relaxed">
                {L(
                  'محدودسازی تعداد تلاش‌های ورود و ارسال کد به حداکثر ۵ تلاش در هر ۱۰ دقیقه جهت مهار حملات بروت‌فورس.',
                  'Limits sign-in and code-sending attempts to a maximum of 5 attempts per 10 minutes to mitigate brute-force attacks.'
                )}
              </p>
            </div>
          </div>
        </div>
      )}

    </div>
  );
};
