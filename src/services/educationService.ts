// ============================================================
// آموزش‌ها (Education center) client.
// Rank filtering is enforced by the SERVER (/api/education/content);
// this module only transports requests and the admin CRUD calls.
// ============================================================
import { getClientId } from './db/docStore';
import { getAuthToken } from './db/dbClient';
import { adminAuthService } from './adminAuthService';
import { RANK_DISPLAY_NAMES, RANK_TIER_ORDER } from './db/commissionEngine';

export type EducationType = 'video' | 'pdf';
export type EducationSource = 'upload' | 'link';
export type EducationUploadKind = EducationType | 'image';

export interface EducationItem {
  id: string;
  title: string;
  description: string;
  titleEn: string;
  descriptionEn: string;
  coverImage: string;
  type: EducationType;
  source: EducationSource;
  url: string;
  rankIds: string[];
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** Sentinel rank id that makes an item visible to every rank. */
export const GLOBAL_RANK_ID = 'global';

/** Shown to visitors who are not logged in. */
export const LOGIN_REQUIRED_MESSAGE = 'برای دیدن محتوای این صفحه ورود کنید';

/** Selectable ranks (contractual order) for the admin rank-selection field. */
export const EDUCATION_RANKS: Array<{ id: string; label: string }> = Object.keys(RANK_TIER_ORDER)
  .sort((a, b) => RANK_TIER_ORDER[a] - RANK_TIER_ORDER[b])
  .map(id => ({ id, label: RANK_DISPLAY_NAMES[id] || id }));

export interface EducationFetchResult {
  success: boolean;
  items: EducationItem[];
  rankId?: string;
  rankName?: string;
  message?: string;
  /** True when the request failed because the visitor is not logged in. */
  unauthorized?: boolean;
}

/** Rank-filtered fetch — the server returns only what the viewer may see. */
export async function fetchEducationForCurrentUser(): Promise<EducationFetchResult> {
  try {
    const token = getAuthToken();
    const res = await fetch('/api/education/content', {
      headers: {
        'x-tgex-client-id': getClientId(),
        ...(token ? { Authorization: `Bearer ${token}` } : {})
      }
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return {
        success: false,
        items: [],
        unauthorized: res.status === 401,
        message: data?.message || LOGIN_REQUIRED_MESSAGE
      };
    }
    return {
      success: true,
      items: Array.isArray(data.data) ? data.data : [],
      rankId: data.rankId,
      rankName: data.rankName
    };
  } catch {
    return { success: false, items: [], message: 'خطا در دریافت محتوای آموزشی.' };
  }
}

function adminHeaders(): Record<string, string> {
  return {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${adminAuthService.getSession()?.token || ''}`
  };
}

export async function adminListEducation(): Promise<{ success: boolean; items: EducationItem[]; message?: string }> {
  try {
    const res = await fetch('/api/admin/education', { headers: adminHeaders() });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, items: [], message: data?.message };
    }
    return { success: true, items: Array.isArray(data.data) ? data.data : [] };
  } catch {
    return { success: false, items: [], message: 'خطا در دریافت لیست محتوا.' };
  }
}

export interface EducationPayload {
  id?: string;
  title: string;
  description?: string;
  titleEn?: string;
  descriptionEn?: string;
  coverImage?: string;
  type: EducationType;
  source: EducationSource;
  url: string;
  rankIds: string[];
  sortOrder?: number;
}

export async function adminSaveEducation(payload: EducationPayload): Promise<{ success: boolean; item?: EducationItem; message?: string }> {
  try {
    const res = await fetch('/api/admin/education', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify(payload)
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, message: data?.message || 'ذخیره محتوا با خطا مواجه شد.' };
    }
    return { success: true, item: data.data };
  } catch {
    return { success: false, message: 'خطا در ارتباط با سرور.' };
  }
}

export async function adminDeleteEducation(id: string): Promise<{ success: boolean; message?: string }> {
  try {
    const res = await fetch(`/api/admin/education/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders()
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, message: data?.message || 'حذف محتوا با خطا مواجه شد.' };
    }
    return { success: true };
  } catch {
    return { success: false, message: 'خطا در ارتباط با سرور.' };
  }
}

/** Reads a picked file as a data URL (base64) for the upload endpoint. */
export function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('خواندن فایل ناموفق بود.'));
    reader.readAsDataURL(file);
  });
}

export async function adminUploadEducationFile(
  dataUrl: string,
  filename: string,
  kind: EducationUploadKind
): Promise<{ success: boolean; url?: string; message?: string }> {
  try {
    const res = await fetch('/api/admin/education/upload', {
      method: 'POST',
      headers: adminHeaders(),
      body: JSON.stringify({ dataUrl, filename, kind })
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success) {
      return { success: false, message: data?.message || 'آپلود فایل با خطا مواجه شد.' };
    }
    return { success: true, url: data.url };
  } catch {
    return { success: false, message: 'خطا در ارتباط با سرور.' };
  }
}
