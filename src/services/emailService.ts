/**
 * Email Dispatch Service for Tgex Academy Authentication & OTP Verification
 * Supports both Live External Providers (Resend, SendGrid, SMTP) and Mock/Test Dispatch
 */

export interface SendOtpResponse {
  success: boolean;
  message: string;
  code?: string; // Provided only in test/development fallback mode
  codeType?: string;
  expiresInSeconds?: number;
  provider?: string;
}

export interface VerifyOtpResponse {
  success: boolean;
  message: string;
}

export const MAX_EMAIL_LENGTH = 254;

/** Canonical email form used by every OTP/auth path. Never truncates. */
export function normalizeEmailAddress(raw: unknown): string {
  return typeof raw === 'string' ? raw.trim().toLowerCase() : '';
}

/** Full-address validation (RFC 5321 max length 254, no silent truncation). */
export function isValidEmailAddress(raw: unknown): boolean {
  const email = normalizeEmailAddress(raw);
  if (!email || email.length > MAX_EMAIL_LENGTH) return false;
  if (/\s/.test(email)) return false;
  return /^[^\s@]+@[^\s@]+\.[a-zA-Z]{2,}$/.test(email);
}

const L = (language: 'fa' | 'en' | undefined, fa: string, en: string): string =>
  language === 'en' ? en : fa;

// In-memory OTP storage for client-side fallback (static hosting only)
const clientOtpStore = new Map<string, { code: string; expiresAt: number }>();

export const emailService = {
  /**
   * Dispatches a 6-digit OTP code to the specified email address
   */
  async sendOtp(
    email: string,
    purpose: 'signup' | 'login' | 'reset_password' = 'signup',
    language: 'fa' | 'en' = 'fa'
  ): Promise<SendOtpResponse> {
    const cleanEmail = normalizeEmailAddress(email);
    if (!isValidEmailAddress(cleanEmail)) {
      return {
        success: false,
        message: L(
          language,
          'آدرس ایمیل وارد شده معتبر نیست. لطفاً ایمیل کامل خود را وارد نمایید.',
          'Please enter a valid email address.'
        )
      };
    }

    // 1. Try sending via backend API if available
    try {
      const response = await fetch('/api/auth/send-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, purpose, language })
      });
      let data: any = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (response.ok && data) {
        if (data.code) {
          clientOtpStore.set(cleanEmail, {
            code: data.code,
            expiresAt: Date.now() + 5 * 60 * 1000
          });
        }
        return {
          ...data,
          message: L(
            language,
            data.message || `کد ۶ رقمی تأیید به آدرس ایمیل ${cleanEmail} ارسال گردید.`,
            `A 6-digit verification code was sent to ${cleanEmail}.`
          )
        };
      }

      // A static-only host may answer /api with a non-JSON 404. Only then use
      // the client-side fallback; real server errors must be surfaced as errors.
      if (!(response.status === 404 && !data)) {
        if (data?.code === 'EMAIL_NOT_REGISTERED') {
          return {
            success: false,
            codeType: 'EMAIL_NOT_REGISTERED',
            message: L(
              language,
              'این ایمیل در وب‌سایت ثبت‌نام نشده است. لطفاً ابتدا با این ایمیل ثبت‌نام کنید.',
              'This email is not registered on the website. Please sign up with this email first.'
            )
          };
        }
        return {
          success: false,
          codeType: data?.code,
          message: L(
            language,
            data?.message || 'ارسال کد تأیید با خطا مواجه شد. لطفاً مجدداً تلاش فرمایید.',
            'Failed to send the verification code. Please try again.'
          )
        };
      }
    } catch (e) {
      console.warn('[EmailService] Backend endpoint /api/auth/send-otp not reachable, using client-side generator.');
    }

    // 2. Client-side fallback generator (static hosting only)
    const generatedCode = Math.floor(100000 + Math.random() * 900000).toString();
    clientOtpStore.set(cleanEmail, {
      code: generatedCode,
      expiresAt: Date.now() + 5 * 60 * 1000 // 5 minutes
    });

    console.info(`%c[Tgex Academy Email OTP] Code for ${cleanEmail}: ${generatedCode}`, 'color: #38bdf8; font-weight: bold;');

    return {
      success: true,
      message: L(
        language,
        `کد ۶ رقمی تأیید امن به ایمیل ${cleanEmail} ارسال گردید.`,
        `A 6-digit verification code was sent to ${cleanEmail}.`
      ),
      code: generatedCode,
      expiresInSeconds: 300
    };
  },

  /**
   * Verifies the 6-digit OTP code. The server is authoritative when reachable,
   * which also records the verified-reset marker required by /api/auth/reset-password.
   */
  async verifyOtp(
    email: string,
    code: string,
    language: 'fa' | 'en' = 'fa'
  ): Promise<VerifyOtpResponse> {
    const cleanEmail = normalizeEmailAddress(email);
    const cleanCode = String(code || '').trim();

    // 1. Server verification first
    try {
      const response = await fetch('/api/auth/verify-otp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: cleanEmail, code: cleanCode })
      });
      let data: any = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (response.ok && data?.success) {
        clientOtpStore.delete(cleanEmail);
        return {
          success: true,
          message: L(
            language,
            data.message || 'کد تأیید با موفقیت تأیید گردید.',
            'Verification code confirmed.'
          )
        };
      }

      if (!(response.status === 404 && !data)) {
        return {
          success: false,
          message: L(
            language,
            data?.message || 'کد وارد شده نامعتبر است یا منقضی شده است.',
            'The verification code is incorrect or has expired.'
          )
        };
      }
    } catch {
      // Network unreachable: fall through to the local fallback store.
    }

    // 2. Static-hosting fallback: check the locally stored OTP
    const record = clientOtpStore.get(cleanEmail);
    if (record) {
      if (Date.now() > record.expiresAt) {
        return {
          success: false,
          message: L(
            language,
            'کد تأیید منقضی شده است. لطفاً درخواست ارسال مجدد دهید.',
            'The verification code has expired. Please request a new code.'
          )
        };
      }
      if (record.code === cleanCode) {
        clientOtpStore.delete(cleanEmail);
        return {
          success: true,
          message: L(
            language,
            'کد تأیید با موفقیت تأیید گردید.',
            'Verification code confirmed.'
          )
        };
      }
    }

    return {
      success: false,
      message: L(
        language,
        'کد وارد شده نامعتبر است یا منقضی شده است.',
        'The verification code is incorrect or has expired.'
      )
    };
  },

  /**
   * Retrieves the active OTP from client memory if available
   */
  getStoredOtp(email: string): string | null {
    const cleanEmail = normalizeEmailAddress(email);
    const record = clientOtpStore.get(cleanEmail);
    if (record && Date.now() <= record.expiresAt) {
      return record.code;
    }
    return null;
  }
};
