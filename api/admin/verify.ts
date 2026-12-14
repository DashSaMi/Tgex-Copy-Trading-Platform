import crypto from 'crypto';

// Validates an admin Bearer token issued by /api/admin/login.
// Self-contained by design: Vercel compiles each api function separately.

const FALLBACK_SESSION_SECRET = 'tgex-admin-session-fallback-v1';

function sessionSecret(): string {
  const configured = (process.env.ADMIN_SESSION_SECRET || '').trim();
  return configured.length > 0 ? configured : FALLBACK_SESSION_SECRET;
}

export default function handler(req: any, res: any) {
  const header = req.headers?.authorization || req.headers?.Authorization || '';
  const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  if (!token) {
    return res.status(401).json({ valid: false });
  }

  try {
    const [data, sig] = token.split('.');
    if (!data || !sig) return res.status(401).json({ valid: false });

    const expectedSig = crypto.createHmac('sha256', sessionSecret()).update(data).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) {
      return res.status(401).json({ valid: false });
    }

    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed?.exp || Date.now() > Number(parsed.exp)) {
      return res.status(401).json({ valid: false });
    }

    return res.json({
      valid: true,
      sub: parsed.sub,
      role: parsed.role,
      expiresAt: new Date(Number(parsed.exp)).toISOString()
    });
  } catch {
    return res.status(401).json({ valid: false });
  }
}
