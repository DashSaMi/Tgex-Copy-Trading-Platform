import React, { useState, useEffect, useMemo, useRef } from 'react';
import { PageId } from '../../types';
import { adminAuthService } from '../../services/adminAuthService';
import {
  cmsService,
  WebsiteCmsData,
  HomeCmsContent,
  AboutCmsContent,
  FaqCmsContent,
  AnnouncementCmsContent,
  FaqItemCms
} from '../../services/cmsService';
import {
  seoService,
  SeoPageEntry,
  SeoStoreState,
  SeoPageCategory,
  SeoChangeFreq,
  SeoSchemaType,
  sanitizeSafeUrl
} from '../../services/seoService';
import {
  APACHE_PASSENGER_CONF_TEMPLATE,
  APACHE_HTACCESS_TEMPLATE,
  PASSENGER_JSON_TEMPLATE
} from '../../services/devopsTemplates';
import {
  DEFAULT_FAQ_CATEGORY,
  HOME_FAQ_CATEGORIES,
  normalizeFaqCategory
} from '../../data/mainPageFaq';
import blogCoverMatrix from '../../assets/images/blog_cover_matrix.jpg';
import blogCoverRisk from '../../assets/images/blog_cover_risk.jpg';
import blogCoverSecurity from '../../assets/images/blog_cover_security.jpg';
import {
  Globe,
  Save,
  CheckCircle2,
  Sliders,
  FileText,
  Eye,
  EyeOff,
  RotateCcw,
  Sparkles,
  Shield,
  Zap,
  Network,
  Plus,
  Trash2,
  ExternalLink,
  HelpCircle,
  Megaphone,
  Layers,
  BarChart3,
  Check,
  SplitSquareVertical,
  Search,
  Tag,
  Image as ImageIcon,
  FileCode,
  Bot,
  Server,
  Copy,
  Download,
  RefreshCw,
  Gauge,
  AlertTriangle,
  Lock,
  BookOpen,
  Upload,
  ChevronRight,
  ChevronLeft
} from 'lucide-react';

interface AdminCmsPageProps {
  onNavigate?: (page: PageId) => void;
}

type MainSectionTab = 'seo-pages' | 'sitemap-robots' | 'devops' | 'cms-content';
type CmsSubTab = 'home' | 'about' | 'faq' | 'announcement';
type DevOpsFileTab = 'apache-passenger.conf' | '.htaccess' | 'Passengerfile.json';

interface DevOpsStatusResponse {
  success: boolean;
  environment: string;
  nodeVersion: string;
  uptimeSeconds: number;
  memoryRssMb: number;
  memoryHeapUsedMb: number;
  compressionEnabled: boolean;
  dynamicCompression?: string;
  precompressedAssets?: number;
  serverTiming?: boolean;
  publicPagesSkipDbGate?: boolean;
  readyEndpoint?: string;
  etagEnabled: boolean;
  trustProxy: boolean;
  passengerTarget: string;
  passengerAppEnv: string;
  listenerTarget: string;
  distServerBuilt: boolean;
  apacheIntegration: {
    apachePassengerConf: boolean;
    htaccess: boolean;
    passengerfileJson: boolean;
    http2Ready: boolean;
    immutableAssetsCache: string;
  };
  seoMetrics: {
    totalRoutes: number;
    indexedRoutes: number;
    nonIndexedRoutes: number;
    blogRoutes: number;
    lastSeoSyncAt: string;
  };
}

export const AdminCmsPage: React.FC<AdminCmsPageProps> = ({ onNavigate }) => {
  // Primary workspace tab
  const [mainTab, setMainTab] = useState<MainSectionTab>('seo-pages');

  // SEO & Routes State
  const [seoState, setSeoState] = useState<SeoStoreState>(() => {
    seoService.syncBlogEntries();
    return seoService.getState();
  });
  const [seoFilter, setSeoFilter] = useState<'all' | SeoPageCategory>('all');
  const [seoSearch, setSeoSearch] = useState('');
  const [seoPage, setSeoPage] = useState<number>(1);
  const SEO_PAGES_PER_PAGE = 10;
  const [selectedSeoId, setSelectedSeoId] = useState<string>('seo-home');
  const [draftPage, setDraftPage] = useState<SeoPageEntry | null>(() => {
    const initial = seoService.getState().pages.find((p) => p.id === 'seo-home') || seoService.getState().pages[0] || null;
    return initial ? { ...initial } : null;
  });
  const [isSyncingServer, setIsSyncingServer] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [imageLoadError, setImageLoadError] = useState(false);
  const seoImageInputRef = useRef<HTMLInputElement | null>(null);

  // DevOps State
  const [devOpsStatus, setDevOpsStatus] = useState<DevOpsStatusResponse | null>(null);
  const [loadingDevOps, setLoadingDevOps] = useState(false);
  const [activeDevOpsFile, setActiveDevOpsFile] = useState<DevOpsFileTab>('apache-passenger.conf');

  // Original CMS Content State
  const [cmsData, setCmsData] = useState<WebsiteCmsData>(() => cmsService.getData());
  const [cmsTab, setCmsTab] = useState<CmsSubTab>('home');
  const [viewMode, setViewMode] = useState<'editor' | 'split'>('editor');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'error'>('success');
  const [savedSection, setSavedSection] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [confirmResetCms, setConfirmResetCms] = useState(false);
  const [confirmResetSeo, setConfirmResetSeo] = useState(false);

  // FAQ Items Pagination (10 items per page)
  const [faqItemsPage, setFaqItemsPage] = useState<number>(1);
  const FAQ_ITEMS_PER_PAGE = 10;

  const showToast = (msg: string, type: 'success' | 'error' = 'success') => {
    setToastType(type);
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3800);
  };

  useEffect(() => {
    const unsubCms = cmsService.subscribe((updated) => {
      if (!hasUnsavedChanges) setCmsData(updated);
    });
    const unsubSeo = seoService.subscribe((updated) => {
      setSeoState(updated);
    });
    return () => {
      unsubCms();
      unsubSeo();
    };
  }, [hasUnsavedChanges]);

  useEffect(() => {
    const found = seoState.pages.find((p) => p.id === selectedSeoId);
    if (found) {
      setDraftPage({ ...found });
      setImageLoadError(false);
    } else if (seoState.pages.length > 0) {
      setSelectedSeoId(seoState.pages[0].id);
      setDraftPage({ ...seoState.pages[0] });
      setImageLoadError(false);
    }
  }, [selectedSeoId, seoState.pages]);

  const handleSeoImageUpload = async (file?: File | null) => {
    if (!file || !draftPage) return;
    const allowedTypes = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp', 'image/gif'];
    if (!allowedTypes.includes(file.type.toLowerCase())) {
      showToast('فقط فایل‌های تصویری PNG، JPG، WEBP یا GIF مجاز هستند.', 'error');
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      showToast('حداکثر حجم مجاز برای آپلود تصویر ۴ مگابایت است.', 'error');
      return;
    }

    const token = adminAuthService.getCurrentSession()?.token;
    if (!token) {
      showToast('نشست مدیریت منقضی شده است. لطفاً مجدداً وارد شوید.', 'error');
      return;
    }

    setIsUploadingImage(true);
    try {
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = () => reject(new Error('Failed to read image file'));
        reader.readAsDataURL(file);
      });

      const response = await fetch('/api/seo/upload-image', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ dataUrl, filename: file.name })
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.success || !result?.url) {
        showToast(result?.message || 'خطا در آپلود تصویر سئو.', 'error');
        return;
      }

      const updatedEntry: SeoPageEntry = {
        ...draftPage,
        ogImage: result.url,
        twitterImage: result.url
      };
      setImageLoadError(false);
      setDraftPage(updatedEntry);
      const updatedStore = seoService.updatePage(updatedEntry.id, updatedEntry);
      setSeoState(updatedStore);
      await seoService.syncToServer();
      showToast('تصویر سئو با موفقیت آپلود و در تنظیمات صفحه ذخیره شد.');
    } catch {
      showToast('خطا در پردازش یا آپلود فایل تصویر.', 'error');
    } finally {
      setIsUploadingImage(false);
      if (seoImageInputRef.current) {
        seoImageInputRef.current.value = '';
      }
    }
  };

  const fetchDevOpsStatus = async () => {
    setLoadingDevOps(true);
    try {
      const res = await fetch('/api/devops/status');
      const data = await res.json();
      if (data?.success) {
        setDevOpsStatus(data);
      }
    } catch {
      // Ignore network hiccups
    } finally {
      setLoadingDevOps(false);
    }
  };

  useEffect(() => {
    fetchDevOpsStatus();
  }, []);

  // Derived SEO stats & filtered list
  const seoCounts = useMemo(() => {
    const pages = seoState.pages;
    return {
      total: pages.length,
      indexed: pages.filter((p) => !p.noindex).length,
      nonIndexed: pages.filter((p) => p.noindex).length,
      blog: pages.filter((p) => p.category === 'blog').length,
      publicCount: pages.filter((p) => p.category === 'public').length
    };
  }, [seoState.pages]);

  const filteredSeoPages = useMemo(() => {
    const q = seoSearch.trim().toLowerCase();
    return seoState.pages.filter((entry) => {
      if (seoFilter !== 'all' && entry.category !== seoFilter) return false;
      if (!q) return true;
      return (
        entry.path.toLowerCase().includes(q) ||
        entry.labelFa.toLowerCase().includes(q) ||
        entry.labelEn.toLowerCase().includes(q) ||
        entry.title.toLowerCase().includes(q) ||
        entry.keywords.toLowerCase().includes(q) ||
        (entry.titleEn || '').toLowerCase().includes(q) ||
        (entry.descriptionEn || '').toLowerCase().includes(q) ||
        (entry.keywordsEn || '').toLowerCase().includes(q)
      );
    });
  }, [seoState.pages, seoFilter, seoSearch]);

  useEffect(() => {
    setSeoPage(1);
  }, [seoFilter, seoSearch]);

  const totalSeoPages = Math.max(1, Math.ceil(filteredSeoPages.length / SEO_PAGES_PER_PAGE));
  const safeSeoPage = Math.min(seoPage, totalSeoPages);
  const seoStartIndex = (safeSeoPage - 1) * SEO_PAGES_PER_PAGE;
  const paginatedSeoPages = filteredSeoPages.slice(seoStartIndex, seoStartIndex + SEO_PAGES_PER_PAGE);
  const seoDisplayStart = filteredSeoPages.length === 0 ? 0 : seoStartIndex + 1;
  const seoDisplayEnd = Math.min(seoStartIndex + SEO_PAGES_PER_PAGE, filteredSeoPages.length);

  const faqItems = useMemo(() => cmsData.faq.items, [cmsData.faq.items]);
  const totalFaqItemsPages = Math.max(1, Math.ceil(faqItems.length / FAQ_ITEMS_PER_PAGE));
  const safeFaqItemsPage = Math.min(faqItemsPage, totalFaqItemsPages);
  const faqItemsStartIndex = (safeFaqItemsPage - 1) * FAQ_ITEMS_PER_PAGE;
  const paginatedFaqItems = faqItems.slice(faqItemsStartIndex, faqItemsStartIndex + FAQ_ITEMS_PER_PAGE);

  const sitemapPreviewXml = useMemo(() => {
    return seoService.generateSitemapXml();
  }, [seoState]);

  const robotsPreviewTxt = useMemo(() => {
    return seoService.generateRobotsTxt();
  }, [seoState]);

  // SEO Handlers
  const handleRefreshBlogRoutes = () => {
    seoService.syncBlogEntries();
    setSeoState(seoService.getState());
    showToast('لیست مقالات بلاگ و ولاگ با موفقیت بروزرسانی شد.');
  };

  const handleToggleRowNoIndex = async (entry: SeoPageEntry, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const updated = seoService.toggleNoIndex(entry.id);
    setSeoState(updated);
    const toggledItem = updated.pages.find((p) => p.id === entry.id);
    if (draftPage && draftPage.id === entry.id && toggledItem) {
      setDraftPage({ ...toggledItem });
    }
    const syncRes = await seoService.syncToServer();
    showToast(
      toggledItem?.noindex
        ? `مسیر ${entry.path} در وضعیت Non-Index قرار گرفت و از Sitemap حذف شد.${syncRes.success ? ' (همگام‌سازی زنده انجام شد)' : ''}`
        : `مسیر ${entry.path} به حالت Index بازگردانده شد و به Sitemap اضافه گردید.${syncRes.success ? ' (همگام‌سازی زنده انجام شد)' : ''}`
    );
    fetchDevOpsStatus();
  };

  const handleSaveDraftPage = async (syncServer = true) => {
    if (!draftPage) return;
    const updated = seoService.updatePage(draftPage.id, draftPage);
    setSeoState(updated);
    if (syncServer) {
      setIsSyncingServer(true);
      const res = await seoService.syncToServer();
      setIsSyncingServer(false);
      if (res.success) {
        showToast(`متاتگ‌ها و تنظیمات "${draftPage.path}" ذخیره و روی سرور زنده اعمال شد.`);
        fetchDevOpsStatus();
      } else {
        showToast(`تغییرات "${draftPage.path}" در مرورگر ذخیره شد (${res.message}).`, 'error');
      }
    } else {
      showToast(`تغییرات صفحه "${draftPage.path}" با موفقیت ذخیره شد.`);
    }
  };

  const handleSyncAllToServer = async () => {
    setIsSyncingServer(true);
    seoService.syncBlogEntries();
    const res = await seoService.syncToServer();
    setIsSyncingServer(false);
    showToast(res.message, res.success ? 'success' : 'error');
    if (res.success) fetchDevOpsStatus();
  };

  const handleResetSeoDefaults = async () => {
    const def = seoService.resetDefaults();
    setSeoState(def);
    setConfirmResetSeo(false);
    await seoService.syncToServer();
    showToast('تنظیمات سئو تمامی لینک‌ها به حالت استاندارد پیش‌فرض بازنشانی شد.');
  };

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      showToast(`${label} در کلیپ‌بورد کپی شد.`);
    } catch {
      showToast('امکان کپی خودکار در این مرورگر فعال نیست.', 'error');
    }
  };

  const downloadFile = (filename: string, content: string, mime = 'text/plain;charset=utf-8') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    showToast(`فایل ${filename} دانلود شد.`);
  };

  // CMS Content Handlers
  const handleSaveAllCms = () => {
    cmsService.updateAll(cmsData);
    setHasUnsavedChanges(false);
    showToast('تمامی تغییرات محتوایی با موفقیت ذخیره و در وب‌سایت عمومی اعمال گردید.');
  };

  const handleSaveSection = (sectionKey: CmsSubTab, sectionLabel: string) => {
    if (sectionKey === 'home') cmsService.updateHome(cmsData.home);
    else if (sectionKey === 'about') cmsService.updateAbout(cmsData.about);
    else if (sectionKey === 'faq') cmsService.updateFaq(cmsData.faq);
    else if (sectionKey === 'announcement') cmsService.updateAnnouncement(cmsData.announcement);

    setSavedSection(sectionKey);
    setTimeout(() => setSavedSection(null), 2500);
    setHasUnsavedChanges(false);
    showToast(`بخش "${sectionLabel}" با موفقیت ذخیره و بلافاصله در وب‌سایت عمومی منتشر شد.`);
  };

  const handleResetCmsDefaults = () => {
    const def = cmsService.resetToDefaults();
    setCmsData(def);
    setHasUnsavedChanges(false);
    setConfirmResetCms(false);
    showToast('تمام متون وب‌سایت به تنظیمات پیش‌فرض کارخانه بازگردانده شد.');
  };

  const updateHomeField = <K extends keyof HomeCmsContent>(field: K, value: HomeCmsContent[K]) => {
    setCmsData(prev => ({ ...prev, home: { ...prev.home, [field]: value } }));
    setHasUnsavedChanges(true);
  };

  const updateAboutField = <K extends keyof AboutCmsContent>(field: K, value: AboutCmsContent[K]) => {
    setCmsData(prev => ({ ...prev, about: { ...prev.about, [field]: value } }));
    setHasUnsavedChanges(true);
  };

  const updateAnnouncementField = <K extends keyof AnnouncementCmsContent>(field: K, value: AnnouncementCmsContent[K]) => {
    setCmsData(prev => ({ ...prev, announcement: { ...prev.announcement, [field]: value } }));
    setHasUnsavedChanges(true);
  };

  const updateFaqField = <K extends keyof FaqCmsContent>(field: K, value: FaqCmsContent[K]) => {
    setCmsData(prev => ({ ...prev, faq: { ...prev.faq, [field]: value } }));
    setHasUnsavedChanges(true);
  };

  const updateFaqItem = (
    index: number,
    key: 'category' | 'question' | 'answer' | 'questionEn' | 'answerEn',
    val: string
  ) => {
    const updated = [...cmsData.faq.items];
    updated[index] = { ...updated[index], [key]: val };
    updateFaqField('items', updated);
  };

  const addFaqItem = () => {
    // New items go after the last item of their category so the homepage
    // featured question (first item of each category) stays predictable.
    const newItem: FaqItemCms = {
      id: `faq_${Date.now()}`,
      category: DEFAULT_FAQ_CATEGORY,
      question: 'عنوان پرسش جدید را وارد کنید',
      answer: 'پاسخ کامل این پرسش متداول را اینجا درج نمایید.'
    };
    const items = [...cmsData.faq.items];
    let insertAt = items.length;
    for (let i = items.length - 1; i >= 0; i -= 1) {
      if (normalizeFaqCategory(items[i].category) === DEFAULT_FAQ_CATEGORY) {
        insertAt = i + 1;
        break;
      }
    }
    items.splice(insertAt, 0, newItem);
    updateFaqField('items', items);
  };

  const removeFaqItem = (index: number) => {
    const updated = cmsData.faq.items.filter((_, i) => i !== index);
    updateFaqField('items', updated);
  };

  const updateHomeFaqItem = (index: number, key: 'q' | 'a', val: string) => {
    const updated = [...cmsData.home.faqs];
    updated[index] = { ...updated[index], [key]: val };
    updateHomeField('faqs', updated);
  };

  const getCompletenessScore = (entry: SeoPageEntry): number => {
    let score = 0;
    if (entry.title.trim().length >= 15) score += 25;
    if (entry.description.trim().length >= 40) score += 25;
    if (entry.keywords.trim().length >= 3) score += 25;
    if (entry.ogImage.trim().length > 0 && entry.ogImageAlt.trim().length > 0) score += 25;
    return score;
  };

  const devOpsTemplateMap: Record<DevOpsFileTab, string> = {
    'apache-passenger.conf': APACHE_PASSENGER_CONF_TEMPLATE,
    '.htaccess': APACHE_HTACCESS_TEMPLATE,
    'Passengerfile.json': PASSENGER_JSON_TEMPLATE
  };

  const safeDraftImage = draftPage ? sanitizeSafeUrl(draftPage.ogImage, '') : '';

  return (
    <div className="space-y-6 w-full" dir="rtl">

      {/* Toast Notification */}
      {toastMsg && (
        <div
          className={`fixed bottom-6 left-6 z-50 p-4 rounded-2xl font-bold text-xs shadow-2xl flex items-center gap-2 animate-in fade-in duration-200 ${
            toastType === 'error' ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-slate-950'
          }`}
        >
          {toastType === 'error' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{toastMsg}</span>
        </div>
      )}

      {/* 1. Full-Page Executive Command Header */}
      <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-slate-900/95 via-slate-900 to-blue-950/40 border border-white/10 shadow-2xl space-y-6">
        <div className="flex flex-col xl:flex-row items-start xl:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-lg bg-blue-500/10 text-blue-400 border border-blue-500/20 text-xs font-mono font-bold">
              <Globe className="w-3.5 h-3.5" />
              <span>PUBLIC PAGES, FULL SEO ENGINE, SITEMAP & APACHE/PASSENGER DEVOPS</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              مدیریت کامل صفحات عمومی وب‌سایت، سئو و زیرساخت سرور
            </h1>

            <p className="text-xs sm:text-sm text-slate-400 max-w-4xl leading-relaxed">
              تمامی لینک‌های سایت شامل صفحات عمومی قابل ایندکس، مقالات بلاگ/ولاگ و مسیرهای Non-Index را یکجا مدیریت کنید؛ متاتگ‌های Title، Keywords، Description و متای تصاویر (OpenGraph / Twitter) را ویرایش کرده، خروجی زنده Sitemap.xml و Robots.txt را تولید کنید و زیرساخت پرسرعت Apache + Phusion Passenger را پایش نمایید.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={handleRefreshBlogRoutes}
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-slate-200 font-bold text-xs border border-white/10 transition"
            >
              <RefreshCw className="w-3.5 h-3.5 text-cyan-400" />
              <span>بروزرسانی لیست بلاگ/لینک‌ها</span>
            </button>

            <a
              href="/sitemap.xml"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-emerald-300 font-bold text-xs border border-emerald-500/20 transition"
            >
              <FileCode className="w-3.5 h-3.5" />
              <span>/sitemap.xml</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <a
              href="/robots.txt"
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-slate-800/90 hover:bg-slate-700 text-amber-300 font-bold text-xs border border-amber-500/20 transition"
            >
              <Bot className="w-3.5 h-3.5" />
              <span>/robots.txt</span>
              <ExternalLink className="w-3 h-3" />
            </a>

            <button
              onClick={handleSyncAllToServer}
              disabled={isSyncingServer}
              className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 disabled:opacity-60 text-white font-bold text-xs shadow-lg shadow-blue-600/25 transition"
            >
              <Save className="w-4 h-4" />
              <span>{isSyncingServer ? 'در حال همگام‌سازی...' : 'اعمال زنده روی سرور'}</span>
            </button>
          </div>
        </div>

        {/* Summary Metrics Bar */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 pt-2">
          <div className="p-3.5 rounded-2xl bg-slate-950/70 border border-white/10">
            <div className="text-[11px] text-slate-400">کل لینک‌های شناسایی‌شده</div>
            <div className="text-xl font-black text-white font-mono mt-1">{seoCounts.total}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-emerald-500/5 border border-emerald-500/20">
            <div className="text-[11px] text-emerald-300">صفحات ایندکس (Index)</div>
            <div className="text-xl font-black text-emerald-400 font-mono mt-1">{seoCounts.indexed}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-cyan-500/5 border border-cyan-500/20">
            <div className="text-[11px] text-cyan-300">آیتم‌های بلاگ و ولاگ</div>
            <div className="text-xl font-black text-cyan-400 font-mono mt-1">{seoCounts.blog}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-amber-500/5 border border-amber-500/20">
            <div className="text-[11px] text-amber-300">مسیرهای Non-Index</div>
            <div className="text-xl font-black text-amber-400 font-mono mt-1">{seoCounts.nonIndexed}</div>
          </div>
          <div className="p-3.5 rounded-2xl bg-blue-500/5 border border-blue-500/20 col-span-2 sm:col-span-1">
            <div className="text-[11px] text-blue-300">بهینه‌سازی سرور و کش</div>
            <div className="text-xs font-bold text-white mt-1.5 flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Gzip + Apache Passenger</span>
            </div>
          </div>
        </div>
      </div>

      {/* 2. Primary Workspace Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {[
            { key: 'seo-pages', label: 'همه لینک‌ها، بلاگ/ولاگ و متاتگ‌های سئو', icon: Tag },
            { key: 'sitemap-robots', label: 'تولید Sitemap.xml و Robots.txt', icon: FileCode },
            { key: 'devops', label: 'سرعت، DevOps و Apache + Phusion Passenger', icon: Server },
            { key: 'cms-content', label: 'ویرایش متون صفحات عمومی (CMS)', icon: FileText }
          ].map((tab) => (
            <button
              key={tab.key}
              onClick={() => setMainTab(tab.key as MainSectionTab)}
              className={`px-4 py-2.5 rounded-xl text-xs font-bold transition flex items-center gap-2 whitespace-nowrap ${
                mainTab === tab.key
                  ? 'bg-blue-600 text-white shadow-lg shadow-blue-600/25 border border-blue-400/30'
                  : 'bg-slate-900/70 text-slate-400 hover:text-white hover:bg-slate-900 border border-white/10'
              }`}
            >
              <tab.icon className="w-4 h-4" />
              <span>{tab.label}</span>
            </button>
          ))}
        </div>

        {mainTab === 'seo-pages' && (
          <div className="flex items-center gap-2">
            {confirmResetSeo ? (
              <div className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 px-3 py-1.5 rounded-xl">
                <span className="text-[11px] text-rose-200 font-bold">بازنشانی تنظیمات سئو؟</span>
                <button
                  onClick={handleResetSeoDefaults}
                  className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-[11px] font-bold"
                >
                  تایید
                </button>
                <button
                  onClick={() => setConfirmResetSeo(false)}
                  className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 text-[11px] font-bold"
                >
                  انصراف
                </button>
              </div>
            ) : (
              <button
                onClick={() => setConfirmResetSeo(true)}
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-300 text-xs font-bold border border-white/10 transition"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>بازنشانی سئو</span>
              </button>
            )}
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* WORKSPACE 1: FULL-PAGE ALL ROUTES, BLOG/VLOG, NON-INDEX & META EDITOR */}
      {/* ===================================================================== */}
      {mainTab === 'seo-pages' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">

          {/* Left Column: All Links Directory (Public + Blog/Vlog + Non-Index) */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-2xl bg-slate-900/90 border border-white/10 space-y-3 shadow-xl">
              {/* Search Box */}
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={seoSearch}
                  onChange={(e) => setSeoSearch(e.target.value)}
                  placeholder="جستجوی آدرس URL، عنوان صفحه، مقاله یا کلمه کلیدی..."
                  className="w-full pr-10 pl-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-blue-500"
                />
              </div>

              {/* Category Filter Bar */}
              <div className="flex flex-wrap gap-1.5">
                {[
                  { key: 'all', label: `همه (${seoCounts.total})` },
                  { key: 'public', label: `عمومی (${seoCounts.publicCount})` },
                  { key: 'blog', label: `بلاگ / ولاگ (${seoCounts.blog})` },
                  { key: 'non_index', label: `Non-Index پیش‌فرض (${seoState.pages.filter(p => p.category === 'non_index').length})` }
                ].map((f) => (
                  <button
                    key={f.key}
                    onClick={() => setSeoFilter(f.key as any)}
                    className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition ${
                      seoFilter === f.key
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-950 text-slate-400 hover:text-white border border-white/5'
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Routes List */}
            <div className="space-y-2.5">
              {filteredSeoPages.length === 0 ? (
                <div className="p-8 rounded-2xl bg-slate-900/70 border border-white/10 text-center text-xs text-slate-400">
                  موردی با این فیلتر یافت نشد.
                </div>
              ) : (
                paginatedSeoPages.map((entry) => {
                  const isSelected = draftPage?.id === entry.id;
                  const score = getCompletenessScore(entry);
                  return (
                    <div
                      key={entry.id}
                      onClick={() => setSelectedSeoId(entry.id)}
                      className={`p-4 rounded-2xl border transition cursor-pointer space-y-2.5 ${
                        isSelected
                          ? 'bg-blue-950/40 border-blue-500/60 shadow-lg shadow-blue-900/20'
                          : 'bg-slate-900/70 border-white/10 hover:border-white/25 hover:bg-slate-900'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            {entry.category === 'blog' && (
                              <span className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 text-[10px] font-bold inline-flex items-center gap-1">
                                <BookOpen className="w-3 h-3" />
                                بلاگ/ولاگ
                              </span>
                            )}
                            {entry.category === 'public' && (
                              <span className="px-2 py-0.5 rounded-md bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[10px] font-bold">
                                صفحه عمومی
                              </span>
                            )}
                            {entry.category === 'non_index' && (
                              <span className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 border border-white/10 text-[10px] font-bold inline-flex items-center gap-1">
                                <Lock className="w-2.5 h-2.5" />
                                سیستمی
                              </span>
                            )}
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold ${
                                entry.noindex
                                  ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                              }`}
                            >
                              {entry.noindex ? 'NOINDEX' : 'INDEX'}
                            </span>
                          </div>
                          <div className="text-xs font-bold text-white truncate">{entry.labelFa}</div>
                          <div className="text-[11px] font-mono text-cyan-400 truncate" dir="ltr">
                            {entry.path}
                          </div>
                        </div>

                        {/* Direct Non-Index Toggle Button on Every Item */}
                        <button
                          type="button"
                          onClick={(e) => handleToggleRowNoIndex(entry, e)}
                          title={entry.noindex ? 'تغییر به Index (نمایش در موتور جستجو)' : 'تغییر به Non-Index (حذف از Sitemap و گوگل)'}
                          className={`px-2.5 py-1.5 rounded-xl text-[10px] font-bold transition shrink-0 flex items-center gap-1 border ${
                            entry.noindex
                              ? 'bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border-rose-500/40'
                              : 'bg-slate-800 hover:bg-amber-500/20 text-slate-300 hover:text-amber-200 border-white/10 hover:border-amber-500/30'
                          }`}
                        >
                          {entry.noindex ? <EyeOff className="w-3 h-3" /> : <Eye className="w-3 h-3" />}
                          <span>{entry.noindex ? 'Non-Index فعال' : 'Non-Index کن'}</span>
                        </button>
                      </div>

                      <div className="flex items-center justify-between text-[10px] text-slate-400 pt-1 border-t border-white/5">
                        <span className="truncate max-w-[70%]">{entry.title || 'بدون عنوان سئو'}</span>
                        <span className={`font-mono font-bold ${score === 100 ? 'text-emerald-400' : score >= 50 ? 'text-amber-400' : 'text-rose-400'}`}>
                          SEO {score}%
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {filteredSeoPages.length > SEO_PAGES_PER_PAGE && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5 rounded-2xl bg-slate-900/90 border border-white/10 text-[11px] text-slate-400">
                <span>
                  صفحه <span className="font-mono font-bold text-white">{safeSeoPage}</span> از{' '}
                  <span className="font-mono font-bold text-white">{totalSeoPages}</span> ({seoDisplayStart} تا {seoDisplayEnd} از {filteredSeoPages.length} لینک)
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setSeoPage((p) => Math.max(1, p - 1))}
                    disabled={safeSeoPage <= 1}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 flex items-center gap-1 transition"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                    <span>قبلی</span>
                  </button>
                  {Array.from({ length: totalSeoPages }, (_, idx) => idx + 1)
                    .filter((p) => p === 1 || p === totalSeoPages || Math.abs(p - safeSeoPage) <= 1)
                    .reduce<(number | 'ellipsis')[]>((acc, p, idx, arr) => {
                      if (idx > 0 && p - arr[idx - 1] > 1) acc.push('ellipsis');
                      acc.push(p);
                      return acc;
                    }, [])
                    .map((item, idx) =>
                      item === 'ellipsis' ? (
                        <span key={`seo-ellipsis-${idx}`} className="px-1 text-slate-500 font-mono">...</span>
                      ) : (
                        <button
                          key={item}
                          type="button"
                          onClick={() => setSeoPage(item)}
                          className={`w-6 h-6 rounded-lg font-mono text-[10px] font-bold transition ${
                            safeSeoPage === item
                              ? 'bg-blue-600 text-white shadow-sm shadow-blue-600/30'
                              : 'bg-slate-800/80 text-slate-300 hover:bg-slate-700'
                          }`}
                        >
                          {item}
                        </button>
                      )
                    )}
                  <button
                    type="button"
                    onClick={() => setSeoPage((p) => Math.min(totalSeoPages, p + 1))}
                    disabled={safeSeoPage >= totalSeoPages}
                    className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 flex items-center gap-1 transition"
                  >
                    <span>بعدی</span>
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Full Meta Tags, Keywords, OG Images, Schema & Non-Index Editor */}
          <div className="lg:col-span-7">
            {draftPage ? (
              <div className="p-6 sm:p-7 rounded-3xl bg-slate-900/90 border border-white/10 shadow-2xl space-y-6">

                {/* Selected Route Header + Non-Index Action Button */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-5">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-mono text-cyan-400 bg-cyan-500/10 px-2.5 py-1 rounded-lg border border-cyan-500/20" dir="ltr">
                        {draftPage.path}
                      </span>
                      <span
                        className={`text-[11px] font-bold px-2.5 py-1 rounded-lg border ${
                          draftPage.noindex
                            ? 'bg-rose-500/15 text-rose-300 border-rose-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        }`}
                      >
                        {draftPage.noindex ? 'وضعیت: Non-Index (خارج از Sitemap)' : 'وضعیت: Indexable (در Sitemap.xml)'}
                      </span>
                    </div>
                    <h2 className="text-lg font-black text-white truncate">{draftPage.labelFa}</h2>
                    <div className="text-[11px] text-slate-400 font-mono">{draftPage.labelEn}</div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => setDraftPage({ ...draftPage, noindex: !draftPage.noindex })}
                      className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 border transition ${
                        draftPage.noindex
                          ? 'bg-rose-600 hover:bg-rose-500 text-white border-rose-400/40 shadow-md shadow-rose-600/20'
                          : 'bg-slate-800 hover:bg-amber-600/20 text-slate-200 hover:text-amber-200 border-white/10 hover:border-amber-500/30'
                      }`}
                    >
                      {draftPage.noindex ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                      <span>{draftPage.noindex ? 'Non-Index فعال است' : 'تبدیل به Non-Index'}</span>
                    </button>

                    {onNavigate && draftPage.category === 'public' && (
                      <button
                        type="button"
                        onClick={() => onNavigate((draftPage.routeKey as PageId) || 'home')}
                        className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-white/10 flex items-center gap-1.5 transition"
                      >
                        <ExternalLink className="w-3.5 h-3.5 text-cyan-400" />
                        <span>مشاهده صفحه</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Google SERP Preview */}
                <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-2">
                  <div className="flex items-center justify-between text-[11px] text-slate-400">
                    <span className="font-bold">پیش‌نمایش نتیجه جستجو در گوگل (SERP Preview)</span>
                    {draftPage.noindex && (
                      <span className="text-rose-400 font-bold">
                        توجه: به دلیل فعال بودن Non-Index، در گوگل و Sitemap ثبت نمی‌شود.
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 rounded-xl bg-[#0b101b] border border-white/5 space-y-1">
                    <div className="text-[11px] text-emerald-400 font-mono truncate" dir="ltr">
                      {seoState.baseUrl}{draftPage.canonicalPath === '/' ? '/' : draftPage.canonicalPath}
                    </div>
                    <div className="text-sm font-bold text-blue-400 truncate">
                      {draftPage.title || 'عنوان صفحه وارد نشده است'}
                    </div>
                    <div className="text-xs text-slate-300 leading-relaxed line-clamp-2">
                      {draftPage.description || 'توضیحات متا (Meta Description) جهت نمایش در نتایج گوگل...'}
                    </div>
                  </div>
                </div>

                {/* Core Meta Tags */}
                <div className="space-y-4">
                  <div className="text-xs font-black text-cyan-400 flex items-center gap-2">
                    <Tag className="w-4 h-4" />
                    <span>تنظیمات اصلی متاتگ‌ها (Title, Description & Keywords)</span>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-300">عنوان متا (Meta Title / &lt;title&gt;)</label>
                      <span className={`text-[11px] font-mono ${draftPage.title.length > 65 ? 'text-amber-400' : 'text-emerald-400'}`}>
                        {draftPage.title.length} کاراکتر (ایده‌آل ۳۰-۶۰)
                      </span>
                    </div>
                    <input
                      type="text"
                      value={draftPage.title}
                      onChange={(e) => setDraftPage({ ...draftPage, title: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-bold focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="text-xs font-bold text-slate-300">توضیحات متا (Meta Description)</label>
                      <span className={`text-[11px] font-mono ${draftPage.description.length > 165 ? 'text-amber-400' : 'text-emerald-400'}`}>
                        {draftPage.description.length} کاراکتر (ایده‌آل ۱۲۰-۱۶۰)
                      </span>
                    </div>
                    <textarea
                      rows={3}
                      value={draftPage.description}
                      onChange={(e) => setDraftPage({ ...draftPage, description: e.target.value })}
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs leading-relaxed focus:outline-none focus:border-blue-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">
                      کلمات کلیدی (Meta Keywords — با کاما جدا کنید)
                    </label>
                    <input
                      type="text"
                      value={draftPage.keywords}
                      onChange={(e) => setDraftPage({ ...draftPage, keywords: e.target.value })}
                      placeholder="کپی تریدینگ, آکادمی تیجکس, کمیسیون ۲۰ لایه, آموزش ترید, اخبار بازار"
                      className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs focus:outline-none focus:border-blue-500"
                    />
                    {draftPage.keywords.trim() && (
                      <div className="flex flex-wrap gap-1.5 mt-2">
                        {draftPage.keywords
                          .split(/[,،]+/)
                          .map((k) => k.trim())
                          .filter(Boolean)
                          .slice(0, 10)
                          .map((kw, idx) => (
                            <span key={idx} className="px-2 py-0.5 rounded-md bg-slate-800 text-slate-300 text-[10px] border border-white/5">
                              #{kw}
                            </span>
                          ))}
                      </div>
                    )}
                  </div>

                  <div className="pt-4 border-t border-white/10 space-y-4">
                    <div className="text-xs font-black text-emerald-400 flex items-center gap-2">
                      <Tag className="w-4 h-4" />
                      <span>English SEO Metadata (English title, description &amp; keywords)</span>
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold text-slate-300">English Meta Title</label>
                        <span className={`text-[11px] font-mono ${(draftPage.titleEn || '').length > 65 ? 'text-amber-400' : 'text-emerald-400'}`}>
                          {(draftPage.titleEn || '').length} characters (ideal 30-60)
                        </span>
                      </div>
                      <input
                        type="text"
                        dir="ltr"
                        value={draftPage.titleEn || ''}
                        onChange={(e) => setDraftPage({ ...draftPage, titleEn: e.target.value })}
                        placeholder="Tgex Academy | Rank-Based Copy Trading and Education"
                        className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-bold focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <div className="flex items-center justify-between mb-1.5">
                        <label className="text-xs font-bold text-slate-300">English Meta Description</label>
                        <span className={`text-[11px] font-mono ${(draftPage.descriptionEn || '').length > 165 ? 'text-amber-400' : 'text-emerald-400'}`}>
                          {(draftPage.descriptionEn || '').length} characters (ideal 120-160)
                        </span>
                      </div>
                      <textarea
                        rows={3}
                        dir="ltr"
                        value={draftPage.descriptionEn || ''}
                        onChange={(e) => setDraftPage({ ...draftPage, descriptionEn: e.target.value })}
                        placeholder="Discover Tgex Academy's rank-based local network, transparent 20-level copy-trading structure, market education and risk-aware tools."
                        className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs leading-relaxed focus:outline-none focus:border-emerald-500"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5">
                        English Keywords (comma separated)
                      </label>
                      <input
                        type="text"
                        dir="ltr"
                        value={draftPage.keywordsEn || ''}
                        onChange={(e) => setDraftPage({ ...draftPage, keywordsEn: e.target.value })}
                        placeholder="Tgex Academy, rank-based copy trading, trading education, 20-level network, market analysis"
                        className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs focus:outline-none focus:border-emerald-500"
                      />
                    </div>
                  </div>
                </div>

                {/* Image Meta & OpenGraph / Twitter Meta */}
                <div className="space-y-4 pt-4 border-t border-white/10">
                  <div className="text-xs font-black text-purple-400 flex items-center gap-2">
                    <ImageIcon className="w-4 h-4" />
                    <span>متای تصاویر، OpenGraph و شبکه‌های اجتماعی (OG & Twitter Cards)</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-start">
                    <div className="sm:col-span-8 space-y-3">
                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1.5">
                          آدرس تصویر شاخص سئو (og:image / twitter:image)
                        </label>
                        <input
                          type="text"
                          value={draftPage.ogImage}
                          onChange={(e) => setDraftPage({ ...draftPage, ogImage: e.target.value, twitterImage: e.target.value })}
                          placeholder="https://example.com/cover.jpg (خالی = بدون تصویر)"
                          dir="ltr"
                          className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono focus:outline-none focus:border-blue-500"
                        />
                        <div className="flex flex-wrap gap-1.5 mt-2">
                          <span className="text-[10px] text-slate-400 self-center">انتخاب سریع کاور:</span>
                          {[
                            { label: 'کاور ماتریس', url: blogCoverMatrix },
                            { label: 'کاور ریسک', url: blogCoverRisk },
                            { label: 'کاور امنیت', url: blogCoverSecurity }
                          ].map((preset) => (
                            <button
                              key={preset.label}
                              type="button"
                              onClick={() => setDraftPage({ ...draftPage, ogImage: preset.url, twitterImage: preset.url })}
                              className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-[10px] font-bold border border-white/5 transition"
                            >
                              {preset.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-slate-300 mb-1.5">
                          متن جایگزین تصویر (og:image:alt / Image Meta Title)
                        </label>
                        <input
                          type="text"
                          value={draftPage.ogImageAlt}
                          onChange={(e) => setDraftPage({ ...draftPage, ogImageAlt: e.target.value })}
                          className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs focus:outline-none focus:border-blue-500"
                        />
                      </div>
                    </div>

                    {/* Thumbnail Preview & Direct Image Upload */}
                    <div className="sm:col-span-4 space-y-2">
                      <div className="text-[11px] text-slate-400 font-bold">پیش‌نمایش و آپلود تصویر سئو</div>
                      <input
                        ref={seoImageInputRef}
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        className="hidden"
                        onChange={(e) => handleSeoImageUpload(e.target.files?.[0])}
                      />
                      <div
                        onClick={() => !isUploadingImage && seoImageInputRef.current?.click()}
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          const droppedFile = e.dataTransfer.files?.[0];
                          if (droppedFile) handleSeoImageUpload(droppedFile);
                        }}
                        className="group relative aspect-video rounded-xl bg-slate-950 border border-dashed border-white/20 hover:border-blue-500/60 overflow-hidden flex items-center justify-center cursor-pointer transition"
                        title="برای آپلود تصویر کلیک کنید یا فایل را اینجا رها کنید"
                      >
                        {safeDraftImage && !imageLoadError ? (
                          <img
                            src={safeDraftImage}
                            alt={draftPage.ogImageAlt || draftPage.title}
                            className="w-full h-full object-cover"
                            loading="lazy"
                            onError={() => setImageLoadError(true)}
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center gap-1.5 text-slate-400 p-2 text-center">
                            <Upload className="w-5 h-5 text-blue-400" />
                            <span className="text-[10px] font-bold">کلیک یا رها کردن تصویر</span>
                          </div>
                        )}
                        <div className={`absolute inset-0 bg-slate-950/70 backdrop-blur-[1px] flex flex-col items-center justify-center gap-1 transition-opacity ${
                          isUploadingImage ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                        }`}>
                          <Upload className={`w-4 h-4 text-cyan-400 ${isUploadingImage ? 'animate-bounce' : ''}`} />
                          <span className="text-[10px] font-bold text-white">
                            {isUploadingImage ? 'در حال آپلود...' : 'تغییر / آپلود تصویر'}
                          </span>
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={isUploadingImage}
                        onClick={() => seoImageInputRef.current?.click()}
                        className="w-full py-1.5 px-3 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 disabled:opacity-60 text-blue-300 border border-blue-500/30 text-[11px] font-bold flex items-center justify-center gap-1.5 transition"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>{isUploadingImage ? 'در حال آپلود...' : 'آپلود تصویر از سیستم'}</span>
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5">عنوان OpenGraph (og:title)</label>
                      <input
                        type="text"
                        value={draftPage.ogTitle}
                        onChange={(e) => setDraftPage({ ...draftPage, ogTitle: e.target.value, twitterTitle: e.target.value })}
                        className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-slate-300 mb-1.5">نوع کارت توییتر و OG</label>
                      <div className="grid grid-cols-2 gap-2">
                        <select
                          value={draftPage.ogType}
                          onChange={(e) => setDraftPage({ ...draftPage, ogType: e.target.value as 'website' | 'article' })}
                          className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                        >
                          <option value="website">website</option>
                          <option value="article">article</option>
                        </select>
                        <select
                          value={draftPage.twitterCard}
                          onChange={(e) => setDraftPage({ ...draftPage, twitterCard: e.target.value as 'summary' | 'summary_large_image' })}
                          className="px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                        >
                          <option value="summary_large_image">large_image</option>
                          <option value="summary">summary</option>
                        </select>
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-slate-300 mb-1.5">توضیحات شبکه‌های اجتماعی (og:description / twitter:description)</label>
                    <textarea
                      rows={2}
                      value={draftPage.ogDescription}
                      onChange={(e) => setDraftPage({ ...draftPage, ogDescription: e.target.value, twitterDescription: e.target.value })}
                      className="w-full px-3.5 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs leading-relaxed"
                    />
                  </div>
                </div>

                {/* Technical Sitemap, Canonical & Schema.org Controls */}
                <div className="space-y-4 pt-4 border-t border-white/10">
                  <div className="text-xs font-black text-emerald-400 flex items-center gap-2">
                    <Layers className="w-4 h-4" />
                    <span>تنظیمات Sitemap، آدرس Canonical و Schema.org</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">مسیر Canonical</label>
                      <input
                        type="text"
                        dir="ltr"
                        value={draftPage.canonicalPath}
                        onChange={(e) => setDraftPage({ ...draftPage, canonicalPath: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-cyan-300 text-xs font-mono"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">فرکانس (changefreq)</label>
                      <select
                        value={draftPage.changefreq}
                        onChange={(e) => setDraftPage({ ...draftPage, changefreq: e.target.value as SeoChangeFreq })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                      >
                        <option value="daily">daily</option>
                        <option value="weekly">weekly</option>
                        <option value="monthly">monthly</option>
                        <option value="yearly">yearly</option>
                        <option value="never">never</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">اولویت (Priority)</label>
                      <select
                        value={draftPage.priority}
                        onChange={(e) => setDraftPage({ ...draftPage, priority: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                      >
                        {['1.0', '0.9', '0.8', '0.7', '0.6', '0.5', '0.3', '0.1', '0.0'].map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">نوع داده ساختاریافته (Schema.org JSON-LD)</label>
                      <select
                        value={draftPage.schemaType}
                        onChange={(e) => setDraftPage({ ...draftPage, schemaType: e.target.value as SeoSchemaType })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs"
                      >
                        <option value="WebApplication">WebApplication</option>
                        <option value="WebPage">WebPage</option>
                        <option value="Article">Article (مقاله بلاگ/ولاگ)</option>
                        <option value="FAQPage">FAQPage</option>
                        <option value="Organization">Organization</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">آخرین بروزرسانی (lastmod)</label>
                      <input
                        type="date"
                        value={draftPage.lastmod}
                        onChange={(e) => setDraftPage({ ...draftPage, lastmod: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                      />
                    </div>
                  </div>
                </div>

                {/* Save & Sync Buttons */}
                <div className="flex flex-wrap items-center justify-end gap-3 pt-4 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => handleSaveDraftPage(false)}
                    className="px-4 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-white/10 transition"
                  >
                    ذخیره موقت در مرورگر
                  </button>
                  <button
                    type="button"
                    onClick={() => handleSaveDraftPage(true)}
                    disabled={isSyncingServer}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-600 hover:from-blue-500 hover:to-cyan-500 text-white text-xs font-bold shadow-lg shadow-blue-600/25 transition"
                  >
                    <Save className="w-4 h-4" />
                    <span>ذخیره متاتگ‌ها و بروزرسانی Sitemap / Robots</span>
                  </button>
                </div>

              </div>
            ) : null}
          </div>

        </div>
      )}

      {/* ===================================================================== */}
      {/* WORKSPACE 2: LIVE SITEMAP.XML & ROBOTS.TXT GENERATOR                  */}
      {/* ===================================================================== */}
      {mainTab === 'sitemap-robots' && (
        <div className="space-y-6">
          {/* Global Domain & Robots Controls */}
          <div className="p-6 rounded-3xl bg-slate-900/90 border border-white/10 shadow-xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="text-lg font-black text-white">پیکربندی دامنه پایه و سیاست خزنده‌ها (Sitemap & Robots)</h2>
                <p className="text-xs text-slate-400 mt-1">
                  هر مسیر یا مقاله‌ای که وضعیت Non-Index داشته باشد به طور خودکار از Sitemap.xml حذف شده و در Robots.txt مسدود (Disallow) می‌شود.
                </p>
              </div>
              <button
                onClick={handleSyncAllToServer}
                disabled={isSyncingServer}
                className="flex items-center gap-2 px-5 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold shadow-lg shadow-blue-600/20 transition shrink-0"
              >
                <Save className="w-4 h-4" />
                <span>ذخیره و انتشار در سرور</span>
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">آدرس دامنه اصلی وب‌سایت (Base URL)</label>
                <input
                  type="text"
                  dir="ltr"
                  value={seoState.baseUrl}
                  onChange={(e) => setSeoState(seoService.updateGlobalSettings({ baseUrl: e.target.value }))}
                  placeholder="https://tgex.io"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-cyan-300 text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">User-Agent پیش‌فرض</label>
                <input
                  type="text"
                  dir="ltr"
                  value={seoState.robots.userAgent}
                  onChange={(e) => setSeoState(seoService.updateRobots({ userAgent: e.target.value }))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">تأخیر خزیدن (Crawl-delay ثانیه)</label>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={seoState.robots.crawlDelay || 0}
                  onChange={(e) => setSeoState(seoService.updateRobots({ crawlDelay: Number(e.target.value) || 0 }))}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
              <div className="space-y-3">
                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950 border border-white/10 cursor-pointer">
                  <span className="text-xs font-bold text-slate-200">اجازه ایندکس عمومی (Allow: /)</span>
                  <input
                    type="checkbox"
                    checked={seoState.robots.allowAllPublic}
                    onChange={(e) => setSeoState(seoService.updateRobots({ allowAllPublic: e.target.checked }))}
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>
                <label className="flex items-center justify-between p-3.5 rounded-xl bg-slate-950 border border-white/10 cursor-pointer">
                  <span className="text-xs font-bold text-slate-200">درج لینک Sitemap در انتهای Robots.txt</span>
                  <input
                    type="checkbox"
                    checked={seoState.robots.includeSitemap}
                    onChange={(e) => setSeoState(seoService.updateRobots({ includeSitemap: e.target.checked }))}
                    className="w-4 h-4 accent-blue-600"
                  />
                </label>
              </div>
              <div>
                <label className="block text-xs font-bold text-slate-300 mb-1.5">دستورات سفارشی Robots.txt (هر خط یک دستور)</label>
                <textarea
                  rows={4}
                  dir="ltr"
                  value={seoState.robots.customRules}
                  onChange={(e) => setSeoState(seoService.updateRobots({ customRules: e.target.value }))}
                  placeholder="Disallow: /tmp/&#10;User-agent: GPTBot"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-slate-200 text-xs font-mono"
                />
              </div>
            </div>
          </div>

          {/* Side-by-Side Previews */}
          <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
            {/* Sitemap.xml Card */}
            <div className="p-6 rounded-3xl bg-slate-900/90 border border-white/10 space-y-4 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-emerald-400 flex items-center gap-2">
                    <FileCode className="w-4 h-4" />
                    <span>خروجی تولیدشده Sitemap.xml ({seoCounts.indexed} لینک)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">شامل تگ‌های تصویر (image:image) و اولویت هر صفحه</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => copyText(sitemapPreviewXml, 'محتوای Sitemap.xml')}
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 transition"
                    title="کپی XML"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => downloadFile('sitemap.xml', sitemapPreviewXml, 'application/xml;charset=utf-8')}
                    className="px-3 py-2 rounded-xl bg-emerald-600/20 hover:bg-emerald-600/30 text-emerald-300 text-xs font-bold border border-emerald-500/30 flex items-center gap-1.5 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>دانلود</span>
                  </button>
                </div>
              </div>
              <pre
                dir="ltr"
                className="p-4 rounded-2xl bg-[#05070a] border border-white/10 text-[11px] font-mono text-emerald-300 overflow-auto max-h-[480px] leading-relaxed"
              >
                {sitemapPreviewXml}
              </pre>
            </div>

            {/* Robots.txt Card */}
            <div className="p-6 rounded-3xl bg-slate-900/90 border border-white/10 space-y-4 shadow-xl">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-amber-400 flex items-center gap-2">
                    <Bot className="w-4 h-4" />
                    <span>خروجی تولیدشده Robots.txt ({seoCounts.nonIndexed} مسیر مسدودشده)</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">تمامی صفحات Non-Index به صورت خودکار Disallow می‌شوند</p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => copyText(robotsPreviewTxt, 'محتوای Robots.txt')}
                    className="p-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 border border-white/10 transition"
                    title="کپی Robots.txt"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                  <button
                    onClick={() => downloadFile('robots.txt', robotsPreviewTxt)}
                    className="px-3 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 text-amber-300 text-xs font-bold border border-amber-500/30 flex items-center gap-1.5 transition"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>دانلود</span>
                  </button>
                </div>
              </div>
              <pre
                dir="ltr"
                className="p-4 rounded-2xl bg-[#05070a] border border-white/10 text-xs font-mono text-amber-200 overflow-auto max-h-[480px] leading-relaxed"
              >
                {robotsPreviewTxt}
              </pre>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* WORKSPACE 3: PERFORMANCE, DEVOPS & APACHE + PHUSION PASSENGER         */}
      {/* ===================================================================== */}
      {mainTab === 'devops' && (
        <div className="space-y-6">
          {/* Performance & Server Telemetry Grid */}
          <div className="p-6 rounded-3xl bg-slate-900/90 border border-white/10 shadow-xl space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
              <div>
                <h2 className="text-lg font-black text-white flex items-center gap-2">
                  <Gauge className="w-5 h-5 text-cyan-400" />
                  <span>وضعیت سرعت، فشرده‌سازی و زیرساخت Apache + Phusion Passenger</span>
                </h2>
                <p className="text-xs text-slate-400 mt-1">
                  پایش زنده فشرده‌سازی Gzip/Brotli، جداسازی باندل‌های Vite، هدرهای Cache-Control و فایل‌های آماده استقرار Passenger
                </p>
              </div>
              <button
                onClick={fetchDevOpsStatus}
                disabled={loadingDevOps}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold border border-white/10 transition shrink-0"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loadingDevOps ? 'animate-spin' : ''}`} />
                <span>بروزرسانی وضعیت سرور</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-1.5">
                <div className="text-[11px] text-slate-400">فشرده‌سازی پاسخ (Express Compression)</div>
                <div className="text-sm font-black text-emerald-400">
                  {devOpsStatus?.compressionEnabled ? 'فعال (Gzip پویا + Brotli از پیش‌ساخته)' : 'در حال بررسی...'}
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  {devOpsStatus
                    ? `${devOpsStatus.precompressedAssets ?? 0} فایل .br در dist/assets • Server-Timing`
                    : 'Strong ETag & Trust Proxy'}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-1.5">
                <div className="text-[11px] text-slate-400">مدیریت کش استاتیک (/assets/*)</div>
                <div className="text-sm font-black text-cyan-400">۱ سال Immutable Cache</div>
                <div className="text-[10px] text-slate-500 font-mono">Vendor chunk React + code-splitting خودکار</div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-1.5">
                <div className="text-[11px] text-slate-400">نقطه ورود Phusion Passenger</div>
                <div className="text-sm font-black text-blue-400 font-mono" dir="ltr">
                  {devOpsStatus?.passengerTarget || 'dist/server.cjs'}
                </div>
                <div className="text-[10px] text-slate-500">
                  وضعیت بیلد سرور: {devOpsStatus?.distServerBuilt ? 'آماده اجرا' : 'اجرای npm run build در سرور'}
                </div>
                <div className="text-[10px] text-slate-500 font-mono" dir="ltr">
                  env: {devOpsStatus?.passengerAppEnv || 'production'} • listen: {devOpsStatus?.listenerTarget || '3000'} • {devOpsStatus?.readyEndpoint || '/api/ready'}
                </div>
              </div>

              <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-1.5">
                <div className="text-[11px] text-slate-400">منابع پردازش Node.js</div>
                <div className="text-sm font-black text-white font-mono">
                  {devOpsStatus ? `${devOpsStatus.nodeVersion} • ${devOpsStatus.memoryRssMb} MB` : '---'}
                </div>
                <div className="text-[10px] text-slate-500 font-mono">
                  Uptime: {devOpsStatus ? `${devOpsStatus.uptimeSeconds}s` : '---'}
                </div>
              </div>
            </div>
          </div>

          {/* Apache + Phusion Passenger Config Files Viewer */}
          <div className="p-6 rounded-3xl bg-slate-900/90 border border-white/10 shadow-xl space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-2 overflow-x-auto">
                {(['apache-passenger.conf', '.htaccess', 'Passengerfile.json'] as DevOpsFileTab[]).map((fileName) => (
                  <button
                    key={fileName}
                    onClick={() => setActiveDevOpsFile(fileName)}
                    className={`px-3.5 py-2 rounded-xl text-xs font-mono font-bold transition whitespace-nowrap ${
                      activeDevOpsFile === fileName
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-950 text-slate-400 hover:text-white border border-white/10'
                    }`}
                  >
                    deploy/{fileName}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => copyText(devOpsTemplateMap[activeDevOpsFile], activeDevOpsFile)}
                  className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-bold border border-white/10 flex items-center gap-1.5 transition"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>کپی تنظیمات</span>
                </button>
                <button
                  onClick={() => downloadFile(activeDevOpsFile, devOpsTemplateMap[activeDevOpsFile])}
                  className="px-3.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/30 text-blue-300 text-xs font-bold border border-blue-500/30 flex items-center gap-1.5 transition"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>دانلود فایل</span>
                </button>
              </div>
            </div>

            <pre
              dir="ltr"
              className="p-5 rounded-2xl bg-[#05070a] border border-white/10 text-xs font-mono text-slate-200 overflow-auto max-h-[500px] leading-relaxed"
            >
              {devOpsTemplateMap[activeDevOpsFile]}
            </pre>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* WORKSPACE 4: EXISTING CMS PUBLIC TEXT & ANNOUNCEMENT EDITOR           */}
      {/* ===================================================================== */}
      {mainTab === 'cms-content' && (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div className="flex items-center gap-2 overflow-x-auto w-full sm:w-auto pb-1 sm:pb-0">
              {[
                { key: 'home', label: 'صفحه اصلی (Home)', icon: Globe },
                { key: 'about', label: 'درباره ما (About)', icon: FileText },
                { key: 'faq', label: 'سوالات متداول (FAQ)', icon: HelpCircle },
                { key: 'announcement', label: 'اعلان سراسری', icon: Megaphone }
              ].map((tab) => (
                <button
                  key={tab.key}
                  onClick={() => setCmsTab(tab.key as CmsSubTab)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 whitespace-nowrap ${
                    cmsTab === tab.key
                      ? 'bg-cyan-600 text-white shadow-lg shadow-cyan-600/25'
                      : 'bg-slate-900/60 text-slate-400 hover:text-white border border-white/5'
                  }`}
                >
                  <tab.icon className="w-3.5 h-3.5" />
                  <span>{tab.label}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {confirmResetCms ? (
                <div className="flex items-center gap-2 bg-rose-500/10 border border-rose-500/30 px-3 py-1.5 rounded-xl">
                  <span className="text-[11px] text-rose-200 font-bold">بازنشانی متون؟</span>
                  <button onClick={handleResetCmsDefaults} className="px-2 py-1 rounded bg-rose-600 text-white text-[11px] font-bold">تایید</button>
                  <button onClick={() => setConfirmResetCms(false)} className="px-2 py-1 rounded bg-slate-800 text-slate-300 text-[11px] font-bold">لغو</button>
                </div>
              ) : (
                <button
                  onClick={() => setConfirmResetCms(true)}
                  className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-900 text-slate-300 text-xs font-bold border border-white/10"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>بازنشانی متون</span>
                </button>
              )}

              <button
                onClick={handleSaveAllCms}
                className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition"
              >
                <Save className="w-3.5 h-3.5" />
                <span>ذخیره کل متون</span>
              </button>

              <div className="flex items-center gap-1 bg-slate-900 p-1 rounded-xl border border-white/10">
                <button
                  onClick={() => setViewMode('editor')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                    viewMode === 'editor' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <Sliders className="w-3.5 h-3.5" />
                  <span>تمام‌صفحه</span>
                </button>
                <button
                  onClick={() => setViewMode('split')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition flex items-center gap-1.5 ${
                    viewMode === 'split' ? 'bg-blue-600 text-white' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <SplitSquareVertical className="w-3.5 h-3.5" />
                  <span>پیش‌نمایش کنار</span>
                </button>
              </div>
            </div>
          </div>

          <div className={`grid gap-8 items-start ${viewMode === 'split' ? 'grid-cols-1 lg:grid-cols-12' : 'grid-cols-1'}`}>
            <div className={viewMode === 'split' ? 'lg:col-span-7 space-y-6' : 'space-y-6 max-w-5xl mx-auto w-full'}>

              {cmsTab === 'home' && (
                <div className="space-y-6">
                  <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/80 border border-white/10 space-y-6 shadow-xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-4">
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <Sparkles className="w-4 h-4 text-cyan-400" />
                        <span>سربرگ اصلی و هیرو (Hero Section)</span>
                      </h3>
                      <button
                        onClick={() => handleSaveSection('home', 'سربرگ اصلی')}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition"
                      >
                        {savedSection === 'home' ? <Check className="w-3.5 h-3.5 text-emerald-300" /> : <Save className="w-3.5 h-3.5" />}
                        <span>ذخیره</span>
                      </button>
                    </div>
                    <div className="space-y-4">
                      <input type="text" value={cmsData.home.heroBadge} onChange={(e) => updateHomeField('heroBadge', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs" />
                      <input type="text" value={cmsData.home.heroTitle} onChange={(e) => updateHomeField('heroTitle', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-sm font-bold" />
                      <textarea rows={3} value={cmsData.home.heroSubtitle} onChange={(e) => updateHomeField('heroSubtitle', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs leading-relaxed" />
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <input type="text" value={cmsData.home.ctaPrimary} onChange={(e) => updateHomeField('ctaPrimary', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs" />
                        <input type="text" value={cmsData.home.ctaSecondary} onChange={(e) => updateHomeField('ctaSecondary', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs" />
                      </div>
                    </div>
                  </div>

                  <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/80 border border-white/10 space-y-6 shadow-xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-4">
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <BarChart3 className="w-4 h-4 text-emerald-400" />
                        <span>آمارهای کلیدی صفحه اصلی</span>
                      </h3>
                      <button
                        onClick={() => handleSaveSection('home', 'آمارهای کلیدی')}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-bold text-xs transition"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>ذخیره</span>
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {[
                        { v: 'stat1Val' as const, l: 'stat1Label' as const, title: 'آمار ۱' },
                        { v: 'stat2Val' as const, l: 'stat2Label' as const, title: 'آمار ۲' },
                        { v: 'stat3Val' as const, l: 'stat3Label' as const, title: 'آمار ۳' },
                        { v: 'stat4Val' as const, l: 'stat4Label' as const, title: 'آمار ۴' }
                      ].map((s) => (
                        <div key={s.v} className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-2">
                          <div className="text-xs font-bold text-cyan-400">{s.title}</div>
                          <input type="text" value={cmsData.home[s.v]} onChange={(e) => updateHomeField(s.v, e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs" />
                          <input type="text" value={cmsData.home[s.l]} onChange={(e) => updateHomeField(s.l, e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs" />
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/80 border border-white/10 space-y-4 shadow-xl">
                    <div className="flex items-center justify-between border-b border-white/10 pb-4">
                      <h3 className="text-base font-bold text-white flex items-center gap-2">
                        <Shield className="w-4 h-4 text-purple-400" />
                        <span>مزایای رقابتی و سوالات متداول صفحه اصلی</span>
                      </h3>
                      <button onClick={() => handleSaveSection('home', 'مزایا و سوالات')} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">ذخیره</button>
                    </div>
                    {[
                      { t: 'feat1Title' as const, d: 'feat1Desc' as const, icon: Shield, label: 'مزیت اول' },
                      { t: 'feat2Title' as const, d: 'feat2Desc' as const, icon: Zap, label: 'مزیت دوم' },
                      { t: 'feat3Title' as const, d: 'feat3Desc' as const, icon: Network, label: 'مزیت سوم' }
                    ].map((f) => (
                      <div key={f.t} className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-2">
                        <div className="text-xs font-bold text-blue-400 flex items-center gap-1.5"><f.icon className="w-3.5 h-3.5" />{f.label}</div>
                        <input type="text" value={cmsData.home[f.t]} onChange={(e) => updateHomeField(f.t, e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-bold" />
                        <textarea rows={2} value={cmsData.home[f.d]} onChange={(e) => updateHomeField(f.d, e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs" />
                      </div>
                    ))}
                    <div className="space-y-3 pt-2">
                      {cmsData.home.faqs.map((faq, idx) => (
                        <div key={faq.id || idx} className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-2">
                          <div className="text-xs font-bold text-cyan-400">پرسش {idx + 1}:</div>
                          <input type="text" value={faq.q} onChange={(e) => updateHomeFaqItem(idx, 'q', e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-bold" />
                          <textarea rows={2} value={faq.a} onChange={(e) => updateHomeFaqItem(idx, 'a', e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs" />
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {cmsTab === 'about' && (
                <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/80 border border-white/10 space-y-6 shadow-xl">
                  <div className="flex items-center justify-between border-b border-white/10 pb-4">
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <FileText className="w-4 h-4 text-blue-400" />
                      <span>محتوای صفحه درباره ما</span>
                    </h3>
                    <button onClick={() => handleSaveSection('about', 'درباره ما')} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">ذخیره</button>
                  </div>
                  <div className="space-y-4">
                    <input type="text" value={cmsData.about.tagline} onChange={(e) => updateAboutField('tagline', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs" />
                    <input type="text" value={cmsData.about.title} onChange={(e) => updateAboutField('title', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-sm font-bold" />
                    <textarea rows={3} value={cmsData.about.subtitle} onChange={(e) => updateAboutField('subtitle', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs" />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-2">
                        <div className="text-xs font-bold text-blue-400">ماموریت ما</div>
                        <input type="text" value={cmsData.about.missionTitle} onChange={(e) => updateAboutField('missionTitle', e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-bold" />
                        <textarea rows={3} value={cmsData.about.missionText} onChange={(e) => updateAboutField('missionText', e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs" />
                        <input type="text" value={cmsData.about.missionStat} onChange={(e) => updateAboutField('missionStat', e.target.value)} className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-mono" />
                      </div>
                      <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-2">
                        <div className="text-xs font-bold text-purple-400">چشم‌انداز جهانی</div>
                        <input type="text" value={cmsData.about.visionTitle} onChange={(e) => updateAboutField('visionTitle', e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-bold" />
                        <textarea rows={3} value={cmsData.about.visionText} onChange={(e) => updateAboutField('visionText', e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs" />
                        <input type="text" value={cmsData.about.visionStat} onChange={(e) => updateAboutField('visionStat', e.target.value)} className="w-full px-3 py-1.5 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-mono" />
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {cmsTab === 'faq' && (
                <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/80 border border-white/10 space-y-6 shadow-xl">
                  <div className="flex items-center justify-between border-b border-white/10 pb-4">
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-cyan-400" />
                      <span>مدیریت سوالات متداول</span>
                    </h3>
                    <div className="flex items-center gap-2">
                      <button onClick={addFaqItem} className="px-3 py-2 rounded-xl bg-emerald-600/20 text-emerald-300 text-xs font-bold border border-emerald-500/30 flex items-center gap-1">
                        <Plus className="w-3.5 h-3.5" />
                        <span>افزودن</span>
                      </button>
                      <button onClick={() => handleSaveSection('faq', 'سوالات متداول')} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">ذخیره</button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <input type="text" value={cmsData.faq.title} onChange={(e) => updateFaqField('title', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs" />
                    <input type="text" value={cmsData.faq.subtitle} onChange={(e) => updateFaqField('subtitle', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs" />
                  </div>
                  <div className="space-y-3">
                    {paginatedFaqItems.map((item, index) => {
                      const realIndex = faqItemsStartIndex + index;
                      return (
                      <div key={item.id || realIndex} className="p-4 rounded-2xl bg-slate-950 border border-white/10 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-cyan-400">پرسش {realIndex + 1}</span>
                          <div className="flex items-center gap-2">
                            <select value={normalizeFaqCategory(item.category)} onChange={(e) => updateFaqItem(realIndex, 'category', e.target.value)} className="px-2 py-1 rounded-lg bg-slate-900 border border-white/10 text-slate-300 text-[11px]">
                              {HOME_FAQ_CATEGORIES.map((category) => (
                                <option key={category.id} value={category.id}>{category.label.fa}</option>
                              ))}
                            </select>
                            <button onClick={() => removeFaqItem(realIndex)} className="p-1 text-rose-400 hover:bg-rose-500/20 rounded-lg">
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                        <input type="text" value={item.question} onChange={(e) => updateFaqItem(realIndex, 'question', e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs font-bold" />
                        <textarea rows={2} value={item.answer} onChange={(e) => updateFaqItem(realIndex, 'answer', e.target.value)} className="w-full px-3 py-2 rounded-xl bg-slate-900 border border-white/10 text-white text-xs" />
                      </div>
                      );
                    })}
                  </div>

                  {/* Pagination Bar (10 items per page) */}
                  {faqItems.length > 0 && (
                    <div className="px-4 py-3 bg-slate-950/90 border border-white/10 rounded-2xl flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
                      <div>
                        نمایش {(safeFaqItemsPage - 1) * FAQ_ITEMS_PER_PAGE + 1} تا {Math.min(safeFaqItemsPage * FAQ_ITEMS_PER_PAGE, faqItems.length)} از {faqItems.length} سوال
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button type="button" disabled={safeFaqItemsPage <= 1} onClick={() => setFaqItemsPage((p) => Math.max(1, p - 1))} className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer">
                          <ChevronRight className="w-3.5 h-3.5" />
                          <span>قبلی</span>
                        </button>
                        {Array.from({ length: totalFaqItemsPages }, (_, i) => i + 1).map((pageNum) => (
                          <button key={pageNum} type="button" onClick={() => setFaqItemsPage(pageNum)} className={`w-8 h-8 rounded-lg font-mono font-bold text-xs transition cursor-pointer ${ pageNum === safeFaqItemsPage ? 'bg-blue-600 text-white' : 'bg-slate-900 border border-white/10 text-slate-400 hover:text-white' }`}>{pageNum}</button>
                        ))}
                        <button type="button" disabled={safeFaqItemsPage >= totalFaqItemsPages} onClick={() => setFaqItemsPage((p) => Math.min(totalFaqItemsPages, p + 1))} className="px-2.5 py-1.5 rounded-lg bg-slate-900 border border-white/10 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer">
                          <span>بعدی</span>
                          <ChevronLeft className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {cmsTab === 'announcement' && (
                <div className="p-6 sm:p-8 rounded-3xl bg-slate-900/80 border border-white/10 space-y-5 shadow-xl">
                  <div className="flex items-center justify-between border-b border-white/10 pb-4">
                    <h3 className="text-base font-bold text-white flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-amber-400" />
                      <span>بنر اعلان سراسری بالای سایت</span>
                    </h3>
                    <button onClick={() => handleSaveSection('announcement', 'بنر اعلان')} className="px-4 py-2 rounded-xl bg-blue-600 text-white text-xs font-bold">ذخیره</button>
                  </div>
                  <div className="p-4 rounded-2xl bg-slate-950 border border-white/10 flex items-center justify-between">
                    <span className="text-xs font-bold text-white">فعال بودن نمایش بنر در بالای هدر</span>
                    <button
                      onClick={() => updateAnnouncementField('enabled', !cmsData.announcement.enabled)}
                      className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
                        cmsData.announcement.enabled ? 'bg-blue-600' : 'bg-slate-800'
                      }`}
                    >
                      <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${cmsData.announcement.enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                    </button>
                  </div>
                  <input type="text" value={cmsData.announcement.badge} onChange={(e) => updateAnnouncementField('badge', e.target.value)} placeholder="نشان برچسب" className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs" />
                  <input type="text" value={cmsData.announcement.text} onChange={(e) => updateAnnouncementField('text', e.target.value)} placeholder="متن پیام اعلان" className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs" />
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <input type="text" value={cmsData.announcement.linkText} onChange={(e) => updateAnnouncementField('linkText', e.target.value)} placeholder="متن لینک" className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs" />
                    <select value={cmsData.announcement.linkTarget} onChange={(e) => updateAnnouncementField('linkTarget', e.target.value)} className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs">
                      <option value="about">درباره ما</option>
                      <option value="levels">سطوح ۲۰ گانه</option>
                      <option value="ranks">رتبه‌ها</option>
                      <option value="faq">سوالات متداول</option>
                      <option value="home">صفحه اصلی</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            {viewMode === 'split' && (
              <div className="lg:col-span-5 space-y-4 sticky top-20">
                <div className="p-4 rounded-2xl bg-slate-900 border border-white/10 flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs font-bold text-white">
                    <Eye className="w-4 h-4 text-emerald-400" />
                    <span>پیش‌نمایش زنده محتوا</span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400">{cmsTab.toUpperCase()}</span>
                </div>
                <div className="bg-[#05070a] border border-white/10 rounded-2xl p-5 space-y-4">
                  {cmsTab === 'home' && (
                    <div className="space-y-3 text-center">
                      <div className="text-xs text-blue-300 font-mono">{cmsData.home.heroBadge}</div>
                      <h2 className="text-lg font-black text-white">{cmsData.home.heroTitle}</h2>
                      <p className="text-xs text-slate-300 text-right leading-relaxed">{cmsData.home.heroSubtitle}</p>
                    </div>
                  )}
                  {cmsTab === 'about' && (
                    <div className="space-y-3 text-right">
                      <div className="text-xs font-bold text-blue-400">{cmsData.about.tagline}</div>
                      <h2 className="text-base font-black text-white">{cmsData.about.title}</h2>
                      <p className="text-xs text-slate-300">{cmsData.about.subtitle}</p>
                    </div>
                  )}
                  {cmsTab === 'faq' && (
                    <div className="space-y-2 text-right">
                      <h3 className="text-sm font-bold text-white">{cmsData.faq.title}</h3>
                      {cmsData.faq.items.slice(0, 3).map((item, i) => (
                        <div key={i} className="p-3 rounded-xl bg-slate-900/60 border border-white/10">
                          <div className="text-xs font-bold text-white">{item.question}</div>
                          <div className="text-[11px] text-slate-400 mt-1">{item.answer}</div>
                        </div>
                      ))}
                    </div>
                  )}
                  {cmsTab === 'announcement' && (
                    <div className="p-3 rounded-xl bg-blue-900/40 border border-blue-500/30 text-xs text-blue-200">
                      <span className="font-bold text-blue-300 ml-2">[{cmsData.announcement.badge}]</span>
                      <span>{cmsData.announcement.text}</span>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

    </div>
  );
};
