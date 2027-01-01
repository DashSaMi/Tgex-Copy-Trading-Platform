import 'dotenv/config';
import express from 'express';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import dotenv from 'dotenv';
import nodemailer from 'nodemailer';
import crypto from 'crypto';
import { isValidEmailAddress, normalizeEmailAddress } from './src/services/emailService';
import compression from 'compression';
import { initDatabase } from './server/db/database';
import { resolveMysqlConfigFromEnv } from './server/db/mysqlDriver';
import { createDbRouter } from './server/db/router';
import {
  getRankApprovalRecords,
  recordRankApproval,
  applyCallexSummary,
  applyCallexLiveSnapshot,
  recalculateAllNetworkEarnings,
  verifyAdminAccountPassword,
  listAdminAccounts,
  updateUserByAdmin,
  touchUserLastLogin,
  getBlogEngagementStats,
  recordBlogView,
  toggleBlogLike,
  getAdBoard,
  putAdBoard
} from './server/db/repository';
import { getDb, migrateLegacyCredentials } from './server/db/database';
import {
  getAllDocuments,
  getAllRankOverrides,
  getUserById,
  getUserByUsername,
  listEducationContent,
  getEducationContent,
  listEducationForRank,
  upsertEducationContent,
  deleteEducationContent,
  GLOBAL_RANK_ID,
  verifyUserPassword,
  createAuthSession,
  deleteAuthSession,
  getAuthSession,
  getUserByEmail,
  upsertUser,
  setUserCredential
} from './server/db/repository';
import { RANK_TIER_ORDER, resolveRankTier } from './src/services/db/commissionEngine';
import {
  DEFAULT_PUBLIC_PAGES,
  DEFAULT_BLOG_SEO_PAGES,
  DEFAULT_NON_INDEX_PAGES,
  collectRobotsDisallowPaths,
  generateLocalizedSitemapXml,
  type RobotsConfig,
  type SeoPageEntry
} from './src/services/seoCore';
import type { EducationContentRow } from './server/db/types';

// Load environment variables.
// `override: false` (the default) means real host environment variables always
// win and a local `.env` file only fills in the gaps. Local dev uses `.env`;
// production hosting (e.g. Hostinger) sets the same keys as real env vars and
// needs no `.env` file at all.
dotenv.config({ override: false });

// Define __dirname for CJS/ESM compatibility when bundled
const __dirname = path.resolve();

// Create reusable nodemailer transporter for Gmail when configured via environment variables
const smtpUser = (process.env.SMTP_USER || '').trim();
const smtpPass = (process.env.SMTP_PASS || '').replace(/\s+/g, '');
const mailTransporter = smtpUser && smtpPass
  ? nodemailer.createTransport({
      service: 'gmail',
      auth: {
        user: smtpUser,
        pass: smtpPass
      }
    })
  : null;

const PRECOMPRESSED_TYPES: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
};

function countPrecompressedAssets(): number {
  const assetsDir = path.join(process.cwd(), 'dist', 'assets');
  if (!fs.existsSync(assetsDir)) return 0;
  let count = 0;
  const stack = [assetsDir];
  while (stack.length) {
    const dir = stack.pop() as string;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) stack.push(full);
      else if (entry.name.endsWith('.br')) count += 1;
    }
  }
  return count;
}

function precompressedStatic(distPath: string) {
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    if (!req.path.startsWith('/assets/')) return next();
    if (req.path.includes('..')) return next();

    const filePath = path.normalize(path.join(distPath, req.path));
    const root = path.normalize(distPath + path.sep);
    if (!filePath.startsWith(root)) return next();

    const accept = String(req.headers['accept-encoding'] || '');
    let encodedPath = '';
    let encoding = '';
    if (/\bbr\b/.test(accept) && fs.existsSync(`${filePath}.br`)) {
      encodedPath = `${filePath}.br`;
      encoding = 'br';
    } else if (/\bgzip\b/.test(accept) && fs.existsSync(`${filePath}.gz`)) {
      encodedPath = `${filePath}.gz`;
      encoding = 'gzip';
    }
    if (!encodedPath) return next();

    const type = PRECOMPRESSED_TYPES[path.extname(filePath)] || 'application/octet-stream';
    res.setHeader('Content-Type', type);
    res.setHeader('Content-Encoding', encoding);
    res.setHeader('Vary', 'Accept-Encoding');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    return res.sendFile(encodedPath);
  };
}

// Known SPA routes mirrored from src/App.tsx `resolveRouteFromPathname` and the
// public/non-index paths in serverSeoState. Used to distinguish real client
// routes (serve the SPA shell) from unknown URLs (return a real HTTP 404 so
// crawlers and AI agents never see a soft-404).
const KNOWN_SPA_STATIC_ROUTES = new Set<string>([
  '/',
  '/about',
  '/blog',
  '/copy-trading',
  '/levels',
  '/ranks',
  '/faq',
  '/contact',
  '/support',
  '/support-tickets',
  '/terms',
  '/privacy',
  '/risk',
  '/login',
  '/signup',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/verify-email',
  '/auth-architecture',
  '/affiliate',
  '/education',
  '/web3',
  '/dashboard',
  '/dashboard-network',
  '/dashboard-levels',
  '/dashboard-earnings',
  '/dashboard-withdrawals',
  '/dashboard-rank',
  '/admin',
  '/admin-login',
  '/admin-dashboard',
  '/admin-users',
  '/admin-withdrawals',
  '/admin-network',
  '/admin-levels',
  '/admin-ranks',
  '/admin-commissions',
  '/admin-copy-trading',
  '/admin-api',
  '/admin-cms',
  '/admin-blog',
  '/admin-notifications',
  '/admin-audit-logs',
  '/admin-roles',
  '/admin-admins',
  '/admin-settings',
  '/cwpm0idm203idm0i2c2i0m/admin/tgex/admin-login'
]);

function isKnownSpaRoute(pathname: string): boolean {
  const clean = ('/' + pathname.replace(/^\/+/, '')).replace(/\/+$/, '') || '/';
  if (clean === '/') return true;
  if (KNOWN_SPA_STATIC_ROUTES.has(clean)) return true;
  if (clean.startsWith('/blog/')) return true;
  if (clean.startsWith('/dashboard')) return true;
  if (clean.startsWith('/admin')) return true;
  if (clean.startsWith('/cwpm0idm203idm0i2c2i0m/')) return true;
  return false;
}

const NOT_FOUND_HTML = `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="robots" content="noindex, follow" />
<title>صفحه یافت نشد | آکادمی تیجکس (Tgex Academy)</title>
<style>body{font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:#0b1020;color:#e8ecff;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0}.box{text-align:center;padding:2rem}.code{font-size:4rem;font-weight:700;margin:0}.msg{margin:.5rem 0 1.5rem}a{color:#7cc6ff;text-decoration:none}</style>
</head>
<body>
<div class="box">
<p class="code">۴۰۴</p>
<p class="msg">صفحه مورد نظر یافت نشد.</p>
<a href="/">بازگشت به صفحه اصلی</a>
</div>
</body>
</html>`;

// Version advertised in the MCP Server Card and the machine-readable endpoints.
const SITE_VERSION = '1.0.0';

// Machine-readable Markdown representation of the homepage. Served when an agent
// requests `Accept: text/markdown` or fetches /index.md directly, so the content
// costs far fewer tokens than parsing the HTML SPA shell.
function renderHomepageMarkdown(base: string): string {
  return `# آکادمی تیجکس (Tgex Academy) — اکوسیستم آموزش، فناوری مالی و Web3

> Tgex Academy (آکادمی تیجکس) is an ecosystem for rank-based education,
> non-custodial copy trading with Callex account sync, market analysis, and an
> integrated user dashboard. It explains the transparent 20-layer commission
> ("کمیسیون ۲۰ لایه") paid on realized profit, connects members to non-custodial
> copy trading through read-only (no-withdrawal) exchange API keys, and publishes
> a transparent roadmap for Web3 and artificial intelligence.

## Key facts
- Brand: آکادمی تیجکس (Tgex Academy)
- Live today: Academy library (rank-based videos + PDFs), non-custodial copy trading, Callex account sync, market analysis & news, 20-layer commission tools, user dashboard
- Commission: 20-layer (20-level) network commission — "کمیسیون ۲۰ لایه" — calculated on realized profit of closed trades, not on deposits
- Custody: Non-custodial — exchange API keys with read and trade permission only, no withdrawal permission
- On the roadmap (not live yet): investment portfolios, trading signals, Web3 ecosystem (staking, NFT, metaverse, blockchain products, on-chain monitoring) and Tgex Academy AI
- Languages: Persian (fa), English (en)
- Canonical domain: ${base}

## Homepage sections (in order)
1. Introduction — Tgex Academy ecosystem overview
2. Academy ("آکادمی") — video/PDF library, learning paths, course areas
3. Financial Products & Services — live services are marked "فعال"; investment portfolios and trading signals are marked "به‌زودی"
4. Web3 Ecosystem — roadmap only; no live Web3 service is offered
5. Tgex Academy AI — in development; conceptual preview only
6. Partnership & Network Growth — brief introduction linking to the affiliate page
7. User Dashboard — schematic preview of real dashboard sections; no real account data
8. Trust & Contact — terms, risk disclosure, security architecture, privacy, support, contact
9. FAQ — 34 questions across 7 categories with an independent multi-open accordion

## Main pages
- [Home](${base}/): Tgex Academy — ecosystem gateway: academy, financial services, Web3 and AI roadmap, dashboard preview, trust and 34-question FAQ
- [Affiliate Market — Copy Trading & 20-Layer Commission](${base}/affiliate): copy trading explained + the 20-layer commission ("کمیسیون ۲۰ لایه"), payout model, calculator and FAQ
- [Education](${base}/education): rank-based video and PDF lessons on copy trading, risk management, technical analysis and market news
- [Blog](${base}/blog): copy-trading tutorials, market analysis and crypto/financial news
- [Levels](${base}/levels): the full 20-layer (A–T) commission structure and payout table
- [Ranks](${base}/ranks): rank requirements and the 3% leadership pool
- [About](${base}/about): about Tgex Academy, its mission and non-custodial security model
- [FAQ](${base}/faq): frequently asked questions about copy trading and the 20-layer commission
- [Terms](${base}/terms): terms of service
- [Privacy](${base}/privacy): privacy policy
- [Risk Disclosure](${base}/risk): trading risk disclosure
- [Contact](${base}/contact): official contact channels and support

## Contact
- Email: info@tgex.online
- Phone: +98 935 165 7685
- Address: Rennweg 35, Nürnberg, DE
- Contact page: ${base}/contact
`;
}

async function startServer() {
  const app = express();
  // Phusion Passenger (Apache/cPanel) passes either a TCP port or a Unix domain
  // socket path via PORT. Coercing it with Number() would turn a socket path into
  // NaN and break binding behind Apache, so the raw value must be preserved.
  const PORT: string | number = process.env.PORT || 3000;

  // Performance, Proxy & Security Hardening
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.set('etag', 'strong');
  // Canonical host: avoid serving the SPA on both www and apex.
  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const host = String(req.headers.host || '').split(',')[0].trim().toLowerCase().replace(/:\d+$/, '');
    if (host === 'www.tgex.online') {
      return res.redirect(301, `https://tgex.online${req.originalUrl || '/'}`);
    }
    next();
  });
  app.use(compression({
    threshold: 1024,
    level: 6,
    filter: (req, res) => {
      if (res.getHeader('Content-Encoding')) return false;
      return compression.filter(req, res);
    }
  }));
  app.use((req, res, next) => {
    const started = process.hrtime.bigint();
    const originalEnd = res.end;
    res.end = function (this: express.Response, ...args: any[]) {
      if (!res.headersSent) {
        const ms = Number(process.hrtime.bigint() - started) / 1e6;
        res.setHeader('Server-Timing', `app;dur=${ms.toFixed(1)}`);
      }
      return originalEnd.apply(this, args as any);
    } as typeof res.end;
    next();
  });
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
    // RFC 8288 Link header so AI agents and crawlers can discover the machine
    // readable descriptions of the site (llms.txt + a Markdown alternate).
    const accept = (req.headers.accept || '').toString();
    if (accept === '' || accept.includes('text/html') || accept.includes('*/*')) {
      res.setHeader(
        'Link',
        '</llms.txt>; rel="describedby"; type="text/plain", </index.md>; rel="alternate"; type="text/markdown"'
      );
    }
    const proto = (req.headers['x-forwarded-proto'] || '').toString().split(',')[0].trim();
    if (req.secure || proto === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Lightweight in-memory rate limiter (per client IP) for the auth endpoints.
  // Protects admin login and OTP issuance from brute-force on a public host.
  const rateBuckets = new Map<string, { count: number; resetAt: number }>();
  const rateLimit = (windowMs: number, max: number) => (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const ip = (req.ip || req.socket.remoteAddress || 'unknown').toString();
    const now = Date.now();
    if (rateBuckets.size > 5000) rateBuckets.clear(); // bound memory on long-running hosts
    const bucket = rateBuckets.get(ip);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(ip, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > max) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({ success: false, message: 'تعداد درخواست‌ها بیش از حد مجاز است. لطفاً چند لحظه بعد تلاش کنید.' });
    }
    return next();
  };

  // Warn loudly when insecure defaults are in use in production.
  if (process.env.NODE_ENV === 'production') {
    if (!process.env.ADMIN_PASSWORD && !process.env.ADMIN_PASSWORD_HASH) {
      console.warn('[security] ADMIN_PASSWORD / ADMIN_PASSWORD_HASH is not set — the built-in default admin login is active. Set it in the hosting environment variables before going live.');
    }
    if (!process.env.ADMIN_SESSION_SECRET) {
      console.warn('[security] ADMIN_SESSION_SECRET is not set — admin sessions will be invalidated on every restart.');
    }
    if (!process.env.EXCHANGE_API_KEY && !process.env.EXCHANGE_API_SECRET) {
      console.warn('[security] EXCHANGE_API_KEY is not set — Callex balance/profit sync is disabled.');
    }
  }

  // Middleware
  // The education upload accepts base64 video/PDF payloads, so it gets its own
  // larger body parser registered BEFORE the global one (body-parser skips a
  // request whose body was already parsed, so the global 6mb limit never wins).
  app.use('/api/admin/education/upload', express.json({ limit: '80mb' }));
  app.use(express.json({ limit: '6mb' }));
  const uploadsSeoDir = path.join(process.cwd(), 'uploads', 'seo');
  fs.mkdirSync(uploadsSeoDir, { recursive: true });
  const uploadsEducationDir = path.join(process.cwd(), 'uploads', 'education');
  const uploadsEducationSubdirs = {
    video: path.join(uploadsEducationDir, 'video'),
    pdf: path.join(uploadsEducationDir, 'pdf'),
    image: path.join(uploadsEducationDir, 'image')
  } as const;
  fs.mkdirSync(uploadsEducationDir, { recursive: true });
  for (const dir of Object.values(uploadsEducationSubdirs)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  app.use('/uploads', express.static(path.join(process.cwd(), 'uploads'), {
    maxAge: '30d',
    index: false
  }));

  // ==========================================
  // SQL / SQLITE RELATIONAL DATABASE (Phase 1)
  // ==========================================
  let databaseReady = false;
  try {
    initDatabase();
    const credentialMigration = migrateLegacyCredentials(getDb());
    if (credentialMigration.migrated > 0) {
      console.log(`[auth] migrated ${credentialMigration.migrated} legacy credential(s) to scrypt; legacy document deleted.`);
    }
    databaseReady = true;
    app.use('/api/db', createDbRouter({
      // Admin Bearer verification for placement overrides / rules / policy.
      // `verifyAdminToken` is declared later in this same scope; the closure is
      // only invoked at request time (after startServer finished booting).
      verifyAdmin: (req) => {
        const verified = verifyAdminRequest(req);
        return verified ? { sub: verified.sub, role: verified.role } : null;
      }
    }));
    const dbUrl = String(process.env.DATABASE_URL || process.env.MYSQL_URL || process.env.DB_URL || '').trim();
    const dbClientName = String(process.env.DB_CLIENT || (dbUrl ? 'mysql' : 'sqlite')).trim().toLowerCase();
    if (dbClientName === 'mysql' || dbClientName === 'mariadb') {
      try {
        const mysqlConfig = resolveMysqlConfigFromEnv();
        console.log('[db] MySQL store ready at', `${mysqlConfig.host}:${mysqlConfig.port}/${mysqlConfig.database}`);
      } catch {
        console.log('[db] MySQL store ready');
      }
    } else {
      console.log('[db] SQLite store ready at', process.env.DB_FILE || 'data/tgex.sqlite');
    }
  } catch (e) {
    console.error('[db] Failed to initialise the SQL store:', e);
  }

  // ==========================================
  // AUTHENTICATION & EMAIL OTP ROUTES
  // ==========================================
  
  // In-memory OTP cache for verification (Key: email, Value: { code, expiresAt, purpose })
  const otpCache = new Map<string, { code: string; expiresAt: number; purpose: 'signup' | 'login' | 'reset_password' }>();
  // Short-lived marker that this email passed OTP verification and may reset its scrypt password.
  const verifiedPasswordResets = new Map<string, number>();

  // Public signup pre-checks (rate-limited, no user data beyond a name/level):
  // email / username availability and sponsor-code resolution straight from SQL.
  app.get('/api/auth/check-signup', rateLimit(60_000, 40), (req, res) => {
    const email = typeof req.query.email === 'string' ? req.query.email.trim().toLowerCase() : '';
    const username = typeof req.query.username === 'string' ? req.query.username.trim() : '';
    const sponsorCode = typeof req.query.sponsorCode === 'string' ? req.query.sponsorCode.trim() : '';
    const out: Record<string, any> = {};

    if (email && email.includes('@')) {
      out.emailRegistered = !!getUserByEmail(email);
    }
    if (username) {
      out.usernameTaken = !!getUserByUsername(username);
    }
    if (sponsorCode) {
      const isAdminReferral = /^(dx-482917|tgex-?root|root|482917)$/i.test(sponsorCode);
      const head = getUserById('DX-482917');
      if (isAdminReferral) {
        out.sponsor = {
          found: true,
          isAdminReferral: true,
          id: 'DX-482917',
          fullName: head?.fullName || 'Tgex Academy Head',
          level: head?.level || 'ریشه سیستم هیبرید (Master Root)',
          rank: head?.rank || '',
          placementStatus: 'ACTIVE',
          globalPosition: head?.globalPosition || 'A',
          placementDepth: head?.placementDepth ?? 0
        };
      } else {
        const sponsor =
          getUserById(sponsorCode) ||
          getUserByUsername(sponsorCode) ||
          (sponsorCode.includes('@') ? getUserByEmail(sponsorCode.toLowerCase()) : null);
        out.sponsor = sponsor
          ? {
              found: sponsor.placementStatus !== 'PENDING_PLACEMENT',
              pendingSponsor: sponsor.placementStatus === 'PENDING_PLACEMENT',
              isAdminReferral: false,
              id: sponsor.id,
              fullName: sponsor.fullName,
              level: sponsor.level || '',
              rank: sponsor.rank || '',
              placementStatus: sponsor.placementStatus,
              globalPosition: sponsor.globalPosition || '',
              placementDepth: sponsor.placementDepth ?? null
            }
          : { found: false };
      }
    }
    return res.json({ success: true, ...out });
  });

  // Send OTP Email Route
  app.post('/api/auth/send-otp', rateLimit(60_000, 10), async (req, res) => {
    const isEnglish = req.body?.language === 'en';
    try {
      const { email, purpose } = req.body || {};
      if (!email || typeof email !== 'string') {
        return res.status(400).json({ success: false, message: isEnglish ? 'Email address is required.' : 'آدرس ایمیل الزامی است.' });
      }

      const cleanEmail = normalizeEmailAddress(email);
      if (!isValidEmailAddress(cleanEmail)) {
        return res.status(400).json({
          success: false,
          message: isEnglish
            ? 'The email address is invalid. Please enter your complete email address.'
            : 'آدرس ایمیل وارد شده معتبر نیست. لطفاً ایمیل کامل خود را وارد نمایید.'
        });
      }
      const otpPurpose: 'signup' | 'login' | 'reset_password' =
        purpose === 'reset_password' ? 'reset_password' : purpose === 'login' ? 'login' : 'signup';
      if (otpPurpose === 'reset_password' && !getUserByEmail(cleanEmail)) {
        return res.status(404).json({
          success: false,
          code: 'EMAIL_NOT_REGISTERED',
          message: isEnglish
            ? 'This email is not registered on the website. Please sign up with this email first.'
            : 'این ایمیل در وب‌سایت ثبت‌نام نشده است. لطفاً ابتدا با این ایمیل ثبت‌نام کنید.'
        });
      }
      // Generate a 6-digit numeric OTP
      const code = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = Date.now() + 5 * 60 * 1000; // 5 minutes expiration

      otpCache.set(cleanEmail, { code, expiresAt, purpose: otpPurpose });

      // Check if external email provider credentials are provided (e.g. Resend, SendGrid, SMTP)
      const resendApiKey = process.env.RESEND_API_KEY;
      const sendgridApiKey = process.env.SENDGRID_API_KEY;
      const emailFrom = process.env.EMAIL_FROM || 'noreply@tgex.io';

      let liveSent = false;
      let sendProvider = 'mock';

      const emailSubject = isEnglish
        ? `🔐 Tgex Academy verification code: ${code}`
        : `🔐 کد تأیید آکادمی تیجکس: ${code}`;
      const emailText = isEnglish
        ? `Your Tgex Academy verification code: ${code} (valid for 5 minutes)`
        : `کد تأیید ورود شما به آکادمی تیجکس (Tgex Academy): ${code} (معتبر تا ۵ دقیقه)`;
      const emailHtml = isEnglish
        ? `
        <div dir="ltr" style="font-family: Tahoma, 'Segoe UI', Arial, sans-serif; padding: 32px 20px; background-color: #0b0f19; color: #f8fafc; max-width: 520px; margin: 0 auto; border-radius: 20px; border: 1px solid #1e293b; text-align: left;">
          <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: linear-gradient(135deg, #2563eb, #4f46e5); padding: 10px 18px; border-radius: 12px; font-weight: 900; font-size: 18px; color: #ffffff; letter-spacing: 1px;">
              Tgex Academy
            </div>
            <h2 style="color: #ffffff; font-size: 20px; margin-top: 18px; margin-bottom: 6px;">Sign-in &amp; Account Verification Code</h2>
            <p style="color: #94a3b8; font-size: 13px; margin: 0;">Enter the code below to complete verification and sign in:</p>
          </div>

          <div style="background-color: #111827; border: 1px solid #2563eb40; border-radius: 16px; padding: 24px; text-align: center; margin: 24px 0;">
            <div style="font-size: 12px; color: #38bdf8; font-weight: bold; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 1px;">One-Time Password (OTP)</div>
            <div style="font-family: 'Courier New', Courier, monospace; font-size: 36px; font-weight: 900; letter-spacing: 10px; color: #38bdf8; text-shadow: 0 0 15px rgba(56,189,248,0.3);">
              ${code}
            </div>
            <div style="color: #64748b; font-size: 12px; margin-top: 10px;">⏰ Code validity: 5 minutes</div>
          </div>

          <div style="background-color: #1e293b50; border-radius: 12px; padding: 14px; margin-bottom: 20px; font-size: 12px; color: #cbd5e1; line-height: 1.6;">
            🔒 <strong>Security note:</strong> Never share this code with anyone. Tgex Academy support will never ask you for your verification code.
          </div>

          <div style="text-align: center; border-top: 1px solid #1e293b; padding-top: 16px; font-size: 11px; color: #64748b;">
            This email was sent to <span style="color: #94a3b8;">${cleanEmail}</span> at your request.<br/>
            © Tgex Academy — Copy Trading Education &amp; Analysis
          </div>
        </div>
      `
        : `
        <div dir="rtl" style="font-family: Tahoma, 'Segoe UI', Arial, sans-serif; padding: 32px 20px; background-color: #0b0f19; color: #f8fafc; max-width: 520px; margin: 0 auto; border-radius: 20px; border: 1px solid #1e293b;">
          <div style="text-align: center; margin-bottom: 24px;">
            <div style="display: inline-block; background: linear-gradient(135deg, #2563eb, #4f46e5); padding: 10px 18px; border-radius: 12px; font-weight: 900; font-size: 18px; color: #ffffff; letter-spacing: 1px;">
              آکادمی تیجکس (Tgex Academy)
            </div>
            <h2 style="color: #ffffff; font-size: 20px; margin-top: 18px; margin-bottom: 6px;">کد تأیید ورود و فعال‌سازی حساب کاربری</h2>
            <p style="color: #94a3b8; font-size: 13px; margin: 0;">جهت تکمیل احراز هویت و ورود مستقیم به داشبورد، کد زیر را وارد نمایید:</p>
          </div>

          <div style="background-color: #111827; border: 1px solid #2563eb40; border-radius: 16px; padding: 24px; text-align: center; margin: 24px 0;">
            <div style="font-size: 12px; color: #38bdf8; font-weight: bold; margin-bottom: 8px; text-transform: uppercase; letter-spacing: 1px;">کد تأیید یک‌بار مصرف (OTP)</div>
            <div style="font-family: 'Courier New', Courier, monospace; font-size: 36px; font-weight: 900; letter-spacing: 10px; color: #38bdf8; text-shadow: 0 0 15px rgba(56,189,248,0.3);">
              ${code}
            </div>
            <div style="color: #64748b; font-size: 12px; margin-top: 10px;">⏰ اعتبار کد: ۵ دقیقه</div>
          </div>

          <div style="background-color: #1e293b50; border-radius: 12px; padding: 14px; margin-bottom: 20px; font-size: 12px; color: #cbd5e1; line-height: 1.6;">
            🔒 <strong>نکته امنیتی:</strong> این کد را در اختیار هیچ فردی قرار ندهید. تیم پشتیبانی آکادمی تیجکس هرگز از شما درخواست کد تأیید نخواهد کرد.
          </div>

          <div style="text-align: center; border-top: 1px solid #1e293b; padding-top: 16px; font-size: 11px; color: #64748b;">
            این ایمیل به درخواست شما برای <span style="color: #94a3b8;">${cleanEmail}</span> ارسال شده است.<br/>
            © آکادمی تیجکس (Tgex Academy) — Copy Trading Education &amp; Analysis
          </div>
        </div>
      `;

      // 1. Try sending via Gmail SMTP (Nodemailer) if configured in environment variables
      if (mailTransporter && smtpUser) {
        try {
          await mailTransporter.sendMail({
            from: `"Tgex Academy Security" <${smtpUser}>`,
            to: cleanEmail,
            subject: emailSubject,
            text: emailText,
            html: emailHtml
          });
          liveSent = true;
          sendProvider = 'gmail-smtp';
          console.log(`[EMAIL DISPATCH] Sent live email via Gmail SMTP (${smtpUser}) to ${cleanEmail}`);
        } catch (smtpErr: any) {
          console.error('[EMAIL DISPATCH ERROR] Gmail SMTP error:', smtpErr?.message || smtpErr);
        }
      }

      // 2. Fallback to Resend if configured
      if (!liveSent && resendApiKey) {
        try {
          const r = await fetch('https://api.resend.com/emails', {
            method: 'POST',
            headers: {
              'Authorization': `Bearer ${resendApiKey}`,
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              from: emailFrom,
              to: [cleanEmail],
              subject: emailSubject,
              text: emailText,
              html: emailHtml
            })
          });

          if (r.ok) {
            liveSent = true;
            sendProvider = 'resend';
            console.log(`[EMAIL DISPATCH] Sent live email via Resend to ${cleanEmail}`);
          }
        } catch (mailErr) {
          console.error('[EMAIL DISPATCH ERROR] Resend error:', mailErr);
        }
      }

      console.log(`\n========================================`);
      console.log(`📩 [Tgex Academy EMAIL OTP DISPATCH]`);
      console.log(`To: ${cleanEmail}`);
      console.log(`OTP Code: ${code}`);
      console.log(`Expires in: 5 minutes`);
      console.log(`Live Mail Status: ${liveSent ? `Live Sent (${sendProvider})` : 'Test/Simulated fallback'}`);
      console.log(`========================================\n`);

      res.json({
        success: true,
        message: isEnglish
          ? (liveSent
              ? `A secure 6-digit verification code was sent to ${cleanEmail}.`
              : `A 6-digit verification code was generated for ${cleanEmail}.`)
          : (liveSent
              ? `کد ۶ رقمی تأیید امن با موفقیت به ایمیل ${cleanEmail} ارسال شد.`
              : `کد ۶ رقمی تأیید به آدرس ایمیل ${cleanEmail} ارسال گردید.`),
        ...(liveSent ? {} : { code }),
        expiresInSeconds: 300,
        provider: sendProvider
      });
    } catch (err: any) {
      console.error('[API SEND OTP ERROR]', err);
      res.status(500).json({
        success: false,
        message: isEnglish ? 'Failed to process the email request.' : 'خطا در پردازش ارسال ایمیل.'
      });
    }
  });

  // Verify OTP Route
  app.post('/api/auth/verify-otp', rateLimit(60_000, 20), (req, res) => {
    const { email, code } = req.body;
    if (!email || !code) {
      return res.status(400).json({ success: false, message: 'ایمیل و کد الزامی هستند.' });
    }

    const cleanEmail = normalizeEmailAddress(email);
    const cleanCode = String(code).trim();

    const cached = otpCache.get(cleanEmail);
    if (!cached) {
      return res.status(400).json({ success: false, message: 'کد منقضی شده یا درخواستی ثبت نشده است.' });
    }

    if (Date.now() > cached.expiresAt) {
      otpCache.delete(cleanEmail);
      return res.status(400).json({ success: false, message: 'کد تأیید منقضی شده است.' });
    }

    if (cached.code !== cleanCode) {
      return res.status(400).json({ success: false, message: 'کد تأیید وارد شده نادرست است.' });
    }

    // Success: only password-reset OTPs unlock the password reset endpoint.
    otpCache.delete(cleanEmail);
    if (cached.purpose === 'reset_password') {
      verifiedPasswordResets.set(cleanEmail, Date.now() + 15 * 60 * 1000);
    }
    res.json({ success: true, message: 'ایمیل با موفقیت تأیید گردید.' });
  });

  // OTP-verified password reset: updates the scrypt credential in
  // `user_credentials` without ever touching the generic documents store.
  app.post('/api/auth/reset-password', rateLimit(60_000, 10), (req, res) => {
    const { email, newPassword } = req.body || {};
    const cleanEmail = normalizeEmailAddress(email);
    if (!isValidEmailAddress(cleanEmail) || typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'A valid email and a password of at least 8 characters are required.' });
    }
    const verifiedUntil = verifiedPasswordResets.get(cleanEmail) || 0;
    if (!verifiedUntil || Date.now() > verifiedUntil) {
      return res.status(403).json({ success: false, code: 'OTP_REQUIRED', message: 'Email OTP verification is required before resetting the password.' });
    }
    const user = getUserByEmail(cleanEmail);
    if (!user) {
      return res.status(404).json({ success: false, message: 'User not found' });
    }
    setUserCredential(user.id, user.email, newPassword, user.role === 'admin' ? 'admin' : 'user');
    verifiedPasswordResets.delete(cleanEmail);
    return res.json({ success: true });
  });

  // ==========================================
  // USER SESSION FOUNDATION (server-issued Bearer tokens)
  // Placement operations require a real server-side identity. A signed-in user
  // exchanges email + password for an opaque session token persisted in the
  // `auth_sessions` table; placement endpoints accept only that token.
  // ==========================================
  app.post('/api/auth/session', rateLimit(60_000, 20), (req, res) => {
    try {
      const { email, password } = req.body || {};
      if (typeof email !== 'string' || typeof password !== 'string' || !email.trim() || !password) {
        return res.status(400).json({ success: false, message: 'ایمیل و کلمه عبور الزامی هستند.' });
      }
      const user = verifyUserPassword(email.trim(), password);
      if (!user) {
        return res.status(401).json({ success: false, message: 'ایمیل یا کلمه عبور نادرست است.' });
      }
      const token = 'us_' + crypto.randomBytes(32).toString('hex');
      const refresh = 'ur_' + crypto.randomBytes(24).toString('hex');
      const session = createAuthSession(token, refresh, user.id, 7 * 24 * 60 * 60 * 1000);
      try { touchUserLastLogin(user.id); } catch { /* non-fatal */ }
      return res.json({
        success: true,
        token,
        refreshToken: refresh,
        expiresAt: session.expires_at,
        user: { id: user.id, email: user.email, role: user.role }
      });
    } catch (e) {
      console.error('[auth/session]', e);
      return res.status(500).json({ success: false, message: 'خطای سرور در ایجاد نشست.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    if (token) deleteAuthSession(token);
    return res.json({ success: true });
  });

  // Server-side registration: creates the user with PENDING_PLACEMENT and zero
  // financial fields, stores a scrypt credential (never in `documents`), and
  // mints a real session token. This replaces the old client-side plaintext
  // credential document write (S-2 / S-4).
  app.post('/api/auth/register', rateLimit(60_000, 20), (req, res) => {
    try {
      const body = req.body || {};
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
      const password = typeof body.password === 'string' ? body.password : '';
      if (!email || !email.includes('@') || password.length < 8) {
        return res.status(400).json({ success: false, message: 'A valid email and a password of at least 8 characters are required.' });
      }
      const id = typeof body.id === 'string' && body.id.trim() ? body.id.trim() : `DX-${Math.floor(100000 + Math.random() * 900000)}`;
      const existing = getUserByEmail(email) || getUserById(id);
      if (existing) {
        return res.status(409).json({ success: false, code: 'EMAIL_EXISTS', message: 'An account with this email already exists.' });
      }
      const sponsorId = typeof body.sponsorId === 'string' ? body.sponsorId.trim() : '';
      // The TGEX Head / apex referral code ("DX-482917", "ROOT", "TGEX-ROOT")
      // places the member directly at Global Position 1 (A) and skips the manual
      // placement step — such a member is ACTIVE, never PENDING_PLACEMENT.
      const HEAD_ADMIN_ID = 'DX-482917';
      const isAdminReferral = /^(dx-482917|tgex-?root|root)$/i.test(sponsorId);
      // Referral integrity: a member still waiting for their own placement seat
      // (PENDING_PLACEMENT) has NO active referral code yet. Registering through
      // their code must fail closed until their sponsor activates them.
      if (sponsorId && !isAdminReferral) {
        const sponsorUser =
          getUserById(sponsorId) ||
          getUserByUsername(sponsorId) ||
          (sponsorId.includes('@') ? getUserByEmail(sponsorId.toLowerCase()) : null);
        if (!sponsorUser) {
          return res.status(400).json({
            success: false,
            code: 'SPONSOR_NOT_FOUND',
            message: 'کد معرف وارد شده معتبر نیست یا در پایگاه داده وجود ندارد.'
          });
        }
        if (sponsorUser.placementStatus === 'PENDING_PLACEMENT') {
          return res.status(400).json({
            success: false,
            code: 'SPONSOR_PENDING',
            message: 'این عضو هنوز جایگاه خود را نگرفته و کد معرفش فعال نیست. لطفاً از یک کد معرف فعال استفاده کنید.'
          });
        }
      }
      let user = upsertUser({
        id,
        email,
        fullName: typeof body.fullName === 'string' ? body.fullName.trim() : email.split('@')[0],
        username: typeof body.username === 'string' && body.username.trim() ? body.username.trim() : `${email.split('@')[0]}_${Math.floor(100 + Math.random() * 900)}`,
        sponsorId,
        sponsorName: typeof body.sponsorName === 'string' ? body.sponsorName.trim() : '',
        placementStatus: isAdminReferral ? 'ACTIVE' : 'PENDING_PLACEMENT',
        placementParentId: isAdminReferral ? HEAD_ADMIN_ID : '',
        placementDepth: isAdminReferral ? 1 : null,
        placementName: isAdminReferral ? 'Tgex Academy Head' : '',
        globalPosition: isAdminReferral ? 'A' : undefined,
        levelNumber: isAdminReferral ? 1 : undefined,
        levelLetter: isAdminReferral ? 'A' : undefined,
        accountStatus: 'active',
        rank: 'استارتر (Starter)'
      } as any, { clientWrite: true, trustedPlacementWrite: isAdminReferral });
      // Newly registered members are active immediately (the generic clientWrite
      // guard defaults account_status to pending for untrusted HTTP upserts).
      if (user.accountStatus !== 'active') {
        user = updateUserByAdmin(user.id, { accountStatus: 'active' }) || user;
      }
      setUserCredential(user.id, user.email, password, 'user');
      const token = 'us_' + crypto.randomBytes(32).toString('hex');
      const refresh = 'ur_' + crypto.randomBytes(24).toString('hex');
      const session = createAuthSession(token, refresh, user.id, 7 * 24 * 60 * 60 * 1000);
      return res.status(201).json({
        success: true,
        token,
        refreshToken: refresh,
        expiresAt: session.expires_at,
        user: { id: user.id, email: user.email, role: user.role }
      });
    } catch (e: any) {
      console.error('[auth/register]', e);
      return res.status(400).json({ success: false, message: String(e?.message || 'Registration failed') });
    }
  });

  // Authenticated password change: stores a scrypt hash in `user_credentials`,
  // never in `documents`. Requires the account's own user session.
  app.post('/api/auth/password', rateLimit(60_000, 20), (req, res) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : '';
    const session = getAuthSession(token);
    if (!session) return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', message: 'A user session is required' });
    const { currentPassword, newPassword } = req.body || {};
    if (typeof newPassword !== 'string' || newPassword.length < 8) {
      return res.status(400).json({ success: false, message: 'newPassword must be at least 8 characters' });
    }
    const user = getUserById(session.user_id);
    if (!user) return res.status(401).json({ success: false, code: 'AUTH_REQUIRED', message: 'A user session is required' });
    if (typeof currentPassword === 'string' && currentPassword.length > 0 && !verifyUserPassword(user.email, currentPassword)) {
      return res.status(403).json({ success: false, code: 'INVALID_PASSWORD', message: 'Current password is incorrect' });
    }
    setUserCredential(user.id, user.email, newPassword, user.role === 'admin' ? 'admin' : 'user');
    return res.json({ success: true });
  });

  // ==========================================
  // ADMIN AUTHENTICATION ROUTES (SERVER-SIDE)
  // ==========================================
  const ADMIN_SESSION_SECRET = process.env.ADMIN_SESSION_SECRET || crypto.randomBytes(32).toString('hex');
  const DEFAULT_ADMIN_EMAIL = 'admin-tgex-secrect12345@gmail.me';
  // Salted scrypt hash for default admin password verification
  const DEFAULT_ADMIN_PASSWORD_HASH = 'c55672687d92aefeca375ad950312c5a:432398ef6f78e2c5c3c5f0def8d00534dbeae4eaea4e6a64796599ef0bf3abfca48e3d3312e21b404fd10fd18892328d83dff6f87ab18a0b9e5d21c849b103d9';

  const verifyScryptPassword = (attempt: string, storedSaltHash: string): boolean => {
    const parts = storedSaltHash.split(':');
    if (parts.length !== 2) return false;
    const [salt, expectedHex] = parts;
    const derived = crypto.scryptSync(attempt, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  };

  const signAdminToken = (payload: { sub: string; role: string; exp: number }): string => {
    const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
    const sig = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(data).digest('base64url');
    return `${data}.${sig}`;
  };

  const revokedAdminTokens = new Set<string>();

  const verifyAdminToken = (token: string): { sub: string; role: string; exp: number } | null => {
    try {
      if (!token || revokedAdminTokens.has(token)) return null;
      const [data, sig] = token.split('.');
      if (!data || !sig) return null;
      const expectedSig = crypto.createHmac('sha256', ADMIN_SESSION_SECRET).update(data).digest('base64url');
      const sigBuf = Buffer.from(sig);
      const expectedBuf = Buffer.from(expectedSig);
      if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
        return null;
      }
      const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
      if (!parsed.exp || Date.now() > parsed.exp) return null;
      return parsed;
    } catch {
      return null;
    }
  };

  const ADMIN_SESSION_COOKIE = 'tgex_admin_session';
  const ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
  const readRequestCookie = (req: express.Request, name: string): string => {
    const raw = req.headers.cookie || '';
    for (const part of raw.split(';')) {
      const idx = part.indexOf('=');
      if (idx < 0) continue;
      if (part.slice(0, idx).trim() === name) {
        try { return decodeURIComponent(part.slice(idx + 1).trim()); } catch { return part.slice(idx + 1).trim(); }
      }
    }
    return '';
  };

  const isSecureRequest = (req: express.Request): boolean => {
    if (req.secure) return true;
    const proto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    return proto === 'https';
  };

  const getAdminRequestTokens = (req: express.Request): string[] => {
    const out: string[] = [];
    const authHeader = req.headers.authorization || '';
    if (authHeader.startsWith('Bearer ')) {
      const bearer = authHeader.slice(7).trim();
      if (bearer) out.push(bearer);
    }
    const cookieToken = readRequestCookie(req, ADMIN_SESSION_COOKIE);
    if (cookieToken && !out.includes(cookieToken)) out.push(cookieToken);
    return out;
  };

  const setAdminSessionCookie = (req: express.Request, res: express.Response, token: string): void => {
    res.cookie(ADMIN_SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'strict',
      secure: isSecureRequest(req),
      path: '/',
      maxAge: ADMIN_SESSION_TTL_MS
    });
  };

  const clearAdminSessionCookie = (req: express.Request, res: express.Response): void => {
    res.clearCookie(ADMIN_SESSION_COOKIE, {
      httpOnly: true,
      sameSite: 'strict',
      secure: isSecureRequest(req),
      path: '/'
    });
  };

  const isAdminPrincipalActive = (verified: { sub: string; role: string; exp: number }): boolean => {
    const expected = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
    if (String(verified.sub || '').trim().toLowerCase() === expected) return true;
    try {
      const account = listAdminAccounts().find(a => a.email.toLowerCase() === String(verified.sub || '').trim().toLowerCase());
      return !!account && account.status === 'active';
    } catch {
      return false;
    }
  };

  const verifyAdminRequest = (req: express.Request): { sub: string; role: string; exp: number; token: string } | null => {
    for (const token of getAdminRequestTokens(req)) {
      const verified = verifyAdminToken(token);
      if (verified && isAdminPrincipalActive(verified)) return { ...verified, token };
    }
    return null;
  };

  const adminProfileFromAccount = (account: any) => ({
    id: account.id,
    email: account.email,
    username: account.username,
    fullName: account.fullName,
    role: account.role,
    roleTitle: account.roleTitle,
    status: account.status,
    lastLogin: account.lastLogin || new Date().toISOString().replace('T', ' ').slice(0, 16),
    createdAt: account.createdAt,
    avatar: account.avatar,
    permissionLevel: account.permissionLevel,
    allowedTabs: account.allowedTabs,
    permissions: account.permissions
  });

  const buildDefaultAdminProfile = (email: string, lastLogin?: string) => ({
    id: 'ADM-001',
    email,
    username: 'tgex_super_admin',
    fullName: 'مدیر ارشد سامانه (Super Admin)',
    role: 'super_admin',
    roleTitle: 'مدیر ارشد پلتفرم',
    status: 'active',
    lastLogin: lastLogin || new Date().toISOString().replace('T', ' ').slice(0, 16),
    createdAt: '2025-01-01',
    avatar: 'SA',
    permissionLevel: 'delete',
    allowedTabs: [
      'dashboard', 'users', 'withdrawals', 'network', 'levels',
      'ranks', 'commissions', 'copy-trading', 'api', 'cms', 'blog',
      'notifications', 'audit-logs', 'admins', 'roles', 'settings',
      'education'
    ],
    permissions: [
      'admin.all', 'users.view', 'users.edit', 'users.suspend', 'users.delete',
      'network.view', 'network.reassign', 'levels.view', 'levels.edit_rates',
      'ranks.view', 'ranks.edit_rules', 'commissions.view', 'commissions.payout',
      'commissions.recalculate', 'copy_trading.view', 'copy_trading.configure',
      'api.view', 'api.rotate_keys', 'cms.view', 'cms.edit', 'cms.publish',
      'notifications.create', 'notifications.broadcast', 'audit.view', 'audit.export',
      'admins.manage', 'admins.create', 'admins.delete', 'settings.edit'
    ]
  });

  const sendAdminLoginResponse = (
    req: express.Request,
    res: express.Response,
    payload: { token: string; expiresAtMs: number; admin: any }
  ) => {
    setAdminSessionCookie(req, res, payload.token);
    return res.json({
      success: true,
      token: payload.token,
      expiresAt: new Date(payload.expiresAtMs).toISOString(),
      admin: payload.admin
    });
  };

  app.post('/api/admin/login', rateLimit(60_000, 8), (req, res) => {
    const { identifier, password } = req.body || {};
    if (typeof identifier !== 'string' || typeof password !== 'string' || !identifier.trim() || !password) {
      return res.status(400).json({ success: false, message: 'لطفاً شناسه مدیریت و کلمه عبور را وارد کنید.' });
    }

    const cleanIdentifier = identifier.trim().toLowerCase();
    const expectedEmail = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();

    if (cleanIdentifier !== expectedEmail) {
      // Persisted admin accounts (admin_users table) may sign in with their own
      // email or username.
      const account = verifyAdminAccountPassword(cleanIdentifier, password);
      if (!account) {
        return res.status(401).json({ success: false, message: 'حساب مدیریتی با این مشخصات یافت نشد یا دسترسی غیرمجاز است.' });
      }
      const expiresAtMs = Date.now() + ADMIN_SESSION_TTL_MS;
      const token = signAdminToken({ sub: account.email, role: account.role, exp: expiresAtMs });
      return sendAdminLoginResponse(req, res, { token, expiresAtMs, admin: adminProfileFromAccount(account) });
    }

    let isPasswordValid = false;
    const envPassword = process.env.ADMIN_PASSWORD;
    if (envPassword && envPassword.length > 0) {
      const attemptBuf = Buffer.from(password, 'utf8');
      const expectedBuf = Buffer.from(envPassword, 'utf8');
      isPasswordValid = attemptBuf.length === expectedBuf.length && crypto.timingSafeEqual(attemptBuf, expectedBuf);
    } else {
      const hashSource = process.env.ADMIN_PASSWORD_HASH || DEFAULT_ADMIN_PASSWORD_HASH;
      isPasswordValid = verifyScryptPassword(password, hashSource);
    }

    if (!isPasswordValid) {
      // Fall back to the persisted admin accounts registry (admin_users table).
      const account = verifyAdminAccountPassword(cleanIdentifier, password);
      if (!account) {
        return res.status(401).json({ success: false, message: 'رمز عبور وارد شده نادرست یا غیر معتبر است.' });
      }
      const expiresAtMs = Date.now() + ADMIN_SESSION_TTL_MS;
      const token = signAdminToken({ sub: account.email, role: account.role, exp: expiresAtMs });
      return sendAdminLoginResponse(req, res, { token, expiresAtMs, admin: adminProfileFromAccount(account) });
    }

    const expiresAtMs = Date.now() + ADMIN_SESSION_TTL_MS;
    const token = signAdminToken({
      sub: expectedEmail,
      role: 'super_admin',
      exp: expiresAtMs
    });

    const nowFormatted = new Date().toISOString().replace('T', ' ').slice(0, 16);

    return sendAdminLoginResponse(req, res, {
      token,
      expiresAtMs,
      admin: buildDefaultAdminProfile(expectedEmail, nowFormatted)
    });
  });

  app.get('/api/admin/session', (req, res) => {
    const verified = verifyAdminRequest(req);
    if (!verified) {
      clearAdminSessionCookie(req, res);
      return res.status(401).json({ success: false, valid: false });
    }
    const expected = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();
    let admin: any = null;
    if (String(verified.sub || '').trim().toLowerCase() === expected) {
      admin = buildDefaultAdminProfile(expected);
    } else {
      const account = listAdminAccounts().find(a => a.email.toLowerCase() === String(verified.sub || '').trim().toLowerCase());
      if (!account || account.status !== 'active') {
        clearAdminSessionCookie(req, res);
        return res.status(401).json({ success: false, valid: false });
      }
      admin = adminProfileFromAccount(account);
    }
    return res.json({
      success: true,
      valid: true,
      token: verified.token,
      expiresAt: new Date(verified.exp).toISOString(),
      admin
    });
  });

  app.get('/api/admin/verify', (req, res) => {
    const verified = verifyAdminRequest(req);
    if (!verified) {
      return res.status(401).json({ valid: false });
    }
    return res.json({ valid: true, sub: verified.sub, role: verified.role, expiresAt: new Date(verified.exp).toISOString() });
  });

  app.post('/api/admin/logout', (req, res) => {
    for (const token of getAdminRequestTokens(req)) {
      if (token) revokedAdminTokens.add(token);
    }
    clearAdminSessionCookie(req, res);
    return res.json({ success: true });
  });

  // ==========================================
  // EXCHANGE API ROUTES (CALLEX SERVER PROXY)
  // ==========================================

  const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  let lastCallexSyncAt: string | null = null;
  let lastCallexSyncCount = 0;
  const recentCallexEvents: Array<{
    timestamp: string;
    action: string;
    detail: string;
    status: 'success' | 'warning';
  }> = [];

  const pushCallexEvent = (action: string, detail: string, status: 'success' | 'warning' = 'success') => {
    recentCallexEvents.unshift({
      timestamp: new Date().toISOString().replace('T', ' ').slice(0, 19) + ' UTC',
      action,
      detail,
      status
    });
    if (recentCallexEvents.length > 15) {
      recentCallexEvents.length = 15;
    }
  };

  const getCallexConfig = () => {
    const token = (process.env.EXCHANGE_API_KEY || process.env.EXCHANGE_API_SECRET || '').trim();
    const endpoint = (process.env.EXCHANGE_API_URL || 'https://callex.exchange/api/v1/user/summary').trim();
    const maskedToken = token.length > 8
      ? `${token.slice(0, 4)}••••••••••••••••${token.slice(-4)}`
      : token.length > 0
      ? '••••••••'
      : 'UNCONFIGURED';
    return { token, endpoint, maskedToken, configured: token.length > 0 };
  };

  const fetchCallexUserSummary = async (email: string): Promise<{
    configured: boolean;
    registered: boolean;
    email: string;
    total_deposits: number;
    total_copytrade_profit: number;
    total_balance: number;
    message?: string;
  }> => {
    const cleanEmail = email.trim().toLowerCase();
    const { token, endpoint, configured } = getCallexConfig();

    if (!configured) {
      return {
        configured: false,
        registered: false,
        email: cleanEmail,
        total_deposits: 0,
        total_copytrade_profit: 0,
        total_balance: 0,
        message: 'EXCHANGE_API_KEY / EXCHANGE_API_SECRET is not configured on the server.'
      };
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 10000);

    try {
      const formData = new FormData();
      formData.append('email', cleanEmail);

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Accept': 'application/json',
          'x-token': token
        },
        body: formData,
        signal: controller.signal
      });

      const payload: any = await response.json().catch(() => null);

      if (!response.ok || !payload?.success || !payload?.data) {
        return {
          configured: true,
          registered: false,
          email: cleanEmail,
          total_deposits: 0,
          total_copytrade_profit: 0,
          total_balance: 0,
          message: payload?.message || `Callex returned status ${response.status}`
        };
      }

      const deposits = Math.max(0, Number(payload.data.total_deposits) || 0);
      const copyProfit = Math.max(0, Number(payload.data.total_copytrade_profit) || 0);
      const totalBalance = Math.round((deposits + copyProfit) * 100) / 100;

      return {
        configured: true,
        registered: true,
        email: (payload.data.email || cleanEmail).toString().trim().toLowerCase(),
        total_deposits: Math.round(deposits * 100) / 100,
        total_copytrade_profit: Math.round(copyProfit * 100) / 100,
        total_balance: totalBalance
      };
    } catch (err: any) {
      return {
        configured: true,
        registered: false,
        email: cleanEmail,
        total_deposits: 0,
        total_copytrade_profit: 0,
        total_balance: 0,
        message: err?.name === 'AbortError' ? 'Callex request timed out' : 'Callex API unreachable'
      };
    } finally {
      clearTimeout(timeoutId);
    }
  };

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ 
      status: 'ok',
      service: 'tgex-exchange-api',
      timestamp: new Date().toISOString()
    });
  });

  app.get('/api/ready', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!databaseReady) {
      return res.status(503).json({ status: 'starting', database: false });
    }
    return res.json({
      status: 'ready',
      database: true,
      uptimeSeconds: Math.floor(process.uptime())
    });
  });

  // Callex Exchange API status endpoint (never exposes raw secrets)
  app.get('/api/exchange/status', (req, res) => {
    const { endpoint, maskedToken, configured } = getCallexConfig();
    res.json({
      connected: configured,
      mockMode: !configured,
      configured,
      endpoint,
      maskedToken,
      lastSyncAt: lastCallexSyncAt,
      lastSyncCount: lastCallexSyncCount,
      recentEvents: recentCallexEvents,
      message: configured ? 'Live Callex API Gateway Active' : 'Callex API Token Pending Configuration'
    });
  });

  // Single user Callex summary lookup.
  // Default mode is LIVE: updates only deposit/account balance/registration info.
  // mode='weekly' requires admin auth and performs the full profit/weekly sync.
  app.post('/api/exchange/user-summary', async (req, res) => {
    const { email, mode } = req.body || {};
    if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
      return res.status(400).json({
        success: false,
        configured: getCallexConfig().configured,
        registered: false,
        message: 'Valid email address is required.'
      });
    }

    const syncMode: 'live' | 'weekly' = mode === 'weekly' ? 'weekly' : 'live';
    if (syncMode === 'weekly' && !verifyAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'احراز هویت مدیریت نامعتبر است.' });
    }

    const cleanEmail = email.trim().toLowerCase();
    const summary = await fetchCallexUserSummary(cleanEmail);
    const syncedAt = new Date().toISOString();
    lastCallexSyncAt = syncedAt;
    lastCallexSyncCount += 1;

    // Persist the authoritative Callex values to SQL. Live visits only refresh
    // deposits/account balance; only the admin weekly sync updates copy-trading
    // profit, weekly profit and the commission ledger.
    if (summary.registered) {
      try {
        if (syncMode === 'weekly') {
          applyCallexSummary(cleanEmail, {
            total_deposits: summary.total_deposits,
            total_copytrade_profit: summary.total_copytrade_profit,
            total_balance: summary.total_balance,
            registered: summary.registered,
            syncedAt
          });
        } else {
          applyCallexLiveSnapshot(cleanEmail, {
            total_deposits: summary.total_deposits,
            total_balance: summary.total_balance,
            registered: summary.registered,
            syncedAt
          });
        }
      } catch (e) {
        console.warn('[exchange/user-summary] persist failed:', e);
      }
    }

    pushCallexEvent(
      'POST /api/exchange/user-summary',
      summary.registered
        ? `${syncMode === 'weekly' ? 'Weekly' : 'Live'} synced ${cleanEmail} ($${summary.total_balance.toLocaleString()})`
        : `Checked ${cleanEmail} (Not registered / $0.00)`,
      summary.configured ? 'success' : 'warning'
    );

    return res.json({
      success: true,
      configured: summary.configured,
      registered: summary.registered,
      mode: syncMode,
      syncedAt,
      data: {
        email: summary.email,
        total_deposits: summary.total_deposits,
        total_copytrade_profit: summary.total_copytrade_profit,
        total_balance: summary.total_balance
      },
      message: summary.message
    });
  });

  // Admin-authenticated batch Callex summary sync
  app.post('/api/exchange/sync-users', async (req, res) => {
    const verified = verifyAdminRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, message: 'احراز هویت مدیریت نامعتبر است.' });
    }

    const { emails } = req.body || {};
    if (!Array.isArray(emails)) {
      return res.status(400).json({ success: false, message: 'emails array is required.' });
    }

    const uniqueEmails = Array.from(
      new Set(
        emails
          .filter((e): e is string => typeof e === 'string' && EMAIL_REGEX.test(e.trim()))
          .map((e) => e.trim().toLowerCase())
      )
    ).slice(0, 200);

    const { configured } = getCallexConfig();
    const results: Array<{
      email: string;
      registered: boolean;
      total_deposits: number;
      total_copytrade_profit: number;
      total_balance: number;
    }> = [];

    const BATCH_SIZE = 5;
    for (let i = 0; i < uniqueEmails.length; i += BATCH_SIZE) {
      const slice = uniqueEmails.slice(i, i + BATCH_SIZE);
      const batchRes = await Promise.all(slice.map((em) => fetchCallexUserSummary(em)));
      batchRes.forEach((item) => {
        results.push({
          email: item.email,
          registered: item.registered,
          total_deposits: item.total_deposits,
          total_copytrade_profit: item.total_copytrade_profit,
          total_balance: item.total_balance
        });
      });
    }

    const syncedAt = new Date().toISOString();
    lastCallexSyncAt = syncedAt;
    lastCallexSyncCount = results.length;

    // Persist server-side (not fetch-only): apply each Callex-confirmed
    // summary through the authoritative repository path, which updates the
    // user's period profit/capital and recalculates the commission ledger.
    // Users not registered on Callex are skipped so a missing exchange
    // account can never zero out stored balances.
    let appliedCount = 0;
    for (const r of results) {
      if (!r.registered) continue;
      const applied = applyCallexSummary(r.email, {
        total_deposits: r.total_deposits,
        total_copytrade_profit: r.total_copytrade_profit,
        total_balance: r.total_balance,
        registered: r.registered,
        syncedAt
      });
      if (applied) appliedCount += 1;
    }
    if (appliedCount > 0) recalculateAllNetworkEarnings();

    const registeredCount = results.filter((r) => r.registered).length;
    pushCallexEvent(
      'POST /api/exchange/sync-users',
      `Batch synced ${results.length} live users (${registeredCount} found on Callex, ${appliedCount} applied to SQL store)`,
      configured ? 'success' : 'warning'
    );

    return res.json({
      success: true,
      configured,
      syncedAt,
      applied: appliedCount,
      results
    });
  });

  // ==========================================
  // MANAGEMENT RANK-APPROVAL WORKFLOW (ماده ۱۱/۱۹)
  // Authorized (Bearer) admins only. Every decision is persisted with the
  // approving admin, user, rank, timestamp and status for audit.
  // ==========================================
  app.get('/api/admin/rank-approvals', (req, res) => {
    const verified = verifyAdminRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, message: 'احراز هویت مدیریت نامعتبر است.' });
    }
    return res.json({ success: true, data: getRankApprovalRecords() });
  });

  app.post('/api/admin/rank-approvals', (req, res) => {
    const verified = verifyAdminRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, message: 'احراز هویت مدیریت نامعتبر است.' });
    }

    const { userId, userEmail, rankId, status, note } = req.body || {};
    if ((!userId && !userEmail) || !rankId || (status !== 'approved' && status !== 'rejected')) {
      return res.status(400).json({
        success: false,
        message: 'userId/userEmail، rankId و status (approved|rejected) الزامی است.'
      });
    }
    if (status === 'approved' && !/^rank_(leader|senior_leader)$/.test(String(rankId))) {
      return res.status(400).json({
        success: false,
        message: 'تنها رتبه‌های نیازمند تأیید مدیریت (راهبر / راهبر ارشد) قابل ثبت هستند.'
      });
    }

    try {
      const record = recordRankApproval(
        { userId, userEmail, rankId: String(rankId), status, note },
        verified.sub
      );
      pushCallexEvent(
        'POST /api/admin/rank-approvals',
        `Rank ${status}: ${rankId} for ${userId || userEmail} by ${verified.sub}`,
        'success'
      );
      return res.json({ success: true, data: record });
    } catch (err) {
      return res.status(400).json({ success: false, message: (err as Error)?.message || 'ثبت تأییدیه ناموفق بود.' });
    }
  });

  // ==========================================
  // DYNAMIC SEO, SITEMAP.XML, ROBOTS.TXT & DEVOPS ROUTES
  // ==========================================
  const todayIso = new Date().toISOString().split('T')[0];

  const sanitizePath = (raw: unknown): string => {
    if (typeof raw !== 'string') return '/';
    const cleaned = raw.replace(/[\r\n\0]/g, '').trim();
    if (!cleaned) return '/';
    if (cleaned.startsWith('http://') || cleaned.startsWith('https://')) {
      try {
        return new URL(cleaned).pathname || '/';
      } catch {
        return '/';
      }
    }
    return cleaned.startsWith('/') ? (cleaned.startsWith('//') ? '/' : cleaned) : `/${cleaned}`;
  };

  const sanitizeAssetOrHttpUrl = (raw: unknown, fallback = ''): string => {
    if (typeof raw !== 'string') return fallback;
    const trimmed = raw.replace(/[\r\n\0]/g, '').trim();
    if (!trimmed) return fallback;
    if (trimmed.startsWith('/')) {
      return trimmed.startsWith('//') ? fallback : trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        return parsed.toString();
      }
    } catch {
      return fallback;
    }
    return fallback;
  };

  const resolveRequestOrigin = (req: express.Request, configuredBaseUrl?: string): string => {
    const envUrl = sanitizeAssetOrHttpUrl(process.env.APP_URL || '', '');
    if (envUrl && envUrl.startsWith('http')) {
      return envUrl.replace(/\/+$/, '');
    }
    const hostHeader = req.get('x-forwarded-host') || req.get('host');
    const protoHeader = (req.get('x-forwarded-proto') || req.protocol || 'https').split(',')[0].trim();
    if (hostHeader && !hostHeader.includes('localhost:3000')) {
      return `${protoHeader}://${hostHeader}`.replace(/\/+$/, '');
    }
    const fallbackCfg = sanitizeAssetOrHttpUrl(configuredBaseUrl || '', '');
    if (fallbackCfg && fallbackCfg.startsWith('http')) {
      return fallbackCfg.replace(/\/+$/, '');
    }
    if (hostHeader) {
      return `${protoHeader}://${hostHeader}`.replace(/\/+$/, '');
    }
    return 'https://tgex.online';
  };

  let serverSeoState: {
    siteName: string;
    baseUrl: string;
    updatedAt: string;
    robots: RobotsConfig;
    pages: SeoPageEntry[];
  } = {
    siteName: 'آکادمی تیجکس (Tgex Academy)',
    baseUrl: sanitizeAssetOrHttpUrl(process.env.APP_URL || '', 'https://tgex.online'),
    updatedAt: new Date().toISOString(),
    robots: {
      userAgent: '*',
      allowAllPublic: true,
      crawlDelay: 0,
      customRules: '',
      includeSitemap: true
    },
    pages: [...DEFAULT_PUBLIC_PAGES, ...DEFAULT_BLOG_SEO_PAGES, ...DEFAULT_NON_INDEX_PAGES]
  };

  app.get('/sitemap.xml', (req, res) => {
    const base = resolveRequestOrigin(req, serverSeoState.baseUrl);
    const xml = generateLocalizedSitemapXml(serverSeoState.pages, base, { defaultLastmod: todayIso });
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    return res.send(xml);
  });

  app.get('/robots.txt', (req, res) => {
    const base = resolveRequestOrigin(req, serverSeoState.baseUrl);
    const { robots, pages } = serverSeoState;
    const lines: string[] = [
      '# Tgex Academy (آکادمی تیجکس) Dynamic Robots & Crawling Policy',
      `User-agent: ${(robots.userAgent || '*').replace(/[\r\n]+/g, ' ').trim()}`,
      robots.allowAllPublic ? 'Allow: /' : 'Disallow: /',
      'Content-Signal: search=yes, ai-input=yes, ai-train=no'
    ];

    if (robots.crawlDelay && robots.crawlDelay > 0) {
      lines.push(`Crawl-delay: ${Math.min(60, Math.max(1, Math.floor(robots.crawlDelay)))}`);
    }

    collectRobotsDisallowPaths(pages).forEach((p) => {
      lines.push(`Disallow: ${p.replace(/[\r\n]+/g, '')}`);
    });

    // Explicitly welcome AI / LLM crawlers so assistants can find and describe the
    // site. They share the same crawl rules as the wildcard group (public pages
    // allowed, private paths disallowed).
    const aiAgents = [
      'GPTBot',
      'OAI-SearchBot',
      'ChatGPT-User',
      'ClaudeBot',
      'Claude-Web',
      'anthropic-ai',
      'PerplexityBot',
      'Google-Extended',
      'Applebot-Extended',
      'CCBot',
      'cohere-ai',
      'meta-externalagent'
    ];
    lines.push('');
    lines.push('# AI / LLM assistants — explicitly welcome to read public content');
    aiAgents.forEach((agent) => lines.push(`User-agent: ${agent}`));
    lines.push(robots.allowAllPublic ? 'Allow: /' : 'Disallow: /');
    lines.push('Content-Signal: search=yes, ai-input=yes, ai-train=no');
    collectRobotsDisallowPaths(pages).forEach((p) => lines.push(`Disallow: ${p.replace(/[\r\n]+/g, '')}`));

    if (robots.customRules && robots.customRules.trim()) {
      lines.push('');
      lines.push('# Custom Directives');
      robots.customRules
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.includes('\0'))
        .forEach((line) => lines.push(line));
    }

    if (robots.includeSitemap) {
      lines.push('');
      lines.push(`Sitemap: ${base}/sitemap.xml`);
      lines.push(`# AI guidance: ${base}/llms.txt`);
    }

    res.setHeader('Content-Type', 'text/plain; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    return res.send(lines.join('\n'));
  });

  // MCP Server Card (SEP-1649). Lets AI agents discover this service and the
  // capabilities it advertises. Tgex Academy exposes a public, read-only content surface
  // (llms.txt + the Markdown alternate), so those are the declared capabilities.
  app.get('/.well-known/mcp/server-card.json', (req, res) => {
    const base = resolveRequestOrigin(req, serverSeoState.baseUrl);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'public, max-age=3600, stale-while-revalidate=86400');
    return res.json({
      $schema: 'https://modelcontextprotocol.io/schemas/server-card.json',
      name: 'tgex',
      displayName: serverSeoState.siteName,
      version: SITE_VERSION,
      description: 'Tgex Academy (آکادمی تیجکس) — an academy for copy-trading education, analysis and market news, explaining the transparent 20-layer commission on realized profit. Public read-only documentation and content surface.',
      url: `${base}/`,
      endpoint: `${base}/`,
      transports: ['streamable-http'],
      capabilities: {
        resources: {},
        prompts: {}
      },
      documentation: `${base}/llms.txt`,
      contact: 'info@tgex.online',
      homepage: `${base}/`
    });
  });

  // Markdown representation of the homepage (explicit path).
  app.get('/index.md', (req, res) => {
    const base = resolveRequestOrigin(req, serverSeoState.baseUrl);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    return res.send(renderHomepageMarkdown(base));
  });

  // Content negotiation: return Markdown when an agent asks for it on the root,
  // otherwise fall through to the normal HTML SPA shell.
  app.get('/', (req, res, next) => {
    const accept = (req.headers.accept || '').toString();
    if (!accept.includes('text/markdown')) return next();
    const base = resolveRequestOrigin(req, serverSeoState.baseUrl);
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    return res.send(renderHomepageMarkdown(base));
  });

  app.get('/api/seo/public', (req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    res.json({
      success: true,
      siteName: serverSeoState.siteName,
      baseUrl: serverSeoState.baseUrl,
      updatedAt: serverSeoState.updatedAt,
      totalRoutes: serverSeoState.pages.length,
      indexedCount: serverSeoState.pages.filter((p) => !p.noindex).length,
      nonIndexedCount: serverSeoState.pages.filter((p) => p.noindex).length,
      robots: serverSeoState.robots
    });
  });

  app.post('/api/seo/config', (req, res) => {
    const verified = verifyAdminRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, message: 'احراز هویت مدیریت نامعتبر است.' });
    }

    const body = req.body || {};
    const incomingPages = Array.isArray(body.pages) ? body.pages.slice(0, 500) : null;
    if (!incomingPages) {
      return res.status(400).json({ success: false, message: 'لیست صفحات سئو نامعتبر است.' });
    }

    const allowedCategories = new Set(['public', 'blog', 'non_index']);
    const allowedFreq = new Set(['always', 'hourly', 'daily', 'weekly', 'monthly', 'yearly', 'never']);
    const allowedSchema = new Set(['WebPage', 'WebApplication', 'Article', 'FAQPage', 'Organization']);
    const cleanText = (value: unknown, max: number): string => String(value || '').replace(/[\r\n\0]/g, ' ').trim().slice(0, max);
    const optionalText = (value: unknown, max: number): string | undefined => (typeof value === 'string' ? cleanText(value, max) : undefined);

    const sanitizedPages: SeoPageEntry[] = incomingPages
      .filter((item: any) => item && typeof item.id === 'string' && typeof item.path === 'string')
      .map((item: any): SeoPageEntry => ({
        id: cleanText(item.id, 100),
        routeKey: cleanText(item.routeKey || item.path, 140),
        path: sanitizePath(item.path),
        labelFa: cleanText(item.labelFa, 160),
        labelEn: cleanText(item.labelEn, 160),
        category: allowedCategories.has(item.category) ? item.category : 'public',
        noindex: Boolean(item.noindex),
        title: cleanText(item.title, 160),
        description: cleanText(item.description, 320),
        keywords: cleanText(item.keywords, 400),
        titleEn: optionalText(item.titleEn, 160),
        descriptionEn: optionalText(item.descriptionEn, 320),
        keywordsEn: optionalText(item.keywordsEn, 400),
        ogTitle: cleanText(item.ogTitle || item.title, 160),
        ogDescription: cleanText(item.ogDescription || item.description, 320),
        ogTitleEn: optionalText(item.ogTitleEn, 160),
        ogDescriptionEn: optionalText(item.ogDescriptionEn, 320),
        ogImage: sanitizeAssetOrHttpUrl(item.ogImage, ''),
        ogImageAlt: cleanText(item.ogImageAlt, 160),
        ogImageAltEn: optionalText(item.ogImageAltEn, 160),
        ogType: item.ogType === 'article' ? 'article' : 'website',
        twitterCard: item.twitterCard === 'summary' ? 'summary' : 'summary_large_image',
        twitterTitle: cleanText(item.twitterTitle || item.ogTitle || item.title, 160),
        twitterDescription: cleanText(item.twitterDescription || item.ogDescription || item.description, 320),
        twitterTitleEn: optionalText(item.twitterTitleEn, 160),
        twitterDescriptionEn: optionalText(item.twitterDescriptionEn, 320),
        twitterImage: sanitizeAssetOrHttpUrl(item.twitterImage || item.ogImage, ''),
        canonicalPath: sanitizePath(item.canonicalPath || item.path),
        schemaType: allowedSchema.has(item.schemaType) ? item.schemaType : 'WebPage',
        changefreq: allowedFreq.has(item.changefreq) ? item.changefreq : 'weekly',
        priority: /^(0\.\d|1\.0)$/.test(String(item.priority || '')) ? String(item.priority) : '0.7',
        lastmod: /^\d{4}-\d{2}-\d{2}$/.test(String(item.lastmod || '')) ? String(item.lastmod) : todayIso,
        blogPostId: optionalText(item.blogPostId, 80),
        blogStatus: typeof item.blogStatus === 'string' ? item.blogStatus.slice(0, 30) : undefined
      }));

    const incomingRobots = body.robots || {};
    serverSeoState = {
      siteName: typeof body.siteName === 'string' && body.siteName.trim() ? body.siteName.trim().slice(0, 120) : serverSeoState.siteName,
      baseUrl: sanitizeAssetOrHttpUrl(body.baseUrl, serverSeoState.baseUrl) || serverSeoState.baseUrl,
      updatedAt: new Date().toISOString(),
      robots: {
        userAgent: String(incomingRobots.userAgent || '*').replace(/[\r\n\0]/g, '').slice(0, 60) || '*',
        allowAllPublic: typeof incomingRobots.allowAllPublic === 'boolean' ? incomingRobots.allowAllPublic : true,
        crawlDelay: Math.min(60, Math.max(0, Number(incomingRobots.crawlDelay) || 0)),
        customRules: String(incomingRobots.customRules || '').slice(0, 2000),
        includeSitemap: typeof incomingRobots.includeSitemap === 'boolean' ? incomingRobots.includeSitemap : true
      },
      pages: sanitizedPages
    };

    return res.json({
      success: true,
      updatedAt: serverSeoState.updatedAt,
      indexedCount: serverSeoState.pages.filter((p) => !p.noindex).length,
      nonIndexedCount: serverSeoState.pages.filter((p) => p.noindex).length
    });
  });

  app.post('/api/seo/upload-image', (req, res) => {
    const verified = verifyAdminRequest(req);
    if (!verified) {
      return res.status(401).json({ success: false, message: 'احراز هویت مدیریت نامعتبر است.' });
    }

    const { dataUrl, filename } = req.body || {};
    if (typeof dataUrl !== 'string') {
      return res.status(400).json({ success: false, message: 'داده تصویر معتبر نیست.' });
    }

    const match = /^data:image\/(png|jpeg|jpg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
    if (!match) {
      return res.status(400).json({ success: false, message: 'فرمت تصویر مجاز نیست. فقط PNG، JPG، WEBP یا GIF پشتیبانی می‌شود.' });
    }

    const declaredSubtype = match[1].toLowerCase();
    const buffer = Buffer.from(match[2], 'base64');
    if (buffer.length === 0 || buffer.length > 4 * 1024 * 1024) {
      return res.status(400).json({ success: false, message: 'حجم تصویر باید کمتر از ۴ مگابایت باشد.' });
    }

    // Verify image magic bytes to enforce real image content
    const isPng = buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
    const isJpg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    const isGif = buffer.length >= 6 && buffer.subarray(0, 4).toString('ascii') === 'GIF8';
    const isWebp = buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';

    let ext = '';
    if (isPng && declaredSubtype === 'png') ext = 'png';
    else if (isJpg && (declaredSubtype === 'jpeg' || declaredSubtype === 'jpg')) ext = 'jpg';
    else if (isWebp && declaredSubtype === 'webp') ext = 'webp';
    else if (isGif && declaredSubtype === 'gif') ext = 'gif';
    else {
      return res.status(400).json({ success: false, message: 'امضای فایل تصویر با فرمت انتخاب‌شده مطابقت ندارد.' });
    }

    const safeBase = typeof filename === 'string'
      ? filename.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || 'seo-cover'
      : 'seo-cover';
    const finalName = `${safeBase}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const targetPath = path.join(uploadsSeoDir, finalName);

    fs.writeFileSync(targetPath, buffer);
    return res.json({
      success: true,
      url: `/uploads/seo/${finalName}`,
      sizeBytes: buffer.length
    });
  });

  // ==========================================
  // آموزش‌ها (EDUCATION CENTER) ROUTES
  // Rank access is resolved and enforced on the SERVER: the browser only ever
  // receives items its own rank is allowed to see.
  // ==========================================
  const EDUCATION_GATE_MESSAGE = 'برای دیدن محتوای این صفحه ورود کنید';

  /** Resolves the logged-in member from the server-issued Bearer session. */
  const resolveEducationViewer = (req: express.Request, clientId: string) => {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (token) {
      const session = getAuthSession(token);
      if (session) {
        const user = getUserById(session.user_id);
        if (user) return user;
      }
    }
    // Legacy fallback: per-browser-profile session document.
    if (!clientId) return null;
    const session = getAllDocuments()[`auth_session_${clientId}`];
    const sessionUser = session?.user;
    if (!sessionUser) return null;
    const key = sessionUser.email || sessionUser.id;
    return key ? getUserById(key) : null;
  };

  const isHttpUrl = (value: string): boolean => {
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' || parsed.protocol === 'https:';
    } catch {
      return false;
    }
  };

  /** Normalises + validates the admin-supplied rank selection (required). */
  const normalizeRankIds = (raw: any): string[] | null => {
    if (!Array.isArray(raw)) return null;
    const valid = new Set(Object.keys(RANK_TIER_ORDER));
    const picked = Array.from(new Set(raw.map((r: any) => String(r || '').trim()).filter(Boolean)));
    if (picked.length === 0) return null;
    if (picked.some(r => r !== GLOBAL_RANK_ID && !valid.has(r))) return null;
    // "Global" means visible to every rank, so it stands alone.
    return picked.includes(GLOBAL_RANK_ID) ? [GLOBAL_RANK_ID] : picked;
  };

  // --- Member-facing: returns ONLY the items the viewer's rank may see ---
  app.get('/api/education/content', (req, res) => {
    const headerId = req.headers['x-tgex-client-id'];
    const clientId = (typeof headerId === 'string' ? headerId : '') || String(req.query.clientId || '');
    const viewer = resolveEducationViewer(req, clientId);
    if (!viewer) {
      return res.status(401).json({ success: false, message: EDUCATION_GATE_MESSAGE });
    }
    // A management-granted rank override (if any) wins over the stored title.
    const overrides = getAllRankOverrides();
    const idKey = viewer.id.toLowerCase();
    const cleanedKey = idKey.replace(/^usr_/, '').replace(/^dx-/, '').replace(/^tgex-/, '');
    const override = overrides[idKey] || overrides[cleanedKey] || overrides[(viewer.email || '').toLowerCase()];
    const rankId = resolveRankTier(viewer.rank, override);
    return res.json({
      success: true,
      data: listEducationForRank(rankId),
      rankId,
      rankName: viewer.rank
    });
  });

  // --- Admin: list every item (including all ranks) ---
  app.get('/api/admin/education', (req, res) => {
    if (!verifyAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'احراز هویت مدیریت نامعتبر است.' });
    }
    return res.json({ success: true, data: listEducationContent() });
  });

  // --- Admin: create / update an item ---
  app.post('/api/admin/education', (req, res) => {
    if (!verifyAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'احراز هویت مدیریت نامعتبر است.' });
    }

    const body = req.body || {};
    const title = String(body.title || '').trim().slice(0, 255);
    const titleEn = String(body.titleEn || '').trim().slice(0, 255);
    const type = body.type === 'pdf' ? 'pdf' : body.type === 'video' ? 'video' : '';
    const source = body.source === 'upload' ? 'upload' : body.source === 'link' ? 'link' : '';
    const url = String(body.url || '').trim();
    const description = String(body.description || '').trim().slice(0, 2000);
    const descriptionEn = String(body.descriptionEn || '').trim().slice(0, 2000);
    const rawCover = typeof body.coverImage === 'string' ? body.coverImage.trim() : '';
    const coverImage = rawCover ? sanitizeAssetOrHttpUrl(rawCover, '') : '';

    if (!title) return res.status(400).json({ success: false, message: 'عنوان محتوا الزامی است.' });
    if (!type) return res.status(400).json({ success: false, message: 'نوع محتوا (ویدیو یا PDF) الزامی است.' });
    if (!source) return res.status(400).json({ success: false, message: 'منبع محتوا (فایل یا لینک) الزامی است.' });
    if (!url) return res.status(400).json({ success: false, message: 'آدرس فایل یا لینک الزامی است.' });
    if (source === 'link' && !isHttpUrl(url)) {
      return res.status(400).json({ success: false, message: 'لینک وارد شده معتبر نیست. آدرس باید با http یا https شروع شود.' });
    }
    if (rawCover && !coverImage) {
      return res.status(400).json({ success: false, message: 'آدرس تصویر کاور معتبر نیست. لطفاً تصویر را آپلود کنید یا لینک http/https وارد نمایید.' });
    }

    const rankIds = normalizeRankIds(body.rankIds);
    if (!rankIds) {
      return res.status(400).json({ success: false, message: 'انتخاب حداقل یک رتبه (یا Global) الزامی است.' });
    }

    const existing = body.id ? getEducationContent(String(body.id)) : null;
    const item: EducationContentRow = {
      id: existing?.id || `edu_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      title,
      description,
      titleEn,
      descriptionEn,
      coverImage,
      type,
      source,
      url,
      rankIds,
      sortOrder: Number.isFinite(Number(body.sortOrder)) ? Number(body.sortOrder) : existing?.sortOrder ?? 0,
      createdAt: existing?.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    return res.json({ success: true, data: upsertEducationContent(item) });
  });

  // --- Admin: delete an item ---
  app.delete('/api/admin/education/:id', (req, res) => {
    if (!verifyAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'احراز هویت مدیریت نامعتبر است.' });
    }
    const removed = deleteEducationContent(req.params.id);
    if (!removed) return res.status(404).json({ success: false, message: 'محتوای مورد نظر یافت نشد.' });
    return res.json({ success: true });
  });

  // --- Admin: upload a video, PDF or 16:9 cover image (base64, magic-byte validated) ---
  app.post('/api/admin/education/upload', (req, res) => {
    if (!verifyAdminRequest(req)) {
      return res.status(401).json({ success: false, message: 'احراز هویت مدیریت نامعتبر است.' });
    }

    const { dataUrl, filename, kind } = req.body || {};
    if (typeof dataUrl !== 'string') {
      return res.status(400).json({ success: false, message: 'داده فایل معتبر نیست.' });
    }
    if (kind !== 'video' && kind !== 'pdf' && kind !== 'image') {
      return res.status(400).json({ success: false, message: 'نوع فایل باید ویدیو، PDF یا تصویر باشد.' });
    }

    let buffer: Buffer;
    if (kind === 'pdf') {
      const match = /^data:application\/pdf;base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
      if (!match) {
        return res.status(400).json({ success: false, message: 'فرمت PDF مجاز نیست. فقط فایل application/pdf پشتیبانی می‌شود.' });
      }
      buffer = Buffer.from(match[1], 'base64');
    } else if (kind === 'video') {
      const match = /^data:(video\/mp4|video\/webm|video\/ogg);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
      if (!match) {
        return res.status(400).json({ success: false, message: 'فرمت ویدیو مجاز نیست. فقط MP4، WEBM یا OGG پشتیبانی می‌شود.' });
      }
      buffer = Buffer.from(match[2], 'base64');
    } else {
      const match = /^data:image\/(jpeg|jpg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl.trim());
      if (!match) {
        return res.status(400).json({ success: false, message: 'فرمت تصویر مجاز نیست. فقط JPG، PNG یا WEBP پشتیبانی می‌شود.' });
      }
      buffer = Buffer.from(match[2], 'base64');
    }

    const maxBytes = kind === 'pdf' ? 25 * 1024 * 1024 : kind === 'video' ? 50 * 1024 * 1024 : 5 * 1024 * 1024;
    if (buffer.length === 0 || buffer.length > maxBytes) {
      return res.status(400).json({
        success: false,
        message: kind === 'pdf'
          ? 'حجم فایل PDF باید کمتر از ۲۵ مگابایت باشد.'
          : kind === 'video'
            ? 'حجم ویدیو باید کمتر از ۵۰ مگابایت باشد. برای فایل‌های بزرگ‌تر از لینک استفاده کنید.'
            : 'حجم تصویر کاور باید کمتر از ۵ مگابایت باشد.'
      });
    }

    let ext = '';
    if (kind === 'pdf') {
      const isPdf = buffer.length >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-';
      if (isPdf) ext = 'pdf';
    } else if (kind === 'video') {
      const isMp4 = buffer.length >= 12 && buffer.subarray(4, 8).toString('ascii') === 'ftyp';
      const isWebm = buffer.length >= 4 && buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
      const isOgg = buffer.length >= 4 && buffer.subarray(0, 4).toString('ascii') === 'OggS';
      if (isMp4) ext = 'mp4';
      else if (isWebm) ext = 'webm';
      else if (isOgg) ext = 'ogg';
    } else {
      const isJpeg = buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
      const isPng = buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
      const isWebp = buffer.length >= 12 && buffer.subarray(0, 4).toString('ascii') === 'RIFF' && buffer.subarray(8, 12).toString('ascii') === 'WEBP';
      if (isJpeg) ext = 'jpg';
      else if (isPng) ext = 'png';
      else if (isWebp) ext = 'webp';
    }
    if (!ext) {
      return res.status(400).json({ success: false, message: 'امضای فایل با فرمت انتخاب‌شده مطابقت ندارد.' });
    }

    const safeBase = typeof filename === 'string'
      ? filename.replace(/\.[^/.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 40) || (kind === 'image' ? 'cover' : 'education')
      : (kind === 'image' ? 'cover' : 'education');
    const finalName = `${safeBase}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
    const kindDir = uploadsEducationSubdirs[kind];
    fs.writeFileSync(path.join(kindDir, finalName), buffer);
    return res.json({
      success: true,
      url: `/uploads/education/${kind}/${finalName}`,
      folder: `uploads/education/${kind}`,
      kind,
      sizeBytes: buffer.length
    });
  });

  app.get('/api/devops/status', (req, res) => {
    const deployDir = path.join(process.cwd(), 'deploy');
    const hasApacheConf = fs.existsSync(path.join(deployDir, 'apache-passenger.conf'));
    const hasHtaccess = fs.existsSync(path.join(deployDir, '.htaccess'));
    const hasPassengerJson = fs.existsSync(path.join(deployDir, 'Passengerfile.json'));
    const distServerBuilt = fs.existsSync(path.join(process.cwd(), 'dist', 'server.cjs'));
    const mem = process.memoryUsage();

    return res.json({
      success: true,
      environment: process.env.NODE_ENV || 'development',
      nodeVersion: process.version,
      uptimeSeconds: Math.floor(process.uptime()),
      memoryRssMb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
      memoryHeapUsedMb: Math.round((mem.heapUsed / 1024 / 1024) * 10) / 10,
      compressionEnabled: true,
      dynamicCompression: 'gzip',
      precompressedAssets: countPrecompressedAssets(),
      serverTiming: true,
      publicPagesSkipDbGate: true,
      readyEndpoint: '/api/ready',
      etagEnabled: true,
      trustProxy: true,
      passengerTarget: 'dist/server.cjs',
      passengerAppEnv: process.env.PASSENGER_APP_ENV || process.env.NODE_ENV || 'development',
      listenerTarget: String(PORT),
      distServerBuilt,
      apacheIntegration: {
        apachePassengerConf: hasApacheConf,
        htaccess: hasHtaccess,
        passengerfileJson: hasPassengerJson,
        http2Ready: true,
        immutableAssetsCache: '1 year (max-age=31536000, immutable)'
      },
      seoMetrics: {
        totalRoutes: serverSeoState.pages.length,
        indexedRoutes: serverSeoState.pages.filter((p) => !p.noindex).length,
        nonIndexedRoutes: serverSeoState.pages.filter((p) => p.noindex).length,
        blogRoutes: serverSeoState.pages.filter((p) => p.category === 'blog').length,
        lastSeoSyncAt: serverSeoState.updatedAt
      }
    });
  });

  // ==========================================
  // PER-USER AD CREATOR BOARD STORAGE ROUTES
  // ==========================================
  const uploadsAdBoardsDir = path.resolve(process.cwd(), 'uploads', 'ad-boards');
  fs.mkdirSync(uploadsAdBoardsDir, { recursive: true });

  const resolveAdBoardFilePath = (rawBoardId: string): { safeId: string; filePath: string } | null => {
    const trimmed = String(rawBoardId || '').trim();
    if (!trimmed) return null;
    const safeId = trimmed.replace(/[^a-zA-Z0-9._@-]/g, '_').slice(0, 100);
    if (!safeId || safeId === '.' || safeId === '..' || /^_+$/.test(safeId)) {
      return null;
    }
    const resolved = path.resolve(uploadsAdBoardsDir, `${safeId}.json`);
    if (!resolved.startsWith(uploadsAdBoardsDir + path.sep)) {
      return null;
    }
    return { safeId, filePath: resolved };
  };

  app.get('/api/ad-boards/:boardId', (req, res) => {
    try {
      const target = resolveAdBoardFilePath(req.params.boardId);
      if (!target) {
        return res.status(400).json({ success: false, message: 'شناسه بورد نامعتبر است.', board: null });
      }
      // SQL documents table is authoritative; migrate a legacy file once if present.
      let board = getAdBoard(target.safeId);
      if (!board && fs.existsSync(target.filePath)) {
        try {
          board = JSON.parse(fs.readFileSync(target.filePath, 'utf-8'));
          if (board) putAdBoard(target.safeId, board);
        } catch { /* ignore corrupt legacy file */ }
      }
      if (!board) {
        return res.status(404).json({ success: false, message: 'بورد مورد نظر یافت نشد.', board: null });
      }
      res.setHeader('Cache-Control', 'no-store');
      return res.json({ success: true, board });
    } catch (error: any) {
      console.error('Get AdBoard error:', error);
      return res.status(500).json({ success: false, message: 'خطا در بازیابی بورد تبلیغاتی.', board: null });
    }
  });

  app.post('/api/ad-boards/:boardId', (req, res) => {
    try {
      const target = resolveAdBoardFilePath(req.params.boardId);
      if (!target) {
        return res.status(400).json({ success: false, message: 'شناسه بورد نامعتبر است.' });
      }
      const { texts, images, title, canvasImage, updatedAt } = req.body || {};
      const boardData = {
        ownerId: target.safeId,
        title: typeof title === 'string' ? title.slice(0, 300) : '',
        texts: Array.isArray(texts) ? texts.slice(0, 100) : [],
        images: Array.isArray(images) ? images.slice(0, 100) : [],
        canvasImage: typeof canvasImage === 'string' && (canvasImage === '' || canvasImage.startsWith('data:image/')) ? canvasImage : '',
        updatedAt: typeof updatedAt === 'string' ? updatedAt : new Date().toISOString()
      };
      putAdBoard(target.safeId, boardData);
      return res.json({ success: true, board: boardData });
    } catch (error: any) {
      console.error('Save AdBoard error:', error);
      return res.status(500).json({ success: false, message: 'خطا در ذخیره‌سازی بورد تبلیغاتی.' });
    }
  });

  // ==========================================
  // REAL BLOG VIEWS & LIKES PERSISTENCE ROUTES
  // ==========================================
  const blogEngagementFile = path.resolve(uploadsDirFallback(), 'blog-engagement.json');

  function uploadsDirFallback() {
    const dir = path.resolve(process.cwd(), 'uploads');
    fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  interface BlogEngagementRecord {
    viewedVisitors: string[];
    likedVisitors: string[];
  }

  const MAX_BLOG_SLUG_LEN = 140;
  const MAX_VISITOR_ID_LEN = 80;
  const MAX_STORED_VISITORS_PER_POST = 50000;

  const isValidBlogSlug = (raw: unknown): raw is string => {
    if (typeof raw !== 'string') return false;
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > MAX_BLOG_SLUG_LEN) return false;
    if (trimmed === '__proto__' || trimmed === 'constructor' || trimmed === 'prototype') return false;
    return /^[a-zA-Z0-9\u0600-\u06FF_-]+$/.test(trimmed);
  };

  const sanitizeVisitorId = (raw: unknown): string | null => {
    if (typeof raw !== 'string') return null;
    const trimmed = raw.trim();
    if (trimmed.length < 6 || trimmed.length > MAX_VISITOR_ID_LEN) return null;
    if (!/^[a-zA-Z0-9_-]+$/.test(trimmed)) return null;
    return trimmed;
  };

  const readBlogEngagementStore = (): Record<string, BlogEngagementRecord> => {
    const store: Record<string, BlogEngagementRecord> = Object.create(null);
    try {
      if (!fs.existsSync(blogEngagementFile)) {
        return store;
      }
      const raw = fs.readFileSync(blogEngagementFile, 'utf-8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        for (const key of Object.keys(parsed)) {
          if (!isValidBlogSlug(key)) continue;
          const entry = parsed[key];
          if (!entry || typeof entry !== 'object') continue;
          const rawViewed: string[] = Array.isArray(entry.viewedVisitors)
            ? entry.viewedVisitors
                .map((v: unknown) => sanitizeVisitorId(v))
                .filter((v: string | null): v is string => v !== null)
            : [];
          const rawLiked: string[] = Array.isArray(entry.likedVisitors)
            ? entry.likedVisitors
                .map((v: unknown) => sanitizeVisitorId(v))
                .filter((v: string | null): v is string => v !== null)
            : [];
          const viewed: string[] = Array.from(new Set(rawViewed)).slice(-MAX_STORED_VISITORS_PER_POST);
          const liked: string[] = Array.from(new Set(rawLiked)).slice(-MAX_STORED_VISITORS_PER_POST);
          store[key] = { viewedVisitors: viewed, likedVisitors: liked };
        }
      }
    } catch (err) {
      console.error('Failed to read blog engagement store:', err);
    }
    return store;
  };

  const writeBlogEngagementStore = (store: Record<string, BlogEngagementRecord>) => {
    const plain: Record<string, BlogEngagementRecord> = {};
    for (const key of Object.keys(store)) {
      if (!isValidBlogSlug(key)) continue;
      plain[key] = store[key];
    }
    fs.writeFileSync(blogEngagementFile, JSON.stringify(plain, null, 2), 'utf-8');
  };

  app.get('/api/blog/engagement', (req, res) => {
    const visitorId = sanitizeVisitorId(req.query.visitorId);
    const stats = getBlogEngagementStats(visitorId || undefined);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({ success: true, stats });
  });

  app.post('/api/blog/posts/:slug/view', (req, res) => {
    const rawSlug = decodeURIComponent(String(req.params.slug || '')).trim();
    if (!isValidBlogSlug(rawSlug)) {
      return res.status(400).json({ success: false, message: 'شناسه مقاله نامعتبر است.' });
    }
    const visitorId = sanitizeVisitorId(req.body?.visitorId);
    if (!visitorId) {
      return res.status(400).json({ success: false, message: 'شناسه بازدیدکننده نامعتبر است.' });
    }

    const result = recordBlogView(rawSlug, visitorId);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      slug: rawSlug,
      viewsCount: result.viewsCount,
      likesCount: result.likesCount,
      likedByMe: result.likedByMe,
      newlyRecorded: result.newlyRecorded
    });
  });

  app.post('/api/blog/posts/:slug/like', (req, res) => {
    const rawSlug = decodeURIComponent(String(req.params.slug || '')).trim();
    if (!isValidBlogSlug(rawSlug)) {
      return res.status(400).json({ success: false, message: 'شناسه مقاله نامعتبر است.' });
    }
    const visitorId = sanitizeVisitorId(req.body?.visitorId);
    if (!visitorId) {
      return res.status(400).json({ success: false, message: 'شناسه بازدیدکننده نامعتبر است.' });
    }

    const result = toggleBlogLike(rawSlug, visitorId);
    res.setHeader('Cache-Control', 'no-store');
    return res.json({
      success: true,
      slug: rawSlug,
      viewsCount: result.viewsCount,
      likesCount: result.likesCount,
      likedByMe: result.likedByMe
    });
  });

  // ==========================================
  // VITE MIDDLEWARE / SPA SERVING
  // ==========================================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Serve hashed static assets with long-lived immutable cache
    const distPath = path.join(process.cwd(), 'dist');
    const indexHtmlPath = path.join(distPath, 'index.html');
    const homeIndexHtmlPath = path.join(distPath, 'index-home.html');
    app.use(precompressedStatic(distPath));
    app.use('/assets', express.static(path.join(distPath, 'assets'), {
      maxAge: '1y',
      immutable: true,
      index: false
    }));
    app.use(express.static(distPath, {
      maxAge: '7d',
      index: false,
      setHeaders: (res, filePath) => {
        const base = path.basename(filePath);
        if (/\.html?$/i.test(base)) {
          res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        } else if (/\.avif$/i.test(base)) {
          res.setHeader('Content-Type', 'image/avif');
          if (/^neon-trading-dashboard-.*-v\d+\.avif$/i.test(base)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        } else if (/^neon-trading-dashboard-.*-v\d+\.webp$/i.test(base)) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      }
    }));

    // SPA Fallback with a short shared-cache window on the static HTML shell.
    // Real client routes get the SPA shell; unknown URLs get a genuine HTTP 404
    // (with X-Robots-Tag noindex) instead of a soft-404 returning 200.
    app.get('*', (req, res) => {
      if (!isKnownSpaRoute(req.path)) {
        res.setHeader('Cache-Control', 'no-cache, must-revalidate');
        res.setHeader('X-Robots-Tag', 'noindex, follow');
        res.status(404).setHeader('Content-Type', 'text/html; charset=utf-8');
        return res.send(NOT_FOUND_HTML);
      }
      const isHome = req.path === '/';
      const htmlPath = isHome && fs.existsSync(homeIndexHtmlPath) ? homeIndexHtmlPath : indexHtmlPath;
      res.setHeader('Cache-Control', 'public, max-age=0, s-maxage=60, stale-while-revalidate=60');
      res.sendFile(htmlPath);
    });
  }

  // Do NOT pass a hostname here: under Apache + Phusion Passenger, PORT is often a
  // Unix socket path rather than an IP port, and forcing '0.0.0.0' would break it.
  app.listen(PORT as any, () => {
    console.log(`Tgex Academy server listening on ${String(PORT)} (local / Apache + Phusion Passenger)`);
  });
}

startServer().catch((e) => {
  console.error('Failed to start server:', e);
});
