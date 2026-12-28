import React from 'react';
import { motion } from 'motion/react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '../context/ThemeContext';
import { useLanguage } from '../context/LanguageContext';

interface ThemeToggleProps {
  variant?: 'navbar' | 'compact' | 'admin';
  className?: string;
}

/**
 * Light / dark mode switch. The knob slides between the sun and moon; the
 * whole site reacts through the `html.light` overrides in light-theme.css.
 */
export const ThemeToggle: React.FC<ThemeToggleProps> = ({ variant = 'navbar', className = '' }) => {
  const { isDark, toggleTheme } = useTheme();
  const { language } = useLanguage();
  const isFa = language === 'fa';

  const label = isDark
    ? isFa
      ? 'تغییر به حالت روشن'
      : 'Switch to light mode'
    : isFa
      ? 'تغییر به حالت تاریک'
      : 'Switch to dark mode';

  if (variant === 'compact') {
    return (
      <button
        type="button"
        onClick={toggleTheme}
        aria-label={label}
        aria-pressed={!isDark}
        title={label}
        className={`inline-flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-slate-900/90 text-slate-300 transition hover:border-blue-500/40 hover:text-white cursor-pointer ${className}`}
      >
        {isDark ? <Sun className="h-4 w-4 text-amber-300" /> : <Moon className="h-4 w-4 text-blue-500" />}
      </button>
    );
  }

  return (
    <button
      // Force LTR so the sun/moon order and the knob position stay physically
      // consistent even when the page is RTL (Persian). Without this the icons
      // flip in RTL and the knob lands on the wrong one.
      dir="ltr"
      type="button"
      onClick={toggleTheme}
      aria-label={label}
      aria-pressed={!isDark}
      title={label}
      className={`relative inline-flex items-center gap-0.5 rounded-xl border border-white/10 bg-slate-900/90 p-1 shadow-inner transition hover:border-blue-500/40 cursor-pointer ${
        variant === 'admin' ? 'h-9' : 'h-9'
      } ${className}`}
    >
      <span className="relative z-10 flex h-7 w-7 items-center justify-center rounded-lg">
        <Sun className={`h-3.5 w-3.5 transition-colors ${!isDark ? 'text-amber-500' : 'text-slate-500'}`} />
      </span>
      <span className="relative z-10 flex h-7 w-7 items-center justify-center rounded-lg">
        <Moon className={`h-3.5 w-3.5 transition-colors ${isDark ? 'text-blue-300' : 'text-slate-500'}`} />
      </span>
      <motion.span
        aria-hidden="true"
        className="absolute top-1 bottom-1 w-7 rounded-lg bg-blue-600/25 ring-1 ring-blue-500/40"
        initial={false}
        // Base position is the sun slot (left: 4px). Sliding right by 30px lands
        // the knob exactly on the moon slot (4 + 28 + 2 = 34px) in dark mode.
        animate={{ x: isDark ? 30 : 0 }}
        transition={{ type: 'spring', stiffness: 420, damping: 32 }}
        style={{ left: 4 }}
      />
    </button>
  );
};
