'use client';

import { Photo } from './types';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { EyeOff, Trash2, RectangleHorizontal, Star, Play, ImageOff } from 'lucide-react';
import { cn } from '@/lib/utils';
import { formatSyntheticMeta } from '@/lib/photo-meta';
import { useRetryingImage } from './useRetryingImage';
import { imageUrl as buildImageUrl } from '@/lib/imageUrl';
import { isStandaloneVideo, thumbFocusStyle } from '@/lib/thumbFocus';

// Hover must "commit" for this long before we bother fetching a trailer —
// avoids firing a request (and, on first view, an ffmpeg generation job)
// for every card the cursor merely passes over on its way elsewhere.
const TRAILER_HOVER_DELAY_MS = 450;

interface PhotoCardProps {
  photo: Photo;
  index: number;
  total?: number;
  frameLabel?: string;
  onClick: () => void;
  onHidePhoto?: (photo: Photo) => void;
  onDeletePhoto?: (photo: Photo) => void;
  onTogglePanorama?: (photo: Photo) => void;
  isPanorama?: boolean;
  onToggleCover?: (photo: Photo) => void;
  isCover?: boolean;
  className?: string;
  aspectRatio?: string;
  thumbnailSize?: number;
  showCaption?: boolean;
  onNaturalDimensions?: (width: number, height: number) => void;
}

export const PhotoCard = memo(function PhotoCard({
  photo,
  index,
  total,
  frameLabel,
  onClick,
  onHidePhoto,
  onDeletePhoto,
  onTogglePanorama,
  isPanorama = false,
  onToggleCover,
  isCover = false,
  className = '',
  aspectRatio = 'aspect-square',
  thumbnailSize = 300,
  showCaption = true,
  onNaturalDimensions,
}: PhotoCardProps) {
  const imageUrl = useMemo(
    () => buildImageUrl(photo.path, 'thumbnail', photo.lastModified),
    [photo.path, photo.lastModified],
  );

  // Temporary 503s (ffmpeg slot or sharp queue busy) must not park a card on
  // "Failed to load" until a page reload — the hook throttles and retries (#98, #225).
  const {
    src: imageSrc,
    isLoading,
    hasError,
    onLoad: handleImageLoad,
    onError: handleImageError,
    targetRef,
  } = useRetryingImage(imageUrl, { eager: index < 8 });

  // ── Video hover preview ───────────────────────────────────────────────────
  // When this photo has a companion video (same filename stem), hovering —
  // or opening it — plays the actual source video (streamed, with Range
  // support) directly via a native <video> element, muted/looping like a
  // typical hover preview. See /api/video-stream.
  const trailerUrl = useMemo(
    () => (photo.videoPath ? `/api/video-stream?path=${encodeURIComponent(photo.videoPath)}` : null),
    [photo.videoPath],
  );
  const [wantsTrailer, setWantsTrailer] = useState(false);   // hover has "committed"
  const [trailerLoaded, setTrailerLoaded] = useState(false); // video has actually started playing
  const [trailerFailed, setTrailerFailed] = useState(false); // this attempt errored
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => { if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current); }, []);

  const armTrailer = useCallback(() => {
    if (!trailerUrl) return;
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    // A previous attempt erroring (e.g. a transient network hiccup) shouldn't
    // permanently stop later hovers from trying again.
    setTrailerFailed(false);
    hoverTimerRef.current = setTimeout(() => setWantsTrailer(true), TRAILER_HOVER_DELAY_MS);
  }, [trailerUrl]);

  const disarmTrailer = useCallback(() => {
    if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current);
    setWantsTrailer(false);
  }, []);

  const showTrailer = wantsTrailer && !!trailerUrl && !trailerFailed;

  const metaLine = useMemo(() => formatSyntheticMeta(photo), [photo]);

  const computedFrame =
    frameLabel ??
    (total != null && total > 0
      ? `${String(index + 1).padStart(2, '0')}/${String(total).padStart(2, '0')}`
      : undefined);

  const aspectClass = aspectRatio.trim() === '' ? 'min-h-0 h-full w-full' : aspectRatio;

  // WCAG 2.5.3: the accessible name must contain the text shown on screen, and
  // axe reads that text in DOM order (frame counter first, then the file name).
  // "Открыть фото X" alone failed label-content-name-mismatch because the
  // counter is visible too — the name below is the same sentence a sighted
  // guest reads, with the action appended.
  const accessibleName = `${computedFrame ? `${computedFrame} ` : ''}${photo.name} — открыть фото`;

  return (
    // #178: a widget with `role="button"` makes its descendants presentational,
    // so the hide/delete/cover controls nested inside the card disappeared from
    // the accessibility tree (axe: nested-interactive). The card button and the
    // control layer are siblings in a plain positioned box instead; the card
    // keeps `.obs-photo-card`, which the e2e specs select on.
    <div
      ref={targetRef}
      className={cn('group relative', aspectClass, className)}
      onMouseEnter={armTrailer}
      onMouseLeave={disarmTrailer}
    >
      {/* The card's name must not be inferred from the caption/img alt it
          contains: a screen reader would announce "button" and then the raw file
          name, which is not what activating the card does. */}
      <div
        role="button"
        tabIndex={0}
        aria-label={accessibleName}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        }}
        className={cn(
          'obs-photo-card absolute inset-0 cursor-pointer overflow-hidden rounded-[var(--r-sm)] border border-[rgba(255,255,255,0.05)] bg-black',
          'shadow-[var(--shadow-card)] transition-[transform,box-shadow,border-color] duration-[250ms]',
          'motion-safe:group-hover:-translate-y-0.5 motion-safe:group-hover:scale-[1.006]',
          'group-hover:border-[var(--amber-border)] group-hover:shadow-[var(--shadow-hover)]',
        )}
        onClick={onClick}
        onFocus={armTrailer}
        onBlur={disarmTrailer}
      >
      {/* Top amber hairline — fades on hover */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 z-20 h-0.5 opacity-0 transition-opacity duration-[250ms] group-hover:opacity-100"
        style={{
          background: 'linear-gradient(90deg, transparent 0%, var(--amber) 50%, transparent 100%)',
        }}
        aria-hidden
      />

      {hasError ? (
        isStandaloneVideo(photo) ? (
          <div
            data-testid="video-error-fallback"
            className="absolute inset-0 flex items-center justify-center bg-[#141418]"
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full border border-[#3a3a44] bg-[#222228]">
              <Play className="h-5 w-5 translate-x-0.5 fill-[#e9e4d9] text-[#e9e4d9]" />
            </div>
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center bg-black">
            <ImageOff className="mb-2 h-6 w-6 text-[var(--obs-muted)]" aria-hidden />
            <p className="max-w-full truncate font-mono text-xs text-[var(--obs-muted)]">{photo.name}</p>
            <p className="mt-1 text-xs text-red-400">Не удалось загрузить</p>
          </div>
        )
      ) : (
        <>
          {isLoading && (
            <div className="absolute inset-0 animate-pulse bg-[var(--bg-card)]">
              <div className="h-full w-full bg-gradient-to-br from-black/40 to-black/80" />
            </div>
          )}
          <img
            src={imageSrc}
            // Decorative: the card is a named button and the caption right below
            // repeats the same file name, so an alt here only makes a screen
            // reader say the name twice (Lighthouse: image-redundant-alt).
            alt=""
            style={thumbFocusStyle(photo)}
            className={cn(
              'obs-thumb-crop absolute inset-0 h-full w-full object-cover transition-opacity duration-300',
              isLoading ? 'opacity-0' : 'opacity-100',
            )}
            decoding="async"
            fetchPriority={index < 4 ? 'high' : undefined}
            width={thumbnailSize}
            height={thumbnailSize}
            onLoad={(e) => {
              handleImageLoad();
              if (
                onNaturalDimensions &&
                e.currentTarget.naturalWidth > 0 &&
                e.currentTarget.naturalHeight > 0
              ) {
                onNaturalDimensions(e.currentTarget.naturalWidth, e.currentTarget.naturalHeight);
              }
            }}
            onError={handleImageError}
          />
          {/* Hover preview: only mounted once hover has committed, so a quick
              pass over the grid never triggers an /api/video-stream request. */}
          {showTrailer && trailerUrl && (
            <video
              key={trailerUrl}
              src={trailerUrl}
              muted
              loop
              playsInline
              autoPlay
              preload="none"
              aria-hidden
              className={cn(
                'obs-thumb-crop absolute inset-0 h-full w-full object-cover transition-opacity duration-200',
                trailerLoaded ? 'opacity-100' : 'opacity-0',
              )}
              onPlaying={() => setTrailerLoaded(true)}
              onError={() => {
                setTrailerFailed(true);
                setTrailerLoaded(false);
              }}
            />
          )}
        </>
      )}

      {trailerUrl && !trailerFailed && (
        <div
          className={cn(
            'pointer-events-none absolute bottom-1.5 right-1.5 z-10 flex h-5 w-5 items-center justify-center rounded-full bg-black/55 backdrop-blur-[4px] transition-opacity duration-200',
            showTrailer && trailerLoaded ? 'opacity-0' : 'opacity-70',
            // The video needs a moment to start streaming/buffering the first
            // time — pulse the badge instead of sitting static, so a slow but
            // working start doesn't read as broken.
            showTrailer && !trailerLoaded ? 'animate-pulse' : '',
          )}
          aria-hidden
        >
          <Play className="h-2.5 w-2.5 fill-white text-white" />
        </div>
      )}

      {computedFrame && (
        <div
          className="pointer-events-none absolute left-2.5 top-2 z-10 font-mono text-xs uppercase tracking-[0.14em] text-[rgba(233,228,217,0.85)] opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100"
          style={{ textShadow: '0 1px 2px rgba(0,0,0,0.6)' }}
        >
          {computedFrame}{' '}
        </div>
      )}

      {showCaption && (
        <div
          className="pointer-events-none absolute inset-x-0 bottom-0 z-10 px-2.5 pb-1.5 pt-[18px] opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-within:opacity-100"
          style={{ backgroundImage: 'var(--photo-caption-gradient)' }}
        >
          <div className="flex items-end justify-between gap-2 font-mono text-xs tracking-[0.04em] text-[var(--photo-caption-fg)]">
            <span className="min-w-0 truncate">{photo.name}</span>
            <span className="invisible max-w-[48%] shrink-0 text-right text-[var(--photo-exif-hover)] opacity-0 transition-opacity duration-[250ms] group-hover:visible group-hover:opacity-100">
              {metaLine}
            </span>
          </div>
        </div>
      )}
      </div>

      {/* Sibling layer, not a child of the card button (#178). pointer-events
          stays off the transparent layer so the card underneath is still
          clickable; only the controls themselves opt back in. */}
      <div className="pointer-events-none absolute inset-0 z-30">
        {isCover && onToggleCover && (
          <button
            type="button"
            className="pointer-events-auto absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--amber-border)] bg-[var(--star-capsule-bg)] backdrop-blur-[6px]"
            aria-label="Убрать с обложки"
            onClick={(e) => {
              e.stopPropagation();
              onToggleCover(photo);
            }}
          >
            <Star className="h-[11px] w-[11px] fill-[var(--amber)] text-[var(--amber)]" aria-hidden />
          </button>
        )}
        {isCover && !onToggleCover && (
          <div
            className="pointer-events-none absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full border border-[var(--amber-border)] bg-[var(--star-capsule-bg)] backdrop-blur-[6px]"
            aria-hidden
          >
            <Star className="h-[11px] w-[11px] fill-[var(--amber)] text-[var(--amber)]" />
          </div>
        )}

        <div
          className={cn(
            'absolute left-2 flex flex-col gap-1',
            computedFrame ? 'top-9' : 'top-2',
          )}
        >
          {onHidePhoto && (
            <button
              type="button"
              className="pointer-events-auto rounded-full border border-white/10 bg-black/50 p-1.5 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-black/70 group-hover:opacity-100 group-focus-within:opacity-100"
              title="Скрыть фото"
              aria-label="Скрыть фото"
              onClick={(e) => {
                e.stopPropagation();
                onHidePhoto(photo);
              }}
            >
              <EyeOff className="h-3.5 w-3.5" />
            </button>
          )}
          {onDeletePhoto && (
            <button
              type="button"
              className="pointer-events-auto rounded-full bg-red-500/70 p-1.5 text-white opacity-0 backdrop-blur-sm transition-opacity hover:bg-red-600/90 group-hover:opacity-100 group-focus-within:opacity-100"
              title="Удалить фото"
              aria-label="Удалить фото"
              onClick={(e) => {
                e.stopPropagation();
                onDeletePhoto(photo);
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          {onTogglePanorama && (
            <button
              type="button"
              className={cn(
                'pointer-events-auto rounded-full p-1.5 backdrop-blur-sm transition-opacity',
                isPanorama
                  ? 'bg-blue-500/80 text-white opacity-100 hover:bg-blue-600/90'
                  : 'bg-black/50 text-white/70 opacity-0 hover:bg-black/70 hover:text-white group-hover:opacity-100 group-focus-within:opacity-100',
              )}
              title={isPanorama ? 'Снять отметку панорамы' : 'Отметить как панораму'}
              aria-label={isPanorama ? 'Снять отметку панорамы' : 'Отметить как панораму'}
              onClick={(e) => {
                e.stopPropagation();
                onTogglePanorama(photo);
              }}
            >
              <RectangleHorizontal className="h-3.5 w-3.5" />
            </button>
          )}
          {onToggleCover && !isCover && (
            <button
              type="button"
              className="pointer-events-auto rounded-full bg-black/50 p-1.5 text-white/70 opacity-0 backdrop-blur-sm transition-opacity hover:bg-black/70 hover:text-white group-hover:opacity-100 group-focus-within:opacity-100"
              title="Сделать обложкой папки"
              aria-label="Сделать обложкой папки"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCover(photo);
              }}
            >
              <Star className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
});
