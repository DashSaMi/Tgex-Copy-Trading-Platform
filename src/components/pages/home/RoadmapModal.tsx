import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Clock, Headset, Info, X } from 'lucide-react';

export interface RoadmapModalItem {
  title: string;
  description: string;
  statusLabel: string;
}

export type RoadmapKind = 'portfolios' | 'signals' | 'web3' | 'ai';

export interface RoadmapModalContent {
  kicker: string;
  title: string;
  description: string;
  note?: string;
  items: RoadmapModalItem[];
}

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

interface RoadmapModalProps {
  kind: RoadmapKind | null;
  onClose: () => void;
  onContact: () => void;
  isRtl: boolean;
  isFa: boolean;
}

/**
 * Honest "planned / coming soon" dialog used for services that are on the
 * roadmap but not implemented yet (investment portfolios, signals, Web3, AI).
 * Every CTA in those sections opens this dialog instead of pretending the
 * feature is live.
 */
export const RoadmapModal: React.FC<RoadmapModalProps> = ({
  kind,
  onClose,
  onContact,
  isRtl,
  isFa,
}) => {
  const content = kind ? getRoadmapContent(kind, isFa) : null;
  const isOpen = Boolean(content);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (typeof document === 'undefined') return null;

  const ArrowIcon = isRtl ? ArrowLeft : ArrowRight;

  return createPortal(
    <AnimatePresence>
      {content && (
        <motion.div
          key="roadmap-modal"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-[140] flex items-end justify-center p-0 sm:items-center sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-labelledby="roadmap-modal-title"
          aria-describedby="roadmap-modal-description"
          dir={isRtl ? 'rtl' : 'ltr'}
        >
          <button
            type="button"
            aria-label={isFa ? 'بستن پنجره' : 'Close dialog'}
            onClick={onClose}
            className="absolute inset-0 h-full w-full cursor-default bg-[#02040A]/80 backdrop-blur-sm"
            tabIndex={-1}
          />

          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 18, scale: 0.98 }}
            transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
            className="relative max-h-[88vh] w-full overflow-y-auto rounded-t-[1.75rem] border border-white/10 bg-gradient-to-b from-[#0D1328] via-[#080C19] to-[#05070F] p-6 text-slate-100 shadow-2xl shadow-black/60 sm:max-w-xl sm:rounded-[1.75rem] sm:p-7"
          >
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -top-24 end-0 h-56 w-56 rounded-full bg-violet-600/20 blur-[90px]"
            />

            <div className="relative flex items-start justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-violet-400/25 bg-violet-500/15 text-violet-200">
                  <Clock className="h-5 w-5" />
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1 text-[10px] font-bold text-violet-200">
                  {content.kicker}
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label={isFa ? 'بستن' : 'Close'}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.04] text-slate-400 transition hover:border-white/20 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <h2
              id="roadmap-modal-title"
              className="relative mt-5 text-lg font-black leading-8 text-white sm:text-xl"
            >
              {content.title}
            </h2>
            <p
              id="roadmap-modal-description"
              className="relative mt-2.5 text-xs leading-7 text-slate-400 sm:text-[13px]"
            >
              {content.description}
            </p>

            {content.note && (
              <div className="relative mt-4 flex items-start gap-2.5 rounded-2xl border border-amber-400/15 bg-amber-400/[0.06] p-3.5 text-[11px] leading-6 text-amber-100/85">
                <Info className="mt-1 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <p>{content.note}</p>
              </div>
            )}

            <ul className="relative mt-5 space-y-3">
              {content.items.map((item) => (
                <li
                  key={item.title}
                  className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-white">{item.title}</h3>
                    <span className="rounded-full border border-violet-400/20 bg-violet-500/10 px-2.5 py-0.5 text-[10px] font-bold text-violet-200">
                      {item.statusLabel}
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs leading-6 text-slate-400">{item.description}</p>
                </li>
              ))}
            </ul>

            <div className="relative mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
              <button
                type="button"
                onClick={onClose}
                className="inline-flex cursor-pointer items-center justify-center rounded-2xl border border-white/10 bg-white/[0.03] px-5 py-3 text-xs font-bold text-slate-300 transition hover:border-white/20 hover:bg-white/[0.06] hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
              >
                {isFa ? 'متوجه شدم' : 'Got it'}
              </button>
              <button
                type="button"
                onClick={onContact}
                className="inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-blue-600 to-cyan-500 px-5 py-3 text-xs font-bold text-white shadow-lg shadow-blue-600/25 transition hover:brightness-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70"
              >
                <Headset className="h-4 w-4" />
                <span>{isFa ? 'ارتباط با پشتیبانی' : 'Contact support'}</span>
                <ArrowIcon className="h-3.5 w-3.5" />
              </button>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>,
    document.body
  );
};
