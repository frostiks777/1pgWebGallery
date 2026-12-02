'use client';

import { useMemo, useEffect, useState } from 'react';
import { Photo } from './types';
import { EyeOff, Trash2, RectangleHorizontal, Star, Play } from 'lucide-react';
import { imageUrl as buildImageUrl } from '@/lib/imageUrl';
import { isStandaloneVideo, thumbFocusStyle } from '@/lib/thumbFocus';
import { useRetryingImage } from './useRetryingImage';

interface HoneycombLayoutProps {
  photos: Photo[];
  onPhotoClick: (photo: Photo, index: number) => void;
  onHidePhoto?: (photo: Photo) => void;
  onDeletePhoto?: (photo: Photo) => void;
  panoramaPaths?: string[];
  onTogglePanorama?: (photo: Photo) => void;
  coverPaths?: string[];
  onToggleCover?: (photo: Photo) => void;
}

function useHoneyCols(): number {
  const [cols, setCols] = useState(4);
  useEffect(() => {
    const mq = () => {
      const w = window.innerWidth;
      if (w < 640) setCols(3);
      else if (w < 960) setCols(3);
      else setCols(4);
    };
    mq();
    window.addEventListener('resize', mq, { passive: true });
    return () => window.removeEventListener('resize', mq);
  }, []);
  return cols;
}

function HoneycombCard({
  photo,
  index,
  x,
  y,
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
  x: number;
  y: number;
  onPhotoClick: (photo: Photo, index: number) => void;
  onHidePhoto?: (photo: Photo) => void;
  onDeletePhoto?: (photo: Photo) => void;
  isPanorama?: boolean;
  onTogglePanorama?: (photo: Photo) => void;
  isCover?: boolean;
  onToggleCover?: (photo: Photo) => void;
}) {
  const thumbnailUrl = buildImageUrl(photo.path, 'thumbnail', photo.lastModified);
  const {
    src: imageSrc,
    isLoading,
    hasError,
    onLoad: handleImageLoad,
    onError: handleImageError,
    targetRef,
  } = useRetryingImage(thumbnailUrl, { eager: index < 8 });

  return (
    <div
      ref={targetRef}
      className="honeycomb-tile group absolute cursor-pointer"
      style={{
        left: x + 12,
        top: y + 12,
        width: 170,
        height: 196,
      }}
    >
      <div
        className="honeycomb-inner relative h-full w-full motion-safe:transition-[transform,filter] motion-safe:duration-200 motion-safe:group-hover:scale-[1.04]"
        style={{
          clipPath: 'polygon(50% 0%, 100% 25%, 100% 75%, 50% 100%, 0% 75%, 0% 25%)',
        }}
      >
        {/* #178: the tile's target is a real button clipped by the same
            hexagon; it must sit inside the tile, not on it, or the
            hide/delete/cover buttons would be its children. */}
        <button
          type="button"
          aria-label={`Открыть фото ${photo.name}`}
          onClick={() => onPhotoClick(photo, index)}
          className="absolute inset-0 z-[1] cursor-pointer"
        />
        {hasError ? (
          isStandaloneVideo(photo) ? (
            <div
              data-testid="video-error-fallback"
              className="flex h-full w-full items-center justify-center bg-[#141418]"
            >
              <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#3a3a44] bg-[#222228]">
                <Play className="h-5 w-5 translate-x-0.5 fill-[#e9e4d9] text-[#e9e4d9]" />
              </div>
            </div>
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-black/80 text-xl text-white/60">
              ✕
            </div>
          )
        ) : (
          <img
            src={imageSrc}
            // Decorative: the tile is a named button; the file name is in
            // its aria-label already.
            alt=""
            style={thumbFocusStyle(photo)}
            className={`obs-thumb-crop h-full w-full object-cover bg-black transition-opacity duration-300 ${
              isLoading ? 'opacity-0' : 'opacity-100'
            }`}
            decoding="async"
            onLoad={handleImageLoad}
            onError={handleImageError}
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/60 to-transparent opacity-0 transition-opacity group-hover:opacity-100" />
        <div className="absolute left-1/2 top-4 z-10 flex -translate-x-1/2 gap-1">
          {onHidePhoto && (
            <button
              type="button"
              className="pointer-events-auto rounded-full bg-black/55 p-1.5 text-white opacity-0 backdrop-blur-sm hover:bg-black/75 group-hover:opacity-100"
              aria-label="Скрыть"
              onClick={(e) => {
                e.stopPropagation();
                onHidePhoto(photo);
              }}
            >
              <EyeOff className="h-3 w-3" />
            </button>
          )}
          {onDeletePhoto && (
            <button
              type="button"
              className="pointer-events-auto rounded-full bg-red-600/80 p-1.5 text-white opacity-0 hover:bg-red-600 group-hover:opacity-100"
              aria-label="Удалить"
              onClick={(e) => {
                e.stopPropagation();
                onDeletePhoto(photo);
              }}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          )}
          {onTogglePanorama && (
            <button
              type="button"
              className={`pointer-events-auto rounded-full p-1.5 text-white backdrop-blur-sm ${
                isPanorama
                  ? 'bg-blue-600/90 opacity-100'
                  : 'bg-black/55 opacity-0 group-hover:opacity-100'
              }`}
              aria-label="Панорама"
              onClick={(e) => {
                e.stopPropagation();
                onTogglePanorama(photo);
              }}
            >
              <RectangleHorizontal className="h-3 w-3" />
            </button>
          )}
          {onToggleCover && (
            <button
              type="button"
              className={`pointer-events-auto rounded-full p-1.5 backdrop-blur-sm ${
                isCover
                  ? 'bg-amber-500/90 text-white opacity-100'
                  : 'bg-black/55 text-white opacity-0 group-hover:opacity-100'
              }`}
              aria-label="Обложка"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCover(photo);
              }}
            >
              <Star className={`h-3 w-3 ${isCover ? 'fill-current' : ''}`} />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export function HoneycombLayout({
  photos,
  onPhotoClick,
  onHidePhoto,
  onDeletePhoto,
  panoramaPaths,
  onTogglePanorama,
  coverPaths,
  onToggleCover,
}: HoneycombLayoutProps) {
  const colsPerRow = useHoneyCols();
  const layout = useMemo(() => {
    return photos.map((photo, i) => {
      const col = i % colsPerRow;
      const row = Math.floor(i / colsPerRow);
      const offsetX = row % 2 ? 90 : 0;
      return { photo, index: i, x: col * 172 + offsetX, y: row * 148 };
    });
  }, [photos, colsPerRow]);

  const maxX = layout.reduce((m, c) => Math.max(m, c.x + 170), 0);
  const maxY = layout.reduce((m, c) => Math.max(m, c.y + 196), 0);

  return (
    <div className="w-full overflow-x-auto py-6">
      <div className="relative mx-auto" style={{ width: maxX + 24, height: maxY + 24, minHeight: 200 }}>
        {layout.map(({ photo, index, x, y }) => (
          <HoneycombCard
            key={photo.path}
            photo={photo}
            index={index}
            x={x}
            y={y}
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
    </div>
  );
}
