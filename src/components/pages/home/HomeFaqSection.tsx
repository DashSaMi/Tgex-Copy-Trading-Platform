import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  ArrowRight,
  ChevronDown,
  CircleQuestionMark,
  ExternalLink,
  ListChecks,
} from 'lucide-react';
import { PageId } from '../../../types';
import { useLanguage } from '../../../context/LanguageContext';
import { useCmsContent, type FaqItemCms } from '../../../services/cmsService';
import {
  HOME_FAQ_CATEGORIES,
  normalizeFaqCategory,
  type HomeFaqCategory,
} from '../../../data/mainPageFaq';
import { HomeSectionHeading, cx } from './HomeSectionHeading';
import { SectionIntro } from './SectionIntro';

interface HomeFaqSectionProps {
  onNavigate: (page: PageId) => void;
}

const faDigits = (value: string | number, isFa: boolean): string =>
  isFa ? String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]) : String(value);

const pageHref = (page: string): string => (page === 'home' || !page ? '/' : `/${page}`);

interface FeaturedFaq {
  category: HomeFaqCategory;
  item: FaqItemCms;
}

/**
 * Homepage FAQ section: shows exactly ONE question per category (the first
 * question of each category in the admin-managed catalog) and links to the
 * full /faq page for all questions. Each question toggles independently.
 */
export const HomeFaqSection: React.FC<HomeFaqSectionProps> = ({ onNavigate }) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';
  const ArrowIcon = dir === 'rtl' ? ArrowLeft : ArrowRight;
  const cms = useCmsContent();

  const allItems = cms.faq.items;

  // One featured question per category: the first item of each category in
  // the admin-ordered list. Admins can reorder items to change the selection.
  const featured = useMemo<FeaturedFaq[]>(() => {
    const result: FeaturedFaq[] = [];
    for (const category of HOME_FAQ_CATEGORIES) {
      const item = allItems.find(
        (candidate) => normalizeFaqCategory(candidate.category) === category.id
      );
      if (item) result.push({ category, item });
    }
    return result;
  }, [allItems]);

  const [openIds, setOpenIds] = useState<Set<string>>(
    () => new Set(featured.length > 0 ? [featured[0].item.id] : [])
  );

  const totalCount = allItems.length;

  const toggleItem = (id: string) => {
    setOpenIds((previous) => {
      const next = new Set(previous);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  return (
    <section
      id="faq"
      className="relative scroll-mt-24 overflow-hidden border-t border-white/[0.05] bg-[#04060C] py-16 sm:py-24"
    >
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-0">
        <div className="absolute left-1/2 top-0 h-[380px] w-[760px] max-w-full -translate-x-1/2 rounded-full bg-blue-600/10 blur-[130px]" />
        <div className="absolute bottom-10 -end-24 h-[320px] w-[320px] rounded-full bg-violet-600/10 blur-[110px]" />
        <div className="absolute bottom-24 -start-24 h-[280px] w-[280px] rounded-full bg-cyan-500/10 blur-[110px]" />
      </div>

      <div className="relative mx-auto max-w-5xl px-4 sm:px-6 lg:px-8">
        <SectionIntro>
          <HomeSectionHeading
            align="center"
            eyebrow={isFa ? 'پرسش‌های پرتکرار' : 'Frequently Asked Questions'}
            icon={CircleQuestionMark}
            accent="cyan"
            title={isFa ? 'سوالات متداول' : 'Frequently Asked Questions'}
            description={
              isFa
                ? `پاسخ کوتاه به پرسش‌های پرتکرار؛ یک پرسش منتخب از هر دسته. برای مطالعه همه ${faDigits(totalCount, true)} پرسش به صفحه سوالات متداول بروید.`
                : `Short answers to common questions — one featured question per category. Visit the FAQ page to read all ${totalCount} questions.`
            }
          />

          {featured.length === 0 ? (
            <div className="mt-8 rounded-3xl border border-white/[0.07] bg-white/[0.025] p-8 text-center">
              <CircleQuestionMark className="mx-auto h-8 w-8 text-slate-500" />
              <p className="mt-3 text-sm font-bold text-white">
                {isFa ? 'هنوز پرسشی برای نمایش وجود ندارد.' : 'No questions to display yet.'}
              </p>
              <p className="mt-1.5 text-xs leading-6 text-slate-400">
                {isFa
                  ? 'پرسش‌های متداول به‌زودی در این بخش منتشر می‌شود.'
                  : 'Frequently asked questions will appear here soon.'}
              </p>
            </div>
          ) : (
            <>
              <div className="mt-8 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.06] bg-white/[0.025] px-4 py-3">
                <span className="inline-flex items-center gap-2 text-[11px] font-semibold text-slate-400">
                  <ListChecks className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                  {isFa
                    ? `${faDigits(featured.length, true)} پرسش منتخب؛ یک پرسش از هر دسته`
                    : `${featured.length} featured questions — one per category`}
                </span>
                <span className="text-[10.5px] font-semibold text-slate-500">
                  {isFa
                    ? `${faDigits(totalCount, true)} پرسش در صفحه سوالات متداول`
                    : `${totalCount} questions on the FAQ page`}
                </span>
              </div>

              <div className="mt-5 space-y-3">
                {featured.map(({ category, item }, index) => {
                  const isOpen = openIds.has(item.id);
                  const answerId = `faq-panel-${item.id}`;
                  const triggerId = `faq-trigger-${item.id}`;
                  const question = isFa ? item.question : item.questionEn || item.question;
                  const answer = isFa ? item.answer : item.answerEn || item.answer;

                  return (
                    <div
                      key={item.id}
                      className={cx(
                        'overflow-hidden rounded-2xl border transition-colors duration-200',
                        isOpen
                          ? 'border-cyan-400/25 bg-cyan-400/[0.045]'
                          : 'border-white/[0.07] bg-white/[0.02] hover:border-white/15 hover:bg-white/[0.03]'
                      )}
                    >
                      <button
                        type="button"
                        id={triggerId}
                        aria-expanded={isOpen}
                        aria-controls={answerId}
                        onClick={() => toggleItem(item.id)}
                        className="flex w-full cursor-pointer items-start gap-3 px-4 py-4 text-start focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-cyan-300/60 sm:items-center sm:gap-4 sm:px-5"
                      >
                        <span
                          aria-hidden="true"
                          className={cx(
                            'mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border font-mono text-[11px] font-black transition-colors sm:mt-0',
                            isOpen
                              ? 'border-cyan-400/30 bg-cyan-400/15 text-cyan-200'
                              : 'border-white/[0.08] bg-white/[0.03] text-slate-400'
                          )}
                        >
                          {faDigits(String(index + 1).padStart(2, '0'), isFa)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[10.5px] font-bold text-cyan-300/85">
                            {category.label[language]}
                          </span>
                          <span className="mt-1 block text-[13px] font-bold leading-7 text-slate-100 sm:text-sm">
                            {question}
                          </span>
                        </span>
                        <span
                          aria-hidden="true"
                          className={cx(
                            'mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition-all duration-300 sm:mt-0',
                            isOpen
                              ? 'rotate-180 border-cyan-400/30 bg-cyan-400/10 text-cyan-200'
                              : 'border-white/[0.08] bg-white/[0.03] text-slate-400'
                          )}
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
                              <p className="text-xs leading-7 text-slate-300/90 sm:text-[13px]">
                                {answer}
                              </p>

                              {item.links && item.links.length > 0 && (
                                <div className="mt-4 flex flex-wrap gap-2">
                                  {item.links.map((link, linkIndex) => {
                                    const label = isFa ? link.label : link.labelEn || link.label;
                                    if (link.href) {
                                      return (
                                        <a
                                          key={`${item.id}-${linkIndex}-${label}`}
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
                                        key={`${item.id}-${linkIndex}-${label}`}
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

              <div className="mt-8 flex flex-col items-center gap-3 text-center">
                <a
                  href="/faq"
                  onClick={(event) => {
                    event.preventDefault();
                    onNavigate('faq');
                  }}
                  className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-500 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-300 hover:brightness-110 hover:shadow-cyan-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#04060C] active:scale-[0.98] sm:w-auto"
                >
                  <ListChecks className="h-4 w-4" />
                  <span>
                    {isFa
                      ? `مشاهده همه ${faDigits(totalCount, true)} پرسش در صفحه سوالات متداول`
                      : `View all ${totalCount} questions on the FAQ page`}
                  </span>
                  <ArrowIcon className="h-4 w-4" />
                </a>
                <p className="text-[11px] leading-6 text-slate-500">
                  {isFa
                    ? 'پاسخ سوال خود را پیدا نکردید؟ از صفحه ارتباط با ما یا تیکت پشتیبانی بپرسید.'
                    : "Didn't find your answer? Reach us through the contact page or a support ticket."}
                </p>
              </div>
            </>
          )}
        </SectionIntro>
      </div>
    </section>
  );
};
