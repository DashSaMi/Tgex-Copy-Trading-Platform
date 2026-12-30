// ============================================================
// docStore: in-memory mirror of the server `documents` table
// (SQLite/MySQL when a Node backend is present).
//
// It also keeps a per-browser localStorage mirror so the app keeps
// working on static/serverless hosting (e.g. Vercel) where the
// Express + SQLite backend is not available.
// ============================================================
import { dbClient } from './dbClient';

const _docs: Record<string, any> = {};
// Keys written before the server snapshot arrived. Flushed after hydration so a
// pre-hydration write is never silently dropped (the server snapshot wins if it
// already contains the key).
const _pendingWrites: Record<string, any> = {};
let _hydrated = false;
let _serverBacked = false;

const LOCAL_DOC_PREFIX = 'tgex_doc:';

/** Keys that stay in this browser only and are never sent to the server
 *  document store (S-2: no plaintext credentials / browser sessions on server). */
function isLocalOnlyDocKey(key: string): boolean {
  const k = String(key || '').toLowerCase();
  return k === 'user_credentials' || k.startsWith('auth_session') || k.startsWith('user_credential');
}

function canUseLocalStorage(): boolean {
  try {
    return typeof window !== 'undefined' && !!window.localStorage;
  } catch {
    return false;
  }
}

function persistLocalDoc(key: string, value: any): void {
  if (!canUseLocalStorage()) return;
  try {
    if (value === null || value === undefined) {
      window.localStorage.removeItem(`${LOCAL_DOC_PREFIX}${key}`);
    } else {
      window.localStorage.setItem(`${LOCAL_DOC_PREFIX}${key}`, JSON.stringify(value));
    }
  } catch (err) {
    // Quota errors (large ad boards etc.) must never break the UI.
    console.warn('[docStore] localStorage write skipped for', key, err);
  }
}

function loadLocalDocs(): void {
  if (!canUseLocalStorage()) return;
  try {
    const storage = window.localStorage;
    const keys: string[] = [];
    for (let i = 0; i < storage.length; i += 1) {
      const key = storage.key(i);
      if (key && key.startsWith(LOCAL_DOC_PREFIX)) keys.push(key);
    }
    for (const storageKey of keys) {
      const docKey = storageKey.slice(LOCAL_DOC_PREFIX.length);
      try {
        const raw = storage.getItem(storageKey);
        if (raw !== null) _docs[docKey] = JSON.parse(raw);
      } catch {
        storage.removeItem(storageKey);
      }
    }
  } catch {
    // Private mode / storage disabled: fall back to memory only.
  }
}

loadLocalDocs();

export function hydrateDocuments(docs: Record<string, any> | undefined, serverBacked = true): void {
  if (docs && typeof docs === 'object') {
    for (const key of Object.keys(docs)) {
      _docs[key] = docs[key];
      persistLocalDoc(key, docs[key]);
    }
  }
  _hydrated = true;
  _serverBacked = serverBacked;
  if (!serverBacked) {
    // Static hosting: localStorage is the store. Drop the server write buffer.
    for (const key of Object.keys(_pendingWrites)) delete _pendingWrites[key];
    return;
  }
  // Replay any writes that happened before hydration using the final in-memory
  // value (server data if present, otherwise the buffered write).
  const pendingKeys = Object.keys(_pendingWrites);
  for (const key of pendingKeys) {
    delete _pendingWrites[key];
    if (!isLocalOnlyDocKey(key)) void dbClient.putDocument(key, _docs[key]);
  }
}

/** Replace the server-backed document mirror while preserving local-only keys. */
export function replaceDocuments(docs: Record<string, any> | undefined, serverBacked = true): void {
  for (const key of Object.keys(_docs)) {
    if (!isLocalOnlyDocKey(key)) delete _docs[key];
  }
  hydrateDocuments(docs, serverBacked);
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
  // Always mirror to the browser so a static deployment still persists data.
  persistLocalDoc(key, value);
  if (isLocalOnlyDocKey(key)) return;
  if (_serverBacked) {
    void dbClient.putDocument(key, value);
  } else if (!_hydrated) {
    // Buffer the write; it will be persisted once the snapshot is loaded.
    _pendingWrites[key] = value;
  }
}

/** True when this browser holds a persisted document mirror. */
export function hasLocalDocuments(): boolean {
  return Object.keys(_docs).length > 0;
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
