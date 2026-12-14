import React, { useEffect, useMemo, useState } from 'react';
import { PageId } from '../../types';
import { cmsService, FaqItemCms, useCmsContent } from '../../services/cmsService';
import {
  HelpCircle,
  Plus,
  Trash2,
  Save,
  ChevronUp,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Search,
  MessageSquare
} from 'lucide-react';

interface AdminFaqPageProps {
  onNavigate?: (page: PageId) => void;
}

const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: 'marketing', label: 'تقسیم سود و بازاریابی' },
  { value: 'levels', label: 'سطوح و رتبه‌ها' },
  { value: 'security', label: 'امنیت و مالکیت' },
  { value: 'verification', label: 'احراز هویت (KYC)' },
  { value: 'earnings', label: 'داشبورد و تسویه' },
  { value: 'registration', label: 'ثبت‌نام و ورود' },
  { value: 'general', label: 'عمومی' }
];

export const AdminFaqPage: React.FC<AdminFaqPageProps> = ({ onNavigate }) => {
  const cms = useCmsContent();

  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [items, setItems] = useState<FaqItemCms[]>([]);
  const [dirty, setDirty] = useState(false);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  // Pagination (10 items per page)
  const [currentPage, setCurrentPage] = useState<number>(1);
  const PAGE_SIZE = 10;

  // Hydrate local editor state from the CMS store (mount + after each save)
  useEffect(() => {
    const faq = cms.faq;
    setTitle(faq.title || '');
    setSubtitle(faq.subtitle || '');
    setItems(Array.isArray(faq.items) ? faq.items.map((it) => ({ ...it })) : []);
    setDirty(false);
  }, [cms]);

  const notify = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 2600);
  };

  const addItem = () => {
    const newItem: FaqItemCms = {
      id: `faq_${Date.now()}`,
      category: 'general',
      question: '',
      answer: ''
    };
    setItems((prev) => [newItem, ...prev]);
    setDirty(true);
  };

  const updateItem = (index: number, key: keyof FaqItemCms, value: string) => {
    setItems((prev) => prev.map((it, i) => (i === index ? { ...it, [key]: value } : it)));
    setDirty(true);
  };

  const removeItem = (index: number) => {
    setItems((prev) => prev.filter((_, i) => i !== index));
    setDirty(true);
  };

  const moveItem = (index: number, direction: -1 | 1) => {
    setItems((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
    setDirty(true);
  };

  const handleSave = () => {
    const blankIdx = items.findIndex((it) => !it.question.trim() || !it.answer.trim());
    if (blankIdx !== -1) {
      notify('err', `پرسش شماره ${blankIdx + 1} باید عنوان و پاسخ داشته باشد.`);
      return;
    }
    cmsService.updateFaq({ title, subtitle, items });
    notify('ok', 'سوالات متداول با موفقیت ذخیره و در صفحه عمومی منتشر شد.');
  };

  const handleReset = () => {
    if (!window.confirm('بازگردانی سوالات متداول به حالت پیش‌فرض؟ تغییرات ذخیره‌نشده از بین می‌رود.')) return;
    cmsService.resetToDefaults();
    notify('ok', 'سوالات متداول به حالت پیش‌فرض بازگردانده شد.');
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (it) => it.question.toLowerCase().includes(q) || it.answer.toLowerCase().includes(q)
    );
  }, [items, search]);

  useEffect(() => {
    setCurrentPage(1);
  }, [search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedFiltered = filtered.slice((safeCurrentPage - 1) * PAGE_SIZE, safeCurrentPage * PAGE_SIZE);

  return (
    <div className="space-y-6 w-full" dir="rtl">

      {toast && (
        <div
          className={`fixed bottom-6 left-6 z-50 p-4 rounded-2xl font-bold text-xs shadow-2xl flex items-center gap-2 ${
            toast.type === 'err' ? 'bg-rose-500 text-white' : 'bg-emerald-500 text-slate-950'
          }`}
        >
          {toast.type === 'err' ? <AlertTriangle className="w-4 h-4 shrink-0" /> : <CheckCircle2 className="w-4 h-4 shrink-0" />}
          <span>{toast.msg}</span>
        </div>
      )}

      {/* Header */}
      <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-br from-slate-900/95 via-slate-900 to-cyan-950/30 border border-white/10 shadow-2xl space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-cyan-600 to-blue-500 flex items-center justify-center text-white shadow-lg shadow-cyan-500/25">
              <HelpCircle className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-black text-white">مدیریت سوالات متداول (FAQ)</h1>
              <p className="text-[11px] text-slate-400 mt-0.5">
                افزودن، ویرایش، حذف و ترتیب سوالات متداول صفحه عمومی FAQ
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate?.('faq')}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>مشاهده صفحه</span>
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-amber-300 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>پیش‌فرض</span>
            </button>
            <button
              type="button"
              onClick={addItem}
              className="px-3.5 py-2 rounded-xl bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Plus className="w-4 h-4" />
              <span>افزودن پرسش</span>
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={!dirty}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 transition ${
                dirty ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/25' : 'bg-slate-800 text-slate-500 cursor-not-allowed'
              }`}
            >
              <Save className="w-4 h-4" />
              <span>ذخیره و انتشار</span>
            </button>
          </div>
        </div>

        {dirty && (
          <div className="flex items-center gap-2 text-[11px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2">
            <AlertTriangle className="w-3.5 h-3.5" />
            <span>تغییرات ذخیره‌نشده وجود دارد. برای انتشار در سایت روی «ذخیره و انتشار» بزنید.</span>
          </div>
        )}

        {/* Page title / subtitle */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400">عنوان سربرگ صفحه (فارسی)</label>
            <input
              type="text"
              value={title}
              onChange={(e) => { setTitle(e.target.value); setDirty(true); }}
              placeholder="مرکز پاسخ به پرسش‌های متداول"
              className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-500"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-bold text-slate-400">زیرعنوان صفحه</label>
            <input
              type="text"
              value={subtitle}
              onChange={(e) => { setSubtitle(e.target.value); setDirty(true); }}
              placeholder="پاسخ‌های شفاف و رسمی درباره ..."
              className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-500"
            />
          </div>
        </div>

        {/* Search */}
        <div className="relative">
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو در سوالات..."
            className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-500"
          />
          <Search className="w-4 h-4 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2" />
        </div>
      </div>

      {/* Items list */}
      <div className="space-y-3">
        {items.length === 0 ? (
          <div className="p-10 rounded-3xl bg-slate-900/60 border border-white/10 text-center space-y-2">
            <HelpCircle className="w-7 h-7 text-slate-500 mx-auto" />
            <div className="text-sm font-bold text-white">هنوز پرسشی ثبت نشده است</div>
            <p className="text-xs text-slate-400">برای شروع روی «افزودن پرسش» کلیک کنید.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 rounded-3xl bg-slate-900/60 border border-white/10 text-center space-y-2">
            <Search className="w-7 h-7 text-slate-500 mx-auto" />
            <div className="text-sm font-bold text-white">پرسشی با این عبارت یافت نشد</div>
          </div>
        ) : (
          paginatedFiltered.map((item) => {
            const index = items.findIndex((it) => it.id === item.id);
            return (
              <div
                key={item.id}
                className="p-5 rounded-2xl bg-slate-900/80 border border-white/10 space-y-3 shadow-lg"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <span className="w-7 h-7 rounded-lg bg-cyan-500/15 text-cyan-300 text-[11px] font-black flex items-center justify-center">
                      {index + 1}
                    </span>
                    <select
                      value={item.category}
                      onChange={(e) => updateItem(index, 'category', e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-slate-300 text-[11px] focus:outline-none focus:border-cyan-500"
                    >
                      {CATEGORY_OPTIONS.map((c) => (
                        <option key={c.value} value={c.value}>{c.label}</option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => moveItem(index, -1)}
                      disabled={index === 0}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 transition"
                    >
                      <ChevronUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => moveItem(index, 1)}
                      disabled={index === items.length - 1}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 transition"
                    >
                      <ChevronDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeItem(index)}
                      className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 transition"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <input
                  type="text"
                  value={item.question}
                  onChange={(e) => updateItem(index, 'question', e.target.value)}
                  placeholder="عنوان پرسش را وارد کنید"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-bold focus:outline-none focus:border-cyan-500"
                />
                <textarea
                  rows={3}
                  value={item.answer}
                  onChange={(e) => updateItem(index, 'answer', e.target.value)}
                  placeholder="پاسخ کامل این پرسش را وارد کنید"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-slate-200 text-xs leading-relaxed focus:outline-none focus:border-cyan-500"
                />
              </div>
            );
          })
        )}
      </div>

      {/* Pagination Bar (10 items per page) */}
      {filtered.length > 0 && (
        <div className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-slate-400">
          <div>
            نمایش {(safeCurrentPage - 1) * PAGE_SIZE + 1} تا {Math.min(safeCurrentPage * PAGE_SIZE, filtered.length)} از {filtered.length} پرسش
          </div>
          <div className="flex items-center gap-1.5">
            <button type="button" disabled={safeCurrentPage <= 1} onClick={() => setCurrentPage((p) => Math.max(1, p - 1))} className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer">
              <ChevronRight className="w-3.5 h-3.5" />
              <span>قبلی</span>
            </button>
            {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
              <button key={pageNum} type="button" onClick={() => setCurrentPage(pageNum)} className={`w-8 h-8 rounded-lg font-mono font-bold text-xs transition cursor-pointer ${ pageNum === safeCurrentPage ? 'bg-blue-600 text-white' : 'bg-slate-950 border border-white/10 text-slate-400 hover:text-white' }`}>{pageNum}</button>
            ))}
            <button type="button" disabled={safeCurrentPage >= totalPages} onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))} className="px-2.5 py-1.5 rounded-lg bg-slate-950 border border-white/10 text-slate-300 hover:text-white disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer">
              <span>بعدی</span>
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Footer info */}
      <div className="p-4 rounded-2xl bg-slate-900/50 border border-white/10 flex items-center gap-2 text-[11px] text-slate-400">
        <MessageSquare className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        <span>
          مجموع پرسش‌ها: <strong className="text-white">{items.length}</strong> — این سوالات به صورت زنده در صفحه عمومی
          <button type="button" onClick={() => onNavigate?.('faq')} className="mx-1 text-cyan-400 hover:underline font-bold">/faq</button>
          نمایش داده می‌شوند.
        </span>
      </div>

    </div>
  );
};

export default AdminFaqPage;
