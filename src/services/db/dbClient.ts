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
  // Admin tokens take precedence so admin console calls work even if a member
  // session is also present in this browser.
  return adminToken || authToken;
}

/** Member-scoped token for endpoints that require the member's own identity. */
export function getUserAuthToken(): string | null {
  return authToken || adminToken;
}

export function hasAdminToken(): boolean {
  return !!adminToken;
}

async function req<T = any>(path: string, init?: RequestInit, tokenOverride?: string | null): Promise<T | null> {
  const res = await reqFull<T>(path, init, tokenOverride);
  return res.ok ? res.body : null;
}

/** Like `req` but keeps the status + parsed error body for user-facing feedback. */
async function reqFull<T = any>(path: string, init?: RequestInit, tokenOverride?: string | null): Promise<{ ok: boolean; status: number; body: any }> {
  try {
    const headers: Record<string, string> = { 'Content-Type': 'application/json', ...(init?.headers as Record<string, string> | undefined) };
    const token = tokenOverride !== undefined ? tokenOverride : getAuthToken();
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
  publicContent: () => reqFull('/public'),
  snapshot: () => req<DbSnapshotPayload>('/snapshot'),
  getUser: (id: string) => req(`/users/${encodeURIComponent(id)}`),
  pushUsers: (users: any[]) => req('/users', { method: 'PUT', body: JSON.stringify({ users }) }),
  pushUser: (user: any) => req('/users', { method: 'POST', body: JSON.stringify(user) }),
  deleteUser: (id: string) => req(`/users/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  adminUpdateUser: (id: string, patch: Record<string, any>) =>
    reqFull(`/users/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  updateMe: (patch: Record<string, any>) =>
    reqFull('/me', { method: 'PATCH', body: JSON.stringify(patch) }, getUserAuthToken()),
  setMyRank: (rankId: string) =>
    reqFull('/me/rank', { method: 'POST', body: JSON.stringify({ rankId }) }, getUserAuthToken()),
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
  pushWithdrawal: (w: any) => reqFull('/withdrawals', { method: 'POST', body: JSON.stringify(w) }, getUserAuthToken()),
  pushWithdrawals: (withdrawals: any[]) => req('/withdrawals', { method: 'PUT', body: JSON.stringify({ withdrawals }) }),
  getDocuments: () => req('/documents'),
  putDocument: (key: string, value: any) => req(`/documents/${encodeURIComponent(key)}`, { method: 'PUT', body: JSON.stringify({ value }) }),
  putDocuments: (documents: Record<string, any>) => req('/documents', { method: 'PUT', body: JSON.stringify({ documents }) }),
  setRankOverride: (key: string, rankId: string) => req('/rank-overrides', { method: 'PUT', body: JSON.stringify({ key, rankId }) }),

  // ---- Commission levels / platform settings / ranks ----
  updateCommissionLevel: (levelNumber: number, ratePercent: number) =>
    reqFull(`/commission-levels/${encodeURIComponent(String(levelNumber))}`, { method: 'PUT', body: JSON.stringify({ ratePercent }) }),
  getSettings: () => reqFull('/settings'),
  saveSettings: (patch: Record<string, string>) =>
    reqFull('/settings', { method: 'PUT', body: JSON.stringify(patch) }),
  getRanks: () => reqFull('/ranks'),
  saveRank: (id: string, patch: Record<string, any>) =>
    reqFull(`/ranks/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(patch) }),

  // ---- Support tickets ----
  getTickets: () => reqFull('/tickets'),
  createTicket: (payload: any) => reqFull('/tickets', { method: 'POST', body: JSON.stringify(payload) }, getUserAuthToken()),
  createPublicTicket: (payload: any) => reqFull('/tickets/public', { method: 'POST', body: JSON.stringify(payload) }),
  addTicketMessage: (id: string, message: string) =>
    reqFull(`/tickets/${encodeURIComponent(id)}/messages`, { method: 'POST', body: JSON.stringify({ message }) }),
  endTicket: (id: string) => reqFull(`/tickets/${encodeURIComponent(id)}/end`, { method: 'POST', body: JSON.stringify({}) }),
  rateTicket: (id: string, points: number) =>
    reqFull(`/tickets/${encodeURIComponent(id)}/rate`, { method: 'POST', body: JSON.stringify({ points }) }),

  // ---- Admin accounts registry ----
  getAdminAccounts: () => reqFull('/admin-accounts'),
  createAdminAccount: (payload: any) => reqFull('/admin-accounts', { method: 'POST', body: JSON.stringify(payload) }),
  setAdminAccountStatus: (id: string, status: 'active' | 'inactive') =>
    reqFull(`/admin-accounts/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ status }) }),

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
  }): Promise<{ ok: boolean; emailExists?: boolean; data?: { token: string; expiresAt: string; user: { id: string; email: string; role: string } } } | null> => {
    try {
      const res = await fetch('/api/auth/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const body: any = await res.json().catch(() => null);
      if (res.status === 409) return { ok: false, emailExists: true };
      if (!res.ok || !body?.success) return { ok: false };
      setAuthToken(body.token);
      return { ok: true, data: body as { token: string; expiresAt: string; user: { id: string; email: string; role: string } } };
    } catch {
      return null;
    }
  },
  /** Public signup pre-checks from SQL: email/username availability + sponsor lookup. */
  checkSignup: async (params: { email?: string; username?: string; sponsorCode?: string }): Promise<{
    emailRegistered?: boolean;
    usernameTaken?: boolean;
    sponsor?: {
      found: boolean;
      isAdminReferral?: boolean;
      id?: string;
      fullName?: string;
      level?: string;
      rank?: string;
      placementStatus?: string;
      globalPosition?: string;
      placementDepth?: number | null;
    };
  } | null> => {
    try {
      const qs = new URLSearchParams();
      if (params.email) qs.set('email', params.email);
      if (params.username) qs.set('username', params.username);
      if (params.sponsorCode) qs.set('sponsorCode', params.sponsorCode);
      const q = qs.toString();
      if (!q) return null;
      const res = await fetch(`/api/auth/check-signup?${q}`);
      const body: any = await res.json().catch(() => null);
      if (!res.ok || !body?.success) return null;
      return body;
    } catch {
      return null;
    }
  },
  resetPasswordResult: async (email: string, newPassword: string): Promise<{ ok: boolean; status: number; body: any }> => {
    try {
      const res = await fetch('/api/auth/reset-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, newPassword })
      });
      const body: any = await res.json().catch(() => null);
      return { ok: res.ok && !!body?.success, status: res.status, body };
    } catch {
      return { ok: false, status: 0, body: null };
    }
  },
  resetPassword: async (email: string, newPassword: string) => {
    const result = await dbClient.resetPasswordResult(email, newPassword);
    return result.ok;
  },
  changePassword: async (currentPassword: string, newPassword: string) => {
    const token = getUserAuthToken();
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
  placementOptions: () => reqFull('/placement/options', undefined, getUserAuthToken()),
  placementPending: () => reqFull('/placement/pending', undefined, getUserAuthToken()),
  assignPlacement: (payload: { targetUserId: string; parentId?: string; level?: number; requestId: string; override?: boolean; reason?: string }) =>
    reqFull('/placement/assign', { method: 'POST', body: JSON.stringify(payload) }, getUserAuthToken()),
  adminAssignPlacement: (payload: { targetUserId: string; parentId?: string; level?: number; requestId: string; override?: boolean; reason?: string }) =>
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
