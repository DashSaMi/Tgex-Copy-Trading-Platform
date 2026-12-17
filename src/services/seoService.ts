import { PageId } from '../types';
import { blogService } from './blogService';
import { adminAuthService } from './adminAuthService';
import { getDoc, setDoc } from './db/docStore';

export type SeoPageCategory = 'public' | 'blog' | 'non_index';
export type SeoChangeFreq = 'always' | 'hourly' | 'daily' | 'weekly' | 'monthly' | 'yearly' | 'never';
export type SeoSchemaType = 'WebPage' | 'WebApplication' | 'Article' | 'FAQPage' | 'Organization';

export interface SeoPageEntry {
  id: string;
  routeKey: string;
  path: string;
  labelFa: string;
  labelEn: string;
  category: SeoPageCategory;
  noindex: boolean;
  title: string;
  description: string;
  keywords: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogImageAlt: string;
  ogType: 'website' | 'article';
  twitterCard: 'summary' | 'summary_large_image';
  twitterTitle: string;
  twitterDescription: string;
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

const SEO_STORAGE_KEY = 'tgex_seo_manager_v1';
const TODAY_ISO = new Date().toISOString().split('T')[0];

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
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    try {
      const parsed = new URL(raw);
      return parsed.pathname || '/';
    } catch {
      return '/';
    }
  }
  return raw.startsWith('/') ? raw : `/${raw}`;
}

export const DEFAULT_PUBLIC_PAGES: SeoPageEntry[] = [
  {
    id: 'seo-home',
    routeKey: 'home',
    path: '/',
    labelFa: 'صفحه اصلی (لندینگ پیج)',
    labelEn: 'Home Landing Page',
    category: 'public',
    noindex: false,
    title: 'تیجکس (TGEX) — پلتفرم کپی تریدینگ پیشرفته و ماتریس ۲۰ سطحی',
    description: 'پلتفرم تیجکس (TGEX): اتصال مستقیم به صرافی بدون حضانت سرمایه، کپی تریدینگ هوشمند و ساختار درآمدی شفاف ۲۰ سطحی بر پایه سود واقعی.',
    keywords: 'تیجکس, TGEX, کپی تریدینگ, ماتریس ۲۰ سطحی, درآمد دلاری, صرافی ارز دیجیتال, مدیریت سرمایه',
    ogTitle: 'TGEX — پلتفرم یکپارچه کپی تریدینگ و ساختار شبکه‌ای ۲۰ سطحی',
    ogDescription: 'کپی تریدینگ غیرحضانتی، همگام‌سازی لحظه‌ای معاملات و پاداش شفاف بر اساس سود واقعی (Realized Profit).',
    ogImage: '',
    ogImageAlt: 'نمایی از پلتفرم کپی تریدینگ و ماتریس تیجکس TGEX',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'TGEX — کپی تریدینگ و شبکه ۲۰ سطحی',
    twitterDescription: 'تجربه معاملات خودکار غیرحضانتی و ساختار پاداش بر پایه سود واقعی.',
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
    labelFa: 'درباره ما و زیرساخت',
    labelEn: 'About Us & Architecture',
    category: 'public',
    noindex: false,
    title: 'درباره تیجکس (TGEX) | معماری امنیت غیرحضانتی و چشم‌انداز جهانی',
    description: 'آشنایی با ماموریت، چشم‌انداز جهانی و ۳ ستون معماری تیجکس: عدم تصدی سرمایه، ماتریس اسپیل‌اور ۲۰ لایه و اجرای کم‌تأخیر.',
    keywords: 'درباره تیجکس, معماری TGEX, کپی تریدینگ غیرحضانتی, امنیت API',
    ogTitle: 'درباره پلتفرم تیجکس (TGEX)',
    ogDescription: 'زیرساخت شفاف و غیرحضانتی کپی تریدینگ با همگام‌سازی سریع.',
    ogImage: '',
    ogImageAlt: 'معماری امنیتی و زیرساخت تیجکس',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'درباره تیجکس (TGEX)',
    twitterDescription: 'آشنایی با ماموریت و معماری فنی پلتفرم تیجکس.',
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
    labelFa: 'سطوح درآمدی ۲۰ گانه (A تا T)',
    labelEn: '20-Level Matrix Structure',
    category: 'public',
    noindex: false,
    title: 'ساختار ماتریس ۲۰ سطحی (Level A تا T) | تیجکس',
    description: 'بررسی کامل جدول درصدهای ۲۰ سطح ماتریس تیجکس از سطح A تا T، شرایط فعال‌سازی لایه‌ها و نحوه تسویه بر پایه سود واقعی.',
    keywords: 'سطوح ۲۰ گانه, ماتریس A تا T, پورسانت شبکه, طرح درآمدی TGEX',
    ogTitle: 'ماتریس درآمدی ۲۰ سطحی تیجکس',
    ogDescription: 'توزیع عادلانه ۱۴٪ سود واقعی در ۲۰ لایه ساختار شبکه‌ای.',
    ogImage: '',
    ogImageAlt: 'ساختار سطوح ۲۰ لایه‌ای تیجکس',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'سطوح ۲۰ گانه ماتریس تیجکس',
    twitterDescription: 'جزئیات کامل لول‌های A تا T و درصدهای سود محقق‌شده.',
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
    labelFa: 'رتبه‌ها و استخر رهبری (Ranks)',
    labelEn: 'Ranks & Leadership Pool',
    category: 'public',
    noindex: false,
    title: 'رتبه‌های راهبری و استخر پاداش ۳٪ | تیجکس (TGEX)',
    description: 'شرایط ارتقا از Starter تا Ambassador، ضرایب پاداش رتبه‌ها و سهم استخر رهبری ۳٪ از سود کل اکوسیستم تیجکس.',
    keywords: 'رتبه‌های تیجکس, استخر رهبری, Starter, Manager, Ambassador',
    ogTitle: 'جدول رتبه‌های راهبری تیجکس',
    ogDescription: 'مسیر پیشرفت رتبه‌ها، شرایط AUM و پاداش استخر رهبری.',
    ogImage: '',
    ogImageAlt: 'سیستم رتبه‌بندی و پاداش راهبران تیجکس',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'رتبه‌های راهبری تیجکس',
    twitterDescription: 'شرایط احراز رتبه‌ها و مزایای استخر ۳٪ رهبری.',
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
    labelFa: 'مجله تحلیلی، بلاگ و ولاگ',
    labelEn: 'Blog & Vlog Portal',
    category: 'public',
    noindex: false,
    title: 'مجله تحلیلی و آموزش کپی تریدینگ | بلاگ و ولاگ تیجکس',
    description: 'مقالات تخصصی، تحلیل‌های ویدئویی، آموزش مدیریت ریسک، امنیت API و راهنمای کامل ماتریس ۲۰ سطحی در بلاگ تیجکس.',
    keywords: 'بلاگ تیجکس, ولاگ تریدینگ, آموزش کپی تریدینگ, تحلیل بازار رمزارز',
    ogTitle: 'بلاگ و مرکز دانش تیجکس (TGEX)',
    ogDescription: 'جدیدترین آموزش‌ها و مقالات تخصصی فین‌تک، کپی تریدینگ و مدیریت ریسک.',
    ogImage: '',
    ogImageAlt: 'مجله تخصصی و بلاگ تیجکس',
    ogType: 'website',
    twitterCard: 'summary_large_image',
    twitterTitle: 'بلاگ تخصصی تیجکس',
    twitterDescription: 'مقالات و ویدئوهای آموزشی کپی تریدینگ و مدیریت سرمایه.',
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
    labelFa: 'سوالات متداول (FAQ)',
    labelEn: 'Frequently Asked Questions',
    category: 'public',
    noindex: false,
    title: 'سوالات متداول کاربران درباره کپی تریدینگ و پورسانت | تیجکس',
    description: 'پاسخ کامل به پرسش‌های پرتکرار درباره امنیت کلیدهای API، احراز هویت KYC، تسویه تتر TRC20 و نحوه عملکرد ماتریس ۲۰ سطحی.',
    keywords: 'سوالات متداول تیجکس, راهنمای ثبت نام TGEX, برداشت تتر, امنیت API',
    ogTitle: 'پرسش‌های متداول تیجکس (FAQ)',
    ogDescription: 'هر آنچه باید درباره ثبت‌نام، اتصال امن و محاسبه پاداش بدانید.',
    ogImage: '',
    ogImageAlt: 'سوالات متداول پلتفرم تیجکس',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'سوالات متداول تیجکس',
    twitterDescription: 'پاسخ به سوالات رایج کاربران و تریدرها.',
    twitterImage: '',
    canonicalPath: '/faq',
    schemaType: 'FAQPage',
    changefreq: 'weekly',
    priority: '0.8',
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
    title: 'قوانین و شرایط استفاده از خدمات | تیجکس (TGEX)',
    description: 'متن کامل ضوابط قانونی، قوانین انطباق حساب‌های کاربری و آیین‌نامه استفاده از خدمات کپی تریدینگ تیجکس.',
    keywords: 'قوانین تیجکس, شرایط استفاده, آیین‌نامه TGEX',
    ogTitle: 'شرایط و قوانین استفاده — تیجکس',
    ogDescription: 'آیین‌نامه قانونی و مقررات فعالیت در پلتفرم تیجکس.',
    ogImage: '',
    ogImageAlt: 'قوانین و مقررات تیجکس',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'قوانین و شرایط استفاده — تیجکس',
    twitterDescription: 'ضوابط فعالیت و حقوق کاربران در تیجکس.',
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
    title: 'سیاست حفظ حریم خصوصی و حفاظت از داده‌ها | تیجکس',
    description: 'نحوه رمزنگاری اطلاعات کاربران، حفاظت از کلیدهای API صرافی و سیاست‌های محرمانگی داده‌ها در تیجکس.',
    keywords: 'حریم خصوصی تیجکس, امنیت اطلاعات, رمزنگاری داده',
    ogTitle: 'حریم خصوصی — تیجکس',
    ogDescription: 'سیاست‌های حفاظت از داده و استانداردهای امنیتی تیجکس.',
    ogImage: '',
    ogImageAlt: 'حریم خصوصی و امنیت داده‌ها در تیجکس',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'حریم خصوصی — تیجکس',
    twitterDescription: 'حفاظت از داده‌ها و حریم شخصی کاربران.',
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
    title: 'بیانیه افشای ریسک بازارهای مالی و کپی تریدینگ | تیجکس',
    description: 'اطلاع‌رسانی شفاف درباره ریسک نوسانات بازار ارزهای دیجیتال، اهرم معاملاتی و مسئولیت مدیریت سرمایه در کپی تریدینگ.',
    keywords: 'افشای ریسک, مدیریت ریسک رمزارز, کپی تریدینگ',
    ogTitle: 'افشای ریسک — تیجکس',
    ogDescription: 'شناخت ریسک‌های ذاتی بازارهای مالی پیش از شروع کپی تریدینگ.',
    ogImage: '',
    ogImageAlt: 'بیانیه افشای ریسک تیجکس',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'بیانیه افشای ریسک — تیجکس',
    twitterDescription: 'شفافیت کامل در مورد ریسک‌های معاملاتی.',
    twitterImage: '',
    canonicalPath: '/risk',
    schemaType: 'WebPage',
    changefreq: 'monthly',
    priority: '0.5',
    lastmod: TODAY_ISO
  }
];

export const DEFAULT_NON_INDEX_PAGES: SeoPageEntry[] = [
  {
    id: 'seo-login',
    routeKey: 'login',
    path: '/login',
    labelFa: 'صفحه ورود کاربران',
    labelEn: 'User Login',
    category: 'non_index',
    noindex: true,
    title: 'ورود به حساب کاربری | تیجکس (TGEX)',
    description: 'ورود امن با ایمیل و رمز عبور به داشبورد اختصاصی تیجکس.',
    keywords: 'ورود تیجکس, login',
    ogTitle: 'ورود به تیجکس',
    ogDescription: 'دسترسی امن به حساب کاربری تیجکس.',
    ogImage: '',
    ogImageAlt: 'ورود به تیجکس',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'ورود به تیجکس',
    twitterDescription: 'ورود به پنل کاربری تیجکس.',
    twitterImage: '',
    canonicalPath: '/login',
    schemaType: 'WebPage',
    changefreq: 'monthly',
    priority: '0.3',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-signup',
    routeKey: 'signup',
    path: '/signup',
    labelFa: 'صفحه ثبت‌نام کاربران',
    labelEn: 'User Sign Up',
    category: 'non_index',
    noindex: true,
    title: 'ثبت‌نام و ایجاد حساب جدید | تیجکس (TGEX)',
    description: 'ثبت‌نام سریع با کد معرف و فعال‌سازی حساب کپی تریدینگ تیجکس.',
    keywords: 'ثبت نام تیجکس, signup',
    ogTitle: 'ثبت‌نام در تیجکس',
    ogDescription: 'ساخت حساب کاربری جدید در پلتفرم تیجکس.',
    ogImage: '',
    ogImageAlt: 'ثبت‌نام در تیجکس',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'ثبت‌نام در تیجکس',
    twitterDescription: 'عضویت در اکوسیستم کپی تریدینگ تیجکس.',
    twitterImage: '',
    canonicalPath: '/signup',
    schemaType: 'WebPage',
    changefreq: 'monthly',
    priority: '0.3',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-forgot-password',
    routeKey: 'forgot-password',
    path: '/forgot-password',
    labelFa: 'بازیابی رمز عبور',
    labelEn: 'Forgot Password',
    category: 'non_index',
    noindex: true,
    title: 'بازیابی رمز عبور | تیجکس',
    description: 'درخواست کد یا لینک بازیابی رمز عبور حساب کاربری تیجکس.',
    keywords: 'بازیابی رمز عبور, forgot password',
    ogTitle: 'بازیابی رمز عبور — تیجکس',
    ogDescription: 'بازیابی امن دسترسی به حساب کاربری.',
    ogImage: '',
    ogImageAlt: 'بازیابی رمز عبور',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'بازیابی رمز عبور — تیجکس',
    twitterDescription: 'بازیابی رمز عبور حساب تیجکس.',
    twitterImage: '',
    canonicalPath: '/forgot-password',
    schemaType: 'WebPage',
    changefreq: 'yearly',
    priority: '0.2',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-reset-password',
    routeKey: 'reset-password',
    path: '/reset-password',
    labelFa: 'تغییر رمز عبور جدید',
    labelEn: 'Reset Password',
    category: 'non_index',
    noindex: true,
    title: 'تنظیم رمز عبور جدید | تیجکس',
    description: 'ثبت رمز عبور جدید برای حساب کاربری تیجکس.',
    keywords: 'تغییر رمز, reset password',
    ogTitle: 'تنظیم رمز جدید — تیجکس',
    ogDescription: 'ثبت رمز عبور جدید.',
    ogImage: '',
    ogImageAlt: 'تنظیم رمز جدید',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'تنظیم رمز جدید — تیجکس',
    twitterDescription: 'به‌روزرسانی رمز عبور.',
    twitterImage: '',
    canonicalPath: '/reset-password',
    schemaType: 'WebPage',
    changefreq: 'yearly',
    priority: '0.2',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-verify-email',
    routeKey: 'verify-email',
    path: '/verify-email',
    labelFa: 'تایید ایمیل (OTP)',
    labelEn: 'Verify Email OTP',
    category: 'non_index',
    noindex: true,
    title: 'تایید کد یک‌بار مصرف ایمیل | تیجکس',
    description: 'وارد کردن کد ۶ رقمی ارسال‌شده به ایمیل جهت فعال‌سازی حساب.',
    keywords: 'تایید ایمیل, OTP',
    ogTitle: 'تایید ایمیل — تیجکس',
    ogDescription: 'تکمیل احراز هویت ایمیل.',
    ogImage: '',
    ogImageAlt: 'تایید ایمیل',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'تایید ایمیل — تیجکس',
    twitterDescription: 'تایید ایمیل کاربری.',
    twitterImage: '',
    canonicalPath: '/verify-email',
    schemaType: 'WebPage',
    changefreq: 'yearly',
    priority: '0.2',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-auth-arch',
    routeKey: 'auth-architecture',
    path: '/auth-architecture',
    labelFa: 'نمودار معماری احراز هویت',
    labelEn: 'Auth Flow Architecture',
    category: 'non_index',
    noindex: true,
    title: 'معماری جریان احراز هویت | تیجکس',
    description: 'مستندات فنی جریان ورود، ثبت‌نام و امنیت توکن‌ها.',
    keywords: 'auth architecture',
    ogTitle: 'معماری احراز هویت — تیجکس',
    ogDescription: 'ساختار فنی امنیت حساب‌ها.',
    ogImage: '',
    ogImageAlt: 'معماری احراز هویت',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'معماری احراز هویت — تیجکس',
    twitterDescription: 'فلوچارت امنیتی تیجکس.',
    twitterImage: '',
    canonicalPath: '/auth-architecture',
    schemaType: 'WebPage',
    changefreq: 'yearly',
    priority: '0.2',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-dashboard',
    routeKey: 'dashboard',
    path: '/dashboard',
    labelFa: 'داشبورد کاربری (پنل کاربران)',
    labelEn: 'User Dashboard',
    category: 'non_index',
    noindex: true,
    title: 'داشبورد کاربری و مدیریت شبکه | تیجکس',
    description: 'پنل اختصاصی کاربر جهت مشاهده سود کپی تریدینگ، درآمد شبکه ۲۰ سطحی و برداشت تتر.',
    keywords: 'داشبورد تیجکس, پنل کاربری',
    ogTitle: 'داشبورد کاربری — تیجکس',
    ogDescription: 'مدیریت حساب، درآمدها و ساختار شبکه.',
    ogImage: '',
    ogImageAlt: 'داشبورد کاربری تیجکس',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'داشبورد کاربری — تیجکس',
    twitterDescription: 'پنل مدیریت کاربران تیجکس.',
    twitterImage: '',
    canonicalPath: '/dashboard',
    schemaType: 'WebPage',
    changefreq: 'never',
    priority: '0.1',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-admin',
    routeKey: 'admin',
    path: '/admin',
    labelFa: 'کنسول مدیریت کل (Admin)',
    labelEn: 'Admin Management Console',
    category: 'non_index',
    noindex: true,
    title: 'کنسول مدیریت مرکزی | تیجکس',
    description: 'بخش محرمانه مدیریت کاربران، تسویه‌ها، سطوح و تنظیمات سامانه.',
    keywords: 'admin console',
    ogTitle: 'Admin Console — TGEX',
    ogDescription: 'Restricted administrative interface.',
    ogImage: '',
    ogImageAlt: 'Admin Console',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'Admin Console — TGEX',
    twitterDescription: 'Restricted administrative interface.',
    twitterImage: '',
    canonicalPath: '/admin',
    schemaType: 'WebPage',
    changefreq: 'never',
    priority: '0.0',
    lastmod: TODAY_ISO
  },
  {
    id: 'seo-admin-login',
    routeKey: 'cwpm0idm203idm0i2c2i0m/admin/tgex/admin-login',
    path: '/cwpm0idm203idm0i2c2i0m/admin/tgex/admin-login',
    labelFa: 'درگاه اختصاصی ورود ادمین',
    labelEn: 'Restricted Admin Login',
    category: 'non_index',
    noindex: true,
    title: 'درگاه امنیتی مدیریت | TGEX',
    description: 'ورود اختصاصی مدیران سیستم تیجکس.',
    keywords: 'admin login',
    ogTitle: 'Restricted Admin Access',
    ogDescription: 'Authorized administrators only.',
    ogImage: '',
    ogImageAlt: 'Admin Access',
    ogType: 'website',
    twitterCard: 'summary',
    twitterTitle: 'Restricted Admin Access',
    twitterDescription: 'Authorized administrators only.',
    twitterImage: '',
    canonicalPath: '/cwpm0idm203idm0i2c2i0m/admin/tgex/admin-login',
    schemaType: 'WebPage',
    changefreq: 'never',
    priority: '0.0',
    lastmod: TODAY_ISO
  }
];

function escapeXml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getDefaultBaseUrl(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'https://tgex.online';
}

class SeoService {
  private state: SeoStoreState;
  private listeners: Array<(state: SeoStoreState) => void> = [];
  // Guards against re-entrant persist() calls. persist() dispatches
  // `tgex_seo_updated`, and a listener re-applies SEO (which would otherwise
  // call persist() again), causing a "Maximum call stack size exceeded" loop.
  private persisting = false;

  constructor() {
    this.state = this.loadInitialState();
    this.syncBlogEntries();
    // Re-read once the SQL snapshot has been hydrated (docs load after import).
    if (typeof window !== 'undefined') {
      window.addEventListener('tgex_documents_hydrated', () => {
        this.state = this.loadInitialState();
        this.syncBlogEntries();
        this.listeners.forEach((cb) => cb(this.state));
      });
    }
  }

  private loadInitialState(): SeoStoreState {
    const baseDefaults: SeoStoreState = {
      siteName: 'تیجکس (TGEX)',
      baseUrl: getDefaultBaseUrl(),
      defaultOgImage: '',
      pages: [...DEFAULT_PUBLIC_PAGES, ...DEFAULT_NON_INDEX_PAGES],
      robots: {
        userAgent: '*',
        allowAllPublic: true,
        crawlDelay: 0,
        customRules: '',
        includeSitemap: true
      },
      updatedAt: new Date().toISOString()
    };

    try {
      const parsed = getDoc<Partial<SeoStoreState> | null>(SEO_STORAGE_KEY, null);
      if (!parsed) return baseDefaults;
      const storedPages = Array.isArray(parsed.pages) ? parsed.pages : [];
      const mergedMap = new Map<string, SeoPageEntry>();

      [...DEFAULT_PUBLIC_PAGES, ...DEFAULT_NON_INDEX_PAGES].forEach((def) => {
        mergedMap.set(def.id, def);
      });
      storedPages.forEach((p) => {
        if (p && p.id && p.path) {
          mergedMap.set(p.id, {
            ...p,
            path: sanitizeCanonicalPath(p.path),
            canonicalPath: sanitizeCanonicalPath(p.canonicalPath || p.path),
            ogImage: sanitizeSafeUrl(p.ogImage, ''),
            twitterImage: sanitizeSafeUrl(p.twitterImage || p.ogImage, '')
          });
        }
      });

      return {
        siteName: parsed.siteName || baseDefaults.siteName,
        baseUrl: sanitizeSafeUrl(parsed.baseUrl || '', baseDefaults.baseUrl) || baseDefaults.baseUrl,
        defaultOgImage: sanitizeSafeUrl(parsed.defaultOgImage || '', '') || '',
        pages: Array.from(mergedMap.values()),
        robots: {
          ...baseDefaults.robots,
          ...(parsed.robots || {})
        },
        updatedAt: parsed.updatedAt || new Date().toISOString()
      };
    } catch {
      return baseDefaults;
    }
  }

  public syncBlogEntries(persist = true): SeoPageEntry[] {
    const posts = blogService.getAllPosts();
    const existingById = new Map(this.state.pages.map((p) => [p.id, p]));
    const staticPages = this.state.pages.filter((p) => p.category !== 'blog');

    const blogPages: SeoPageEntry[] = posts.map((post) => {
      const seoId = `seo-blog-${post.id}`;
      const existing = existingById.get(seoId);
      const slugPath = `/blog/${post.slug}`;
      const ogImage = sanitizeSafeUrl(
        post.seo?.ogImage || existing?.ogImage || post.coverImage,
        post.coverImage || ''
      );
      const title = post.seo?.metaTitle || existing?.title || post.title;
      const description = post.seo?.metaDescription || existing?.description || post.summary;
      const keywords = post.seo?.keywords || post.seo?.focusKeyword || existing?.keywords || (post.tags || []).join(', ');
      const noindex = typeof post.seo?.noIndex === 'boolean'
        ? post.seo.noIndex
        : existing?.noindex ?? (post.status !== 'published');

      return {
        id: seoId,
        routeKey: `blog:${post.slug}`,
        path: slugPath,
        labelFa: post.title,
        labelEn: post.titleEn || post.slug,
        category: 'blog',
        noindex,
        title,
        description,
        keywords,
        ogTitle: post.seo?.ogTitle || existing?.ogTitle || title,
        ogDescription: post.seo?.ogDescription || existing?.ogDescription || description,
        ogImage,
        ogImageAlt: post.seo?.ogImageAlt || existing?.ogImageAlt || post.title,
        ogType: 'article',
        twitterCard: post.seo?.twitterCard || existing?.twitterCard || 'summary_large_image',
        twitterTitle: existing?.twitterTitle || post.seo?.ogTitle || title,
        twitterDescription: existing?.twitterDescription || post.seo?.ogDescription || description,
        twitterImage: existing?.twitterImage || ogImage,
        canonicalPath: sanitizeCanonicalPath(post.seo?.canonicalUrl || existing?.canonicalPath || slugPath),
        schemaType: 'Article',
        changefreq: existing?.changefreq || 'weekly',
        priority: existing?.priority || '0.8',
        lastmod: post.updatedAt || post.publishedAt || TODAY_ISO,
        blogPostId: post.id,
        blogStatus: post.status
      };
    });

    this.state = {
      ...this.state,
      pages: [...staticPages, ...blogPages]
    };
    if (persist) this.persist();
    return this.state.pages;
  }

  private persist() {
    // Re-entrancy guard: a dispatched `tgex_seo_updated` listener may re-apply
    // SEO (applyPageSeoToDocument -> syncBlogEntries -> persist). Without this
    // guard that cycle recurses until the call stack overflows.
    if (this.persisting) return;
    this.persisting = true;
    try {
      setDoc(SEO_STORAGE_KEY, this.state);
      window.dispatchEvent(new CustomEvent('tgex_seo_updated', { detail: this.state }));
    } catch {
      // Ignore storage errors
    } finally {
      this.persisting = false;
    }
    this.listeners.forEach((cb) => cb(this.state));
  }

  public getState(): SeoStoreState {
    return {
      ...this.state,
      pages: [...this.state.pages],
      robots: { ...this.state.robots }
    };
  }

  public subscribe(cb: (state: SeoStoreState) => void): () => void {
    this.listeners.push(cb);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== cb);
    };
  }

  public updatePage(id: string, patch: Partial<SeoPageEntry>): SeoStoreState {
    const updatedPages = this.state.pages.map((entry) => {
      if (entry.id !== id) return entry;
      const merged: SeoPageEntry = {
        ...entry,
        ...patch,
        path: sanitizeCanonicalPath(patch.path ?? entry.path),
        canonicalPath: sanitizeCanonicalPath(patch.canonicalPath ?? entry.canonicalPath),
        ogImage: sanitizeSafeUrl(patch.ogImage ?? entry.ogImage, entry.ogImage || ''),
        twitterImage: sanitizeSafeUrl(patch.twitterImage ?? patch.ogImage ?? entry.twitterImage, entry.twitterImage || ''),
        lastmod: new Date().toISOString().split('T')[0]
      };

      // Sync back to blogService if this is a blog/vlog post
      if (merged.category === 'blog' && merged.blogPostId) {
        const currentPost = blogService.getPostById(merged.blogPostId);
        if (currentPost) {
          blogService.updatePost(merged.blogPostId, {
            seo: {
              ...currentPost.seo,
              metaTitle: merged.title,
              metaDescription: merged.description,
              focusKeyword: merged.keywords.split(',')[0]?.trim() || currentPost.seo.focusKeyword,
              keywords: merged.keywords,
              canonicalUrl: merged.canonicalPath,
              ogTitle: merged.ogTitle,
              ogDescription: merged.ogDescription,
              ogImage: merged.ogImage,
              ogImageAlt: merged.ogImageAlt,
              twitterCard: merged.twitterCard,
              noIndex: merged.noindex
            }
          });
        }
      }

      return merged;
    });

    this.state = {
      ...this.state,
      pages: updatedPages,
      updatedAt: new Date().toISOString()
    };
    this.persist();
    return this.getState();
  }

  public toggleNoIndex(id: string): SeoStoreState {
    const target = this.state.pages.find((p) => p.id === id);
    if (!target) return this.getState();
    return this.updatePage(id, { noindex: !target.noindex });
  }

  public updateGlobalSettings(patch: Partial<Pick<SeoStoreState, 'siteName' | 'baseUrl' | 'defaultOgImage'>>): SeoStoreState {
    this.state = {
      ...this.state,
      siteName: patch.siteName !== undefined ? patch.siteName : this.state.siteName,
      baseUrl: patch.baseUrl !== undefined ? (sanitizeSafeUrl(patch.baseUrl, getDefaultBaseUrl()) || getDefaultBaseUrl()) : this.state.baseUrl,
      defaultOgImage: patch.defaultOgImage !== undefined ? (sanitizeSafeUrl(patch.defaultOgImage, '') || '') : this.state.defaultOgImage,
      updatedAt: new Date().toISOString()
    };
    this.persist();
    return this.getState();
  }

  public updateRobots(patch: Partial<RobotsConfig>): SeoStoreState {
    this.state = {
      ...this.state,
      robots: {
        ...this.state.robots,
        ...patch
      },
      updatedAt: new Date().toISOString()
    };
    this.persist();
    return this.getState();
  }

  public resetDefaults(): SeoStoreState {
    setDoc(SEO_STORAGE_KEY, null);
    this.state = this.loadInitialState();
    this.syncBlogEntries();
    return this.getState();
  }

  public generateSitemapXml(originOverride?: string): string {
    const base = sanitizeSafeUrl(originOverride || this.state.baseUrl, getDefaultBaseUrl()).replace(/\/+$/, '');
    const indexable = this.state.pages.filter((p) => {
      if (p.noindex) return false;
      if (p.category === 'blog' && p.blogStatus && p.blogStatus !== 'published') return false;
      return true;
    });

    const urlNodes = indexable.map((entry) => {
      const fullLoc = `${base}${entry.canonicalPath === '/' ? '/' : entry.canonicalPath}`;
      const imageBlock = entry.ogImage
        ? `\n    <image:image>\n      <image:loc>${escapeXml(entry.ogImage.startsWith('http') ? entry.ogImage : `${base}${entry.ogImage}`)}</image:loc>\n      <image:title>${escapeXml(entry.ogImageAlt || entry.title)}</image:title>\n    </image:image>`
        : '';
      return `  <url>
    <loc>${escapeXml(fullLoc)}</loc>
    <lastmod>${escapeXml(entry.lastmod || TODAY_ISO)}</lastmod>
    <changefreq>${escapeXml(entry.changefreq || 'weekly')}</changefreq>
    <priority>${escapeXml(entry.priority || '0.7')}</priority>${imageBlock}
  </url>`;
    });

    return `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"
        xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">
${urlNodes.join('\n')}
</urlset>`;
  }

  public generateRobotsTxt(originOverride?: string): string {
    const base = sanitizeSafeUrl(originOverride || this.state.baseUrl, getDefaultBaseUrl()).replace(/\/+$/, '');
    const { robots, pages } = this.state;
    const lines: string[] = [
      `# TGEX Robots & Crawling Policy (Auto-generated by Admin SEO Console)`,
      `User-agent: ${(robots.userAgent || '*').replace(/[\r\n]+/g, ' ').trim()}`,
      robots.allowAllPublic ? 'Allow: /' : 'Disallow: /'
    ];

    if (robots.crawlDelay && robots.crawlDelay > 0) {
      lines.push(`Crawl-delay: ${Math.min(60, Math.max(1, Math.floor(robots.crawlDelay)))}`);
    }

    lines.push('Disallow: /api/');

    const noindexPaths = Array.from(
      new Set(pages.filter((p) => p.noindex).map((p) => p.path))
    );
    noindexPaths.forEach((p) => {
      lines.push(`Disallow: ${p.replace(/[\r\n]+/g, '')}`);
    });

    if (robots.customRules && robots.customRules.trim()) {
      lines.push('');
      lines.push('# Custom Directives');
      robots.customRules
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter((line) => line.length > 0 && !line.includes('\0'))
        .forEach((line) => lines.push(line));
    }

    if (robots.includeSitemap) {
      lines.push('');
      lines.push(`Sitemap: ${base}/sitemap.xml`);
    }

    return lines.join('\n');
  }

  public async syncToServer(): Promise<{ success: boolean; message: string }> {
    const token = adminAuthService.getCurrentSession()?.token;
    if (!token) {
      return {
        success: false,
        message: 'توکن احراز هویت مدیریت یافت نشد. لطفاً مجدداً وارد پنل مدیریت شوید.'
      };
    }

    try {
      const response = await fetch('/api/seo/config', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          siteName: this.state.siteName,
          baseUrl: this.state.baseUrl,
          robots: this.state.robots,
          pages: this.state.pages.map((p) => ({
            id: p.id,
            routeKey: p.routeKey,
            path: p.path,
            category: p.category,
            noindex: p.noindex,
            title: p.title,
            description: p.description,
            keywords: p.keywords,
            ogImage: p.ogImage,
            ogImageAlt: p.ogImageAlt,
            canonicalPath: p.canonicalPath,
            changefreq: p.changefreq,
            priority: p.priority,
            lastmod: p.lastmod,
            blogStatus: p.blogStatus
          }))
        })
      });
      const payload = await response.json().catch(() => null);
      if (!response.ok || !payload?.success) {
        return {
          success: false,
          message: payload?.message || 'خطا در همگام‌سازی تنظیمات با سرور.'
        };
      }
      return {
        success: true,
        message: 'تنظیمات سئو، Sitemap.xml و Robots.txt با موفقیت روی سرور زنده اعمال شد.'
      };
    } catch {
      return {
        success: false,
        message: 'خطا در برقراری ارتباط با سرور برای ذخیره تنظیمات سئو.'
      };
    }
  }

  public applyPageSeoToDocument(currentPage: PageId, blogSlug?: string, language: 'fa' | 'en' = 'fa') {
    if (typeof document === 'undefined') return;

    // Read-only sync into in-memory state for accurate meta tags; do NOT persist
    // here, otherwise it re-dispatches `tgex_seo_updated` and recurses.
    this.syncBlogEntries(false);

    let entry: SeoPageEntry | undefined;
    if (currentPage === 'blog-detail' && blogSlug) {
      entry = this.state.pages.find((p) => p.path === `/blog/${blogSlug}` || p.routeKey === `blog:${blogSlug}`);
    }
    if (!entry) {
      const normalizedKey = currentPage === 'register' ? 'signup' : currentPage;
      entry = this.state.pages.find((p) => p.routeKey === normalizedKey || p.path === `/${normalizedKey}`);
    }
    if (!entry) {
      entry = this.state.pages.find((p) => p.routeKey === 'home');
    }
    if (!entry) return;

    const base = sanitizeSafeUrl(this.state.baseUrl, getDefaultBaseUrl()).replace(/\/+$/, '');
    const canonicalHref = `${base}${entry.canonicalPath === '/' ? '/' : entry.canonicalPath}`;
    const absoluteOgImage = entry.ogImage
      ? (entry.ogImage.startsWith('http') ? entry.ogImage : `${base}${entry.ogImage.startsWith('/') ? entry.ogImage : `/${entry.ogImage}`}`)
      : '';

    document.title = entry.title;

    const upsertMeta = (attrName: 'name' | 'property', attrVal: string, content: string) => {
      let el = document.querySelector(`meta[${attrName}="${attrVal}"]`);
      if (!el) {
        el = document.createElement('meta');
        el.setAttribute(attrName, attrVal);
        document.head.appendChild(el);
      }
      el.setAttribute('content', content);
    };

    // Removes a meta tag entirely (used when no image is configured so we never
    // emit a broken og:image / twitter:image reference).
    const removeMeta = (attrName: 'name' | 'property', attrVal: string) => {
      document.querySelectorAll(`meta[${attrName}="${attrVal}"]`).forEach((el) => el.remove());
    };

    upsertMeta('name', 'description', entry.description);
    upsertMeta('name', 'keywords', entry.keywords);
    upsertMeta('name', 'robots', entry.noindex ? 'noindex, nofollow' : 'index, follow, max-image-preview:large');

    upsertMeta('property', 'og:site_name', this.state.siteName);
    upsertMeta('property', 'og:title', entry.ogTitle || entry.title);
    upsertMeta('property', 'og:description', entry.ogDescription || entry.description);
    upsertMeta('property', 'og:type', entry.ogType || 'website');
    upsertMeta('property', 'og:url', canonicalHref);
    if (absoluteOgImage) {
      upsertMeta('property', 'og:image', absoluteOgImage);
      upsertMeta('property', 'og:image:alt', entry.ogImageAlt || entry.title);
    } else {
      removeMeta('property', 'og:image');
      removeMeta('property', 'og:image:alt');
    }
    upsertMeta('property', 'og:locale', language === 'fa' ? 'fa_IR' : 'en_US');

    upsertMeta('name', 'twitter:card', absoluteOgImage ? (entry.twitterCard || 'summary_large_image') : 'summary');
    upsertMeta('name', 'twitter:title', entry.twitterTitle || entry.ogTitle || entry.title);
    upsertMeta('name', 'twitter:description', entry.twitterDescription || entry.ogDescription || entry.description);
    const absoluteTwitterImage = entry.twitterImage?.startsWith('http') ? entry.twitterImage : absoluteOgImage;
    if (absoluteTwitterImage) {
      upsertMeta('name', 'twitter:image', absoluteTwitterImage);
    } else {
      removeMeta('name', 'twitter:image');
    }

    let canonicalEl = document.querySelector('link[rel="canonical"]');
    if (!canonicalEl) {
      canonicalEl = document.createElement('link');
      canonicalEl.setAttribute('rel', 'canonical');
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute('href', canonicalHref);

    // Structured Data (Schema.org JSON-LD via textContent — never innerHTML)
    const ldObj: Record<string, unknown> = {
      '@context': 'https://schema.org',
      '@type': entry.schemaType || 'WebPage',
      name: entry.title,
      description: entry.description,
      url: canonicalHref,
      inLanguage: language === 'fa' ? 'fa-IR' : 'en-US',
      ...(absoluteOgImage ? { image: absoluteOgImage } : {}),
      publisher: {
        '@type': 'Organization',
        name: this.state.siteName,
        url: base,
        email: 'info@tgex.online',
        telephone: '+989351657685',
        address: {
          '@type': 'PostalAddress',
          streetAddress: 'Rennweg 35',
          addressLocality: 'Nürnberg',
          addressCountry: 'DE'
        }
      }
    };

    if (entry.schemaType === 'WebApplication') {
      ldObj.applicationCategory = 'FinanceApplication';
      ldObj.operatingSystem = 'Web';
    } else if (entry.schemaType === 'Article') {
      ldObj.headline = entry.title;
      ldObj.dateModified = entry.lastmod;
      ldObj.mainEntityOfPage = canonicalHref;
    }

    let ldScript = document.getElementById('tgex-jsonld') as HTMLScriptElement | null;
    if (!ldScript) {
      ldScript = document.createElement('script');
      ldScript.id = 'tgex-jsonld';
      ldScript.type = 'application/ld+json';
      document.head.appendChild(ldScript);
    }
    ldScript.textContent = JSON.stringify(ldObj);
  }
}

export const seoService = new SeoService();
