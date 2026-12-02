'use client';

import { useMemo } from 'react';
import { Photo } from './types';
import { PhotoCard } from './PhotoCard';

interface EditorialLayoutProps {
  photos: Photo[];
  onPhotoClick: (photo: Photo, index: number) => void;
  onHidePhoto?: (photo: Photo) => void;
  onDeletePhoto?: (photo: Photo) => void;
  panoramaPaths?: string[];
  onTogglePanorama?: (photo: Photo) => void;
  coverPaths?: string[];
  onToggleCover?: (photo: Photo) => void;
}

interface EditorialItem {
  photo: Photo;
  index: number;
  isPanorama: boolean;
  isCover: boolean;
}

type EditorialSpread =
  | { kind: 'hero'; item: EditorialItem }
  | { kind: 'asymmetric'; items: [EditorialItem, EditorialItem]; reversed: boolean }
  | { kind: 'pair'; items: [EditorialItem, EditorialItem] }
  | { kind: 'solo'; item: EditorialItem };

function buildSpreads(
  photos: Photo[],
  panoramaSet: Set<string>,
  coverSet: Set<string>,
): EditorialSpread[] {
  const spreads: EditorialSpread[] = [];
  let i = 0;
  let patternStep = 0;

  while (i < photos.length) {
    const photo = photos[i];
    const item: EditorialItem = {
      photo,
      index: i,
      isPanorama: panoramaSet.has(photo.path),
      isCover: coverSet.has(photo.path),
    };

    // Covers and panoramas always open as full-width editorial hero frames.
    if (item.isPanorama || item.isCover) {
      spreads.push({ kind: 'hero', item });
      i += 1;
      continue;
    }

    const nextPhoto = photos[i + 1];
    const nextIsSpecial =
      nextPhoto != null && (panoramaSet.has(nextPhoto.path) || coverSet.has(nextPhoto.path));

    const mod = patternStep % 3;
    patternStep += 1;

    if (mod === 2 || !nextPhoto || nextIsSpecial) {
      spreads.push({ kind: 'solo', item });
      i += 1;
      continue;
    }

    const nextItem: EditorialItem = {
      photo: nextPhoto,
      index: i + 1,
      isPanorama: false,
      isCover: false,
    };

    if (mod === 0) {
      spreads.push({
        kind: 'asymmetric',
        items: [item, nextItem],
        reversed: Math.floor(patternStep / 3) % 2 === 1,
      });
    } else {
      spreads.push({
        kind: 'pair',
        items: [item, nextItem],
      });
    }
    i += 2;
  }

  return spreads;
}

export function EditorialLayout({
  photos,
  onPhotoClick,
  onHidePhoto,
  onDeletePhoto,
  panoramaPaths,
  onTogglePanorama,
  coverPaths,
  onToggleCover,
}: EditorialLayoutProps) {
  const panoramaSet = useMemo(() => new Set(panoramaPaths ?? []), [panoramaPaths]);
  const coverSet = useMemo(() => new Set(coverPaths ?? []), [coverPaths]);

  const spreads = useMemo(
    () => buildSpreads(photos, panoramaSet, coverSet),
    [photos, panoramaSet, coverSet],
  );

  const renderCard = (item: EditorialItem, aspectRatio: string, thumbnailSize: number) => (
    <PhotoCard
      key={item.photo.path}
      photo={item.photo}
      index={item.index}
      total={photos.length}
      onClick={() => onPhotoClick(item.photo, item.index)}
      onHidePhoto={onHidePhoto}
      onDeletePhoto={onDeletePhoto}
      onTogglePanorama={onTogglePanorama}
      isPanorama={item.isPanorama}
      onToggleCover={onToggleCover}
      isCover={item.isCover}
      aspectRatio={aspectRatio}
      thumbnailSize={thumbnailSize}
    />
  );

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-1 py-2 sm:gap-10 sm:px-4">
      {spreads.map((spread) => {
        if (spread.kind === 'hero') {
          const aspect = spread.item.isPanorama
            ? 'aspect-[16/9] sm:aspect-[21/9]'
            : 'aspect-[4/3] sm:aspect-[16/10]';
          return (
            <div key={spread.item.photo.path} className="w-full">
              {renderCard(spread.item, aspect, 800)}
            </div>
          );
        }

        if (spread.kind === 'solo') {
          return (
            <div key={spread.item.photo.path} className="mx-auto w-full max-w-4xl">
              {renderCard(spread.item, 'aspect-[4/3] sm:aspect-[16/10]', 800)}
            </div>
          );
        }

        if (spread.kind === 'pair') {
          const [left, right] = spread.items;
          return (
            <div
              key={`${left.photo.path}-${right.photo.path}`}
              className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 sm:gap-6"
            >
              {renderCard(left, 'aspect-[4/3]', 600)}
              {renderCard(right, 'aspect-[4/3]', 600)}
            </div>
          );
        }

        const [first, second] = spread.items;
        const gridCols = spread.reversed
          ? 'md:grid-cols-[1fr_1.65fr]'
          : 'md:grid-cols-[1.65fr_1fr]';
        const firstAspect = spread.reversed ? 'aspect-[4/5] md:aspect-auto md:h-full' : 'aspect-[4/3]';
        const secondAspect = spread.reversed ? 'aspect-[4/3]' : 'aspect-[4/5] md:aspect-auto md:h-full';

        return (
          <div
            key={`${first.photo.path}-${second.photo.path}`}
            className={`grid w-full grid-cols-1 gap-4 sm:gap-6 ${gridCols}`}
          >
            {renderCard(first, firstAspect, 600)}
            {renderCard(second, secondAspect, 600)}
          </div>
        );
      })}
    </div>
  );
}
