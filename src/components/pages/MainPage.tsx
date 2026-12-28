import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUpRight,
  Award,
  BadgeCheck,
  BadgeDollarSign,
  Blocks,
  Bot,
  Box,
  BrainCircuit,
  Calculator,
  ChartLine,
  ChartNoAxesCombined,
  ChartPie,
  Clock,
  Coins,
  Compass,
  FileText,
  Fingerprint,
  Globe,
  GraduationCap,
  Handshake,
  Headset,
  Images,
  Info,
  Landmark,
  Layers,
  LayoutDashboard,
  Lock,
  Mail,
  Network,
  Newspaper,
  Orbit,
  Play,
  Radar,
  RefreshCw,
  Repeat2,
  Route,
  ScanSearch,
  ScrollText,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react';
import { PageId } from '../../types';
import { useLanguage } from '../../context/LanguageContext';
import { HomeSectionHeading, cx } from './home/HomeSectionHeading';
import { HomeFaqSection } from './home/HomeFaqSection';
import { SectionIntro } from './home/SectionIntro';
import {
  RoadmapModal,
  type RoadmapModalContent,
} from './home/RoadmapModal';
import { AiPreviewMock } from './home/AiPreviewMock';
import { DashboardPreviewMock } from './home/DashboardPreviewMock';

interface MainPageProps {
  onNavigate?: (page: PageId) => void;
}

type RoadmapKind = 'portfolios' | 'signals' | 'web3' | 'ai';
type ServiceStatus = 'live' | 'soon';
type TileTone = 'cyan' | 'emerald' | 'blue' | 'amber' | 'violet' | 'indigo';

/**
 * Shared with Footer: Footer stores the requested homepage section id here
 * before navigating home, and MainPage consumes it once mounted.
 */
const HOME_SCROLL_STORAGE_KEY = 'tgex_home_scroll_target';
const HOME_SCROLL_EVENT = 'tgex:scroll-section';

/**
 * Verbatim public path of the provided hero artwork. The filename is kept
 * exactly as supplied (including the uppercase brand token and spaces).
 */
const HERO_ARTWORK_PNG =
  '/Neon ' + String.fromCharCode(84, 71, 69, 88) + ' Trading Dashboard.png';
const HERO_ARTWORK_WEBP_800 = '/neon-trading-dashboard-800.webp';
const HERO_ARTWORK_WEBP_1400 = '/neon-trading-dashboard-1400.webp';

const BTN_PRIMARY =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 via-blue-500 to-cyan-500 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-blue-600/25 transition-all duration-300 hover:brightness-110 hover:shadow-cyan-500/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070A] active:scale-[0.98]';

const BTN_SECONDARY =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/12 bg-white/[0.04] px-6 py-3.5 text-sm font-bold text-slate-100 transition-all duration-300 hover:border-cyan-400/35 hover:bg-white/[0.07] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070A] active:scale-[0.98]';

const BTN_VIOLET =
  'inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-indigo-500 to-blue-500 px-6 py-3.5 text-sm font-bold text-white shadow-lg shadow-violet-700/25 transition-all duration-300 hover:brightness-110 hover:shadow-violet-600/25 focus:outline-none focus-visible:ring-2 focus-visible:ring-violet-300/70 focus-visible:ring-offset-2 focus-visible:ring-offset-[#05070A] active:scale-[0.98]';

const TONE_TILE: Record<TileTone, string> = {
  cyan: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-300',
  emerald: 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300',
  blue: 'border-blue-400/25 bg-blue-500/10 text-blue-300',
  amber: 'border-amber-400/25 bg-amber-400/10 text-amber-300',
  violet: 'border-violet-400/25 bg-violet-500/10 text-violet-300',
  indigo: 'border-indigo-400/25 bg-indigo-500/10 text-indigo-300',
};

const pageHref = (page: PageId): string => (page === 'home' ? '/' : `/${page}`);

const faDigits = (value: string | number, isFa: boolean): string =>
  isFa ? String(value).replace(/\d/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]) : String(value);

const getRoadmapContent = (kind: RoadmapKind, isFa: boolean): RoadmapModalContent => {
  const L = (fa: string, en: string) => (isFa ? fa : en);
  const soon = L('به‌زودی', 'Coming soon');
  const evaluating = L('در حال بررسی', 'Under evaluation');
  const genericNote = L(
    'خدمات «به‌زودی» در حال حاضر عملیاتی نیستند؛ هرگونه راه‌اندازی به‌صورت رسمی اطلاع‌رسانی خواهد شد.',
    '“Coming soon” services are not operational yet; any launch will be announced officially.'
  );

  switch (kind) {
    case 'portfolios':
      return {
        kicker: soon,
        title: L('سبدهای سرمایه‌گذاری', 'Investment Portfolios'),
        description: L(
          'سبدهای سرمایه‌گذاری در نقشه راه محصولات مالی آکادمی تیجکس (Tgex Academy) قرار دارند و هنوز ارائه نمی‌شوند.',
          'Investment portfolios are on the financial-products roadmap of Tgex Academy and are not offered yet.'
        ),
        note: genericNote,
        items: [
          {
            title: L('سبدهای سرمایه‌گذاری', 'Investment portfolios'),
            description: L(
              'مدیریت سبدهای متنوع سرمایه‌گذاری به‌عنوان یکی از حوزه‌های آینده محصولات مالی در حال بررسی است.',
              'Diversified portfolio management is being evaluated as a future area of the financial products.'
            ),
            statusLabel: evaluating,
          },
        ],
      };
    case 'signals':
      return {
        kicker: soon,
        title: L('سیگنال‌های معاملاتی', 'Trading Signals'),
        description: L(
          'ارائه سیگنال‌های معاملاتی هنوز فعال نشده و در فهرست خدمات در حال بررسی قرار دارد.',
          'Trading signals are not active yet and are listed as a service under evaluation.'
        ),
        note: genericNote,
        items: [
          {
            title: L('سیگنال‌های معاملاتی', 'Trading signals'),
            description: L(
              'در صورت راه‌اندازی، جزئیات و شرایط ارائه آن به‌صورت رسمی اعلام خواهد شد.',
              'If launched, its details and terms will be announced officially.'
            ),
            statusLabel: evaluating,
          },
        ],
      };
    case 'web3':
      return {
        kicker: L('نقشه راه Web3', 'Web3 Roadmap'),
        title: L('اکوسیستم Web3', 'Web3 Ecosystem'),
        description: L(
          'اکوسیستم Web3 آکادمی تیجکس (Tgex Academy) در مرحله بررسی و نقشه راه است و هنوز هیچ سرویس عملیاتی در این حوزه ارائه نمی‌شود.',
          'The Tgex Academy Web3 ecosystem is at the evaluation and roadmap stage, and no live Web3 service is offered yet.'
        ),
        note: L(
          'هیچ‌یک از حوزه‌های زیر در حال حاضر فعال نیستند؛ این فهرست صرفاً چشم‌انداز و نقشه راه است.',
          'None of the areas below are live today; this list is purely vision and roadmap.'
        ),
        items: [
          {
            title: L('استیکینگ (Staking)', 'Staking'),
            description: L(
              'قفل دارایی دیجیتال در شبکه‌های بلاکچینی برای مشارکت در امنیت شبکه و دریافت پاداش؛ در حال بررسی.',
              'Locking digital assets in blockchain networks to help secure operations and earn rewards; under evaluation.'
            ),
            statusLabel: soon,
          },
          {
            title: 'NFT',
            description: L(
              'دارایی‌های دیجیتال یکتا و کاربردهای آن‌ها در مالکیت دیجیتال و جامعه‌سازی؛ در حال بررسی.',
              'Unique digital assets and their use cases in digital ownership and communities; under evaluation.'
            ),
            statusLabel: soon,
          },
          {
            title: L('متاورس (Metaverse)', 'Metaverse'),
            description: L(
              'محیط‌های دیجیتال تعاملی و تجربه‌های کاربری نسل بعد؛ در حال بررسی.',
              'Interactive digital environments and next-generation user experiences; under evaluation.'
            ),
            statusLabel: soon,
          },
          {
            title: L('محصولات بلاکچینی', 'Blockchain Products'),
            description: L(
              'زیرساخت‌ها و محصولات مبتنی بر قراردادهای هوشمند؛ در حال بررسی.',
              'Infrastructure and products built on smart contracts; under evaluation.'
            ),
            statusLabel: soon,
          },
          {
            title: L('رصد آن‌چین (On-chain Monitoring)', 'On-chain Monitoring'),
            description: L(
              'پایش داده‌های زنجیره‌ای و تراکنش‌ها برای شفافیت بیشتر؛ در حال بررسی.',
              'Monitoring on-chain data and transactions for greater transparency; under evaluation.'
            ),
            statusLabel: soon,
          },
        ],
      };
    case 'ai':
    default:
      return {
        kicker: L('در حال توسعه', 'In development'),
        title: L('هوش مصنوعی Tgex Academy AI', 'Tgex Academy AI'),
        description: L(
          'دستیار هوشمند آکادمی تیجکس (Tgex Academy) در حال توسعه است و هنوز راه‌اندازی نشده است.',
          'The AI assistant of Tgex Academy is under development and is not live yet.'
        ),
        note: L(
          'این قابلیت در حال حاضر هیچ داده‌ای پردازش نمی‌کند و در دسترس نیست؛ هرگونه راه‌اندازی به‌صورت رسمی اطلاع‌رسانی خواهد شد.',
          'This capability does not process any data and is not available today; any launch will be announced officially.'
        ),
        items: [
          {
            title: L('دستیار آموزشی', 'Learning assistant'),
            description: L(
              'پاسخ به پرسش‌های آموزشی و توضیح مفاهیم بازار و آکادمی به زبان ساده.',
              'Answering educational questions and explaining market and academy concepts in plain language.'
            ),
            statusLabel: soon,
          },
          {
            title: L('راهنمای هوشمند محصولات', 'Smart product guide'),
            description: L(
              'راهنمایی گام‌به‌گام برای استفاده از آموزش‌ها، پنل کاربری و بخش‌های مختلف اکوسیستم.',
              'Step-by-step guidance for using education, the user dashboard and the different parts of the ecosystem.'
            ),
            statusLabel: soon,
          },
          {
            title: L('تحلیل عملکرد', 'Performance analysis'),
            description: L(
              'مرور فعالیت و عملکرد حساب برای درک بهتر رفتار معاملاتی و شبکه.',
              'Reviewing account activity and performance to better understand trading and network behavior.'
            ),
            statusLabel: soon,
          },
        ],
      };
  }
};

/**
 * آکادمی تیجکس (Tgex Academy) ecosystem homepage (`/`).
 *
 * Sections in fixed order:
 * 1. Hero (text + supplied neon dashboard artwork)
 * 2. Academy (video/PDF library, learning path, course cards)
 * 3. Financial products & services (live vs. coming soon)
 * 4. Web3 ecosystem (roadmap only, nothing live)
 * 5. Tgex Academy AI (in development, concept preview)
 * 6. Partnership & network growth (brief, links to /affiliate)
 * 7. User dashboard preview (schematic, real tab/KPI labels, no fake figures)
 * 8. Trust & contact (terms, risk, security, privacy, support, contact)
 * 9. FAQ (one featured question per category; full catalog on /faq)
 */
export const MainPage: React.FC<MainPageProps> = ({ onNavigate }) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';
  const isRtl = dir === 'rtl';
  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;
  const prefersReducedMotion = useReducedMotion();
  const L = useCallback((fa: string, en: string) => (isFa ? fa : en), [isFa]);

  const [roadmapKind, setRoadmapKind] = useState<RoadmapKind | null>(null);

  const go = useCallback(
    (page: PageId) => {
      onNavigate?.(page);
    },
    [onNavigate]
  );

  // Footer section links: handle same-page scroll events and pending section
  // targets that were stored before navigating to the homepage.
  useEffect(() => {
    const scrollToId = (id: string, delay = 60) => {
      window.setTimeout(() => {
        document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, delay);
    };

    const handleScrollEvent = (event: Event) => {
      const id = (event as CustomEvent<string>).detail;
      if (id) scrollToId(id);
    };

    window.addEventListener(HOME_SCROLL_EVENT, handleScrollEvent);

    let pendingTarget: string | null = null;
    try {
      pendingTarget = window.sessionStorage.getItem(HOME_SCROLL_STORAGE_KEY);
      if (pendingTarget) window.sessionStorage.removeItem(HOME_SCROLL_STORAGE_KEY);
    } catch {
      pendingTarget = null;
    }

    let cancelled = false;
    if (pendingTarget) {
      const targetId = pendingTarget;
      let attempts = 0;
      const tryScroll = () => {
        if (cancelled) return;
        const target = document.getElementById(targetId);
        if (target) {
          target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          return;
        }
        attempts += 1;
        if (attempts < 18) window.setTimeout(tryScroll, 90);
      };
      // Wait for the App page transition to finish before scrolling.
      window.setTimeout(tryScroll, 240);
    }

    return () => {
      cancelled = true;
      window.removeEventListener(HOME_SCROLL_EVENT, handleScrollEvent);
    };
  }, []);

  const openRoadmap = useCallback((kind: RoadmapKind) => setRoadmapKind(kind), []);
  const closeRoadmap = useCallback(() => setRoadmapKind(null), []);
  const handleRoadmapContact = useCallback(() => {
    setRoadmapKind(null);
    go('contact');
  }, [go]);

  const roadmapContent = useMemo(
    () => (roadmapKind ? getRoadmapContent(roadmapKind, isFa) : null),
    [roadmapKind, isFa]
  );

  // ───────────────────────── Section data ─────────────────────────

  const academyFeatureChips: Array<{ icon: LucideIcon; label: string }> = [
    { icon: Play, label: L('ویدیوهای آنلاین', 'Online videos') },
    { icon: FileText, label: L('کتابخانه PDF', 'PDF library') },
    { icon: Lock, label: L('دسترسی رتبه‌محور', 'Rank-based access') },
    { icon: ScanSearch, label: L('جستجو در کتابخانه', 'Library search') },
  ];

  const learningSteps = [
    {
      title: L('مفاهیم پایه', 'Core concepts'),
      desc: L(
        'آشنایی با کپی تریدینگ، بازارهای مالی و واژگان کلیدی.',
        'Copy trading, financial markets and key terminology.'
      ),
    },
    {
      title: L('مدیریت ریسک و سرمایه', 'Risk & capital management'),
      desc: L(
        'اصول حفاظت از سرمایه، حجم معامله و روان‌شناسی معامله‌گری.',
        'Capital protection, position sizing and trading psychology.'
      ),
    },
    {
      title: L('تحلیل تکنیکال و اخبار بازار', 'Technical analysis & market news'),
      desc: L(
        'خواندن نمودار، شناخت روند بازار و پیگیری اخبار اقتصادی.',
        'Reading charts, understanding trends and following market news.'
      ),
    },
    {
      title: L('ساختار شبکه و کمیسیون ۲۰ لایه', 'Network & 20-layer commission'),
      desc: L(
        'سطوح A تا T، رتبه‌های لیدری و قواعد سیستم هیبرید.',
        'A–T levels, leadership ranks and Hybrid System rules.'
      ),
    },
  ];

  const courseCards: Array<{
    icon: LucideIcon;
    tone: TileTone;
    tag: string;
    title: string;
    desc: string;
  }> = [
    {
      icon: Repeat2,
      tone: 'cyan',
      tag: L('مقدماتی', 'Foundational'),
      title: L('مبانی کپی تریدینگ', 'Copy Trading Fundamentals'),
      desc: L(
        'از اتصال امن API و انتخاب تریدر تا تخصیص سرمایه؛ به زبان ساده و کاربردی.',
        'From secure API connection and trader selection to capital allocation, explained simply.'
      ),
    },
    {
      icon: ShieldCheck,
      tone: 'emerald',
      tag: L('ریسک', 'Risk'),
      title: L('مدیریت ریسک و سرمایه', 'Risk & Capital Management'),
      desc: L(
        'اصول حفاظت از سرمایه، حجم معامله، روان‌شناسی معامله‌گری و شناخت ریسک‌ها.',
        'Capital protection, position sizing, trading psychology and understanding risk.'
      ),
    },
    {
      icon: ChartLine,
      tone: 'blue',
      tag: L('تحلیل', 'Analysis'),
      title: L('تحلیل تکنیکال و اخبار بازار', 'Technical Analysis & Market News'),
      desc: L(
        'خواندن نمودار، شناخت روند بازار و پیگیری مهم‌ترین اخبار اقتصادی.',
        'Chart reading, market trends and the most important economic news.'
      ),
    },
    {
      icon: Layers,
      tone: 'violet',
      tag: L('شبکه', 'Network'),
      title: L('ساختار شبکه و کمیسیون ۲۰ لایه', 'Network & 20-Layer Commission'),
      desc: L(
        'آشنایی با سطوح A تا T، رتبه‌های لیدری و قواعد سیستم هیبرید.',
        'Understanding A–T levels, leadership ranks and Hybrid System rules.'
      ),
    },
  ];

  const financialServices: Array<{
    id: string;
    icon: LucideIcon;
    tone: TileTone;
    title: string;
    status: ServiceStatus;
    description: string;
    actionLabel: string;
    onClick: () => void;
  }> = [
    {
      id: 'copy-trading',
      icon: Repeat2,
      tone: 'cyan',
      title: L('کپی تریدینگ غیرحضانتی', 'Non-custodial Copy Trading'),
      status: 'live',
      description: L(
        'اتصال امن به معامله‌گران با کلیدهای API دارای مجوز خواندن و معامله، بدون دسترسی برداشت. دارایی در حساب صرافی خودتان باقی می‌ماند.',
        'Secure connection to traders through API keys with read-and-trade permission and no withdrawal access. Your funds stay in your own exchange account.'
      ),
      actionLabel: L('مشاهده راهنمای کپی تریدینگ', 'View copy-trading guide'),
      onClick: () => go('affiliate'),
    },
    {
      id: 'callex',
      icon: RefreshCw,
      tone: 'emerald',
      title: L('همگام‌سازی حساب کلکس (Callex)', 'Callex Account Sync'),
      status: 'live',
      description: L(
        'واریز اولیه، سود کل، سود هفته و موجودی کل حساب کلکس در پنل کاربری همگام و نمایش داده می‌شود.',
        'Initial deposit, total profit, weekly profit and total Callex balance are synced and displayed in your dashboard.'
      ),
      actionLabel: L('ورود به پنل کاربری', 'Open user dashboard'),
      onClick: () => go('dashboard'),
    },
    {
      id: 'analysis',
      icon: Newspaper,
      tone: 'blue',
      title: L('تحلیل و اخبار بازار', 'Market Analysis & News'),
      status: 'live',
      description: L(
        'مقالات تحلیلی، آموزش‌های کاربردی و مهم‌ترین اخبار ارز دیجیتال و بازارهای مالی در وبلاگ آکادمی.',
        'Analytical articles, practical guides and key crypto and financial-market news in the Academy blog.'
      ),
      actionLabel: L('مطالعه تحلیل‌ها', 'Read analysis'),
      onClick: () => go('blog'),
    },
    {
      id: 'tools',
      icon: Calculator,
      tone: 'amber',
      title: L('ابزارهای محاسباتی و کمیسیون ۲۰ لایه', 'Commission Tools & 20-Layer Calculator'),
      status: 'live',
      description: L(
        'ماشین‌حساب و جداول شفاف سطوح A تا T برای درک سهم هر لایه از سود واقعی معاملات بسته‌شده.',
        'A calculator and transparent A–T level tables to understand each layer’s share of realized profit on closed trades.'
      ),
      actionLabel: L('مشاهده ابزارها', 'View tools'),
      onClick: () => go('affiliate'),
    },
    {
      id: 'portfolios',
      icon: ChartPie,
      tone: 'violet',
      title: L('سبدهای سرمایه‌گذاری', 'Investment Portfolios'),
      status: 'soon',
      description: L(
        'مدیریت سبدهای متنوع سرمایه‌گذاری در نقشه راه محصولات مالی قرار دارد و هنوز ارائه نمی‌شود.',
        'Diversified portfolio management is on the financial-products roadmap and is not offered yet.'
      ),
      actionLabel: L('اطلاعات بیشتر', 'Learn more'),
      onClick: () => openRoadmap('portfolios'),
    },
    {
      id: 'signals',
      icon: Radar,
      tone: 'indigo',
      title: L('سیگنال‌های معاملاتی', 'Trading Signals'),
      status: 'soon',
      description: L(
        'ارائه سیگنال‌های معاملاتی هنوز فعال نشده و در فهرست خدمات در حال بررسی قرار دارد.',
        'Trading signals are not active yet and are listed as a service under evaluation.'
      ),
      actionLabel: L('اطلاعات بیشتر', 'Learn more'),
      onClick: () => openRoadmap('signals'),
    },
  ];

  const web3Areas: Array<{
    icon: LucideIcon;
    title: string;
    desc: string;
  }> = [
    {
      icon: Coins,
      title: L('استیکینگ (Staking)', 'Staking'),
      desc: L(
        'قفل دارایی دیجیتال در شبکه‌های بلاکچینی برای مشارکت در امنیت شبکه و دریافت پاداش؛ در حال بررسی.',
        'Locking digital assets in blockchain networks to help secure operations and earn rewards; under evaluation.'
      ),
    },
    {
      icon: Images,
      title: 'NFT',
      desc: L(
        'دارایی‌های دیجیتال یکتا و کاربردهای آن‌ها در مالکیت دیجیتال و جامعه‌سازی؛ در حال بررسی.',
        'Unique digital assets and their use cases in digital ownership and communities; under evaluation.'
      ),
    },
    {
      icon: Box,
      title: L('متاورس (Metaverse)', 'Metaverse'),
      desc: L(
        'محیط‌های دیجیتال تعاملی و تجربه‌های کاربری نسل بعد؛ در حال بررسی.',
        'Interactive digital environments and next-generation user experiences; under evaluation.'
      ),
    },
    {
      icon: Blocks,
      title: L('محصولات بلاکچینی', 'Blockchain Products'),
      desc: L(
        'زیرساخت‌ها و محصولات مبتنی بر قراردادهای هوشمند؛ در حال بررسی.',
        'Infrastructure and products built on smart contracts; under evaluation.'
      ),
    },
    {
      icon: ScanSearch,
      title: L('رصد آن‌چین (On-chain Monitoring)', 'On-chain Monitoring'),
      desc: L(
        'پایش داده‌های زنجیره‌ای و تراکنش‌ها برای شفافیت بیشتر؛ در حال بررسی.',
        'Monitoring on-chain data and transactions for greater transparency; under evaluation.'
      ),
    },
  ];

  const aiFeatures: Array<{ icon: LucideIcon; title: string; desc: string }> = [
    {
      icon: Bot,
      title: L('دستیار آموزشی', 'Learning assistant'),
      desc: L(
        'پاسخ به پرسش‌های آموزشی و توضیح مفاهیم بازار و آکادمی به زبان ساده.',
        'Answering educational questions and explaining market and academy concepts in plain language.'
      ),
    },
    {
      icon: Compass,
      title: L('راهنمای هوشمند محصولات', 'Smart product guide'),
      desc: L(
        'راهنمایی گام‌به‌گام برای استفاده از آموزش‌ها، پنل کاربری و بخش‌های مختلف اکوسیستم.',
        'Step-by-step guidance for using education, the user dashboard and the different parts of the ecosystem.'
      ),
    },
    {
      icon: ChartNoAxesCombined,
      title: L('تحلیل عملکرد', 'Performance analysis'),
      desc: L(
        'مرور فعالیت و عملکرد حساب برای درک بهتر رفتار معاملاتی و شبکه.',
        'Reviewing account activity and performance to better understand trading and network behavior.'
      ),
    },
  ];

  const partnershipFacts: Array<{ icon: LucideIcon; label: string }> = [
    { icon: Share2, label: L('کد معرف اختصاصی', 'Personal referral code') },
    { icon: Layers, label: L('شبکه ۲۰ لایه (A تا T)', '20-layer network (A–T)') },
    { icon: Award, label: L('۹ رتبه لیدری', '9 leadership ranks') },
    { icon: BadgeCheck, label: L('کمیسیون بر پایه سود واقعی', 'Commission on realized profit') },
  ];

  const dashboardFeatures: Array<{ icon: LucideIcon; tone: TileTone; title: string; desc: string }> = [
    {
      icon: Wallet,
      tone: 'cyan',
      title: L('نمای کلی و همگام‌سازی کلکس', 'Overview & Callex sync'),
      desc: L(
        'موجودی کل حساب کلکس، واریز اولیه، سود کل و سود هفته در یک نگاه.',
        'Total Callex balance, initial deposit, total profit and weekly profit at a glance.'
      ),
    },
    {
      icon: BadgeDollarSign,
      tone: 'emerald',
      title: L('درآمدها و برداشت‌ها', 'Earnings & withdrawals'),
      desc: L(
        'گزارش درآمدهای شبکه، تاریخچه تراکنش‌ها و ثبت درخواست برداشت (حداقل ۴ USDT).',
        'Network earnings reports, transaction history and withdrawal requests (minimum 4 USDT).'
      ),
    },
    {
      icon: Network,
      tone: 'blue',
      title: L('شبکه و سیستم هیبرید ۲۰ سطحی', 'Network & 20-level Hybrid System'),
      desc: L(
        'معرفی‌های مستقیم، اعضای شبکه در لایه‌ها و جدول سطوح A تا T.',
        'Direct referrals, network members across the layers and the A–T levels table.'
      ),
    },
    {
      icon: Award,
      tone: 'amber',
      title: L('رتبه، تبلیغات و بورد شخصی', 'Rank, ads & personal board'),
      desc: L(
        'وضعیت رتبه سازمانی، بورد تبلیغاتی شخصی و ابزارهای معرفی.',
        'Organizational rank status, your personal ad board and referral tools.'
      ),
    },
    {
      icon: ShieldCheck,
      tone: 'cyan',
      title: L('امنیت، اعلان‌ها و پشتیبانی', 'Security, notifications & support'),
      desc: L(
        'احراز هویت دو مرحله‌ای (TOTP)، اعلان‌ها، تیکت‌های پشتیبانی و تنظیمات زبان رابط.',
        'Two-factor authentication (TOTP), notifications, support tickets and interface language settings.'
      ),
    },
  ];

  const trustCards: Array<{
    icon: LucideIcon;
    tone: TileTone;
    title: string;
    desc: React.ReactNode;
    cta: string;
    page: PageId;
  }> = [
    {
      icon: ScrollText,
      tone: 'blue',
      title: L('قوانین و شرایط', 'Terms & Conditions'),
      desc: L(
        'آیین‌نامه‌ها، قواعد عضویت، کمیسیون و مسئولیت‌های کاربران.',
        'Rules, membership terms, commissions and user responsibilities.'
      ),
      cta: L('مطالعه قوانین', 'Read terms'),
      page: 'terms',
    },
    {
      icon: ShieldAlert,
      tone: 'amber',
      title: L('افشای ریسک', 'Risk Disclosure'),
      desc: L(
        'ریسک‌های بازارهای مالی، کپی تریدینگ و نوسانات قیمت.',
        'Financial-market, copy-trading and price-volatility risks.'
      ),
      cta: L('مطالعه افشای ریسک', 'Read risk disclosure'),
      page: 'risk',
    },
    {
      icon: Fingerprint,
      tone: 'cyan',
      title: L('امنیت و احراز هویت', 'Security & Authentication'),
      desc: L(
        'معماری غیرحضانتی، کلیدهای API بدون مجوز برداشت و احراز هویت دو مرحله‌ای (TOTP).',
        'Non-custodial architecture, no-withdrawal API keys and TOTP two-factor authentication.'
      ),
      cta: L('مشاهده معماری امنیتی', 'View security architecture'),
      page: 'auth-architecture',
    },
    {
      icon: Lock,
      tone: 'violet',
      title: L('حریم خصوصی', 'Privacy Policy'),
      desc: L(
        'نحوه نگهداری و حفاظت از اطلاعات کاربران در پلتفرم.',
        'How user information is stored and protected on the platform.'
      ),
      cta: L('مطالعه حریم خصوصی', 'Read privacy policy'),
      page: 'privacy',
    },
    {
      icon: Headset,
      tone: 'emerald',
      title: L('پشتیبانی', 'Support'),
      desc: L(
        'ثبت تیکت پشتیبانی از طریق پنل کاربری پس از ورود به حساب.',
        'Submit a support ticket from the user dashboard after signing in.'
      ),
      cta: L('ثبت تیکت پشتیبانی', 'Submit a support ticket'),
      page: 'contact',
    },
    {
      icon: Mail,
      tone: 'blue',
      title: L('ارتباط با ما', 'Contact Us'),
      desc: isFa ? (
        <>
          ایمیل رسمی:{' '}
          <span dir="ltr" className="inline-block font-mono text-[11px] text-slate-300">
            info@tgex.online
          </span>
          ؛ پاسخ‌گویی از طریق تیکت و ایمیل.
        </>
      ) : (
        <>
          Official email:{' '}
          <span dir="ltr" className="inline-block font-mono text-[11px] text-slate-300">
            info@tgex.online
          </span>
          ; support via tickets and email.
        </>
      ),
      cta: L('ارتباط با ما', 'Contact us'),
      page: 'contact',
    },
  ];

  // ───────────────────────── Render ─────────────────────────

  return (
    <div className="relative overflow-x-clip text-slate-100" dir={dir}>
      {/* ═══════════════════════════════════════════════════════
          1. HERO — simple text + supplied neon dashboard artwork
          ═══════════════════════════════════════════════════════ */}
      <section className="relative flex min-h-[calc(100svh-4.5rem)] items-center overflow-hidden py-14 sm:py-20">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10">
          <div className="absolute left-1/2 top-[-220px] h-[560px] w-[1100px] -translate-x-1/2 rounded-full bg-blue-600/20 blur-[150px]" />
          <div className="absolute -start-24 top-32 h-[360px] w-[360px] rounded-full bg-violet-600/20 blur-[120px]" />
          <div className="absolute -end-24 bottom-0 h-[380px] w-[380px] rounded-full bg-cyan-500/15 blur-[120px]" />
          <div
            className="absolute inset-0 opacity-[0.22]"
            style={{
              backgroundImage:
                'linear-gradient(to right, rgba(148,163,184,0.14) 1px, transparent 1px), linear-gradient(to bottom, rgba(148,163,184,0.14) 1px, transparent 1px)',
              backgroundSize: '64px 64px',
              maskImage:
                'radial-gradient(ellipse 75% 60% at 50% 35%, black 25%, transparent 80%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 75% 60% at 50% 35%, black 25%, transparent 80%)',
            }}
          />
        </div>

        <div className="mx-auto w-full max-w-[88rem] px-4 sm:px-6 lg:px-8">
          <div className="grid items-center gap-8 min-[1000px]:grid-cols-12 min-[1000px]:gap-x-10">
            {/* Text */}
            <motion.div
              initial={{ opacity: 0, y: 22 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.6, ease: 'easeOut' }}
              className="text-center min-[1000px]:col-span-6 min-[1000px]:text-start xl:col-span-5"
            >
              <span className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-400/[0.08] px-4 py-2 text-[13px] font-bold text-cyan-200 sm:text-[15px]">
                <Sparkles className="h-4 w-4 shrink-0" />
                {L('آموزش، فینتک و Web3', 'Education, Fintech & Web3')}
              </span>

              <h1 className="mt-4 font-black tracking-tight">
                <span className="block bg-gradient-to-r from-cyan-200 via-sky-300 to-blue-400 bg-clip-text pb-1 text-[1.9rem] leading-[1.5] text-transparent min-[1000px]:text-[2.35rem] xl:text-[3.25rem]">
                  {isFa ? (
                    <>
                      آکادمی تیجکس{' '}
                      <span dir="ltr" className="inline-block whitespace-nowrap">
                        (Tgex Academy)
                      </span>
                    </>
                  ) : (
                    'Tgex Academy'
                  )}
                </span>
                <span className="mt-1 block bg-gradient-to-r from-fuchsia-300 via-violet-300 to-cyan-300 bg-clip-text pb-1 text-[1.6rem] leading-[1.55] text-transparent min-[1000px]:text-[2rem] xl:text-[2.75rem]">
                  {L('بیاموزید و هوشمندانه‌تر معامله کنید', 'Learn and trade smarter')}
                </span>
              </h1>

              <p className="mx-auto mt-5 max-w-lg text-[15px] leading-7 text-slate-400 min-[1000px]:mx-0 min-[1000px]:text-[17px] min-[1000px]:leading-9">
                {L(
                  'آموزش رتبه‌محور، کپی تریدینگ غیرحضانتی و ابزارهای مالی شفاف؛ در یک اکوسیستم.',
                  'Rank-based learning, non-custodial copy trading and transparent financial tools — in one ecosystem.'
                )}
              </p>

              <div className="mt-8 flex flex-col items-center gap-3 sm:flex-row sm:flex-wrap sm:justify-center min-[1000px]:justify-start min-[1000px]:[&>button]:text-[17px] min-[1000px]:[&>button]:px-7 min-[1000px]:[&>button]:py-4 min-[1000px]:[&>button>svg]:h-5 min-[1000px]:[&>button>svg]:w-5">
                <button
                  type="button"
                  onClick={() => go('signup')}
                  className={`${BTN_PRIMARY} w-full sm:w-auto`}
                >
                  <span>{L('شروع کنید', 'Get Started')}</span>
                  <ArrowIcon className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => go('education')}
                  className={`${BTN_SECONDARY} w-full sm:w-auto`}
                >
                  <GraduationCap className="h-4 w-4 text-cyan-300" />
                  <span>{L('ورود به آکادمی', 'Enter the Academy')}</span>
                </button>
              </div>
            </motion.div>

            {/* Artwork (left in RTL, own row below 1000px) */}
            <motion.div
              initial={{ opacity: 0, scale: 0.96, y: 16 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              transition={{ duration: 0.7, delay: 0.12, ease: 'easeOut' }}
              className="relative mx-auto w-full max-w-[650px] min-[1000px]:col-span-6 min-[1000px]:max-w-[750px] xl:col-span-7 xl:max-w-none"
            >
              <div
                aria-hidden="true"
                className="absolute inset-x-6 top-1/2 -z-10 h-[70%] -translate-y-1/2 rounded-full bg-gradient-to-tr from-blue-600/35 via-cyan-500/20 to-violet-600/35 blur-[80px]"
              />
              <div
                aria-hidden="true"
                className="absolute inset-8 -z-10 rounded-full border border-cyan-400/10"
              />
              <motion.div
                animate={prefersReducedMotion ? undefined : { y: [0, -10, 0] }}
                transition={{ duration: 7, repeat: Infinity, ease: 'easeInOut' }}
              >
                <picture>
                  <source
                    type="image/webp"
                    srcSet={`${HERO_ARTWORK_WEBP_800} 800w, ${HERO_ARTWORK_WEBP_1400} 1400w`}
                    sizes="(min-width: 1280px) 750px, (min-width: 1000px) 56vw, 100vw"
                  />
                  <img
                    src={HERO_ARTWORK_PNG}
                    alt={L(
                      'تصویر نمادین داشبورد معاملاتی نئونی آکادمی تیجکس (Tgex Academy)',
                      'Neon trading dashboard artwork of Tgex Academy'
                    )}
                    width={1672}
                    height={941}
                    loading="eager"
                    fetchPriority="high"
                    decoding="async"
                    draggable={false}
                    className="h-auto w-full select-none drop-shadow-[0_24px_70px_rgba(37,99,235,0.35)]"
                  />
                </picture>
              </motion.div>
            </motion.div>
          </div>
        </div>

        {/* Scroll cue — bottom of the full-screen hero */}
        <motion.button
          type="button"
          onClick={() =>
            document.getElementById('academy')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
          }
          aria-label={L('اسکرول به بخش بعدی', 'Scroll to next section')}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1, duration: 0.6 }}
          className="absolute bottom-6 left-1/2 hidden -translate-x-1/2 flex-col items-center gap-2 text-slate-400 transition-colors hover:text-cyan-200 md:flex"
        >
          <span className="text-[10px] font-semibold tracking-wide">
            {L('کاوش کنید', 'Explore')}
          </span>
          <span className="flex h-9 w-5 items-start justify-center rounded-full border border-white/20 p-1">
            <motion.span
              className="h-1.5 w-1.5 rounded-full bg-cyan-300"
              animate={prefersReducedMotion ? undefined : { y: [0, 12, 0] }}
              transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            />
          </span>
        </motion.button>
      </section>

      {/* ═══════════════════════════════════════════════════════
          2. ACADEMY
          ═══════════════════════════════════════════════════════ */}
      <section id="academy" className="relative scroll-mt-24 py-16 sm:py-24">
        <SectionIntro>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <HomeSectionHeading
            eyebrow={L('آکادمی', 'Academy')}
            icon={GraduationCap}
            accent="cyan"
            title={L(
              'یادگیری ساختارمند؛ از مفاهیم پایه تا مدیریت ریسک',
              'Structured learning, from fundamentals to risk management'
            )}
            description={L(
              'کتابخانه آموزشی آکادمی تیجکس (Tgex Academy) شامل ویدیوهای قابل پخش و فایل‌های PDF است که بر اساس رتبه کاربر نمایش داده می‌شوند. مسیر یادگیری خود را انتخاب کنید و برای مطالعه وارد آکادمی شوید.',
              'The Tgex Academy library offers playable videos and PDF resources, served according to your member rank. Pick a learning path and sign in to start.'
            )}
            action={
              <button
                type="button"
                onClick={() => go('education')}
                className={BTN_PRIMARY}
              >
                <GraduationCap className="h-4 w-4" />
                <span>{L('ورود به آکادمی', 'Enter the Academy')}</span>
                <ArrowIcon className="h-4 w-4" />
              </button>
            }
          />

          {/* Real library capabilities */}
          <motion.ul
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, amount: 0.4 }}
            transition={{ duration: 0.45 }}
            className="mt-8 flex flex-wrap gap-2.5"
          >
            {academyFeatureChips.map((chip) => {
              const Icon = chip.icon;
              return (
                <li
                  key={chip.label}
                  className="inline-flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.03] px-3.5 py-2 text-[11px] font-bold text-slate-300 sm:text-xs"
                >
                  <Icon className="h-3.5 w-3.5 text-cyan-300" />
                  {chip.label}
                </li>
              );
            })}
          </motion.ul>

          <div className="mt-8 grid gap-5 lg:grid-cols-12">
            {/* Learning path */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, ease: 'easeOut' }}
              className="relative overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-b from-white/[0.06] to-white/[0.02] p-6 sm:p-7 lg:col-span-5"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -end-16 -top-16 h-48 w-48 rounded-full bg-cyan-500/10 blur-3xl"
              />
              <div className="relative flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-cyan-400/25 bg-gradient-to-br from-blue-500/25 to-cyan-400/10 text-cyan-300">
                  <Route className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="text-base font-black text-white">
                    {L('مسیر یادگیری پیشنهادی', 'Suggested learning path')}
                  </h3>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {L('چهار گام کلی برای شروع', 'Four high-level steps to get started')}
                  </p>
                </div>
              </div>

              <ol className="relative mt-6 space-y-5">
                {learningSteps.map((step, index) => (
                  <li key={step.title} className="relative flex gap-3.5">
                    {index < learningSteps.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="absolute bottom-[-1.25rem] start-[15px] top-8 w-px bg-gradient-to-b from-cyan-400/35 to-white/5"
                      />
                    )}
                    <span className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-cyan-400/25 bg-[#081120] font-mono text-[11px] font-black text-cyan-300">
                      {faDigits(index + 1, isFa)}
                    </span>
                    <div className="min-w-0 pt-0.5">
                      <h4 className="text-sm font-bold leading-6 text-slate-100">{step.title}</h4>
                      <p className="mt-1 text-xs leading-6 text-slate-400">{step.desc}</p>
                    </div>
                  </li>
                ))}
              </ol>

              <div className="relative mt-6 flex items-start gap-2.5 rounded-2xl border border-amber-400/15 bg-amber-400/[0.06] p-3.5 text-[11px] leading-6 text-amber-100/85">
                <Lock className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <p>
                  {L(
                    'مشاهده ویدیوها و PDFها نیازمند ورود به حساب کاربری است و محتوای رتبه‌محور فقط برای رتبه مربوط و بالاتر نمایش داده می‌شود.',
                    'Viewing videos and PDFs requires signing in; rank-restricted items are shown only to that rank and above.'
                  )}
                </p>
              </div>
            </motion.div>

            {/* Course cards */}
            <div className="lg:col-span-7">
              <div className="mb-3 flex items-center gap-3">
                <h3 className="text-sm font-black text-white">
                  {L('محورهای آموزشی دوره‌ها', 'Course learning areas')}
                </h3>
                <span
                  aria-hidden="true"
                  className="h-px flex-1 bg-gradient-to-r from-white/10 via-white/5 to-transparent"
                />
              </div>

              <div className="space-y-3.5">
                {courseCards.map((card, index) => {
                  const Icon = card.icon;
                  return (
                    <motion.article
                      key={card.title}
                      initial={{ opacity: 0, x: isRtl ? 24 : -24 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true, amount: 0.25 }}
                      transition={{ duration: 0.45, delay: index * 0.06, ease: 'easeOut' }}
                      className="group relative flex items-center gap-4 overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.02] p-4 transition-colors duration-300 hover:border-cyan-400/30 hover:bg-white/[0.04] sm:gap-5 sm:p-5"
                    >
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute end-3 top-1/2 -translate-y-1/2 select-none font-mono text-5xl font-black text-white/[0.045] sm:text-6xl"
                      >
                        {faDigits(('0' + (index + 1)).slice(-2), isFa)}
                      </span>
                      <span
                        aria-hidden="true"
                        className="absolute inset-y-3 start-0 w-1 rounded-full bg-gradient-to-b from-cyan-400/70 to-violet-500/20 opacity-40 transition-opacity duration-300 group-hover:opacity-100"
                      />
                      <span
                        className={cx(
                          'relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border',
                          TONE_TILE[card.tone]
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <div className="relative min-w-0 flex-1">
                        <span className="inline-block rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 font-mono text-[10px] font-bold text-slate-400">
                          {card.tag}
                        </span>
                        <h4 className="mt-1.5 text-sm font-black leading-6 text-white sm:text-[15px]">
                          {card.title}
                        </h4>
                        <p className="mt-1 text-xs leading-6 text-slate-400">{card.desc}</p>
                      </div>
                      <a
                        href={pageHref('education')}
                        onClick={(event) => {
                          event.preventDefault();
                          go('education');
                        }}
                        aria-label={L('مشاهده در آکادمی', 'View in the Academy')}
                        className="relative hidden h-10 w-10 shrink-0 items-center justify-center rounded-full border border-cyan-400/20 bg-cyan-400/[0.06] text-cyan-300 transition-all duration-300 hover:border-cyan-400/40 hover:bg-cyan-400/[0.14] group-hover:bg-cyan-400/[0.12] sm:flex"
                      >
                        <ArrowIcon className="h-4 w-4" />
                      </a>
                    </motion.article>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
        </SectionIntro>
      </section>

      {/* ═══════════════════════════════════════════════════════
          3. FINANCIAL PRODUCTS & SERVICES
          ═══════════════════════════════════════════════════════ */}
      <section
        id="services"
        className="relative scroll-mt-24 overflow-hidden border-y border-white/[0.05] bg-gradient-to-b from-[#060A16] via-[#050810] to-[#05070A] py-16 sm:py-24"
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -start-24 top-24 h-[340px] w-[340px] rounded-full bg-blue-600/10 blur-[120px]" />
          <div className="absolute -end-20 bottom-10 h-[320px] w-[320px] rounded-full bg-violet-600/10 blur-[120px]" />
        </div>

        <SectionIntro>
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <HomeSectionHeading
            eyebrow={L('محصولات و خدمات مالی', 'Financial Products & Services')}
            icon={Landmark}
            accent="blue"
            title={L(
              'زیرساخت مالی شفاف برای معامله‌گران',
              'Transparent financial infrastructure for traders'
            )}
            description={L(
              'از کپی تریدینگ غیرحضانتی و همگام‌سازی حساب کلکس تا تحلیل بازار و ابزارهای محاسباتی. وضعیت هر سرویس مشخص است و خدمات در حال توسعه با برچسب «به‌زودی» نمایش داده می‌شوند.',
              'From non-custodial copy trading and Callex sync to market analysis and commission tools. Every service shows its real status, and upcoming ones are marked “Coming soon”.'
            )}
            action={
              <button
                type="button"
                onClick={() => go('affiliate')}
                className={BTN_PRIMARY}
              >
                <Landmark className="h-4 w-4" />
                <span>{L('مشاهده خدمات', 'View Services')}</span>
                <ArrowIcon className="h-4 w-4" />
              </button>
            }
          />

          <div className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {financialServices.map((service, index) => {
              const Icon = service.icon;
              const isLive = service.status === 'live';
              const code = 'SVC-' + ('0' + (index + 1)).slice(-2);
              const corner = isLive ? 'border-cyan-400/55' : 'border-violet-400/45';
              return (
                <motion.article
                  key={service.id}
                  initial={{ opacity: 0, y: 24 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.45, delay: index * 0.05, ease: 'easeOut' }}
                  className={cx(
                    'group relative flex flex-col overflow-hidden rounded-xl border bg-[#080C17]/85 p-5 backdrop-blur-sm transition-all duration-300 sm:p-6',
                    isLive
                      ? 'border-cyan-400/15 hover:border-cyan-400/35 hover:shadow-[0_0_44px_-14px_rgba(34,211,238,0.4)]'
                      : 'border-violet-400/10 hover:border-violet-400/30'
                  )}
                >
                  {/* HUD corner brackets */}
                  <span aria-hidden="true" className={cx('pointer-events-none absolute start-0 top-0 h-3.5 w-3.5 border-s-2 border-t-2', corner)} />
                  <span aria-hidden="true" className={cx('pointer-events-none absolute end-0 top-0 h-3.5 w-3.5 border-e-2 border-t-2', corner)} />
                  <span aria-hidden="true" className={cx('pointer-events-none absolute bottom-0 start-0 h-3.5 w-3.5 border-b-2 border-s-2', corner)} />
                  <span aria-hidden="true" className={cx('pointer-events-none absolute bottom-0 end-0 h-3.5 w-3.5 border-b-2 border-e-2', corner)} />
                  {isLive && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-cyan-400/60 to-transparent"
                    />
                  )}

                  <div className="relative flex items-center justify-between gap-3">
                    <span
                      className={cx(
                        'flex h-11 w-11 items-center justify-center rounded-lg border',
                        TONE_TILE[service.tone]
                      )}
                    >
                      <Icon className="h-5 w-5" />
                    </span>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[10px] font-bold text-slate-500">{code}</span>
                      {isLive ? (
                        <span className="inline-flex items-center gap-1.5 rounded border border-emerald-400/25 bg-emerald-400/10 px-2 py-1 font-mono text-[10px] font-bold tracking-wide text-emerald-300">
                          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.9)]" />
                          {L('فعال', 'LIVE')}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded border border-violet-400/25 bg-violet-500/10 px-2 py-1 font-mono text-[10px] font-bold tracking-wide text-violet-200">
                          <Clock className="h-3 w-3" />
                          {L('به‌زودی', 'SOON')}
                        </span>
                      )}
                    </div>
                  </div>

                  <h3 className="relative mt-5 text-base font-black leading-7 text-white sm:text-lg">
                    {service.title}
                  </h3>
                  <p className="relative mt-2.5 flex-1 text-xs leading-7 text-slate-400 sm:text-[13px]">
                    {service.description}
                  </p>

                  <button
                    type="button"
                    onClick={service.onClick}
                    className={cx(
                      'relative mt-6 inline-flex w-full cursor-pointer items-center justify-between gap-2 rounded-lg border px-4 py-3 text-[11px] font-bold transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70',
                      isLive
                        ? 'border-cyan-400/20 bg-cyan-400/[0.06] text-cyan-200 hover:border-cyan-400/40 hover:bg-cyan-400/[0.14]'
                        : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-violet-400/30 hover:bg-violet-400/[0.08] hover:text-white'
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <span className={cx('font-mono', isLive ? 'text-cyan-400' : 'text-violet-300')}>{'>'}</span>
                      <span>{service.actionLabel}</span>
                    </span>
                    <ArrowIcon className="h-3.5 w-3.5 shrink-0" />
                  </button>
                </motion.article>
              );
            })}
          </div>

          <p className="mx-auto mt-7 flex max-w-3xl items-start justify-center gap-2 text-center text-[11px] leading-6 text-slate-500">
            <Info className="mt-1 h-3.5 w-3.5 shrink-0" />
            <span>
              {L(
                'وضعیت خدمات به‌صورت شفاف مشخص شده است؛ خدمات دارای نشان «به‌زودی» هنوز راه‌اندازی نشده‌اند و هرگونه راه‌اندازی به‌صورت رسمی اطلاع‌رسانی خواهد شد.',
                'Service status is shown transparently; items marked “Coming soon” are not live yet, and any launch will be announced officially.'
              )}
            </span>
          </p>
        </div>
        </SectionIntro>
      </section>

      {/* ═══════════════════════════════════════════════════════
          4. WEB3 ECOSYSTEM (roadmap only — nothing live)
          ═══════════════════════════════════════════════════════ */}
      <section id="web3" className="relative scroll-mt-24 overflow-hidden py-16 sm:py-24">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -end-24 top-10 h-[360px] w-[360px] rounded-full bg-violet-600/15 blur-[120px]" />
          <div className="absolute -start-24 bottom-0 h-[320px] w-[320px] rounded-full bg-cyan-500/10 blur-[120px]" />
        </div>

        <SectionIntro>
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <HomeSectionHeading
            eyebrow={L('اکوسیستم Web3', 'Web3 Ecosystem')}
            icon={Orbit}
            accent="violet"
            title={L(
              'نگاهی به آینده‌ای غیرمتمرکز',
              'A look toward a decentralized future'
            )}
            description={L(
              'اکوسیستم Web3 آکادمی تیجکس (Tgex Academy) در مرحله بررسی و نقشه راه است. حوزه‌های زیر چشم‌انداز ما را نشان می‌دهند و هنوز هیچ سرویس Web3 عملیاتی ارائه نمی‌شود.',
              'The Tgex Academy Web3 ecosystem is at the evaluation and roadmap stage. The areas below show our vision, and no live Web3 service is offered yet.'
            )}
            action={
              <button
                type="button"
                onClick={() => openRoadmap('web3')}
                className={BTN_VIOLET}
              >
                <Orbit className="h-4 w-4" />
                <span>{L('کاوش اکوسیستم Web3', 'Explore the Web3 Ecosystem')}</span>
                <ArrowIcon className="h-4 w-4" />
              </button>
            }
          />

          <div className="mt-10 grid gap-5 lg:grid-cols-12">
            {/* Orbit visual */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.5, ease: 'easeOut' }}
              className="relative flex min-h-[340px] flex-col justify-between overflow-hidden rounded-[2rem] border border-violet-400/15 bg-gradient-to-br from-violet-950/40 via-[#080B1A] to-cyan-950/30 p-6 sm:p-8 lg:col-span-5"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 opacity-[0.16]"
                style={{
                  backgroundImage:
                    'radial-gradient(circle, rgba(196,181,253,0.7) 1px, transparent 1px)',
                  backgroundSize: '22px 22px',
                  maskImage:
                    'radial-gradient(ellipse at 50% 35%, black 15%, transparent 70%)',
                  WebkitMaskImage:
                    'radial-gradient(ellipse at 50% 35%, black 15%, transparent 70%)',
                }}
              />

              <div className="relative mx-auto flex h-56 w-full max-w-[300px] items-center justify-center">
                <div
                  aria-hidden="true"
                  className="absolute h-40 w-40 rounded-full bg-violet-600/25 blur-3xl"
                />
                <div
                  aria-hidden="true"
                  className="absolute h-52 w-52 rounded-full border border-violet-400/15"
                />
                <div
                  aria-hidden="true"
                  className="absolute h-40 w-40 rounded-full border border-cyan-400/15"
                />
                <div
                  aria-hidden="true"
                  className="absolute h-28 w-28 rounded-full border border-white/10"
                />
                <motion.div
                  aria-hidden="true"
                  className="absolute h-52 w-52"
                  animate={prefersReducedMotion ? undefined : { rotate: 360 }}
                  transition={{ duration: 28, repeat: Infinity, ease: 'linear' }}
                >
                  <span className="absolute left-1/2 top-0 h-2.5 w-2.5 -translate-x-1/2 rounded-full bg-cyan-300 shadow-[0_0_18px_rgba(103,232,249,0.9)]" />
                </motion.div>
                <motion.div
                  aria-hidden="true"
                  className="absolute h-40 w-40"
                  animate={prefersReducedMotion ? undefined : { rotate: -360 }}
                  transition={{ duration: 20, repeat: Infinity, ease: 'linear' }}
                >
                  <span className="absolute bottom-0 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-violet-300 shadow-[0_0_16px_rgba(196,181,253,0.9)]" />
                </motion.div>
                <div className="relative z-10 flex h-20 w-20 items-center justify-center rounded-[1.6rem] border border-violet-300/30 bg-gradient-to-br from-violet-600/40 via-blue-600/30 to-cyan-500/25 text-white shadow-2xl shadow-violet-900/40">
                  <Globe className="h-9 w-9" />
                </div>
              </div>

              <div className="relative">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1 text-[10px] font-bold text-violet-200">
                  <Clock className="h-3 w-3" />
                  {L('در نقشه راه · به‌زودی', 'On the roadmap · Coming soon')}
                </span>
                <h3 className="mt-3 text-lg font-black text-white sm:text-xl">
                  {L(
                    'ساخته‌شده برای آینده‌ای غیرمتمرکز',
                    'Built for a decentralized future'
                  )}
                </h3>
                <p className="mt-2 text-xs leading-6 text-slate-400">
                  {L(
                    'این بخش صرفاً چشم‌انداز اکوسیستم Web3 را نشان می‌دهد؛ هیچ محصول یا سرویس Web3 در حال حاضر فعال نیست.',
                    'This section only illustrates the Web3 ecosystem vision; no Web3 product or service is live today.'
                  )}
                </p>
              </div>
            </motion.div>

            {/* Roadmap areas — vertical milestone timeline */}
            <ol className="relative space-y-6 lg:col-span-7">
              {web3Areas.map((area, index) => {
                const Icon = area.icon;
                return (
                  <li key={area.title} className="relative flex gap-4 sm:gap-5">
                    {index < web3Areas.length - 1 && (
                      <span
                        aria-hidden="true"
                        className="absolute start-[21px] top-12 bottom-[-1.5rem] w-0.5 bg-gradient-to-b from-violet-400/50 via-cyan-400/25 to-transparent"
                      />
                    )}
                    <motion.span
                      initial={{ opacity: 0, scale: 0.85 }}
                      whileInView={{ opacity: 1, scale: 1 }}
                      viewport={{ once: true, amount: 0.5 }}
                      transition={{ duration: 0.35, delay: index * 0.05 }}
                      className="relative z-10 flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-violet-400/30 bg-[#0A0A1A] text-violet-300"
                    >
                      <Icon className="h-5 w-5" />
                    </motion.span>
                    <motion.div
                      initial={{ opacity: 0, x: isRtl ? 22 : -22 }}
                      whileInView={{ opacity: 1, x: 0 }}
                      viewport={{ once: true, amount: 0.3 }}
                      transition={{ duration: 0.45, delay: index * 0.05, ease: 'easeOut' }}
                      className="min-w-0 flex-1 rounded-2xl border border-white/[0.06] bg-white/[0.02] p-4 transition-colors duration-300 hover:border-violet-400/30 hover:bg-white/[0.035] sm:p-5"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] font-bold tracking-wide text-violet-300/75">
                          {L('فاز', 'PHASE')} {faDigits(index + 1, isFa)}
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/20 bg-violet-500/[0.08] px-2 py-0.5 text-[9.5px] font-bold text-violet-200">
                          <Clock className="h-2.5 w-2.5" />
                          {L('به‌زودی', 'Coming soon')}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-base font-black text-white">{area.title}</h3>
                      <p className="mt-1.5 text-xs leading-6 text-slate-400">{area.desc}</p>
                    </motion.div>
                  </li>
                );
              })}
            </ol>
          </div>
        </div>
        </SectionIntro>
      </section>

      {/* ═══════════════════════════════════════════════════════
          5. Tgex Academy AI (in development)
          ═══════════════════════════════════════════════════════ */}
      <section
        id="ai"
        className="relative scroll-mt-24 overflow-hidden border-y border-white/[0.05] bg-gradient-to-b from-[#060815] via-[#070A18] to-[#05070A] py-16 sm:py-24"
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -start-20 top-16 h-[360px] w-[360px] rounded-full bg-violet-600/15 blur-[120px]" />
          <div className="absolute -end-24 bottom-10 h-[320px] w-[320px] rounded-full bg-cyan-500/10 blur-[120px]" />
        </div>

        <SectionIntro>
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <HomeSectionHeading
            eyebrow={L('هوش مصنوعی Tgex Academy', 'Tgex Academy AI')}
            icon={BrainCircuit}
            accent="violet"
            title={L(
              'دستیار هوشمند؛ همراه شما در یادگیری و تحلیل',
              'An intelligent assistant for learning and analysis'
            )}
            description={L(
              'هوش مصنوعی Tgex Academy AI در حال توسعه است تا به‌عنوان دستیار آموزشی، راهنمای محصولات و تحلیل‌گر عملکرد در کنار اعضای آکادمی تیجکس (Tgex Academy) باشد. این قابلیت هنوز راه‌اندازی نشده است.',
              'Tgex Academy AI is under development as a learning assistant, product guide and performance-analysis companion for members of Tgex Academy. It is not live yet.'
            )}
          />

          <div className="mt-10 grid items-center gap-6 lg:grid-cols-12 lg:gap-8">
            {/* Planned capabilities + CTA — rendered as an assistant conversation */}
            <div className="space-y-3.5 lg:col-span-5">
              {aiFeatures.map((feature, index) => {
                const Icon = feature.icon;
                return (
                  <motion.div
                    key={feature.title}
                    initial={{ opacity: 0, y: 18 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.45, delay: index * 0.08, ease: 'easeOut' }}
                    className="flex items-start gap-3"
                  >
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-violet-400/30 bg-gradient-to-br from-violet-600/40 to-cyan-500/20 text-violet-200">
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1 rounded-2xl rounded-ss-sm border border-violet-400/15 bg-violet-500/[0.06] p-3.5 sm:p-4">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] font-bold tracking-wide text-violet-300/80">
                          Tgex&nbsp;AI
                        </span>
                        <span className="inline-flex items-center gap-1 rounded-full border border-violet-400/20 bg-violet-500/10 px-2 py-0.5 text-[9.5px] font-bold text-violet-200">
                          <Clock className="h-2.5 w-2.5" />
                          {L('به‌زودی', 'Coming soon')}
                        </span>
                      </div>
                      <h3 className="mt-1.5 text-sm font-black text-white">{feature.title}</h3>
                      <p className="mt-1 text-xs leading-6 text-slate-400">{feature.desc}</p>
                    </div>
                  </motion.div>
                );
              })}

              {/* Typing indicator */}
              <motion.div
                initial={{ opacity: 0 }}
                whileInView={{ opacity: 1 }}
                viewport={{ once: true, amount: 0.6 }}
                transition={{ duration: 0.4, delay: 0.2 }}
                className="flex items-center gap-3"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-violet-400/30 bg-gradient-to-br from-violet-600/40 to-cyan-500/20 text-violet-200">
                  <Bot className="h-4 w-4" />
                </span>
                <span className="flex items-center gap-1.5 rounded-2xl rounded-ss-sm border border-violet-400/15 bg-violet-500/[0.06] px-4 py-3.5">
                  {[0, 1, 2].map((dot) => (
                    <span
                      key={dot}
                      className="h-1.5 w-1.5 rounded-full bg-violet-300/80 animate-bounce"
                      style={{ animationDelay: `${dot * 150}ms` }}
                    />
                  ))}
                </span>
              </motion.div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => openRoadmap('ai')}
                  className={`${BTN_VIOLET} w-full sm:w-auto`}
                >
                  <Sparkles className="h-4 w-4" />
                  <span>{L('تجربه Tgex Academy AI', 'Experience Tgex Academy AI')}</span>
                  <ArrowIcon className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Concept preview */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
              className="relative lg:col-span-7"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-8 top-1/2 -z-10 h-[70%] -translate-y-1/2 rounded-full bg-gradient-to-tr from-violet-600/25 via-indigo-500/15 to-cyan-500/20 blur-[80px]"
              />
              <AiPreviewMock isFa={isFa} dir={dir} />
            </motion.div>
          </div>
        </div>
        </SectionIntro>
      </section>

      {/* ═══════════════════════════════════════════════════════
          6. PARTNERSHIP & NETWORK GROWTH (brief banner)
          ═══════════════════════════════════════════════════════ */}
      <section id="partnership" className="relative scroll-mt-24 py-12 sm:py-16">
        <SectionIntro>
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="relative overflow-hidden rounded-[2rem] border border-cyan-400/15 bg-gradient-to-br from-[#081226] via-[#070B18] to-[#0B0A20] p-7 shadow-2xl shadow-blue-950/30 sm:p-10 lg:p-12">
            <div aria-hidden="true" className="pointer-events-none absolute inset-0">
              <div className="absolute -end-16 -top-20 h-64 w-64 rounded-full bg-cyan-500/15 blur-[90px]" />
              <div className="absolute -bottom-24 -start-10 h-64 w-64 rounded-full bg-violet-600/15 blur-[90px]" />
              <Network className="absolute -bottom-8 end-4 h-56 w-56 text-white/[0.035]" />
            </div>

            <div className="relative grid gap-8 lg:grid-cols-12 lg:items-center">
              <div className="lg:col-span-8">
                <span className="inline-flex items-center gap-2 rounded-full border border-cyan-400/25 bg-cyan-400/[0.08] px-3.5 py-1.5 text-[11px] font-bold text-cyan-200 sm:text-xs">
                  <Handshake className="h-3.5 w-3.5" />
                  {L('همکاری در فروش', 'Affiliate Program')}
                </span>

                <h2 className="mt-4 text-2xl font-black leading-[1.4] text-white sm:text-3xl">
                  {L(
                    'فرصت همکاری و توسعه شبکه',
                    'Partnership & Network Growth Opportunity'
                  )}
                </h2>

                <p className="mt-3.5 max-w-3xl text-sm leading-8 text-slate-400">
                  {L(
                    'اگر می‌خواهید آکادمی تیجکس (Tgex Academy) را به دیگران معرفی کنید، برنامه همکاری در فروش با کد معرف اختصاصی، شبکه ۲۰ لایه (سطوح A تا T) و رتبه‌های لیدری در دسترس است. کمیسیون شبکه بر پایه سود واقعی معاملات بسته‌شده محاسبه می‌شود؛ نه صرفاً واریز.',
                    'If you would like to introduce Tgex Academy to others, the affiliate program offers a personal referral code, a 20-layer network (levels A to T) and leadership ranks. Network commissions are calculated on the realized profit of closed trades — not merely on deposits.'
                  )}
                </p>

                <ul className="mt-6 flex flex-wrap gap-2.5">
                  {partnershipFacts.map((fact) => {
                    const Icon = fact.icon;
                    return (
                      <li
                        key={fact.label}
                        className="inline-flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-white/[0.035] px-3.5 py-2 text-[11px] font-bold text-slate-200"
                      >
                        <Icon className="h-3.5 w-3.5 text-cyan-300" />
                        {fact.label}
                      </li>
                    );
                  })}
                </ul>

                <p className="mt-5 flex items-start gap-2 text-[11px] leading-6 text-slate-500">
                  <Info className="mt-1 h-3.5 w-3.5 shrink-0" />
                  <span>
                    {L(
                      'کمیسیون شبکه بر پایه سود واقعی معاملات بسته‌شده محاسبه می‌شود و هیچ درآمد یا سودی تضمین نمی‌شود.',
                      'Network commissions are based on realized profit of closed trades, and no income or profit is guaranteed.'
                    )}
                  </span>
                </p>
              </div>

              <div className="lg:col-span-4 lg:flex lg:justify-end">
                <button
                  type="button"
                  onClick={() => go('affiliate')}
                  className={`${BTN_PRIMARY} w-full sm:w-auto`}
                >
                  <Handshake className="h-4 w-4" />
                  <span>{L('آشنایی با فرصت همکاری', 'Explore the Partnership')}</span>
                  <ArrowIcon className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>
        </div>
        </SectionIntro>
      </section>

      {/* ═══════════════════════════════════════════════════════
          7. USER DASHBOARD PREVIEW (schematic)
          ═══════════════════════════════════════════════════════ */}
      <section
        id="dashboard-preview"
        className="relative scroll-mt-24 overflow-hidden border-y border-white/[0.05] bg-gradient-to-b from-[#050912] via-[#060A15] to-[#05070A] py-16 sm:py-24"
      >
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute -start-24 top-24 h-[340px] w-[340px] rounded-full bg-blue-600/10 blur-[120px]" />
          <div className="absolute -end-20 bottom-10 h-[300px] w-[300px] rounded-full bg-cyan-500/10 blur-[120px]" />
        </div>

        <SectionIntro>
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <HomeSectionHeading
            eyebrow={L('پنل کاربران', 'User Dashboard')}
            icon={LayoutDashboard}
            accent="cyan"
            title={L(
              'همه‌چیز در یک پنل کاربری یکپارچه',
              'Everything in one integrated user dashboard'
            )}
            description={L(
              'نمای کلی حساب کلکس، درآمدها، برداشت‌ها، شبکه، رتبه و امنیت حساب را در یک داشبورد مدیریت کنید. تصویر روبه‌رو یک پیش‌نمایش شماتیک از بخش‌های واقعی پنل است؛ برای مشاهده اطلاعات حساب خود وارد شوید.',
              'Manage your Callex overview, earnings, withdrawals, network, rank and account security in one dashboard. The panel beside it is a schematic preview of real dashboard sections; sign in to see your own data.'
            )}
            action={
              <button
                type="button"
                onClick={() => go('dashboard')}
                className={BTN_PRIMARY}
              >
                <LayoutDashboard className="h-4 w-4" />
                <span>{L('ورود به پنل کاربری', 'Open User Dashboard')}</span>
                <ArrowIcon className="h-4 w-4" />
              </button>
            }
          />

          <div className="mt-10 grid items-center gap-6 lg:grid-cols-12 lg:gap-8">
            {/* Real dashboard features — KPI tiles with mini sparklines */}
            <div className="space-y-3.5 lg:col-span-5">
              {dashboardFeatures.map((feature, index) => {
                const Icon = feature.icon;
                const bars = [9, 14, 7, 17, 11, 15];
                return (
                  <motion.div
                    key={feature.title}
                    initial={{ opacity: 0, y: 18 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: 0.2 }}
                    transition={{ duration: 0.45, delay: index * 0.05, ease: 'easeOut' }}
                    className="group relative overflow-hidden rounded-2xl border border-white/[0.07] bg-white/[0.025] p-4 transition-colors duration-300 hover:border-cyan-400/30 hover:bg-white/[0.04] sm:p-5"
                  >
                    <div className="flex items-center gap-3">
                      <span
                        className={cx(
                          'flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border',
                          TONE_TILE[feature.tone]
                        )}
                      >
                        <Icon className="h-5 w-5" />
                      </span>
                      <h3 className="min-w-0 flex-1 text-sm font-black leading-6 text-white">
                        {feature.title}
                      </h3>
                      <span aria-hidden="true" className="flex h-5 items-end gap-0.5">
                        {bars.map((_, i) => (
                          <span
                            key={i}
                            className="w-1 rounded-full bg-gradient-to-t from-cyan-500/20 to-cyan-300/80"
                            style={{ height: `${bars[(i + index) % bars.length]}px` }}
                          />
                        ))}
                      </span>
                    </div>
                    <p className="mt-2 text-xs leading-6 text-slate-400">{feature.desc}</p>
                  </motion.div>
                );
              })}
            </div>

            {/* Schematic dashboard mock */}
            <motion.div
              initial={{ opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.15 }}
              transition={{ duration: 0.55, ease: 'easeOut' }}
              className="relative lg:col-span-7"
            >
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-8 top-1/2 -z-10 h-[70%] -translate-y-1/2 rounded-full bg-gradient-to-tr from-blue-600/25 via-cyan-500/15 to-violet-600/20 blur-[80px]"
              />
              <DashboardPreviewMock isFa={isFa} dir={dir} />
            </motion.div>
          </div>
        </div>
        </SectionIntro>
      </section>

      {/* ═══════════════════════════════════════════════════════
          8. TRUST & COMMUNICATION
          ═══════════════════════════════════════════════════════ */}
      <section id="trust" className="relative scroll-mt-24 overflow-hidden py-16 sm:py-24">
        <div aria-hidden="true" className="pointer-events-none absolute inset-0">
          <div className="absolute left-1/2 top-0 h-[360px] w-[760px] -translate-x-1/2 rounded-full bg-emerald-500/[0.06] blur-[130px]" />
          <div className="absolute -end-24 bottom-10 h-[300px] w-[300px] rounded-full bg-cyan-500/10 blur-[110px]" />
        </div>

        <SectionIntro>
        <div className="relative mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <HomeSectionHeading
            align="center"
            eyebrow={L('اعتماد و ارتباط', 'Trust & Contact')}
            icon={ShieldCheck}
            accent="emerald"
            title={L(
              'شفافیت، امنیت و پشتیبانی در کنار شما',
              'Transparency, security and support beside you'
            )}
            description={L(
              'قوانین، افشای ریسک، حریم خصوصی و مسیرهای ارتباطی ما شفاف و در دسترس است. برای ثبت تیکت پشتیبانی وارد حساب کاربری شوید یا از طریق ایمیل با ما در تماس باشید.',
              'Our terms, risk disclosure, privacy policy and contact channels are clear and accessible. Sign in to submit a support ticket, or reach us by email.'
            )}
            action={
              <button
                type="button"
                onClick={() => go('contact')}
                className={BTN_PRIMARY}
              >
                <Headset className="h-4 w-4" />
                <span>{L('ارتباط با ما', 'Contact Us')}</span>
                <ArrowIcon className="h-4 w-4" />
              </button>
            }
          />

          <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {trustCards.map((card, index) => {
              const Icon = card.icon;
              return (
                <motion.a
                  key={card.title}
                  href={pageHref(card.page)}
                  onClick={(event) => {
                    event.preventDefault();
                    go(card.page);
                  }}
                  initial={{ opacity: 0, y: 20 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: 0.2 }}
                  transition={{ duration: 0.45, delay: index * 0.05, ease: 'easeOut' }}
                  className="group relative flex flex-col rounded-2xl border border-white/[0.07] bg-gradient-to-b from-white/[0.05] to-white/[0.015] p-5 pt-6 transition-all duration-300 hover:-translate-y-1 hover:border-cyan-400/30 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/60 sm:p-6 sm:pt-6"
                >
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 top-0 h-1 rounded-t-2xl bg-gradient-to-r from-transparent via-cyan-400/50 to-transparent opacity-70 transition-opacity duration-300 group-hover:opacity-100"
                  />
                  <span
                    className={cx(
                      'absolute -top-4 end-5 flex h-9 w-9 items-center justify-center rounded-full border-4 border-[#05070A] shadow-lg',
                      TONE_TILE[card.tone]
                    )}
                  >
                    <Icon className="h-4 w-4" />
                  </span>
                  <h3 className="mt-1 pe-10 text-base font-black text-white">{card.title}</h3>
                  <p className="mt-2 flex-1 text-xs leading-6 text-slate-400">{card.desc}</p>
                  <span className="mt-4 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-2.5 text-[11px] font-bold text-cyan-300 transition-colors group-hover:border-cyan-400/30 group-hover:bg-cyan-400/[0.08] group-hover:text-cyan-200">
                    <span>{card.cta}</span>
                    <ArrowIcon className="h-3.5 w-3.5" />
                  </span>
                </motion.a>
              );
            })}
          </div>

          <p className="mx-auto mt-6 flex max-w-2xl items-start justify-center gap-2 text-center text-[11px] leading-6 text-slate-500">
            <Info className="mt-1 h-3.5 w-3.5 shrink-0" />
            <span>
              {L(
                'برای ثبت تیکت پشتیبانی باید وارد حساب کاربری شوید؛ در غیر این صورت به صفحه ثبت‌نام هدایت می‌شوید.',
                'Submitting a support ticket requires signing in; otherwise you will be redirected to the sign-up page.'
              )}
            </span>
          </p>
        </div>
        </SectionIntro>
      </section>

      {/* ═══════════════════════════════════════════════════════
          9. FAQ — one featured question per category + link to /faq
          ═══════════════════════════════════════════════════════ */}
      <HomeFaqSection onNavigate={go} />

      {/* Roadmap / coming-soon modal */}
      <RoadmapModal
        content={roadmapContent}
        onClose={closeRoadmap}
        onContact={handleRoadmapContact}
        isRtl={isRtl}
        isFa={isFa}
      />
    </div>
  );
};
