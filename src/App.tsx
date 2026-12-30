import React, { useState, useEffect, Suspense, lazy, useCallback } from 'react';
import { PageId, User, DashboardTab } from './types';
import { authService } from './services/authService';
import { notificationService } from './services/notificationService';
import { motion, AnimatePresence } from 'motion/react';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { LanguageProvider, useLanguage } from './context/LanguageContext';
import { ThemeProvider } from './context/ThemeContext';
import { LanguageLoadingOverlay } from './components/LanguageLoadingOverlay';
import { TopLoadingBar } from './components/TopLoadingBar';
import { PageSpinner } from './components/PageSpinner';

// Pages
// MainPage stays eager because it is the `/` landing route. Every other route,
// including the `/affiliate` HomePage, is code-split via React.lazy so the
// initial bundle only ships what the landing page needs.
import { MainPage } from './components/pages/MainPage';

// Public Pages (lazy)
const HomePage = lazy(() => import('./components/pages/HomePage').then((m) => ({ default: m.HomePage })));
const AboutPage = lazy(() => import('./components/pages/AboutPage').then((m) => ({ default: m.AboutPage })));
const EducationPage = lazy(() => import('./components/pages/EducationPage').then((m) => ({ default: m.EducationPage })));
const RanksPage = lazy(() => import('./components/pages/RanksPage').then((m) => ({ default: m.RanksPage })));
const FaqPage = lazy(() => import('./components/pages/FaqPage').then((m) => ({ default: m.FaqPage })));
const BlogPage = lazy(() => import('./components/pages/BlogPage').then((m) => ({ default: m.BlogPage })));
const BlogDetailPage = lazy(() => import('./components/pages/BlogDetailPage').then((m) => ({ default: m.BlogDetailPage })));
const TermsPage = lazy(() => import('./components/pages/TermsPage').then((m) => ({ default: m.TermsPage })));
const PrivacyPage = lazy(() => import('./components/pages/PrivacyPage').then((m) => ({ default: m.PrivacyPage })));
const RiskDisclosurePage = lazy(() => import('./components/pages/RiskDisclosurePage').then((m) => ({ default: m.RiskDisclosurePage })));
const Web3Page = lazy(() => import('./components/pages/Web3Page').then((m) => ({ default: m.Web3Page })));

// Authentication Pages (lazy)
const LoginPage = lazy(() => import('./components/auth/LoginPage').then((m) => ({ default: m.LoginPage })));
const RegisterPage = lazy(() => import('./components/auth/RegisterPage').then((m) => ({ default: m.RegisterPage })));
const VerifyEmailPage = lazy(() => import('./components/auth/VerifyEmailPage').then((m) => ({ default: m.VerifyEmailPage })));
const ForgotPasswordPage = lazy(() => import('./components/auth/ForgotPasswordPage').then((m) => ({ default: m.ForgotPasswordPage })));
const ResetPasswordPage = lazy(() => import('./components/auth/ResetPasswordPage').then((m) => ({ default: m.ResetPasswordPage })));
const AuthFlowDiagram = lazy(() => import('./components/auth/AuthFlowDiagram').then((m) => ({ default: m.AuthFlowDiagram })));

// Dashboard & Dedicated Pages (lazy)
const UserDashboard = lazy(() => import('./components/dashboard/UserDashboard').then((m) => ({ default: m.UserDashboard })));
const TwentyLevelsPage = lazy(() => import('./components/levels/TwentyLevelsPage').then((m) => ({ default: m.TwentyLevelsPage })));
const AdCanvasPage = lazy(() => import('./components/dashboard/AdCanvasPage').then((m) => ({ default: m.AdCanvasPage })));
import { adminAuthService } from './services/adminAuthService';
import { hydrateDatabase, isDatabaseHydrated } from './services/db/databaseService';
import { dbClient } from './services/db/dbClient';
import { useCmsContent } from './services/cmsService';
import { Megaphone, ArrowLeft, ArrowRight } from 'lucide-react';
import { MOCK_USER_AUTHENTICATED } from './services/authService';

const AdminLayout = lazy(() => import('./components/admin/AdminLayout').then((m) => ({ default: m.AdminLayout })));
const AdminLoginPage = lazy(() => import('./components/admin/AdminLoginPage').then((m) => ({ default: m.AdminLoginPage })));

const SECRET_ADMIN_LOGIN_PATH = 'cwpm0idm203idm0i2c2i0m/admin/tgex/admin-login';

const PUBLIC_FAST_PAGES = new Set<PageId>([
  'home',
  'about',
  'blog',
  'blog-detail',
  'copy-trading',
  'levels',
  'ranks',
  'faq',
  'contact',
  'support',
  'terms',
  'privacy',
  'risk',
  'affiliate',
  'education',
  'web3',
]);

const resolveRouteFromPathname = (pathname: string): { page: PageId; blogSlug?: string; shouldReplaceHome?: boolean } => {
  const cleanPath = pathname.replace(/^\/+|\/+$/g, '');
  if (!cleanPath) return { page: 'home' };
  if (cleanPath === SECRET_ADMIN_LOGIN_PATH) {
    return { page: SECRET_ADMIN_LOGIN_PATH };
  }
  if (cleanPath.startsWith('blog/')) {
    const slug = cleanPath.slice('blog/'.length).trim();
    if (slug) return { page: 'blog-detail', blogSlug: slug };
  }
  if (cleanPath === 'admin-login') {
    return { page: 'home', shouldReplaceHome: true };
  }
  // Protected /admin* routes resolve normally; auth is restored asynchronously
  // from the HttpOnly admin cookie before the route guard runs, so a refresh
  // never drops the admin back to the homepage before session restore.
  if (cleanPath === 'admin' || cleanPath.startsWith('admin-')) {
    return { page: cleanPath as PageId };
  }
  return { page: cleanPath as PageId };
};

function AppContent() {
  const { language, dir, t } = useLanguage();
  const cms = useCmsContent();
  const [currentPage, setCurrentPage] = useState<PageId>(() => resolveRouteFromPathname(window.location.pathname).page);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [pendingEmail, setPendingEmail] = useState<string>('');
  const [referralCode, setReferralCode] = useState<string>('');
  const [selectedBlogSlug, setSelectedBlogSlug] = useState<string>(
    () => resolveRouteFromPathname(window.location.pathname).blogSlug || 'complete-guide-to-20-level-matrix-rewards'
  );
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [sharedAdUserId, setSharedAdUserId] = useState<string | null>(null);
  const [dashboardInitialTab, setDashboardInitialTab] = useState<DashboardTab>('overview');
  const [authTransitionDir, setAuthTransitionDir] = useState<number>(0);
  const [dbReady, setDbReady] = useState<boolean>(() => isDatabaseHydrated());
  const [adminSessionReady, setAdminSessionReady] = useState<boolean>(false);
  const [barActive, setBarActive] = useState<boolean>(true);
  const [hasNavigated, setHasNavigated] = useState<boolean>(false);
  const [routeLoading, setRouteLoading] = useState<boolean>(false);

  // Show the simple circular page loader briefly on route changes so every
  // navigation gives immediate visual feedback (lazy chunks keep it visible
  // for as long as they are still loading).
  useEffect(() => {
    if (!routeLoading) return;
    const id = window.setTimeout(() => setRouteLoading(false), 260);
    return () => window.clearTimeout(id);
  }, [routeLoading, currentPage]);

  // Drive the transparent fixed top loading bar. It stays on while the SQL
  // snapshot is still hydrating, then completes and fades on every route
  // change — no overlay, no background, just the bar.
  useEffect(() => {
    if (!dbReady) {
      setBarActive(true);
      return;
    }
    setBarActive(true);
    const id = window.setTimeout(() => setBarActive(false), 420);
    return () => window.clearTimeout(id);
  }, [dbReady, currentPage]);

  // Restore admin auth from the server HttpOnly cookie first, then hydrate the
  // in-memory mirror (using the admin token when present so /admin gets the
  // full SQL snapshot). This keeps an admin signed in across browser refresh
  // without persisting tokens in localStorage/sessionStorage.
  useEffect(() => {
    let cancelled = false;
    const initialize = async () => {
      const initialRoutePage = resolveRouteFromPathname(window.location.pathname).page;
      const needsAdminRestore =
        initialRoutePage === 'admin' ||
        initialRoutePage.startsWith('admin-') ||
        initialRoutePage === SECRET_ADMIN_LOGIN_PATH;
      if (needsAdminRestore) {
        try {
          await adminAuthService.restoreSession();
        } catch (e) {
          console.warn('[admin-auth] session restore failed', e);
        }
        if (cancelled) return;
      }
      if (!isDatabaseHydrated()) {
        try {
          await hydrateDatabase();
        } catch (e) {
          console.warn('[db] hydration failed, using fallback', e);
        }
      }
      if (!cancelled) {
        setAdminSessionReady(true);
        setDbReady(true);
      }
    };
    void initialize();
    return () => {
      cancelled = true;
    };
  }, []);

  // Protected admin routes redirect only after the cookie restore attempt has
  // completed and the server has confirmed there is no valid admin session.
  useEffect(() => {
    if (!adminSessionReady) return;
    const isAdminPage = currentPage === 'admin' || currentPage.startsWith('admin-');
    if (isAdminPage && !adminAuthService.isAuthenticated()) {
      setCurrentPage('home');
      window.history.replaceState(null, '', '/');
    }
  }, [adminSessionReady, currentPage]);

  // Restore the persisted login session AFTER the SQL snapshot is hydrated.
  // getCurrentSession() reads the docStore, which is empty until hydration
  // completes, so this must depend on dbReady (otherwise a fresh page load
  // would always appear logged out).
  useEffect(() => {
    if (!dbReady) return;
    const session = authService.getCurrentSession();
    if (session && session.user) {
      // getCurrentSession() restored the server-issued Bearer token; re-hydrate
      // the authenticated SQL snapshot before rendering the dashboard.
      let cancelled = false;
      hydrateDatabase()
        .catch((e) => console.warn('[db] session hydration failed', e))
        .finally(async () => {
          if (cancelled) return;
          // A session restored from a stale browser cache (pre-SQL era) may
          // point at an account that does not exist in SQL. Verify against the
          // server and drop the stale session so the member can register again.
          const emailKey = String(session.user.email || '').toLowerCase();
          if (emailKey) {
            const check = await dbClient.checkSignup({ email: emailKey });
            if (check && check.emailRegistered === false) {
              console.warn('[auth] restored session user missing from SQL — clearing stale session');
              await authService.logout();
              return;
            }
          }
          setCurrentUser((prev) => prev || session.user);
        });
      return () => { cancelled = true; };
    }
  }, [dbReady]);

  // Initialize session and URL params
  useEffect(() => {
    // Set initial page from path
    const initialRoute = resolveRouteFromPathname(window.location.pathname);
    setCurrentPage(initialRoute.page);
    if (initialRoute.blogSlug) {
      setSelectedBlogSlug(initialRoute.blogSlug);
    }
    if (initialRoute.shouldReplaceHome) {
      window.history.replaceState(null, '', '/');
    }

    // Check referral query param in browser URL
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const ref = urlParams.get('ref');
      if (ref) {
        setReferralCode(ref);
      }
      const shareAds = urlParams.get('shareAds');
      if (shareAds) {
        setSharedAdUserId(shareAds);
      }
    } catch {
      // Ignore if not supported
    }

    // Listen to popstate for back/forward navigation
    const handlePopState = () => {
      const route = resolveRouteFromPathname(window.location.pathname);
      setHasNavigated(true);
      setRouteLoading(true);
      setCurrentPage(route.page);
      if (route.blogSlug) {
        setSelectedBlogSlug(route.blogSlug);
      }
      if (route.shouldReplaceHome) {
        window.history.replaceState(null, '', '/');
      }
      try {
        const params = new URLSearchParams(window.location.search);
        setSharedAdUserId(params.get('shareAds'));
        const ref = params.get('ref');
        if (ref) setReferralCode(ref);
      } catch {
        // ignore
      }
    };
    window.addEventListener('popstate', handlePopState);

    // Listen to user/KYC updates from Admin panel or user verification
    const handleUserUpdate = (e: any) => {
      const updated = e.detail;
      if (updated) {
        setCurrentUser((prev) => {
          if (!prev) {
            // Keep user session logged out if there is no active session
            return null;
          }
          if (prev.id === updated.id || prev.email === updated.email) {
            return { ...prev, ...updated };
          }
          return prev;
        });
      }
    };

    window.addEventListener('tgex_user_updated', handleUserUpdate);
    return () => {
      window.removeEventListener('tgex_user_updated', handleUserUpdate);
      window.removeEventListener('popstate', handlePopState);
    };
  }, []);

  // Dynamically apply per-route SEO meta tags, OpenGraph, Twitter Cards & Schema.org JSON-LD.
  // The SEO service (and its blog/SEO data) is loaded after first paint so it
  // never competes with the LCP resource or delays the initial React commit.
  useEffect(() => {
    let cancelled = false;
    let removeListener: (() => void) | null = null;
    const applySeo = () => {
      if (cancelled) return;
      void import('./services/seoService')
        .then(({ seoService }) => {
          if (cancelled) return;
          seoService.applyPageSeoToDocument(currentPage, selectedBlogSlug, language);
          const onSeoUpdated = () => {
            seoService.applyPageSeoToDocument(currentPage, selectedBlogSlug, language);
          };
          window.addEventListener('tgex_seo_updated', onSeoUpdated);
          removeListener = () => window.removeEventListener('tgex_seo_updated', onSeoUpdated);
        })
        .catch(() => {
          // Non-critical enhancement: static HTML metadata remains in place.
        });
    };
    const idleWindow = window as typeof window & {
      requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    let idleId: number | null = null;
    let timeoutId: number | null = null;
    if (typeof idleWindow.requestIdleCallback === 'function') {
      idleId = idleWindow.requestIdleCallback(applySeo, { timeout: 200 });
    } else {
      timeoutId = window.setTimeout(applySeo, 1);
    }
    return () => {
      cancelled = true;
      if (idleId !== null && typeof idleWindow.cancelIdleCallback === 'function') {
        idleWindow.cancelIdleCallback(idleId);
      }
      if (timeoutId !== null) window.clearTimeout(timeoutId);
      if (removeListener) removeListener();
    };
  }, [currentPage, selectedBlogSlug, language]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  }, []);

  const handleNavigate = useCallback((page: PageId, userOverride?: User | null, blogSlugOverride?: string) => {
    let targetPage = page;
    if (targetPage === 'register') {
      targetPage = 'signup';
    }
    if (targetPage === 'admin-login') {
      targetPage = 'home';
    }
    const effectiveUser = userOverride !== undefined ? userOverride : (currentUser || authService.getCurrentSession()?.user || null);

    // Block unauthenticated programmatic navigation to admin routes
    if ((targetPage === 'admin' || targetPage.startsWith('admin-')) && !adminAuthService.isAuthenticated()) {
      targetPage = 'home';
    }

    // Support and Contact redirection to User Dashboard Support Tickets section
    if (targetPage === 'contact' || targetPage === 'support' || targetPage === 'support-tickets') {
      if (effectiveUser) {
        setDashboardInitialTab('support-tickets');
        targetPage = 'dashboard';
      } else {
        showToast(
          language === 'fa'
            ? 'برای دسترسی به بخش پشتیبانی و ثبت تیکت، لطفاً ابتدا ثبت‌نام کنید یا وارد حساب کاربری خود شوید.'
            : 'Please sign up or log in to access the support desk and submit tickets.'
        );
        targetPage = 'signup';
      }
    } else if (targetPage === 'dashboard') {
      if (!effectiveUser) {
        showToast(t('nav.dashboard_signin_required'));
        targetPage = 'login';
      } else {
        // If regular dashboard click, open overview unless already on support-tickets
        setDashboardInitialTab(prev => prev === 'support-tickets' ? 'overview' : prev);
      }
    }

    const isCurrentAuth = currentPage === 'login' || currentPage === 'signup' || currentPage === 'register';
    const isTargetAuth = targetPage === 'login' || targetPage === 'signup';
    if (isCurrentAuth && isTargetAuth && currentPage !== targetPage) {
      setAuthTransitionDir(targetPage === 'signup' ? 1 : -1);
    } else {
      setAuthTransitionDir(0);
    }

    setHasNavigated(true);
    if (targetPage !== currentPage) setRouteLoading(true);
    setCurrentPage(targetPage);
    const nextPath = targetPage === 'home'
      ? '/'
      : targetPage === 'blog-detail'
        ? `/blog/${blogSlugOverride || selectedBlogSlug}`
        : `/${targetPage}`;
    try {
      const currentParams = new URLSearchParams(window.location.search);
      const activeLang = currentParams.get('lang');
      const nextUrl = new URL(nextPath, window.location.origin);
      if (activeLang === 'fa' || activeLang === 'en') {
        nextUrl.searchParams.set('lang', activeLang);
      }
      window.history.pushState(null, '', `${nextUrl.pathname}${nextUrl.search}`);
    } catch {
      window.history.pushState(null, '', nextPath);
    }
    if (window.scrollY > 24) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [currentPage, currentUser, language, selectedBlogSlug, showToast, t]);

  const handleLoginSuccess = (user: User) => {
    setCurrentUser(user);
    notificationService.add(user.id, {
      category: 'account',
      tone: 'success',
      title: language === 'fa' ? 'ورود موفق به حساب' : 'Successful sign-in',
      message: language === 'fa'
        ? 'شما با موفقیت وارد حساب کاربری خود شدید.'
        : 'You signed in to your account successfully.',
      actionPage: 'dashboard'
    });
    showToast(t('auth.login.success_msg').replace('{name}', user.fullName || user.email));
    handleNavigate('dashboard', user);
  };

  const handleRegistrationSuccess = (email: string) => {
    setPendingEmail(email);
    showToast(t('auth.register.success_msg').replace('{email}', email));
    handleNavigate('verify-email');
  };

  const handleVerificationComplete = (user: User) => {
    setCurrentUser(user);
    notificationService.add(user.id, {
      category: 'academy',
      tone: 'success',
      title: language === 'fa' ? 'خوش آمدید به آکادمی تیجکس' : 'Welcome to Tgex Academy',
      message: language === 'fa'
        ? 'ایمیل شما تأیید و حساب کاربری‌تان فعال شد. سفر یادگیری و درآمد شما آغاز شد.'
        : 'Your email was verified and your account is now active. Your learning journey has begun.',
      actionPage: 'dashboard'
    });
    showToast(t('auth.verify.success_msg'));
    handleNavigate('dashboard', user);
  };

  const handleLogout = async () => {
    if (currentUser) {
      notificationService.add(currentUser.id, {
        category: 'account',
        tone: 'info',
        title: language === 'fa' ? 'خروج از حساب' : 'Signed out',
        message: language === 'fa'
          ? 'از حساب کاربری خود خارج شدید. تاریخچه فعالیت شما محفوظ است و در ورود بعدی نمایش داده می‌شود.'
          : 'You signed out. Your activity history is preserved and will reappear on your next sign-in.'
      });
    }
    await authService.logout();
    setCurrentUser(null);
    showToast(t('auth.logout.success_msg'));
    handleNavigate('home');
  };

  // Marketing pages paint immediately. Login, dashboard, and admin wait for the SQL snapshot
  // because those screens read the hydrated user store. While waiting we only
  // paint the transparent top loading bar — no full-screen background overlay.
  const isAdminRoute = currentPage === 'admin' || currentPage.startsWith('admin-');
  if ((!dbReady && !PUBLIC_FAST_PAGES.has(currentPage)) || (isAdminRoute && (!adminSessionReady || !adminAuthService.isAuthenticated()))) {
    return (
      <>
        <TopLoadingBar active={barActive} />
        <PageSpinner className="min-h-screen bg-[#05070A]" label={language === 'fa' ? 'در حال بارگذاری...' : 'Loading...'} />
      </>
    );
  }

  const activeUser = currentUser || MOCK_USER_AUTHENTICATED;

  // Intercept shared Ads presentation board
  if (sharedAdUserId) {
    return (
      <div className="min-h-screen bg-[#05070A] text-slate-100 flex flex-col p-3 sm:p-6 lg:p-8 selection:bg-blue-600/30 selection:text-blue-300 antialiased" dir={dir}>
        <TopLoadingBar active={barActive} />
        <div className="max-w-7xl mx-auto w-full space-y-6">
          <div className="flex justify-between items-center">
            <button
              onClick={() => {
                setSharedAdUserId(null);
                // Clear query parameter from browser address bar cleanly
                window.history.pushState(null, '', '/');
                handleNavigate('home');
              }}
              className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-xs text-slate-400 hover:text-white transition cursor-pointer"
            >
              ← {language === 'fa' ? 'بازگشت به صفحه اصلی آکادمی' : 'Back to Academy Home'}
            </button>

            <span className="text-xs text-slate-500 font-mono">Tgex Academy AdSpace # {sharedAdUserId}</span>
          </div>

          <Suspense fallback={<PageSpinner className="min-h-[40vh]" />}>
            <AdCanvasPage userId={sharedAdUserId} isPublicShared={true} />
          </Suspense>
        </div>
      </div>
    );
  }

  // Dedicated Secret Admin Login Route (only accessible via exact secret path)
  if (currentPage === SECRET_ADMIN_LOGIN_PATH) {
    return (
      <>
        <TopLoadingBar active={barActive} />
        <Suspense fallback={<PageSpinner className="min-h-screen bg-[#05070A]" />}>
          <AdminLoginPage
            onNavigate={handleNavigate}
            onAdminLoginSuccess={() => {
              showToast(t('admin.login.success_msg'));
              handleNavigate('admin');
            }}
          />
        </Suspense>
      </>
    );
  }

  // If navigating in protected Admin workspace, render full-screen Admin Layout only when authenticated
  if (isAdminRoute && adminAuthService.isAuthenticated()) {
    return (
      <div className="min-h-screen overflow-x-hidden bg-[#05070A] text-slate-100 selection:bg-blue-600/30 selection:text-blue-300 antialiased" dir={dir}>
        <TopLoadingBar active={barActive} />
        {toastMessage && (
          <div className={`fixed bottom-6 ${dir === 'rtl' ? 'left-6' : 'right-6'} z-50 p-4 rounded-2xl bg-blue-600 text-white text-xs font-bold shadow-2xl shadow-blue-600/40 animate-in slide-in-from-bottom-5 duration-200 flex items-center gap-3 border border-white/15`}>
            <span className="w-2 h-2 rounded-full bg-white animate-pulse"></span>
            <span>{toastMessage}</span>
            <button 
              onClick={() => setToastMessage(null)}
              className="text-blue-200 hover:text-white mr-2 text-sm"
            >
              ✕
            </button>
          </div>
        )}
        <Suspense fallback={<PageSpinner className="min-h-screen bg-[#05070A]" />}>
          <AdminLayout
            currentUser={currentUser}
            onNavigatePage={handleNavigate}
            onLogout={async () => {
              await adminAuthService.logout();
              showToast(t('admin.logout.success_msg'));
              handleNavigate('home');
            }}
          />
        </Suspense>
      </div>
    );
  }

  return (
    <div className="min-h-screen overflow-x-clip bg-[#05070A] text-slate-100 flex flex-col selection:bg-blue-600/30 selection:text-blue-300 antialiased" dir={dir}>
      
      {/* Transparent fixed page-loading bar (no background, just the bar) */}
      <TopLoadingBar active={barActive} />

      {/* Toast Notification */}
      {toastMessage && (
        <div className={`fixed bottom-6 ${dir === 'rtl' ? 'left-6' : 'right-6'} z-50 p-4 rounded-2xl bg-blue-600 text-white text-xs font-bold shadow-2xl shadow-blue-600/40 animate-in slide-in-from-bottom-5 duration-200 flex items-center gap-3 border border-white/15`}>
          <span className="w-2 h-2 rounded-full bg-white animate-pulse"></span>
          <span>{toastMessage}</span>
          <button 
            onClick={() => setToastMessage(null)}
            className="text-blue-200 hover:text-white mr-2 text-sm"
          >
            ✕
          </button>
        </div>
      )}

      {/* Global Announcement Banner from CMS (if enabled) */}
      {cms.announcement && cms.announcement.enabled && (
        <div className="bg-gradient-to-r from-blue-950/90 via-slate-900 to-cyan-950/90 border-b border-blue-500/20 text-slate-200 text-xs py-2 px-4 relative z-30 transition-all">
          <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 overflow-hidden">
              <span className="px-2 py-0.5 rounded-full bg-blue-500/20 text-blue-300 font-mono text-[10px] font-bold border border-blue-500/30 shrink-0">
                {cms.announcement.badge || (language === 'fa' ? 'اعلان رسمی' : 'Official Announcement')}
              </span>
              <span className="truncate text-slate-200 font-medium text-[11px] sm:text-xs">
                {cms.announcement.text}
              </span>
            </div>
            {cms.announcement.linkText && (
              <button
                onClick={() => handleNavigate((cms.announcement.linkTarget as PageId) || 'about')}
                className="text-cyan-400 hover:text-cyan-300 font-bold text-[11px] shrink-0 flex items-center gap-1 transition"
              >
                <span>{cms.announcement.linkText}</span>
                {dir === 'rtl' ? <ArrowLeft className="w-3 h-3" /> : <ArrowRight className="w-3 h-3" />}
              </button>
            )}
          </div>
        </div>
      )}

      {/* Main Header / Navbar */}
      <Navbar
        currentPage={currentPage}
        onNavigate={handleNavigate}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      {/* Main Page Content Body */}
      <main className="flex-1 overflow-x-clip">
        {routeLoading ? (
          <PageSpinner className="min-h-[60vh]" label={language === 'fa' ? 'در حال بارگذاری صفحه...' : 'Loading page...'} />
        ) : (
        <Suspense fallback={<PageSpinner className="min-h-[60vh]" label={language === 'fa' ? 'در حال بارگذاری صفحه...' : 'Loading page...'} />}>
        <AnimatePresence
          mode="wait"
          custom={{ authDir: authTransitionDir, isRtl: dir === 'rtl' }}
        >
          <motion.div
            key={`${currentPage}-${language}`}
            custom={{ authDir: authTransitionDir, isRtl: dir === 'rtl' }}
            variants={{
              initial: ({ authDir, isRtl }: { authDir: number; isRtl: boolean }) =>
                authDir !== 0
                  ? {
                      opacity: 0,
                      x: (isRtl ? -1 : 1) * authDir * 64,
                      scale: 0.975,
                      filter: 'blur(6px)'
                    }
                  : {
                      opacity: 0,
                      y: 12,
                      scale: 0.992
                    },
              animate: {
                opacity: 1,
                x: 0,
                y: 0,
                scale: 1,
                filter: 'blur(0px)',
                transition: {
                  duration: 0.36,
                  ease: [0.22, 1, 0.36, 1]
                }
              },
              exit: ({ authDir, isRtl }: { authDir: number; isRtl: boolean }) =>
                authDir !== 0
                  ? {
                      opacity: 0,
                      x: (isRtl ? 1 : -1) * authDir * 64,
                      scale: 0.975,
                      filter: 'blur(6px)',
                      transition: {
                        duration: 0.24,
                        ease: [0.4, 0, 1, 1]
                      }
                    }
                  : {
                      opacity: 0,
                      y: -8,
                      scale: 0.995,
                      transition: {
                        duration: 0.18,
                        ease: [0.4, 0, 1, 1]
                      }
                    }
            }}
            initial={hasNavigated ? 'initial' : false}
            animate="animate"
            exit="exit"
            className="w-full h-full"
          >
            {currentPage === 'home' && <MainPage onNavigate={handleNavigate} />}
            {currentPage === 'affiliate' && <HomePage onNavigate={handleNavigate} />}
            {currentPage === 'education' && (
              <EducationPage currentUser={currentUser} onNavigate={handleNavigate} />
            )}
            {currentPage === 'about' && <AboutPage onNavigate={handleNavigate} />}
            {currentPage === 'blog' && (
              <BlogPage
                onNavigate={handleNavigate}
                onSelectPost={(slug) => {
                  setSelectedBlogSlug(slug);
                  handleNavigate('blog-detail', undefined, slug);
                }}
              />
            )}
            {currentPage === 'blog-detail' && (
              <BlogDetailPage
                slug={selectedBlogSlug}
                onNavigate={handleNavigate}
                onSelectPost={(slug) => {
                  setSelectedBlogSlug(slug);
                  handleNavigate('blog-detail', undefined, slug);
                }}
              />
            )}
            {currentPage === 'levels' && (
              <TwentyLevelsPage
                user={activeUser}
                onNavigate={handleNavigate}
                isAuthenticatedViewer={Boolean(currentUser)}
              />
            )}
            {currentPage === 'ranks' && <RanksPage onNavigate={handleNavigate} />}
            {currentPage === 'faq' && <FaqPage onNavigate={handleNavigate} />}
            {currentPage === 'terms' && <TermsPage onNavigate={handleNavigate} />}
            {currentPage === 'privacy' && <PrivacyPage onNavigate={handleNavigate} />}
            {currentPage === 'risk' && <RiskDisclosurePage onNavigate={handleNavigate} />}
            {currentPage === 'web3' && <Web3Page onNavigate={handleNavigate} />}

            {/* Authentication Pages */}
            {currentPage === 'login' && (
              <LoginPage
                onNavigate={handleNavigate}
                onLoginSuccess={handleLoginSuccess}
                currentUser={currentUser}
                onEmailVerificationNeeded={(email) => {
                  setPendingEmail(email);
                  handleNavigate('verify-email');
                }}
              />
            )}

            {(currentPage === 'signup' || currentPage === 'register') && (
              <RegisterPage
                onNavigate={handleNavigate}
                initialReferralCode={referralCode}
                onEmailVerificationNeeded={(email) => {
                  setPendingEmail(email);
                  handleNavigate('verify-email');
                }}
              />
            )}

            {currentPage === 'verify-email' && (
              <VerifyEmailPage
                email={pendingEmail}
                onNavigate={handleNavigate}
                onVerificationComplete={handleVerificationComplete}
              />
            )}

            {currentPage === 'forgot-password' && (
              <ForgotPasswordPage
                onNavigate={handleNavigate}
                onVerified={(email) => {
                  setPendingEmail(email);
                  handleNavigate('reset-password');
                }}
              />
            )}

            {currentPage === 'reset-password' && (
              <ResetPasswordPage
                email={pendingEmail}
                onNavigate={handleNavigate}
                onResetComplete={() => {
                  showToast(t('auth.reset.success_msg'));
                  setPendingEmail('');
                  handleNavigate('login');
                }}
              />
            )}

            {currentPage === 'auth-architecture' && (
              <AuthFlowDiagram onNavigate={handleNavigate} />
            )}

            {/* Dashboard View */}
            {currentPage === 'dashboard' && (
              (currentUser || authService.getCurrentSession()?.user) ? (
                <UserDashboard
                  user={currentUser || authService.getCurrentSession()!.user}
                  onNavigatePage={handleNavigate}
                  onLogout={handleLogout}
                  onUserUpdate={(updated) => {
                    authService.updateSessionUser(updated);
                    setCurrentUser(updated);
                  }}
                  initialTab={dashboardInitialTab}
                />
              ) : (
                <LoginPage
                  onNavigate={handleNavigate}
                  onLoginSuccess={handleLoginSuccess}
                  currentUser={currentUser}
                  onEmailVerificationNeeded={(email) => {
                    setPendingEmail(email);
                    handleNavigate('verify-email');
                  }}
                />
              )
            )}


            {(isAdminRoute || currentPage === 'admin-login') && !adminAuthService.isAuthenticated() && (
              <MainPage onNavigate={handleNavigate} />
            )}
          </motion.div>
        </AnimatePresence>
        </Suspense>
        )}
      </main>

      {/* Global Footer */}
      <Footer onNavigate={handleNavigate} />

    </div>
  );
}

export function App() {
  return (
    <ThemeProvider>
      <LanguageProvider>
        <LanguageLoadingOverlay />
        <AppContent />
      </LanguageProvider>
    </ThemeProvider>
  );
}

export default App;
