'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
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

function targetRowHeightForWidth(containerWidth: number): number {
  if (containerWidth < 640) return 170;
  if (containerWidth < 1024) return 220;
  return 260;
}

interface JustifiedRow {
  items: { photo: Photo; index: number; ratio: number; width: number }[];
  height: number;
  isLastRow: boolean;
}

function packRows(
  photos: Photo[],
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
    // #283 / #286: keep every row at a deterministic targetHeight and fixed
    // tile ratio so late-loading thumbnails never shift siblings horizontally
    // or rows below vertically.
    const height = targetHeight;

    rows.push({
      height,
      isLastRow,
      items: current.map((item) => ({
        photo: item.photo,
        index: item.index,
        ratio: item.ratio,
        width: item.ratio * height,
      })),
    });
    current = [];
    ratioSum = 0;
  };

  for (let i = 0; i < photos.length; i++) {
    const photo = photos[i];
    // Deterministic aspect ratio (panorama vs standard 3:2): mutating flexGrow
    // on image load caused horizontal layout shifts in Chrome CLS (#286).
    const ratio = panoramaSet.has(photo.path) ? 2.4 : 1.5;

    // If adding this item overshoots containerWidth, flush before it when the
    // current row is already closer to targetHeight than the overcrowded row.
    if (current.length > 0) {
      const nextRatioSum = ratioSum + ratio;
      const nextGap = GAP_PX * current.length;
      const nextProjectedWidth = nextRatioSum * targetHeight + nextGap;
      if (nextProjectedWidth > containerWidth) {
        const currentHeight = Math.max(1, containerWidth - GAP_PX * (current.length - 1)) / ratioSum;
        const nextHeight = Math.max(1, containerWidth - nextGap) / nextRatioSum;
        if (Math.abs(currentHeight - targetHeight) <= Math.abs(nextHeight - targetHeight)) {
          flush(false);
        }
      }
    }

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
  const [containerWidth, setContainerWidth] = useState<number>(() => {
    if (typeof window === 'undefined') return 1200;
    const horizontalPadding = window.innerWidth < 640 ? 24 : 40;
    return Math.min(Math.max(1, window.innerWidth - horizontalPadding), 1440 - horizontalPadding);
  });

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

  const panoramaSet = useMemo(() => new Set(panoramaPaths ?? []), [panoramaPaths]);

  const rows = useMemo(
    () => packRows(photos, panoramaSet, containerWidth),
    [photos, panoramaSet, containerWidth],
  );

  return (
    <div ref={containerRef} className="flex w-full flex-col gap-2">
      {rows.map((row, rowIndex) => (
        <div
          key={row.items[0]?.photo.path ?? rowIndex}
          className="flex w-full"
          style={{ gap: `${GAP_PX}px`, height: `${Math.round(row.height)}px` }}
        >
          {row.items.map(({ photo, index, ratio, width }) => (
            <div
              key={photo.path}
              className={row.isLastRow ? 'h-full shrink-0 max-w-full' : 'h-full min-w-0'}
              style={
                row.isLastRow
                  ? { width: `${Math.floor(width)}px` }
                  : { flexGrow: ratio, flexShrink: 1, flexBasis: 0 }
              }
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
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
