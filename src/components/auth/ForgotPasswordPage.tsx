import React, { useState, useEffect } from 'react';
import { PageId, AuthStateType } from '../../types';
import { authService } from '../../services/authService';
import { emailService, isValidEmailAddress, normalizeEmailAddress } from '../../services/emailService';
import { useLanguage } from '../../context/LanguageContext';
import { 
  KeyRound, 
  Mail, 
  ArrowLeft, 
  CheckCircle2, 
  AlertTriangle, 
  Loader2,
  ShieldCheck
} from 'lucide-react';

interface ForgotPasswordPageProps {
  onNavigate: (page: PageId) => void;
  onVerified: (email: string) => void;
}

type ResetStep = 'email' | 'otp';

export const ForgotPasswordPage: React.FC<ForgotPasswordPageProps> = ({
  onNavigate,
  onVerified
}) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';
  const L = (fa: string, en: string) => (isFa ? fa : en);

  const [step, setStep] = useState<ResetStep>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [authState, setAuthState] = useState<AuthStateType>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [resendIn, setResendIn] = useState(0);

  // Resend countdown timer
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(timer);
  }, [resendIn]);

  const dispatchOtp = async () => {
    setErrorMessage('');
    setSuccessMessage('');
    setAuthState('loading');

    try {
      const normalizedEmail = normalizeEmailAddress(email);
      if (!isValidEmailAddress(normalizedEmail)) {
        setAuthState('invalid_credentials');
        setErrorMessage(L('لطفاً یک آدرس ایمیل معتبر وارد نمایید.', 'Please enter a valid email address.'));
        return;
      }

      const result = await authService.forgotPassword({ email: normalizedEmail, language });
      setAuthState(result.state);

      if (result.success) {
        setSuccessMessage(result.message);
        setStep('otp');
        setCode('');
        setResendIn(60);
        // Sending the OTP returns state 'success'; reset to idle so the
        // "verify code" button on the next step is not left disabled.
        setAuthState('idle');
      } else {
        setErrorMessage(result.message);
      }
    } catch (err) {
      setAuthState('server_error');
      setErrorMessage(
        L(
          'ارسال کد بازیابی با خطا مواجه شد. لطفاً بعداً مجدداً امتحان کنید.',
          'Failed to send the reset code. Please try again later.'
        )
      );
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await dispatchOtp();
  };

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    if (!/^\d{6}$/.test(code.trim())) {
      setAuthState('invalid_credentials');
      setErrorMessage(L('کد تأیید باید دقیقاً ۶ رقم باشد.', 'The verification code must be exactly 6 digits.'));
      return;
    }

    setAuthState('loading');
    try {
      const res = await emailService.verifyOtp(email, code.trim(), language);
      if (res.success) {
        setAuthState('success');
        setSuccessMessage(
          L(
            'ایمیل با موفقیت تأیید شد. در حال انتقال به تنظیم کلمه عبور جدید...',
            'Email verified. Redirecting to set your new password...'
          )
        );
        setTimeout(() => onVerified(email.trim().toLowerCase()), 900);
      } else {
        setAuthState('invalid_credentials');
        setErrorMessage(
          res.message ||
            L(
              'کد تأیید وارد شده نادرست یا منقضی شده است.',
              'The verification code is incorrect or has expired.'
            )
        );
      }
    } catch (err) {
      setAuthState('server_error');
      setErrorMessage(
        L(
          'تأیید کد با خطا مواجه شد. لطفاً مجدداً تلاش فرمایید.',
          'Failed to verify the code. Please try again.'
        )
      );
    }
  };

  const promptText = step === 'email'
    ? L(
        'ایمیل متصل به حساب کاربری آکادمی تیجکس (Tgex Academy) خود را وارد کنید تا کد ۶ رقمی بازیابی برایتان ارسال گردد.',
        'Enter the email address linked to your Tgex Academy account and we will send you a 6-digit reset code.'
      )
    : L(
        'کد ۶ رقمی ارسال‌شده به ایمیل خود را وارد نمایید تا امکان تنظیم کلمه عبور جدید فراهم شود.',
        'Enter the 6-digit code sent to your email to continue setting a new password.'
      );

  const handleSubmit = step === 'email' ? handleEmailSubmit : handleVerifySubmit;

  return (
    <div className="min-h-[85vh] flex items-center justify-center px-4 py-12 relative overflow-hidden" dir={dir}>
      {/* Background ambient lighting */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-blue-600/10 rounded-full blur-[140px] pointer-events-none -z-10"></div>

      <div className="w-full max-w-md space-y-6">
        
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-blue-600/10 border border-blue-500/30 flex items-center justify-center text-blue-400 mx-auto mb-2 shadow-lg shadow-blue-500/10">
            {step === 'email' ? <KeyRound className="w-7 h-7" /> : <ShieldCheck className="w-7 h-7" />}
          </div>
          <h1 className="text-2xl font-extrabold text-white">
            {step === 'email' ? L('بازیابی کلمه عبور', 'Reset Password') : L('تأیید کد بازیابی', 'Verify Reset Code')}
          </h1>
          <p className="text-xs text-slate-400 max-w-xs mx-auto leading-relaxed">
            {promptText}
          </p>
        </div>

        {/* Card */}
        <div className="p-7 rounded-3xl bg-slate-900/60 border border-white/10 shadow-2xl backdrop-blur-xl space-y-5">
          
          {/* Error Banner */}
          {errorMessage && (
            <div className="p-3.5 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-start gap-2 animate-in fade-in duration-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{errorMessage}</div>
            </div>
          )}

          {/* Success Banner */}
          {successMessage && (
            <div className="p-3.5 rounded-xl bg-emerald-950/40 border border-emerald-500/40 text-emerald-300 text-xs flex items-start gap-2 animate-in fade-in duration-200">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{successMessage}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            
            {step === 'email' ? (
              <div className="space-y-1.5 text-start">
                <label className="text-xs font-semibold text-slate-300 block">
                  {L('آدرس ایمیل ثبت‌شده', 'Registered Email Address')}
                </label>
                <div className="relative">
                  <input
                    type="email"
                    maxLength={254}
                    autoComplete="email"
                    inputMode="email"
                    spellCheck={false}
                    autoCapitalize="none"
                    dir="ltr"
                    required
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full bg-slate-950/80 border border-white/10 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition pl-10"
                  />
                  <Mail className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
                </div>
                {email.trim().toLowerCase().endsWith('.co') && (
                  <p className="text-[10px] text-amber-300 leading-relaxed pt-1">
                    {L(
                      'آیا منظور شما دامنه .com است؟ اگر بله، حرف m را کامل وارد کنید.',
                      'Did you mean the .com domain? If so, please type the full "m".'
                    )}
                  </p>
                )}
              </div>
            ) : (
              <>
                <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-slate-950/70 border border-white/5 text-[11px]">
                  <span className="text-slate-200 font-semibold dir-ltr" dir="ltr">{email.trim().toLowerCase()}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setStep('email');
                      setCode('');
                      setErrorMessage('');
                      setSuccessMessage('');
                    }}
                    className="text-blue-400 hover:text-blue-300 font-semibold whitespace-nowrap"
                  >
                    {L('تغییر ایمیل', 'Change email')}
                  </button>
                </div>

                <div className="space-y-1.5 text-start">
                  <label className="text-xs font-semibold text-slate-300 block">
                    {L('کد تأیید ۶ رقمی', '6-Digit Verification Code')}
                  </label>
                  <div className="relative">
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      required
                      maxLength={6}
                      placeholder="- - - - - -"
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      dir="ltr"
                      className="w-full bg-slate-950/80 border border-white/10 rounded-xl px-3.5 py-3 text-center text-lg font-black tracking-[0.5em] text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500 transition"
                    />
                  </div>
                </div>

                <div className="flex items-center justify-between text-[11px] text-slate-400">
                  <span>{L('کد را دریافت نکردید؟', "Didn't receive the code?")}</span>
                  <button
                    type="button"
                    disabled={resendIn > 0 || authState === 'loading'}
                    onClick={dispatchOtp}
                    className="text-blue-400 hover:text-blue-300 font-semibold disabled:text-slate-500 disabled:cursor-not-allowed"
                  >
                    {resendIn > 0
                      ? L(`ارسال مجدد در ${resendIn} ثانیه`, `Resend in ${resendIn}s`)
                      : L('ارسال مجدد کد', 'Resend code')}
                  </button>
                </div>
              </>
            )}

            <button
              type="submit"
              disabled={authState === 'loading' || authState === 'success'}
              className="w-full py-3.5 px-4 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs shadow-lg shadow-blue-600/25 transition flex items-center justify-center gap-2 disabled:opacity-50 mt-2"
            >
              {authState === 'loading' ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>
                    {step === 'email'
                      ? L('در حال ارسال کد بازیابی...', 'Sending reset code...')
                      : L('در حال تأیید کد...', 'Verifying code...')}
                  </span>
                </>
              ) : (
                <>
                  <span>
                    {step === 'email'
                      ? L('ارسال کد بازیابی رمز عبور', 'Send Password Reset Code')
                      : L('تأیید کد و ادامه', 'Verify Code & Continue')}
                  </span>
                  <ArrowLeft className="w-4 h-4" />
                </>
              )}
            </button>

          </form>

          {/* Quick Shortcuts */}
          <div className="flex items-center justify-between pt-4 border-t border-white/5 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="text-blue-400 hover:text-blue-300 font-semibold"
            >
              {L('بازگشت به صفحه ورود', 'Back to Sign In')}
            </button>
            {step === 'otp' && (
              <button
                type="button"
                onClick={dispatchOtp}
                disabled={resendIn > 0 || authState === 'loading'}
                className="text-slate-500 hover:text-slate-300 text-[11px] disabled:opacity-50"
              >
                {L('ارسال مجدد کد', 'Resend code')}
              </button>
            )}
          </div>

        </div>

      </div>
    </div>
  );
};
