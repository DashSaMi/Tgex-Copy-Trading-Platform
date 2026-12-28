// ============================================================
// Client for the server-side SQL store (/api/db/*).
// The server (SQLite/MySQL) is the single source of truth; this
// module is the only place the browser talks to it. No data is
// persisted in localStorage.
// ============================================================

export interface DbSnapshotPayload {
  users: any[];
  withdrawals: any[];
  commissionLevels: any[];
  deletedKeys: string[];
  rankOverrides?: Record<string, string>;
  documents?: Record<string, any>;
  matrixPolicy?: { basis: 'sponsor' | 'placement'; compression: boolean; rollUp: boolean; windowLevels: number };
  positioningRules?: any[];
  commissionPeriods?: any[];
  updatedAt: string;
}

const BASE = '/api/db';

/** Server-issued user session token (placement endpoints require it). */
let authToken: string | null = null;
/** Server-issued admin token (set by adminAuthService; never stored in localStorage). */
let adminToken: string | null = null;

export function setAuthToken(token: string | null): void {
  authToken = token && token.trim() ? token.trim() : null;
}

export function setAdminToken(token: string | null): void {
  adminToken = token && token.trim() ? token.trim() : null;
}

export function getAuthToken(): string | null {
  return authToken || adminToken;
}

async function req<T = any>(path: string, init?: RequestInit): Promise<T | null> {
  const res = await reqFull<T>(path, init);
  return res.ok ? res.body : null;
}

/** Like `req` but keeps the status + parsed error body for user-facing feedback. */
async function reqFull<T = any>(path: string, init?: RequestInit): Promise<{ ok: boolean; status: number; body: any }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init?.headers as Record<string, string> | undefined) };
    const token = getAuthToken();
    if (token) headers.Authorization = `Bearer ${token}`;
    const res = await fetch(`${BASE}${path}`, { ...init, headers });
    let body: any = null;
    try {
      body = await res.json();
    } catch {
      body = null;
    }
    if (!res.ok) {
      console.warn('[dbClient]', path, 'responded', res.status);
    }
    return { ok: res.ok, status: res.status, body };
  } catch (e) {
    console.warn('[dbClient] request failed:', path, e);
    return { ok: false, status: 0, body: null };
  }
}

export const dbClient = {
  health: () => req('/health'),
  snapshot: () => req<DbSnapshotPayload>('/snapshot'),
  getUser: (id: string) => req(`/users/${encodeURIComponent(id)}`),
  pushUsers: (users: any[]) => req('/users', { method: 'PUT', body: JSON.stringify({ users }) }),
  pushUser: (user: any) => req('/users', { method: 'POST', body: JSON.stringify(user) }),
  deleteUser: (id: string) => req(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  restoreUsers: (keys: string[]) => req('/users/restore', { method: 'POST', body: JSON.stringify({ keys }) }),
  network: (id: string) => req(`/users/${encodeURIComponent(id)}/network`),
  ledger: (beneficiary?: string, period?: string) => {
    const qs = new URLSearchParams();
    if (beneficiary) qs.set('beneficiary', beneficiary);
    if (period) qs.set('period', period);
    const q = qs.toString();
    return req(`/ledger${q ? `?${q}` : ''}`);
  },
  recalculate: () => req<DbSnapshotPayload>('/recalculate', { method: 'POST' }),
  applyCallex: (payload: any) => req('/callex/apply', { method: 'POST', body: JSON.stringify(payload) }),
  resolveCallexPending: (email: string, action: 'accept' | 'dismiss') =>
    req('/callex/resolve-pending', { method: 'POST', body: JSON.stringify({ email, action }) }),
  seedTestBalance: (payload: any) => req('/callex/test-seed', { method: 'POST', body: JSON.stringify(payload) }),
  getWithdrawals: () => req('/withdrawals'),
  pushWithdrawal: (w: any) => req('/withdrawals', { method: 'POST', body: JSON.stringify(w) }),
  pushWithdrawals: (withdrawals: any[]) => req('/withdrawals', { method: 'PUT', body: JSON.stringify({ withdrawals }) }),
  getDocuments: () => req('/documents'),
  putDocument: (key: string, value: any) => req(`/documents/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify({ value }) }),
  putDocuments: (documents: Record<string, any>) => req('/documents', { method: 'PUT', body: JSON.stringify({ documents }) }),
  setRankOverride: (key: string, rankId: string) => req('/rank-overrides', { method: 'PUT', body: JSON.stringify({ key, rankId }) }),

  // ---- User session foundation (server-issued Bearer token) ----
  createSession: async (email: string, password: string) => {
    try {
      const res = await fetch('/api/auth/session', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password })
      });
      const body: any = await res.json().catch(() => null);
      if (!res.ok || !body?.success) return null;
      setAuthToken(body.token);
      return body as { token: string; expiresAt: string; user: { id: string; email: string; role: string } };
    } catch {
      return null;
    }
  },
  registerAccount: async (payload: {
    id: string;
    email: string;
    password: string;
    fullName?: string;
    username?: string;
    sponsorId?: string;
    sponsorName?: string;
  }) => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body: any = await res.json().catch(() => null);
      if (!res.ok || !body?.success) return null;
      setAuthToken(body.token);
      return body as { token: string; expiresAt: string; user: { id: string; email: string; role: string } };
    } catch {
      return null;
    }
  },
  resetPassword: async (email: string, newPassword: string) => {
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, newPassword })
      });
      const body: any = await res.json().catch(() => null);
      return res.ok && !!body?.success;
    } catch {
      return false;
    }
  },
  changePassword: async (currentPassword: string, newPassword: string) => {
    const token = getAuthToken();
    if (!token) return false;
    try {
      const res = await fetch('/api/auth/password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ currentPassword, newPassword })
      });
      const body: any = await res.json().catch(() => null);
      return res.ok && !!body?.success;
    } catch {
      return false;
    }
  },
  logoutSession: async () => {
    try {
      if (authToken) {
        await fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${authToken}` } });
      }
    } catch {
      /* ignore */
    }
    setAuthToken(null);
    setAdminToken(null);
  },

  // ---- Positioning ----
  placementOptions: () => reqFull('/placement/options'),
  placementPending: () => reqFull('/placement/pending'),
  assignPlacement: (payload: { targetUserId: string; parentId?: string; level?: number; requestId: string; override?: boolean; reason?: string }) =>
    reqFull('/placement/assign', { method: 'POST', body: JSON.stringify(payload) }),
  placementHistory: (userId: string) => reqFull(`/placement/history/${encodeURIComponent(userId)}`),
  placementRules: () => reqFull('/placement/rules'),
  savePlacementRule: (rule: any) => reqFull('/placement/rules', { method: 'PUT', body: JSON.stringify(rule) }),
  deletePlacementRule: (id: string) => reqFull(`/placement/rules/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  placementPolicy: () => reqFull('/placement/policy'),
  savePlacementPolicy: (patch: { basis?: string; compression?: boolean; rollUp?: boolean; windowLevels?: number; reassignEnabled?: boolean }) =>
    reqFull('/placement/policy', { method: 'PUT', body: JSON.stringify(patch) }),
  commissionPeriods: () => reqFull('/commissions/periods'),
  finalizePeriod: (periodKey: string, note?: string) =>
    reqFull(`/commissions/periods/${encodeURIComponent(periodKey)}/finalize`, { method: 'POST', body: JSON.stringify({ note }) })
};
