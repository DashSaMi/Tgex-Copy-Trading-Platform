// ============================================================
// docStore: in-memory mirror of the server `documents` table
// (backed by SQLite now / MySQL later). Lets services keep their
// synchronous signatures while persisting to SQL instead of
// localStorage.
// ============================================================
import { dbClient } from './dbClient';

const _docs: Record<string, any> = {};
// Keys written before the server snapshot arrived. Flushed after hydration so a
// pre-hydration write is never silently dropped (the server snapshot wins if it
// already contains the key).
const _pendingWrites: Record<string, any> = {};
let _hydrated = false;

export function hydrateDocuments(docs: Record<string, any> | undefined): void {
  if (docs && typeof docs === 'object') {
    for (const key of Object.keys(docs)) _docs[key] = docs[key];
  }
  _hydrated = true;
  // Replay any writes that happened before hydration using the final in-memory
  // value (server data if present, otherwise the buffered write).
  const pendingKeys = Object.keys(_pendingWrites);
  for (const key of pendingKeys) {
    delete _pendingWrites[key];
    void dbClient.putDocument(key, _docs[key]);
  }
}

export function isDocStoreHydrated(): boolean {
  return _hydrated;
}

export function hasDoc(key: string): boolean {
  return Object.prototype.hasOwnProperty.call(_docs, key);
}

export function getDoc<T>(key: string, fallback: T): T {
  return hasDoc(key) ? (_docs[key] as T) : fallback;
}

export function setDoc(key: string, value: any): void {
  _docs[key] = value;
  if (_hydrated) {
    void dbClient.putDocument(key, value);
  } else {
    // Buffer the write; it will be persisted once the snapshot is loaded.
    _pendingWrites[key] = value;
  }
}

// ============================================================
// Per-client session scoping
// Each browser profile keeps its own login session. A stable client id
// (device-scoped, not business data) is stored in localStorage so two
// different Chrome profiles never share the same logged-in account.
// ============================================================
const CLIENT_ID_STORAGE_KEY = 'tgex_client_id';
export const SESSION_DOC_PREFIX = 'auth_session';

export function getClientId(): string {
  try {
    let id = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    if (!id) {
      id = 'c' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
      localStorage.setItem(CLIENT_ID_STORAGE_KEY, id);
    }
    return id;
  } catch {
    return 'shared';
  }
}

/** The SQL document key that holds THIS client's auth session. */
export function getSessionDocKey(): string {
  return `${SESSION_DOC_PREFIX}_${getClientId()}`;
}

/** Null out every stored session that belongs to the given user (all clients). */
export function clearSessionsForUser(email?: string, userId?: string): void {
  const targetEmail = (email || '').toLowerCase();
  if (!targetEmail && !userId) return;
  for (const key of Object.keys(_docs)) {
    if (!key.startsWith(SESSION_DOC_PREFIX)) continue;
    const session = _docs[key];
    if (!session || !session.user) continue;
    const matchesEmail = !!targetEmail && String(session.user.email || '').toLowerCase() === targetEmail;
    const matchesId = !!userId && session.user.id === userId;
    if (matchesEmail || matchesId) setDoc(key, null);
  }
}
