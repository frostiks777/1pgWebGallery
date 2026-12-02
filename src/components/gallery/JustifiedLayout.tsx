'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Photo } from './types';
import { PhotoCard } from './PhotoCard';

interface JustifiedLayoutProps {
  photos: Photo[];
  onPhotoClick: (photo: Photo, index: number) => void;
  onHidePhoto?: (photo: Photo) => void;
  onDeletePhoto?: (photo: Photo) => void;
  panoramaPaths?: string[];
  onTogglePanorama?: (photo: Photo) => void;
  coverPaths?: string[];
  onToggleCover?: (photo: Photo) => void;
}

const GAP_PX = 8;
const MIN_RATIO = 0.45;
const MAX_RATIO = 3.2;

function targetRowHeightForWidth(containerWidth: number): number {
  if (containerWidth < 640) return 170;
  if (containerWidth < 1024) return 220;
  return 260;
}

interface JustifiedRow {
  items: { photo: Photo; index: number; width: number }[];
  height: number;
}

function packRows(
  photos: Photo[],
  ratios: Record<string, number>,
  panoramaSet: Set<string>,
  containerWidth: number,
): JustifiedRow[] {
  if (containerWidth <= 0 || photos.length === 0) return [];

  const targetHeight = targetRowHeightForWidth(containerWidth);
  const rows: JustifiedRow[] = [];
  let current: { photo: Photo; index: number; ratio: number }[] = [];
  let ratioSum = 0;

  const flush = (isLastRow: boolean) => {
    if (current.length === 0) return;
    const totalGap = GAP_PX * (current.length - 1);
    const availableWidth = Math.max(1, containerWidth - totalGap);
    const naturalRowHeight = availableWidth / ratioSum;

    // Keep the final incomplete row at a comfortable height instead of
    // stretching a single trailing photo to 100% width.
    const height = isLastRow
      ? Math.min(naturalRowHeight, targetHeight * 1.15)
      : Math.max(120, Math.min(naturalRowHeight, targetHeight * 1.55));

    rows.push({
      height,
      items: current.map((item) => ({
        photo: item.photo,
        index: item.index,
        width: item.ratio * height,
      })),
    });
    current = [];
    ratioSum = 0;
  };

  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i];
    const defaultRatio = panoramaSet.has(photo.path) ? 2.4 : 1.5;
    const ratio = ratios[photo.path] ?? defaultRatio;

    current.push({ photo, index: i, ratio });
    ratioSum += ratio;

    const totalGap = GAP_PX * (current.length - 1);
    const projectedWidth = ratioSum * targetHeight + totalGap;
    if (projectedWidth >= containerWidth) {
      flush(false);
    }
  }

  flush(true);
  return rows;
}

export function JustifiedLayout({
  photos,
  onPhotoClick,
  onHidePhoto,
  onDeletePhoto,
  panoramaPaths,
  onTogglePanorama,
  coverPaths,
  onToggleCover,
}: JustifiedLayoutProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [containerWidth, setContainerWidth] = useState<number>(() =>
    typeof window === 'undefined' ? 1200 : Math.min(window.innerWidth - 32, 1440),
  );
  const [ratios, setRatios] = useState<Record<string, number>>({});

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const update = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setContainerWidth(next);
    };
    update();

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', update, { passive: true });
      return () => window.removeEventListener('resize', update);
    }

    const observer = new ResizeObserver(update);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const handleDimensions = useCallback((path: string, width: number, height: number) => {
    const raw = width / height;
    const clamped = Math.max(MIN_RATIO, Math.min(MAX_RATIO, raw));
    setRatios((prev) => {
      if (prev[path] != null && Math.abs(prev[path] - clamped) < 0.01) return prev;
      return { ...prev, [path]: clamped };
    });
  }, []);

  const panoramaSet = useMemo(() => new Set(panoramaPaths ?? []), [panoramaPaths]);

  const rows = useMemo(
    () => packRows(photos, ratios, panoramaSet, containerWidth),
    [photos, ratios, panoramaSet, containerWidth],
  );

  return (
    <div ref={containerRef} className="flex w-full flex-col gap-2">
      {rows.map((row, rowIndex) => (
        <div
          key={row.items[0]?.photo.path ?? rowIndex}
          className="flex w-full"
          style={{ gap: `${GAP_PX}px`, height: `${Math.round(row.height)}px` }}
        >
          {row.items.map(({ photo, index, width }) => (
            <div
              key={photo.path}
              className="h-full shrink-0"
              style={{ width: `${Math.floor(width)}px` }}
            >
              <PhotoCard
                photo={photo}
                index={index}
                total={photos.length}
                onClick={() => onPhotoClick(photo, index)}
                onHidePhoto={onHidePhoto}
                onDeletePhoto={onDeletePhoto}
                onTogglePanorama={onTogglePanorama}
                isPanorama={panoramaSet.has(photo.path)}
                onToggleCover={onToggleCover}
                isCover={coverPaths?.includes(photo.path)}
                aspectRatio=""
                className="h-full min-h-0"
                thumbnailSize={500}
                onNaturalDimensions={(w, h) => handleDimensions(photo.path, w, h)}
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
