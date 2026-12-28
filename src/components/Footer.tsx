import React from 'react';
import { PageId } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { Mail, ShieldCheck } from 'lucide-react';

interface FooterProps {
  onNavigate: (page: PageId) => void;
}

type FooterLink = {
  label: string;
  page?: PageId;
  sectionId?: string;
};

type FooterColumn = {
  title: string;
  links: FooterLink[];
};

const HOME_SCROLL_STORAGE_KEY = 'tgex_home_scroll_target';
const HOME_SCROLL_EVENT = 'tgex:scroll-section';

const pageHref = (page: PageId): string => (page === 'home' ? '/' : `/${page}`);

/**
 * Global footer rendered on every public page.
 * All links are real anchors for crawlability and route through the SPA.
 * Social-media links are intentionally omitted because none are configured.
 */
export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const { language } = useLanguage();
  const isFa = language === 'fa';
  const L = (fa: string, en: string) => (isFa ? fa : en);

  const handleSectionClick = (
    event: React.MouseEvent<HTMLAnchorElement>,
    sectionId: string
  ) => {
    event.preventDefault();
    const pathname = window.location.pathname;
    const onHome = pathname === '/' || pathname === '';

    if (onHome) {
      window.dispatchEvent(new CustomEvent(HOME_SCROLL_EVENT, { detail: sectionId }));
      return;
    }

    try {
      window.sessionStorage.setItem(HOME_SCROLL_STORAGE_KEY, sectionId);
    } catch {
      // sessionStorage may be unavailable in private contexts; navigation still works.
    }
    onNavigate('home');
  };

  const columns: FooterColumn[] = [
    {
      title: L('دسترسی سریع', 'Quick Links'),
      links: [
        { label: L('صفحه اصلی', 'Home'), page: 'home' },
        { label: L('درباره آکادمی', 'About the Academy'), page: 'about' },
        { label: L('وبلاگ و اخبار', 'Blog & News'), page: 'blog' },
        { label: L('سوالات متداول', 'FAQ'), page: 'faq' },
        { label: L('پنل کاربری', 'User Dashboard'), page: 'dashboard' },
      ],
    },
    {
      title: L('محصولات و خدمات', 'Products & Services'),
      links: [
        { label: L('کپی تریدینگ غیرحضانتی', 'Non-custodial Copy Trading'), page: 'affiliate' },
        { label: L('کمیسیون ۲۰ لایه', '20-Layer Commission'), page: 'levels' },
        { label: L('رتبه‌های لیدری', 'Leadership Ranks'), page: 'ranks' },
        { label: L('همگام‌سازی کلکس در پنل', 'Callex Sync in Dashboard'), page: 'dashboard' },
        { label: L('تحلیل و اخبار بازار', 'Market Analysis & News'), page: 'blog' },
        { label: L('وب ۳ (Web3) — به‌زودی', 'Web3 — Coming Soon'), page: 'web3' },
      ],
    },
    {
      title: L('آکادمی', 'Academy'),
      links: [
        { label: L('آموزش‌ها (ویدیو و PDF)', 'Education (Videos & PDFs)'), page: 'education' },
        { label: L('مسیرهای یادگیری', 'Learning Paths'), sectionId: 'academy' },
        { label: L('درباره آکادمی', 'About the Academy'), page: 'about' },
        { label: L('وبلاگ آموزشی', 'Learning Blog'), page: 'blog' },
        { label: L('ثبت‌نام در آکادمی', 'Academy Sign-up'), page: 'signup' },
      ],
    },
    {
      title: L('هوش مصنوعی و Web3', 'AI & Web3'),
      links: [
        { label: L('هوش مصنوعی Tgex Academy', 'Tgex Academy AI'), sectionId: 'ai' },
        { label: L('اکوسیستم Web3', 'Web3 Ecosystem'), sectionId: 'web3' },
        { label: L('وضعیت خدمات (فعال / به‌زودی)', 'Service Status (Live / Soon)'), sectionId: 'services' },
        { label: L('سوالات متداول Web3 و هوش مصنوعی', 'Web3 & AI FAQ'), sectionId: 'faq' },
      ],
    },
    {
      title: L('همکاری در فروش', 'Affiliate'),
      links: [
        { label: L('فرصت همکاری و توسعه شبکه', 'Partnership & Network Growth'), sectionId: 'partnership' },
        { label: L('کمیسیون ۲۰ لایه و سطوح A تا T', '20-Layer Commission & A–T Levels'), page: 'levels' },
        { label: L('رتبه‌های لیدری', 'Leadership Ranks'), page: 'ranks' },
        { label: L('ثبت‌نام با کد معرف', 'Sign Up with Referral Code'), page: 'signup' },
      ],
    },
    {
      title: L('قوانین و پشتیبانی', 'Legal & Support'),
      links: [
        { label: L('قوانین و شرایط', 'Terms & Conditions'), page: 'terms' },
        { label: L('حریم خصوصی', 'Privacy Policy'), page: 'privacy' },
        { label: L('افشای ریسک', 'Risk Disclosure'), page: 'risk' },
        { label: L('ارتباط با ما', 'Contact Us'), page: 'contact' },
        { label: L('پشتیبانی و تیکت', 'Support & Tickets'), page: 'contact' },
        { label: L('معماری امنیتی', 'Security Architecture'), page: 'auth-architecture' },
      ],
    },
  ];

  const linkClass =
    'group inline-flex items-start gap-2 text-[11.5px] leading-5 text-slate-400 transition-colors duration-200 hover:text-cyan-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60 rounded';

  return (
    <footer className="relative overflow-hidden border-t border-white/[0.08] bg-[#04060B] text-slate-400">
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div className="absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/45 to-transparent" />
        <div className="absolute -top-32 start-1/4 h-64 w-64 rounded-full bg-blue-600/10 blur-[110px]" />
        <div className="absolute -bottom-32 end-1/4 h-64 w-64 rounded-full bg-violet-600/10 blur-[110px]" />
      </div>

      <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        {/* Brand + service status */}
        <div className="flex flex-col gap-8 border-b border-white/[0.07] py-10 lg:flex-row lg:items-start lg:justify-between">
          <div className="max-w-2xl space-y-4">
            <a
              href="/"
              onClick={(event) => {
                event.preventDefault();
                onNavigate('home');
              }}
              className="inline-flex items-center gap-3 rounded-2xl focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
            >
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-tr from-blue-600 via-cyan-500 to-violet-500 font-mono text-sm font-black text-white shadow-lg shadow-blue-600/25">
                TG
              </span>
              <span>
                <span className="block text-base font-black leading-6 text-white">
                  {L('آکادمی تیجکس (Tgex Academy)', 'Tgex Academy')}
                </span>
                <span className="mt-0.5 block text-[10.5px] font-semibold text-slate-500">
                  {L('آموزش، فناوری مالی و Web3', 'Education, Fintech & Web3')}
                </span>
              </span>
            </a>

            <p className="text-xs leading-7 text-slate-400">
              {L(
                'آکادمی تیجکس (Tgex Academy) اکوسیستمی برای آموزش کپی تریدینگ، تحلیل و اخبار بازار، کپی تریدینگ غیرحضانتی و ساختار شفاف کمیسیون ۲۰ لایه است؛ با نگاه به آینده Web3 و هوش مصنوعی.',
                'Tgex Academy is an ecosystem for copy-trading education, market analysis and news, non-custodial copy trading and a transparent 20-layer commission structure — with a roadmap toward Web3 and AI.'
              )}
            </p>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-[11px]">
              <a
                href="mailto:info@tgex.online"
                dir="ltr"
                className="inline-flex items-center gap-2 rounded-lg font-mono text-slate-300 transition-colors hover:text-cyan-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60"
              >
                <Mail className="h-3.5 w-3.5 text-cyan-400" />
                <span>info@tgex.online</span>
              </a>
              <span className="inline-flex items-center gap-1.5 text-slate-500">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
                {L('پشتیبانی از طریق تیکت پشتیبانی', 'Support via tickets')}
              </span>
            </div>
          </div>

          <div className="w-full rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4 lg:max-w-xs">
            <div className="text-[11px] font-black text-white">
              {L('وضعیت خدمات در یک نگاه', 'Service status at a glance')}
            </div>
            <ul className="mt-3 space-y-2.5 text-[11px]">
              <li className="flex items-center justify-between gap-3">
                <span className="text-slate-400">
                  {L('آموزش، کپی تریدینگ و پنل کاربری', 'Academy, copy trading & dashboard')}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  {L('فعال', 'Live')}
                </span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="text-slate-400">
                  {L('Web3 و هوش مصنوعی', 'Web3 & Artificial Intelligence')}
                </span>
                <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-violet-400/25 bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-bold text-violet-200">
                  <span className="h-1.5 w-1.5 rounded-full bg-violet-300" />
                  {L('به‌زودی', 'Coming soon')}
                </span>
              </li>
            </ul>
          </div>
        </div>

        {/* Link columns */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-9 py-10 md:grid-cols-3 xl:grid-cols-6">
          {columns.map((column) => (
            <nav key={column.title} aria-label={column.title}>
              <h3 className="text-xs font-black text-white">{column.title}</h3>
              <ul className="mt-4 space-y-2.5">
                {column.links.map((link) => (
                  <li key={`${column.title}-${link.label}`}>
                    {link.sectionId ? (
                      <a
                        href={`/#${link.sectionId}`}
                        onClick={(event) => handleSectionClick(event, link.sectionId as string)}
                        className={linkClass}
                      >
                        <span
                          aria-hidden="true"
                          className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-slate-700 transition-colors group-hover:bg-cyan-400"
                        />
                        <span>{link.label}</span>
                      </a>
                    ) : (
                      <a
                        href={pageHref(link.page ?? 'home')}
                        onClick={(event) => {
                          event.preventDefault();
                          onNavigate(link.page ?? 'home');
                        }}
                        className={linkClass}
                      >
                        <span
                          aria-hidden="true"
                          className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-slate-700 transition-colors group-hover:bg-cyan-400"
                        />
                        <span>{link.label}</span>
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        {/* Risk disclaimer + copyright */}
        <div className="border-t border-white/[0.07] py-6">
          <p className="mx-auto max-w-5xl text-center text-[10.5px] leading-6 text-slate-500">
            <strong className="font-bold text-slate-400">
              {L('سلب مسئولیت ریسک:', 'Risk Disclaimer:')}
            </strong>{' '}
            {L(
              'معاملات در بازارهای مالی و کپی تریدینگ ریسک بالایی دارد و ممکن است به از دست رفتن سرمایه منجر شود. عملکرد گذشته تضمین‌کننده نتایج آینده نیست. آکادمی تیجکس (Tgex Academy) خدماتی را که با برچسب «به‌زودی» مشخص شده‌اند هنوز ارائه نمی‌کند. پیش از هر تصمیم مالی، افشای ریسک و قوانین و شرایط را مطالعه کنید.',
              'Trading in financial markets and copy trading involves high risk and may lead to loss of capital. Past performance does not guarantee future results. Tgex Academy does not yet offer services marked “Coming soon”. Read the Risk Disclosure and Terms & Conditions before making any financial decision.'
            )}
          </p>

          <div className="mt-5 border-t border-white/[0.05] pt-5 text-center text-[10.5px] text-slate-500">
            {L(
              '© ۲۰۲۶ آکادمی تیجکس (Tgex Academy). تمامی حقوق محفوظ است.',
              '© 2026 Tgex Academy. All rights reserved.'
            )}
          </div>
        </div>
      </div>
    </footer>
  );
};
