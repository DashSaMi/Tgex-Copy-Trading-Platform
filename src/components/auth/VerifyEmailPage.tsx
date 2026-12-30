import React, { useState, useEffect, useRef } from 'react';
import { PageId, AuthStateType, User } from '../../types';
import { authService } from '../../services/authService';
import { useLanguage } from '../../context/LanguageContext';
import { 
  MailCheck, 
  ArrowLeft, 
  RefreshCw, 
  CheckCircle2, 
  AlertTriangle, 
  Loader2, 
  ShieldCheck, 
  LayoutDashboard
} from 'lucide-react';

interface VerifyEmailPageProps {
  email: string;
  onNavigate: (page: PageId) => void;
  onVerificationComplete: (user: User) => void;
}

export const VerifyEmailPage: React.FC<VerifyEmailPageProps> = ({
  email,
  onNavigate,
  onVerificationComplete
}) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';
  const L = (fa: string, en: string) => (isFa ? fa : en);
  const targetEmail = email || 'trader@tgex.io';
  const [digits, setDigits] = useState(['', '', '', '', '', '']);
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  
  const [countdown, setCountdown] = useState(60);
  const [canResend, setCanResend] = useState(false);
  const [authState, setAuthState] = useState<AuthStateType>('idle');
  const [errorMessage, setErrorMessage] = useState('');
  const [resendSuccessMessage, setResendSuccessMessage] = useState('');

  // Verification & Dashboard Redirection Progress state
  const [isVerifyingProgress, setIsVerifyingProgress] = useState(false);
  const [verifyStep, setVerifyStep] = useState(1);
  const [verifyProgressPercent, setVerifyProgressPercent] = useState(30);
  const [verifyStatusText, setVerifyStatusText] = useState('');

  // Focus first input on mount
  useEffect(() => {
    setTimeout(() => {
      inputRefs.current[0]?.focus();
    }, 150);
  }, []);

  // Countdown timer
  useEffect(() => {
    let timer: any = null;
    if (countdown > 0) {
      timer = setInterval(() => {
        setCountdown(prev => prev - 1);
      }, 1000);
    } else {
      setCanResend(true);
    }
    return () => clearInterval(timer);
  }, [countdown]);

  // Handle single digit input
  const handleDigitChange = (index: number, value: string) => {
    if (value.length > 1) {
      // Handle pasting full string
      const pasteDigits = value.replace(/\D/g, '').slice(0, 6).split('');
      const newDigits = [...digits];
      pasteDigits.forEach((d, i) => {
        if (i < 6) newDigits[i] = d;
      });
      setDigits(newDigits);
      const nextIndex = Math.min(pasteDigits.length, 5);
      inputRefs.current[nextIndex]?.focus();
      
      // Auto-submit if complete 6 digits pasted
      if (pasteDigits.length === 6) {
        executeVerification(pasteDigits.join(''));
      }
      return;
    }

    const clean = value.replace(/\D/g, '');
    const newDigits = [...digits];
    newDigits[index] = clean;
    setDigits(newDigits);

    // Auto-advance to next input
    if (clean && index < 5) {
      inputRefs.current[index + 1]?.focus();
    }

    // Auto trigger verification when 6th digit is typed
    if (clean && index === 5) {
      const full = newDigits.join('');
      if (full.length === 6) {
        setTimeout(() => executeVerification(full), 100);
      }
    }
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && !digits[index] && index > 0) {
      inputRefs.current[index - 1]?.focus();
    }
  };

  // Perform full verification with step-by-step progress animation
  const executeVerification = async (codeToVerify: string) => {
    if (codeToVerify.length !== 6) {
      setErrorMessage(L('لطفاً تمام ۶ رقم کد تأیید را وارد نمایید.', 'Please enter all 6 digits of the verification code.'));
      return;
    }

    setErrorMessage('');
    setResendSuccessMessage('');
    setIsVerifyingProgress(true);
    setVerifyStep(1);
    setVerifyProgressPercent(35);
    setVerifyStatusText(L('در حال اعتبارسنجی کد امنیتی ۶ رقمی...', 'Validating the 6-digit security code...'));

    try {
      // Step 1: Validating OTP token (after 450ms)
      await new Promise(r => setTimeout(r, 450));
      setVerifyStep(2);
      setVerifyProgressPercent(75);
      setVerifyStatusText(L('تأیید هویت و صدور نشست امنیتی کاربری (JWT Session)...', 'Verifying identity and issuing your secure session (JWT)...'));

      const result = await authService.verifyEmail({
        email: targetEmail,
        code: codeToVerify,
        language
      });

      if (!result.success || !result.user) {
        setIsVerifyingProgress(false);
        setErrorMessage(result.message || L('کد وارد شده نادرست است یا منقضی شده است.', 'The code is incorrect or has expired.'));
        return;
      }

      // Step 3: Success and redirect to dashboard (after 500ms)
      await new Promise(r => setTimeout(r, 550));
      setVerifyStep(3);
      setVerifyProgressPercent(100);
      setVerifyStatusText(L('ورود موفقیت‌آمیز! در حال انتقال به داشبورد کاربری...', 'Verified successfully! Redirecting to your dashboard...'));

      setTimeout(() => {
        setIsVerifyingProgress(false);
        onVerificationComplete(result.user!);
      }, 700);

    } catch (err) {
      setIsVerifyingProgress(false);
      setErrorMessage(L('خطایی در اعتبارسنجی کد رخ داد. لطفاً مجدداً امتحان فرمایید.', 'An error occurred while verifying the code. Please try again.'));
    }
  };

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    executeVerification(digits.join(''));
  };

  const handleResend = async () => {
    if (!canResend) return;
    setCanResend(false);
    setCountdown(60);
    setErrorMessage('');
    setResendSuccessMessage(L('در حال ارسال مجدد کد...', 'Resending code...'));
    
    try {
      const res = await authService.resendVerificationCode(targetEmail, language);
      if (!res.success) {
        setCanResend(true);
        setResendSuccessMessage('');
        setErrorMessage(res.message || L('ارسال مجدد کد با خطا مواجه شد.', 'Failed to resend the code.'));
        return;
      }
      setResendSuccessMessage(isFa ? res.message : L('کد تأیید مجدداً ارسال شد.', 'Verification code resent successfully.'));
    } catch (err) {
      setCanResend(true);
      setErrorMessage(L('ارسال مجدد کد با خطا مواجه شد.', 'Failed to resend the code.'));
    }
  };

  return (
    <div className="min-h-[85vh] flex items-center justify-center px-4 py-12 relative overflow-hidden text-start" dir={dir}>
      {/* Ambient glows */}
      <div className="absolute top-1/3 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[500px] h-[500px] bg-blue-600/10 rounded-full blur-[140px] pointer-events-none -z-10"></div>
      <div className="absolute top-10 right-10 w-72 h-72 bg-emerald-500/10 rounded-full blur-[100px] pointer-events-none -z-10"></div>

      <div className="w-full max-w-md space-y-6">
        
        {/* Header */}
        <div className="text-center space-y-2">
          <div className="w-14 h-14 rounded-2xl bg-blue-600/10 border border-blue-500/30 flex items-center justify-center text-blue-400 mx-auto mb-2 shadow-lg shadow-blue-500/10">
            <MailCheck className="w-7 h-7 animate-pulse" />
          </div>
          <h1 className="text-2xl font-extrabold text-white">
            {L('تأیید ایمیل و ورود مستقیم', 'Verify Email & Sign In')}
          </h1>
          <p className="text-xs text-slate-400">
            {L('کد تأیید ۶ رقمی امن به آدرس ایمیل زیر ارسال گردید:', 'A secure 6-digit verification code was sent to:')}
          </p>
          <div className="text-xs font-mono font-bold text-blue-400 bg-blue-950/40 border border-blue-500/20 py-1.5 px-3 rounded-xl inline-block" dir="ltr">
            {targetEmail}
          </div>
        </div>

        {/* Workflow Lifecycle Chain */}
        <div className="p-3 rounded-2xl bg-slate-900/80 border border-white/10 text-xs">
          <div className="flex items-center justify-between text-[11px]">
            <span className="text-emerald-400 font-bold flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5" /> {L('۱. ارسال کد', '1. Code Sent')}
            </span>
            <span className="text-slate-600">{dir === 'rtl' ? '←' : '→'}</span>
            <span className="text-blue-400 font-bold flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-blue-400 animate-ping"></span>
              {L('۲. درج کد ۶ رقمی', '2. Enter 6-Digit Code')}
            </span>
            <span className="text-slate-600">{dir === 'rtl' ? '←' : '→'}</span>
            <span className="text-emerald-400 font-bold flex items-center gap-1">
              <LayoutDashboard className="w-3.5 h-3.5" /> {L('۳. ورود به داشبورد', '3. Open Dashboard')}
            </span>
          </div>
        </div>

        {/* Verification Form Card */}
        <div className="p-7 rounded-3xl bg-slate-900/60 border border-white/10 shadow-2xl backdrop-blur-xl space-y-6">
          
          {/* Error Banner */}
          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-950/40 border border-rose-500/40 text-rose-300 text-xs flex items-start gap-2 animate-in fade-in duration-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 flex-shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{errorMessage}</div>
            </div>
          )}

          {/* Resend Success Banner */}
          {resendSuccessMessage && (
            <div className="p-3 rounded-xl bg-blue-950/40 border border-blue-500/40 text-blue-300 text-xs flex items-start gap-2 animate-in fade-in duration-200">
              <CheckCircle2 className="w-4 h-4 text-blue-400 flex-shrink-0 mt-0.5" />
              <div className="flex-1 leading-relaxed">{resendSuccessMessage}</div>
            </div>
          )}

          <form onSubmit={handleVerify} className="space-y-6">
            
            {/* 6-Digit OTP inputs */}
            <div className="space-y-2 text-center">
              <label className="text-xs font-semibold text-slate-300 block">
                {L('کد ۶ رقمی را وارد نمایید', 'Enter the 6-digit code')}
              </label>
              
              <div className="flex justify-center gap-2" dir="ltr">
                {digits.map((digit, idx) => (
                  <input
                    key={idx}
                    ref={(el) => { inputRefs.current[idx] = el; }}
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={digit}
                    onChange={(e) => handleDigitChange(idx, e.target.value)}
                    onKeyDown={(e) => handleKeyDown(idx, e)}
                    className="w-12 h-14 text-center text-xl font-bold text-white bg-slate-950/90 border border-white/15 rounded-xl focus:outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30 transition font-mono shadow-inner"
                  />
                ))}
              </div>
            </div>

            {/* Countdown / Resend Button */}
            <div className="flex items-center justify-between text-xs text-slate-400 pt-2 border-t border-white/5">
              <span>{L('کد را دریافت نکردید؟', "Didn't receive the code?")}</span>
              {canResend ? (
                <button
                  type="button"
                  onClick={handleResend}
                  className="text-blue-400 hover:text-blue-300 font-semibold flex items-center gap-1.5 transition"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{L('ارسال مجدد کد', 'Resend Code')}</span>
                </button>
              ) : (
                <span className="font-mono text-slate-500">
                  {isFa ? `ارسال مجدد تا (${countdown} ثانیه)` : `Resend in ${countdown}s`}
                </span>
              )}
            </div>

            {/* Submit Button */}
            <button
              type="submit"
              disabled={isVerifyingProgress}
              className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-blue-600 via-indigo-600 to-cyan-600 hover:from-blue-500 hover:to-indigo-500 text-white font-bold text-sm shadow-lg shadow-blue-500/25 transition flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
            >
              {isVerifyingProgress ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin text-white" />
                  <span>{L('در حال اعتبارسنجی و ورود به داشبورد...', 'Verifying & signing you in...')}</span>
                </>
              ) : (
                <>
                  <span>{L('تأیید کد و ورود به داشبورد', 'Verify Code & Continue')}</span>
                  {dir === 'rtl' ? <ArrowLeft className="w-4 h-4" /> : <ArrowLeft className="w-4 h-4 rotate-180" />}
                </>
              )}
            </button>

          </form>

          {/* Change email or back to login */}
          <div className="pt-2 text-center text-xs text-slate-500 flex items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="text-slate-300 hover:underline"
            >
              {L('بازگشت به صفحه ورود', 'Back to Sign In')}
            </button>
            <span className="text-slate-700">•</span>
            <button
              type="button"
              onClick={() => onNavigate('login')}
              className="text-blue-400 hover:underline"
            >
              {L('تغییر آدرس ایمیل', 'Change Email Address')}
            </button>
          </div>

        </div>

      </div>

      {/* High-Tech Animated Verification & Redirection Progress Overlay Modal */}
      {isVerifyingProgress && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200" dir={dir}>
          <div className="w-full max-w-md bg-slate-900 border border-emerald-500/40 rounded-3xl p-6 sm:p-7 shadow-2xl shadow-emerald-500/20 text-center space-y-5 relative overflow-hidden">
            
            {/* Top Glow Ambient */}
            <div className="absolute -top-12 left-1/2 -translate-x-1/2 w-48 h-48 bg-emerald-500/20 rounded-full blur-3xl pointer-events-none"></div>

            {/* Glowing Icon */}
            <div className="relative mx-auto w-16 h-16 rounded-2xl bg-gradient-to-tr from-emerald-600 to-cyan-500 flex items-center justify-center text-white shadow-xl shadow-emerald-500/30">
              <ShieldCheck className="w-8 h-8 animate-pulse" />
              <div className="absolute inset-0 rounded-2xl border-2 border-white/30 animate-ping opacity-25"></div>
            </div>

            {/* Title & Target */}
            <div className="space-y-1">
              <h3 className="text-lg font-black text-white">
                {L('تأیید هویت و اتصال به داشبورد', 'Verifying Identity & Connecting to Dashboard')}
              </h3>
              <p className="text-xs text-slate-400">
                {L('ایمیل کاربر:', 'User email:')}{' '}
                <span className="text-emerald-400 font-mono font-bold" dir="ltr">{targetEmail}</span>
              </p>
            </div>

            {/* Progress Bar */}
            <div className="space-y-2">
              <div className="w-full h-2.5 bg-slate-950 rounded-full overflow-hidden border border-white/10 p-0.5">
                <div 
                  className="h-full bg-gradient-to-r from-cyan-500 via-blue-500 to-emerald-400 rounded-full transition-all duration-500 ease-out"
                  style={{ width: `${verifyProgressPercent}%` }}
                ></div>
              </div>
              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>{L('پیشرفت تأیید هویت', 'Verification progress')}</span>
                <span className="text-emerald-400 font-bold">{verifyProgressPercent}%</span>
              </div>
            </div>

            {/* Steps Visual List */}
            <div className={`bg-slate-950/70 border border-white/10 rounded-2xl p-3.5 space-y-2.5 text-xs ${isFa ? 'text-right' : 'text-left'}`}>
              
              {/* Step 1 */}
              <div className={`flex items-center justify-between p-2 rounded-xl transition ${verifyStep >= 1 ? 'bg-emerald-500/10 text-white' : 'text-slate-500'}`}>
                <div className="flex items-center gap-2">
                  {verifyStep > 1 ? (
                    <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-[10px]">✓</div>
                  ) : (
                    <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-[10px] animate-spin">⟳</div>
                  )}
                  <span className="text-[11px] font-medium">{L('۱. بررسی صحت کد امنیتی ۶ رقمی', '1. Validate the 6-digit security code')}</span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">{verifyStep > 1 ? L('تکمیل', 'Done') : L('درحال بررسی', 'Checking')}</span>
              </div>

              {/* Step 2 */}
              <div className={`flex items-center justify-between p-2 rounded-xl transition ${verifyStep >= 2 ? 'bg-emerald-500/10 text-white' : 'text-slate-500'}`}>
                <div className="flex items-center gap-2">
                  {verifyStep > 2 ? (
                    <div className="w-5 h-5 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-bold text-[10px]">✓</div>
                  ) : verifyStep === 2 ? (
                    <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center font-bold text-[10px] animate-spin">⟳</div>
                  ) : (
                    <div className="w-5 h-5 rounded-full bg-slate-800 text-slate-500 flex items-center justify-center font-bold text-[10px]">{isFa ? '۲' : '2'}</div>
                  )}
                  <span className="text-[11px] font-medium">{L('۲. تأیید هویت و ایجاد نشست امن کاربری', '2. Verify identity and create a secure session')}</span>
                </div>
                <span className="text-[10px] font-mono text-slate-400">{verifyStep > 2 ? L('تکمیل', 'Done') : verifyStep === 2 ? L('درحال صدور', 'Issuing') : L('در انتظار', 'Waiting')}</span>
              </div>

              {/* Step 3 */}
              <div className={`flex items-center justify-between p-2 rounded-xl transition ${verifyStep >= 3 ? 'bg-emerald-500/15 text-emerald-300 font-bold' : 'text-slate-500'}`}>
                <div className="flex items-center gap-2">
                  {verifyStep === 3 ? (
                    <CheckCircle2 className="w-5 h-5 text-emerald-400 animate-bounce" />
                  ) : (
                    <div className="w-5 h-5 rounded-full bg-slate-800 text-slate-500 flex items-center justify-center font-bold text-[10px]">{isFa ? '۳' : '3'}</div>
                  )}
                  <span className="text-[11px]">{L('۳. انتقال مستقیم به داشبورد کاربری', '3. Redirect directly to your dashboard')}</span>
                </div>
                <span className="text-[10px] font-mono">{verifyStep === 3 ? L('انتقال...', 'Redirecting...') : L('در انتظار', 'Waiting')}</span>
              </div>

            </div>

            {/* Active Status Badge */}
            <div className="p-2.5 rounded-xl bg-emerald-950/40 border border-emerald-500/20 text-[11px] text-emerald-300 flex items-center justify-center gap-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              <span>{verifyStatusText}</span>
            </div>

          </div>
        </div>
      )}
    </div>
  );
};

