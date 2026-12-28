import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Clock, Headset, Info, X } from 'lucide-react';

export interface RoadmapModalItem {
  title: string;
  description: string;
  statusLabel: string;
}

export interface RoadmapModalContent {
  kicker: string;
  title: string;
  description: string;
  note?: string;
  items: RoadmapModalItem[];
}

interface RoadmapModalProps {
  content: RoadmapModalContent | null;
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
  content,
  onClose,
  onContact,
  isRtl,
  isFa,
}) => {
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
