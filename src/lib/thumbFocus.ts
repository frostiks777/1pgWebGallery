import type { CSSProperties } from 'react';
import type { Photo } from '@/components/gallery/types';

/**
 * Inline `object-position` for a tile whose photo has a computed focus point
 * (#143), or `undefined` to keep #142's single CSS knob.
 *
 * Only the crop origin changes — never a size — so applying a focus point after
 * the first paint cannot shift the layout. Values are clamped server-side to
 * 0.15–0.85; the rounding here just keeps the style string short.
 */
export function thumbFocusStyle(photo: Pick<Photo, 'focus'>): CSSProperties | undefined {
  const focus = photo.focus;
  if (!focus) return undefined;
  const x = Math.round(focus[0] * 1000) / 10;
  const y = Math.round(focus[1] * 1000) / 10;
  return { objectPosition: `${x}% ${y}%` };
}
