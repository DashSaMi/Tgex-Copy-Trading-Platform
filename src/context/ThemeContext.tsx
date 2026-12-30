import React, { createContext, useCallback, useContext, useEffect, useState, ReactNode } from 'react';

export type Theme = 'dark' | 'light';

interface ThemeContextType {
  theme: Theme;
  isDark: boolean;
  toggleTheme: () => void;
  setTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextType | undefined>(undefined);

export const THEME_STORAGE_KEY = 'tgex_theme';
const THEME_TRANSITION_MS = 480;

export function readStoredTheme(): Theme {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    // localStorage can be unavailable in private contexts
  }
  return 'light';
}

function applyThemeClass(theme: Theme) {
  const root = document.documentElement;
  root.classList.toggle('light', theme === 'light');
  root.classList.toggle('dark', theme === 'dark');
  root.style.colorScheme = theme;
  root.dataset.theme = theme;
}

function runThemeTransition() {
  const root = document.documentElement;
  root.classList.add('theme-transitioning');
  window.setTimeout(() => root.classList.remove('theme-transitioning'), THEME_TRANSITION_MS);
}

export const ThemeProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [theme, setThemeState] = useState<Theme>(() => readStoredTheme());

  useEffect(() => {
    applyThemeClass(theme);
  }, [theme]);

  const setTheme = useCallback((next: Theme) => {
    setThemeState((prev) => {
      if (prev === next) return prev;
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage failures
      }
      runThemeTransition();
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setThemeState((prev) => {
      const next: Theme = prev === 'dark' ? 'light' : 'dark';
      try {
        localStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // ignore storage failures
      }
      runThemeTransition();
      return next;
    });
  }, []);

  return (
    <ThemeContext.Provider
      value={{
        theme,
        isDark: theme === 'dark',
        toggleTheme,
        setTheme
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = (): ThemeContextType => {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
};

/** Theme-aware colors for Recharts grids, axes, tooltips and empty bars. */
export function useChartTheme() {
  const { isDark } = useTheme();
  return {
    grid: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(15,23,42,0.08)',
    axis: isDark ? '#94a3b8' : '#64748b',
    axisLine: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(15,23,42,0.12)',
    cursorFill: isDark ? 'rgba(255,255,255,0.05)' : 'rgba(15,23,42,0.05)',
    emptyBar: isDark ? '#1e293b' : '#e2e8f0',
    tooltip: {
      backgroundColor: isDark ? '#0f172a' : '#ffffff',
      borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(15,23,42,0.12)',
      borderRadius: '16px',
      color: isDark ? '#f8fafc' : '#0f172a',
      fontSize: '12px'
    }
  };
}
