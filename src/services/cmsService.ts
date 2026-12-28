import { useState, useEffect } from 'react';
import { getDoc, setDoc } from './db/docStore';
import { HOME_FAQ_ITEMS, normalizeFaqCategory } from '../data/mainPageFaq';

export interface HomeCmsContent {
  heroBadge: string;
  heroTitle: string;
  heroSubtitle: string;
  ctaPrimary: string;
  ctaSecondary: string;
  stat1Val: string;
  stat1Label: string;
  stat2Val: string;
  stat2Label: string;
  stat3Val: string;
  stat3Label: string;
  stat4Val: string;
  stat4Label: string;
  feat1Title: string;
  feat1Desc: string;
  feat2Title: string;
  feat2Desc: string;
  feat3Title: string;
  feat3Desc: string;
  faqs: Array<{ id: string; q: string; a: string }>;
}

export interface AboutCmsContent {
  tagline: string;
  title: string;
  subtitle: string;
  missionTitle: string;
  missionText: string;
  missionStat: string;
  visionTitle: string;
  visionText: string;
  visionStat: string;
  pillar1Title: string;
  pillar1Desc: string;
  pillar2Title: string;
  pillar2Desc: string;
  pillar3Title: string;
  pillar3Desc: string;
}

export interface FaqItemLinkCms {
  /** Link label (Persian). Also used for English when labelEn is not set. */
  label: string;
  labelEn?: string;
  /** In-app route key such as "education" or "faq". */
  page?: string;
  /** External link such as mailto:, tel: or https://. */
  href?: string;
}

export interface FaqItemCms {
  id: string;
  category: string;
  question: string;
  answer: string;
  /** Optional English translation; falls back to the Persian text when empty. */
  questionEn?: string;
  answerEn?: string;
  /** Optional related-page links rendered under the answer. */
  links?: FaqItemLinkCms[];
}

export interface FaqCmsContent {
  title: string;
  subtitle: string;
  items: FaqItemCms[];
  /**
   * Version of the seeded FAQ catalog. Stored data with an older version is
   * upgraded to the current 34-question catalog when it is loaded.
   */
  schemaVersion?: number;
}

/** Bump whenever the default FAQ catalog or its category schema changes. */
export const FAQ_SCHEMA_VERSION = 2;

const cloneFaqItems = (items: FaqItemCms[]): FaqItemCms[] =>
  items.map((item) => ({
    ...item,
    ...(item.links ? { links: item.links.map((link) => ({ ...link })) } : {}),
  }));

/**
 * The 34-question catalog across 7 categories. It is the single source of
 * truth for the admin FAQ CRUD, the full /faq page, and the homepage FAQ
 * section (which renders the first question of every category).
 */
export const DEFAULT_FAQ_ITEMS: FaqItemCms[] = HOME_FAQ_ITEMS.map((item) => ({
  id: item.id,
  category: item.category,
  question: item.question.fa,
  answer: item.answer.fa,
  questionEn: item.question.en,
  answerEn: item.answer.en,
  ...(item.links && item.links.length > 0
    ? {
        links: item.links.map((link) => ({
          label: link.label.fa,
          labelEn: link.label.en,
          ...(link.page ? { page: link.page } : {}),
          ...(link.href ? { href: link.href } : {}),
        })),
      }
    : {}),
}));

/** Normalizes a stored FAQ item so admin-managed and legacy data stay valid. */
const sanitizeFaqItem = (raw: any, index: number): FaqItemCms => {
  const links: FaqItemLinkCms[] = Array.isArray(raw?.links)
    ? raw.links
        .filter(
          (link: any) =>
            link &&
            typeof link.label === 'string' &&
            link.label.trim() &&
            (typeof link.page === 'string' || typeof link.href === 'string')
        )
        .map((link: any) => ({
          label: link.label,
          ...(typeof link.labelEn === 'string' && link.labelEn ? { labelEn: link.labelEn } : {}),
          ...(typeof link.page === 'string' && link.page ? { page: link.page } : {}),
          ...(typeof link.href === 'string' && link.href ? { href: link.href } : {}),
        }))
    : [];

  return {
    id:
      typeof raw?.id === 'string' && raw.id
        ? raw.id
        : `faq-${String(index + 1).padStart(2, '0')}`,
    category: normalizeFaqCategory(raw?.category),
    question: typeof raw?.question === 'string' ? raw.question : '',
    answer: typeof raw?.answer === 'string' ? raw.answer : '',
    ...(typeof raw?.questionEn === 'string' && raw.questionEn ? { questionEn: raw.questionEn } : {}),
    ...(typeof raw?.answerEn === 'string' && raw.answerEn ? { answerEn: raw.answerEn } : {}),
    ...(links.length > 0 ? { links } : {}),
  };
};

export interface AnnouncementCmsContent {
  enabled: boolean;
  badge: string;
  text: string;
  linkText: string;
  linkTarget: string;
}

export interface WebsiteCmsData {
  home: HomeCmsContent;
  about: AboutCmsContent;
  faq: FaqCmsContent;
  announcement: AnnouncementCmsContent;
  lastUpdated: string;
}

export const DEFAULT_CMS_DATA: WebsiteCmsData = {
  home: {
    heroBadge: '✨ آکادمی تیجکس: نسل جدید آموزش، کپی تریدینگ و درآمدزایی ۲۰ لایه‌ای',
    heroTitle: 'آینده یادگیری و درآمد خودکار در آکادمی تیجکس (Tgex Academy)',
    heroSubtitle: 'در آکادمی تیجکس، ما فراتر از یک پلتفرم ترید هستیم. با آموزش‌های تخصصی، تحلیل‌های روز و اتصال به بهترین تریدرهای جهان، از سود معاملات بهره‌مند شوید و با شبکه ۲۰ لایه‌ای، درآمد پسیو خود را بسازید.',
    ctaPrimary: 'ثبت‌نام و ورود به آکادمی',
    ctaSecondary: 'مشاهده طرح درآمدی ۲۰ لول',
    stat1Val: '$0.00',
    stat1Label: 'سرمایه کل در جریان آموزش',
    stat2Val: '۹',
    stat2Label: 'دانشجویان فعال آکادمی',
    stat3Val: '$0.00',
    stat3Label: 'پاداش‌های آموزشی و شبکه',
    stat4Val: '۹۹.۹%',
    stat4Label: 'آپ‌تایم و پایداری آکادمی',
    feat1Title: 'آموزش و امنیت Non-Custodial',
    feat1Desc: 'در کنار یادگیری استراتژی‌ها، سرمایه شما در صرافی خودتان باقی می‌ماند. اتصال API صرفاً برای کپی تریدینگ و بدون حق برداشت است.',
    feat2Title: 'تحلیل اخبار و محاسبه آنی سود',
    feat2Desc: 'جدیدترین اخبار بازارهای مالی را در آکادمی دنبال کنید. پورسانت‌ها بر پایه سود محقق شده و به صورت لحظه‌ای تسویه می‌شوند.',
    feat3Title: 'شبکه آموزشی ۲۰ سطحی',
    feat3Desc: 'با معرفی آکادمی به دیگران، از یک ساختار پاداش‌دهی شفاف در ۲۰ لایه عمقی بهره‌مند شوید و یک بیزینس آموزشی پایدار بسازید.',
    faqs: [
      {
        id: 'home_faq_1',
        q: 'آکادمی تیجکس چه خدماتی ارائه می‌دهد؟',
        a: 'آکادمی تیجکس یک اکوسیستم کامل شامل آموزش ترید، تحلیل اخبار، سیگنال‌های کپی تریدینگ هوشمند و یک سیستم درآمدزایی شبکه‌ای ۲۰ سطحی است.'
      },
      {
        id: 'home_faq_2',
        q: 'آیا برای شروع نیاز به دانش قبلی دارم؟',
        a: 'خیر! آکادمی تیجکس از سطح مبتدی تا پیشرفته همراه شماست و سیستم کپی تریدینگ ما به شما اجازه می‌دهد همزمان با یادگیری، از تجربه حرفه‌ای‌ها کسب درآمد کنید.'
      },
      {
        id: 'home_faq_3',
        q: 'امنیت دارایی‌ها در آکادمی چگونه تضمین می‌شود؟',
        a: 'ما یک پلتفرم Non-Custodial هستیم. دارایی شما در صرافی شخصی‌تان (مانند بایننس یا بینگ‌اکس) می‌ماند و ما هیچ دسترسی به برداشت وجه نداریم.'
      },
      {
        id: 'home_faq_4',
        q: 'چگونه می‌توانم از اخبار و آموزش‌ها مطلع شوم؟',
        a: 'با عضویت در پنل کاربری آکادمی، به بخش مقالات آموزشی، تحلیل‌های روزانه و اخبار فوری بازارهای مالی دسترسی خواهید داشت.'
      },
      {
        id: 'home_faq_5',
        q: 'طرح درآمدی ۲۰ لایه چیست؟',
        a: 'این یک سیستم پاداش‌دهی برای بازاریابی آموزشی است که به شما اجازه می‌دهد از فعالیت ترید و آموزش زیرمجموعه‌های خود تا ۲۰ سطح پورسانت دریافت کنید.'
      }
    ]
  },
  about: {
    tagline: 'درباره آکادمی تیجکس (Tgex Academy)',
    title: 'پیشرو در آموزش، فناوری فین‌تک و تجارت اجتماعی',
    subtitle: 'آکادمی تیجکس با هدف ارتقای دانش مالی و ایجاد فرصت‌های درآمدزایی هوشمند، ترکیبی از آموزش، هوش مصنوعی و کپی تریدینگ را در قالب یک شبکه جهانی ارائه می‌دهد.',
    missionTitle: 'ماموریت آموزشی و مالی ما',
    missionText: 'ماموریت ما ساده است: توانمندسازی کاربران از طریق آموزش صحیح و ابزارهای خودکار. ما می‌خواهیم هر فردی، فارغ از سطح دانش، بتواند سهمی عادلانه از بازارهای مالی داشته باشد.',
    missionStat: '۴۷,۵۰۰+ دانشجو و تریدر',
    visionTitle: 'چشم‌انداز جهانی آکادمی',
    visionText: 'تبدیل شدن به بزرگترین مرجع آموزشی و پلتفرم کپی تریدینگ Non-Custodial در جهان، با تکیه بر شفافیت مطلق و امنیت تکنولوژی بلاک‌چین.',
    visionStat: '۱۵۰+ کشور در شبکه آموزشی',
    pillar1Title: 'شفافیت و امنیت کامل',
    pillar1Desc: 'تمام تراکنش‌ها و پاداش‌ها در سیستم آکادمی با شفافیت کامل محاسبه شده و کنترل دارایی ۱۰۰٪ در اختیار خود کاربر است.',
    pillar2Title: 'آموزش محور (Education-First)',
    pillar2Desc: 'ما معتقدیم سود پایدار از مسیر دانش می‌گذرد. بخش بزرگی از خدمات ما متمرکز بر آموزش استراتژی‌ها و مدیریت ریسک است.',
    pillar3Title: 'زیرساخت فوق پیشرفته',
    pillar3Desc: 'بهره‌گیری از سرورهای اختصاصی و تکنولوژی اوراکل برای اجرای سریع معاملات کپی تریدینگ بدون هیچ‌گونه تأخیر در شبکه آکادمی.'
  },
  faq: {
    title: 'سوالات متداول آکادمی تیجکس',
    subtitle: 'پاسخ شفاف به پرسش‌های پرتکرار درباره آموزش، کپی تریدینگ، کمیسیون ۲۰ لایه، امنیت و چشم‌انداز Web3 و هوش مصنوعی',
    items: DEFAULT_FAQ_ITEMS,
    schemaVersion: FAQ_SCHEMA_VERSION
  },
  announcement: {
    enabled: false,
    badge: '',
    text: '',
    linkText: '',
    linkTarget: 'about'
  },
  lastUpdated: '2026-12-25 12:00'
};

const CMS_DOC_KEY = 'cms_data_v2';
const CMS_UPDATE_EVENT = 'tgex_cms_content_updated';

// Retired default announcement text. Stored copies of it are ignored so the
// banner can never resurface from an older saved snapshot.
const RETIRED_ANNOUNCEMENT_TEXT = '🚀 بخش جدید "آموزش استراتژی‌های هوشمند" و به‌روزرسانی موتور کپی تریدینگ نسخه ۲.۴ با تسویه آنی فعال شد.';

class CmsService {
  private loadData(): WebsiteCmsData {
    const parsed = getDoc<any>(CMS_DOC_KEY, null);
    if (parsed && typeof parsed === 'object') {
      const storedFaq = parsed.faq && typeof parsed.faq === 'object' ? parsed.faq : {};
      const hasCurrentFaqCatalog =
        storedFaq.schemaVersion === FAQ_SCHEMA_VERSION && Array.isArray(storedFaq.items);
      // Older stored CMS data (schemaVersion missing / outdated) is upgraded
      // once to the current 34-question catalog while keeping custom title.
      const faqItems: FaqItemCms[] = hasCurrentFaqCatalog
        ? storedFaq.items.map(sanitizeFaqItem)
        : cloneFaqItems(DEFAULT_FAQ_ITEMS);

      const storedAnnouncement =
        parsed.announcement && typeof parsed.announcement === 'object' ? parsed.announcement : null;
      const announcement: AnnouncementCmsContent =
        storedAnnouncement && storedAnnouncement.text !== RETIRED_ANNOUNCEMENT_TEXT
          ? { ...DEFAULT_CMS_DATA.announcement, ...storedAnnouncement }
          : { ...DEFAULT_CMS_DATA.announcement };

      return {
        ...DEFAULT_CMS_DATA,
        ...parsed,
        home: { ...DEFAULT_CMS_DATA.home, ...(parsed.home || {}) },
        about: { ...DEFAULT_CMS_DATA.about, ...(parsed.about || {}) },
        faq: {
          title:
            typeof storedFaq.title === 'string' && storedFaq.title.trim()
              ? storedFaq.title
              : DEFAULT_CMS_DATA.faq.title,
          subtitle:
            typeof storedFaq.subtitle === 'string' && storedFaq.subtitle.trim()
              ? storedFaq.subtitle
              : DEFAULT_CMS_DATA.faq.subtitle,
          items: faqItems,
          schemaVersion: FAQ_SCHEMA_VERSION
        },
        announcement
      };
    }
    return {
      ...DEFAULT_CMS_DATA,
      home: { ...DEFAULT_CMS_DATA.home },
      about: { ...DEFAULT_CMS_DATA.about },
      faq: {
        ...DEFAULT_CMS_DATA.faq,
        items: cloneFaqItems(DEFAULT_FAQ_ITEMS),
        schemaVersion: FAQ_SCHEMA_VERSION
      },
      announcement: { ...DEFAULT_CMS_DATA.announcement }
    };
  }

  public getData(): WebsiteCmsData {
    return this.loadData();
  }

  public getHome(): HomeCmsContent {
    return this.loadData().home;
  }

  public getAbout(): AboutCmsContent {
    return this.loadData().about;
  }

  public getFaq(): FaqCmsContent {
    return this.loadData().faq;
  }

  public getAnnouncement(): AnnouncementCmsContent {
    return this.loadData().announcement;
  }

  public updateHome(homeData: Partial<HomeCmsContent>): WebsiteCmsData {
    const current = this.loadData();
    return this.saveAndNotify({
      ...current,
      home: { ...current.home, ...homeData },
      lastUpdated: new Date().toISOString().replace('T', ' ').slice(0, 16)
    });
  }

  public updateAbout(aboutData: Partial<AboutCmsContent>): WebsiteCmsData {
    const current = this.loadData();
    return this.saveAndNotify({
      ...current,
      about: { ...current.about, ...aboutData },
      lastUpdated: new Date().toISOString().replace('T', ' ').slice(0, 16)
    });
  }

  public updateFaq(faqData: Partial<FaqCmsContent>): WebsiteCmsData {
    const current = this.loadData();
    const nextItems = Array.isArray(faqData.items)
      ? faqData.items.map((item, index) => sanitizeFaqItem(item, index))
      : current.faq.items;
    return this.saveAndNotify({
      ...current,
      faq: {
        ...current.faq,
        ...faqData,
        items: nextItems,
        schemaVersion: FAQ_SCHEMA_VERSION
      },
      lastUpdated: new Date().toISOString().replace('T', ' ').slice(0, 16)
    });
  }

  /** Restores only the FAQ catalog (title, subtitle and 34 seeded questions). */
  public resetFaq(): WebsiteCmsData {
    const current = this.loadData();
    return this.saveAndNotify({
      ...current,
      faq: {
        ...DEFAULT_CMS_DATA.faq,
        items: cloneFaqItems(DEFAULT_FAQ_ITEMS),
        schemaVersion: FAQ_SCHEMA_VERSION
      },
      lastUpdated: new Date().toISOString().replace('T', ' ').slice(0, 16)
    });
  }

  public updateAnnouncement(announcementData: Partial<AnnouncementCmsContent>): WebsiteCmsData {
    const current = this.loadData();
    return this.saveAndNotify({
      ...current,
      announcement: { ...current.announcement, ...announcementData },
      lastUpdated: new Date().toISOString().replace('T', ' ').slice(0, 16)
    });
  }

  public updateAll(newData: Partial<WebsiteCmsData>): WebsiteCmsData {
    const current = this.loadData();
    return this.saveAndNotify({
      ...current,
      ...newData,
      lastUpdated: new Date().toISOString().replace('T', ' ').slice(0, 16)
    });
  }

  public resetToDefaults(): WebsiteCmsData {
    return this.saveAndNotify({
      ...DEFAULT_CMS_DATA,
      home: {
        ...DEFAULT_CMS_DATA.home,
        faqs: DEFAULT_CMS_DATA.home.faqs.map((faq) => ({ ...faq }))
      },
      about: { ...DEFAULT_CMS_DATA.about },
      faq: {
        ...DEFAULT_CMS_DATA.faq,
        items: cloneFaqItems(DEFAULT_FAQ_ITEMS),
        schemaVersion: FAQ_SCHEMA_VERSION
      },
      announcement: { ...DEFAULT_CMS_DATA.announcement },
      lastUpdated: new Date().toISOString().replace('T', ' ').slice(0, 16)
    });
  }

  private saveAndNotify(data: WebsiteCmsData): WebsiteCmsData {
    setDoc(CMS_DOC_KEY, data);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(CMS_UPDATE_EVENT, { detail: data }));
    }
    return data;
  }

  public subscribe(callback: (data: WebsiteCmsData) => void): () => void {
    if (typeof window === 'undefined') return () => {};
    const handler = (e: Event) => {
      const customEvent = e as CustomEvent<WebsiteCmsData>;
      callback(customEvent.detail || this.loadData());
    };
    // Server-backed documents arrive after the first render; refresh listeners
    // once the docStore snapshot has been hydrated.
    const hydrationHandler = () => {
      callback(this.loadData());
    };
    window.addEventListener(CMS_UPDATE_EVENT, handler);
    window.addEventListener('tgex_documents_hydrated', hydrationHandler);
    return () => {
      window.removeEventListener(CMS_UPDATE_EVENT, handler);
      window.removeEventListener('tgex_documents_hydrated', hydrationHandler);
    };
  }
}

export const cmsService = new CmsService();

export function useCmsContent(): WebsiteCmsData {
  const [data, setData] = useState<WebsiteCmsData>(() => cmsService.getData());

  useEffect(() => {
    const unsubscribe = cmsService.subscribe((updated) => {
      setData({ ...updated });
    });
    return () => unsubscribe();
  }, []);

  return data;
}
