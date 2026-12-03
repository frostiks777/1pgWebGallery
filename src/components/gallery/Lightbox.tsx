'use client';

import { Photo } from './types';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
  ChevronLeft,
  ChevronRight,
  X,
  Download,
  ZoomIn,
  ZoomOut,
  Loader2,
  EyeOff,
  Trash2,
  Star,
  Play,
  Pause,
  Maximize2,
  Minimize2,
  Info,
} from 'lucide-react';
import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { formatSyntheticMeta } from '@/lib/photo-meta';
import { useRetryingImage } from './useRetryingImage';
import { imageUrl as buildImageUrl } from '@/lib/imageUrl';
import { thumbFocusStyle } from '@/lib/thumbFocus';

interface LightboxProps {
  photos: Photo[];
  currentIndex: number;
  isOpen: boolean;
  onClose: () => void;
  onHidePhoto?: (photo: Photo) => void;
  onDeletePhoto?: (photo: Photo) => void;
  coverPaths?: string[];
  onToggleCover?: (photo: Photo) => void;
}

// `canPlayType` is the only synchronous capability signal available before a
// file is opened. Both profiles are checked: the camera files are Main 10
// (`hvc1.2.4.L153.B0`), older clips are Main (`hvc1.1.6.L120.B0`). The probe
// element and the answer are created once per page: a codec installed at the
// OS level is not picked up by an already-open tab anyway, and probing per
// video would create a throwaway <video> on every lightbox navigation for an
// answer that does not change mid-session.
let hevcPlayable: boolean | null = null;
function browserPlaysHevc(): boolean {
  if (hevcPlayable === null) {
    const probe = document.createElement('video');
    hevcPlayable =
      probe.canPlayType('video/mp4; codecs="hvc1.1.6.L120.B0"') !== '' ||
      probe.canPlayType('video/mp4; codecs="hvc1.2.4.L153.B0"') !== '';
  }
  return hevcPlayable;
}

// Owns its own loaded/failed state and is remounted (via `key={src}`) whenever
// the photo changes — sidesteps the setState-in-effect anti-pattern that
// resetting this state from a parent-level useEffect would require.
//
// Plays the actual source video (streamed with Range support, see
// /api/video-stream) with visible controls, since this is the full-size
// viewer — not the muted/looping hover preview used in the grid.
function LightboxTrailer({ src, zoom }: { src: string; zoom: number }) {
  const [loaded, setLoaded] = useState(false);
  const [failed, setFailed] = useState(false);
  const [codecUnsupported, setCodecUnsupported] = useState(false);
  const [retryCount, setRetryCount] = useState(0);
  const codecCheckTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (codecCheckTimer.current !== null) window.clearTimeout(codecCheckTimer.current);
    };
  }, []);

  // #52: `videoWidth === 0` alone is not evidence — audio-only files and video
  // that has not decoded a frame yet look the same. Two guards per the
  // handover in MEMORY.md: only browsers that report no HEVC support at all
  // run the check, and only after `playing`, with ~2 s for a frame to appear.
  // Desktop Chrome without a hardware decoder parses the container, plays the
  // audio track and advances `currentTime`, but never produces a frame and
  // fires no `error` — the old behaviour, a frozen poster with sound.
  const scheduleCodecCheck = (video: HTMLVideoElement) => {
    if (browserPlaysHevc() || codecCheckTimer.current !== null) return;

    codecCheckTimer.current = window.setTimeout(() => {
      codecCheckTimer.current = null;
      if (!video.isConnected) return;
      const frames = video.getVideoPlaybackQuality?.().totalVideoFrames ?? 0;
      if (frames > 0 || video.videoWidth > 0) return;
      video.pause();
      setCodecUnsupported(true);
    }, 2_000);
  };

  // Some Chromium builds do not stay silent: they reject the whole pipeline
  // with MEDIA_ERR_DECODE (3) or MEDIA_ERR_SRC_NOT_SUPPORTED (4). Before this
  // change the element was unmounted and the user saw only the poster, which
  // is the same dead end as the silent HEVC case. Network/abort errors (1, 2)
  // keep the old behaviour — there is a retry path for the poster image, not
  // for the video stream.
  const handleVideoError = (video: HTMLVideoElement) => {
    const code = video.error?.code;
    if (code === 3 || code === 4) {
      setCodecUnsupported(true);
      return;
    }
    setFailed(true);
  };

  const handleRetry = () => {
    setFailed(false);
    setLoaded(false);
    setCodecUnsupported(false);
    setRetryCount((c) => c + 1);
  };

  return (
    <>
      {!failed && (
        <video
          key={retryCount}
          src={src}
          controls
          autoPlay
          playsInline
          preload="metadata"
          className={`absolute max-h-full max-w-full object-contain transition-opacity duration-300 ${
            codecUnsupported || !loaded ? 'opacity-0' : 'opacity-100'
          }`}
          style={{ transform: `scale(${zoom})` }}
          onLoadedData={() => setLoaded(true)}
          onPlaying={(event) => scheduleCodecCheck(event.currentTarget)}
          onError={(event) => handleVideoError(event.currentTarget)}
        />
      )}
      {!loaded && !failed && !codecUnsupported && (
        <div className="pointer-events-none absolute inset-0 z-[5] flex items-end justify-center pb-8">
          <div className="flex items-center gap-2 rounded-full border border-white/15 bg-black/75 px-3.5 py-1.5 text-xs text-white/90 backdrop-blur-sm">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[var(--amber)]" />
            <span>Загрузка видео…</span>
          </div>
        </div>
      )}
      {failed && (
        <div
          role="alert"
          className="absolute inset-0 z-[5] flex flex-col items-center justify-center gap-3 bg-black/70 p-6 text-center text-white"
        >
          <p className="text-base font-medium">Не удалось загрузить видео</p>
          <p className="max-w-md text-sm text-white/70">
            Проверьте соединение и повторите попытку — либо скачайте файл напрямую.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2">
            <Button variant="outline" onClick={handleRetry}>
              Повторить
            </Button>
            <a
              href={src}
              download
              className="rounded-md border border-white/30 px-4 py-2 text-sm transition-colors hover:bg-white/10"
            >
              Скачать видео
            </a>
          </div>
        </div>
      )}
      {codecUnsupported && (
        <div
          role="alert"
          className="absolute inset-0 z-[5] flex flex-col items-center justify-center gap-3 bg-black/70 p-6 text-center text-white"
        >
          <p className="text-base font-medium">Видео не воспроизводится в этом браузере</p>
          <p className="max-w-md text-sm text-white/70">
            Дорожка закодирована в HEVC (H.265) или другом формате, который этот браузер не
            декодирует. Откройте видео в Safari на macOS/iOS или на Android — либо скачайте файл.
          </p>
          <a
            href={src}
            download
            className="rounded-md border border-white/30 px-4 py-2 text-sm transition-colors hover:bg-white/10"
          >
            Скачать видео
          </a>
        </div>
      )}
    </>
  );
}

function LightboxContent({
  photos,
  initialIndex,
  isOpen,
  onClose,
  onHidePhoto,
  onDeletePhoto,
  coverPaths,
  onToggleCover,
}: {
  photos: Photo[];
  initialIndex: number;
  isOpen: boolean;
  onClose: () => void;
  onHidePhoto?: (photo: Photo) => void;
  onDeletePhoto?: (photo: Photo) => void;
  coverPaths?: string[];
  onToggleCover?: (photo: Photo) => void;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [immersive, setImmersive] = useState(false);
  const [idleHidden, setIdleHidden] = useState(false);
  const [showInfo, setShowInfo] = useState(false);
  const [slideshow, setSlideshow] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const idleTimerRef = useRef<number | null>(null);
  const dragStartRef = useRef<{ x: number; y: number; panX: number; panY: number; moved: boolean } | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const thumbStripRef = useRef<HTMLDivElement>(null);
  const thumbRefs = useRef<Map<number, HTMLButtonElement>>(new Map());
  const isFirstRender = useRef(true);

  // No `setIndex(initialIndex)` effect here: the parent remounts this component
  // via `key={contentKey}` (which includes currentIndex), so a changed
  // initialIndex always arrives as a fresh mount with the right value already
  // in useState. Within a mount, `index` only changes through the handlers
  // below — which is also where the per-image state gets reset.

  const currentPhoto = photos[index];
  const imageUrl = currentPhoto
    ? buildImageUrl(currentPhoto.path, 'medium', currentPhoto.lastModified)
    : '';
  const fullImageUrl = currentPhoto
    ? buildImageUrl(currentPhoto.path, 'full', currentPhoto.lastModified)
    : '';
  const ambientThumbUrl = currentPhoto
    ? buildImageUrl(currentPhoto.path, 'thumbnail', currentPhoto.lastModified)
    : '';
  const isCover = currentPhoto ? (coverPaths ?? []).includes(currentPhoto.path) : false;

  const isFinePointer = useCallback(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(hover: hover) and (pointer: fine)').matches,
    [],
  );

  const resetIdleTimer = useCallback(() => {
    setIdleHidden(false);
    if (!isFinePointer()) return;
    if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = window.setTimeout(() => {
      setIdleHidden(true);
    }, 2800);
  }, [isFinePointer]);

  useEffect(() => {
    if (!isOpen || !isFinePointer()) return;
    if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    idleTimerRef.current = window.setTimeout(() => {
      setIdleHidden(true);
    }, 2800);
    return () => {
      if (idleTimerRef.current !== null) window.clearTimeout(idleTimerRef.current);
    };
  }, [isOpen, index, isFinePointer]);

  // Transient failures retry themselves, and the «Повторить» button now really
  // re-requests: the hook rewrites the URL, because setting the same `src` back
  // on an <img> does not fire a second request (#98).
  // Lightbox loads the single opened photo immediately without waiting behind
  // the grid thumbnail pool (#225).
  const {
    src: imageSrc,
    isLoading,
    hasError,
    onLoad: handleImageLoad,
    onError: handleImageError,
    retry: retryImage,
  } = useRetryingImage(imageUrl, { throttled: false });

  // Opening a photo that has a companion video plays the actual source video,
  // streamed with Range support, at full size with controls — see /api/video-stream.
  const trailerUrl = currentPhoto?.videoPath
    ? `/api/video-stream?path=${encodeURIComponent(currentPhoto.videoPath)}`
    : null;


  const goToIndex = useCallback(
    (next: number) => {
      setIndex(next);
      setZoom(1);
      setPan({ x: 0, y: 0 });
      // Per-image load/error state is reset by useRetryingImage when imageUrl
      // changes, so there is nothing to reset here.
    },
    [],
  );

  const resetZoom = useCallback(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
  }, []);

  const toggleFullscreen = useCallback(() => {
    if (typeof document === 'undefined') return;
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {});
    } else {
      containerRef.current?.requestFullscreen?.().catch(() => {});
    }
  }, []);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    const scroll = () => {
      const el = thumbRefs.current.get(index);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    };
    if (isFirstRender.current) {
      isFirstRender.current = false;
      const t = setTimeout(scroll, 200);
      return () => clearTimeout(t);
    }
    scroll();
  }, [index]);

  const handlePrev = useCallback(() => {
    goToIndex((index - 1 + photos.length) % photos.length);
  }, [goToIndex, index, photos.length]);

  const handleNext = useCallback(() => {
    goToIndex((index + 1) % photos.length);
  }, [goToIndex, index, photos.length]);

  const handleZoomIn = () => setZoom((z) => Math.min(z + 0.5, 3));
  const handleZoomOut = () => {
    setZoom((z) => {
      const next = Math.max(z - 0.5, 0.5);
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  useEffect(() => {
    if (!slideshow || !isOpen || photos.length <= 1) return;
    const timer = window.setInterval(handleNext, 4000);
    return () => window.clearInterval(timer);
  }, [slideshow, isOpen, photos.length, handleNext]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!isOpen) return;
      switch (e.key) {
        case 'ArrowLeft':
          setSlideshow(false);
          handlePrev();
          break;
        case 'ArrowRight':
          setSlideshow(false);
          handleNext();
          break;
        case 'Home':
          setSlideshow(false);
          goToIndex(0);
          break;
        case 'End':
          setSlideshow(false);
          goToIndex(photos.length - 1);
          break;
        case 'Escape':
          onClose();
          break;
        case '0':
          resetZoom();
          break;
        case '+':
        case '=':
          setZoom((z) => Math.min(z + 0.5, 3));
          break;
        case '-':
          setZoom((z) => {
            const next = Math.max(z - 0.5, 0.5);
            if (next <= 1) setPan({ x: 0, y: 0 });
            return next;
          });
          break;
        case ' ': {
          const tag = (e.target as HTMLElement | null)?.tagName;
          if (tag !== 'BUTTON' && tag !== 'A' && tag !== 'VIDEO' && photos.length > 1) {
            e.preventDefault();
            setSlideshow((s) => !s);
          }
          break;
        }
        case 'f':
        case 'F':
          toggleFullscreen();
          break;
        case 'i':
        case 'I':
          setShowInfo((v) => !v);
          break;
      }
    },
    [isOpen, onClose, handlePrev, handleNext, goToIndex, photos.length, resetZoom, toggleFullscreen],
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  useEffect(() => {
    if (!isOpen || !currentPhoto) return;
    const prefetch = (i: number) => {
      if (i >= 0 && i < photos.length) {
        const img = new Image();
        img.fetchPriority = 'low';
        img.src = buildImageUrl(photos[i].path, 'medium', photos[i].lastModified);
      }
    };
    prefetch(index + 1);
    prefetch(index - 1);
  }, [index, isOpen, currentPhoto, photos]);

  if (!currentPhoto) return null;

  const metaLine = formatSyntheticMeta(currentPhoto);
  const formattedDate = currentPhoto.lastModified
    ? new Intl.DateTimeFormat('ru-RU', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      }).format(new Date(currentPhoto.lastModified))
    : 'Неизвестно';
  const formattedSize =
    currentPhoto.size && currentPhoto.size > 0
      ? currentPhoto.size >= 1024 * 1024
        ? `${(currentPhoto.size / (1024 * 1024)).toFixed(1)} МБ`
        : `${Math.round(currentPhoto.size / 1024)} КБ`
      : null;

  const chromeHidden = immersive || (idleHidden && !showInfo);
  const chromeFadeClass = `transition-opacity duration-300 ${
    chromeHidden ? 'opacity-0 pointer-events-none' : 'opacity-100'
  }`;

  const handleWheel = (e: React.WheelEvent<HTMLDivElement>) => {
    if (trailerUrl) return;
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.25 : -0.25;
    setZoom((z) => {
      const next = Math.min(3, Math.max(0.5, Number((z + delta).toFixed(2))));
      if (next <= 1) setPan({ x: 0, y: 0 });
      return next;
    });
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLImageElement>) => {
    if (zoom <= 1) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y, moved: false };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLImageElement>) => {
    if (!dragStartRef.current) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragStartRef.current.moved = true;
    setPan({ x: dragStartRef.current.panX + dx, y: dragStartRef.current.panY + dy });
  };

  const handlePointerUp = () => {
    setIsDragging(false);
    dragStartRef.current = null;
  };

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (zoom > 1 || e.touches.length !== 1) return;
    const t = e.touches[0];
    touchStartRef.current = { x: t.clientX, y: t.clientY };
  };

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!touchStartRef.current || zoom > 1) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - touchStartRef.current.x;
    const dy = t.clientY - touchStartRef.current.y;
    touchStartRef.current = null;
    if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.2 && photos.length > 1) {
      setSlideshow(false);
      if (dx < 0) handleNext();
      else handlePrev();
    } else if (dy > 90 && dy > Math.abs(dx) * 1.4) {
      onClose();
    }
  };

  return (
    <DialogContent
      ref={containerRef}
      overlayClassName="gallery-lightbox-overlay"
      className="gallery-lightbox-content fixed inset-0 top-0 left-0 translate-x-0 translate-y-0 overflow-hidden rounded-none border-none bg-[#070709]/95 p-0 shadow-none"
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100vw',
        height: '100dvh',
        maxWidth: '100vw',
        maxHeight: '100dvh',
      }}
      showCloseButton={false}
      onMouseMove={resetIdleTimer}
    >
      {/* Ambient blurred backdrop matching the current frame */}
      {ambientThumbUrl && (
        <div className="pointer-events-none absolute inset-0 -z-10 overflow-hidden" aria-hidden>
          <img
            key={ambientThumbUrl}
            src={ambientThumbUrl}
            alt=""
            className="h-full w-full scale-110 object-cover opacity-30 blur-3xl saturate-125 transition-opacity duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/65 via-black/45 to-black/80" />
        </div>
      )}

      <DialogTitle className="sr-only">Просмотр фото — {currentPhoto.name}</DialogTitle>

      <div className={`flex shrink-0 items-center justify-between gap-2 border-b border-white/10 bg-black/45 px-2.5 py-2 backdrop-blur-md sm:px-4 sm:py-2.5 ${chromeFadeClass}`}>
        <div className="mr-1 min-w-0 flex-1 text-white max-sm:hidden">
          <p className="truncate text-sm font-medium">{currentPhoto.name}</p>
        </div>
        <div className="flex w-full shrink-0 items-center justify-end gap-0.5 sm:w-auto sm:gap-1.5">
          {/* Zoom pill */}
          <div className="hidden sm:flex items-center rounded-full border border-white/10 bg-white/5 px-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={handleZoomOut}
              className="h-8 w-8 text-white hover:bg-white/15"
              aria-label="Уменьшить"
            >
              <ZoomOut className="h-4 w-4" />
            </Button>
            <button
              type="button"
              onClick={resetZoom}
              className="min-w-[2.75rem] rounded px-1 py-1 text-center font-mono text-xs tabular-nums text-white/80 hover:bg-white/10 hover:text-white"
              aria-label={`Масштаб ${Math.round(zoom * 100)}% — сбросить`}
              title="Сбросить масштаб (0)"
            >
              {Math.round(zoom * 100)}%
            </button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleZoomIn}
              className="h-8 w-8 text-white hover:bg-white/15"
              aria-label="Увеличить"
            >
              <ZoomIn className="h-4 w-4" />
            </Button>
          </div>
          {photos.length > 1 && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => setSlideshow((s) => !s)}
              className={
                slideshow
                  ? 'h-9 w-9 text-[var(--amber)] hover:bg-white/15'
                  : 'h-9 w-9 text-white hover:bg-white/15'
              }
              aria-label={slideshow ? 'Пауза слайдшоу' : 'Запустить слайдшоу'}
              title={slideshow ? 'Пауза слайдшоу (Пробел)' : 'Слайдшоу (Пробел)'}
            >
              {slideshow ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => setShowInfo((v) => !v)}
            className={
              showInfo
                ? 'h-9 w-9 bg-white/15 text-[var(--amber)] hover:bg-white/20'
                : 'h-9 w-9 text-white hover:bg-white/15'
            }
            aria-label="Информация о фото"
            aria-pressed={showInfo}
            title="Информация (I)"
          >
            <Info className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={toggleFullscreen}
            className="h-9 w-9 text-white hover:bg-white/15 max-sm:hidden"
            aria-label={isFullscreen ? 'Выйти из полноэкранного режима' : 'На весь экран'}
            title="На весь экран (F)"
          >
            {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </Button>
          {onHidePhoto && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onHidePhoto(currentPhoto)}
              className="h-9 w-9 text-white hover:bg-white/15"
              aria-label="Скрыть фото"
            >
              <EyeOff className="h-4 w-4" />
            </Button>
          )}
          {onDeletePhoto && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onDeletePhoto(currentPhoto)}
              className="h-9 w-9 text-red-300 hover:bg-red-500/25"
              aria-label="Удалить фото"
            >
              <Trash2 className="h-4 w-4" />
            </Button>
          )}
          {onToggleCover && (
            <Button
              variant="ghost"
              size="icon"
              onClick={() => onToggleCover(currentPhoto)}
              className={
                isCover
                  ? 'h-9 w-9 text-amber-400 hover:bg-amber-500/20'
                  : 'h-9 w-9 text-white hover:bg-white/15'
              }
              aria-label={isCover ? 'Убрать с обложки' : 'Сделать обложкой папки'}
            >
              <Star className={`h-4 w-4 ${isCover ? 'fill-current' : ''}`} />
            </Button>
          )}
          {/* #178: asChild renders the anchor itself with the button styles;
              an <a> wrapping a <button> was another nested-interactive case
              (found by the new a11y spec). */}
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 text-white hover:bg-white/15"
            aria-label="Скачать"
            asChild
          >
            <a href={fullImageUrl} download={currentPhoto.name}>
              <Download className="h-4 w-4" />
            </a>
          </Button>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-9 w-9 font-mono text-white/60 hover:bg-white/10 hover:text-white"
            aria-label="Закрыть"
          >
            <X className="h-5 w-5" />
          </Button>
        </div>
      </div>

      <div
        className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-black/20"
        onWheel={handleWheel}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
      >
        {photos.length > 1 && (
          <>
            <Button
              variant="ghost"
              size="icon"
              onClick={handlePrev}
              className={`absolute top-1/2 left-2 z-10 h-11 w-11 -translate-y-1/2 text-white hover:bg-white/15 ${chromeFadeClass}`}
              aria-label="Предыдущее фото"
            >
              <ChevronLeft className="h-7 w-7" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleNext}
              className={`absolute top-1/2 right-2 z-10 h-11 w-11 -translate-y-1/2 text-white hover:bg-white/15 ${chromeFadeClass}`}
              aria-label="Следующее фото"
            >
              <ChevronRight className="h-7 w-7" />
            </Button>
          </>
        )}

        {isLoading && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-[var(--amber)]" />
            <p className="text-sm text-white/60">Загрузка фото…</p>
          </div>
        )}
        {hasError && (
          <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 text-white">
            <X className="h-12 w-12 text-red-400" />
            <p className="text-base">Не удалось загрузить фото</p>
            <Button variant="outline" onClick={retryImage}>
              Повторить
            </Button>
          </div>
        )}
        <img
          src={imageSrc}
          alt={currentPhoto.name}
          draggable={false}
          onClick={() => {
            if (trailerUrl || isDragging) return;
            setImmersive((v) => !v);
          }}
          onDoubleClick={() => {
            if (trailerUrl) return;
            setZoom((z) => {
              const next = z > 1 ? 1 : 2;
              if (next <= 1) setPan({ x: 0, y: 0 });
              return next;
            });
          }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`max-h-full max-w-full select-none object-contain ${
            isDragging ? '' : 'transition-transform duration-200'
          } ${zoom > 1 ? (isDragging ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-pointer'} ${
            isLoading || hasError ? 'opacity-0' : 'opacity-100'
          }`}
          style={{ transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})` }}
          fetchPriority="high"
          onLoad={handleImageLoad}
          onError={handleImageError}
        />
        {trailerUrl && !isLoading && !hasError && (
          <LightboxTrailer key={trailerUrl} src={trailerUrl} zoom={zoom} />
        )}

        {/* Slide-over info drawer */}
        {showInfo && (
          <aside
            aria-label="Сведения о файле"
            className="absolute right-0 top-0 bottom-0 z-20 flex w-[min(92vw,320px)] flex-col gap-4 overflow-y-auto border-l border-white/10 bg-black/80 p-5 text-white backdrop-blur-xl"
          >
            <div className="flex items-center justify-between border-b border-white/10 pb-3">
              <h3 className="font-mono text-xs uppercase tracking-[0.16em] text-[var(--amber)]">
                Информация
              </h3>
              <button
                type="button"
                onClick={() => setShowInfo(false)}
                className="rounded p-1 text-white/60 hover:bg-white/10 hover:text-white"
                aria-label="Закрыть панель информации"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <dl className="space-y-3 text-xs">
              <div>
                <dt className="font-mono uppercase tracking-[0.12em] text-white/50">Файл</dt>
                <dd className="mt-0.5 break-all text-white/95">{currentPhoto.name}</dd>
              </div>
              <div>
                <dt className="font-mono uppercase tracking-[0.12em] text-white/50">Дата</dt>
                <dd className="mt-0.5 text-white/90">{formattedDate}</dd>
              </div>
              {formattedSize && (
                <div>
                  <dt className="font-mono uppercase tracking-[0.12em] text-white/50">Размер</dt>
                  <dd className="mt-0.5 font-mono text-white/90">{formattedSize}</dd>
                </div>
              )}
              <div>
                <dt className="font-mono uppercase tracking-[0.12em] text-white/50">Тип</dt>
                <dd className="mt-0.5 text-white/90">
                  {trailerUrl ? 'Фото + видео' : 'Фотография'}
                  {isCover ? ' · Обложка папки' : ''}
                </dd>
              </div>
              <div>
                <dt className="font-mono uppercase tracking-[0.12em] text-white/50">Путь</dt>
                <dd className="mt-0.5 break-all font-mono text-[11px] text-white/70">{currentPhoto.path}</dd>
              </div>
            </dl>
            <div className="mt-auto border-t border-white/10 pt-3 font-mono text-[11px] leading-relaxed text-white/50">
              <p>← / → — листать · Пробел — слайдшоу</p>
              <p>F — весь экран · I — инфо · 0 — сброс зума</p>
            </div>
          </aside>
        )}
      </div>

      <div className={`shrink-0 border-t border-white/10 bg-black/50 px-4 py-2 text-center font-mono text-xs tracking-wide text-[rgba(233,228,217,0.75)] ${chromeFadeClass}`}>
        {currentPhoto.name} · {metaLine} · «кадр {index + 1}/{photos.length}»
      </div>

      <div className={`shrink-0 bg-gradient-to-t from-black/80 to-black/40 px-3 py-2 ${chromeFadeClass}`}>
        <div
          ref={thumbStripRef}
          className="scrollbar-lightbox flex max-w-full gap-2 overflow-x-auto px-[calc(50%-24px)] pb-1"
        >
          {photos.map((photo, i) => (
            <button
              key={photo.path}
              type="button"
              ref={(el) => {
                if (el) thumbRefs.current.set(i, el);
                else thumbRefs.current.delete(i);
              }}
              onClick={() => {
                if (i !== index) {
                  goToIndex(i);
                }
              }}
              className={`h-10 w-10 shrink-0 overflow-hidden rounded-md transition-all duration-200 ${
                i === index ? 'scale-110 ring-2 ring-[var(--amber)]' : 'opacity-50 hover:opacity-80'
              }`}
              aria-label={`Миниатюра ${photo.name}`}
            >
              <img
                src={buildImageUrl(photo.path, 'thumbnail', photo.lastModified)}
                alt=""
                style={thumbFocusStyle(photo)}
                className="obs-thumb-crop h-full w-full object-cover"
                loading="lazy"
                fetchPriority="low"
              />
            </button>
          ))}
        </div>
      </div>
    </DialogContent>
  );
}

export function Lightbox({
  photos,
  currentIndex,
  isOpen,
  onClose,
  onHidePhoto,
  onDeletePhoto,
  coverPaths,
  onToggleCover,
}: LightboxProps) {
  const contentKey = useMemo(() => `${isOpen}-${currentIndex}-${photos.length}`, [isOpen, currentIndex, photos.length]);

  if (!isOpen || photos.length === 0) return null;

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <LightboxContent
        key={contentKey}
        photos={photos}
        initialIndex={currentIndex}
        isOpen={isOpen}
        onClose={onClose}
        onHidePhoto={onHidePhoto}
        onDeletePhoto={onDeletePhoto}
        coverPaths={coverPaths}
        onToggleCover={onToggleCover}
      />
    </Dialog>
  );
}
