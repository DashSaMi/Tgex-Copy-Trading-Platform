import { PLATFORM_MODE_CONFIG } from '../config/platformMode';

export interface CallexUserSummary {
  email: string;
  total_deposits: number;
  total_copytrade_profit: number;
  total_balance: number;
}

export interface CallexSummaryResponse {
  success: boolean;
  configured: boolean;
  registered: boolean;
  mode?: 'live' | 'weekly';
  syncedAt: string;
  data: CallexUserSummary;
  message?: string;
}

export interface CallexStatusResponse {
  connected: boolean;
  mockMode: boolean;
  configured: boolean;
  endpoint: string;
  maskedToken: string;
  lastSyncAt: string | null;
  lastSyncCount: number;
  recentEvents?: Array<{
    timestamp: string;
    action: string;
    detail: string;
    status: 'success' | 'warning';
  }>;
  message: string;
}

export interface CallexBatchSyncResultItem {
  email: string;
  registered: boolean;
  total_deposits: number;
  total_copytrade_profit: number;
  total_balance: number;
}

export interface CallexBatchSyncResponse {
  success: boolean;
  configured: boolean;
  syncedAt: string;
  results: CallexBatchSyncResultItem[];
  message?: string;
}

class CallexService {
  async getStatus(): Promise<CallexStatusResponse> {
    try {
      const res = await fetch(PLATFORM_MODE_CONFIG.CALLEX_PROXY_STATUS_URL);
      if (!res.ok) {
        throw new Error(`Status HTTP ${res.status}`);
      }
      return await res.json();
    } catch {
      return {
        connected: false,
        mockMode: true,
        configured: false,
        endpoint: 'https://callex.exchange/api/v1/user/summary',
        maskedToken: 'UNCONFIGURED',
        lastSyncAt: null,
        lastSyncCount: 0,
        recentEvents: [],
        message: 'Exchange proxy unreachable'
      };
    }
  }

  async fetchUserSummary(
    email: string,
    options?: { mode?: 'live' | 'weekly'; adminToken?: string }
  ): Promise<CallexSummaryResponse> {
    const cleanEmail = (email || '').trim().toLowerCase();
    if (!cleanEmail || !cleanEmail.includes('@')) {
      return {
        success: false,
        configured: false,
        registered: false,
        syncedAt: new Date().toISOString(),
        data: {
          email: cleanEmail,
          total_deposits: 0,
          total_copytrade_profit: 0,
          total_balance: 0
        },
        message: 'Invalid email address'
      };
    }

    try {
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (options?.adminToken) headers.Authorization = `Bearer ${options.adminToken}`;
      const res = await fetch(PLATFORM_MODE_CONFIG.CALLEX_PROXY_SUMMARY_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          email: cleanEmail,
          ...(options?.mode ? { mode: options.mode } : {})
        })
      });
      const json = await res.json();
      if (!res.ok) {
        return {
          success: false,
          configured: Boolean(json?.configured),
          registered: false,
          syncedAt: new Date().toISOString(),
          data: {
            email: cleanEmail,
            total_deposits: 0,
            total_copytrade_profit: 0,
            total_balance: 0
          },
          message: json?.message || 'Callex summary lookup failed'
        };
      }
      return json;
    } catch {
      return {
        success: false,
        configured: false,
        registered: false,
        syncedAt: new Date().toISOString(),
        data: {
          email: cleanEmail,
          total_deposits: 0,
          total_copytrade_profit: 0,
          total_balance: 0
        },
        message: 'Network error communicating with Callex proxy'
      };
    }
  }

  async syncUsersBatch(emails: string[], adminToken: string): Promise<CallexBatchSyncResponse> {
    if (!adminToken) {
      return {
        success: false,
        configured: false,
        syncedAt: new Date().toISOString(),
        results: [],
        message: 'Admin authorization token is required'
      };
    }

    try {
      const res = await fetch(PLATFORM_MODE_CONFIG.CALLEX_PROXY_BATCH_SYNC_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${adminToken}`
        },
        body: JSON.stringify({ emails })
      });
      const json = await res.json();
      if (!res.ok) {
        return {
          success: false,
          configured: Boolean(json?.configured),
          syncedAt: new Date().toISOString(),
          results: [],
          message: json?.message || `HTTP ${res.status}`
        };
      }
      return json;
    } catch {
      return {
        success: false,
        configured: false,
        syncedAt: new Date().toISOString(),
        results: [],
        message: 'Network error during batch Callex sync'
      };
    }
  }
}

export const callexService = new CallexService();
