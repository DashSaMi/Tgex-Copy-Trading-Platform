// ============================================================
// notificationService: a per-user activity log for the navbar bell.
//
// Storage: the existing docStore (`documents` table, server-backed SQL)
// keyed per user, so the history survives reloads and is restored when the
// user logs back in. The visible list is only shown for the logged-in user,
// so it is effectively empty whenever nobody is signed in.
// ============================================================
import { getDoc, setDoc } from './db/docStore';

export type NotificationCategory = 'account' | 'financial' | 'network' | 'academy';
export type NotificationTone = 'info' | 'success' | 'warning' | 'danger';

export interface UserNotification {
  id: string;
  category: NotificationCategory;
  tone: NotificationTone;
  title: string;
  message: string;
  /** Target PageId the item navigates to when clicked (optional). */
  actionPage?: string;
  createdAt: string;
  isRead: boolean;
}

export type NewNotification = Pick<UserNotification, 'category' | 'tone' | 'title' | 'message'> &
  Partial<Pick<UserNotification, 'actionPage'>>;

const KEY_PREFIX = 'user_notifications_v1_';
const EVENT = 'tgex_notifications_updated';
const MAX_PER_USER = 100;

function cleanUserKey(userId: string): string {
  return String(userId || '').trim().toLowerCase().replace(/^usr_/, '').replace(/^dx-/, '').replace(/^tgex-/, '');
}

function storageKey(userId: string): string {
  const clean = cleanUserKey(userId);
  return KEY_PREFIX + (clean || String(userId || '').trim());
}

function legacyStorageKeys(userId: string): string[] {
  const raw = String(userId || '').trim();
  const clean = cleanUserKey(userId);
  if (!raw) return [];
  return Array.from(new Set([
    KEY_PREFIX + raw,
    clean ? KEY_PREFIX + `usr_${clean}` : '',
    clean ? KEY_PREFIX + `dx-${clean}` : ''
  ].filter(Boolean)));
}

function emit(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(EVENT));
}

function readAll(userId: string): UserNotification[] {
  if (!userId) return [];
  const raw = getDoc<UserNotification[]>(storageKey(userId), []);
  if (Array.isArray(raw) && raw.length > 0) return raw;
  for (const key of legacyStorageKeys(userId)) {
    const legacy = getDoc<UserNotification[]>(key, []);
    if (Array.isArray(legacy) && legacy.length > 0) return legacy;
  }
  return Array.isArray(raw) ? raw : [];
}

function writeAll(userId: string, list: UserNotification[]): void {
  if (!userId) return;
  setDoc(storageKey(userId), list);
  emit();
}

export const notificationService = {
  EVENT,

  list(userId?: string | null): UserNotification[] {
    if (!userId) return [];
    return readAll(userId);
  },

  unreadCount(userId?: string | null): number {
    return this.list(userId).filter((n) => !n.isRead).length;
  },

  add(userId: string | undefined | null, payload: NewNotification): void {
    if (!userId) return;
    const item: UserNotification = {
      id: 'ntf_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      isRead: false,
      createdAt: new Date().toISOString(),
      ...payload
    };
    writeAll(userId, [item, ...readAll(userId)].slice(0, MAX_PER_USER));
  },

  markRead(userId: string | undefined | null, id: string): void {
    if (!userId) return;
    writeAll(userId, readAll(userId).map((n) => (n.id === id ? { ...n, isRead: true } : n)));
  },

  markAllRead(userId: string | undefined | null): void {
    if (!userId) return;
    writeAll(userId, readAll(userId).map((n) => ({ ...n, isRead: true })));
  },

  clear(userId: string | undefined | null): void {
    if (!userId) return;
    writeAll(userId, []);
  }
};
