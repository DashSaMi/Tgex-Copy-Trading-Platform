import React from 'react';
import type { LucideIcon } from 'lucide-react';

export type HomeAccent = 'blue' | 'cyan' | 'violet' | 'emerald' | 'amber';

const ACCENT_STYLES: Record<HomeAccent, { pill: string; icon: string; line: string }> = {
  blue: {
    pill: 'border-blue-400/25 bg-blue-500/10 text-blue-200',
    icon: 'text-blue-300',
    line: 'from-blue-400/70 via-cyan-400/40 to-transparent',
  },
  cyan: {
    pill: 'border-cyan-400/25 bg-cyan-400/10 text-cyan-200',
    icon: 'text-cyan-300',
    line: 'from-cyan-400/70 via-sky-400/40 to-transparent',
  },
  violet: {
    pill: 'border-violet-400/25 bg-violet-500/10 text-violet-200',
    icon: 'text-violet-300',
    line: 'from-violet-400/70 via-fuchsia-400/35 to-transparent',
  },
  emerald: {
    pill: 'border-emerald-400/25 bg-emerald-500/10 text-emerald-200',
    icon: 'text-emerald-300',
    line: 'from-emerald-400/70 via-cyan-400/35 to-transparent',
  },
  amber: {
    pill: 'border-amber-400/25 bg-amber-500/10 text-amber-200',
    icon: 'text-amber-300',
    line: 'from-amber-400/70 via-orange-400/35 to-transparent',
  },
};

interface HomeSectionHeadingProps {
  eyebrow: string;
  icon: LucideIcon;
  title: React.ReactNode;
  description?: React.ReactNode;
  accent?: HomeAccent;
  align?: 'start' | 'center';
  action?: React.ReactNode;
}

/**
 * Shared section heading for the ecosystem homepage. Keeps eyebrow pills,
 * headline scale and layout consistent across all nine sections. Entrance
 * animation is handled once per section by `SectionIntro`.
 */
export const HomeSectionHeading: React.FC<HomeSectionHeadingProps> = ({
  eyebrow,
  icon: Icon,
  title,
  description,
  accent = 'blue',
  align = 'start',
  action,
}) => {
  const styles = ACCENT_STYLES[accent];
  const centered = align === 'center';

  return (
    <div
      className={`flex flex-col gap-6 ${
        centered ? 'items-center text-center' : 'lg:flex-row lg:items-end lg:justify-between'
      }`}
    >
      <div className={centered ? 'mx-auto max-w-3xl' : 'max-w-3xl'}>
        <span
          className={`inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[11px] font-bold sm:text-xs ${styles.pill}`}
        >
          <Icon className={`h-3.5 w-3.5 ${styles.icon}`} />
          {eyebrow}
        </span>
        <h2 className="mt-4 text-[1.55rem] font-black leading-[1.5] tracking-tight text-white sm:text-[2.05rem] sm:leading-[1.4] lg:text-[2.4rem]">
          {title}
        </h2>
        <span
          aria-hidden="true"
          className={`mt-4 block h-[3px] w-16 rounded-full bg-gradient-to-r ${styles.line} ${
            centered ? 'mx-auto' : ''
          }`}
        />
        {description && (
          <p
            className={`mt-4 text-[13px] leading-7 text-slate-400 sm:text-[15px] sm:leading-8 ${
              centered ? 'mx-auto max-w-2xl' : 'max-w-2xl'
            }`}
          >
            {description}
          </p>
        )}
      </div>
      {action && (
        <div className="w-full shrink-0 sm:w-auto [&>a]:w-full [&>button]:w-full sm:[&>a]:w-auto sm:[&>button]:w-auto">
          {action}
        </div>
      )}
    </div>
  );
};

export const cx = (...classes: Array<string | false | null | undefined>): string =>
  classes.filter(Boolean).join(' ');
