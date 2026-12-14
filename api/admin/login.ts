import crypto from 'crypto';

// Server-side admin authentication for serverless hosting (Vercel).
// Mirrors the Express route in server.ts so the admin console works even
// though the long-running Express server is not used on Vercel.
//
// Configure ADMIN_EMAIL / ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) and
// ADMIN_SESSION_SECRET in the Vercel project environment variables.
//
// This file is intentionally self-contained: Vercel compiles each function
// entry separately, so cross-file imports between api functions are avoided.

const DEFAULT_ADMIN_EMAIL = 'admin-tgex-secrect12345@gmail.me';
const DEFAULT_ADMIN_PASSWORD_HASH =
  'c55672687d92aefeca375ad950312c5a:432398ef6f78e2c5c3c5f0def8d00534dbeae4eaea4e6a64796599ef0bf3abfca48e3d3312e21b404fd10fd18892328d83dff6f87ab18a0b9e5d21c849b103d9';

// Stable fallback so a token stays valid when the next request lands on a
// different serverless instance. Override with ADMIN_SESSION_SECRET.
const FALLBACK_SESSION_SECRET = 'tgex-admin-session-fallback-v1';

function sessionSecret(): string {
  const configured = (process.env.ADMIN_SESSION_SECRET || '').trim();
  return configured.length > 0 ? configured : FALLBACK_SESSION_SECRET;
}

function signAdminToken(payload: { sub: string; role: string; exp: number }): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', sessionSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifyScryptPassword(attempt: string, storedSaltHash: string): boolean {
  const parts = storedSaltHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  try {
    const derived = crypto.scryptSync(attempt, salt, 64);
    const expectedBuf = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expectedBuf.length) return false;
    return crypto.timingSafeEqual(derived, expectedBuf);
  } catch {
    return false;
  }
}

export default function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const { identifier, password } = req.body || {};
  if (typeof identifier !== 'string' || typeof password !== 'string' || !identifier.trim() || !password) {
    return res.status(400).json({ success: false, message: 'لطفاً شناسه مدیریت و کلمه عبور را وارد کنید.' });
  }

  const cleanIdentifier = identifier.trim().toLowerCase();
  const expectedEmail = (process.env.ADMIN_EMAIL || DEFAULT_ADMIN_EMAIL).trim().toLowerCase();

  if (cleanIdentifier !== expectedEmail) {
    return res.status(401).json({
      success: false,
      message: 'حساب مدیریتی با این مشخصات یافت نشد یا دسترسی غیرمجاز است.'
    });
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
    return res.status(401).json({ success: false, message: 'رمز عبور وارد شده نادرست یا غیر معتبر است.' });
  }

  const expiresAtMs = Date.now() + 8 * 60 * 60 * 1000;
  const token = signAdminToken({ sub: expectedEmail, role: 'super_admin', exp: expiresAtMs });
  const nowFormatted = new Date().toISOString().replace('T', ' ').slice(0, 16);

  return res.json({
    success: true,
    token,
    expiresAt: new Date(expiresAtMs).toISOString(),
    admin: {
      id: 'ADM-001',
      email: expectedEmail,
      username: 'tgex_super_admin',
      fullName: 'مدیر ارشد سامانه (Super Admin)',
      role: 'super_admin',
      roleTitle: 'مدیر ارشد پلتفرم',
      status: 'active',
      lastLogin: nowFormatted,
      createdAt: '2025-01-01',
      avatar: 'SA',
      permissionLevel: 'delete',
      allowedTabs: [
        'dashboard', 'users', 'withdrawals', 'network', 'levels',
        'ranks', 'commissions', 'copy-trading', 'api', 'cms', 'blog',
        'notifications', 'audit-logs', 'admins', 'roles', 'settings'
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
    }
  });
}
