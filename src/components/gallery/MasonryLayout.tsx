'use client';

import { useMemo, useState, useEffect } from 'react';
import { Photo } from './types';
import { PhotoCard } from './PhotoCard';
import { masonryPatternForCols } from './masonry-patterns';

interface MasonryLayoutProps {
  photos: Photo[];
  onPhotoClick: (photo: Photo, index: number) => void;
  onHidePhoto?: (photo: Photo) => void;
  onDeletePhoto?: (photo: Photo) => void;
  panoramaPaths?: string[];
  onTogglePanorama?: (photo: Photo) => void;
  coverPaths?: string[];
  onToggleCover?: (photo: Photo) => void;
}

function detectCols(): number {
  const w = window.innerWidth;
  if (w < 640) return 2;
  if (w < 960) return 3;
  if (w < 1280) return 4;
  return 5;
}

function useMasonryCols(): number {
  // The grid mounts only after photos arrive (never SSR-rendered), so starting
  // at the real viewport width avoids painting a 5-column desktop grid for one
  // frame and reflowing it to 2 columns on phones — a visible shift, measured in
  // #202. The guard keeps the hook safe if that ever changes.
  const [cols, setCols] = useState(() => (typeof window === 'undefined' ? 5 : detectCols()));
  useEffect(() => {
    const mq = () => setCols(detectCols());
    mq();
    window.addEventListener('resize', mq, { passive: true });
    return () => window.removeEventListener('resize', mq);
  }, []);
  return cols;
}

export function MasonryLayout({
  photos,
  onPhotoClick,
  onHidePhoto,
  onDeletePhoto,
  panoramaPaths,
  onTogglePanorama,
  coverPaths,
  onToggleCover,
}: MasonryLayoutProps) {
  const cols = useMasonryCols();
  const rowHeight = cols >= 5 ? 90 : cols === 4 ? 86 : cols === 3 ? 82 : 76;

  const pattern = useMemo(() => masonryPatternForCols(cols), [cols]);

  return (
    <div
      className="grid w-full gap-1.5"
      style={{
        gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`,
        gridAutoRows: `${rowHeight}px`,
        gridAutoFlow: 'dense',
      }}
    >
      {photos.map((photo, index) => {
        const spec = pattern[index % pattern.length];
        return (
          <div
            key={photo.path}
            style={{
              gridColumn: `span ${spec.col} / span ${spec.col}`,
              gridRow: `span ${spec.row} / span ${spec.row}`,
            }}
          >
            <PhotoCard
              photo={photo}
              index={index}
              total={photos.length}
              onClick={() => onPhotoClick(photo, index)}
              onHidePhoto={onHidePhoto}
              onDeletePhoto={onDeletePhoto}
              onTogglePanorama={onTogglePanorama}
              isPanorama={panoramaPaths?.includes(photo.path)}
              onToggleCover={onToggleCover}
              isCover={coverPaths?.includes(photo.path)}
              aspectRatio=""
              className="h-full min-h-0"
              thumbnailSize={400}
            />
          </div>
        );
      })}
    </div>
  );
}
