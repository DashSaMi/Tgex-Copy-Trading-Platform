import React from 'react';
import { PageId } from '../types';
import { useLanguage } from '../context/LanguageContext';
import { ShieldCheck, Mail, Globe, Lock, ArrowUpRight } from 'lucide-react';

interface FooterProps {
  onNavigate: (page: PageId) => void;
}

export const Footer: React.FC<FooterProps> = ({ onNavigate }) => {
  const { t, language, dir } = useLanguage();

  // Render real <a href> anchors so the links are machine-readable (crawlable by
  // search engines and AI agents) while still routing through the SPA.
  const linkTo = (page: PageId) => ({
    href: page === 'home' ? '/' : `/${page}`,
    onClick: (e: React.MouseEvent) => {
      e.preventDefault();
      onNavigate(page);
    }
  });

  return (
    <footer className="bg-slate-950/95 border-t border-white/10 text-slate-400 text-xs py-14 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-12">
        
        <div className="grid grid-cols-1 md:grid-cols-4 gap-8">
          
          {/* Col 1: Brand */}
          <div className="space-y-4 md:col-span-1">
            <div className="flex items-center gap-2.5">
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-blue-600 to-cyan-500 flex items-center justify-center text-white font-bold text-xs font-mono shadow-md shadow-blue-500/20">
                TG
              </div>
              <span className="font-black text-lg text-white font-mono tracking-wider">TGEX</span>
            </div>
            <p className="text-slate-400 text-[11px] leading-relaxed">
              {t('footer.desc', 'پلتفرم پیشرفته پیونددهنده معاملات کپی تریدینگ صرافی‌ها با سیستم بازاریابی و پاداش هیبرید ۲۰ لایه‌ای.')}
            </p>
            <div className="text-[11px] space-y-1.5" dir="ltr">
              <a href="mailto:info@tgex.online" className="flex items-center gap-2 hover:text-white transition">
                <Mail className="w-3.5 h-3.5 text-blue-400" />
                <span>info@tgex.online</span>
              </a>
              <a href="tel:+989351657685" className="flex items-center gap-2 hover:text-white transition">
                <Globe className="w-3.5 h-3.5 text-cyan-400" />
                <span>+98 935 165 7685</span>
              </a>
            </div>
            <div className="text-[10px] text-slate-500 font-mono">
              © 2026 TGEX PROTOCOL. {language === 'fa' ? 'تمامی حقوق محفوظ است.' : 'ALL RIGHTS RESERVED.'}
            </div>
          </div>

          {/* Col 2: Navigation Links */}
          <div className="space-y-3">
            <h4 className="font-bold text-white text-xs">
              {language === 'fa' ? 'بخش‌های وبسایت' : 'Website Sections'}
            </h4>
            <ul className="space-y-2 text-[11px]">
              <li>
                <a {...linkTo('home')} className="hover:text-white transition">
                  {t('nav.home', 'صفحه اصلی')}
                </a>
              </li>
              <li>
                <a {...linkTo('about')} className="hover:text-white transition">
                  {language === 'fa' ? 'درباره تیجکس' : 'About TGEX'}
                </a>
              </li>
              <li>
                <a {...linkTo('levels')} className="hover:text-white transition">
                  {t('nav.levels', 'جدول سطوح A تا T')}
                </a>
              </li>
              <li>
                <a {...linkTo('ranks')} className="hover:text-white transition">
                  {t('nav.ranks', 'رتبه‌ها و افتخارات')}
                </a>
              </li>
            </ul>
          </div>

          {/* Col 3: Authentication & Dashboard */}
          <div className="space-y-3">
            <h4 className="font-bold text-white text-xs">
              {language === 'fa' ? 'ناحیه کاربری و مدیریت' : 'User Area & Management'}
            </h4>
            <ul className="space-y-2 text-[11px]">
              <li>
                <a {...linkTo('dashboard')} className="hover:text-white transition text-blue-400">
                  {t('nav.dashboard', 'داشبورد کاربری')} (User Dashboard)
                </a>
              </li>
              <li>
                <a {...linkTo('login')} className="hover:text-white transition">
                  {t('nav.login', 'ورود به سیستم')} (Sign In)
                </a>
              </li>
              <li>
                <a {...linkTo('auth-architecture')} className="hover:text-white transition">
                  {language === 'fa' ? 'معماری امنیتی و احراز هویت' : 'Security Architecture'}
                </a>
              </li>
            </ul>
          </div>

          {/* Col 4: Legal & Compliance */}
          <div className="space-y-3">
            <h4 className="font-bold text-white text-xs">
              {language === 'fa' ? 'قوانین و انطباق (Compliance)' : 'Legal & Compliance'}
            </h4>
            <ul className="space-y-2 text-[11px]">
              <li>
                <a {...linkTo('terms')} className="hover:text-white transition">
                  {language === 'fa' ? 'شرایط و مقررات استفاده' : 'Terms & Conditions'}
                </a>
              </li>
              <li>
                <a {...linkTo('privacy')} className="hover:text-white transition">
                  {language === 'fa' ? 'حفظ حریم خصوصی و امنیت داده‌ها' : 'Privacy Policy'}
                </a>
              </li>
              <li>
                <a {...linkTo('risk')} className="hover:text-amber-400 transition">
                  {language === 'fa' ? 'بیانیه جامع افشای ریسک‌های مالی' : 'Risk Disclosure Statement'}
                </a>
              </li>
              <li>
                <a {...linkTo('faq')} className="hover:text-white transition">
                  {t('nav.faq', 'مرکز سوالات متداول')}
                </a>
              </li>
              <li>
                <a {...linkTo('contact')} className="hover:text-cyan-300 transition">
                  {language === 'fa' ? 'تماس با ما و پشتیبانی' : 'Contact & Support'}
                </a>
              </li>
              <li>
                <a {...linkTo('support-tickets')} className="hover:text-cyan-300 transition">
                  {language === 'fa' ? 'پشتیبانی و تیکت‌ها' : 'Support & Tickets'}
                </a>
              </li>
            </ul>
          </div>

        </div>

        {/* Bottom Disclaimer */}
        <div className="pt-8 border-t border-white/10 text-[10px] text-slate-500 leading-relaxed text-center max-w-4xl mx-auto">
          <strong>{language === 'fa' ? 'سلب مسئولیت ریسک:' : 'Risk Disclaimer:'}</strong>{' '}
          {t('footer.risk_warning', 'معاملات در بازارهای مالی کریپتو و فیوچرز دارای درجه بالایی از ریسک است. تیجکس صرفاً یک ارائه‌دهنده زیرساخت نرم‌افزاری کپی تریدینگ و الگوریتم‌های شبکه‌ای است.')}
        </div>

      </div>
    </footer>
  );
};
