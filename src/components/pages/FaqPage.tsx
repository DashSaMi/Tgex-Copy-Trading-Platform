import React, { useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { PageId } from '../../types';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  BookOpen,
  ChevronDown,
  ExternalLink,
  HelpCircle,
  Layers,
  ListChecks,
  MessageCircle,
  Search,
  ShieldCheck,
  X
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import { useCmsContent } from '../../services/cmsService';
import {
  HOME_FAQ_CATEGORIES,
  normalizeFaqCategory,
  type HomeFaqCategoryId
} from '../../data/mainPageFaq';
import { SectionIntro } from './home/SectionIntro';

interface FaqPageProps {
  onNavigate: (page: PageId) => void;
}

type FaqFilter = HomeFaqCategoryId | 'all';

const faDigits = (value: string | number, isFa: boolean): string =>
  isFa ? String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]) : String(value);

const pageHref = (page: string): string => (page === 'home' || !page ? '/' : `/${page}`);

export const FaqPage: React.FC<FaqPageProps> = ({ onNavigate }) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';
  const ArrowIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;
  const cms = useCmsContent();

  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set(['faq-01']));
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<FaqFilter>('all');

  const allItems = cms.faq.items;

  // Localized view of the admin-managed FAQ catalog (English falls back to Persian).
  const items = useMemo(
    () =>
      allItems.map((item, index) => ({
        ...item,
        number: index + 1,
        categoryId: normalizeFaqCategory(item.category),
        displayQuestion: isFa ? item.question : item.questionEn || item.question,
        displayAnswer: isFa ? item.answer : item.answerEn || item.answer,
      })),
    [allItems, isFa]
  );

  const counts = useMemo(() => {
    const map: Record<HomeFaqCategoryId, number> = {
      general: 0,
      account: 0,
      trading: 0,
      academy: 0,
      web3ai: 0,
      affiliate: 0,
      security: 0,
    };
    for (const item of items) map[item.categoryId] += 1;
    return map;
  }, [items]);

  const query = search.trim().toLowerCase();

  const filteredItems = useMemo(
    () =>
      items.filter((item) => {
        if (category !== 'all' && item.categoryId !== category) return false;
        if (!query) return true;
        return (
          item.displayQuestion.toLowerCase().includes(query) ||
          item.displayAnswer.toLowerCase().includes(query) ||
          item.question.toLowerCase().includes(query) ||
          item.answer.toLowerCase().includes(query)
        );
      }),
    [items, category, query]
  );

  const visibleGroups = useMemo(
    () =>
      HOME_FAQ_CATEGORIES.filter((cat) => category === 'all' || cat.id === category)
        .map((cat) => ({
          category: cat,
          items: filteredItems.filter((item) => item.categoryId === cat.id),
        }))
        .filter((group) => group.items.length > 0),
    [filteredItems, category]
  );

  const visibleIds = useMemo(() => filteredItems.map((item) => item.id), [filteredItems]);
  const allVisibleOpen = visibleIds.length > 0 && visibleIds.every((id) => openIds.has(id));

  const toggle = (id: string) => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleAllVisible = () => {
    setOpenIds((prev) => {
      const next = new Set(prev);
      if (allVisibleOpen) visibleIds.forEach((id) => next.delete(id));
      else visibleIds.forEach((id) => next.add(id));
      return next;
    });
  };

  const quickLinks: Array<{
    page: PageId;
    label: string;
    icon: typeof Layers;
    iconClass: string;
  }> = [
    {
      page: 'levels',
      label: isFa ? '۲۰ سطح شبکه (۱۴٪)' : '20 Network Levels (14%)',
      icon: Layers,
      iconClass: 'text-cyan-400',
    },
    {
      page: 'ranks',
      label: isFa ? '۹ رتبه و استخر رهبری' : '9 Ranks & Leadership Pool',
      icon: Award,
      iconClass: 'text-amber-400',
    },
    {
      page: 'education',
      label: isFa ? 'کتابخانه آموزش‌ها (ویدیو و PDF)' : 'Education Library (Videos & PDFs)',
      icon: BookOpen,
      iconClass: 'text-violet-400',
    },
    {
      page: 'contact',
      label: isFa ? 'ارتباط با ما و پشتیبانی' : 'Contact & Support',
      icon: MessageCircle,
      iconClass: 'text-emerald-400',
    },
  ];

  return (
    <div
      className="mx-auto max-w-6xl space-y-8 px-4 py-8 text-slate-200 sm:space-y-10 sm:px-6 sm:py-10 lg:px-8"
      dir={dir}
    >
      {/* SECTION 1: KNOWLEDGE DESK HERO & LIVE SEARCH */}
      <SectionIntro className="space-y-6 rounded-3xl border border-white/10 bg-gradient-to-br from-slate-900/90 via-[#070B14] to-slate-950 p-6 text-center shadow-2xl sm:p-10 lg:p-12">
        <div className="flex items-center justify-center gap-2 font-mono text-[11px] font-bold text-cyan-400 sm:text-xs">
          <HelpCircle className="h-4 w-4" />
          <span>KNOWLEDGE BASE &amp; OFFICIAL FAQ</span>
        </div>

        <h1 className="text-balance text-[1.65rem] font-black leading-[1.45] tracking-tight text-white sm:text-4xl sm:leading-[1.35] lg:text-5xl">
          {isFa ? cms?.faq?.title || 'مرکز پاسخ به پرسش‌های متداول' : 'Frequently Asked Questions'}
        </h1>

        <p className="mx-auto max-w-2xl text-[13px] leading-7 text-slate-400 sm:text-base sm:leading-relaxed">
          {isFa
            ? cms?.faq?.subtitle ||
              'پاسخ‌های شفاف و رسمی درباره آموزش، کپی تریدینگ، ساختار ۲۰ سطحی، امنیت دارایی و چشم‌انداز اکوسیستم.'
            : 'Clear, official answers about education, copy trading, the 20-layer structure, non-custodial security and the ecosystem roadmap.'}
        </p>

        <div className="relative mx-auto max-w-2xl pt-2">
          <input
            type="text"
            inputMode="search"
            placeholder={
              isFa ? 'جستجو در متن سوالات و پاسخ‌ها...' : 'Search questions and answers...'
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={isFa ? 'جستجو در سوالات متداول' : 'Search frequently asked questions'}
            className="w-full rounded-2xl border border-white/15 bg-slate-950 py-3.5 pe-10 ps-11 text-sm text-white placeholder-slate-500 shadow-lg transition focus:border-cyan-500 focus:outline-none"
          />
          <Search className="pointer-events-none absolute start-4 top-1/2 mt-1 h-4 w-4 -translate-y-1/2 text-slate-500" />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label={isFa ? 'پاک کردن جستجو' : 'Clear search'}
              className="absolute end-3 top-1/2 mt-1 -translate-y-1/2 rounded-lg p-1.5 text-slate-400 transition hover:bg-white/5 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Category filter tabs */}
        <div
          role="group"
          aria-label={isFa ? 'دسته‌بندی سوالات متداول' : 'FAQ categories'}
          className="flex flex-wrap items-center justify-center gap-2 pt-1 max-sm:-mx-1 max-sm:flex-nowrap max-sm:justify-start max-sm:overflow-x-auto max-sm:px-1 max-sm:pb-1 max-sm:[scrollbar-width:none] max-sm:[&::-webkit-scrollbar]:hidden"
        >
          <button
            type="button"
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
            className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-[11px] font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 sm:text-xs ${
              category === 'all'
                ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25'
                : 'border border-white/10 bg-slate-900/80 text-slate-300 hover:text-white'
            }`}
          >
            <span>{isFa ? 'همه پرسش‌ها' : 'All Questions'}</span>
            <span
              className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                category === 'all' ? 'bg-white/20 text-white' : 'bg-white/[0.06] text-slate-400'
              }`}
            >
              {faDigits(items.length, isFa)}
            </span>
          </button>

          {HOME_FAQ_CATEGORIES.map((cat) => {
            const active = category === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                aria-pressed={active}
                onClick={() => setCategory(cat.id)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-2 rounded-xl px-3.5 py-2 text-[11px] font-bold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 sm:text-xs ${
                  active
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25'
                    : 'border border-white/10 bg-slate-900/80 text-slate-300 hover:text-white'
                }`}
              >
                <span>{cat.label[language]}</span>
                <span
                  className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] ${
                    active ? 'bg-white/20 text-white' : 'bg-white/[0.06] text-slate-400'
                  }`}
                >
                  {faDigits(counts[cat.id], isFa)}
                </span>
              </button>
            );
          })}
        </div>
      </SectionIntro>

      {/* SECTION 2: 2-COLUMN SPLIT — SIDEBAR QUICK LINKS + INDEPENDENT ACCORDION */}
      <section className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12 lg:gap-8">
        {/* Quick Navigation Desk (below the list on mobile) */}
        <motion.aside
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.2 }}
          transition={{ duration: 0.5, ease: 'easeOut' }}
          className="order-2 space-y-4 lg:sticky lg:top-24 lg:order-1 lg:col-span-4"
        >
          <div className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/70 p-5 sm:p-6">
            <div className="flex items-center gap-2 font-mono text-xs font-bold text-cyan-400">
              <ShieldCheck className="h-4 w-4" />
              <span>{isFa ? 'دسترسی سریع مستندات' : 'PLATFORM DOCUMENTATION'}</span>
            </div>
            <p className="text-xs leading-6 text-slate-400">
              {isFa
                ? 'برای مشاهده جداول کامل درصدها، شروط رتبه‌بندی و کتابخانه آموزش‌ها می‌توانید مستقیماً صفحات مرجع را باز کنید.'
                : 'Jump directly to the reference pages for commission percentages, rank criteria and the education library.'}
            </p>
            <div className="space-y-2 pt-1">
              {quickLinks.map((link) => {
                const Icon = link.icon;
                return (
                  <a
                    key={link.page}
                    href={pageHref(link.page)}
                    onClick={(event) => {
                      event.preventDefault();
                      onNavigate(link.page);
                    }}
                    className="flex w-full items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-950 p-3 text-xs font-bold text-white transition hover:border-cyan-400/25 hover:bg-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <Icon className={`h-4 w-4 shrink-0 ${link.iconClass}`} />
                      <span>{link.label}</span>
                    </span>
                    <ArrowIcon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  </a>
                );
              })}
            </div>
          </div>

          <div className="rounded-3xl border border-white/[0.07] bg-white/[0.02] p-4 text-center text-[11px] leading-6 text-slate-500 sm:p-5">
            {isFa
              ? 'این پرسش‌ها از طریق پنل مدیریت (بخش سوالات متداول) قابل افزودن، ویرایش و حذف هستند.'
              : 'These questions are managed from the admin panel (FAQ section).'}
          </div>
        </motion.aside>

        {/* Accordion List */}
        <div className="order-1 space-y-5 lg:order-2 lg:col-span-8">
          {items.length > 0 && (
            <div className="flex flex-col gap-3 rounded-2xl border border-white/[0.07] bg-slate-900/60 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
              <span className="text-[11px] font-semibold text-slate-400">
                {isFa
                  ? `نمایش ${faDigits(filteredItems.length, true)} پرسش از ${faDigits(items.length, true)} پرسش`
                  : `Showing ${filteredItems.length} of ${items.length} questions`}
              </span>
              <button
                type="button"
                onClick={toggleAllVisible}
                disabled={visibleIds.length === 0}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-bold text-slate-200 transition hover:border-cyan-400/35 hover:bg-cyan-400/10 hover:text-cyan-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <ListChecks className="h-3.5 w-3.5" />
                <span>
                  {allVisibleOpen
                    ? isFa
                      ? 'بستن همه'
                      : 'Collapse all'
                    : isFa
                      ? 'باز کردن همه'
                      : 'Expand all'}
                </span>
              </button>
            </div>
          )}

          {items.length === 0 ? (
            <div className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/50 p-8 text-center sm:p-10">
              <HelpCircle className="mx-auto h-8 w-8 text-slate-500" />
              <div className="text-sm font-bold text-white">
                {isFa ? 'هنوز پرسشی منتشر نشده است' : 'No questions have been published yet'}
              </div>
              <p className="mx-auto max-w-md text-xs leading-6 text-slate-400">
                {isFa
                  ? 'پرسش‌های متداول به‌زودی از طریق پنل مدیریت اضافه می‌شوند. در این فاصله می‌توانید از طریق صفحه ارتباط با ما پیام بفرستید.'
                  : 'Frequently asked questions will be added from the admin panel soon. In the meantime, reach us through the contact page.'}
              </p>
              <button
                type="button"
                onClick={() => onNavigate('contact')}
                className="mt-2 inline-flex cursor-pointer items-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-5 py-2.5 text-xs font-bold text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110"
              >
                <MessageCircle className="h-4 w-4" />
                <span>{isFa ? 'ارتباط با ما' : 'Contact Us'}</span>
              </button>
            </div>
          ) : visibleGroups.length === 0 ? (
            <div className="space-y-3 rounded-3xl border border-white/10 bg-slate-900/50 p-8 text-center sm:p-10">
              <Search className="mx-auto h-8 w-8 text-slate-500" />
              <div className="text-sm font-bold text-white">
                {isFa ? 'پرسشی با این مشخصات یافت نشد' : 'No matching questions found'}
              </div>
              <p className="text-xs leading-6 text-slate-400">
                {isFa
                  ? 'عبارت جستجو یا دسته‌بندی انتخابی را تغییر دهید.'
                  : 'Try adjusting your search query or selected topic.'}
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearch('');
                  setCategory('all');
                }}
                className="mt-1 inline-flex cursor-pointer items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 py-2 text-xs font-bold text-slate-200 transition hover:border-cyan-400/35 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
                <span>{isFa ? 'پاک کردن فیلترها' : 'Clear filters'}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-8">
              {visibleGroups.map(({ category: cat, items: groupItems }) => (
                <div key={cat.id}>
                  <div className="mb-3 flex items-center gap-3">
                    <h2 className="text-sm font-black text-white sm:text-[15px]">
                      {cat.label[language]}
                    </h2>
                    <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] font-bold text-slate-400">
                      {faDigits(groupItems.length, isFa)}
                    </span>
                    <span
                      aria-hidden="true"
                      className="h-px flex-1 bg-gradient-to-r from-white/10 via-white/5 to-transparent"
                    />
                  </div>

                  <div className="space-y-2.5">
                    {groupItems.map((faq) => {
                      const isOpen = openIds.has(faq.id);
                      const answerId = `faq-panel-${faq.id}`;
                      const triggerId = `faq-trigger-${faq.id}`;

                      return (
                        <div
                          key={faq.id}
                          className={`overflow-hidden rounded-2xl border transition-colors duration-200 ${
                            isOpen
                              ? 'border-cyan-400/25 bg-cyan-400/[0.045]'
                              : 'border-white/[0.07] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.03]'
                          }`}
                        >
                          <button
                            type="button"
                            id={triggerId}
                            aria-expanded={isOpen}
                            aria-controls={answerId}
                            onClick={() => toggle(faq.id)}
                            className="flex w-full cursor-pointer items-start gap-3 px-4 py-4 text-start focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300/60 sm:items-center sm:gap-4 sm:px-5"
                          >
                            <span
                              aria-hidden="true"
                              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border font-mono text-[11px] font-black transition-colors sm:mt-0 ${
                                isOpen
                                  ? 'border-cyan-400/30 bg-cyan-400/15 text-cyan-200'
                                  : 'border-white/[0.08] bg-white/[0.03] text-slate-400'
                              }`}
                            >
                              {faDigits(String(faq.number).padStart(2, '0'), isFa)}
                            </span>
                            <h3 className="min-w-0 flex-1 text-[13px] font-bold leading-7 text-slate-100 sm:text-sm">
                              {faq.displayQuestion}
                            </h3>
                            <span
                              aria-hidden="true"
                              className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-all duration-300 sm:mt-0 ${
                                isOpen
                                  ? 'rotate-180 border-cyan-400/30 bg-cyan-400/10 text-cyan-200'
                                  : 'border-white/[0.08] bg-white/[0.03] text-slate-400'
                              }`}
                            >
                              <ChevronDown className="h-4 w-4" />
                            </span>
                          </button>

                          <AnimatePresence initial={false}>
                            {isOpen && (
                              <motion.div
                                key="content"
                                id={answerId}
                                role="region"
                                aria-labelledby={triggerId}
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: 'auto', opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.22, ease: 'easeOut' }}
                                className="overflow-hidden"
                              >
                                <div className="border-t border-white/[0.06] px-4 pb-5 pt-4 sm:px-5 sm:ps-[4.25rem]">
                                  <p className="whitespace-pre-line text-xs leading-7 text-slate-300/90 sm:text-[13px]">
                                    {faq.displayAnswer}
                                  </p>

                                  {faq.links && faq.links.length > 0 && (
                                    <div className="mt-4 flex flex-wrap gap-2">
                                      {faq.links.map((link, linkIndex) => {
                                        const label = isFa ? link.label : link.labelEn || link.label;
                                        if (link.href) {
                                          return (
                                            <a
                                              key={`${faq.id}-${linkIndex}-${label}`}
                                              href={link.href}
                                              className="inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 py-1.5 text-[11px] font-bold text-cyan-200 transition hover:border-cyan-400/35 hover:bg-cyan-400/10"
                                            >
                                              <ExternalLink className="h-3 w-3" />
                                              {label}
                                            </a>
                                          );
                                        }
                                        if (!link.page) return null;
                                        return (
                                          <a
                                            key={`${faq.id}-${linkIndex}-${label}`}
                                            href={pageHref(link.page)}
                                            onClick={(event) => {
                                              event.preventDefault();
                                              onNavigate(link.page as PageId);
                                            }}
                                            className="inline-flex items-center gap-1.5 rounded-xl border border-cyan-400/20 bg-cyan-400/[0.07] px-3 py-1.5 text-[11px] font-bold text-cyan-200 transition hover:border-cyan-400/40 hover:bg-cyan-400/[0.13]"
                                          >
                                            <span>{label}</span>
                                            <ArrowIcon className="h-3 w-3" />
                                          </a>
                                        );
                                      })}
                                    </div>
                                  )}
                                </div>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* SECTION 3: DIRECT SUPPORT DESK BANNER */}
      <motion.section
        initial={{ opacity: 0, y: 20 }}
        whileInView={{ opacity: 1, y: 0 }}
        viewport={{ once: true, amount: 0.2 }}
        transition={{ duration: 0.5, ease: 'easeOut' }}
        className="flex flex-col items-center justify-between gap-6 rounded-3xl border border-white/10 bg-gradient-to-r from-slate-900 via-[#081020] to-slate-900 p-6 sm:flex-row sm:p-9"
      >
        <div className="space-y-1.5 text-center sm:text-start">
          <h3 className="text-lg font-black text-white">
            {isFa ? 'پاسخ سوال خود را پیدا نکردید؟' : "Couldn't find the answer you need?"}
          </h3>
          <p className="text-xs leading-6 text-slate-400 sm:text-sm">
            {isFa
              ? 'تیم پشتیبانی آکادمی تیجکس از طریق تیکت پشتیبانی (پس از ورود به حساب) و ایمیل info@tgex.online پاسخگوی شماست.'
              : 'Our support team is available through support tickets (after signing in) and at info@tgex.online.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('contact')}
          className="inline-flex w-full shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 px-6 py-3 text-xs font-bold text-white shadow-lg shadow-blue-600/25 transition hover:from-blue-500 hover:to-cyan-400 sm:w-auto sm:text-sm"
        >
          <MessageCircle className="h-4 w-4" />
          <span>{isFa ? 'ارتباط با ما' : 'Contact Us'}</span>
        </button>
      </motion.section>
    </div>
  );
};
