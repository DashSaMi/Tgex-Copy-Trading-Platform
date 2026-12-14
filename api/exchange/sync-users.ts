import crypto from 'crypto';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const FALLBACK_SESSION_SECRET = 'tgex-admin-session-fallback-v1';

function sessionSecret(): string {
  const configured = (process.env.ADMIN_SESSION_SECRET || '').trim();
  return configured.length > 0 ? configured : FALLBACK_SESSION_SECRET;
}

interface Summary {
  email: string;
  registered: boolean;
  total_deposits: number;
  total_copytrade_profit: number;
  total_balance: number;
}

function isAuthorized(req: any): boolean {
  const header = req.headers?.authorization || '';
  if (typeof header !== 'string' || !header.startsWith('Bearer ')) return false;
  const token = header.slice(7).trim();
  if (!token) return false;

  try {
    const [data, sig] = token.split('.');
    if (!data || !sig) return false;
    const expectedSig = crypto.createHmac('sha256', sessionSecret()).update(data).digest('base64url');
    const sigBuf = Buffer.from(sig);
    const expectedBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expectedBuf.length || !crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    return Boolean(parsed?.exp && Date.now() <= Number(parsed.exp));
  } catch {
    return false;
  }
}

async function fetchCallexUserSummary(email: string): Promise<Summary> {
  const cleanEmail = email.trim().toLowerCase();
  const token = (process.env.EXCHANGE_API_KEY || process.env.EXCHANGE_API_SECRET || '').trim();
  const endpoint = (process.env.EXCHANGE_API_URL || 'https://callex.exchange/api/v1/user/summary').trim();

  if (!token) {
    return {
      email: cleanEmail,
      registered: false,
      total_deposits: 0,
      total_copytrade_profit: 0,
      total_balance: 0
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 10000);

  try {
    const formData = new FormData();
    formData.append('email', cleanEmail);

    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { Accept: 'application/json', 'x-token': token },
      body: formData,
      signal: controller.signal
    });
    const payload: any = await response.json().catch(() => null);

    if (!response.ok || !payload?.success || !payload?.data) {
      return {
        email: cleanEmail,
        registered: false,
        total_deposits: 0,
        total_copytrade_profit: 0,
        total_balance: 0
      };
    }

    const deposits = Math.max(0, Number(payload.data.total_deposits) || 0);
    const copyProfit = Math.max(0, Number(payload.data.total_copytrade_profit) || 0);
    return {
      email: (payload.data.email || cleanEmail).toString().trim().toLowerCase(),
      registered: true,
      total_deposits: Math.round(deposits * 100) / 100,
      total_copytrade_profit: Math.round(copyProfit * 100) / 100,
      total_balance: Math.round((deposits + copyProfit) * 100) / 100
    };
  } catch {
    return {
      email: cleanEmail,
      registered: false,
      total_deposits: 0,
      total_copytrade_profit: 0,
      total_balance: 0
    };
  } finally {
    clearTimeout(timeoutId);
  }
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  if (!isAuthorized(req)) {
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
        .map(e => e.trim().toLowerCase())
    )
  ).slice(0, 200);

  const results: Summary[] = [];
  const BATCH_SIZE = 5;
  for (let i = 0; i < uniqueEmails.length; i += BATCH_SIZE) {
    const slice = uniqueEmails.slice(i, i + BATCH_SIZE);
    const batchRes = await Promise.all(slice.map(email => fetchCallexUserSummary(email)));
    results.push(...batchRes);
  }

  const configured = Boolean((process.env.EXCHANGE_API_KEY || process.env.EXCHANGE_API_SECRET || '').trim());
  return res.json({
    success: true,
    configured,
    syncedAt: new Date().toISOString(),
    results
  });
}
