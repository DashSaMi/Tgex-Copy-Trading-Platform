// ============================================================
// TGEX — Shared, pure SEO core (no DOM / no browser storage).
//
// Used by both the client SEO service and the Node server so bilingual
// metadata, localized canonical URLs, hreflang alternates and sitemap
// generation always follow the exact same rules.
// ============================================================

import type { PageId } from '../types';

export type SeoLanguage = 'fa' | 'en';
export type SeoPageCategory = 'public' | 'blog' | 'non_index';
export type SeoChangeFreq = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
export type SeoSchemaType = 'WebPage' | 'WebApplication' | 'Article' | 'FAQPage' | 'Organization';

export const SEO_LANGUAGES: SeoLanguage[] = ['fa', 'en'];

export interface SeoPageEntry {
  id: string;
  routeKey: string;
  path: string;
  labelFa: string;
  labelEn: string;
  category: SeoPageCategory;
  noindex: boolean;
  /** Persian metadata (existing admin fields, kept backward-compatible). */
  title: string;
  description: string;
  keywords: string;
  /** Natural English metadata for the same page. */
  titleEn?: string;
  descriptionEn?: string;
  keywordsEn?: string;
  ogTitle: string;
  ogDescription: string;
  ogTitleEn?: string;
  ogDescriptionEn?: string;
  ogImage: string;
  ogImageAlt: string;
  ogImageAltEn?: string;
  ogType: 'website' | 'article';
  twitterCard: 'summary' | 'summary_large_image';
  twitterTitle: string;
  twitterDescription: string;
  twitterTitleEn?: string;
  twitterDescriptionEn?: string;
  twitterImage: string;
  canonicalPath: string;
  schemaType: SeoSchemaType;
  changefreq: SeoChangeFreq;
  priority: string;
  lastmod: string;
  blogPostId?: string;
  blogStatus?: 'published' | 'draft' | 'archived';
}

export interface RobotsConfig {
  userAgent: string;
  allowAllPublic: boolean;
  crawlDelay?: number;
  customRules: string;
  includeSitemap: boolean;
}

export interface SeoStoreState {
  siteName: string;
  baseUrl: string;
  defaultOgImage: string;
  pages: SeoPageEntry[];
  robots: RobotsConfig;
  updatedAt: string;
}

export interface LocalizedSeoContent {
  language: SeoLanguage;
  htmlLang: SeoLanguage;
  dir: 'rtl' | 'ltr';
  locale: 'fa_IR' | 'en_US';
  alternateLocale: 'fa_IR' | 'en_US';
  inLanguage: 'fa-IR' | 'en-US';
  title: string;
  description: string;
  keywords: string;
  ogTitle: string;
  ogDescription: string;
  ogImageAlt: string;
  twitterTitle: string;
  twitterDescription: string;
}

export interface HreflangAlternate {
  hreflang: 'fa' | 'en' | 'x-default';
  href: string;
}

const TODAY_ISO = new Date().toISOString().split('T')[0];
export const DEFAULT_SEO_BASE_URL = 'https://tgex.online';

export function normalizeSeoLanguage(value?: string | null): SeoLanguage {
  const v = String(value ?? '').trim().toLowerCase();
  return v === 'en' || v.startsWith('en-') ? 'en' : 'fa';
}

export function sanitizeSafeUrl(value: string, fallback = ''): string {
  const trimmed = (value || '').trim();
  if (!trimmed) return fallback;
  if (trimmed.startsWith('/')) {
    return trimmed.startsWith('//') ? fallback : trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}

export function sanitizeCanonicalPath(pathValue: string): string {
  const raw = (pathValue || '/').trim();
  if (!raw) return '/';
  let path = raw;
  if (path.startsWith('http://') || path.startsWith('https://')) {
    try {
      path = new URL(path).pathname || '/';
    } catch {
      return '/';
    }
  }
  path = path.split(/[?#]/)[0] || '/';
  if (!path.startsWith('/')) path = `/${path}`;
  path = path.replace(/\/{2,}/g, '/');
  if (path.length > 1) path = path.replace(/\/+$/, '');
  return path || '/';
}

/**
 * Resolves the metadata for one language, falling back gracefully to the
 * existing Persian field when a custom page has no English override yet.
 */
export function resolveLocalizedSeo(entry: SeoPageEntry, language: SeoLanguage = 'fa'): LocalizedSeoContent {
  const isFa = language === 'fa';
  const pick = (fa: string | undefined, en: string | undefined): string => {
    const a = String(fa ?? '').trim();
    const b = String(en ?? '').trim();
    return isFa ? (a || b) : (b || a);
  };
  const title = pick(entry.title, entry.titleEn);
  const description = pick(entry.description, entry.descriptionEn);
  return {
    language: isFa ? 'fa' : 'en',
    htmlLang: isFa ? 'fa' : 'en',
    dir: isFa ? 'rtl' : 'ltr',
    locale: isFa ? 'fa_IR' : 'en_US',
    alternateLocale: isFa ? 'en_US' : 'fa_IR',
    inLanguage: isFa ? 'fa-IR' : 'en-US',
    title,
    description,
    keywords: pick(entry.keywords, entry.keywordsEn),
    ogTitle: pick(entry.ogTitle || entry.title, entry.ogTitleEn || entry.titleEn || entry.ogTitle || entry.title),
    ogDescription: pick(
      entry.ogDescription || entry.description,
      entry.ogDescriptionEn || entry.descriptionEn || entry.ogDescription || entry.description
    ),
    ogImageAlt: pick(entry.ogImageAlt || title, entry.ogImageAltEn || entry.titleEn || entry.ogImageAlt || title),
    twitterTitle: pick(
      entry.twitterTitle || entry.ogTitle || entry.title,
      entry.twitterTitleEn || entry.ogTitleEn || entry.titleEn || entry.twitterTitle || entry.ogTitle || entry.title
    ),
    twitterDescription: pick(
      entry.twitterDescription || entry.ogDescription || entry.description,
      entry.twitterDescriptionEn || entry.ogDescriptionEn || entry.descriptionEn || entry.twitterDescription || entry.ogDescription || entry.description
    )
  };
}

export function buildLocalizedSeoPath(canonicalPath: string, language: SeoLanguage = 'fa'): string {
  const path = sanitizeCanonicalPath(canonicalPath);
  const lang = normalizeSeoLanguage(language);
  return `${path}${path.includes('?') ? '&' : '?'}lang=${lang}`;
}

export function buildLocalizedSeoUrl(
  baseUrl: string,
  canonicalPath: string,
  language: SeoLanguage = 'fa'
): string {
  const base = sanitizeSafeUrl(baseUrl, DEFAULT_SEO_BASE_URL).replace(/\/+$/, '') || DEFAULT_SEO_BASE_URL;
  return `${base}${buildLocalizedSeoPath(canonicalPath, language)}`;
}

/** Per-page hreflang links for both languages plus x-default (English default). */
export function buildHreflangAlternates(baseUrl: string, canonicalPath: string): HreflangAlternate[] {
  const path = sanitizeCanonicalPath(canonicalPath);
  return [
    { hreflang: 'fa', href: buildLocalizedSeoUrl(baseUrl, path, 'fa') },
    { hreflang: 'en', href: buildLocalizedSeoUrl(baseUrl, path, 'en') },
    { hreflang: 'x-default', href: buildLocalizedSeoUrl(baseUrl, path, 'en') }
  ];
}

export function isIndexableSeoEntry(entry: SeoPageEntry): boolean {
  if (entry.noindex) return false;
  if (entry.category === 'non_index') return false;
  if (entry.category === 'blog' && entry.blogStatus && entry.blogStatus !== 'published') return false;
  return true;
}

export function escapeXml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Builds a sitemap with one URL per language per indexable page. Each URL
 * carries xhtml:link hreflang alternates (fa, en, x-default), and non-indexable
 * / private / draft pages are never included.
 */
export function generateLocalizedSitemapXml(
  pages: SeoPageEntry[],
  baseUrl: string,
  options?: { defaultLastmod?: string }
): string {
  const base = sanitizeSafeUrl(baseUrl, DEFAULT_SEO_BASE_URL).replace(/\/+$/, '') || DEFAULT_SEO_BASE_URL;
  const fallbackLastmod = options?.defaultLastmod || TODAY_ISO;
  const indexable = (pages || []).filter(isIndexableSeoEntry);

  const urlNodes: string[] = [];
  for (const entry of indexable) {
    const path = sanitizeCanonicalPath(entry.canonicalPath || entry.path);
    const alternates = buildHreflangAlternates(base, path);
    const alternateXml = alternates
      .map((alt) => `\n    <xhtml:link rel="alternate" hreflang="${alt.hreflang}" href="${escapeXml(alt.href)}"/>`)
      .join('');
    for (const lang of SEO_LANGUAGES) {
      const localized = resolveLocalizedSeo(entry, lang);
      const loc = buildLocalizedSeoUrl(base, path, lang);
      const imageUrl = entry.ogImage
        ? (entry.ogImage.startsWith('http') ? entry.ogImage : `${base}${entry.ogImage.startsWith('/') ? entry.ogImage : `/${entry.ogImage}`}`)
        : '';
      const imageBlock = imageUrl
        ? `\n    <image:image>\n      <image:loc>${escapeXml(imageUrl)}</image:loc>\n      <image:title>${escapeXml(localized.ogImageAlt || localized.title)}</image:title>\n    </image:image>`
        : '';
      urlNodes.push(`  <url>
    <loc>${escapeXml(loc)}</loc>${alternateXml}
    <lastmod>${escapeXml(entry.lastmod || fallbackLastmod)}</lastmod>
    <changefreq>${escapeXml(entry.changefreq || 'weekly')}</changefreq>
    <priority>${escapeXml(entry.priority || '0.7')}</priority>${imageBlock}
  </url>`);
    }
  }

  return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:xhtml="http://www.w3.org/1999/xhtml"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urlNodes.join('\n')}
</urlset>`;
}

export const DEFAULT_PUBLIC_PAGES: SeoPageEntry[] = [
  {
    id: 'seo-home',
    routeKey: 'home',
    path: '/',
    labelFa: 'صفحه اصلی آکادمی تیجکس',
    labelEn: 'Tgex Academy Home',
    category: 'public',
    noindex: false,
    title: 'آکادمی تیجکس (Tgex Academy) | آموزش، کپی تریدینگ و اکوسیستم Web3',
    description: 'آکادمی تیجکس (Tgex Academy): اکوسیستم آموزش رتبه‌محور، کپی تریدینگ غیرحضانتی، تحلیل بازار، پنل کاربری یکپارچه و چشم‌انداز Web3 و هوش مصنوعی.',
    keywords: 'آکادمی تیجکس, Tgex Academy, آموزش کپی تریدینگ, کپی تریدینگ غیرحضانتی, کمیسیون ۲۰ لایه, پنل کاربری, اکوسیستم Web3, هوش مصنوعی, تحلیل اخبار بازار, مدیریت ریسک',
    titleEn: 'Tgex Academy | Rank-Based Education, Non-Custodial Copy Trading & Web3',
    descriptionEn: 'Tgex Academy is an ecosystem for rank-based education, non-custodial copy trading, market analysis, an integrated member dashboard, and a transparent Web3 and AI roadmap.',
    keywordsEn: 'Tgex Academy, copy trading education, non-custodial copy trading, 20-level commission, 20-level matrix, affiliate program, Web3, AI, market news, risk management',
    ogTitle: 'آکادمی تیجکس (Tgex Academy) — اکوسیستم آموزش، فناوری مالی و Web3',
    ogDescription: 'از آکادمی و کپی تریدینگ غیرحضانتی تا پنل کاربری یکپارچه؛ با شفافیت کامل درباره وضعیت خدمات و نقشه راه Web3 و هوش مصنوعی.',
    ogTitleEn: 'Tgex Academy — Education, Fintech & Web3 Ecosystem',
    ogDescriptionEn: 'From rank-based education and non-custodial copy trading to an integrated dashboard, with transparent service status and a Web3 and AI roadmap.',
    ogImage: '',
    ogImageAlt: 'آکادمی تیجکس (Tgex Academy)',
    ogImageAltEn: 'Tgex Academy',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'آکادمی تیجکس (Tgex Academy)',
    twitterDescription: 'اکوسیستم آموزش، کپی تریدینگ غیرحضانتی و فناوری مالی؛ خدمات «به‌زودی» به‌صورت شفاف مشخص شده‌اند.',
    twitterTitleEn: 'Tgex Academy',
    twitterDescriptionEn: 'Rank-based education, non-custodial copy trading and fintech; upcoming services are clearly labeled as coming soon.',
    twitterImage: '',
    canonicalPath: '/',
    schemaType: 'WebApplication',
    changefreq: 'daily',
    priority: '1.0',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-about',
    routeKey: 'about',
    path: '/about',
    labelFa: 'درباره آکادمی و اهداف',
    labelEn: 'About Academy & Vision',
    category: 'public',
    noindex: false,
    title: 'درباره آکادمی تیجکس | چشم‌انداز آموزش و تکنولوژی فین‌تک',
    description: 'با ماموریت آکادمی تیجکس آشنا شوید: دموکراتیزه کردن سود بازارهای مالی از طریق آموزش صحیح، کپی تریدینگ امن و شفافیت بلاک‌چین.',
    keywords: 'درباره آکادمی تیجکس, اهداف Tgex Academy, آموزش تریدینگ, امنیت کپی تریدینگ',
    titleEn: 'About Tgex Academy | Vision for Education & Fintech Technology',
    descriptionEn: "Discover Tgex Academy's mission: democratizing access to financial market profits through quality education, secure copy trading, and blockchain transparency.",
    keywordsEn: 'About Tgex Academy, Tgex Academy mission, trading education, copy trading security',
    ogTitle: 'درباره آکادمی تیجکس (Tgex Academy)',
    ogDescription: 'مرکز نوآوری در آموزش مالی و تجارت اجتماعی غیرحضانتی.',
    ogTitleEn: 'About Tgex Academy',
    ogDescriptionEn: 'An innovation hub for financial education and non-custodial social trading.',
    ogImage: '',
    ogImageAlt: 'اهداف و چشم‌انداز آکادمی تیجکس',
    ogImageAltEn: 'Tgex Academy mission and vision',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'درباره آکادمی تیجکس',
    twitterDescription: 'ماموریت ما در توانمندسازی دانش‌جویان و تریدرها.',
    twitterTitleEn: 'About Tgex Academy',
    twitterDescriptionEn: 'Our mission to empower students and traders.',
    twitterImage: '',
    canonicalPath: '/about',
    schemaType: 'Organization',
    changefreq: 'weekly',
    priority: '0.8',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-levels',
    routeKey: 'levels',
    path: '/levels',
    labelFa: 'طرح درآمدی ۲۰ لایه آکادمی',
    labelEn: '20-Layer Affiliate Program',
    category: 'public',
    noindex: false,
    title: 'سیستم درآمدزایی ۲۰ سطحی | همکاری در فروش آکادمی تیجکس',
    description: 'کسب درآمد دلاری پایدار از طریق معرفی آکادمی تیجکس. بررسی پورسانت‌های کپی تریدینگ در ۲۰ لایه عمقی و سیستم پاداش هوشمند.',
    keywords: 'همکاری در فروش ترید, پورسانت کپی تریدینگ, درآمد شبکه‌ای ۲۰ لایه, Tgex Academy Affiliate, کسب درآمد از آموزش ترید',
    titleEn: '20-Layer Affiliate Program | Tgex Academy Revenue Plan',
    descriptionEn: 'Earn sustainable USD income by introducing Tgex Academy. Explore copy-trading commissions across 20 levels and the smart reward system.',
    keywordsEn: 'trading affiliate program, copy trading commission, 20-level network income, Tgex Academy Affiliate, earn from trading education',
    ogTitle: 'طرح همکاری در فروش ۲۰ سطحی آکادمی تیجکس',
    ogDescription: 'درآمد پسیو از ۲۰ لایه زیرمجموعه در سیستم آموزشی و تریدینگ آکادمی تیجکس.',
    ogTitleEn: 'Tgex Academy 20-Layer Affiliate Program',
    ogDescriptionEn: 'Passive income from up to 20 downline levels in the Tgex Academy education and trading ecosystem.',
    ogImage: '',
    ogImageAlt: 'طرح درآمدزایی آکادمی تیجکس',
    ogImageAltEn: 'Tgex Academy revenue plan',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'سیستم درآمدزایی ۲۰ لایه Tgex Academy',
    twitterDescription: 'کسب پاداش از آموزش و ترید شبکه در ۲۰ سطح عمقی.',
    twitterTitleEn: 'Tgex Academy 20-Layer Revenue System',
    twitterDescriptionEn: 'Earn rewards from education and trading across 20 downline levels.',
    twitterImage: '',
    canonicalPath: '/levels',
    schemaType: 'WebPage',
    changefreq: 'weekly',
    priority: '0.9',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-ranks',
    routeKey: 'ranks',
    path: '/ranks',
    labelFa: 'رتبه‌های آکادمی و استخر رهبری',
    labelEn: 'Academy Ranks & Rewards',
    category: 'public',
    noindex: false,
    title: 'رتبه‌های راهبری و پاداش‌های ویژه آکادمی تیجکس',
    description: 'مسیر ارتقای رتبه در آکادمی تیجکس و بهره‌مندی از استخر پاداش ۳ درصدی رهبری برای حامیان آموزشی فعال.',
    keywords: 'رتبه‌های آکادمی تیجکس, استخر رهبری ترید, پاداش Ambassador, مسیر موفقیت در آکادمی تیجکس',
    titleEn: 'Leadership Ranks & Special Rewards | Tgex Academy',
    descriptionEn: "Explore Tgex Academy's rank progression path and the 3% leadership reward pool for active educational sponsors.",
    keywordsEn: 'Tgex Academy ranks, trading leadership pool, Ambassador reward, Tgex Academy success path',
    ogTitle: 'رتبه‌بندی راهبران در آکادمی تیجکس',
    ogDescription: 'مزایای رتبه‌های راهبری و سهم از سود کل اکوسیستم آکادمی.',
    ogTitleEn: 'Leadership Ranks at Tgex Academy',
    ogDescriptionEn: "Leadership rank benefits and a share of the ecosystem's profit pool.",
    ogImage: '',
    ogImageAlt: 'سیستم رتبه‌بندی آکادمی تیجکس',
    ogImageAltEn: 'Tgex Academy rank system',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'رتبه‌های راهبری Tgex Academy',
    twitterDescription: 'شرایط احراز رتبه‌ها و جوایز استخر پاداش رهبری.',
    twitterTitleEn: 'Tgex Academy Leadership Ranks',
    twitterDescriptionEn: 'Rank qualification requirements and leadership pool rewards.',
    twitterImage: '',
    canonicalPath: '/ranks',
    schemaType: 'WebPage',
    changefreq: 'weekly',
    priority: '0.9',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-blog',
    routeKey: 'blog',
    path: '/blog',
    labelFa: 'مرکز آموزش و تحلیل اخبار (بلاگ)',
    labelEn: 'Academy Learning Center',
    category: 'public',
    noindex: false,
    title: 'آموزش ترید، تحلیل اخبار و مقالات تخصصی | آکادمی تیجکس',
    description: 'جدیدترین اخبار بازارهای مالی، آموزش‌های ویدئویی ترید، استراتژی‌های کپی تریدینگ و تحلیل‌های روزانه در بلاگ آکادمی تیجکس.',
    keywords: 'آموزش ترید رایگان, تحلیل اخبار فارکس, اخبار کریپتو, مقالات آکادمی تیجکس, ولاگ آموزشی ترید',
    titleEn: 'Trading Education, Market Analysis & Articles | Tgex Academy',
    descriptionEn: 'Latest financial market news, video trading lessons, copy-trading strategies, and daily analysis on the Tgex Academy blog.',
    keywordsEn: 'free trading education, forex news analysis, crypto news, Tgex Academy articles, trading video blog',
    ogTitle: 'مرکز دانش و آموزش آکادمی تیجکس',
    ogDescription: 'مرجع کامل مقالات آموزشی و تحلیل‌های ویدئویی بازارهای مالی.',
    ogTitleEn: 'Tgex Academy Knowledge & Education Center',
    ogDescriptionEn: 'A complete reference for educational articles and video market analysis.',
    ogImage: '',
    ogImageAlt: 'بلاگ آموزشی آکادمی تیجکس',
    ogImageAltEn: 'Tgex Academy education blog',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'بلاگ آکادمی تیجکس (Tgex Academy)',
    twitterDescription: 'آموزش‌های تخصصی و اخبار فوری بازارهای مالی.',
    twitterTitleEn: 'Tgex Academy Blog',
    twitterDescriptionEn: 'Expert education and breaking financial market news.',
    twitterImage: '',
    canonicalPath: '/blog',
    schemaType: 'WebPage',
    changefreq: 'daily',
    priority: '0.9',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-faq',
    routeKey: 'faq',
    path: '/faq',
    labelFa: 'سوالات متداول آکادمی',
    labelEn: 'Academy FAQ',
    category: 'public',
    noindex: false,
    title: 'پاسخ به سوالات شما درباره آکادمی، کپی تریدینگ و شبکه',
    description: 'راهنمای جامع کاربران آکادمی تیجکس: سوالات درباره ثبت‌نام، امنیت API، نحوه کپی تریدینگ و طرح ۲۰ لایه.',
    keywords: 'راهنمای آکادمی تیجکس, سوالات کپی تریدینگ, امنیت آکادمی تیجکس, برداشت سود شبکه',
    titleEn: 'FAQ | Tgex Academy, Copy Trading & 20-Level Network',
    descriptionEn: 'Comprehensive Tgex Academy user guide: questions about registration, API security, how copy trading works, and the 20-level plan.',
    keywordsEn: 'Tgex Academy guide, copy trading FAQ, Tgex Academy security, network profit withdrawals',
    ogTitle: 'پرسش‌های متداول آکادمی تیجکس',
    ogDescription: 'هر آنچه باید درباره فعالیت در آکادمی تیجکس بدانید.',
    ogTitleEn: 'Frequently Asked Questions | Tgex Academy',
    ogDescriptionEn: 'Everything you need to know about participating in Tgex Academy.',
    ogImage: '',
    ogImageAlt: 'سوالات متداول آکادمی تیجکس',
    ogImageAltEn: 'Tgex Academy FAQ',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'سوالات متداول آکادمی تیجکس',
    twitterDescription: 'پاسخ به ابهامات کاربران و دانشجویان.',
    twitterTitleEn: 'Tgex Academy FAQ',
    twitterDescriptionEn: 'Answers to common questions from users and students.',
    twitterImage: '',
    canonicalPath: '/faq',
    schemaType: 'FAQPage',
    changefreq: 'weekly',
    priority: '0.8',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-affiliate',
    routeKey: 'affiliate',
    path: '/affiliate',
    labelFa: 'بازار همکاری در فروش کپی تریدینگ و کمیسیون ۲۰ لایه',
    labelEn: 'Affiliate Market — Copy Trading & 20-Layer Commission',
    category: 'public',
    noindex: false,
    title: 'همکاری در فروش کپی تریدینگ با کمیسیون ۲۰ لایه | آکادمی تیجکس (Tgex Academy)',
    description: 'در بازار همکاری در فروش آکادمی تیجکس، کپی تریدینگ حرفه‌ای را معرفی کنید و از کمیسیون ۲۰ لایه (پورسانت ۲۰ سطحی) بر پایه سود واقعی معاملات بهره‌مند شوید؛ آموزش، تحلیل اخبار و ابزارهای بازاریابی در کنار شماست.',
    keywords: 'کمیسیون ۲۰ لایه, کمیسیون 20 لایه, همکاری در فروش کپی تریدینگ, پورسانت ۲۰ سطحی, بازار همکاری در فروش, کپی تریدینگ, آکادمی تیجکس, Tgex Academy, درآمد دلاری از کپی تریدینگ, افیلیت مارکتینگ ترید',
    titleEn: 'Copy Trading Affiliate Market & 20-Level Commission | Tgex Academy',
    descriptionEn: 'In the Tgex Academy affiliate market, introduce professional copy trading and earn a 20-level commission on realized trading profit, with education, market news, and marketing tools at your side.',
    keywordsEn: '20-level commission, copy trading affiliate, 20-tier commission, affiliate marketplace, copy trading, Tgex Academy, USD income from copy trading, trading affiliate marketing',
    ogTitle: 'بازار همکاری در فروش آکادمی تیجکس — کپی تریدینگ با کمیسیون ۲۰ لایه',
    ogDescription: 'معرفی کپی تریدینگ به علاقه‌مندان و دریافت کمیسیون ۲۰ لایه بر اساس سود واقعی معاملات؛ همراه با آموزش، اخبار و تحلیل بازار.',
    ogTitleEn: 'Tgex Academy Affiliate Market — Copy Trading with 20-Level Commission',
    ogDescriptionEn: 'Introduce copy trading to interested traders and earn a 20-level commission on realized trading profit, with education, news, and market analysis included.',
    ogImage: '',
    ogImageAlt: 'بازار همکاری در فروش کپی تریدینگ و کمیسیون ۲۰ لایه آکادمی تیجکس',
    ogImageAltEn: 'Tgex Academy copy trading affiliate market and 20-level commission',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'کپی تریدینگ + کمیسیون ۲۰ لایه | آکادمی تیجکس',
    twitterDescription: 'کمیسیون ۲۰ لایه از کپی تریدینگ با شفافیت کامل و پرداخت بر پایه سود واقعی.',
    twitterTitleEn: 'Copy Trading + 20-Level Commission | Tgex Academy',
    twitterDescriptionEn: '20-level copy-trading commission with full transparency and payouts based on realized profit.',
    twitterImage: '',
    canonicalPath: '/affiliate',
    schemaType: 'WebPage',
    changefreq: 'weekly',
    priority: '0.9',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-education',
    routeKey: 'education',
    path: '/education',
    labelFa: 'آموزش‌ها و مرکز یادگیری کپی تریدینگ',
    labelEn: 'Academy Education Center',
    category: 'public',
    noindex: false,
    title: 'آموزش کپی تریدینگ، تحلیل اخبار و مدیریت ریسک | آموزش‌های آکادمی تیجکس',
    description: 'ویدیوها و راهنماهای آموزشی آکادمی تیجکس درباره کپی تریدینگ، مدیریت ریسک، تحلیل تکنیکال، بررسی اخبار بازار و ساختار کمیسیون ۲۰ لایه؛ دسترسی بر اساس رتبه اعضای آکادمی.',
    keywords: 'آموزش کپی تریدینگ, دوره آموزش ترید, تحلیل اخبار بازار, مدیریت ریسک, آموزش آکادمی تیجکس, Tgex Academy Education, پورسانت ۲۰ لایه',
    titleEn: 'Copy Trading Education, Market Analysis & Risk Management | Tgex Academy',
    descriptionEn: 'Tgex Academy video lessons and guides on copy trading, risk management, technical analysis, market news, and the 20-level commission structure; access is based on member rank.',
    keywordsEn: 'copy trading education, trading course, market news analysis, risk management, Tgex Academy Education, 20-level commission',
    ogTitle: 'مرکز آموزش آکادمی تیجکس — آموزش کپی تریدینگ و تحلیل اخبار',
    ogDescription: 'محتوای ویدیویی و PDF آموزشی برای یادگیری کپی تریدینگ، مدیریت ریسک و تحلیل اخبار مالی.',
    ogTitleEn: 'Tgex Academy Education Center — Copy Trading & Market News',
    ogDescriptionEn: 'Video and PDF content to learn copy trading, risk management, and financial news analysis.',
    ogImage: '',
    ogImageAlt: 'آموزش‌ها و مرکز یادگیری آکادمی تیجکس',
    ogImageAltEn: 'Tgex Academy education and learning center',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'آموزش‌های آکادمی تیجکس (Tgex Academy)',
    twitterDescription: 'آموزش کپی تریدینگ، تحلیل اخبار و مدیریت ریسک.',
    twitterTitleEn: 'Tgex Academy Education',
    twitterDescriptionEn: 'Copy trading education, market analysis, and risk management.',
    twitterImage: '',
    canonicalPath: '/education',
    schemaType: 'WebPage',
    changefreq: 'weekly',
    priority: '0.8',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-web3',
    routeKey: 'web3',
    path: '/web3',
    labelFa: 'وب ۳ (Web3) — به‌زودی',
    labelEn: 'Web3 — Coming Soon',
    category: 'public',
    noindex: false,
    title: 'وب ۳ (Web3) | به‌زودی — آکادمی تیجکس (Tgex Academy)',
    description: 'بخش وب ۳ (Web3) آکادمی تیجکس به‌زودی راه‌اندازی می‌شود؛ اکوسیستم غیرمتمرکز، کیف‌پول‌های خودحضانتی و ابزارهای زنجیره‌ای در نقشه راه آکادمی.',
    keywords: 'وب ۳, Web3, آکادمی تیجکس, Tgex Academy, اکوسیستم غیرمتمرکز, به‌زودی',
    titleEn: 'Web3 — Coming Soon | Tgex Academy',
    descriptionEn: 'The Web3 section of Tgex Academy is launching soon; a decentralized ecosystem, self-custodial wallets, and on-chain tools are on the academy roadmap.',
    keywordsEn: 'Web3, Tgex Academy, decentralized ecosystem, coming soon, self-custody',
    ogTitle: 'وب ۳ (Web3) — به‌زودی | آکادمی تیجکس',
    ogDescription: 'بخش وب ۳ آکادمی تیجکس به‌زودی راه‌اندازی می‌شود.',
    ogTitleEn: 'Web3 — Coming Soon | Tgex Academy',
    ogDescriptionEn: "Tgex Academy's Web3 section is launching soon.",
    ogImage: '',
    ogImageAlt: 'وب ۳ (Web3) آکادمی تیجکس',
    ogImageAltEn: 'Web3 at Tgex Academy',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'وب ۳ (Web3) — به‌زودی | آکادمی تیجکس',
    twitterDescription: 'اکوسیستم غیرمتمرکز وب ۳ به‌زودی در آکادمی تیجکس.',
    twitterTitleEn: 'Web3 — Coming Soon | Tgex Academy',
    twitterDescriptionEn: 'A decentralized Web3 ecosystem is coming soon to Tgex Academy.',
    twitterImage: '',
    canonicalPath: '/web3',
    schemaType: 'WebPage',
    changefreq: 'monthly',
    priority: '0.5',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-terms',
    routeKey: 'terms',
    path: '/terms',
    labelFa: 'قوانین و شرایط استفاده',
    labelEn: 'Terms of Service',
    category: 'public',
    noindex: false,
    title: 'قوانین و شرایط استفاده از خدمات | آکادمی تیجکس (Tgex Academy)',
    description: 'متن کامل ضوابط قانونی، قوانین انطباق حساب‌های کاربری و آیین‌نامه استفاده از خدمات کپی تریدینگ آکادمی تیجکس.',
    keywords: 'قوانین آکادمی تیجکس, شرایط استفاده, آیین‌نامه Tgex Academy',
    titleEn: 'Terms of Service | Tgex Academy',
    descriptionEn: 'Full legal terms, account compliance rules, and the terms of use for Tgex Academy copy-trading services.',
    keywordsEn: 'Tgex Academy terms, terms of service, Tgex Academy rules',
    ogTitle: 'شرایط و قوانین استفاده — آکادمی تیجکس',
    ogDescription: 'آیین‌نامه قانونی و مقررات فعالیت در پلتفرم آکادمی تیجکس.',
    ogTitleEn: 'Terms & Conditions — Tgex Academy',
    ogDescriptionEn: 'Legal terms and platform activity rules at Tgex Academy.',
    ogImage: '',
    ogImageAlt: 'قوانین و مقررات آکادمی تیجکس',
    ogImageAltEn: 'Tgex Academy terms and conditions',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'قوانین و شرایط استفاده — آکادمی تیجکس',
    twitterDescription: 'ضوابط فعالیت و حقوق کاربران در آکادمی تیجکس.',
    twitterTitleEn: 'Terms of Service — Tgex Academy',
    twitterDescriptionEn: 'Activity rules and user rights at Tgex Academy.',
    twitterImage: '',
    canonicalPath: '/terms',
    schemaType: 'WebPage',
    changefreq: 'monthly',
    priority: '0.5',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-privacy',
    routeKey: 'privacy',
    path: '/privacy',
    labelFa: 'سیاست حفظ حریم خصوصی',
    labelEn: 'Privacy Policy',
    category: 'public',
    noindex: false,
    title: 'سیاست حفظ حریم خصوصی و حفاظت از داده‌ها | آکادمی تیجکس',
    description: 'نحوه رمزنگاری اطلاعات کاربران، حفاظت از کلیدهای API صرافی و سیاست‌های محرمانگی داده‌ها در آکادمی تیجکس.',
    keywords: 'حریم خصوصی آکادمی تیجکس, امنیت اطلاعات, رمزنگاری داده',
    titleEn: 'Privacy Policy & Data Protection | Tgex Academy',
    descriptionEn: "How user data is encrypted, how exchange API keys are protected, and Tgex Academy's data confidentiality policies.",
    keywordsEn: 'Tgex Academy privacy, information security, data encryption',
    ogTitle: 'حریم خصوصی — آکادمی تیجکس',
    ogDescription: 'سیاست‌های حفاظت از داده و استانداردهای امنیتی آکادمی تیجکس.',
    ogTitleEn: 'Privacy — Tgex Academy',
    ogDescriptionEn: 'Tgex Academy data protection policies and security standards.',
    ogImage: '',
    ogImageAlt: 'حریم خصوصی و امنیت داده‌ها در آکادمی تیجکس',
    ogImageAltEn: 'Privacy and data security at Tgex Academy',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'حریم خصوصی — آکادمی تیجکس',
    twitterDescription: 'حفاظت از داده‌ها و حریم شخصی کاربران.',
    twitterTitleEn: 'Privacy — Tgex Academy',
    twitterDescriptionEn: 'Protecting user data and privacy.',
    twitterImage: '',
    canonicalPath: '/privacy',
    schemaType: 'WebPage',
    changefreq: 'monthly',
    priority: '0.5',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-risk',
    routeKey: 'risk',
    path: '/risk',
    labelFa: 'افشای ریسک معاملات (Risk Disclosure)',
    labelEn: 'Risk Disclosure',
    category: 'public',
    noindex: false,
    title: 'بیانیه افشای ریسک بازارهای مالی و کپی تریدینگ | آکادمی تیجکس',
    description: 'اطلاع‌رسانی شفاف درباره ریسک نوسانات بازار ارزهای دیجیتال، اهرم معاملاتی و مسئولیت مدیریت سرمایه در کپی تریدینگ.',
    keywords: 'افشای ریسک, مدیریت ریسک رمزارز, کپی تریدینگ',
    titleEn: 'Trading Risk Disclosure | Tgex Academy',
    descriptionEn: 'Transparent disclosure of cryptocurrency market volatility risk, trading leverage, and capital management responsibility in copy trading.',
    keywordsEn: 'risk disclosure, crypto risk management, copy trading',
    ogTitle: 'افشای ریسک — آکادمی تیجکس',
    ogDescription: 'شناخت ریسک‌های ذاتی بازارهای مالی پیش از شروع کپی تریدینگ.',
    ogTitleEn: 'Risk Disclosure — Tgex Academy',
    ogDescriptionEn: 'Understand the inherent risks of financial markets before starting copy trading.',
    ogImage: '',
    ogImageAlt: 'بیانیه افشای ریسک آکادمی تیجکس',
    ogImageAltEn: 'Tgex Academy risk disclosure statement',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'بیانیه افشای ریسک — آکادمی تیجکس',
    twitterDescription: 'شفافیت کامل در مورد ریسک‌های معاملاتی.',
    twitterTitleEn: 'Risk Disclosure — Tgex Academy',
    twitterDescriptionEn: 'Full transparency about trading risks.',
    twitterImage: '',
    canonicalPath: '/risk',
    schemaType: 'WebPage',
    changefreq: 'monthly',
    priority: '0.5',
    lastmod: TODAY_ISO
  }
];

export const DEFAULT_BLOG_SEO_PAGES: SeoPageEntry[] = [
  {
    id: 'seo-blog-post-1',
    routeKey: 'blog:complete-guide-to-20-level-matrix-rewards',
    path: '/blog/complete-guide-to-20-level-matrix-rewards',
    labelFa: 'راهنمای جامع مدل پاداش‌دهی ماتریس ۲۰ سطحی و همگام‌سازی کپی تریدینگ',
    labelEn: 'Comprehensive Guide to the 20-Level Matrix Reward Model & Copy-Trading Synchronization',
    category: 'blog',
    noindex: false,
    title: 'راهنمای جامع ماتریس ۲۰ سطحی آکادمی تیجکس | پاداش کپی تریدینگ و درآمد دلاری',
    description: 'کامل‌ترین آموزش نحوه کسب درآمد از ماتریس ۲۰ لول آکادمی تیجکس، شرایط احراز رتبه‌ها و دریافت پورسانت واقعی از کپی تریدینگ.',
    keywords: 'ماتریس ۲۰ سطحی, کمیسیون ۲۰ لایه, کپی تریدینگ, پاداش شبکه‌ای, آکادمی تیجکس',
    titleEn: 'Complete Guide to the 20-Level Matrix Reward Model & Copy Trading | Tgex Academy',
    descriptionEn: 'Learn how the Tgex Academy hybrid matrix commission engine distributes realized trading profit across levels A through T, with rank requirements and payout rules.',
    keywordsEn: '20-level matrix, 20-level commission, copy trading, network rewards, Tgex Academy',
    ogTitle: 'راهنمای جامع ماتریس ۲۰ سطحی آکادمی تیجکس | پاداش کپی تریدینگ و درآمد دلاری',
    ogDescription: 'کامل‌ترین آموزش نحوه کسب درآمد از ماتریس ۲۰ لول آکادمی تیجکس، شرایط احراز رتبه‌ها و دریافت پورسانت واقعی از کپی تریدینگ.',
    ogTitleEn: 'Complete Guide to the 20-Level Matrix Reward Model & Copy Trading | Tgex Academy',
    ogDescriptionEn: 'Learn how the Tgex Academy hybrid matrix commission engine distributes realized trading profit across levels A through T.',
    ogImage: '',
    ogImageAlt: 'راهنمای جامع ماتریس ۲۰ سطحی آکادمی تیجکس',
    ogImageAltEn: '20-Level Commission Guide — Tgex Academy',
    ogType: 'article',
    twitterCard: 'summary_large_image',
    twitterTitle: 'راهنمای جامع ماتریس ۲۰ سطحی آکادمی تیجکس',
    twitterDescription: 'بررسی ساختار توزیع ۱۴٪ پورسانت شبکه و ۳٪ استخر رهبری بر مبنای سود واقعی.',
    twitterTitleEn: '20-Level Matrix Guide | Tgex Academy',
    twitterDescriptionEn: 'How the 14% network commission and 3% leadership pool work on realized profit.',
    twitterImage: '',
    canonicalPath: '/blog/complete-guide-to-20-level-matrix-rewards',
    schemaType: 'Article',
    changefreq: 'weekly',
    priority: '0.8',
    lastmod: TODAY_ISO,
    blogPostId: 'post-1',
    blogStatus: 'published'
  },
  {
    id: 'seo-blog-post-2',
    routeKey: 'blog:risk-management-in-copy-trading',
    path: '/blog/risk-management-in-copy-trading',
    labelFa: 'اصول مدیریت ریسک و حفظ سرمایه در انتخاب مستر تریدرها',
    labelEn: 'Principles of Risk Management & Capital Preservation in Master Trader Selection',
    category: 'blog',
    noindex: false,
    title: 'اصول مدیریت ریسک در کپی تریدینگ | آموزش تحلیل کارنامه تریدرها',
    description: 'راهنمای گام به گام تحلیل ریسک، انتخاب بهترین مستر تریدر و تنظیم دراداون مجاز در پلتفرم کپی تریدینگ آکادمی تیجکس.',
    keywords: 'مدیریت ریسک کپی تریدینگ, انتخاب مستر تریدر, دراداون, تحلیل کارنامه',
    titleEn: 'Risk Management in Copy Trading | How to Evaluate Master Traders',
    descriptionEn: 'A step-by-step guide to analyzing drawdown, selecting the best master traders, and setting risk limits in Tgex Academy copy trading.',
    keywordsEn: 'copy trading risk management, master trader selection, drawdown, portfolio audit',
    ogTitle: 'اصول مدیریت ریسک در کپی تریدینگ | آموزش تحلیل کارنامه تریدرها',
    ogDescription: 'راهنمای گام به گام تحلیل ریسک، انتخاب بهترین مستر تریدر و تنظیم دراداون مجاز در پلتفرم کپی تریدینگ آکادمی تیجکس.',
    ogTitleEn: 'Risk Management in Copy Trading | How to Evaluate Master Traders',
    ogDescriptionEn: 'A step-by-step guide to analyzing drawdown and selecting the best master traders.',
    ogImage: '',
    ogImageAlt: 'اصول مدیریت ریسک در کپی تریدینگ',
    ogImageAltEn: 'Copy Trading Risk Management',
    ogType: 'article',
    twitterCard: 'summary_large_image',
    twitterTitle: 'اصول مدیریت ریسک در کپی تریدینگ | آکادمی تیجکس',
    twitterDescription: 'تحلیل دراداون و تنوع‌بخشی سبد تریدرها.',
    twitterTitleEn: 'Risk Management in Copy Trading | Tgex Academy',
    twitterDescriptionEn: 'Drawdown analysis and multi-trader diversification.',
    twitterImage: '',
    canonicalPath: '/blog/risk-management-in-copy-trading',
    schemaType: 'Article',
    changefreq: 'weekly',
    priority: '0.8',
    lastmod: TODAY_ISO,
    blogPostId: 'post-2',
    blogStatus: 'published'
  },
  {
    id: 'seo-blog-post-3',
    routeKey: 'blog:tgex-security-and-read-only-api',
    path: '/blog/tgex-security-and-read-only-api',
    labelFa: 'امنیت دارایی‌ها در آکادمی تیجکس: چرا دسترسی Read-Only کلید اطمینان است؟',
    labelEn: 'Asset Security at Tgex Academy: Why Non-Custodial Read-Only API Keys Protect Your Capital',
    category: 'blog',
    noindex: false,
    title: 'امنیت کپی تریدینگ آکادمی تیجکس | رمزنگاری کلیدهای API و اتصال امن',
    description: 'چرا سرمایه شما در صرافی شخصی امن است و پلتفرم آکادمی تیجکس هیچ دسترسی برداشتی به دارایی‌ها ندارد.',
    keywords: 'امنیت کپی تریدینگ, رمزنگاری API, کلید Read-Only, آکادمی تیجکس',
    titleEn: 'Copy Trading Security at Tgex Academy | API Key Encryption & Safe Exchange Access',
    descriptionEn: 'Why your capital stays safe in your own exchange account and Tgex Academy never has withdrawal access to your assets.',
    keywordsEn: 'copy trading security, API encryption, read-only API key, Tgex Academy',
    ogTitle: 'امنیت کپی تریدینگ آکادمی تیجکس | رمزنگاری کلیدهای API و اتصال امن',
    ogDescription: 'چرا سرمایه شما در صرافی شخصی امن است و پلتفرم آکادمی تیجکس هیچ دسترسی برداشتی به دارایی‌ها ندارد.',
    ogTitleEn: 'Copy Trading Security at Tgex Academy | API Key Encryption & Safe Exchange Access',
    ogDescriptionEn: 'Non-custodial architecture with read-only API keys and zero withdrawal permissions.',
    ogImage: '',
    ogImageAlt: 'امنیت کپی تریدینگ آکادمی تیجکس',
    ogImageAltEn: 'Tgex Academy API Security',
    ogType: 'article',
    twitterCard: 'summary_large_image',
    twitterTitle: 'امنیت کپی تریدینگ آکادمی تیجکس | آکادمی تیجکس',
    twitterDescription: 'چرا سرمایه شما در صرافی شخصی امن است و هیچ دسترسی برداشتی وجود ندارد.',
    twitterTitleEn: 'Copy Trading Security | Tgex Academy',
    twitterDescriptionEn: 'Non-custodial security with read-only API keys.',
    twitterImage: '',
    canonicalPath: '/blog/tgex-security-and-read-only-api',
    schemaType: 'Article',
    changefreq: 'weekly',
    priority: '0.8',
    lastmod: TODAY_ISO,
    blogPostId: 'post-3',
    blogStatus: 'published'
  }
];

function nonIndexEntry(input: {
  id: string;
  routeKey: string;
  path: string;
  labelFa: string;
  labelEn: string;
  title: string;
  description: string;
  titleEn: string;
  descriptionEn: string;
  changefreq?: SeoChangeFreq;
  priority?: string;
}): SeoPageEntry {
  return {
    id: input.id,
    routeKey: input.routeKey,
    path: input.path,
    labelFa: input.labelFa,
    labelEn: input.labelEn,
    category: 'non_index',
    noindex: true,
    title: input.title,
    description: input.description,
    keywords: '',
    titleEn: input.titleEn,
    descriptionEn: input.descriptionEn,
    keywordsEn: '',
    ogTitle: input.title,
    ogDescription: input.description,
    ogTitleEn: input.titleEn,
    ogDescriptionEn: input.descriptionEn,
    ogImage: '',
    ogImageAlt: input.labelFa,
    ogImageAltEn: input.labelEn,
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: input.title,
    twitterDescription: input.description,
    twitterTitleEn: input.titleEn,
    twitterDescriptionEn: input.descriptionEn,
    twitterImage: '',
    canonicalPath: input.path,
    schemaType: 'WebPage',
    changefreq: input.changefreq || 'monthly',
    priority: input.priority || '0.2',
    lastmod: TODAY_ISO
  };
}

export const DEFAULT_NON_INDEX_PAGES: SeoPageEntry[] = [
  nonIndexEntry({ id: 'seo-login', routeKey: 'login', path: '/login', labelFa: 'صفحه ورود کاربران', labelEn: 'User Login', title: 'ورود به حساب کاربری | آکادمی تیجکس (Tgex Academy)', description: 'ورود امن با ایمیل و رمز عبور به داشبورد اختصاصی آکادمی تیجکس.', titleEn: 'Sign In | Tgex Academy', descriptionEn: 'Secure email and password sign-in to your Tgex Academy dashboard.', priority: '0.3' }),
  nonIndexEntry({ id: 'seo-signup', routeKey: 'signup', path: '/signup', labelFa: 'صفحه ثبت‌نام کاربران', labelEn: 'User Sign Up', title: 'ثبت‌نام و ایجاد حساب جدید | آکادمی تیجکس (Tgex Academy)', description: 'ثبت‌نام سریع با کد معرف و فعال‌سازی حساب کپی تریدینگ آکادمی تیجکس.', titleEn: 'Create Account | Tgex Academy', descriptionEn: 'Quick sign-up with a referral code and activation of your Tgex Academy copy-trading account.', priority: '0.3' }),
  nonIndexEntry({ id: 'seo-register', routeKey: 'register', path: '/register', labelFa: 'ثبت‌نام کاربران (Register)', labelEn: 'User Registration Alias', title: 'ثبت‌نام | آکادمی تیجکس (Tgex Academy)', description: 'ثبت‌نام کاربران جدید آکادمی تیجکس.', titleEn: 'Register | Tgex Academy', descriptionEn: 'New member registration for Tgex Academy.' }),
  nonIndexEntry({ id: 'seo-forgot-password', routeKey: 'forgot-password', path: '/forgot-password', labelFa: 'بازیابی رمز عبور', labelEn: 'Forgot Password', title: 'بازیابی رمز عبور | آکادمی تیجکس', description: 'بازیابی دسترسی به حساب کاربری آکادمی تیجکس.', titleEn: 'Forgot Password | Tgex Academy', descriptionEn: 'Recover access to your Tgex Academy account.', changefreq: 'yearly' }),
  nonIndexEntry({ id: 'seo-reset-password', routeKey: 'reset-password', path: '/reset-password', labelFa: 'تغییر رمز عبور', labelEn: 'Reset Password', title: 'تغییر رمز عبور | آکادمی تیجکس', description: 'تنظیم رمز عبور جدید برای حساب کاربری آکادمی تیجکس.', titleEn: 'Reset Password | Tgex Academy', descriptionEn: 'Set a new password for your Tgex Academy account.', changefreq: 'yearly' }),
  nonIndexEntry({ id: 'seo-verify-email', routeKey: 'verify-email', path: '/verify-email', labelFa: 'تایید ایمیل', labelEn: 'Verify Email', title: 'تایید ایمیل | آکادمی تیجکس', description: 'تایید کد OTP ایمیل برای فعال‌سازی حساب کاربری.', titleEn: 'Verify Email | Tgex Academy', descriptionEn: 'Confirm your email OTP code to activate your account.', changefreq: 'yearly' }),
  nonIndexEntry({ id: 'seo-auth-arch', routeKey: 'auth-architecture', path: '/auth-architecture', labelFa: 'معماری احراز هویت', labelEn: 'Authentication Architecture', title: 'معماری احراز هویت | آکادمی تیجکس', description: 'فلوچارت امنیتی فرایند احراز هویت آکادمی تیجکس.', titleEn: 'Authentication Architecture | Tgex Academy', descriptionEn: 'Security flow diagram for Tgex Academy authentication.', changefreq: 'yearly' }),
  nonIndexEntry({ id: 'seo-dashboard', routeKey: 'dashboard', path: '/dashboard', labelFa: 'داشبورد کاربری', labelEn: 'User Dashboard', title: 'داشبورد کاربری | آکادمی تیجکس', description: 'پنل اختصاصی کاربران آکادمی تیجکس.', titleEn: 'User Dashboard | Tgex Academy', descriptionEn: 'Private member dashboard for Tgex Academy.', changefreq: 'never', priority: '0.1' }),
  nonIndexEntry({ id: 'seo-admin', routeKey: 'admin', path: '/admin', labelFa: 'پنل مدیریت', labelEn: 'Admin Console', title: 'پنل مدیریت | آکادمی تیجکس', description: 'کنسول مدیریت آکادمی تیجکس.', titleEn: 'Admin Console | Tgex Academy', descriptionEn: 'Tgex Academy administration console.', changefreq: 'never', priority: '0.0' }),
  nonIndexEntry({ id: 'seo-admin-login', routeKey: 'cwpm0idm203idm0i2c2i0m/admin/tgex/admin-login', path: '/cwpm0idm203idm0i2c2i0m/admin/tgex/admin-login', labelFa: 'درگاه ورود مدیران', labelEn: 'Restricted Admin Access', title: 'درگاه ورود مدیران | آکادمی تیجکس', description: 'ورود مدیریت آکادمی تیجکس.', titleEn: 'Restricted Admin Access', descriptionEn: 'Authorized administrators only.', changefreq: 'never', priority: '0.0' }),
  nonIndexEntry({ id: 'seo-contact', routeKey: 'contact', path: '/contact', labelFa: 'تماس و پشتیبانی', labelEn: 'Contact & Support Redirect', title: 'تماس و پشتیبانی | آکادمی تیجکس', description: 'هدایت به بخش پشتیبانی کاربران آکادمی تیجکس.', titleEn: 'Contact & Support | Tgex Academy', descriptionEn: 'Redirects to the Tgex Academy member support desk.' }),
  nonIndexEntry({ id: 'seo-support', routeKey: 'support', path: '/support', labelFa: 'پشتیبانی کاربران', labelEn: 'Member Support Redirect', title: 'پشتیبانی کاربران | آکادمی تیجکس', description: 'هدایت به بخش تیکت‌های پشتیبانی کاربران.', titleEn: 'Member Support | Tgex Academy', descriptionEn: 'Redirects to the Tgex Academy support ticket desk.' }),
  nonIndexEntry({ id: 'seo-support-tickets', routeKey: 'support-tickets', path: '/support-tickets', labelFa: 'تیکت‌های پشتیبانی', labelEn: 'Support Tickets', title: 'تیکت‌های پشتیبانی | آکادمی تیجکس', description: 'بخش تیکت‌های پشتیبانی کاربران آکادمی تیجکس.', titleEn: 'Support Tickets | Tgex Academy', descriptionEn: 'Tgex Academy member support tickets.' }),
  nonIndexEntry({ id: 'seo-copy-trading', routeKey: 'copy-trading', path: '/copy-trading', labelFa: 'کپی تریدینگ (مسیر قدیمی)', labelEn: 'Copy Trading Legacy Redirect', title: 'کپی تریدینگ | آکادمی تیجکس', description: 'مسیر قدیمی کپی تریدینگ آکادمی تیجکس.', titleEn: 'Copy Trading | Tgex Academy', descriptionEn: 'Legacy copy-trading route for Tgex Academy.' })
];

const PRIVATE_ROUTE_PREFIXES = ['admin-', 'dashboard-'];
const PRIVATE_ROUTE_KEYS = new Set<string>([
  'login',
  'signup',
  'register',
  'forgot-password',
  'reset-password',
  'verify-email',
  'auth-architecture',
  'dashboard',
  'admin',
  'contact',
  'support',
  'support-tickets',
  'copy-trading',
  'cwpm0idm203idm0i2c2i0m/admin/tgex/admin-login'
]);

export function isPrivateRouteKey(routeKey: string): boolean {
  const key = String(routeKey || '').trim();
  if (!key) return false;
  if (PRIVATE_ROUTE_KEYS.has(key)) return true;
  return PRIVATE_ROUTE_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/**
 * Creates a noindex SEO entry for a private/auth/dashboard/admin route that is
 * not explicitly listed in the store. This guarantees no private screen ever
 * falls back to the public homepage's indexable metadata.
 */
export function createPrivateSeoFallback(routeKey: string, path?: string): SeoPageEntry {
  const cleanKey = String(routeKey || 'private').replace(/^\/+/, '');
  const cleanPath = sanitizeCanonicalPath(path || (cleanKey ? `/${cleanKey}` : '/'));
  const label = cleanKey || 'private';
  return nonIndexEntry({
    id: `seo-private-${cleanKey.replace(/[^a-zA-Z0-9_-]/g, '-')}`,
    routeKey: cleanKey,
    path: cleanPath,
    labelFa: `صفحه خصوصی ${label}`,
    labelEn: `Private page ${label}`,
    title: 'صفحه خصوصی | آکادمی تیجکس',
    description: 'این صفحه فقط برای کاربران مجاز آکادمی تیجکس در دسترس است.',
    titleEn: 'Private Page | Tgex Academy',
    descriptionEn: 'This page is available only to authorized Tgex Academy users.',
    changefreq: 'never',
    priority: '0.0'
  });
}

export function findSeoEntry(
  pages: SeoPageEntry[],
  currentPage: PageId | string,
  blogSlug?: string
): SeoPageEntry | undefined {
  if (currentPage === 'blog-detail') {
    const slug = String(blogSlug || '').trim();
    const found = slug
      ? pages.find((p) => p.path === `/blog/${slug}` || p.routeKey === `blog:${slug}`)
      : undefined;
    if (found) return found;
    return createPrivateSeoFallback('blog-detail', slug ? `/blog/${slug}` : '/blog');
  }
  const normalizedKey = currentPage === 'register' ? 'register' : currentPage;
  const found = pages.find((p) => p.routeKey === normalizedKey || p.path === `/${normalizedKey}`);
  if (found) return found;
  if (isPrivateRouteKey(normalizedKey)) return createPrivateSeoFallback(normalizedKey);
  return pages.find((p) => p.routeKey === 'home');
}

/** Routes that must never be indexed/crawled, even when not in the SEO store. */
export function collectRobotsDisallowPaths(pages: SeoPageEntry[]): string[] {
  const paths = new Set<string>(['/api/']);
  pages.filter((p) => p.noindex || p.category === 'non_index').forEach((p) => {
    paths.add(sanitizeCanonicalPath(p.path));
  });
  ['/admin', '/dashboard', '/login', '/signup', '/register', '/forgot-password', '/reset-password', '/verify-email', '/auth-architecture', '/contact', '/support', '/support-tickets', '/copy-trading'].forEach((p) => paths.add(p));
  return Array.from(paths).sort();
}
