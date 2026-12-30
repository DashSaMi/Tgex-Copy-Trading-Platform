import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PageId } from '../../types';
import { adminAuthService } from '../../services/adminAuthService';
import {
  adminDeleteEducation,
  adminListEducation,
  adminSaveEducation,
  adminUploadEducationFile,
  readFileAsDataUrl,
  EDUCATION_RANKS,
  GLOBAL_RANK_ID,
  type EducationItem,
  type EducationSource,
  type EducationType
} from '../../services/educationService';
import {
  GraduationCap,
  Plus,
  Trash2,
  Save,
  X,
  PlayCircle,
  FileText,
  ExternalLink,
  CheckCircle2,
  AlertTriangle,
  Search,
  Upload,
  Link2,
  Globe,
  Loader2,
  Pencil,
  ShieldAlert,
  Image as ImageIcon
} from 'lucide-react';

interface AdminEducationPageProps {
  onNavigate?: (page: PageId) => void;
}

interface EditorState {
  id?: string;
  title: string;
  description: string;
  titleEn: string;
  descriptionEn: string;
  coverImage: string;
  type: EducationType;
  source: EducationSource;
  url: string;
  rankIds: string[];
  sortOrder: number;
}

const VIDEO_MAX_BYTES = 50 * 1024 * 1024;
const PDF_MAX_BYTES = 25 * 1024 * 1024;
const COVER_MAX_BYTES = 5 * 1024 * 1024;

const emptyEditor = (): EditorState => ({
  title: '',
  description: '',
  titleEn: '',
  descriptionEn: '',
  coverImage: '',
  type: 'video',
  source: 'link',
  url: '',
  rankIds: [],
  sortOrder: 0
});

export const AdminEducationPage: React.FC<AdminEducationPageProps> = ({ onNavigate }) => {
  const [items, setItems] = useState<EducationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadingCover, setUploadingCover] = useState(false);
  const [editor, setEditor] = useState<EditorState | null>(null);
  const [search, setSearch] = useState('');
  const [toast, setToast] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);

  const canWrite = adminAuthService.hasWritePermission();
  const canDelete = adminAuthService.hasDeletePermission();

  const notify = (type: 'ok' | 'err', msg: string) => {
    setToast({ type, msg });
    setTimeout(() => setToast(null), 2800);
  };

  const load = useCallback(async () => {
    setLoading(true);
    const res = await adminListEducation();
    if (!res.success) {
      notify('err', res.message || 'دریافت لیست محتوای آموزشی با خطا مواجه شد.');
    } else {
      setItems(res.items);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const rankLabel = (id: string) =>
    id === GLOBAL_RANK_ID ? 'Global (همه رتبه‌ها)' : EDUCATION_RANKS.find(r => r.id === id)?.label || id;

  const toggleRank = (rankId: string) => {
    setEditor(prev => {
      if (!prev) return prev;
      if (rankId === GLOBAL_RANK_ID) {
        const has = prev.rankIds.includes(GLOBAL_RANK_ID);
        return { ...prev, rankIds: has ? [] : [GLOBAL_RANK_ID] };
      }
      const without = prev.rankIds.filter(r => r !== GLOBAL_RANK_ID);
      const next = without.includes(rankId)
        ? without.filter(r => r !== rankId)
        : [...without, rankId];
      return { ...prev, rankIds: next };
    });
  };

  const handlePickFile = async (file: File) => {
    if (!editor) return;
    const kind = editor.type;
    const max = kind === 'video' ? VIDEO_MAX_BYTES : PDF_MAX_BYTES;
    if (file.size > max) {
      notify('err', kind === 'video'
        ? 'حجم ویدیو باید کمتر از ۵۰ مگابایت باشد. برای فایل‌های بزرگ‌تر از گزینه «لینک» استفاده کنید.'
        : 'حجم فایل PDF باید کمتر از ۲۵ مگابایت باشد.');
      return;
    }
    setUploading(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await adminUploadEducationFile(dataUrl, file.name, kind);
      if (!res.success || !res.url) {
        notify('err', res.message || 'آپلود فایل با خطا مواجه شد.');
      } else {
        setEditor(prev => (prev ? { ...prev, url: res.url as string, source: 'upload' } : prev));
        notify('ok', 'فایل با موفقیت آپلود شد.');
      }
    } catch {
      notify('err', 'خواندن فایل ناموفق بود.');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePickCover = async (file: File) => {
    if (!editor) return;
    if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
      notify('err', 'فرمت تصویر کاور باید JPG، PNG یا WEBP باشد.');
      return;
    }
    if (file.size > COVER_MAX_BYTES) {
      notify('err', 'حجم تصویر کاور باید کمتر از ۵ مگابایت باشد.');
      return;
    }
    setUploadingCover(true);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await adminUploadEducationFile(dataUrl, file.name, 'image');
      if (!res.success || !res.url) {
        notify('err', res.message || 'آپلود تصویر کاور با خطا مواجه شد.');
      } else {
        setEditor(prev => (prev ? { ...prev, coverImage: res.url as string } : prev));
        notify('ok', 'تصویر کاور با موفقیت آپلود شد.');
      }
    } catch {
      notify('err', 'خواندن تصویر ناموفق بود.');
    } finally {
      setUploadingCover(false);
      if (coverInputRef.current) coverInputRef.current.value = '';
    }
  };

  const handleSave = async () => {
    if (!editor) return;
    if (!editor.title.trim()) {
      notify('err', 'عنوان محتوا الزامی است.');
      return;
    }
    if (!editor.url.trim()) {
      notify('err', editor.source === 'upload' ? 'ابتدا فایل را آپلود کنید.' : 'لینک محتوا الزامی است.');
      return;
    }
    if (editor.source === 'link' && !/^https?:\/\/.+/i.test(editor.url.trim())) {
      notify('err', 'لینک وارد شده معتبر نیست. آدرس باید با http یا https شروع شود.');
      return;
    }
    if (editor.rankIds.length === 0) {
      notify('err', 'انتخاب حداقل یک رتبه (یا Global) الزامی است.');
      return;
    }
    const cover = editor.coverImage.trim();
    if (cover && !/^(https?:\/\/|\/uploads\/)/i.test(cover)) {
      notify('err', 'آدرس تصویر کاور باید لینک http/https یا فایل آپلودشده باشد.');
      return;
    }

    setSaving(true);
    const res = await adminSaveEducation({
      id: editor.id,
      title: editor.title.trim(),
      description: editor.description.trim(),
      titleEn: editor.titleEn.trim(),
      descriptionEn: editor.descriptionEn.trim(),
      coverImage: cover,
      type: editor.type,
      source: editor.source,
      url: editor.url.trim(),
      rankIds: editor.rankIds,
      sortOrder: editor.sortOrder
    });
    setSaving(false);

    if (!res.success) {
      notify('err', res.message || 'ذخیره محتوا با خطا مواجه شد.');
      return;
    }
    notify('ok', editor.id ? 'محتوا با موفقیت به‌روزرسانی شد.' : 'محتوای آموزشی جدید ذخیره شد.');
    setEditor(null);
    await load();
  };

  const handleDelete = async (item: EducationItem) => {
    if (!window.confirm(`حذف «${item.title}»؟ این عملیات قابل بازگشت نیست.`)) return;
    const res = await adminDeleteEducation(item.id);
    if (!res.success) {
      notify('err', res.message || 'حذف محتوا با خطا مواجه شد.');
      return;
    }
    notify('ok', 'محتوا حذف شد.');
    if (editor?.id === item.id) setEditor(null);
    await load();
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      it => it.title.toLowerCase().includes(q) || (it.description || '').toLowerCase().includes(q)
    );
  }, [items, search]);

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
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h1 className="text-lg font-black text-white">مدیریت آموزش‌ها (ویدیو و PDF)</h1>
              <p className="text-[11px] text-slate-400 mt-0.5">
                افزودن، ویرایش و حذف محتوای آموزشی صفحه «آموزش‌ها» به همراه انتخاب رتبه‌های دسترسی
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onNavigate?.('education')}
              className="px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 border border-white/10 text-slate-300 hover:text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>مشاهده صفحه</span>
            </button>
            <button
              type="button"
              onClick={() => setEditor(emptyEditor())}
              disabled={!canWrite}
              className="px-3.5 py-2 rounded-xl bg-emerald-600/20 text-emerald-300 border border-emerald-500/30 text-xs font-bold flex items-center gap-1.5 transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>افزودن محتوا</span>
            </button>
          </div>
        </div>

        {!canWrite && (
          <div className="flex items-center gap-2 text-[11px] font-bold text-amber-300 bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-2">
            <ShieldAlert className="w-3.5 h-3.5" />
            <span>حساب مدیریتی شما فقط دسترسی خواندنی دارد.</span>
          </div>
        )}

        <div className="relative">
          <input
            type="text"
            value={search}
            onChange={e => setSearch(e.target.value)}
            placeholder="جستجو در محتوای آموزشی..."
            className="w-full pl-11 pr-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-500"
          />
          <Search className="w-4 h-4 text-slate-500 absolute left-4 top-1/2 -translate-y-1/2" />
        </div>
      </div>

      {/* Editor */}
      {editor && (
        <div className="p-6 rounded-3xl bg-slate-900/80 border border-cyan-500/25 space-y-4 shadow-2xl">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-black text-white">
              {editor.id ? 'ویرایش محتوای آموزشی' : 'افزودن محتوای آموزشی جدید'}
            </h2>
            <button
              type="button"
              onClick={() => setEditor(null)}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 transition cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-400">عنوان محتوا *</label>
              <input
                type="text"
                value={editor.title}
                onChange={e => setEditor({ ...editor, title: e.target.value })}
                placeholder="مثال: اصول کپی تریدینگ در آکادمی تیجکس"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-400">توضیحات</label>
              <textarea
                rows={2}
                value={editor.description}
                onChange={e => setEditor({ ...editor, description: e.target.value })}
                placeholder="توضیح کوتاه درباره این محتوا"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-slate-200 text-xs leading-relaxed focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400">عنوان انگلیسی (اختیاری — نمایش در حالت English)</label>
              <input
                type="text"
                dir="ltr"
                value={editor.titleEn}
                onChange={e => setEditor({ ...editor, titleEn: e.target.value })}
                placeholder="e.g. Copy Trading Fundamentals"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs focus:outline-none focus:border-cyan-500"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400">توضیحات انگلیسی (اختیاری)</label>
              <textarea
                rows={2}
                dir="ltr"
                value={editor.descriptionEn}
                onChange={e => setEditor({ ...editor, descriptionEn: e.target.value })}
                placeholder="Short English description for the card"
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-slate-200 text-xs leading-relaxed focus:outline-none focus:border-cyan-500"
              />
            </div>

            {/* Type */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400">نوع محتوا *</label>
              <div className="flex items-center gap-2">
                {([
                  { id: 'video' as const, label: 'ویدیو', icon: PlayCircle },
                  { id: 'pdf' as const, label: 'PDF', icon: FileText }
                ]).map(opt => {
                  const Icon = opt.icon;
                  const active = editor.type === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEditor({ ...editor, type: opt.id, source: 'link', url: '' })}
                      className={`flex-1 px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer border ${
                        active
                          ? 'bg-blue-600 text-white border-blue-500'
                          : 'bg-slate-950 text-slate-300 border-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Source */}
            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400">منبع محتوا *</label>
              <div className="flex items-center gap-2">
                {([
                  { id: 'link' as const, label: 'لینک', icon: Link2 },
                  { id: 'upload' as const, label: 'آپلود فایل', icon: Upload }
                ]).map(opt => {
                  const Icon = opt.icon;
                  const active = editor.source === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setEditor({ ...editor, source: opt.id, url: '' })}
                      className={`flex-1 px-3 py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer border ${
                        active
                          ? 'bg-cyan-600 text-white border-cyan-500'
                          : 'bg-slate-950 text-slate-300 border-white/10 hover:text-white'
                      }`}
                    >
                      <Icon className="w-4 h-4" />
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* URL / upload */}
            <div className="space-y-1.5 sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-400">
                {editor.source === 'upload'
                  ? (editor.type === 'video' ? 'فایل ویدیو *' : 'فایل PDF *')
                  : (editor.type === 'video' ? 'لینک ویدیو *' : 'لینک دانلود PDF *')}
              </label>

              {editor.source === 'upload' ? (
                <div className="space-y-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept={editor.type === 'video' ? 'video/mp4,video/webm,video/ogg' : 'application/pdf'}
                    onChange={e => {
                      const file = e.target.files?.[0];
                      if (file) void handlePickFile(file);
                    }}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-slate-300 text-xs file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200 file:text-[11px] file:font-bold"
                  />
                  {uploading && (
                    <div className="flex items-center gap-2 text-[11px] text-cyan-300">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>در حال آپلود فایل...</span>
                    </div>
                  )}
                </div>
              ) : (
                <input
                  type="text"
                  dir="ltr"
                  value={editor.url}
                  onChange={e => setEditor({ ...editor, url: e.target.value })}
                  placeholder={editor.type === 'video' ? 'https://example.com/video.mp4' : 'https://example.com/guide.pdf'}
                  className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono focus:outline-none focus:border-cyan-500"
                />
              )}

              {editor.url && (
                <div className="text-[10px] text-slate-500 font-mono break-all" dir="ltr">
                  {editor.url}
                </div>
              )}
            </div>

            {/* Cover image — 16:9 card thumbnail */}
            <div className="space-y-2 sm:col-span-2 p-4 rounded-2xl bg-slate-950/50 border border-white/10">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-[11px] font-bold text-slate-300 flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
                  <span>تصویر کاور ۱۶:۹ (اختیاری — تامنیل کارت)</span>
                </label>
                <span className="text-[10px] text-slate-500 font-mono">16:9 · JPG / PNG / WEBP · max 5MB</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-start">
                <div className="sm:col-span-2 space-y-2">
                  <input
                    type="text"
                    dir="ltr"
                    value={editor.coverImage}
                    onChange={e => setEditor({ ...editor, coverImage: e.target.value })}
                    placeholder="https://example.com/cover.jpg or upload image"
                    className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono focus:outline-none focus:border-purple-500"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <input
                      ref={coverInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={e => {
                        const file = e.target.files?.[0];
                        if (file) void handlePickCover(file);
                      }}
                      className="max-w-full px-3 py-2 rounded-xl bg-slate-950 border border-white/10 text-slate-300 text-[11px] file:mr-2 file:px-2.5 file:py-1 file:rounded-lg file:border-0 file:bg-slate-800 file:text-slate-200 file:text-[10px] file:font-bold"
                    />
                    {uploadingCover && (
                      <span className="flex items-center gap-1.5 text-[11px] text-purple-300">
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        در حال آپلود کاور...
                      </span>
                    )}
                    {editor.coverImage && (
                      <button
                        type="button"
                        onClick={() => setEditor({ ...editor, coverImage: '' })}
                        className="px-2.5 py-1.5 rounded-lg bg-rose-500/10 text-rose-300 border border-rose-500/25 text-[10px] font-bold hover:bg-rose-500/20 transition cursor-pointer"
                      >
                        حذف کاور
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 leading-relaxed">
                    برای فایل‌های PDF و ویدیوهای لینکی، این تصویر به‌صورت تامنیل ۱۶:۹ در کارت صفحه آموزش نمایش داده می‌شود.
                  </p>
                </div>

                <div className="w-full">
                  {editor.coverImage ? (
                    <div className="w-full aspect-video rounded-xl overflow-hidden border border-white/10 bg-slate-950">
                      <img
                        src={editor.coverImage}
                        alt="Cover preview"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ) : (
                    <div className="w-full aspect-video rounded-xl border border-dashed border-white/15 bg-slate-950 flex flex-col items-center justify-center gap-1.5 text-slate-600">
                      <ImageIcon className="w-6 h-6" />
                      <span className="text-[10px] font-bold">پیش‌نمایش ۱۶:۹</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Rank selection (required) */}
            <div className="space-y-2 sm:col-span-2">
              <label className="text-[11px] font-bold text-slate-400">
                دسترسی رتبه‌ها * <span className="text-slate-500">(حداقل یک مورد الزامی است)</span>
              </label>

              <button
                type="button"
                onClick={() => toggleRank(GLOBAL_RANK_ID)}
                className={`w-full px-3.5 py-2.5 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer border ${
                  editor.rankIds.includes(GLOBAL_RANK_ID)
                    ? 'bg-emerald-600/20 text-emerald-300 border-emerald-500/40'
                    : 'bg-slate-950 text-slate-300 border-white/10 hover:text-white'
                }`}
              >
                <Globe className="w-4 h-4" />
                <span>Global — نمایش برای همه رتبه‌ها</span>
              </button>

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {EDUCATION_RANKS.map(rank => {
                  const disabled = editor.rankIds.includes(GLOBAL_RANK_ID);
                  const active = editor.rankIds.includes(rank.id);
                  return (
                    <button
                      key={rank.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => toggleRank(rank.id)}
                      className={`px-3 py-2 rounded-xl text-[11px] font-bold transition border text-start cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                        active
                          ? 'bg-cyan-600/20 text-cyan-300 border-cyan-500/40'
                          : 'bg-slate-950 text-slate-300 border-white/10 hover:text-white'
                      }`}
                    >
                      {rank.label}
                    </button>
                  );
                })}
              </div>
              {editor.rankIds.includes(GLOBAL_RANK_ID) && (
                <p className="text-[10px] text-emerald-300/80">
                  محتوای Global برای همه رتبه‌ها نمایش داده می‌شود و نیازی به انتخاب رتبه خاص نیست.
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-bold text-slate-400">ترتیب نمایش</label>
              <input
                type="number"
                value={editor.sortOrder}
                onChange={e => setEditor({ ...editor, sortOrder: Number(e.target.value) || 0 })}
                className="w-full px-4 py-2.5 rounded-xl bg-slate-950 border border-white/10 text-white text-xs font-mono focus:outline-none focus:border-cyan-500"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={() => setEditor(null)}
              className="px-4 py-2 rounded-xl bg-slate-800 text-slate-300 text-xs font-bold transition cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="button"
              onClick={handleSave}
              disabled={saving || uploading}
              className="px-4 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 text-white text-xs font-bold flex items-center gap-1.5 shadow-lg shadow-blue-600/25 transition cursor-pointer"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>ذخیره محتوا</span>
            </button>
          </div>
        </div>
      )}

      {/* List */}
      <div className="space-y-3">
        {loading ? (
          <div className="p-10 rounded-3xl bg-slate-900/60 border border-white/10 flex items-center justify-center gap-2 text-xs text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-cyan-400" />
            <span>در حال بارگذاری...</span>
          </div>
        ) : items.length === 0 ? (
          <div className="p-10 rounded-3xl bg-slate-900/60 border border-white/10 text-center space-y-2">
            <GraduationCap className="w-7 h-7 text-slate-500 mx-auto" />
            <div className="text-sm font-bold text-white">هنوز محتوای آموزشی ثبت نشده است</div>
            <p className="text-xs text-slate-400">برای شروع روی «افزودن محتوا» کلیک کنید.</p>
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-10 rounded-3xl bg-slate-900/60 border border-white/10 text-center space-y-2">
            <Search className="w-7 h-7 text-slate-500 mx-auto" />
            <div className="text-sm font-bold text-white">محتوایی با این عبارت یافت نشد</div>
          </div>
        ) : (
          filtered.map(item => (
            <div
              key={item.id}
              className="p-5 rounded-2xl bg-slate-900/80 border border-white/10 space-y-3 shadow-lg"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  {item.coverImage ? (
                    <div className="w-24 aspect-video rounded-lg overflow-hidden border border-white/10 bg-slate-950 shrink-0">
                      <img src={item.coverImage} alt={item.title} className="w-full h-full object-cover" />
                    </div>
                  ) : (
                    <div
                      className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                        item.type === 'video' ? 'bg-cyan-500/15 text-cyan-300' : 'bg-rose-500/15 text-rose-300'
                      }`}
                    >
                      {item.type === 'video' ? <PlayCircle className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                    </div>
                  )}
                  <div className="min-w-0">
                    <h3 className="text-sm font-bold text-white leading-snug">{item.title}</h3>
                    {item.titleEn && (
                      <p className="text-[11px] text-cyan-300/80 mt-0.5 leading-snug" dir="ltr">{item.titleEn}</p>
                    )}
                    {item.description && (
                      <p className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{item.description}</p>
                    )}
                    <div className="flex flex-wrap items-center gap-1.5 mt-2">
                      <span className="px-2 py-0.5 rounded-md bg-slate-800 text-[10px] font-bold text-slate-300">
                        {item.source === 'upload' ? 'فایل آپلودشده' : 'لینک'}
                      </span>
                      {item.rankIds.map(rankId => (
                        <span
                          key={rankId}
                          className={`px-2 py-0.5 rounded-md text-[10px] font-bold ${
                            rankId === GLOBAL_RANK_ID
                              ? 'bg-emerald-500/15 text-emerald-300'
                              : 'bg-cyan-500/15 text-cyan-300'
                          }`}
                        >
                          {rankLabel(rankId)}
                        </span>
                      ))}
                      <a
                        href={item.url}
                        target="_blank"
                        rel="noreferrer noopener"
                        className="px-2 py-0.5 rounded-md bg-slate-800 text-[10px] font-bold text-slate-300 hover:text-white transition"
                      >
                        مشاهده منبع
                      </a>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditor({
                      id: item.id,
                      title: item.title,
                      description: item.description,
                      titleEn: item.titleEn || '',
                      descriptionEn: item.descriptionEn || '',
                      coverImage: item.coverImage || '',
                      type: item.type,
                      source: item.source,
                      url: item.url,
                      rankIds: [...item.rankIds],
                      sortOrder: item.sortOrder
                    })}
                    disabled={!canWrite}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <Pencil className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(item)}
                    disabled={!canDelete}
                    className="p-1.5 rounded-lg text-rose-400 hover:text-rose-300 hover:bg-rose-500/15 disabled:opacity-30 disabled:cursor-not-allowed transition cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Footer info */}
      <div className="p-4 rounded-2xl bg-slate-900/50 border border-white/10 flex items-center gap-2 text-[11px] text-slate-400">
        <GraduationCap className="w-3.5 h-3.5 text-cyan-400 shrink-0" />
        <span>
          مجموع محتوای آموزشی: <strong className="text-white">{items.length}</strong> — کاربران فقط محتوای رتبه خود یا
          محتوای «Global» را در صفحه
          <button type="button" onClick={() => onNavigate?.('education')} className="mx-1 text-cyan-400 hover:underline font-bold">/education</button>
          مشاهده می‌کنند. دسترسی در سمت سرور اعمال می‌شود.
        </span>
      </div>

    </div>
  );
};

export default AdminEducationPage;
