const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

interface Summary {
  configured: boolean;
  registered: boolean;
  email: string;
  total_deposits: number;
  total_copytrade_profit: number;
  total_balance: number;
  message?: string;
}

async function fetchCallexUserSummary(email: string): Promise<Summary> {
  const cleanEmail = email.trim().toLowerCase();
  const token = (process.env.EXCHANGE_API_KEY || process.env.EXCHANGE_API_SECRET || '').trim();
  const endpoint = (process.env.EXCHANGE_API_URL || 'https://callex.exchange/api/v1/user/summary').trim();

  if (!token) {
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
        Accept: 'application/json',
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
}

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const { email } = req.body || {};
  if (typeof email !== 'string' || !EMAIL_REGEX.test(email.trim())) {
    return res.status(400).json({
      success: false,
      configured: Boolean((process.env.EXCHANGE_API_KEY || process.env.EXCHANGE_API_SECRET || '').trim()),
      registered: false,
      message: 'Valid email address is required.'
    });
  }

  const cleanEmail = email.trim().toLowerCase();
  const summary = await fetchCallexUserSummary(cleanEmail);
  const syncedAt = new Date().toISOString();

  return res.json({
    success: true,
    configured: summary.configured,
    registered: summary.registered,
    syncedAt,
    data: {
      email: summary.email,
      total_deposits: summary.total_deposits,
      total_copytrade_profit: summary.total_copytrade_profit,
      total_balance: summary.total_balance
    },
    message: summary.message
  });
}
