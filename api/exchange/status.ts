// GET /api/exchange/status — reports whether the server-side Callex API
// credentials are configured. Never exposes the secret itself.
export default function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ success: false, message: 'Method not allowed' });
  }

  const token = (process.env.EXCHANGE_API_KEY || process.env.EXCHANGE_API_SECRET || '').trim();
  const endpoint = (process.env.EXCHANGE_API_URL || 'https://callex.exchange/api/v1/user/summary').trim();
  const configured = token.length > 0;
  const maskedToken = token.length > 8
    ? `${token.slice(0, 4)}••••••••••••••••${token.slice(-4)}`
    : token.length > 0
    ? '••••••••'
    : 'UNCONFIGURED';

  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    connected: configured,
    mockMode: !configured,
    configured,
    endpoint,
    maskedToken,
    lastSyncAt: null,
    lastSyncCount: 0,
    recentEvents: [],
    message: configured ? 'Live Callex API Gateway Active' : 'Callex API Token Pending Configuration'
  });
}
