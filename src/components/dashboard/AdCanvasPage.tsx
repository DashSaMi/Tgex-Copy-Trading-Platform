import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import adSticker1 from '../../assets/images/ad_sticker_1.jpg';
import adSticker2 from '../../assets/images/ad_sticker_2.jpg';
import adSticker3 from '../../assets/images/ad_sticker_3.jpg';
import adSticker4 from '../../assets/images/ad_sticker_4_1795338480255.jpg';
import { getDoc, setDoc } from '../../services/db/docStore';
import { useLanguage } from '../../context/LanguageContext';

const REMOTE_STICKER_MAP: Array<[string, string]> = [
  ['photo-1618005182384-a83a8bd57fbe', adSticker1],
  ['photo-1639762681485-074b7f938ba0', adSticker2],
  ['photo-1642543492481-44e81e3914a7', adSticker3],
  ['photo-1633156189535-b547974a72ec', adSticker4]
];

function localizeStickerUrl(url: string): string {
  for (const [token, asset] of REMOTE_STICKER_MAP) {
    if (url.includes(token)) return asset;
  }
  return url;
}

import { 
  Megaphone, 
  Paintbrush, 
  Type, 
  Image as ImageIcon, 
  Share2, 
  Save, 
  Plus, 
  Maximize2, 
  Minimize2,
  Sparkles, 
  Check, 
  X,
  FileSpreadsheet
} from 'lucide-react';

interface TextElement {
  id: string;
  text: string;
  x: number; // 0 to 1280
  y: number; // 0 to 720
  width?: number; // fixed logical box width in 1280px space
  color: string;
  fontSize: number;
}

interface ImageElement {
  id: string;
  url: string;
  x: number; // 0 to 1280
  y: number; // 0 to 720
  width: number;
  height: number;
}

interface AdCanvasPageProps {
  userId: string;
  isPublicShared?: boolean;
}

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;
const DEFAULT_TEXT_BOX_WIDTH = 440;

const clamp = (val: number, min: number, max: number) => Math.max(min, Math.min(max, val));

export const AdCanvasPage: React.FC<AdCanvasPageProps> = ({ userId, isPublicShared = false }) => {
  const { language, dir } = useLanguage();
  const isFa = language === 'fa';
  const L = (fa: string, en: string) => (isFa ? fa : en);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const boardWrapperRef = useRef<HTMLDivElement | null>(null);

  const [stageScale, setStageScale] = useState(1);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  // Paint tool settings
  const [brushColor, setBrushColor] = useState('#3b82f6');
  const [brushSize, setBrushSize] = useState(5);
  const [isEraser, setIsEraser] = useState(false);

  // Dynamic board elements
  const [texts, setTexts] = useState<TextElement[]>([]);
  const [images, setImages] = useState<ImageElement[]>([]);
  const [selectedElement, setSelectedElement] = useState<{ id: string; type: 'text' | 'image' } | null>(null);

  // Input states for creating elements
  const [newText, setNewText] = useState('');
  const [newTextColor, setNewTextColor] = useState('#ffffff');
  const [newTextSize, setNewTextSize] = useState(24);
  const [imageUrlInput, setImageUrlInput] = useState('');

  // Dragging & corner resizing states (in logical 1280x720 coordinates)
  const [interaction, setInteraction] = useState<{
    mode: 'drag' | 'resize';
    id: string;
    type: 'text' | 'image';
    offsetX: number;
    offsetY: number;
    startX: number;
    startY: number;
    startWidth: number;
    startHeight: number;
  } | null>(null);

  const boardKey = (userId || '').trim();
  const getBoardStorageKey = (id: string) => `user_board_${id}`;

  // Share, copy, and save status states
  const [copied, setCopied] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);
  const [boardNotFound, setBoardNotFound] = useState(false);
  const [isLoadingBoard, setIsLoadingBoard] = useState(false);
  const [boardTitle, setBoardTitle] = useState(() => L('آکادمی تیجکس: آموزش کپی تریدینگ و کمیسیون ۲۰ لایه', 'Tgex Academy: Copy Trading Education & 20-Layer Commission'));

  // Keep stage scale strictly proportional to container width across mobile/tablet/desktop/fullscreen
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateScale = () => {
      const width = el.getBoundingClientRect().width;
      if (width > 0) {
        setStageScale(width / CANVAS_WIDTH);
      }
    };

    updateScale();

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(updateScale);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', updateScale);
    return () => window.removeEventListener('resize', updateScale);
  }, [isFullscreen]);

  // Load saved state strictly scoped to this specific userId (no shared default fallback)
  useEffect(() => {
    let cancelled = false;

    const clearCanvasSurface = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (ctx) {
        ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
      }
    };

    const applyBoardData = (parsed: any) => {
      if (cancelled || !parsed) return;
      setBoardNotFound(false);

      if (Array.isArray(parsed.texts)) {
        setTexts(
          parsed.texts.map((t: TextElement) => {
            const boxW = clamp(t.width || DEFAULT_TEXT_BOX_WIDTH, 140, CANVAS_WIDTH - 40);
            return {
              ...t,
              width: boxW,
              x: clamp(t.x ?? 80, 0, CANVAS_WIDTH - boxW),
              y: clamp(t.y ?? 80, 0, CANVAS_HEIGHT - 56)
            };
          })
        );
      } else {
        setTexts([]);
      }

      if (Array.isArray(parsed.images)) {
        setImages(
          parsed.images.map((img: ImageElement) => {
            const w = clamp(img.width || 240, 64, CANVAS_WIDTH - 20);
            const h = clamp(img.height || w, 64, CANVAS_HEIGHT - 20);
            return {
              ...img,
              url: localizeStickerUrl(img.url),
              width: w,
              height: h,
              x: clamp(img.x ?? 80, 0, CANVAS_WIDTH - w),
              y: clamp(img.y ?? 80, 0, CANVAS_HEIGHT - h)
            };
          })
        );
      } else {
        setImages([]);
      }

      if (typeof parsed.title === 'string' && parsed.title.trim()) {
        setBoardTitle(parsed.title);
      }

      if (parsed.canvasImage && canvasRef.current) {
        const ctx = canvasRef.current.getContext('2d');
        if (ctx) {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            if (cancelled) return;
            ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
            ctx.drawImage(img, 0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
          };
          img.src = parsed.canvasImage;
        }
      } else {
        clearCanvasSurface();
      }
    };

    const seedCreatorBoard = () => {
      if (cancelled) return;
      setBoardNotFound(false);
      clearCanvasSurface();
      setTexts([
        {
          id: 't1',
          text: L('📊 بازدهی میانگین ماهانه کپی تریدینگ: ۴۲٪', '📊 Average monthly copy-trading return: 42%'),
          x: 80, y: 80, width: 640, color: '#10b981', fontSize: 32
        },
        {
          id: 't2',
          text: L('🚀 به آکادمی تیجکس بپیوندید؛ آموزش کپی تریدینگ و کمیسیون ۲۰ لایه', '🚀 Join Tgex Academy — copy trading education & 20-layer commission'),
          x: 80, y: 175, width: 640, color: '#3b82f6', fontSize: 26
        },
        {
          id: 't3',
          text: boardKey
            ? L(`شناسه بورد اختصاصی من: ${boardKey}`, `My exclusive board ID: ${boardKey}`)
            : L('بورد اختصاصی کپی تریدینگ Tgex Academy', 'Tgex Academy Exclusive Copy Trading Board'),
          x: 80, y: 265, width: 560, color: '#f59e0b', fontSize: 24
        }
      ]);
      setImages([
        { id: 'img1', url: adSticker3, x: 860, y: 80, width: 320, height: 320 }
      ]);
    };

    if (!boardKey) {
      clearCanvasSurface();
      setTexts([]);
      setImages([]);
      if (isPublicShared) setBoardNotFound(true);
      return () => {
        cancelled = true;
      };
    }

    let localParsed: any = null;
    try {
      const saved = getDoc<any>(getBoardStorageKey(boardKey), null);
      if (saved) {
        localParsed = saved;
        applyBoardData(localParsed);
      }
    } catch (err) {
      console.error('Error parsing local saved board', err);
    }

    const loadRemoteBoard = async () => {
      setIsLoadingBoard(true);
      try {
        const res = await fetch(`/api/ad-boards/${encodeURIComponent(boardKey)}`, {
          cache: 'no-store'
        });
        if (cancelled) return;

        if (res.ok) {
          const json = await res.json();
          if (cancelled) return;
          if (json?.success && json.board) {
            const remoteTime = json.board.updatedAt ? Date.parse(json.board.updatedAt) : 0;
            const localTime = localParsed?.updatedAt ? Date.parse(localParsed.updatedAt) : 0;

            if (!localParsed || (isPublicShared ? remoteTime >= localTime : remoteTime > localTime)) {
              applyBoardData(json.board);
              try {
                setDoc(getBoardStorageKey(boardKey), json.board);
              } catch {
                // ignore storage quota errors
              }
            }
            return;
          }
        }
      } catch (err) {
        console.warn('Could not load remote ad board, using local copy if available:', err);
      } finally {
        if (!cancelled) setIsLoadingBoard(false);
      }

      if (cancelled || localParsed) return;

      if (!isPublicShared) {
        seedCreatorBoard();
      } else {
        clearCanvasSurface();
        setTexts([]);
        setImages([]);
        setBoardNotFound(true);
      }
    };

    loadRemoteBoard();

    return () => {
      cancelled = true;
    };
  }, [boardKey, isPublicShared]);

  // Fullscreen change listener
  useEffect(() => {
    const handleFullscreenChange = () => {
      if (!document.fullscreenElement) {
        setIsFullscreen(false);
      }
    };
    document.addEventListener('fullscreenchange', handleFullscreenChange);
    return () => document.removeEventListener('fullscreenchange', handleFullscreenChange);
  }, []);

  const toggleFullscreen = () => {
    if (!isFullscreen) {
      if (boardWrapperRef.current?.requestFullscreen) {
        boardWrapperRef.current.requestFullscreen().catch(() => {
          setIsFullscreen(true);
        });
      } else {
        setIsFullscreen(true);
      }
      setIsFullscreen(true);
    } else {
      if (document.fullscreenElement && document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      setIsFullscreen(false);
    }
  };

  // Map pointer position into logical 1280x720 coordinate space
  const getLogicalCoords = (clientX: number, clientY: number) => {
    const container = containerRef.current;
    if (!container) return { x: 0, y: 0 };
    const rect = container.getBoundingClientRect();
    const x = ((clientX - rect.left) / (rect.width || 1)) * CANVAS_WIDTH;
    const y = ((clientY - rect.top) / (rect.height || 1)) * CANVAS_HEIGHT;
    return {
      x: clamp(x, 0, CANVAS_WIDTH),
      y: clamp(y, 0, CANVAS_HEIGHT)
    };
  };

  // Freehand Canvas Pointer Events
  const startDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isPublicShared) return;
    setSelectedElement(null);
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }

    const coords = getLogicalCoords(e.clientX, e.clientY);
    ctx.beginPath();
    ctx.moveTo(coords.x, coords.y);
    setIsDrawing(true);
  };

  const draw = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawing || isPublicShared) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const coords = getLogicalCoords(e.clientX, e.clientY);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.lineWidth = brushSize;
    ctx.strokeStyle = isEraser ? '#090d16' : brushColor;
    ctx.lineTo(coords.x, coords.y);
    ctx.stroke();
  };

  const stopDrawing = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (isDrawing) {
      setIsDrawing(false);
      try {
        e.currentTarget.releasePointerCapture(e.pointerId);
      } catch {
        // ignore
      }
    }
  };

  const handleClearCanvas = () => {
    if (!confirmClear) {
      setConfirmClear(true);
      setTimeout(() => setConfirmClear(false), 3500);
      return;
    }
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
    }
    setConfirmClear(false);
  };

  // Add Custom Elements
  const addTextElement = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newText.trim()) return;

    const boxW = Math.min(540, Math.max(260, newText.trim().length * (newTextSize * 0.65) + 48));
    const newEl: TextElement = {
      id: `text_${Date.now()}`,
      text: newText,
      x: clamp(120, 0, CANVAS_WIDTH - boxW),
      y: 200,
      width: boxW,
      color: newTextColor,
      fontSize: newTextSize
    };

    setTexts(prev => [...prev, newEl]);
    setSelectedElement({ id: newEl.id, type: 'text' });
    setNewText('');
  };

  const addImageElement = (e: React.FormEvent) => {
    e.preventDefault();
    const url = imageUrlInput.trim() || adSticker2;

    const createWithSize = (w: number, h: number) => {
      const newEl: ImageElement = {
        id: `img_${Date.now()}`,
        url,
        x: clamp(Math.round((CANVAS_WIDTH - w) / 2), 0, CANVAS_WIDTH - w),
        y: clamp(Math.round((CANVAS_HEIGHT - h) / 2), 0, CANVAS_HEIGHT - h),
        width: w,
        height: h
      };
      setImages(prev => [...prev, newEl]);
      setSelectedElement({ id: newEl.id, type: 'image' });
    };

    const probe = new Image();
    probe.crossOrigin = 'anonymous';
    probe.onload = () => {
      const natW = probe.naturalWidth || 240;
      const natH = probe.naturalHeight || 240;
      const targetW = 260;
      const targetH = clamp(Math.round(targetW * (natH / natW)), 80, 520);
      createWithSize(targetW, targetH);
    };
    probe.onerror = () => {
      createWithSize(240, 240);
    };
    probe.src = url;
    setImageUrlInput('');
  };

  // Pointer Drag & Corner Resize in strict 1280x720 coordinate space
  const startElementInteraction = (
    e: React.PointerEvent,
    id: string,
    type: 'text' | 'image',
    mode: 'drag' | 'resize'
  ) => {
    if (isPublicShared) return;
    e.stopPropagation();

    try {
      containerRef.current?.setPointerCapture(e.pointerId);
    } catch {
      // ignore if pointer capture unavailable
    }

    const coords = getLogicalCoords(e.clientX, e.clientY);
    setSelectedElement({ id, type });

    if (type === 'text') {
      const el = texts.find(t => t.id === id);
      if (!el) return;
      const currentW = el.width || DEFAULT_TEXT_BOX_WIDTH;
      setInteraction({
        mode,
        id,
        type,
        offsetX: coords.x - el.x,
        offsetY: coords.y - el.y,
        startX: coords.x,
        startY: coords.y,
        startWidth: currentW,
        startHeight: el.fontSize
      });
    } else {
      const el = images.find(img => img.id === id);
      if (!el) return;
      setInteraction({
        mode,
        id,
        type,
        offsetX: coords.x - el.x,
        offsetY: coords.y - el.y,
        startX: coords.x,
        startY: coords.y,
        startWidth: el.width,
        startHeight: el.height
      });
    }
  };

  const handleContainerPointerMove = (e: React.PointerEvent) => {
    if (!interaction || isPublicShared) return;
    const coords = getLogicalCoords(e.clientX, e.clientY);

    if (interaction.mode === 'drag') {
      if (interaction.type === 'text') {
        setTexts(prev =>
          prev.map(t => {
            if (t.id !== interaction.id) return t;
            const boxW = t.width || DEFAULT_TEXT_BOX_WIDTH;
            const maxX = Math.max(0, CANVAS_WIDTH - boxW);
            const maxY = Math.max(0, CANVAS_HEIGHT - 56);
            return {
              ...t,
              x: clamp(Math.round(coords.x - interaction.offsetX), 0, maxX),
              y: clamp(Math.round(coords.y - interaction.offsetY), 0, maxY)
            };
          })
        );
      } else {
        setImages(prev =>
          prev.map(img => {
            if (img.id !== interaction.id) return img;
            const maxX = Math.max(0, CANVAS_WIDTH - img.width);
            const maxY = Math.max(0, CANVAS_HEIGHT - img.height);
            return {
              ...img,
              x: clamp(Math.round(coords.x - interaction.offsetX), 0, maxX),
              y: clamp(Math.round(coords.y - interaction.offsetY), 0, maxY)
            };
          })
        );
      }
    } else {
      // Corner resize mode
      const dx = coords.x - interaction.startX;
      const dy = coords.y - interaction.startY;
      if (interaction.type === 'image') {
        setImages(prev =>
          prev.map(img => {
            if (img.id !== interaction.id) return img;
            const newW = clamp(Math.round(interaction.startWidth + dx), 64, CANVAS_WIDTH - img.x);
            const newH = clamp(Math.round(interaction.startHeight + dy), 64, CANVAS_HEIGHT - img.y);
            return { ...img, width: newW, height: newH };
          })
        );
      } else {
        setTexts(prev =>
          prev.map(t => {
            if (t.id !== interaction.id) return t;
            const newW = clamp(Math.round(interaction.startWidth + dx), 140, CANVAS_WIDTH - t.x);
            return { ...t, width: newW };
          })
        );
      }
    }
  };

  const handleInteractionEnd = (e?: React.PointerEvent) => {
    if (e) {
      try {
        if (containerRef.current?.hasPointerCapture(e.pointerId)) {
          containerRef.current.releasePointerCapture(e.pointerId);
        }
      } catch {
        // ignore
      }
    }
    setInteraction(null);
  };

  const removeText = (id: string) => {
    setTexts(prev => prev.filter(t => t.id !== id));
    if (selectedElement?.id === id) setSelectedElement(null);
  };

  const removeImage = (id: string) => {
    setImages(prev => prev.filter(img => img.id !== id));
    if (selectedElement?.id === id) setSelectedElement(null);
  };

  const persistCurrentBoard = async (): Promise<boolean> => {
    if (!boardKey) return false;

    let canvasImage = '';
    const canvas = canvasRef.current;
    if (canvas) {
      try {
        canvasImage = canvas.toDataURL('image/png');
      } catch (err) {
        console.warn('Canvas export warning:', err);
      }
    }

    const dataToSave = {
      ownerId: boardKey,
      texts,
      images,
      title: boardTitle,
      canvasImage,
      updatedAt: new Date().toISOString()
    };

    try {
      setDoc(getBoardStorageKey(boardKey), dataToSave);
    } catch (err) {
      console.warn('LocalStorage save warning:', err);
    }

    try {
      const res = await fetch(`/api/ad-boards/${encodeURIComponent(boardKey)}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataToSave)
      });
      return res.ok;
    } catch (err) {
      console.warn('Remote AdBoard save warning:', err);
      return false;
    }
  };

  const handleSaveBoard = async () => {
    await persistCurrentBoard();
    setSavedSuccess(true);
    setTimeout(() => {
      setSavedSuccess(false);
    }, 3000);
  };

  const getShareLink = () => {
    return `${window.location.origin}/?shareAds=${encodeURIComponent(boardKey)}`;
  };

  const handleCopyLink = async () => {
    // Persist the creator's exact current board before copying so the public link always shows this user's board
    await persistCurrentBoard();
    const link = getShareLink();
    const onDone = () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    };
    const fallbackCopy = () => {
      const ta = document.createElement('textarea');
      ta.value = link;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        // ignore
      }
      document.body.removeChild(ta);
      onDone();
    };
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(onDone).catch(fallbackCopy);
    } else {
      fallbackCopy();
    }
  };

  const STICKERS = [
    adSticker1,
    adSticker2,
    adSticker3,
    adSticker4
  ];

  const handleAddSticker = (url: string) => {
    const newEl: ImageElement = {
      id: `img_${Date.now()}`,
      url,
      x: 480,
      y: 200,
      width: 220,
      height: 220
    };
    setImages(prev => [...prev, newEl]);
    setSelectedElement({ id: newEl.id, type: 'image' });
  };

  return (
    <div className="w-full space-y-6 text-slate-100 min-w-0" dir={dir}>
      
      {/* Top Header & Actions Bar */}
      {!isPublicShared && (
        <div className="p-6 rounded-3xl bg-slate-900/90 border border-white/10 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-xl">
          <div className="space-y-1">
            <h2 className="text-xl font-black text-white flex items-center gap-2.5">
              <Megaphone className="text-blue-500 w-5 h-5 animate-pulse" />
              <span>{L('سازنده بورد و کمپین‌های تبلیغاتی (Ad Creator 16:9)', 'Ad Board & Campaign Creator (16:9)')}</span>
            </h2>
            <p className="text-xs text-slate-400">
              {L(
                'بورد تمام‌عرض اختصاصی خود را در نسبت استاندارد ۱۶:۹ با ابزارهای نقاشی، استیکرها و داده‌های گوگل‌شیت طراحی کرده و لینک اختصاصی آن را منتشر کنید.',
                'Design your full-width 16:9 board with drawing tools, stickers, and spreadsheet-style text, then share its exclusive link.'
              )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={toggleFullscreen}
              className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs flex items-center gap-2 border border-white/10 transition cursor-pointer"
              title={L('تمام‌صفحه بورد', 'Fullscreen board')}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4 text-cyan-400" /> : <Maximize2 className="w-4 h-4 text-cyan-400" />}
              <span>{isFullscreen ? L('خروج از تمام‌صفحه', 'Exit fullscreen') : L('حالت تمام‌صفحه (16:9)', 'Fullscreen mode (16:9)')}</span>
            </button>

            <button
              onClick={handleSaveBoard}
              className={`px-4 py-2 rounded-xl text-white font-bold text-xs flex items-center gap-2 transition cursor-pointer shadow-lg ${
                savedSuccess
                  ? 'bg-emerald-500 text-white shadow-emerald-500/40 ring-2 ring-emerald-400/50'
                  : 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/30'
              }`}
            >
              {savedSuccess ? <Check className="w-4 h-4 text-white" /> : <Save className="w-4 h-4" />}
              <span>{savedSuccess ? L('با موفقیت ذخیره شد!', 'Saved successfully!') : L('ذخیره طرح بورد', 'Save board')}</span>
            </button>

            <button
              onClick={handleCopyLink}
              className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-2 transition cursor-pointer ${
                copied ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/30'
              }`}
            >
              {copied ? <Check className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
              <span>{copied ? L('لینک کپی شد!', 'Link copied!') : L('کپی لینک بدون لاگین', 'Copy public link')}</span>
            </button>
          </div>
        </div>
      )}

      {/* Editor Controls - Placed cleanly ABOVE the 16:9 Canvas */}
      {!isPublicShared && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          
          {/* Card 1: Board Title */}
          <div className="p-4 rounded-2xl bg-slate-900/80 border border-white/10 space-y-2.5 flex flex-col justify-between">
            <div>
              <h3 className="text-xs font-bold text-slate-300 flex items-center gap-1.5 mb-2">
                <FileSpreadsheet className="w-3.5 h-3.5 text-blue-400" />
                <span>{L('عنوان عمومی بورد', 'Public board title')}</span>
              </h3>
              <input
                type="text"
                value={boardTitle}
                onChange={(e) => setBoardTitle(e.target.value)}
                className="w-full p-2.5 bg-slate-950 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-blue-500"
                placeholder={L('عنوان صفحه تبلیغاتی...', 'Promotional board title...')}
              />
            </div>
            <span className="text-[10px] text-slate-500 font-mono">{L('فرمت خروجی: 16:9 Full HD', 'Output format: 16:9 Full HD')}</span>
          </div>

          {/* Card 2: Paint Tools */}
          <div className="p-4 rounded-2xl bg-slate-900/80 border border-white/10 space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                <Paintbrush className="w-3.5 h-3.5 text-blue-400" />
                <span>{L('قلم‌مو و نقاشی', 'Brush & Drawing')}</span>
              </h3>
              <span className="text-[10px] text-slate-400 font-mono">{brushSize}px</span>
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              {['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#ec4899', '#ffffff'].map((color) => (
                <button
                  key={color}
                  onClick={() => {
                    setBrushColor(color);
                    setIsEraser(false);
                  }}
                  className={`w-5 h-5 rounded-full border transition-transform ${
                    brushColor === color && !isEraser ? 'scale-125 border-white ring-2 ring-blue-500/40' : 'border-transparent opacity-80'
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
              <input
                type="range"
                min="2"
                max="25"
                value={brushSize}
                onChange={(e) => setBrushSize(parseInt(e.target.value))}
                className="flex-1 accent-blue-500 bg-slate-950 rounded-lg cursor-pointer h-1.5 min-w-[60px]"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 pt-1">
              <button
                type="button"
                onClick={() => setIsEraser(!isEraser)}
                className={`py-1.5 px-2 rounded-xl text-[10px] font-bold border transition text-center ${
                  isEraser 
                    ? 'bg-amber-600/20 text-amber-300 border-amber-500' 
                    : 'bg-slate-950 text-slate-300 border-white/5 hover:bg-slate-800'
                }`}
              >
                {isEraser ? L('قلم‌مو فعال', 'Brush active') : L('پاک‌کن', 'Eraser')}
              </button>

              <button
                type="button"
                onClick={handleClearCanvas}
                className={`py-1.5 px-2 rounded-xl text-[10px] font-bold border transition text-center ${
                  confirmClear
                    ? 'bg-rose-600 text-white border-rose-400'
                    : 'bg-rose-950/40 text-rose-300 border-rose-500/20 hover:bg-rose-900/30'
                }`}
              >
                {confirmClear ? L('تایید پاک‌سازی؟', 'Confirm clear?') : L('پاک کردن بورد', 'Clear board')}
              </button>
            </div>
          </div>

          {/* Card 3: Dynamic Text Overlay */}
          <div className="p-4 rounded-2xl bg-slate-900/80 border border-white/10 space-y-2.5">
            <h3 className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <Type className="w-3.5 h-3.5 text-emerald-400" />
              <span>{L('درج متغیرها و متن (Google Sheets)', 'Add text & variables (Google Sheets)')}</span>
            </h3>

            <form onSubmit={addTextElement} className="space-y-2">
              <input
                type="text"
                required
                value={newText}
                onChange={(e) => setNewText(e.target.value)}
                placeholder={L('متن دلخواه خود را بنویسید...', 'Type your custom text...')}
                className="w-full p-2 bg-slate-950 border border-white/10 rounded-xl text-xs text-white focus:outline-none focus:border-emerald-500"
              />

              <div className="flex items-center gap-2">
                <input
                  type="color"
                  value={newTextColor}
                  onChange={(e) => setNewTextColor(e.target.value)}
                  className="w-7 h-7 rounded-lg bg-transparent border-0 cursor-pointer p-0 shrink-0"
                  title={L('رنگ متن', 'Text color')}
                />
                <select
                  value={newTextSize}
                  onChange={(e) => setNewTextSize(parseInt(e.target.value))}
                  className="flex-1 p-1.5 bg-slate-950 border border-white/10 rounded-lg text-[10px] text-white focus:outline-none"
                >
                  <option value="18">{L('کوچک (18px)', 'Small (18px)')}</option>
                  <option value="24">{L('متوسط (24px)', 'Medium (24px)')}</option>
                  <option value="32">{L('بزرگ (32px)', 'Large (32px)')}</option>
                  <option value="42">{L('تیتر اصلی (42px)', 'Headline (42px)')}</option>
                </select>
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs flex items-center gap-1 shrink-0 transition cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{L('افزودن', 'Add')}</span>
                </button>
              </div>
            </form>
          </div>

          {/* Card 4: Image & Stickers */}
          <div className="p-4 rounded-2xl bg-slate-900/80 border border-white/10 space-y-2.5">
            <h3 className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-purple-400" />
              <span>{L('تصاویر و استیکرها', 'Images & Stickers')}</span>
            </h3>

            <div className="flex items-center gap-1.5">
              {STICKERS.map((st, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleAddSticker(st)}
                  className="rounded-lg overflow-hidden border border-white/10 bg-slate-950 w-8 h-8 hover:scale-110 transition shrink-0"
                  title={L('افزودن استیکر به صفحه', 'Add sticker to board')}
                >
                  <img loading="lazy" src={st} className="w-full h-full object-cover" alt="sticker" />
                </button>
              ))}
            </div>

            <form onSubmit={addImageElement} className="flex gap-1.5 pt-1">
              <input
                type="url"
                value={imageUrlInput}
                onChange={(e) => setImageUrlInput(e.target.value)}
                placeholder={L('آدرس URL عکس...', 'Image URL...')}
                className="w-full p-1.5 bg-slate-950 border border-white/10 rounded-lg text-[10px] text-white focus:outline-none focus:border-purple-500"
              />
              <button
                type="submit"
                className="px-2.5 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs shrink-0 transition"
              >
                {L('+ عکس', '+ Image')}
              </button>
            </form>
          </div>

        </div>
      )}

      {/* Shared Presentation Banner (For Public Viewers) */}
      {isPublicShared && (
        <div className="p-5 rounded-3xl bg-slate-900/90 border border-white/15 flex flex-col md:flex-row items-center justify-between gap-4 shadow-xl">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-2xl bg-blue-600/20 border border-blue-500/30 text-blue-400">
              <Megaphone className="w-6 h-6 animate-bounce" />
            </div>
            <div>
              <h1 className="text-lg font-black text-white">{boardTitle}</h1>
              <p className="text-xs text-slate-400 mt-0.5">
                {L(
                  `صفحه رسمی تبلیغات و بورد اختصاصی Tgex Academy Live (شناسه ناشر: ${boardKey})`,
                  `Official Tgex Academy Live ads & personal board page (publisher ID: ${boardKey})`
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={toggleFullscreen}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold flex items-center gap-2 border border-white/10 transition cursor-pointer"
            >
              <Maximize2 className="w-4 h-4 text-cyan-400" />
              <span>{L('نمایش تمام‌صفحه ۱۶:۹', 'View 16:9 fullscreen')}</span>
            </button>
            <div className="text-[10px] text-emerald-400 bg-emerald-950/40 border border-emerald-500/20 px-3 py-1.5 rounded-xl font-mono">
              Live Verified • No Login Required
            </div>
          </div>
        </div>
      )}

      {isPublicShared && !isLoadingBoard && boardNotFound && (
        <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-500/30 text-amber-200 text-xs text-center font-bold">
          {L(
            `این بورد تبلیغاتی برای شناسه (${boardKey}) هنوز توسط کاربر ذخیره یا منتشر نشده است.`,
            `This promotional board (${boardKey}) has not been saved or published by the user yet.`
          )}
        </div>
      )}

      {/* 
        ========================================================================
        FULL-WIDTH 16:9 CANVAS BOARD CONTAINER (UNIFORMLY SCALED 1280x720 STAGE)
        ========================================================================
      */}
      <div 
        ref={boardWrapperRef}
        className={`w-full transition-all duration-300 ${
          isFullscreen 
            ? 'fixed inset-0 z-[9999] bg-black/95 flex flex-col items-center justify-center p-4 sm:p-8 backdrop-blur-2xl' 
            : 'relative'
        }`}
      >
        {/* Fullscreen Floating Header Bar */}
        {isFullscreen && (
          <div className="w-full max-w-7xl mx-auto flex items-center justify-between pb-4 text-white">
            <div className="flex items-center gap-3">
              <div className="w-3 h-3 rounded-full bg-emerald-400 animate-ping" />
              <h2 className="text-base font-bold text-white truncate">{boardTitle}</h2>
              <span className="text-xs text-blue-400 font-mono bg-blue-500/10 px-2 py-0.5 rounded-md">16:9 Cinema Mode</span>
            </div>

            <div className="flex items-center gap-2">
              {!isPublicShared && (
                <button
                  onClick={handleSaveBoard}
                  className={`px-3.5 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-lg ${
                    savedSuccess
                      ? 'bg-emerald-500 text-white shadow-emerald-500/40'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white'
                  }`}
                >
                  {savedSuccess ? <Check className="w-3.5 h-3.5" /> : <Save className="w-3.5 h-3.5" />}
                  <span>{savedSuccess ? L('ذخیره شد', 'Saved') : L('ذخیره', 'Save')}</span>
                </button>
              )}

              <button
                onClick={toggleFullscreen}
                className="px-4 py-1.5 rounded-xl bg-rose-600/30 hover:bg-rose-600 text-rose-200 hover:text-white border border-rose-500/30 text-xs font-bold flex items-center gap-2 transition cursor-pointer"
              >
                <X className="w-4 h-4" />
                <span>{L('خروج از تمام‌صفحه (ESC)', 'Exit fullscreen (ESC)')}</span>
              </button>
            </div>
          </div>
        )}

        {/* The 16:9 Responsive Wrapper with Uniformly Scaled 1280x720 Coordinate Stage */}
        <div
          ref={containerRef}
          onPointerMove={handleContainerPointerMove}
          onPointerUp={handleInteractionEnd}
          onPointerCancel={handleInteractionEnd}
          onPointerLeave={handleInteractionEnd}
          className={`relative aspect-[16/9] rounded-2xl sm:rounded-3xl bg-[#090d16] border border-white/15 overflow-hidden select-none shadow-2xl shadow-black/90 mx-auto ${
            isFullscreen ? 'w-full max-w-[min(100%,calc((100vh-120px)*16/9))]' : 'w-full'
          }`}
          style={{ touchAction: 'none' }}
          dir="ltr"
        >
          {/* Fixed 1280x720 Logical Coordinate Stage — scales identically on mobile, tablet & desktop */}
          <div
            style={{
              width: `${CANVAS_WIDTH}px`,
              height: `${CANVAS_HEIGHT}px`,
              transform: `scale(${stageScale})`,
              transformOrigin: 'top left'
            }}
            className="relative"
          >
            {/* Google Sheets / Spreadsheet Style Background Grid Matrix */}
            <div className="absolute inset-0 grid grid-cols-16 grid-rows-9 opacity-15 pointer-events-none">
              {Array.from({ length: 144 }).map((_, i) => (
                <div key={i} className="border-r border-b border-white/30" />
              ))}
            </div>

            {/* High-Resolution 16:9 Canvas for Freehand Drawing */}
            <canvas
              ref={canvasRef}
              width={CANVAS_WIDTH}
              height={CANVAS_HEIGHT}
              onPointerDown={startDrawing}
              onPointerMove={draw}
              onPointerUp={stopDrawing}
              onPointerCancel={stopDrawing}
              className={`absolute inset-0 w-full h-full z-10 ${
                isPublicShared ? 'pointer-events-none' : 'cursor-crosshair'
              }`}
            />

            {/* Text Overlays — Positioned and sized strictly in 1280x720 pixel coordinates */}
            {texts.map((t) => {
              const isSelected = !isPublicShared && selectedElement?.id === t.id && selectedElement?.type === 'text';
              const boxWidth = t.width || DEFAULT_TEXT_BOX_WIDTH;
              return (
                <div
                  key={t.id}
                  onPointerDown={(e) => startElementInteraction(e, t.id, 'text', 'drag')}
                  dir={isFa ? 'rtl' : 'ltr'}
                  style={{
                    left: `${t.x}px`,
                    top: `${t.y}px`,
                    width: `${boxWidth}px`,
                    color: t.color,
                    fontSize: `${t.fontSize}px`
                  }}
                  className={`absolute z-20 px-4 py-2 rounded-2xl select-none font-black leading-snug ${isFa ? 'text-right' : 'text-left'} whitespace-pre-wrap break-words ${
                    isPublicShared
                      ? 'border border-transparent bg-slate-950/45 backdrop-blur-sm'
                      : isSelected
                        ? 'border-2 border-blue-400 bg-slate-950/90 cursor-move shadow-xl ring-4 ring-blue-500/20'
                        : 'border border-dashed border-white/35 hover:border-blue-400 bg-slate-950/85 cursor-move shadow-lg'
                  }`}
                >
                  <span>{t.text}</span>
                  {!isPublicShared && (
                    <>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => removeText(t.id)}
                        className={`absolute -top-3 -right-3 w-7 h-7 rounded-full bg-rose-600 text-white hover:bg-rose-500 flex items-center justify-center shadow-lg transition cursor-pointer ${
                          isSelected ? 'opacity-100' : 'opacity-0 hover:opacity-100 focus:opacity-100'
                        }`}
                        title={L('حذف متن', 'Delete text')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                      {isSelected && (
                        <div
                          onPointerDown={(e) => startElementInteraction(e, t.id, 'text', 'resize')}
                          title={L('تغییر عرض کادر', 'Resize text box')}
                          className="absolute -bottom-2 -right-2 w-5 h-5 rounded-md bg-blue-500 border-2 border-white cursor-ew-resize shadow-md"
                        />
                      )}
                    </>
                  )}
                </div>
              );
            })}

            {/* Image & Sticker Overlays — Exact 1280x720 position & dimensions */}
            {images.map((img) => {
              const isSelected = !isPublicShared && selectedElement?.id === img.id && selectedElement?.type === 'image';
              return (
                <div
                  key={img.id}
                  onPointerDown={(e) => startElementInteraction(e, img.id, 'image', 'drag')}
                  style={{
                    left: `${img.x}px`,
                    top: `${img.y}px`,
                    width: `${img.width}px`,
                    height: `${img.height}px`
                  }}
                  className={`absolute z-20 select-none p-1 rounded-2xl ${
                    isPublicShared
                      ? 'border border-transparent overflow-hidden'
                      : isSelected
                        ? 'border-2 border-purple-400 cursor-move bg-slate-950/40 shadow-2xl ring-4 ring-purple-500/20'
                        : 'border border-dashed border-white/35 hover:border-purple-400 cursor-move bg-slate-950/40 shadow-xl'
                  }`}
                >
                  <img
                    loading="lazy"
                    src={img.url}
                    alt="Ad Graphic"
                    className="w-full h-full object-contain rounded-xl pointer-events-none"
                  />
                  {!isPublicShared && (
                    <>
                      <button
                        type="button"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={() => removeImage(img.id)}
                        className={`absolute -top-3 -right-3 w-7 h-7 rounded-full bg-rose-600 text-white hover:bg-rose-500 flex items-center justify-center shadow-lg transition z-30 cursor-pointer ${
                          isSelected ? 'opacity-100' : 'opacity-80 hover:opacity-100'
                        }`}
                        title={L('حذف تصویر', 'Delete image')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                      <div
                        onPointerDown={(e) => startElementInteraction(e, img.id, 'image', 'resize')}
                        title={L('تغییر اندازه تصویر', 'Resize image')}
                        className={`absolute -bottom-2 -right-2 w-5 h-5 rounded-md bg-purple-500 border-2 border-white cursor-nwse-resize shadow-md z-30 transition ${
                          isSelected ? 'opacity-100 scale-110' : 'opacity-75 hover:opacity-100'
                        }`}
                      />
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Floating Canvas Quick Actions */}
          <div className="absolute top-3 left-3 sm:top-4 sm:left-4 z-30 flex items-center gap-2">
            <button
              type="button"
              onClick={toggleFullscreen}
              className="p-2 sm:p-2.5 rounded-xl bg-slate-950/80 hover:bg-slate-800 text-white border border-white/10 backdrop-blur-md shadow-lg transition cursor-pointer"
              title={L('تمام‌صفحه', 'Fullscreen')}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4 text-cyan-400" /> : <Maximize2 className="w-4 h-4 text-cyan-400" />}
            </button>
          </div>

          {/* Watermark Notice */}
          <div className="hidden sm:block absolute bottom-3 left-4 z-30 text-[10px] text-slate-500 font-mono pointer-events-none bg-slate-950/70 px-2 py-0.5 rounded-md border border-white/5">
            Tgex Academy AdSpace 16:9 • {CANVAS_WIDTH}x{CANVAS_HEIGHT}
          </div>
        </div>
      </div>

      {/* Footer Info Callout */}
      {!isPublicShared && (
        <div className="p-4 rounded-2xl bg-blue-950/30 border border-blue-500/20 text-xs text-blue-300 flex flex-col sm:flex-row items-center gap-3 justify-between">
          <span className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-blue-400 shrink-0" />
            <span>
              {L(
                'بورد در تمام دستگاه‌ها (تبلت، لپ‌تاپ و موبایل) نسبت ابعاد ۱۶:۹ و جایگاه دقیق تمام کادرها را به صورت یکپارچه حفظ می‌کند.',
                'The board preserves its 16:9 aspect ratio and exact element positions consistently across tablets, laptops, and mobile devices.'
              )}
            </span>
          </span>

          <div className="flex items-center gap-2 font-mono text-[11px] text-slate-400">
            <span>{L('نسبت تصویر: ۱۶ به ۹', 'Aspect ratio: 16:9')}</span>
            <span>•</span>
            <span className="text-emerald-400 font-bold">{L('سازگار با تمامی مرورگرها', 'Works in all browsers')}</span>
          </div>
        </div>
      )}

    </div>
  );
};

