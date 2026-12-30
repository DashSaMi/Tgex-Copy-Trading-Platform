export type Language = 'fa' | 'en';

export const LANGUAGE_STORAGE_KEY = 'tgex_preferred_language';

/**
 * Normalizes a language tag such as `fa`, `fa-IR`, `en-US` into one of the two
 * supported UI languages. Unknown languages return null so they never override
 * a lower-priority signal.
 */
export function normalizeLanguage(value?: string | null): Language | null {
  const v = String(value ?? '').trim().toLowerCase();
  if (!v) return null;
  if (v === 'fa' || v.startsWith('fa-') || v.startsWith('fa_') || v === 'persian' || v === 'farsi') return 'fa';
  if (v === 'en' || v.startsWith('en-') || v.startsWith('en_') || v === 'english') return 'en';
  return null;
}

export interface LanguageDetectionInput {
  /** Previously saved manual preference (highest priority). */
  savedLanguage?: string | null;
  /** Explicit `?lang=` query parameter from the current URL. */
  urlLanguage?: string | null;
  /** Ordered browser preferred languages (navigator.languages / navigator.language). */
  browserLanguages?: Array<string | null | undefined> | string | null;
  /** IANA timezone used ONLY as a secondary geographic fallback. */
  timeZone?: string | null;
}

/**
 * Deterministic language priority:
 *   1. saved/manual preference
 *   2. explicit URL `?lang=` choice (manual share/canonical link)
 *   3. browser preferred language (first supported entry in navigator.languages)
 *   4. geographic fallback (Asia/Tehran timezone)
 *   5. English default
 *
 * A VPN or an Iranian timezone never overrides an explicit saved preference or
 * an English browser preference.
 */
export function detectLanguagePriority(input: LanguageDetectionInput): Language {
  const saved = normalizeLanguage(input.savedLanguage);
  if (saved) return saved;

  const url = normalizeLanguage(input.urlLanguage);
  if (url) return url;

  const rawBrowser = input.browserLanguages;
  const browserList: Array<string | null | undefined> = Array.isArray(rawBrowser)
    ? rawBrowser
    : typeof rawBrowser === 'string'
      ? rawBrowser.split(',')
      : [];
  for (const candidate of browserList) {
    const normalized = normalizeLanguage(candidate);
    if (normalized) return normalized;
  }

  const tz = String(input.timeZone ?? '').toLowerCase();
  if (tz.includes('tehran')) return 'fa';
  return 'en';
}

export function readSavedLanguage(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage.getItem(LANGUAGE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function readUrlLanguage(search?: string): string | null {
  try {
    if (typeof window === 'undefined') return null;
    const params = new URLSearchParams(search ?? window.location.search);
    return params.get('lang');
  } catch {
    return null;
  }
}

export function readBrowserLanguages(): string[] {
  try {
    if (typeof navigator === 'undefined') return [];
    const list = Array.isArray(navigator.languages) && navigator.languages.length > 0
      ? navigator.languages
      : (navigator.language ? [navigator.language] : []);
    return list.filter((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0);
  } catch {
    return [];
  }
}

export function readTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || '';
  } catch {
    return '';
  }
}

/** Full environment detection used on first load (saved > URL > browser > geo > en). */
export function detectBrowserLanguage(): Language {
  return detectLanguagePriority({
    savedLanguage: readSavedLanguage(),
    urlLanguage: readUrlLanguage(),
    browserLanguages: readBrowserLanguages(),
    timeZone: readTimeZone()
  });
}

/** Keeps the shareable/canonical language URL in sync with a manual switch. */
export function updateUrlLanguage(language: Language): void {
  try {
    if (typeof window === 'undefined' || !window.history?.replaceState) return;
    const url = new URL(window.location.href);
    url.searchParams.set('lang', language);
    window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
  } catch {
    // URL updates are best-effort (private mode / file protocol).
  }
}
