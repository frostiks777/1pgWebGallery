'use client';

import { type ReactNode, memo, useMemo } from 'react';
import { ImageOff, Play } from 'lucide-react';
import { type ImageSize, imageUrl as buildImageUrl } from '@/lib/imageUrl';
import { isStandaloneVideo, thumbFocusStyle } from '@/lib/thumbFocus';
import { cn } from '@/lib/utils';
import { type Photo } from './types';
import { useRetryingImage } from './useRetryingImage';

export interface PhotoThumbnailProps {
  photo: Photo;
  size?: ImageSize;
  /** First-screen tiles start loading immediately without waiting for IO. */
  eager?: boolean;
  /** Set false to bypass the grid concurrency pool (e.g. active Lightbox image). */
  throttled?: boolean;
  fetchPriority?: 'high' | 'low' | 'auto';
  width?: number;
  height?: number;
  /** Additional classes for the root wrapper (defaults to filling the parent box). */
  className?: string;
  /** Layout-specific classes merged onto the <img> (e.g. hover scale). */
  imgClassName?: string;
  /** 'card' shows filename + Russian error message; 'compact' shows a minimal ✕. */
  fallbackVariant?: 'card' | 'compact';
  onNaturalDimensions?: (width: number, height: number) => void;
  /** Optional overlay rendered inside the media surface when the image has not errored (e.g. hover video preview). */
  children?: ReactNode;
}

/**
 * Single owner of the gallery thumbnail media lifecycle:
 * URL building, throttled 503 retry/backoff, focal-point crop (`obs-thumb-crop`
 * + `thumbFocusStyle`), loading skeleton, decorative `alt=""`, and unified
 * video/photo error fallbacks.
 */
export const PhotoThumbnail = memo(function PhotoThumbnail({
  photo,
  size = 'thumbnail',
  eager = false,
  throttled = true,
  fetchPriority,
  width,
  height,
  className,
  imgClassName,
  fallbackVariant = 'card',
  onNaturalDimensions,
  children,
}: PhotoThumbnailProps) {
  const imageUrl = useMemo(
    () => buildImageUrl(photo.path, size, photo.lastModified),
    [photo.path, size, photo.lastModified],
  );

  // Temporary 503s (ffmpeg slot or sharp queue busy) must not park a tile on
  // "Failed to load" until a page reload — the hook throttles and retries (#98, #225).
  const {
    src: imageSrc,
    isLoading,
    hasError,
    onLoad: handleImageLoad,
    onError: handleImageError,
    targetRef,
  } = useRetryingImage(imageUrl, { eager, throttled });

  return (
    <div ref={targetRef} className={cn('absolute inset-0', className)}>
      {hasError ? (
        isStandaloneVideo(photo) ? (
          <div
            data-testid="video-error-fallback"
            className="absolute inset-0 flex items-center justify-center bg-[#141418]"
          >
            <div
              className={cn(
                'flex items-center justify-center rounded-full border border-[#3a3a44] bg-[#222228]',
                fallbackVariant === 'compact' ? 'h-8 w-8' : 'h-12 w-12',
              )}
            >
              <Play
                className={cn(
                  'translate-x-0.5 fill-[#e9e4d9] text-[#e9e4d9]',
                  fallbackVariant === 'compact' ? 'h-4 w-4' : 'h-5 w-5',
                )}
              />
            </div>
          </div>
        ) : fallbackVariant === 'compact' ? (
          <div className="absolute inset-0 flex items-center justify-center bg-black/80 text-xl text-white/60">
            ✕
          </div>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center bg-black p-4 text-center">
            <ImageOff className="mb-2 h-6 w-6 text-[var(--obs-muted)]" aria-hidden />
            <p className="max-w-full truncate font-mono text-xs text-[var(--obs-muted)]">
              {photo.name}
            </p>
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
            // Decorative: enclosing cards/tiles provide the accessible name, so
            // repeating the filename here causes Lighthouse image-redundant-alt.
            alt=""
            style={thumbFocusStyle(photo)}
            className={cn(
              'obs-thumb-crop absolute inset-0 h-full w-full object-cover transition-opacity duration-300',
              isLoading ? 'opacity-0' : 'opacity-100',
              imgClassName,
            )}
            decoding="async"
            fetchPriority={fetchPriority}
            width={width}
            height={height}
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
          {children}
        </>
      )}
    </div>
  );
});
