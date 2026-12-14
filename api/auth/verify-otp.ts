import crypto from 'crypto';

// In-memory OTP cache (best-effort, scoped to a warm serverless instance).
const otpCache = new Map<string, { code: string; expiresAt: number }>();

const OTP_COOKIE = 'tgex_otp';

function otpSecret(): string {
  return process.env.OTP_SECRET || process.env.ADMIN_SESSION_SECRET || 'tgex-otp-fallback-secret';
}

function hashOtp(email: string, code: string): string {
  return crypto.createHash('sha256').update(`${email}|${code}|${otpSecret()}`).digest('hex');
}

function readOtpCookie(req: any): string {
  const fromVercel = req.cookies?.[OTP_COOKIE];
  if (typeof fromVercel === 'string' && fromVercel) return fromVercel;

  const header = req.headers?.cookie;
  if (typeof header !== 'string') return '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === OTP_COOKIE) return rest.join('=');
  }
  return '';
}

/** Validates the stateless signed OTP cookie written by /api/auth/send-otp. */
function verifyOtpCookie(raw: string, email: string, code: string): boolean {
  if (!raw) return false;
  try {
    const [payload, sig] = raw.split('.');
    if (!payload || !sig) return false;

    const expectedSig = crypto.createHmac('sha256', otpSecret()).update(payload).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return false;
    }

    const parsed = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!parsed?.email || !parsed?.codeHash || !parsed?.exp) return false;
    if (Date.now() > Number(parsed.exp)) return false;
    if (String(parsed.email).toLowerCase() !== email) return false;

    const attempt = Buffer.from(hashOtp(email, code), 'hex');
    const expected = Buffer.from(String(parsed.codeHash), 'hex');
    return attempt.length === expected.length && crypto.timingSafeEqual(attempt, expected);
  } catch {
    return false;
  }
}

export default function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const { email, code } = req.body || {};
  if (!email || !code) {
    return res.status(400).json({ success: false, message: 'ایمیل و کد الزامی هستند.' });
  }

  const cleanEmail = String(email).trim().toLowerCase();
  const cleanCode = String(code).trim();

  // 1. Stateless cookie (works across serverless instances / cold starts).
  if (verifyOtpCookie(readOtpCookie(req), cleanEmail, cleanCode)) {
    res.setHeader('Set-Cookie', `${OTP_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`);
    return res.json({ success: true, message: 'ایمیل با موفقیت تأیید گردید.' });
  }

  // 2. Same-instance cache (local Express dev server).
  const cached = otpCache.get(cleanEmail);
  if (cached) {
    if (Date.now() > cached.expiresAt) {
      otpCache.delete(cleanEmail);
      return res.status(400).json({ success: false, message: 'کد تأیید منقضی شده است.' });
    }
    if (cached.code !== cleanCode) {
      return res.status(400).json({ success: false, message: 'کد تأیید وارد شده نادرست است.' });
    }
    otpCache.delete(cleanEmail);
    return res.json({ success: true, message: 'ایمیل با موفقیت تأیید گردید.' });
  }

  return res.status(400).json({ success: false, message: 'کد منقضی شده یا درخواستی ثبت نشده است.' });
}
