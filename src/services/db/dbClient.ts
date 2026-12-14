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
  updatedAt: string;
}

const BASE = '/api/db';

async function req<T = any>(path: string, init?: RequestInit): Promise<T | null> {
  try {
    const res = await fetch(`${BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...init
    });
    if (!res.ok) {
      console.warn('[dbClient]', path, 'responded', res.status);
      return null;
    }
    return (await res.json()) as T;
  } catch (e) {
    console.warn('[dbClient] request failed:', path, e);
    return null;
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
  setRankOverride: (key: string, rankId: string) => req('/rank-overrides', { method: 'PUT', body: JSON.stringify({ key, rankId }) })
};
