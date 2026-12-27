import React from 'react';
import { motion } from 'motion/react';
import {
  Bot,
  ChartNoAxesCombined,
  Clock,
  Compass,
  Info,
  Lock,
  Send,
  Sparkles,
} from 'lucide-react';

/**
 * Illustrative concept preview for the planned Tgex Academy AI assistant.
 * Deliberately contains no responses, figures or data — only a labelled
 * interface mock so the section never implies the AI is already operational.
 */
export const AiPreviewMock: React.FC<{ isFa: boolean; dir: 'rtl' | 'ltr' }> = ({ isFa, dir }) => {
  const L = (fa: string, en: string) => (isFa ? fa : en);

  const modules = [
    { title: L('دستیار آموزشی', 'Learning assistant'), icon: Bot },
    { title: L('راهنمای محصولات', 'Product guide'), icon: Compass },
    { title: L('تحلیل عملکرد', 'Performance analysis'), icon: ChartNoAxesCombined },
  ];

  const chips = [
    L('خلاصه مفاهیم آموزشی', 'Summarize a learning topic'),
    L('راهنمای پنل کاربری', 'Dashboard guidance'),
    L('مرور عملکرد', 'Performance review'),
  ];

  return (
    <div
      dir={dir}
      className="relative overflow-hidden rounded-[1.75rem] border border-violet-400/20 bg-[#080B18]/95 shadow-2xl shadow-violet-950/30"
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 start-1/4 h-56 w-56 rounded-full bg-violet-600/20 blur-[90px]"
      />

      {/* Window bar */}
      <div className="relative flex items-center justify-between gap-3 border-b border-white/[0.07] bg-white/[0.025] px-4 py-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <div className="flex shrink-0 items-center gap-1.5" aria-hidden="true">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
          </div>
          <span className="truncate text-[11px] font-bold text-slate-300">
            {L('پیش‌نمایش مفهومی دستیار هوشمند', 'Concept preview of the AI assistant')}
          </span>
        </div>
        <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-violet-400/25 bg-violet-500/10 px-2.5 py-1 text-[10px] font-bold text-violet-200">
          <Clock className="h-3 w-3" />
          {L('به‌زودی', 'Coming soon')}
        </span>
      </div>

      <div className="relative grid sm:grid-cols-[178px_1fr]">
        {/* Module rail (desktop) */}
        <div className="hidden flex-col justify-between gap-4 border-e border-white/[0.06] bg-[#060914] p-3.5 sm:flex">
          <div className="space-y-2">
            <div className="px-1 text-[9.5px] font-bold text-slate-500">
              {L('ماژول‌های برنامه‌ریزی‌شده', 'Planned modules')}
            </div>
            {modules.map((module, index) => {
              const Icon = module.icon;
              return (
                <div
                  key={module.title}
                  className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-[10.5px] font-bold ${
                    index === 0
                      ? 'border-violet-400/25 bg-violet-500/[0.12] text-violet-100'
                      : 'border-transparent text-slate-400'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{module.title}</span>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-white/[0.07] bg-white/[0.03] p-3">
            <div className="flex items-center gap-1.5 text-[10px] font-bold text-violet-200">
              <Sparkles className="h-3 w-3" />
              {L('وضعیت توسعه', 'Development status')}
            </div>
            <p className="mt-1.5 text-[10px] leading-5 text-slate-500">
              {L('در حال توسعه — هنوز فعال نیست', 'In development — not live yet')}
            </p>
          </div>
        </div>

        {/* Chat mock */}
        <div className="flex min-h-[330px] flex-col p-4 sm:p-5">
          <div className="flex-1 space-y-4">
            {/* Sample question */}
            <div className="ms-auto max-w-[90%] sm:max-w-[80%]">
              <div className="mb-1.5 text-end text-[9.5px] font-bold text-slate-500">
                {L('پرسش نمونه', 'Sample question')}
              </div>
              <div className="rounded-2xl border border-blue-400/20 bg-blue-500/[0.12] px-4 py-3 text-[11.5px] leading-6 text-slate-200">
                {L(
                  'تفاوت کپی تریدینگ و مدیریت سبد سرمایه‌گذاری چیست؟',
                  'What is the difference between copy trading and portfolio management?'
                )}
              </div>
            </div>

            {/* Assistant placeholder */}
            <div className="flex max-w-[94%] items-start gap-2.5 sm:max-w-[88%]">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-violet-400/25 bg-violet-500/15 text-violet-200">
                <Bot className="h-4 w-4" />
              </span>
              <div className="min-w-0">
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-[9.5px] font-bold text-slate-500">
                  <span>{L('دستیار هوشمند Tgex Academy', 'Tgex Academy AI assistant')}</span>
                  <span className="rounded-full border border-violet-400/20 bg-violet-500/10 px-2 py-0.5 text-[9px] text-violet-200">
                    {L('به‌زودی', 'Soon')}
                  </span>
                </div>
                <div className="rounded-2xl border border-white/[0.08] bg-white/[0.035] px-4 py-3.5">
                  <div className="flex items-center gap-1.5" aria-hidden="true">
                    {[0, 1, 2].map((dot) => (
                      <motion.span
                        key={dot}
                        className="h-1.5 w-1.5 rounded-full bg-violet-300"
                        animate={{ opacity: [0.25, 1, 0.25], y: [0, -2, 0] }}
                        transition={{
                          duration: 1.2,
                          repeat: Infinity,
                          delay: dot * 0.16,
                          ease: 'easeInOut',
                        }}
                      />
                    ))}
                  </div>
                  <p className="mt-2.5 text-[11.5px] leading-6 text-slate-400">
                    {L(
                      'پاسخ‌گویی هوشمند به‌زودی فعال می‌شود؛ این پنجره فقط برای نمایش رابط کاربری آینده است.',
                      'AI responses will be enabled soon; this window only illustrates the future interface.'
                    )}
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Suggestion chips (non-interactive) */}
          <div className="mt-5 flex flex-wrap gap-2">
            {chips.map((chip) => (
              <span
                key={chip}
                className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.025] px-3 py-1.5 text-[10px] text-slate-400"
              >
                <Sparkles className="h-2.5 w-2.5 text-violet-300/70" />
                {chip}
              </span>
            ))}
          </div>

          {/* Disabled input */}
          <div className="mt-4 flex items-center gap-2 rounded-2xl border border-white/[0.08] bg-[#050811] px-4 py-2.5">
            <Lock className="h-3.5 w-3.5 shrink-0 text-slate-500" />
            <span className="flex-1 truncate text-[11px] text-slate-500">
              {L('پرسش خود را بنویسید... (به‌زودی)', 'Write your question... (coming soon)')}
            </span>
            <span
              aria-hidden="true"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/[0.04] text-slate-600"
            >
              <Send className="h-3.5 w-3.5" />
            </span>
          </div>
        </div>
      </div>

      {/* Honest disclaimer strip */}
      <div className="relative flex items-start gap-2 border-t border-white/[0.06] bg-amber-400/[0.04] px-4 py-2.5 text-[10.5px] leading-5 text-amber-100/80">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
        <span>
          {L(
            'این یک پیش‌نمایش مفهومی است؛ هوش مصنوعی هنوز فعال نشده و هیچ داده واقعی پردازش نمی‌شود.',
            'This is a concept preview; the AI is not live yet and no real data is processed.'
          )}
        </span>
      </div>
    </div>
  );
};
