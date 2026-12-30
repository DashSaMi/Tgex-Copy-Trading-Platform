import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import { PageId, User } from '../../types';
import {
  BookOpen,
  FileText,
  Video,
  Search,
  LogIn,
  Loader2,
  ExternalLink,
  Lock,
  Download,
  GraduationCap,
  Play
} from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';
import {
  fetchEducationForCurrentUser,
  LOGIN_REQUIRED_MESSAGE,
  type EducationItem
} from '../../services/educationService';

interface EducationPageProps {
  currentUser?: User | null;
  onNavigate: (page: PageId) => void;
}

/** True for files we can play inline; other links are opened in a new tab. */
function isPlayableVideo(url: string): boolean {
  return /^\/uploads\/.*\.(mp4|webm|ogg|ogv|mov|m4v)(\?.*)?$/i.test(url) || /\.(mp4|webm|ogg|ogv|mov|m4v)(\?.*)?$/i.test(url);
}

/**
 * آموزش‌ها (Education center).
 * The list below is already rank-filtered by the server — a member can never
 * receive content belonging to another rank, even by tampering with the UI.
 */
export const EducationPage: React.FC<EducationPageProps> = ({ currentUser, onNavigate }) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';

  const [items, setItems] = useState<EducationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [needsLogin, setNeedsLogin] = useState(false);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'video' | 'pdf'>('video');
  const [search, setSearch] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const res = await fetchEducationForCurrentUser();
    if (!res.success) {
      setItems([]);
      setNeedsLogin(Boolean(res.unauthorized));
      setError(res.unauthorized ? '' : res.message || '');
    } else {
      setNeedsLogin(false);
      setItems(res.items);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load, currentUser?.id]);

  const localizedTitle = useCallback(
    (item: EducationItem) => {
      if (isFa) return item.title;
      const englishTitle = (item.titleEn || '').trim();
      if (englishTitle) return englishTitle;
      return item.type === 'video' ? 'Video Lesson' : 'PDF Guide';
    },
    [isFa]
  );

  const localizedDescription = useCallback(
    (item: EducationItem) => {
      if (isFa) return item.description || '';
      return (item.descriptionEn || '').trim();
    },
    [isFa]
  );

  const videoCount = useMemo(() => items.filter(i => i.type === 'video').length, [items]);
  const pdfCount = useMemo(() => items.filter(i => i.type === 'pdf').length, [items]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(item => {
      if (item.type !== tab) return false;
      if (!q) return true;
      return (
        localizedTitle(item).toLowerCase().includes(q) ||
        localizedDescription(item).toLowerCase().includes(q) ||
        item.title.toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      );
    });
  }, [items, tab, search, localizedTitle, localizedDescription]);

  const tabs = [
    { id: 'video' as const, label: isFa ? 'ویدیوها' : 'Videos', icon: Video, count: videoCount },
    { id: 'pdf' as const, label: isFa ? 'فایل‌های PDF' : 'PDF Files', icon: FileText, count: pdfCount }
  ];

  // ------------------------------------------------------------
  // Not-logged-in gate
  // ------------------------------------------------------------
  if (needsLogin) {
    return (
      <div className="py-16 px-4 sm:px-6 lg:px-8 max-w-3xl mx-auto text-slate-200" dir={dir}>
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="rounded-3xl bg-gradient-to-br from-slate-900/90 via-[#070B14] to-slate-950 border border-white/10 p-10 sm:p-14 text-center space-y-6 shadow-2xl"
        >
          <div className="w-16 h-16 mx-auto rounded-2xl bg-amber-500/10 border border-amber-500/25 flex items-center justify-center">
            <Lock className="w-7 h-7 text-amber-400" />
          </div>
          <h1 className="text-xl sm:text-2xl font-black text-white leading-relaxed">
            {isFa ? LOGIN_REQUIRED_MESSAGE : 'Sign in to view this page'}
          </h1>
          <p className="text-xs sm:text-sm text-slate-400 max-w-lg mx-auto leading-relaxed">
            {isFa
              ? 'محتوای آموزشی آکادمی تیجکس بر اساس رتبه کاربری شما نمایش داده می‌شود. برای مشاهده ویدیوها و فایل‌های PDF وارد حساب کاربری خود شوید.'
              : 'Tgex Academy educational content is served according to your academy rank. Please sign in to view the videos and PDF files.'}
          </p>
          <button
            type="button"
            onClick={() => onNavigate('login')}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-gradient-to-r from-blue-600 to-cyan-500 hover:from-blue-500 hover:to-cyan-400 text-white text-sm font-bold shadow-lg shadow-blue-600/25 transition cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>{isFa ? 'ورود / ثبت‌نام' : 'Sign In / Register'}</span>
          </button>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="space-y-8 py-10 px-4 sm:px-6 lg:px-8 max-w-6xl mx-auto text-slate-200" dir={dir}>
      {/* Hero */}
      <motion.section
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.45 }}
        className="rounded-3xl bg-gradient-to-br from-slate-900/90 via-[#070B14] to-slate-950 border border-white/10 p-8 sm:p-12 text-center space-y-6 shadow-2xl"
      >
        <div className="flex items-center justify-center gap-2 text-xs font-mono font-bold text-cyan-400">
          <GraduationCap className="w-4 h-4" />
          <span>EDUCATION CENTER</span>
        </div>

        <h1 className="text-3xl sm:text-5xl font-black text-white tracking-tight">
          {isFa ? 'آموزش‌ها' : 'Education'}
        </h1>

        <p className="text-sm sm:text-base text-slate-400 max-w-2xl mx-auto leading-relaxed">
          {isFa
            ? 'ویدیوها و فایل‌های آموزشی مخصوص رتبه کاربری شما. برای یافتن سریع‌تر، از جستجو استفاده کنید.'
            : 'Videos and PDF guides tailored to your account rank. Use search to find content quickly.'}
        </p>

        {/* Search */}
        <div className="max-w-2xl mx-auto relative pt-2">
          <input
            type="text"
            placeholder={isFa ? 'جستجو بر اساس عنوان یا توضیحات...' : 'Search by title or description...'}
            value={search}
            onChange={e => setSearch(e.target.value)}
            className={`w-full bg-slate-950 border border-white/15 rounded-2xl py-3.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-cyan-500 shadow-lg transition ${
              isFa ? 'pr-11 pl-4' : 'pl-11 pr-4'
            }`}
          />
          <Search className={`w-4 h-4 text-slate-500 absolute top-1/2 -translate-y-1/2 mt-1 ${isFa ? 'right-4' : 'left-4'}`} />
        </div>

        {/* Category switcher */}
        <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
          {tabs.map(item => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-bold transition cursor-pointer ${
                  active
                    ? 'bg-blue-600 text-white shadow-md shadow-blue-600/25'
                    : 'bg-slate-900/80 text-slate-300 hover:text-white border border-white/10'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
                <span
                  className={`px-1.5 py-0.5 rounded-md text-[10px] font-mono ${
                    active ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'
                  }`}
                >
                  {item.count}
                </span>
              </button>
            );
          })}
        </div>
      </motion.section>

      {/* Content */}
      {loading ? (
        <div className="p-14 rounded-3xl bg-slate-900/50 border border-white/10 flex flex-col items-center gap-3">
          <Loader2 className="w-6 h-6 text-cyan-400 animate-spin" />
          <span className="text-xs text-slate-400">
            {isFa ? 'در حال بارگذاری محتوای آموزشی...' : 'Loading educational content...'}
          </span>
        </div>
      ) : error ? (
        <div className="p-10 rounded-3xl bg-slate-900/50 border border-white/10 text-center space-y-2">
          <BookOpen className="w-7 h-7 text-slate-500 mx-auto" />
          <div className="text-sm font-bold text-white">{isFa ? error : 'Unable to load educational content.'}</div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="p-10 rounded-3xl bg-slate-900/50 border border-white/10 text-center space-y-2">
          {tab === 'video' ? (
            <Video className="w-7 h-7 text-slate-500 mx-auto" />
          ) : (
            <FileText className="w-7 h-7 text-slate-500 mx-auto" />
          )}
          <div className="text-sm font-bold text-white">
            {isFa ? 'محتوایی با این مشخصات یافت نشد' : 'No content found'}
          </div>
          <p className="text-xs text-slate-400">
            {search.trim()
              ? isFa
                ? 'عبارت جستجو را تغییر دهید یا دسته دیگری را انتخاب کنید.'
                : 'Try a different search term or switch category.'
              : isFa
                ? 'برای رتبه کاربری شما هنوز محتوایی در این دسته ثبت نشده است.'
                : 'No content has been published for your rank in this category yet.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((item, idx) => {
            const title = localizedTitle(item);
            const description = localizedDescription(item);
            const cover = (item.coverImage || '').trim();
            const playable = item.type === 'video' && isPlayableVideo(item.url);
            const typeLabel = item.type === 'video' ? (isFa ? 'ویدیو' : 'Video') : 'PDF';

            return (
              <motion.article
                key={item.id}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: Math.min(idx * 0.05, 0.25) }}
                className="rounded-2xl bg-slate-900/60 border border-white/10 hover:border-white/20 transition-colors overflow-hidden flex flex-col"
              >
                {/* 16:9 card thumbnail */}
                <div className="relative w-full aspect-video bg-slate-950 border-b border-white/10 overflow-hidden group">
                  {item.type === 'video' ? (
                    playable ? (
                      <video
                        controls
                        preload="metadata"
                        poster={cover || undefined}
                        src={item.url}
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : cover ? (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="block w-full h-full"
                        aria-label={title}
                      >
                        <img
                          src={cover}
                          alt={title}
                          loading="lazy"
                          className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                        />
                        <span className="absolute inset-0 bg-slate-950/35 group-hover:bg-slate-950/20 transition-colors flex items-center justify-center">
                          <span className="w-14 h-14 rounded-full bg-blue-600/90 text-white flex items-center justify-center shadow-xl shadow-blue-600/30">
                            <Play className="w-6 h-6 fill-current ms-0.5" />
                          </span>
                        </span>
                      </a>
                    ) : (
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="w-full h-full bg-gradient-to-br from-slate-900 via-slate-950 to-blue-950/40 flex flex-col items-center justify-center gap-2 text-cyan-400 hover:text-cyan-300 transition"
                      >
                        <span className="w-14 h-14 rounded-full bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
                          <Video className="w-7 h-7" />
                        </span>
                        <span className="text-xs font-bold">
                          {isFa ? 'مشاهده ویدیو' : 'Watch video'}
                        </span>
                      </a>
                    )
                  ) : cover ? (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="block w-full h-full"
                      aria-label={title}
                    >
                      <img
                        src={cover}
                        alt={title}
                        loading="lazy"
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <span className="absolute inset-0 bg-gradient-to-t from-slate-950/70 via-transparent to-transparent" />
                    </a>
                  ) : (
                    <a
                      href={item.url}
                      target="_blank"
                      rel="noreferrer noopener"
                      className="w-full h-full bg-gradient-to-br from-slate-900 via-slate-950 to-rose-950/30 flex flex-col items-center justify-center gap-2 text-rose-300 hover:text-rose-200 transition"
                    >
                      <span className="w-14 h-14 rounded-full bg-rose-500/15 border border-rose-500/30 flex items-center justify-center">
                        <FileText className="w-7 h-7" />
                      </span>
                      <span className="text-xs font-bold">
                        {isFa ? 'مشاهده فایل PDF' : 'View PDF'}
                      </span>
                    </a>
                  )}

                  <span className="absolute top-3 start-3 px-2 py-0.5 rounded-lg bg-slate-950/85 backdrop-blur-md border border-white/15 text-[10px] font-bold text-slate-200 font-mono">
                    {typeLabel}
                  </span>
                  {item.type === 'pdf' && cover && (
                    <span className="absolute bottom-3 end-3 inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-slate-950/85 backdrop-blur-md border border-white/15 text-[10px] font-bold text-rose-300">
                      <FileText className="w-3 h-3" />
                      PDF
                    </span>
                  )}
                </div>

                <div className="p-5 space-y-2 flex-1 flex flex-col text-start">
                  <h3 className="text-sm font-bold text-white leading-snug">{title}</h3>
                  {description && (
                    <p className="text-xs text-slate-400 leading-relaxed flex-1">{description}</p>
                  )}
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="inline-flex items-center gap-1.5 pt-2 text-xs font-bold text-cyan-400 hover:text-cyan-300 transition"
                  >
                    {item.type === 'pdf' ? (
                      <>
                        <Download className="w-3.5 h-3.5" />
                        <span>{isFa ? 'دانلود / مشاهده فایل' : 'Download / View PDF'}</span>
                      </>
                    ) : playable ? (
                      <>
                        <Play className="w-3.5 h-3.5" />
                        <span>{isFa ? 'پخش ویدیو' : 'Play video'}</span>
                      </>
                    ) : (
                      <>
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>{isFa ? 'بازکردن منبع' : 'Open source'}</span>
                      </>
                    )}
                  </a>
                </div>
              </motion.article>
            );
          })}
        </div>
      )}
    </div>
  );
};

export default EducationPage;
