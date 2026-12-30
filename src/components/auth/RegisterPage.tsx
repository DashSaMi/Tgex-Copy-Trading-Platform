import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { PageId } from '../../types';
import { authService, setPendingRegistration } from '../../services/authService';
import { ticketService } from '../../services/ticketService';
import { emailService, isValidEmailAddress, normalizeEmailAddress } from '../../services/emailService';
import { databaseService, getLayerFromSponsor } from '../../services/db/databaseService';
import { dbClient } from '../../services/db/dbClient';
import { useLanguage } from '../../context/LanguageContext';
import { PLATFORM_MODE_CONFIG } from '../../config/platformMode';
import authVaultImg from '../../assets/images/auth_vault_visual_1795337868267.jpg';
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  ArrowLeft,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Loader2,
  UserPlus,
  Sparkles,
  LifeBuoy,
  Network,
  Layers,
  X,
  FlaskConical
} from 'lucide-react';

interface RegisterPageProps {
  onNavigate: (page: PageId) => void;
  onEmailVerificationNeeded: (email: string) => void;
  initialReferralCode?: string;
}

const readReferralFromUrl = (): string => {
  try {
    const params = new URLSearchParams(window.location.search);
    return (params.get('ref') || params.get('sponsor') || '').trim();
  } catch {
    return '';
  }
};

export const RegisterPage: React.FC<RegisterPageProps> = ({
  onNavigate,
  onEmailVerificationNeeded,
  initialReferralCode
}) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [sponsorCode, setSponsorCode] = useState('');
  const [prefilledFromLink, setPrefilledFromLink] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const [errorMessage, setErrorMessage] = useState('');
  const [isExistingEmailError, setIsExistingEmailError] = useState(false);
  const [successMessage, setSuccessMessage] = useState('');

  // Dev/Test Mode starter balance state (only active when PLATFORM_MODE_CONFIG.ENABLE_SIGNUP_TEST_MODE is true)
  const [isTestMode, setIsTestMode] = useState(false);
  const [testDepositUsdt, setTestDepositUsdt] = useState('500');
  const [testProfitUsdt, setTestProfitUsdt] = useState('50');

  // Live password validation states
  const [isPasswordFocused, setIsPasswordFocused] = useState(false);
  const hasMinLength = password.length >= 8;
  const hasNumber = /[0-9]/.test(password);
  const hasSymbol = /[!@#$%^&*()_+\-=\[\]{};':"\\|,.<>\/?]/.test(password);
  const hasUppercase = /[A-Z]/.test(password);
  const metCriteriaCount = [hasMinLength, hasNumber, hasSymbol, hasUppercase].filter(Boolean).length;

  // Support Ticket Modal state
  const [isTicketModalOpen, setIsTicketModalOpen] = useState(false);
  const [ticketName, setTicketName] = useState('');
  const [ticketEmail, setTicketEmail] = useState('');
  const [ticketSubject, setTicketSubject] = useState(isFa ? 'درخواست دریافت کد معرف معتبر' : 'Request Valid Referral Sponsor Code');
  const [ticketMessage, setTicketMessage] = useState(
    isFa
      ? 'با سلام، برای ثبت‌نام در سامانه نیاز به کد معرف فعال دارم. لطفاً راهنمایی بفرمایید.'
      : 'Hello, I need an active referral sponsor code to complete my registration. Please advise.'
  );
  const [ticketSubmittedId, setTicketSubmittedId] = useState<string | null>(null);

  // Email OTP sending progress state
  const [isSendingProgress, setIsSendingProgress] = useState(false);
  const [sendingStatusText, setSendingStatusText] = useState('');

  // Prefill the sponsor code only when arriving from an invite link (?ref=/?sponsor=)
  // or when a referral code is passed in as a prop. Never a hard-coded default.
  useEffect(() => {
    const fromLink = (initialReferralCode || readReferralFromUrl()).trim();
    if (fromLink) {
      setSponsorCode(fromLink);
      setPrefilledFromLink(true);
    }
  }, [initialReferralCode]);

  // Server-side signup checks (SQL is the authority). The local roster is only
  // a fallback for static hosting; stale browser rosters must never gate signup.
  const [serverCheck, setServerCheck] = useState<{
    status: 'idle' | 'checking' | 'ok' | 'offline';
    emailRegistered?: boolean;
    usernameTaken?: boolean;
    sponsor?: any;
  }>({ status: 'idle' });

  useEffect(() => {
    const emailQ = email.trim().toLowerCase();
    const usernameQ = username.trim();
    const sponsorQ = sponsorCode.trim();
    if (!emailQ && !usernameQ && !sponsorQ) {
      setServerCheck({ status: 'idle' });
      return;
    }
    let cancelled = false;
    setServerCheck((prev) => ({ ...prev, status: 'checking' }));
    const timer = setTimeout(() => {
      void dbClient
        .checkSignup({
          email: emailQ || undefined,
          username: usernameQ || undefined,
          sponsorCode: sponsorQ || undefined
        })
        .then((res) => {
          if (cancelled) return;
          if (res) {
            setServerCheck({ status: 'ok', emailRegistered: res.emailRegistered, usernameTaken: res.usernameTaken, sponsor: res.sponsor });
          } else {
            setServerCheck({ status: 'offline' });
          }
        });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [email, username, sponsorCode]);

  // Live validation of entered referral code: SQL result first, local roster as fallback
  const sponsorValidation = useMemo(() => {
    if (!sponsorCode.trim()) return null;
    if (serverCheck.status === 'ok' && serverCheck.sponsor) {
      const sp = serverCheck.sponsor;
      if (sp.found) {
        const inheritedLayer = getLayerFromSponsor(sp as any);
        return {
          valid: true,
          name: sp.fullName || '',
          userLevel: sp.level || '',
          user: sp,
          inheritedLayer
        };
      }
      return {
        valid: false,
        pendingSponsor: sp.pendingSponsor === true,
        name: '',
        userLevel: '',
        inheritedLayer: undefined
      };
    }
    const res = databaseService.validateReferralCode(sponsorCode.trim());
    if (res.valid && res.user) {
      const inheritedLayer = getLayerFromSponsor(res.user);
      return {
        ...res,
        name: res.user.fullName,
        userLevel: res.user.level,
        inheritedLayer
      };
    }
    return {
      ...res,
      name: '',
      userLevel: '',
      inheritedLayer: undefined
    };
  }, [sponsorCode, serverCheck]);

  // Only flag the field when a code was actually typed and is rejected — an empty
  // field must stay neutral (never pre-filled with a real referral code).
  const sponsorInvalid = !!sponsorCode.trim() && (!sponsorValidation || !sponsorValidation.valid);

  // Live username validation (format + uniqueness against SQL / hydrated roster)
  const usernameValidation = useMemo(() => {
    const value = username.trim();
    if (!value) return { state: 'empty' as const, message: '' };
    if (!/^[a-zA-Z0-9_.]{3,30}$/.test(value)) {
      return {
        state: 'invalid' as const,
        message: isFa
          ? 'نام کاربری باید ۳ تا ۳۰ کاراکتر و شامل حروف انگلیسی، عدد، _ یا . باشد.'
          : 'Username must be 3-30 chars (letters, digits, _ or .).'
      };
    }
    const taken =
      serverCheck.status === 'ok'
        ? serverCheck.usernameTaken === true
        : databaseService
            .getUsers()
            .some((u) => (u.username || '').toLowerCase() === value.toLowerCase());
    if (taken) {
      return {
        state: 'taken' as const,
        message: isFa ? 'این نام کاربری قبلاً گرفته شده است.' : 'This username is already taken.'
      };
    }
    return {
      state: 'available' as const,
      message: isFa ? 'نام کاربری قابل استفاده است.' : 'Username is available.'
    };
  }, [username, isFa, serverCheck]);

  const handleOpenTicketModal = () => {
    setTicketEmail(email.trim() || 'user@example.com');
    setTicketName(email.split('@')[0] || (isFa ? 'کاربر جدید' : 'New User'));
    setIsTicketModalOpen(true);
    setTicketSubmittedId(null);
  };

  const handleSubmitTicket = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await ticketService.createTicket(
        '',
        ticketEmail,
        ticketName,
        isFa ? 'پشتیبانی عمومی' : 'General Support',
        ticketSubject ? `${ticketSubject}\n\n${ticketMessage}` : ticketMessage
      );
      setTicketSubmittedId(created.id);
    } catch (err) {
      console.error('Failed to submit support ticket', err);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setIsExistingEmailError(false);
    setSuccessMessage('');

    const targetEmail = normalizeEmailAddress(email);
    if (!isValidEmailAddress(targetEmail)) {
      setErrorMessage(isFa ? 'لطفاً یک آدرس ایمیل معتبر وارد نمایید.' : 'Please enter a valid email address.');
      return;
    }

    // Email is the primary key — block duplicate signup. The SQL server decides;
    // the local roster is only consulted when the backend is unreachable.
    if (serverCheck.status === 'ok' && serverCheck.emailRegistered === true) {
      setIsExistingEmailError(true);
      setErrorMessage(
        isFa
          ? 'این ایمیل قبلاً در وب‌سایت ثبت شده است. لطفاً وارد حساب کاربری خود شوید.'
          : 'This email is already in use on this website. Please log in instead.'
      );
      return;
    }
    if (serverCheck.status !== 'ok' && authService.isEmailRegistered(targetEmail)) {
      setIsExistingEmailError(true);
      setErrorMessage(
        isFa
          ? 'این ایمیل قبلاً در وب‌سایت ثبت شده است. لطفاً وارد حساب کاربری خود شوید.'
          : 'This email is already in use on this website. Please log in instead.'
      );
      return;
    }

    if (!username.trim()) {
      setErrorMessage(isFa ? 'لطفاً نام کاربری دلخواه خود را وارد نمایید.' : 'Please enter your desired username.');
      return;
    }
    if (usernameValidation.state !== 'available') {
      setErrorMessage(
        usernameValidation.message ||
          (isFa ? 'نام کاربری نامعتبر یا تکراری است.' : 'Username is invalid or already taken.')
      );
      return;
    }

    if (password.length < 8) {
      setErrorMessage(isFa ? 'کلمه عبور باید حداقل ۸ کاراکتر باشد.' : 'Password must be at least 8 characters.');
      return;
    }

    if (metCriteriaCount < 3) {
      setErrorMessage(
        isFa
          ? 'لطفاً کلمه عبور قوی‌تری انتخاب کنید (حداقل ۳ مورد از معیارهای امنیتی باید سبز باشند).'
          : 'Please choose a stronger password (at least 3 security criteria must be met).'
      );
      return;
    }

    if (!sponsorCode.trim()) {
      setErrorMessage(isFa ? 'لطفاً کد معرف (کد دعوت) را وارد نمایید.' : 'Please enter sponsor referral code.');
      return;
    }
    if (!sponsorValidation || !sponsorValidation.valid) {
      setErrorMessage(
        (sponsorValidation as any)?.pendingSponsor
          ? (isFa
              ? 'این عضو هنوز جایگاه خود را نگرفته و کد معرفش فعال نیست. لطفاً از یک کد معرف فعال استفاده کنید.'
              : 'That member has no placement yet, so their referral code is not active. Please use an active referral code.')
          : isFa
            ? `کد معرف «${sponsorCode}» نامعتبر است یا در پایگاه داده وجود ندارد.`
            : `Sponsor referral code "${sponsorCode}" is invalid or not found in database.`
      );
      return;
    }

    setIsSendingProgress(true);
    setSendingStatusText(
      isFa
        ? 'در حال اعتبارسنجی اطلاعات و کد معرف...'
        : 'Validating registration data & referral code...'
    );

    try {
      authService.saveRegisteredCredentials(targetEmail, password);
      setPendingRegistration(targetEmail, { sponsor: sponsorCode.trim(), username: username.trim() });
      if (PLATFORM_MODE_CONFIG.ENABLE_SIGNUP_TEST_MODE && isTestMode) {
        setPendingRegistration(targetEmail, {
          mode: 'test',
          testbal: {
            deposits: Math.max(0, Number(testDepositUsdt) || 0),
            profit: Math.max(0, Number(testProfitUsdt) || 0)
          }
        });
      } else {
        setPendingRegistration(targetEmail, { mode: 'live', testbal: undefined });
      }

      await new Promise((r) => setTimeout(r, 600));
      setSendingStatusText(isFa ? 'در حال صدور کد تأیید ایمیل (OTP)...' : 'Generating secure email verification OTP...');

      const otpResult = await emailService.sendOtp(targetEmail, 'signup', language);
      if (!otpResult.success) {
        setIsSendingProgress(false);
        setErrorMessage(
          otpResult.message ||
            (isFa
              ? 'خطا در ارسال کد تأیید ایمیل. لطفاً مجدداً تلاش کنید.'
              : 'Error sending verification email code. Please retry.')
        );
        return;
      }

      await new Promise((r) => setTimeout(r, 600));
      setSendingStatusText(isFa ? 'کد تأیید ارسال شد! در حال انتقال...' : 'OTP sent successfully! Redirecting...');

      setTimeout(() => {
        setIsSendingProgress(false);
        onEmailVerificationNeeded(targetEmail);
      }, 500);
    } catch (err) {
      setIsSendingProgress(false);
      setErrorMessage(
        isFa
          ? 'خطا در برقراری ارتباط با سرویس ثبت‌نام.'
          : 'Registration network error occurred.'
      );
    }
  };

  return (
    <div
      className={`min-h-[88vh] flex items-center justify-center px-4 sm:px-6 lg:px-8 py-10 sm:py-14 relative overflow-hidden ${isFa ? 'text-right' : 'text-left'}`}
      dir={dir}
    >
      {/* Subtle Architectural Backdrop */}
      <div className="absolute top-0 right-1/4 w-[480px] h-[480px] bg-blue-600/10 rounded-full blur-[150px] pointer-events-none -z-10" />
      <div className="absolute bottom-0 left-1/4 w-[420px] h-[420px] bg-cyan-500/8 rounded-full blur-[130px] pointer-events-none -z-10" />

      <div className="w-full max-w-5xl rounded-3xl bg-[#070B14]/95 border border-white/10 shadow-2xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
        {/* Architectural Visual Showcase Column */}
        <motion.div
          initial={{ opacity: 0, x: isFa ? 14 : -14 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
          className="theme-dark-island lg:col-span-5 relative min-h-[260px] lg:min-h-[640px] flex flex-col justify-between p-7 sm:p-9 bg-slate-950 overflow-hidden border-b lg:border-b-0 lg:border-e border-white/10"
        >
          <div className="absolute inset-0 bg-gradient-to-br from-slate-900 via-[#060A13] to-slate-950" />
          <img
            src={authVaultImg}
            alt={isFa ? 'ساختار عضویت در شبکه ۲۰ سطحی آکادمی تیجکس' : 'Tgex Academy 20-Level Onboarding Vault'}
            referrerPolicy="no-referrer"
            loading="lazy"
            className="absolute inset-0 w-full h-full object-cover object-center opacity-75"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/95 via-slate-950/65 to-slate-950/40" />

          {/* Brand Header */}
          <div className="relative z-10 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-cyan-400 flex items-center justify-center text-white font-black text-sm shadow-lg shadow-blue-500/25">
                TA
              </div>
              <div>
                <div className="text-sm font-black text-white tracking-tight">Tgex Academy</div>
                <div className="text-[10px] font-mono text-cyan-300/90">SUN SYSTEM · 20 LEVELS</div>
              </div>
            </div>
            <span className="text-[11px] font-mono text-slate-300/80">SPONSOR VERIFIED</span>
          </div>

          {/* Onboarding Highlights */}
          <div className="relative z-10 space-y-5 pt-10">
            <div className="space-y-2">
              <div className="text-xs font-mono text-cyan-400 font-bold">
                {isFa ? 'عضویت در شبکه هیبرید' : 'HYBRID NETWORK ONBOARDING'}
              </div>
              <h2 className="text-2xl sm:text-3xl font-black text-white leading-tight text-balance">
                {isFa
                  ? 'شروع عضویت با جایگاه‌یابی هوشمند و شفاف'
                  : 'Precision Onboarding Into the 20-Level Matrix'}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed">
                {isFa
                  ? 'با وارد کردن کد معرف معتبر، جایگاه سراسری شما در سیستم هیبرید آکادمی تیجکس (Tgex Academy) ثبت می‌شود و پورسانت‌های شبکه‌ای بر اساس عمق شما در شبکه شخصی (Local Network) محاسبه می‌شوند.'
                  : 'Enter an active Sponsor ID to anchor your node in the Tgex Academy Hybrid System; network commissions are calculated from your depth in each sponsor’s local network.'}
              </p>
            </div>

            <div className="space-y-2.5 pt-4 border-t border-white/10 text-xs text-slate-200">
              <div className="flex items-center gap-2.5">
                <Layers className="w-4 h-4 text-cyan-400 shrink-0" />
                <span>{isFa ? 'محاسبه شفاف پورسانت بر پایه سود محقق‌شده (Realized Profit)' : 'Transparent commission accounting based on Realized Profit'}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <Network className="w-4 h-4 text-blue-400 shrink-0" />
                <span>{isFa ? 'حداکثر ۲۰ معرفی مستقیم + سرریز خودکار (Spillover)' : 'Max 20 direct frontlines + automated Spillover placement'}</span>
              </div>
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
                <span>{isFa ? 'احراز ایمیل با OTP و حفظ کامل مالکیت سرمایه' : 'OTP verified identity with full capital sovereignty'}</span>
              </div>
            </div>
          </div>
        </motion.div>

        {/* Registration Form Column */}
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.32, delay: 0.04, ease: [0.22, 1, 0.36, 1] }}
          className="lg:col-span-7 p-6 sm:p-10 flex flex-col justify-center"
        >
          <div className="max-w-md mx-auto w-full space-y-5">
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                {isFa ? 'ایجاد حساب کاربری جدید' : 'Create Your Tgex Academy Account'}
              </h1>
              <p className="text-xs sm:text-sm text-slate-400">
                {isFa
                  ? 'اطلاعات ورود و کد معرف خود را وارد کنید تا جایگاه شبکه شما فعال شود.'
                  : 'Complete your credentials and verify your Sponsor code to join.'}
              </p>
            </div>

            {/* Segmented Switcher */}
            <div className="p-1 rounded-2xl bg-slate-950 border border-white/10 flex items-center gap-1">
              <motion.button
                type="button"
                whileHover={{ scale: 1.01 }}
                whileTap={{ scale: 0.96 }}
                onClick={() => onNavigate('login')}
                className="flex-1 py-2.5 rounded-xl text-slate-400 hover:text-white hover:bg-white/5 font-bold text-xs flex items-center justify-center gap-1.5 transition-all duration-200 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{isFa ? 'ورود به حساب' : 'Log In'}</span>
              </motion.button>
              <motion.button
                type="button"
                whileTap={{ scale: 0.97 }}
                className="flex-1 py-2.5 rounded-xl bg-blue-600 text-white font-bold text-xs shadow-md shadow-blue-600/30 flex items-center justify-center gap-1.5 transition-all duration-200"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{isFa ? 'ثبت‌نام جدید' : 'Sign Up'}</span>
              </motion.button>
            </div>

            {/* Error / Success Alerts */}
            <AnimatePresence mode="wait">
              {errorMessage && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="p-4 rounded-2xl bg-rose-950/75 border border-rose-500/40 text-rose-200 text-xs space-y-2"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                    <div className="flex-1 leading-relaxed">{errorMessage}</div>
                  </div>
                  <div className="pt-2 border-t border-rose-500/20 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[11px] text-rose-300">
                      {isExistingEmailError
                        ? isFa
                          ? 'قبلاً با این ایمیل حساب ساخته‌اید؟'
                          : 'Already registered with this email?'
                        : isFa
                          ? 'کد معتبر ندارید یا مشکلی پیش آمده؟'
                          : 'Need an active sponsor code or support?'}
                    </span>
                    <div className="flex items-center gap-2">
                      {isExistingEmailError && (
                        <button
                          type="button"
                          onClick={() => onNavigate('login')}
                          className="px-2.5 py-1 rounded-lg bg-blue-600/30 hover:bg-blue-600/45 text-blue-100 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>{isFa ? 'ورود به حساب' : 'Log In'}</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={handleOpenTicketModal}
                        className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 text-[11px] font-bold transition flex items-center gap-1 cursor-pointer"
                      >
                        <LifeBuoy className="w-3.5 h-3.5" />
                        <span>{isFa ? 'ثبت تیکت پشتیبانی' : 'Support Ticket'}</span>
                      </button>
                    </div>
                  </div>
                </motion.div>
              )}

              {successMessage && (
                <motion.div
                  initial={{ opacity: 0, y: -6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -6 }}
                  className="p-3.5 rounded-2xl bg-emerald-950/75 border border-emerald-500/40 text-emerald-200 text-xs flex items-center gap-2.5"
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <span>{successMessage}</span>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Registration Form */}
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                  <Mail className="w-3.5 h-3.5 text-blue-400" />
                  <span>{isFa ? 'آدرس ایمیل:' : 'Email Address:'}</span>
                </label>
                <input
                  type="email"
                  maxLength={254}
                  autoComplete="email"
                  inputMode="email"
                  spellCheck={false}
                  autoCapitalize="none"
                  dir="ltr"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="user@example.com"
                  required
                  className="w-full px-4 py-3 rounded-xl bg-slate-950 border border-white/15 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-blue-500 transition"
                />
                {email.trim().toLowerCase().endsWith('.co') && (
                  <p className="text-[10px] text-amber-300 leading-relaxed">
                    {isFa
                      ? 'آیا منظور شما دامنه .com است؟ اگر بله، حرف m را کامل وارد کنید.'
                      : 'Did you mean .com? If so, make sure the final "m" is included.'}
                  </p>
                )}
              </div>

              {/* Username */}
              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-blue-400" />
                    <span>{isFa ? 'نام کاربری:' : 'Username:'}</span>
                  </label>
                  <span className="text-[10px] text-slate-400 font-medium">
                    {isFa ? '۳ تا ۳۰ کاراکتر' : '3-30 characters'}
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={isFa ? 'مثال: ali_trader' : 'e.g. ali_trader'}
                    required
                    className={`w-full px-4 py-3 rounded-xl bg-slate-950 border text-white text-xs sm:text-sm font-mono focus:outline-none transition ${
                      usernameValidation.state === 'available'
                        ? 'border-emerald-500/60 focus:border-emerald-500'
                        : usernameValidation.state === 'invalid' || usernameValidation.state === 'taken'
                          ? 'border-rose-500/50 focus:border-rose-500'
                          : 'border-white/15 focus:border-blue-500'
                    }`}
                    dir="ltr"
                  />
                  {usernameValidation.state !== 'empty' && (
                    <div className="absolute right-3 top-1/2 -translate-y-1/2">
                      {usernameValidation.state === 'available' ? (
                        <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                      ) : (
                        <AlertTriangle className="w-5 h-5 text-rose-400" />
                      )}
                    </div>
                  )}
                </div>
                {usernameValidation.message && (
                  <div
                    className={`text-[11px] font-mono ${
                      usernameValidation.state === 'available' ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {usernameValidation.message}
                  </div>
                )}
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between items-center">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-blue-400" />
                    <span>{isFa ? 'کلمه عبور:' : 'Password:'}</span>
                  </label>
                  <span className="text-[10px] text-slate-400 font-medium">
                    {isFa ? 'حداقل ۸ کاراکتر و علائم' : 'Min 8 chars, symbols & digits'}
                  </span>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    onFocus={() => setIsPasswordFocused(true)}
                    placeholder="••••••••"
                    required
                    className="w-full pl-4 pr-10 py-3 rounded-xl bg-slate-950 border border-white/15 text-white text-xs sm:text-sm font-mono focus:outline-none focus:border-blue-500 transition"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 left-auto z-10 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <AnimatePresence>
                  {(isPasswordFocused || password.length > 0) && (
                    <motion.div
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="overflow-hidden"
                    >
                      <div className="p-3.5 rounded-2xl bg-slate-950 border border-white/10 space-y-2.5 mt-2">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[10px] items-center">
                            <span className="text-slate-400">{isFa ? 'سطح امنیت رمز عبور:' : 'Password Strength:'}</span>
                            <span
                              className={`font-bold ${
                                metCriteriaCount === 0
                                  ? 'text-rose-400'
                                  : metCriteriaCount === 1
                                    ? 'text-orange-400'
                                    : metCriteriaCount === 2
                                      ? 'text-amber-400'
                                      : metCriteriaCount === 3
                                        ? 'text-lime-400'
                                        : 'text-emerald-400'
                              }`}
                            >
                              {metCriteriaCount === 0
                                ? isFa ? 'خیلی ضعیف' : 'Very Weak'
                                : metCriteriaCount === 1
                                  ? isFa ? 'ضعیف' : 'Weak'
                                  : metCriteriaCount === 2
                                    ? isFa ? 'متوسط' : 'Moderate'
                                    : metCriteriaCount === 3
                                      ? isFa ? 'خوب و امن' : 'Strong'
                                      : isFa ? 'بسیار امن' : 'Very Strong'}
                            </span>
                          </div>
                          <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full transition-all duration-300 rounded-full ${
                                metCriteriaCount === 0
                                  ? 'bg-rose-500 w-[10%]'
                                  : metCriteriaCount === 1
                                    ? 'bg-orange-500 w-[25%]'
                                    : metCriteriaCount === 2
                                      ? 'bg-amber-500 w-[50%]'
                                      : metCriteriaCount === 3
                                        ? 'bg-lime-500 w-[75%]'
                                        : 'bg-emerald-500 w-[100%]'
                              }`}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 text-[10px] pt-1 border-t border-white/5">
                          <div className={`flex items-center gap-1.5 ${hasMinLength ? 'text-emerald-400' : 'text-slate-500'}`}>
                            <span>{hasMinLength ? '●' : '○'}</span>
                            <span>{isFa ? 'حداقل ۸ کاراکتر' : '8+ characters'}</span>
                          </div>
                          <div className={`flex items-center gap-1.5 ${hasNumber ? 'text-emerald-400' : 'text-slate-500'}`}>
                            <span>{hasNumber ? '●' : '○'}</span>
                            <span>{isFa ? 'اعداد (0-9)' : 'Digits (0-9)'}</span>
                          </div>
                          <div className={`flex items-center gap-1.5 ${hasSymbol ? 'text-emerald-400' : 'text-slate-500'}`}>
                            <span>{hasSymbol ? '●' : '○'}</span>
                            <span>{isFa ? 'نماد (!@#$%)' : 'Symbols (!@#$%)'}</span>
                          </div>
                          <div className={`flex items-center gap-1.5 ${hasUppercase ? 'text-emerald-400' : 'text-slate-500'}`}>
                            <span>{hasUppercase ? '●' : '○'}</span>
                            <span>{isFa ? 'حرف بزرگ (A-Z)' : 'Uppercase (A-Z)'}</span>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>

              {/* Sponsor Code */}
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                    <UserPlus className="w-3.5 h-3.5 text-blue-400" />
                    <span>{isFa ? 'کد معرف (Sponsor Code):' : 'Sponsor Referral Code:'}</span>
                  </label>
                  {prefilledFromLink && (
                    <span className="text-[10px] font-bold text-emerald-400">
                      {isFa ? 'از لینک دعوت' : 'From invite link'}
                    </span>
                  )}
                </div>
                {prefilledFromLink && (
                  <p className="text-[11px] text-emerald-400/90 leading-relaxed">
                    {isFa
                      ? 'کد معرف از لینک دعوت به‌صورت خودکار وارد شد. اگر از قبل حساب دارید، می‌توانید وارد شوید.'
                      : 'Your referral code was filled automatically from the invite link. If you already have an account, simply log in.'}
                  </p>
                )}

                <div className="relative">
                  <input
                    type="text"
                    value={sponsorCode}
                    onChange={(e) => setSponsorCode(e.target.value)}
                    placeholder={isFa ? 'کد معرف حامی خود را وارد کنید' : 'Enter your sponsor referral code'}
                    required
                    className={`w-full px-4 py-3 rounded-xl bg-slate-950 border text-white text-sm font-mono focus:outline-none transition ${
                      sponsorValidation?.valid
                        ? 'border-emerald-500/60 focus:border-emerald-500'
                        : sponsorInvalid
                          ? 'border-rose-500/50 focus:border-rose-500'
                          : 'border-white/15 focus:border-blue-500'
                    }`}
                    dir="ltr"
                  />
                  <div className="absolute right-3 top-1/2 -translate-y-1/2">
                    {sponsorValidation?.valid ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                    ) : sponsorInvalid ? (
                      <AlertTriangle className="w-5 h-5 text-rose-400" />
                    ) : null}
                  </div>
                </div>

                {sponsorValidation?.valid ? (
                  <div className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/25 text-xs space-y-1">
                    <div className="flex items-center justify-between font-bold text-emerald-300">
                      <span>
                        {isFa
                          ? `معرف: ${sponsorValidation.name} (${sponsorValidation.userLevel})`
                          : `Verified Sponsor: ${sponsorValidation.name} (${sponsorValidation.userLevel})`}
                      </span>
                      <span className="text-[10px] font-mono text-emerald-400">
                        {isFa ? 'تأیید شد' : 'VERIFIED'}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                      <span>
                        {isFa ? 'جایگاه سراسری شما در سیستم هیبرید:' : 'Your Global Position in the Hybrid System:'}{' '}
                        <strong className="text-white font-mono">{sponsorValidation.inheritedLayer?.networkLevel}</strong> (
                        {sponsorValidation.inheritedLayer?.rankName})
                      </span>
                    </div>
                  </div>
                ) : sponsorInvalid ? (
                  <div className="text-xs text-rose-400 font-mono">
                    {isFa ? 'کد معرف نامعتبر است یا در پایگاه داده یافت نشد' : 'Referral code is invalid or not registered'}
                  </div>
                ) : (
                  <div className="text-[11px] text-slate-400 font-mono">
                    {isFa ? 'کد معرف واقعی حامی خود را وارد نمایید.' : 'Enter the real referral code of your sponsor.'}
                  </div>
                )}
              </div>

              {/* Isolated Test / Dev Mode Starter Balance Block */}
              {PLATFORM_MODE_CONFIG.ENABLE_SIGNUP_TEST_MODE && (
                <div className="p-3.5 rounded-2xl bg-slate-950/85 border border-amber-500/25 space-y-3">
                  <label className="flex items-start gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isTestMode}
                      onChange={(e) => setIsTestMode(e.target.checked)}
                      className="mt-0.5 rounded bg-slate-900 border-amber-500/40 text-amber-500 focus:ring-0 cursor-pointer"
                    />
                    <div className="space-y-0.5 text-xs">
                      <div className="font-bold text-amber-300 flex items-center gap-1.5">
                        <FlaskConical className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {isFa
                            ? 'حالت تست / توسعه (Dev Mode با موجودی اولیه)'
                            : 'Test / Dev Mode (Starter Balance)'}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-400 leading-relaxed">
                        {isFa
                          ? 'در صورت فعال‌سازی، حساب با موجودی تستی دلخواه ساخته می‌شود. در صورت عدم انتخاب، حساب به صورت واقعی به Callex متصل خواهد شد.'
                          : 'When checked, create account with custom starter test balance. Leave unchecked for Live Callex balance.'}
                      </p>
                    </div>
                  </label>

                  {isTestMode && (
                    <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/10">
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-1">
                          {isFa ? 'واریز اولیه تست (USDT):' : 'Starter Deposit (USDT):'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={testDepositUsdt}
                          onChange={(e) => setTestDepositUsdt(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-amber-500/30 text-white text-xs font-mono focus:outline-none focus:border-amber-400"
                          dir="ltr"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-400 block mb-1">
                          {isFa ? 'سود کپی‌ترید تست (USDT):' : 'Starter Copy Profit (USDT):'}
                        </label>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          value={testProfitUsdt}
                          onChange={(e) => setTestProfitUsdt(e.target.value)}
                          className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-amber-500/30 text-white text-xs font-mono focus:outline-none focus:border-amber-400"
                          dir="ltr"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={isSendingProgress}
                className="group relative w-full py-3.5 rounded-xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white font-bold text-xs sm:text-sm shadow-xl shadow-blue-600/25 transition flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 overflow-hidden mt-2"
              >
                <div className="absolute inset-0 bg-gradient-to-r from-transparent via-white/20 to-transparent -translate-x-full group-hover:translate-x-full transition-transform duration-700" />
                {isSendingProgress ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin relative z-10" />
                    <span className="relative z-10">{sendingStatusText || (isFa ? 'در حال ارسال کد تأیید...' : 'Sending verification OTP...')}</span>
                  </>
                ) : (
                  <>
                    <span className="relative z-10">{isFa ? 'ثبت‌نام و دریافت کد تأیید ایمیل' : 'Sign Up & Request Email OTP'}</span>
                    {isFa ? <ArrowLeft className="w-4 h-4 relative z-10" /> : <ArrowRight className="w-4 h-4 relative z-10" />}
                  </>
                )}
              </button>
            </form>

            <div className="pt-4 border-t border-white/10 text-center text-xs space-y-1.5">
              <div className="text-slate-400">
                {isFa ? 'قبلاً ثبت‌نام کرده‌اید؟' : 'Already have an account?'}{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('login')}
                  className="text-blue-400 hover:underline font-bold cursor-pointer"
                >
                  {isFa ? 'ورود به حساب کاربری' : 'Log In Here'}
                </button>
              </div>
              <div className="text-[11px] text-slate-500">
                {isFa
                  ? 'با ثبت‌نام در آکادمی تیجکس، قوانین و شرایط فعالیت در شبکه ۲۰ سطحی را می‌پذیرید.'
                  : 'By registering with Tgex Academy, you agree to our academy and 20-tier network terms.'}
              </div>
            </div>
          </div>
        </motion.div>
      </div>

      {/* Support Ticket Modal */}
      <AnimatePresence>
        {isTicketModalOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm"
            dir={dir}
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 12 }}
              className="w-full max-w-lg rounded-3xl bg-slate-900 border border-white/15 p-6 shadow-2xl space-y-4"
            >
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h3 className="text-base font-bold text-white flex items-center gap-2">
                  <LifeBuoy className="w-5 h-5 text-rose-400" />
                  <span>{isFa ? 'ثبت تیکت پشتیبانی کد معرف' : 'Referral Code Support Ticket'}</span>
                </h3>
                <button onClick={() => setIsTicketModalOpen(false)} className="text-slate-400 hover:text-white cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>

              {ticketSubmittedId ? (
                <div className="p-5 rounded-2xl bg-emerald-950/60 border border-emerald-500/40 text-emerald-200 text-xs space-y-3 text-center">
                  <CheckCircle2 className="w-10 h-10 text-emerald-400 mx-auto" />
                  <div className="font-bold text-sm">{isFa ? 'تیکت شما با موفقیت ثبت شد!' : 'Support Ticket Submitted!'}</div>
                  <div className="text-[11px] font-mono text-emerald-300">
                    {isFa ? `کد پیگیری: ${ticketSubmittedId}` : `Tracking ID: ${ticketSubmittedId}`}
                  </div>
                  <p className="text-slate-300">
                    {isFa
                      ? 'تیم پشتیبانی آکادمی تیجکس به زودی کدهای معرف و جایگاه فعال را به ایمیل شما ارسال خواهد نمود.'
                      : 'The Tgex Academy support desk will promptly email you active sponsor codes and guidance.'}
                  </p>
                  <button
                    type="button"
                    onClick={() => setIsTicketModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-emerald-600 text-white font-bold text-xs cursor-pointer"
                  >
                    {isFa ? 'بازگشت به فرم ثبت‌نام' : 'Return to Registration'}
                  </button>
                </div>
              ) : (
                <form onSubmit={handleSubmitTicket} className="space-y-3 text-xs">
                  <div>
                    <label className="font-bold text-slate-300">{isFa ? 'نام و نام خانوادگی:' : 'Full Name:'}</label>
                    <input
                      type="text"
                      value={ticketName}
                      onChange={(e) => setTicketName(e.target.value)}
                      required
                      className="w-full mt-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300">{isFa ? 'آدرس ایمیل:' : 'Email Address:'}</label>
                    <input
                      type="email"
                      maxLength={254}
                      autoComplete="email"
                      inputMode="email"
                      spellCheck={false}
                      autoCapitalize="none"
                      dir="ltr"
                      value={ticketEmail}
                      onChange={(e) => setTicketEmail(e.target.value)}
                      required
                      className="w-full mt-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300">{isFa ? 'موضوع تیکت:' : 'Subject:'}</label>
                    <input
                      type="text"
                      value={ticketSubject}
                      onChange={(e) => setTicketSubject(e.target.value)}
                      required
                      className="w-full mt-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-white"
                    />
                  </div>
                  <div>
                    <label className="font-bold text-slate-300">{isFa ? 'متن پیام:' : 'Message:'}</label>
                    <textarea
                      rows={3}
                      value={ticketMessage}
                      onChange={(e) => setTicketMessage(e.target.value)}
                      required
                      className="w-full mt-1 px-3 py-2.5 rounded-xl bg-slate-950 border border-white/15 text-white resize-none"
                    />
                  </div>
                  <div className="pt-2 flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setIsTicketModalOpen(false)}
                      className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 font-bold cursor-pointer"
                    >
                      {isFa ? 'انصراف' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold cursor-pointer"
                    >
                      {isFa ? 'ارسال تیکت به پشتیبانی' : 'Submit Ticket'}
                    </button>
                  </div>
                </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};
