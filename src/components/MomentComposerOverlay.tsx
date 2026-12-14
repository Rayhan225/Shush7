import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  X,
  SwitchCamera,
  ImagePlus,
  Send,
  Zap,
  ZapOff,
  Type,
  PenTool,
  Users,
  Camera,
  Check,
  Undo2,
  Smile,
  Sparkles,
  SlidersHorizontal,
  RotateCw,
  RotateCcw,
} from 'lucide-react';
import type { Contact, MomentAudience, MomentLifetime, MomentMediaKind } from '../types/shush';
import { getContactDisplayName } from '../data/seedData';
import { useBackHandler } from '../utils/backNavigation';
import { hapticTick } from '../transport/transportClient';
import { classifyFileKind } from '../storage/mediaStore';

export interface ComposedMomentPayload {
  mediaKind: MomentMediaKind;
  imageDataUrl: string;
  textBg?: string;
  textFont?: string;
  textContent?: string;
  caption: string;
  lifetime: MomentLifetime;
  audience: MomentAudience;
  audienceContactIds: string[];
}

interface MomentComposerOverlayProps {
  contacts: Contact[];
  initialMode?: 'camera' | 'text';
  onPublish: (payload: ComposedMomentPayload) => void;
  onClose: () => void;
  onNotify: (msg: string) => void;
}

interface MomentFilterPreset {
  id: string;
  name: string;
  cssFilter: string;
  tintColor?: string;
  tintAlpha?: number;
  blendMode?: GlobalCompositeOperation;
  vignetteBoost?: number;
}

const CUSTOM_MOMENT_FILTERS: MomentFilterPreset[] = [
  { id: 'original', name: 'Original', cssFilter: '' },
  {
    id: 'vivid',
    name: 'Vivid',
    cssFilter: 'contrast(1.14) saturate(1.32) brightness(1.03)',
    tintColor: '#ff7b54',
    tintAlpha: 0.05,
    blendMode: 'soft-light',
  },
  {
    id: 'golden',
    name: 'Golden',
    cssFilter: 'sepia(0.24) saturate(1.26) contrast(1.06) brightness(1.05)',
    tintColor: '#f59e0b',
    tintAlpha: 0.14,
    blendMode: 'soft-light',
    vignetteBoost: 0.16,
  },
  {
    id: 'sunset',
    name: 'Sunset',
    cssFilter: 'contrast(1.12) saturate(1.22) hue-rotate(-8deg)',
    tintColor: '#f43f5e',
    tintAlpha: 0.14,
    blendMode: 'overlay',
    vignetteBoost: 0.2,
  },
  {
    id: 'noir',
    name: 'Noir',
    cssFilter: 'grayscale(1) contrast(1.3) brightness(0.96)',
    vignetteBoost: 0.32,
  },
  {
    id: 'cyber',
    name: 'Cyber',
    cssFilter: 'contrast(1.22) saturate(1.38) hue-rotate(12deg)',
    tintColor: '#06b6d4',
    tintAlpha: 0.15,
    blendMode: 'color-dodge',
    vignetteBoost: 0.22,
  },
  {
    id: 'vintage',
    name: 'Vintage',
    cssFilter: 'sepia(0.38) contrast(0.94) brightness(1.04) saturate(0.88)',
    tintColor: '#d97706',
    tintAlpha: 0.11,
    blendMode: 'multiply',
    vignetteBoost: 0.28,
  },
  {
    id: 'emerald',
    name: 'Emerald',
    cssFilter: 'contrast(1.1) saturate(1.16) brightness(1.02)',
    tintColor: '#10b981',
    tintAlpha: 0.12,
    blendMode: 'soft-light',
    vignetteBoost: 0.14,
  },
];

const TEXT_CARD_BACKGROUNDS = [
  'linear-gradient(135deg, #0f172a 0%, #1e3a8a 55%, #0ea5e9 100%)',
  'linear-gradient(135deg, #3b0764 0%, #9333ea 50%, #ec4899 100%)',
  'linear-gradient(135deg, #064e3b 0%, #059669 55%, #10b981 100%)',
  'linear-gradient(135deg, #450a0a 0%, #dc2626 55%, #f97316 100%)',
  'linear-gradient(135deg, #18181b 0%, #3f3f46 55%, #71717a 100%)',
  'linear-gradient(135deg, #1e1b4b 0%, #4338ca 55%, #06b6d4 100%)',
];

const TEXT_FONTS = [
  { id: 'display', label: 'Bold', className: 'font-display font-bold' },
  { id: 'serif', label: 'Serif', className: 'font-serif italic font-semibold' },
  { id: 'mono', label: 'Mono', className: 'font-mono font-semibold tracking-tight' },
];

const OVERLAY_TEXT_STYLES = [
  { id: 'glass', label: 'Glass' },
  { id: 'banner', label: 'Banner' },
  { id: 'neon', label: 'Glow' },
  { id: 'clean', label: 'Clean' },
] as const;

const QUICK_STICKERS = ['✨', '🔥', '❤️', '😂', '🎉', '👀', '🌙', '💯', '🫶', '⚡'];

const DRAW_COLORS = ['#ffffff', '#38bdf8', '#f43f5e', '#facc15', '#34d399', '#a855f7'];
const BRUSH_SIZES = [
  { id: 'sm', label: 'Fine', px: 4 },
  { id: 'md', label: 'Med', px: 8 },
  { id: 'lg', label: 'Bold', px: 14 },
];

type ActivePhotoTool = 'none' | 'filters' | 'adjust' | 'draw' | 'sticker';

function compressPhotoFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 1280;
        const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return reject(new Error('Canvas unavailable'));
        ctx.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => reject(new Error('Invalid image'));
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function rotateImageDataUrl90(dataUrl: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.height;
      canvas.height = img.width;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(Math.PI / 2);
      ctx.drawImage(img, -img.width / 2, -img.height / 2);
      resolve(canvas.toDataURL('image/jpeg', 0.88));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export const MomentComposerOverlay: React.FC<MomentComposerOverlayProps> = ({
  contacts,
  initialMode = 'camera',
  onPublish,
  onClose,
  onNotify,
}) => {
  const [mode, setMode] = useState<'camera' | 'text'>(initialMode);
  const [facing, setFacing] = useState<'user' | 'environment'>('environment');
  const [torchOn, setTorchOn] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(1);

  // Captured photo draft
  const [capturedImage, setCapturedImage] = useState<string | null>(null);

  // High-quality filters & adjustments
  const [activeTool, setActiveTool] = useState<ActivePhotoTool>('none');
  const [selectedFilterId, setSelectedFilterId] = useState<string>('original');
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [saturation, setSaturation] = useState(100);
  const [vignette, setVignette] = useState(0);

  // Drawing, text overlay & stickers
  const [drawColor, setDrawColor] = useState(DRAW_COLORS[0]);
  const [brushPx, setBrushPx] = useState(8);
  const [strokeCount, setStrokeCount] = useState(0);
  const [overlayText, setOverlayText] = useState('');
  const [overlayTextStyle, setOverlayTextStyle] =
    useState<(typeof OVERLAY_TEXT_STYLES)[number]['id']>('glass');
  const [overlayTextColor, setOverlayTextColor] = useState('#ffffff');
  const [editingOverlayText, setEditingOverlayText] = useState(false);
  const [stamps, setStamps] = useState<{ id: string; text: string; x: number; y: number }[]>([]);
  const [draggingStampId, setDraggingStampId] = useState<string | null>(null);

  // Text status card
  const [textContent, setTextContent] = useState('');
  const [bgIdx, setBgIdx] = useState(0);
  const [fontIdx, setFontIdx] = useState(0);

  // Common metadata
  const [caption, setCaption] = useState('');
  const [lifetime, setLifetime] = useState<MomentLifetime>('24h');
  const [audience, setAudience] = useState<MomentAudience>('all');
  const [audienceContactIds, setAudienceContactIds] = useState<string[]>([]);
  const [audienceSheetOpen, setAudienceSheetOpen] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const pinchDistRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);

  // Drawing canvas on top of captured photo
  const drawCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<{ color: string; sizePx: number; points: [number, number][] }[]>([]);
  const activeStrokeRef = useRef<{ color: string; sizePx: number; points: [number, number][] } | null>(null);

  const shareableContacts = contacts.filter((c) => !c.isSelfNotes);

  const selectedFilter = useMemo(
    () => CUSTOM_MOMENT_FILTERS.find((f) => f.id === selectedFilterId) || CUSTOM_MOMENT_FILTERS[0],
    [selectedFilterId]
  );

  const combinedCssFilter = useMemo(() => {
    const parts: string[] = [];
    if (selectedFilter.cssFilter) parts.push(selectedFilter.cssFilter);
    if (brightness !== 100) parts.push(`brightness(${(brightness / 100).toFixed(2)})`);
    if (contrast !== 100) parts.push(`contrast(${(contrast / 100).toFixed(2)})`);
    if (saturation !== 100) parts.push(`saturate(${(saturation / 100).toFixed(2)})`);
    return parts.join(' ') || 'none';
  }, [selectedFilter, brightness, contrast, saturation]);

  const effectiveVignette = Math.min(0.85, (vignette / 100) + (selectedFilter.vignetteBoost || 0));

  const hasPhotoEdits =
    selectedFilterId !== 'original' ||
    brightness !== 100 ||
    contrast !== 100 ||
    saturation !== 100 ||
    vignette > 0 ||
    strokeCount > 0 ||
    stamps.length > 0 ||
    overlayText.trim().length > 0;

  const resetPhotoEdits = () => {
    setSelectedFilterId('original');
    setBrightness(100);
    setContrast(100);
    setSaturation(100);
    setVignette(0);
    strokesRef.current = [];
    setStrokeCount(0);
    redrawOverlayCanvas();
    setStamps([]);
    setOverlayText('');
    setActiveTool('none');
  };

  useBackHandler(true, 100, () => {
    if (audienceSheetOpen) {
      setAudienceSheetOpen(false);
      return;
    }
    if (editingOverlayText) {
      setEditingOverlayText(false);
      return;
    }
    if (capturedImage) {
      setCapturedImage(null);
      resetPhotoEdits();
      return;
    }
    onClose();
  });

  // Manage live camera stream when in camera mode and not previewing
  useEffect(() => {
    if (mode === 'text' || capturedImage) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      return;
    }

    let cancelled = false;
    const startCamera = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: facing,
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
      } catch {
        onNotify('Camera unavailable — pick a photo from gallery, or post a text card.');
      }
    };
    void startCamera();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [mode, facing, capturedImage, onNotify]);

  // Apply torch / zoom constraints cleanly if hardware supports it
  useEffect(() => {
    const track = streamRef.current?.getVideoTracks?.()[0];
    if (!track || typeof track.applyConstraints !== 'function') return;
    const advanced: Record<string, unknown> = {};
    if (facing === 'environment') advanced.torch = torchOn;
    if (zoomLevel > 1) advanced.zoom = zoomLevel;
    void track.applyConstraints({ advanced: [advanced as MediaTrackConstraintSet] }).catch(() => {});
  }, [torchOn, zoomLevel, facing]);

  const redrawOverlayCanvas = () => {
    const canvas = drawCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const s of strokesRef.current) {
      if (s.points.length < 2) continue;
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.sizePx;
      ctx.beginPath();
      ctx.moveTo(s.points[0][0] * canvas.width, s.points[0][1] * canvas.height);
      for (let i = 1; i < s.points.length; i++) {
        ctx.lineTo(s.points[i][0] * canvas.width, s.points[i][1] * canvas.height);
      }
      ctx.stroke();
    }
  };

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    hapticTick(14);
    const canvas = document.createElement('canvas');
    const maxSide = 1280;
    const scale = Math.min(1, maxSide / Math.max(video.videoWidth, video.videoHeight));
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    if (facing === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    setCapturedImage(canvas.toDataURL('image/jpeg', 0.88));
  };

  const handleGalleryFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (classifyFileKind(file.name, file.type) === 'video') {
      onNotify('Moments support photos and text cards — choose an image.');
      return;
    }
    try {
      const imgUrl = await compressPhotoFile(file);
      setCapturedImage(imgUrl);
      setMode('camera');
    } catch {
      onNotify('Could not load selected photo.');
    }
  };

  const flattenPhotoWithEdits = async (baseImageUrl: string): Promise<string> => {
    if (!hasPhotoEdits) {
      return baseImageUrl;
    }
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.width;
        canvas.height = img.height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(baseImageUrl);

        // 1. Apply custom filter + brightness/contrast/saturation adjustments
        ctx.save();
        if (combinedCssFilter !== 'none') {
          ctx.filter = combinedCssFilter;
        }
        ctx.drawImage(img, 0, 0);
        ctx.restore();

        // 2. Apply custom color-grade tint pass
        if (selectedFilter.tintColor && selectedFilter.tintAlpha) {
          ctx.save();
          ctx.globalAlpha = selectedFilter.tintAlpha;
          ctx.globalCompositeOperation = selectedFilter.blendMode || 'soft-light';
          ctx.fillStyle = selectedFilter.tintColor;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.restore();
        }

        // 3. Apply radial vignette
        if (effectiveVignette > 0) {
          const cx = canvas.width / 2;
          const cy = canvas.height / 2;
          const outerR = Math.hypot(cx, cy);
          const grad = ctx.createRadialGradient(cx, cy, outerR * 0.35, cx, cy, outerR);
          grad.addColorStop(0, 'rgba(0,0,0,0)');
          grad.addColorStop(1, `rgba(0,0,0,${Math.min(0.85, effectiveVignette).toFixed(2)})`);
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }

        // 4. Draw freehand strokes scaled to image width
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        for (const s of strokesRef.current) {
          if (s.points.length < 2) continue;
          ctx.strokeStyle = s.color;
          ctx.lineWidth = Math.max(4, Math.round((s.sizePx / 720) * canvas.width));
          ctx.beginPath();
          ctx.moveTo(s.points[0][0] * canvas.width, s.points[0][1] * canvas.height);
          for (let i = 1; i < s.points.length; i++) {
            ctx.lineTo(s.points[i][0] * canvas.width, s.points[i][1] * canvas.height);
          }
          ctx.stroke();
        }

        // 5. Draw sticker stamps
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `${Math.round(canvas.width * 0.12)}px sans-serif`;
        for (const st of stamps) {
          ctx.fillText(st.text, st.x * canvas.width, st.y * canvas.height);
        }

        // 6. Draw styled text overlay
        if (overlayText.trim()) {
          const text = overlayText.trim();
          const fontSize = Math.round(canvas.width * 0.056);
          ctx.font = `700 ${fontSize}px system-ui, sans-serif`;
          const y = canvas.height * 0.48;
          ctx.save();
          if (overlayTextStyle === 'banner') {
            ctx.fillStyle = 'rgba(0,0,0,0.62)';
            ctx.fillRect(0, y - fontSize * 0.95, canvas.width, fontSize * 1.9);
          } else if (overlayTextStyle === 'glass') {
            const textW = Math.min(canvas.width * 0.86, ctx.measureText(text).width + fontSize * 1.4);
            const boxH = fontSize * 1.85;
            const boxX = (canvas.width - textW) / 2;
            const boxY = y - boxH / 2;
            ctx.fillStyle = 'rgba(12, 18, 28, 0.7)';
            ctx.beginPath();
            ctx.roundRect(boxX, boxY, textW, boxH, fontSize * 0.55);
            ctx.fill();
          } else if (overlayTextStyle === 'neon') {
            ctx.shadowColor = overlayTextColor === '#ffffff' ? '#38bdf8' : overlayTextColor;
            ctx.shadowBlur = Math.round(fontSize * 0.7);
          } else {
            ctx.shadowColor = 'rgba(0,0,0,0.7)';
            ctx.shadowBlur = Math.round(fontSize * 0.35);
          }
          ctx.fillStyle = overlayTextColor;
          ctx.fillText(text, canvas.width / 2, y, canvas.width * 0.88);
          ctx.restore();
        }

        resolve(canvas.toDataURL('image/jpeg', 0.86));
      };
      img.onerror = () => resolve(baseImageUrl);
      img.src = baseImageUrl;
    });
  };

  const handlePublish = async () => {
    hapticTick(12);
    if (mode === 'text') {
      const clean = textContent.trim();
      if (!clean) {
        onNotify('Write something for your text Moment.');
        return;
      }
      onPublish({
        mediaKind: 'text',
        imageDataUrl: '',
        textContent: clean,
        textBg: TEXT_CARD_BACKGROUNDS[bgIdx],
        textFont: TEXT_FONTS[fontIdx].id,
        caption: '',
        lifetime,
        audience,
        audienceContactIds,
      });
      return;
    }

    if (capturedImage) {
      const finalImage = await flattenPhotoWithEdits(capturedImage);
      onPublish({
        mediaKind: 'image',
        imageDataUrl: finalImage,
        caption: caption.trim(),
        lifetime,
        audience,
        audienceContactIds,
      });
    }
  };

  const audienceSummary =
    audience === 'all'
      ? 'All contacts'
      : audience === 'only'
        ? `Close Friends (${audienceContactIds.length})`
        : `Except ${audienceContactIds.length}`;

  const isPreviewing = Boolean(capturedImage || mode === 'text');
  const drawEnabled = activeTool === 'draw';

  return (
    <div className="fixed inset-0 z-50 bg-black text-white flex flex-col">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleGalleryFile}
        className="hidden"
      />

      {/* Top Controls Bar */}
      <div className="absolute top-0 inset-x-0 z-30 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))] pb-3 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 to-transparent">
        <button
          type="button"
          onClick={() => {
            if (capturedImage) {
              setCapturedImage(null);
              resetPhotoEdits();
            } else {
              onClose();
            }
          }}
          aria-label="Close"
          className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-md flex items-center justify-center shrink-0"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Center Mode / Editing Tools */}
        {capturedImage ? (
          <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
            <button
              type="button"
              onClick={() => setActiveTool((t) => (t === 'filters' ? 'none' : 'filters'))}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                activeTool === 'filters' || selectedFilterId !== 'original'
                  ? 'bg-[var(--shush-accent)] text-black'
                  : 'bg-black/45'
              }`}
              aria-label="Filters"
            >
              <Sparkles className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTool((t) => (t === 'adjust' ? 'none' : 'adjust'))}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                activeTool === 'adjust' ||
                brightness !== 100 ||
                contrast !== 100 ||
                saturation !== 100 ||
                vignette > 0
                  ? 'bg-[var(--shush-accent)] text-black'
                  : 'bg-black/45'
              }`}
              aria-label="Adjust photo"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                hapticTick(8);
                void rotateImageDataUrl90(capturedImage).then((rot) => setCapturedImage(rot));
              }}
              className="w-9 h-9 rounded-full bg-black/45 flex items-center justify-center shrink-0"
              aria-label="Rotate 90 degrees"
            >
              <RotateCw className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTool((t) => (t === 'draw' ? 'none' : 'draw'))}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                activeTool === 'draw' ? 'bg-[var(--shush-accent)] text-black' : 'bg-black/45'
              }`}
              aria-label="Draw on photo"
            >
              <PenTool className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setEditingOverlayText((v) => !v)}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                editingOverlayText || overlayText
                  ? 'bg-[var(--shush-accent)] text-black'
                  : 'bg-black/45'
              }`}
              aria-label="Add text overlay"
            >
              <Type className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveTool((t) => (t === 'sticker' ? 'none' : 'sticker'))}
              className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${
                activeTool === 'sticker' ? 'bg-[var(--shush-accent)] text-black' : 'bg-black/45'
              }`}
              aria-label="Add sticker"
            >
              <Smile className="w-4 h-4" />
            </button>
            {strokeCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  strokesRef.current.pop();
                  setStrokeCount(strokesRef.current.length);
                  redrawOverlayCanvas();
                }}
                className="w-9 h-9 rounded-full bg-black/45 flex items-center justify-center shrink-0"
                aria-label="Undo stroke"
              >
                <Undo2 className="w-4 h-4" />
              </button>
            )}
            {hasPhotoEdits && (
              <button
                type="button"
                onClick={() => {
                  hapticTick(8);
                  resetPhotoEdits();
                }}
                className="w-9 h-9 rounded-full bg-black/45 flex items-center justify-center shrink-0"
                aria-label="Reset edits"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            )}
          </div>
        ) : mode === 'text' ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setBgIdx((i) => (i + 1) % TEXT_CARD_BACKGROUNDS.length)}
              className="h-9 px-3 rounded-full bg-black/45 text-xs font-semibold"
            >
              Color
            </button>
            <button
              type="button"
              onClick={() => setFontIdx((i) => (i + 1) % TEXT_FONTS.length)}
              className="h-9 px-3 rounded-full bg-black/45 text-xs font-semibold"
            >
              {TEXT_FONTS[fontIdx].label}
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {facing === 'environment' && (
              <button
                type="button"
                onClick={() => setTorchOn((v) => !v)}
                aria-label="Toggle flash"
                className={`w-10 h-10 rounded-full flex items-center justify-center ${
                  torchOn ? 'bg-amber-400 text-black' : 'bg-black/45'
                }`}
              >
                {torchOn ? <Zap className="w-4 h-4" /> : <ZapOff className="w-4 h-4" />}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFacing((f) => (f === 'user' ? 'environment' : 'user'))}
              aria-label="Switch camera"
              className="w-10 h-10 rounded-full bg-black/45 flex items-center justify-center"
            >
              <SwitchCamera className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Audience Picker Button */}
        <button
          type="button"
          onClick={() => setAudienceSheetOpen(true)}
          className="h-9 px-3 rounded-full bg-black/50 backdrop-blur-md text-xs font-semibold flex items-center gap-1.5 shrink-0"
        >
          <Users className="w-3.5 h-3.5 text-[var(--shush-accent)]" />
          <span className="max-w-[84px] truncate">{audienceSummary}</span>
        </button>
      </div>

      {/* Main Stage */}
      <div
        ref={stageRef}
        className="flex-1 relative overflow-hidden flex items-center justify-center"
        onPointerMove={(e) => {
          if (draggingStampId && stageRef.current) {
            const rect = stageRef.current.getBoundingClientRect();
            const nx = Math.max(0.08, Math.min(0.92, (e.clientX - rect.left) / rect.width));
            const ny = Math.max(0.12, Math.min(0.88, (e.clientY - rect.top) / rect.height));
            setStamps((prev) =>
              prev.map((s) => (s.id === draggingStampId ? { ...s, x: nx, y: ny } : s))
            );
          }
        }}
        onPointerUp={() => setDraggingStampId(null)}
        onTouchMove={(e) => {
          if (e.touches.length === 2 && !isPreviewing) {
            const dx = e.touches[0].clientX - e.touches[1].clientX;
            const dy = e.touches[0].clientY - e.touches[1].clientY;
            const dist = Math.hypot(dx, dy);
            if (pinchDistRef.current !== null) {
              const delta = (dist - pinchDistRef.current) / 140;
              setZoomLevel((z) => Math.max(1, Math.min(3, Number((z + delta).toFixed(2)))));
            }
            pinchDistRef.current = dist;
          }
        }}
        onTouchEnd={() => {
          pinchDistRef.current = null;
        }}
      >
        {mode === 'text' ? (
          <div
            style={{ background: TEXT_CARD_BACKGROUNDS[bgIdx] }}
            className="w-full h-full flex flex-col items-center justify-center px-8"
          >
            <textarea
              value={textContent}
              onChange={(e) => setTextContent(e.target.value)}
              maxLength={240}
              rows={5}
              placeholder="Share a quick thought…"
              autoFocus
              className={`w-full bg-transparent text-white placeholder-white/60 text-center text-2xl sm:text-3xl leading-snug resize-none focus:outline-none ${TEXT_FONTS[fontIdx].className}`}
            />
          </div>
        ) : capturedImage ? (
          <div className="relative w-full h-full flex items-center justify-center bg-black">
            <img
              src={capturedImage}
              alt="Moment preview"
              style={{ filter: combinedCssFilter }}
              className="w-full h-full object-contain transition-[filter] duration-150"
            />
            {selectedFilter.tintColor && selectedFilter.tintAlpha && (
              <div
                style={{
                  backgroundColor: selectedFilter.tintColor,
                  opacity: selectedFilter.tintAlpha,
                  mixBlendMode:
                    (selectedFilter.blendMode as React.CSSProperties['mixBlendMode']) || 'soft-light',
                }}
                className="absolute inset-0 pointer-events-none"
              />
            )}
            {effectiveVignette > 0 && (
              <div
                style={{
                  background: `radial-gradient(circle, rgba(0,0,0,0) 38%, rgba(0,0,0,${effectiveVignette.toFixed(2)}) 100%)`,
                }}
                className="absolute inset-0 pointer-events-none"
              />
            )}

            <canvas
              ref={drawCanvasRef}
              width={720}
              height={1280}
              onPointerDown={(e) => {
                if (!drawEnabled) return;
                const rect = e.currentTarget.getBoundingClientRect();
                const pt: [number, number] = [
                  (e.clientX - rect.left) / rect.width,
                  (e.clientY - rect.top) / rect.height,
                ];
                const stroke = { color: drawColor, sizePx: brushPx, points: [pt] };
                activeStrokeRef.current = stroke;
                strokesRef.current.push(stroke);
                setStrokeCount(strokesRef.current.length);
              }}
              onPointerMove={(e) => {
                if (!drawEnabled || !activeStrokeRef.current) return;
                const rect = e.currentTarget.getBoundingClientRect();
                activeStrokeRef.current.points.push([
                  (e.clientX - rect.left) / rect.width,
                  (e.clientY - rect.top) / rect.height,
                ]);
                redrawOverlayCanvas();
              }}
              onPointerUp={() => {
                activeStrokeRef.current = null;
              }}
              className={`absolute inset-0 w-full h-full ${drawEnabled ? 'touch-none cursor-crosshair' : 'pointer-events-none'}`}
            />

            {stamps.map((st) => (
              <button
                key={st.id}
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  setDraggingStampId(st.id);
                }}
                onDoubleClick={() => setStamps((prev) => prev.filter((x) => x.id !== st.id))}
                style={{ left: `${st.x * 100}%`, top: `${st.y * 100}%` }}
                title="Drag to move · Double-tap to remove"
                className="absolute -translate-x-1/2 -translate-y-1/2 text-5xl select-none touch-none cursor-grab active:cursor-grabbing"
              >
                {st.text}
              </button>
            ))}

            {overlayText.trim() && !editingOverlayText && (
              <button
                type="button"
                onClick={() => setEditingOverlayText(true)}
                style={{
                  color: overlayTextColor,
                  textShadow:
                    overlayTextStyle === 'neon'
                      ? `0 0 14px ${overlayTextColor === '#ffffff' ? '#38bdf8' : overlayTextColor}`
                      : overlayTextStyle === 'clean'
                        ? '0 2px 10px rgba(0,0,0,0.8)'
                        : undefined,
                }}
                className={`absolute top-[48%] -translate-y-1/2 px-5 py-2 text-lg font-bold text-center max-w-[88%] ${
                  overlayTextStyle === 'banner'
                    ? 'inset-x-0 bg-black/62 max-w-none'
                    : overlayTextStyle === 'glass'
                      ? 'left-1/2 -translate-x-1/2 rounded-2xl bg-black/65 backdrop-blur-md border border-white/15'
                      : 'left-1/2 -translate-x-1/2'
                }`}
              >
                {overlayText}
              </button>
            )}

            {editingOverlayText && (
              <div className="absolute inset-x-4 top-1/4 z-30 space-y-2.5">
                <input
                  type="text"
                  value={overlayText}
                  onChange={(e) => setOverlayText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') setEditingOverlayText(false);
                  }}
                  autoFocus
                  placeholder="Type overlay text…"
                  style={{ color: overlayTextColor }}
                  className="w-full h-12 px-4 rounded-xl bg-black/80 border border-white/30 text-center text-base font-bold focus:outline-none"
                />
                <div className="flex items-center justify-center gap-1.5 flex-wrap">
                  {OVERLAY_TEXT_STYLES.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setOverlayTextStyle(st.id)}
                      className={`h-8 px-3 rounded-full text-xs font-semibold ${
                        overlayTextStyle === st.id
                          ? 'bg-white text-black'
                          : 'bg-black/70 text-white/80 border border-white/20'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
                <div className="flex items-center justify-center gap-2">
                  {DRAW_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setOverlayTextColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-6 h-6 rounded-full border-2 ${
                        overlayTextColor === c ? 'border-white scale-115' : 'border-black/50'
                      }`}
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() => setEditingOverlayText(false)}
                    className="ml-2 h-7 px-3 rounded-full bg-[var(--shush-accent)] text-[var(--shush-accent-fg)] text-xs font-semibold"
                  >
                    Done
                  </button>
                </div>
              </div>
            )}

            {/* Draw Color + Brush Size Bar */}
            {activeTool === 'draw' && (
              <div className="absolute top-20 inset-x-3 flex flex-col items-center gap-2 z-30">
                <div className="flex items-center justify-center gap-2 px-3 py-2 rounded-2xl bg-black/70 backdrop-blur-md">
                  {DRAW_COLORS.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setDrawColor(c)}
                      style={{ backgroundColor: c }}
                      className={`w-7 h-7 rounded-full border-2 ${
                        drawColor === c ? 'border-white scale-115' : 'border-black/40'
                      }`}
                    />
                  ))}
                  <span className="w-px h-5 bg-white/20 mx-0.5" />
                  {BRUSH_SIZES.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setBrushPx(b.px)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                        brushPx === b.px ? 'bg-white text-black' : 'text-white/75'
                      }`}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Sticker Drawer */}
            {activeTool === 'sticker' && (
              <div className="absolute top-20 inset-x-4 z-30 p-2.5 rounded-2xl bg-black/75 backdrop-blur-md flex items-center justify-around flex-wrap gap-1.5">
                {QUICK_STICKERS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => {
                      hapticTick(8);
                      setStamps((prev) => [
                        ...prev,
                        {
                          id: `${Date.now()}-${Math.random()}`,
                          text: emoji,
                          x: 0.25 + Math.random() * 0.5,
                          y: 0.25 + Math.random() * 0.45,
                        },
                      ]);
                      setActiveTool('none');
                    }}
                    className="text-2xl p-1 active:scale-90 transition-transform"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}

            {/* Custom High-Quality Filter Strip */}
            {activeTool === 'filters' && (
              <div className="absolute bottom-3 inset-x-3 z-30 p-2 rounded-2xl bg-black/75 backdrop-blur-md flex items-center gap-2 overflow-x-auto no-scrollbar">
                {CUSTOM_MOMENT_FILTERS.map((flt) => {
                  const active = flt.id === selectedFilterId;
                  return (
                    <button
                      key={flt.id}
                      type="button"
                      onClick={() => {
                        hapticTick(6);
                        setSelectedFilterId(flt.id);
                      }}
                      className={`shrink-0 flex flex-col items-center gap-1 p-1 rounded-xl transition-transform active:scale-95 ${
                        active ? 'ring-2 ring-[var(--shush-accent)] bg-white/10' : ''
                      }`}
                    >
                      <div className="w-12 h-12 rounded-lg overflow-hidden bg-black relative">
                        <img
                          src={capturedImage}
                          alt={flt.name}
                          style={{ filter: flt.cssFilter || 'none' }}
                          className="w-full h-full object-cover"
                        />
                        {flt.tintColor && flt.tintAlpha && (
                          <div
                            style={{
                              backgroundColor: flt.tintColor,
                              opacity: flt.tintAlpha,
                            }}
                            className="absolute inset-0"
                          />
                        )}
                      </div>
                      <span
                        className={`text-[10.5px] font-semibold ${
                          active ? 'text-[var(--shush-accent)]' : 'text-white/80'
                        }`}
                      >
                        {flt.name}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Pro Adjustments Sliders */}
            {activeTool === 'adjust' && (
              <div className="absolute bottom-3 inset-x-3 z-30 p-3.5 rounded-2xl bg-black/80 backdrop-blur-md space-y-2.5 text-xs">
                {[
                  { label: 'Brightness', val: brightness, min: 60, max: 140, set: setBrightness },
                  { label: 'Contrast', val: contrast, min: 70, max: 140, set: setContrast },
                  { label: 'Saturation', val: saturation, min: 0, max: 160, set: setSaturation },
                  { label: 'Vignette', val: vignette, min: 0, max: 80, set: setVignette },
                ].map((adj) => (
                  <div key={adj.label} className="flex items-center gap-3">
                    <span className="w-20 text-white/80 font-medium">{adj.label}</span>
                    <input
                      type="range"
                      min={adj.min}
                      max={adj.max}
                      value={adj.val}
                      onChange={(e) => adj.set(Number(e.target.value))}
                      className="flex-1 accent-[var(--shush-accent)]"
                    />
                    <span className="w-9 text-right font-mono tabular-nums text-white/70">
                      {adj.val}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        ) : (
          <div className="relative w-full h-full bg-black">
            <video
              ref={videoRef}
              autoPlay
              muted
              playsInline
              style={{ transform: `${facing === 'user' ? 'scaleX(-1)' : ''} scale(${zoomLevel})` }}
              className="w-full h-full object-cover transition-transform duration-75"
            />
            {zoomLevel > 1 && (
              <div className="absolute top-20 left-1/2 -translate-x-1/2 px-2.5 py-1 rounded-full bg-black/60 text-xs font-mono">
                {zoomLevel.toFixed(1)}×
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bottom Controls */}
      <div className="px-4 pt-3 pb-[calc(1.25rem+env(safe-area-inset-bottom))] bg-gradient-to-t from-black via-black/90 to-transparent space-y-3 z-30">
        {isPreviewing ? (
          <>
            {mode !== 'text' && (
              <input
                type="text"
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                maxLength={140}
                placeholder="Add a caption…"
                className="w-full h-11 px-4 rounded-2xl bg-white/12 border border-white/15 text-sm text-white placeholder-white/55 focus:outline-none"
              />
            )}
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setLifetime('24h')}
                  className={`h-9 px-3 rounded-xl text-xs font-semibold ${
                    lifetime === '24h' ? 'bg-white text-black' : 'bg-white/12 text-white/80'
                  }`}
                >
                  24 Hours
                </button>
                <button
                  type="button"
                  onClick={() => setLifetime('until-seen')}
                  className={`h-9 px-3 rounded-xl text-xs font-semibold ${
                    lifetime === 'until-seen' ? 'bg-white text-black' : 'bg-white/12 text-white/80'
                  }`}
                >
                  Vanish on View
                </button>
              </div>
              <button
                type="button"
                onClick={() => void handlePublish()}
                className="h-11 px-5 rounded-2xl shush-brand-gradient text-[var(--shush-accent-fg)] text-sm font-display font-semibold flex items-center gap-2 active:scale-95 transition-transform"
              >
                <Send className="w-4 h-4" />
                <span>Share</span>
              </button>
            </div>
          </>
        ) : (
          <>
            {/* Mode Switcher: Photo | Text */}
            <div className="flex items-center justify-center gap-4 text-xs font-semibold">
              {(
                [
                  { id: 'camera', label: 'Photo', icon: Camera },
                  { id: 'text', label: 'Text Card', icon: Type },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMode(m.id)}
                  className={`px-3.5 py-1.5 rounded-full flex items-center gap-1.5 transition-colors ${
                    mode === m.id ? 'bg-white text-black' : 'text-white/75'
                  }`}
                >
                  <m.icon className="w-3.5 h-3.5" />
                  <span>{m.label}</span>
                </button>
              ))}
            </div>

            <div className="flex items-center justify-around pt-1">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                aria-label="Pick photo from gallery"
                className="w-12 h-12 rounded-2xl bg-white/12 flex items-center justify-center active:scale-90 transition-transform"
              >
                <ImagePlus className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={handleCapturePhoto}
                aria-label="Take photo"
                className="w-[74px] h-[74px] rounded-full border-4 border-white flex items-center justify-center active:scale-95 transition-transform"
              >
                <div className="w-14 h-14 rounded-full bg-white" />
              </button>

              <button
                type="button"
                onClick={() => setMode('text')}
                aria-label="Create text moment"
                className="w-12 h-12 rounded-2xl bg-white/12 flex items-center justify-center active:scale-90 transition-transform"
              >
                <Type className="w-5 h-5" />
              </button>
            </div>
          </>
        )}
      </div>

      {/* Audience Privacy Picker Sheet */}
      {audienceSheetOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 flex items-end justify-center"
          onClick={() => setAudienceSheetOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md max-h-[75vh] flex flex-col rounded-t-3xl bg-[var(--shush-surface)] text-[var(--shush-fg)] p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-3"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-display font-bold">Who can see this Moment?</h3>
              <button
                type="button"
                onClick={() => setAudienceSheetOpen(false)}
                className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--shush-muted)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: 'all', label: 'All Contacts' },
                  { id: 'except', label: 'Except…' },
                  { id: 'only', label: 'Close Friends' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setAudience(opt.id)}
                  className={`h-10 rounded-xl text-xs font-semibold border ${
                    audience === opt.id
                      ? 'bg-[var(--shush-accent)] text-[var(--shush-accent-fg)] border-transparent'
                      : 'bg-[var(--shush-bg)] border-[var(--shush-border)] text-[var(--shush-muted)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {audience !== 'all' && (
              <div className="flex-1 overflow-y-auto no-scrollbar space-y-1.5 pt-1">
                {shareableContacts.map((c) => {
                  const checked = audienceContactIds.includes(c.id);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setAudienceContactIds((prev) =>
                          checked ? prev.filter((x) => x !== c.id) : [...prev, c.id]
                        )
                      }
                      className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl bg-[var(--shush-bg)] border border-[var(--shush-border)] text-sm"
                    >
                      <span className="truncate">{getContactDisplayName(c)}</span>
                      <span
                        className={`w-5 h-5 rounded-md flex items-center justify-center ${
                          checked
                            ? 'bg-[var(--shush-accent)] text-[var(--shush-accent-fg)]'
                            : 'border border-[var(--shush-border)]'
                        }`}
                      >
                        {checked && <Check className="w-3.5 h-3.5" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => setAudienceSheetOpen(false)}
              className="w-full h-11 rounded-xl shush-brand-gradient text-[var(--shush-accent-fg)] text-xs font-semibold"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
