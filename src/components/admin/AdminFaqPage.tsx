import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PageId } from '../../types';
import {
  cmsService,
  FAQ_SCHEMA_VERSION,
  FaqItemCms,
  useCmsContent
} from '../../services/cmsService';
import {
  DEFAULT_FAQ_CATEGORY,
  HOME_FAQ_CATEGORIES,
  normalizeFaqCategory,
  type HomeFaqCategoryId
} from '../../data/mainPageFaq';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  HelpCircle,
  Home,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Search,
  Trash2
} from 'lucide-react';

interface AdminFaqPageProps {
  onNavigate?: (page: PageId) => void;
}

type FaqFilter = HomeFaqCategoryId | 'all';

const PAGE_SIZE = 10;

const faDigits = (value: string | number): string =>
  String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

const cloneItems = (items: FaqItemCms[]): FaqItemCms[] =>
  items.map((item) => ({
    ...item,
    category: normalizeFaqCategory(item.category),
    ...(item.links ? { links: item.links.map((link) => ({ ...link })) } : {}),
  }));

export const AdminFaqPage: React.FC<AdminFaqPageProps> = ({ onNavigate }) => {
  const cms = useCmsContent();

  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [items, setItems] = useState<FaqItemCms[]>([]);
  const [dirty, setDirty] = useState(false);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<FaqFilter>('all');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [currentPage, setCurrentPage] = useState(1);
  const toastTimer = useRef<number | null>(null);

  // Hydrate local editor state from the CMS store (mount + after each save).
  useEffect(() => {
    const faq = cms.faq;
    setTitle(faq.title || '');
    setSubtitle(faq.subtitle || '');
    setItems(Array.isArray(faq.items) ? cloneItems(faq.items) : []);
    setDirty(false);
  }, [cms]);

  useEffect(
    () => () => {
      if (toastTimer.current) window.clearTimeout(toastTimer.current);
    },
    []
  );

  const notify = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 3200);
  };

  // Per-category counts and the item that is featured on the homepage
  // (the FIRST item of each category in list order).
  const categoryCounts = useMemo(() => {
    const map: Record<HomeFaqCategoryId, number> = {
      general: 0,
      account: 0,
      trading: 0,
      academy: 0,
      web3ai: 0,
      affiliate: 0,
      security: 0,
    };
    for (const item of items) map[normalizeFaqCategory(item.category)] += 1;
    return map;
  }, [items]);

  const featuredIdByCategory = useMemo(() => {
    const map: Partial<Record<HomeFaqCategoryId, string>> = {};
    for (const item of items) {
      const category = normalizeFaqCategory(item.category);
      if (!map[category]) map[category] = item.id;
    }
    return map;
  }, [items]);

  const featuredCount = Object.keys(featuredIdByCategory).length;

  const addItem = () => {
    const targetCategory: HomeFaqCategoryId =
      categoryFilter === 'all' ? DEFAULT_FAQ_CATEGORY : categoryFilter;
    const newItem: FaqItemCms = {
      id: `faq_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      category: targetCategory,
      question: '',
      answer: '',
    };
    setItems((prev) => {
      let insertAt = prev.length;
      for (let i = prev.length - 1; i >= 0; i -= 1) {
        if (normalizeFaqCategory(prev[i].category) === targetCategory) {
          insertAt = i + 1;
          break;
        }
      }
      const next = [...prev];
      next.splice(insertAt, 0, newItem);
      return next;
    });
    setSearch('');
    setCategoryFilter(targetCategory);
    setCurrentPage(Number.MAX_SAFE_INTEGER);
    setDirty(true);
    notify('ok', 'پرسش جدید در انتهای دسته انتخاب‌شده افزوده شد. پس از تکمیل، «ذخیره و انتشار» را بزنید.');
  };

  const updateItem = (index: number, patch: Partial<FaqItemCms>) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, ...patch } : it)));
    setDirty(true);
  };

  const removeItem = (index: number) => {
    const target = items[index];
    if (!target) return;
    const hasContent = Boolean(target.question.trim() || target.answer.trim());
    if (
      hasContent &&
      !window.confirm('این پرسش از فهرست حذف شود؟ برای اعمال نهایی باید «ذخیره و انتشار» را بزنید.')
    ) {
      return;
    }
    setItems((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    setItems((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setDirty(true);
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items
      .map((item, index) => ({ item, index }))
      .filter(({ item }) => {
        const category = normalizeFaqCategory(item.category);
        if (categoryFilter !== 'all' && category !== categoryFilter) return false;
        if (!q) return true;
        return (
          item.question.toLowerCase().includes(q) ||
          item.answer.toLowerCase().includes(q) ||
          (item.questionEn || '').toLowerCase().includes(q) ||
          (item.answerEn || '').toLowerCase().includes(q)
        );
      });
  }, [items, search, categoryFilter]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search, categoryFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedFiltered = filtered.slice(
    (safeCurrentPage - 1) * PAGE_SIZE,
    safeCurrentPage * PAGE_SIZE
  );

  const handleSave = () => {
    const blankIdx = items.findIndex((it) => !it.question.trim() || !it.answer.trim());
    if (blankIdx !== -1) {
      setSearch('');
      setCategoryFilter('all');
      setCurrentPage(Math.floor(blankIdx / PAGE_SIZE) + 1);
      notify(
        'err',
        `پرسش شماره ${faDigits(blankIdx + 1)} باید عنوان و پاسخ داشته باشد. موارد ناقص با کادر قرمز مشخص شده‌اند.`
      );
      return;
    }

    const cleaned: FaqItemCms[] = items.map((it) => {
      const next: FaqItemCms = {
        id: it.id,
        category: normalizeFaqCategory(it.category),
        question: it.question.trim(),
        answer: it.answer.trim(),
      };
      if (it.questionEn && it.questionEn.trim()) next.questionEn = it.questionEn.trim();
      if (it.answerEn && it.answerEn.trim()) next.answerEn = it.answerEn.trim();
      if (it.links && it.links.length > 0) next.links = it.links.map((link) => ({ ...link }));
      return next;
    });

    cmsService.updateFaq({
      title: title.trim(),
      subtitle: subtitle.trim(),
      items: cleaned,
      schemaVersion: FAQ_SCHEMA_VERSION,
    });
    notify(
      'ok',
      'سوالات متداول ذخیره و منتشر شد؛ صفحه اصلی (یک پرسش از هر دسته) و صفحه /faq به‌روزرسانی شدند.'
    );
  };

  const handleReset = () => {
    if (
      !window.confirm(
        'سوالات متداول به ۳۴ پرسش پیش‌فرض بازگردانده شود؟ همه تغییرات این بخش از بین می‌رود.'
      )
    ) {
      return;
    }
    cmsService.resetFaq();
    setSearch('');
    setCategoryFilter('all');
    setCurrentPage(1);
    notify('ok', 'سوالات متداول به حالت پیش‌فرض (۳۴ پرسش در ۷ دسته‌بندی) بازگردانده شد.');
  };

  return (
    <div className="w-full space-y-6" dir="rtl">
      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 left-4 z-50 flex max-w-[92vw] items-start gap-2 rounded-2xl p-4 text-xs font-bold shadow-2xl sm:left-6 ${
            toast.type === 'err' ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-slate-950'
          }`}
        >
          {toast.type === 'err' ? (
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
          )}
          <span className="leading-6">{toast.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="space-y-5 rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900/95 via-slate-900 to-cyan-950/30 p-5 shadow-2xl sm:p-8">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-cyan-600 to-blue-500 text-white shadow-lg shadow-cyan-500/25">
              <HelpCircle className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-black text-white sm:text-lg">
                مدیریت سوالات متداول (FAQ)
              </h1>
              <p className="mt-1 text-[11px] leading-5 text-slate-400">
                افزودن، ویرایش، حذف، جابه‌جایی و انتشار پرسش‌ها؛ صفحه اصلی یک پرسش از هر دسته و
                صفحه /faq همه پرسش‌ها را نمایش می‌دهد.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate?.('faq')}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2 text-xs font-bold text-slate-300 transition hover:bg-slate-800 hover:text-white"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>مشاهده /faq</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-slate-900 px-3.5 py-2 text-xs font-bold text-amber-300 transition hover:bg-slate-800"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>بازگردانی پیش‌فرض</span>
            </button>
            <button
              type="button"
              onClick={addItem}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-600/20 px-3.5 py-2 text-xs font-bold text-emerald-300 transition hover:bg-emerald-600/30"
            >
              <Plus className="h-4 w-4" />
              <span>افزودن پرسش</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!dirty}
              className={`flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-bold transition ${
                dirty
                  ? 'cursor-pointer bg-blue-600 text-white shadow-lg shadow-blue-600/25 hover:bg-blue-500'
                  : 'cursor-not-allowed bg-slate-800 text-slate-500'
              }`}
            >
              <Save className="h-4 w-4" />
              <span>ذخیره و انتشار</span>
            </button>
          </div>
        </div>

        {dirty && (
          <div className="flex items-start gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-3 py-2 text-[11px] font-bold leading-6 text-amber-300">
            <AlertTriangle className="mt-1 h-3.5 w-3.5 shrink-0" />
            <span>
              تغییرات ذخیره‌نشده وجود دارد. برای انتشار در صفحه اصلی و /faq روی «ذخیره و انتشار»
              بزنید.
            </span>
          </div>
        )}

        {/* Page title / subtitle */}
        <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400">
              عنوان سربرگ صفحه سوالات متداول (فارسی)
            </label>
            <input
              type="text"
              value={title}
              onChange={(e) => {
                setTitle(e.target.value);
                setDirty(true);
              }}
              placeholder="سوالات متداول آکادمی تیجکس"
              className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-2.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400">زیرعنوان صفحه</label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => {
                setSubtitle(e.target.value);
                setDirty(true);
              }}
              placeholder="پاسخ‌های شفاف و رسمی درباره ..."
              className="w-full rounded-xl border border-white/10 bg-slate-950 px-4 py-2.5 text-xs text-white focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        {/* Summary stats */}
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 sm:gap-3">
          <div className="rounded-2xl border border-white/[0.07] bg-slate-950/60 px-3.5 py-3">
            <div className="text-[10px] font-bold text-slate-500">کل پرسش‌ها</div>
            <div className="mt-1 font-mono text-lg font-black text-white">
              {faDigits(items.length)}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-slate-950/60 px-3.5 py-3">
            <div className="text-[10px] font-bold text-slate-500">دسته‌بندی‌ها</div>
            <div className="mt-1 font-mono text-lg font-black text-cyan-300">
              {faDigits(HOME_FAQ_CATEGORIES.length)}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-slate-950/60 px-3.5 py-3">
            <div className="text-[10px] font-bold text-slate-500">نمایش در صفحه اصلی</div>
            <div className="mt-1 font-mono text-lg font-black text-emerald-300">
              {faDigits(featuredCount)}
            </div>
          </div>
          <div className="rounded-2xl border border-white/[0.07] bg-slate-950/60 px-3.5 py-3">
            <div className="text-[10px] font-bold text-slate-500">وضعیت انتشار</div>
            <div
              className={`mt-1.5 text-xs font-black ${
                dirty ? 'text-amber-300' : 'text-emerald-300'
              }`}
            >
              {dirty ? 'تغییرات ذخیره‌نشده' : 'منتشرشده'}
            </div>
          </div>
        </div>
      </div>

      {/* Guidance + search + category filter */}
      <div className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/70 p-4 sm:p-5">
        <div className="flex items-start gap-2 rounded-2xl border border-cyan-500/20 bg-cyan-500/[0.06] px-3.5 py-2.5 text-[11px] leading-6 text-cyan-100/85">
          <Home className="mt-1 h-3.5 w-3.5 shrink-0 text-cyan-300" />
          <span>
            در صفحه اصلی از هر دسته فقط <strong className="text-white">نخستین پرسش</strong> نمایش
            داده می‌شود (حداکثر ۷ پرسش). همه پرسش‌ها در صفحه{' '}
            <button
              type="button"
              onClick={() => onNavigate?.('faq')}
              className="cursor-pointer font-bold text-cyan-300 hover:underline"
            >
              /faq
            </button>{' '}
            دیده می‌شوند. برای تغییر پرسش نمایشی هر دسته، ترتیب آن را با فلش‌ها به بالای همان دسته
            منتقل کنید.
          </span>
        </div>

        <div className="relative">
          <input
            type="text"
            inputMode="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در سوالات و پاسخ‌ها (فارسی یا انگلیسی)..."
            aria-label="جستجو در سوالات متداول"
            className="w-full rounded-xl border border-white/10 bg-slate-950 py-2.5 pe-4 ps-11 text-xs text-white placeholder-slate-500 focus:border-cyan-500 focus:outline-none"
          />
          <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
        </div>

        <div
          role="group"
          aria-label="فیلتر دسته‌بندی سوالات"
          className="flex flex-wrap gap-2"
        >
          <button
            type="button"
            aria-pressed={categoryFilter === 'all'}
            onClick={() => setCategoryFilter('all')}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
              categoryFilter === 'all'
                ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-100'
                : 'border-white/10 bg-slate-950/60 text-slate-300 hover:border-cyan-400/30 hover:text-white'
            }`}
          >
            <span>همه</span>
            <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
              {faDigits(items.length)}
            </span>
          </button>
          {HOME_FAQ_CATEGORIES.map((category) => {
            const active = categoryFilter === category.id;
            return (
              <button
                key={category.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategoryFilter(category.id)}
                className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-bold transition ${
                  active
                    ? 'border-cyan-400/40 bg-cyan-500/15 text-cyan-100'
                    : 'border-white/10 bg-slate-950/60 text-slate-300 hover:border-cyan-400/30 hover:text-white'
                }`}
              >
                <span>{category.label.fa}</span>
                <span className="rounded-full bg-white/10 px-1.5 py-0.5 font-mono text-[10px]">
                  {faDigits(categoryCounts[category.id])}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Items list */}
      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="space-y-2 rounded-3xl border border-white/10 bg-slate-900/60 p-10 text-center">
            <HelpCircle className="mx-auto h-7 w-7 text-slate-500" />
            <div className="text-sm font-bold text-white">هنوز پرسشی ثبت نشده است</div>
            <p className="text-xs leading-6 text-slate-400">
              برای شروع روی «افزودن پرسش» کلیک کنید یا با «بازگردانی پیش‌فرض» ۳۴ پرسش آماده را
              بازیابی کنید.
            </p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="space-y-2 rounded-3xl border border-white/10 bg-slate-900/60 p-10 text-center">
            <Search className="mx-auto h-7 w-7 text-slate-500" />
            <div className="text-sm font-bold text-white">پرسشی با این مشخصات یافت نشد</div>
            <p className="text-xs text-slate-400">عبارت جستجو یا دسته‌بندی انتخابی را تغییر دهید.</p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('all');
              }}
              className="mt-1 inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-[11px] font-bold text-slate-200 transition hover:border-cyan-400/35 hover:text-white"
            >
              پاک کردن فیلترها
            </button>
          </div>
        ) : (
          paginatedFiltered.map(({ item, index }) => {
            const categoryId = normalizeFaqCategory(item.category);
            const isFeatured = featuredIdByCategory[categoryId] === item.id;
            const hasBlankField = !item.question.trim() || !item.answer.trim();
            const hasEnglish = Boolean(
              (item.questionEn && item.questionEn.trim()) || (item.answerEn && item.answerEn.trim())
            );

            return (
              <div
                key={item.id}
                className={`space-y-3 rounded-2xl border p-4 shadow-lg sm:p-5 ${
                  hasBlankField
                    ? 'border-rose-500/40 bg-rose-950/20'
                    : 'border-white/10 bg-slate-900/80'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex h-7 min-w-7 items-center justify-center rounded-lg bg-cyan-500/15 px-1.5 font-mono text-[11px] font-black text-cyan-300">
                      {faDigits(index + 1)}
                    </span>
                    <select
                      value={categoryId}
                      aria-label="دسته‌بندی پرسش"
                      onChange={(e) => updateItem(index, { category: e.target.value })}
                      className="cursor-pointer rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-[11px] font-semibold text-slate-300 focus:border-cyan-500 focus:outline-none"
                    >
                      {HOME_FAQ_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.label.fa}
                        </option>
                      ))}
                    </select>
                    {isFeatured && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold text-emerald-300">
                        <Home className="h-3 w-3" />
                        نمایش در صفحه اصلی
                      </span>
                    )}
                    {hasBlankField && (
                      <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-300">
                        <AlertTriangle className="h-3 w-3" />
                        ناقص
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveItem(index, -1)}
                      disabled={index === 0}
                      title="انتقال به بالا"
                      aria-label="انتقال پرسش به بالا"
                      className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ChevronUp className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(index, 1)}
                      disabled={index === items.length - 1}
                      title="انتقال به پایین"
                      aria-label="انتقال پرسش به پایین"
                      className="cursor-pointer rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
                    >
                      <ChevronDown className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(index)}
                      title="حذف پرسش"
                      aria-label="حذف پرسش"
                      className="cursor-pointer rounded-lg p-1.5 text-rose-400 transition hover:bg-rose-500/15 hover:text-rose-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={item.question}
                  onChange={(e) => updateItem(index, { question: e.target.value })}
                  placeholder="عنوان پرسش را وارد کنید (فارسی)"
                  aria-label="عنوان پرسش"
                  className={`w-full rounded-xl border bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-white focus:outline-none ${
                    item.question.trim()
                      ? 'border-white/10 focus:border-cyan-500'
                      : 'border-rose-500/40 focus:border-rose-400'
                  }`}
                />
                <textarea
                  rows={3}
                  value={item.answer}
                  onChange={(e) => updateItem(index, { answer: e.target.value })}
                  placeholder="پاسخ کامل این پرسش را وارد کنید (فارسی)"
                  aria-label="پاسخ پرسش"
                  className={`w-full rounded-xl border bg-slate-950 px-3.5 py-2.5 text-xs leading-6 text-slate-200 focus:outline-none ${
                    item.answer.trim()
                      ? 'border-white/10 focus:border-cyan-500'
                      : 'border-rose-500/40 focus:border-rose-400'
                  }`}
                />

                <details className="rounded-xl border border-white/[0.07] bg-slate-950/60 px-3.5 py-2.5">
                  <summary className="cursor-pointer select-none text-[11px] font-bold text-slate-400 transition hover:text-slate-200">
                    نسخه انگلیسی (اختیاری) —{' '}
                    {hasEnglish ? 'تکمیل‌شده' : 'خالی؛ در حالت انگلیسی متن فارسی نمایش داده می‌شود'}
                  </summary>
                  <div className="mt-3 space-y-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={item.questionEn || ''}
                      onChange={(e) => updateItem(index, { questionEn: e.target.value })}
                      placeholder="English question (optional)"
                      aria-label="English question"
                      className="w-full rounded-xl border border-white/10 bg-slate-950 px-3.5 py-2.5 text-xs font-bold text-white placeholder-slate-600 focus:border-cyan-500 focus:outline-none"
                    />
                    <textarea
                      rows={2}
                      dir="ltr"
                      value={item.answerEn || ''}
                      onChange={(e) => updateItem(index, { answerEn: e.target.value })}
                      placeholder="English answer (optional)"
                      aria-label="English answer"
                      className="w-full rounded-xl border border-white/10 bg-slate-950 px-3.5 py-2.5 text-xs leading-6 text-slate-200 placeholder-slate-600 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </details>
              </div>
            );
          })
        )}
      </div>

      {/* Pagination Bar */}
      {filtered.length > 0 && (
        <div className="flex flex-col items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/60 p-4 text-xs text-slate-400 sm:flex-row">
          <div>
            نمایش {faDigits((safeCurrentPage - 1) * PAGE_SIZE + 1)} تا{' '}
            {faDigits(Math.min(safeCurrentPage * PAGE_SIZE, filtered.length))} از{' '}
            {faDigits(filtered.length)} پرسش
          </div>
          <div className="flex flex-wrap items-center justify-center gap-1.5">
            <button
              type="button"
              disabled={safeCurrentPage <= 1}
              onClick={() => setCurrentPage((p) => Math.max(1, Math.min(p, totalPages) - 1))}
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronRight className="h-3.5 w-3.5" />
              <span>قبلی</span>
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
              <button
                key={pageNum}
                type="button"
                onClick={() => setCurrentPage(pageNum)}
                aria-current={pageNum === safeCurrentPage ? 'page' : undefined}
                className={`h-8 w-8 cursor-pointer rounded-lg font-mono text-xs font-bold transition ${
                  pageNum === safeCurrentPage
                    ? 'bg-blue-600 text-white'
                    : 'border border-white/10 bg-slate-950 text-slate-400 hover:text-white'
                }`}
              >
                {faDigits(pageNum)}
              </button>
            ))}
            <button
              type="button"
              disabled={safeCurrentPage >= totalPages}
              onClick={() => setCurrentPage((p) => Math.min(totalPages, Math.min(p, totalPages) + 1))}
              className="flex cursor-pointer items-center gap-1 rounded-lg border border-white/10 bg-slate-950 px-2.5 py-1.5 text-slate-300 hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span>بعدی</span>
              <ChevronLeft className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Footer info */}
      <div className="flex items-start gap-2 rounded-2xl border border-white/10 bg-slate-900/50 p-4 text-[11px] leading-6 text-slate-400">
        <MessageSquare className="mt-1 h-3.5 w-3.5 shrink-0 text-cyan-400" />
        <span>
          مجموع پرسش‌ها: <strong className="text-white">{faDigits(items.length)}</strong> — این
          پرسش‌ها به‌صورت زنده در صفحه اصلی (یک پرسش از هر دسته) و صفحه عمومی
          <button
            type="button"
            onClick={() => onNavigate?.('faq')}
            className="mx-1 cursor-pointer font-bold text-cyan-400 hover:underline"
          >
            /faq
          </button>
          نمایش داده می‌شوند.
        </span>
      </div>
    </div>
  );
};

export default AdminFaqPage;
