import React from 'react';
import { motion } from 'motion/react';
import { ArrowLeft, ArrowRight, Globe, Sparkles } from 'lucide-react';
import { PageId } from '../../types';
import { useLanguage } from '../../context/LanguageContext';

interface Web3PageProps {
  onNavigate: (page: PageId) => void;
}

/**
 * وب ۳ (Web3) — intentionally minimal placeholder page. The section is on the
 * roadmap and only communicates that it is coming soon.
 */
export const Web3Page: React.FC<Web3PageProps> = ({ onNavigate }) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';

  return (
    <section
      dir={dir}
      className="relative flex min-h-[78vh] items-center justify-center overflow-hidden px-4 py-20 sm:px-6 lg:px-8"
    >
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-1/2 h-[520px] w-[520px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-violet-600/15 blur-[140px]" />
        <div className="absolute bottom-10 right-1/4 h-72 w-72 rounded-full bg-cyan-500/10 blur-[120px]" />
      </div>

      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
        className="relative w-full max-w-2xl rounded-[2rem] border border-white/10 bg-slate-950/80 p-8 text-center shadow-2xl shadow-black/40 backdrop-blur-xl sm:p-12"
      >
        <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-2xl border border-violet-400/30 bg-gradient-to-br from-violet-600/30 via-blue-600/20 to-cyan-500/20 text-violet-300 shadow-lg shadow-violet-900/30">
          <Globe className="h-7 w-7" />
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/25 bg-violet-500/10 px-3 py-1 text-[11px] font-bold text-violet-200">
          <Sparkles className="h-3.5 w-3.5" />
          {isFa ? 'به‌زودی' : 'Coming Soon'}
        </span>

        <h1 className="mt-5 text-3xl font-black tracking-tight text-white sm:text-4xl">
          {isFa ? 'وب ۳ (Web3)' : 'Web3'}
        </h1>

        <p className="mx-auto mt-4 max-w-md text-sm leading-7 text-slate-400">
          {isFa
            ? 'این بخش به‌زودی راه‌اندازی می‌شود.'
            : 'This section is coming soon.'}
        </p>

        <div className="mt-8 flex items-center justify-center gap-1.5">
          {[0, 1, 2].map((i) => (
            <motion.span
              key={i}
              className="h-1.5 w-1.5 rounded-full bg-violet-400"
              animate={{ opacity: [0.25, 1, 0.25], scale: [0.85, 1.1, 0.85] }}
              transition={{ duration: 1.4, repeat: Infinity, delay: i * 0.18, ease: 'easeInOut' }}
            />
          ))}
        </div>

        <button
          type="button"
          onClick={() => onNavigate('home')}
          className="mt-9 inline-flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-5 py-3 text-xs font-bold text-slate-200 transition hover:border-cyan-400/35 hover:bg-white/[0.07] hover:text-white"
        >
          {isFa ? <ArrowRight className="h-4 w-4" /> : <ArrowLeft className="h-4 w-4" />}
          <span>{isFa ? 'بازگشت به صفحه اصلی' : 'Back to Home'}</span>
        </button>
      </motion.div>
    </section>
  );
};
