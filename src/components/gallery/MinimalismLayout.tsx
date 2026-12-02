'use client';

import { Photo } from './types';
import { EyeOff, Trash2, RectangleHorizontal, Star, Play } from 'lucide-react';
import { formatSyntheticMeta } from '@/lib/photo-meta';
import { cn } from '@/lib/utils';
import { imageUrl as buildImageUrl } from '@/lib/imageUrl';
import { isStandaloneVideo, thumbFocusStyle } from '@/lib/thumbFocus';
import { useRetryingImage } from './useRetryingImage';

interface MinimalismLayoutProps {
  photos: Photo[];
  onPhotoClick: (photo: Photo, index: number) => void;
  onHidePhoto?: (photo: Photo) => void;
  onDeletePhoto?: (photo: Photo) => void;
  panoramaPaths?: string[];
  onTogglePanorama?: (photo: Photo) => void;
  coverPaths?: string[];
  onToggleCover?: (photo: Photo) => void;
}

function thumbUrl(photo: Photo): string {
  // Demo photos are bundled static files: they skip /api/images and its
  // immutable URL versioning, and a dev-server reload is their cache invalidation.
  return photo.path.startsWith('/demo-photos/')
    ? photo.path
    : buildImageUrl(photo.path, 'thumbnail', photo.lastModified);
}

function MinimalismRow({
  photo,
  index,
  onPhotoClick,
  onHidePhoto,
  onDeletePhoto,
  isPanorama,
  onTogglePanorama,
  isCover,
  onToggleCover,
}: {
  photo: Photo;
  index: number;
  onPhotoClick: (photo: Photo, index: number) => void;
  onHidePhoto?: (photo: Photo) => void;
  onDeletePhoto?: (photo: Photo) => void;
  isPanorama?: boolean;
  onTogglePanorama?: (photo: Photo) => void;
  isCover?: boolean;
  onToggleCover?: (photo: Photo) => void;
}) {
  const {
    src: imageSrc,
    isLoading,
    hasError,
    onLoad: handleImageLoad,
    onError: handleImageError,
    targetRef,
  } = useRetryingImage(thumbUrl(photo), { eager: index < 8 });

  return (
    <div
      ref={targetRef}
      className={cn(
        'group relative grid cursor-pointer items-center gap-2 border-b border-[var(--rule)] py-2 font-mono text-xs sm:gap-3',
        'text-[var(--obs-muted)] transition-colors hover:text-[var(--amber)]',
        'grid-cols-[40px_44px_minmax(0,1fr)_auto] md:grid-cols-[56px_64px_minmax(0,1fr)_minmax(7rem,9rem)_auto]',
      )}
    >
      {/* #178: the row must not be a button wrapping the hide/delete/cover
          controls — an ancestor with role="button" makes them presentational.
          A transparent button over the row is the card's target instead; the
          controls sit in a layer above it. */}
      <button
        type="button"
        // The row shows its index, file name and EXIF line, so the name is
        // that same text followed by the action (WCAG 2.5.3).
        aria-label={`${String(index + 1).padStart(2, '0')} ${photo.name}${
          isCover ? ' ★' : ''
        } ${formatSyntheticMeta(photo)} — открыть фото`}
        onClick={() => onPhotoClick(photo, index)}
        className="absolute inset-0 z-[1] cursor-pointer"
      />
      <span className="tabular-nums tracking-[0.16em]">{String(index + 1).padStart(2, '0')}{' '}</span>
      <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-[var(--r-sm)] border border-[var(--surface-border)] bg-black/20 md:h-14 md:w-14">
        {hasError ? (
          isStandaloneVideo(photo) ? (
            <div
              data-testid="video-error-fallback"
              className="flex h-full w-full items-center justify-center bg-[#141418]"
            >
              <Play className="h-4 w-4 fill-[#e9e4d9] text-[#e9e4d9]" />
            </div>
          ) : (
            <div className="flex h-full w-full items-center justify-center text-xs text-[var(--obs-muted)]">
              ✕
            </div>
          )
        ) : (
          <img
            src={imageSrc}
            alt=""
            style={thumbFocusStyle(photo)}
            className={cn(
              'obs-thumb-crop h-full w-full object-cover transition-opacity duration-300',
              isLoading ? 'opacity-0' : 'opacity-100',
            )}
            decoding="async"
            onLoad={handleImageLoad}
            onError={handleImageError}
          />
        )}
      </div>
      <span className="min-w-0 truncate tracking-[0.04em]">
        {photo.name}{' '}
        {isCover && <span className="ml-2 text-[var(--amber)]">★</span>}
      </span>
      <span className="hidden min-w-0 truncate text-right text-xs md:block">
        {formatSyntheticMeta(photo)}
      </span>
      <div
        className="relative z-10 flex shrink-0 flex-nowrap items-center justify-end gap-0.5 self-center opacity-0 transition-opacity group-hover:opacity-100 sm:gap-1"
        onClick={(e) => e.stopPropagation()}
      >
        {onHidePhoto && (
          <button
            type="button"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] bg-[var(--bg-elev)] text-[var(--fg)] hover:border-[var(--amber-border)] md:h-9 md:w-9"
            aria-label="Скрыть"
            onClick={() => onHidePhoto(photo)}
          >
            <EyeOff className="h-3.5 w-3.5" />
          </button>
        )}
        {onDeletePhoto && (
          <button
            type="button"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-red-600/85 text-white hover:bg-red-600 md:h-9 md:w-9"
            aria-label="Удалить"
            onClick={() => onDeletePhoto(photo)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
        {onTogglePanorama && (
          <button
            type="button"
            className={cn(
              'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] md:h-9 md:w-9',
              isPanorama ? 'bg-blue-600/80 text-white' : 'bg-[var(--bg-elev)] text-[var(--fg)]',
            )}
            aria-label="Панорама"
            onClick={() => onTogglePanorama(photo)}
          >
            <RectangleHorizontal className="h-3.5 w-3.5" />
          </button>
        )}
        {onToggleCover && (
          <button
            type="button"
            className={cn(
              'inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-[var(--rule)] md:h-9 md:w-9',
              isCover
                ? 'bg-[var(--amber-tint)] text-[var(--amber)]'
                : 'bg-[var(--bg-elev)] text-[var(--fg)]',
            )}
            aria-label="Обложка"
            onClick={() => onToggleCover(photo)}
          >
            <Star className={cn('h-3.5 w-3.5', isCover && 'fill-current')} />
          </button>
        )}
      </div>
    </div>
  );
}

export function MinimalismLayout({
  photos,
  onPhotoClick,
  onHidePhoto,
  onDeletePhoto,
  panoramaPaths,
  onTogglePanorama,
  coverPaths,
  onToggleCover,
}: MinimalismLayoutProps) {
  return (
    <div className="mx-auto flex w-full max-w-[920px] flex-col gap-1 px-2">
      {photos.map((photo, i) => (
        <MinimalismRow
          key={photo.path}
          photo={photo}
          index={i}
          onPhotoClick={onPhotoClick}
          onHidePhoto={onHidePhoto}
          onDeletePhoto={onDeletePhoto}
          isPanorama={panoramaPaths?.includes(photo.path)}
          onTogglePanorama={onTogglePanorama}
          isCover={coverPaths?.includes(photo.path)}
          onToggleCover={onToggleCover}
        />
      ))}
    </div>
  );
}
