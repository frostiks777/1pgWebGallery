import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { sharpInstance } from './imageOptimize';

// Per-photo crop focus for the thumbnail grid (#143).
//
// #142 shifts EVERY grid crop upward by one CSS knob (`--thumb-focus: 25%`),
// which fixes the common case but is blind to content: a subject below center
// is still cut. This module derives a 2-D focus point per photo on a 64×64
// sample and stores it as derived cache — `.data/focus/`, keyed by path+mtime
// like the thumbnails (#128), NOT in `.data/dir-meta/` (that is owner state and
// its format is not ours to grow).
//
// The heuristic is intentionally conservative: a wrong focus point moves a
// crop the owner never asked to change, so "no point" (client keeps #142's
// single knob) is always preferable to a confident-looking wrong one.

/**
 * Bump when the heuristic or its thresholds change: the version is part of the
 * cache key, so points from an older algorithm are ignored instead of silently
 * surviving a re-tune (same reasoning as IMAGE_CACHE_KEY_VERSION, #128).
 */
const FOCUS_KEY_VERSION = 1;

const SAMPLE_SIZE = 64;

/** Conservative clamp: never reframe further than this from the frame edges. */
export const FOCUS_MIN = 0.15;
export const FOCUS_MAX = 0.85;

/**
 * #142's static upward shift; a computed point this close adds nothing.
 * Keep in sync with `--thumb-focus` in `src/app/globals.css`: if the CSS knob
 * moves, a point this close to the old value changes nothing visually and
 * should not be cached as a per-photo override.
 */
const DEFAULT_FOCUS_Y = 0.25;

export interface FocusPoint {
  x: number;
  y: number;
}

// Face-likeness filter for one connected skin-coloured blob, measured on the
// 64×64 sample. Deliberately tight: warm scenery (sunset sky, sand, autumn
// leaves, hot-air balloons) passes a plain RGB skin-tone test, and the eight
// bundled demo landscapes were used as the negative set — with these thresholds
// they all yield no focus point. A real face in a sports photo is ~1–10 % of
// the frame and fills its bounding box; a warm sky band is either huge or wraps
// the edges.
const MIN_COMPONENT_SHARE = 0.012;
const MAX_COMPONENT_SHARE = 0.25;
const MIN_BBOX_FILL = 0.5;
const MIN_ASPECT = 0.6;
const MAX_ASPECT = 1.8;
/** Faces may touch one edge; a scenery band touches several. */
const MAX_BORDER_TOUCHES = 6;
/** px at 64×64 — below this it is compression noise, not a face. */
const MIN_BBOX_SIDE = 4;

interface SkinBlob {
  count: number;
  sumX: number;
  sumY: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  borderTouches: number;
}

function isSkinTone(r: number, g: number, b: number): boolean {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  return (
    r > 95 && g > 40 && b > 20 &&
    max - min > 15 &&
    Math.abs(r - g) > 15 &&
    r > g && r > b
  );
}

/** 4-neighbour connected components of the skin mask. */
function findSkinBlobs(mask: Uint8Array, width: number, height: number): SkinBlob[] {
  const seen = new Uint8Array(mask.length);
  const blobs: SkinBlob[] = [];
  const stack: number[] = [];

  for (let start = 0; start < mask.length; start++) {
    if (!mask[start] || seen[start]) continue;
    const blob: SkinBlob = {
      count: 0, sumX: 0, sumY: 0,
      minX: width, maxX: 0, minY: height, maxY: 0,
      borderTouches: 0,
    };
    stack.length = 0;
    stack.push(start);
    seen[start] = 1;

    for (let head = 0; head < stack.length; head++) {
      const p = stack[head];
      const x = p % width;
      const y = (p / width) | 0;
      blob.count++;
      blob.sumX += x;
      blob.sumY += y;
      if (x < blob.minX) blob.minX = x;
      if (x > blob.maxX) blob.maxX = x;
      if (y < blob.minY) blob.minY = y;
      if (y > blob.maxY) blob.maxY = y;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) blob.borderTouches++;

      if (x > 0) pushIfSkin(p - 1);
      if (x < width - 1) pushIfSkin(p + 1);
      if (y > 0) pushIfSkin(p - width);
      if (y < height - 1) pushIfSkin(p + width);
    }
    blobs.push(blob);

    function pushIfSkin(index: number) {
      if (mask[index] && !seen[index]) {
        seen[index] = 1;
        stack.push(index);
      }
    }
  }

  return blobs;
}

function clampAxis(value: number): number {
  return Math.min(FOCUS_MAX, Math.max(FOCUS_MIN, value));
}

/** Face-like = compact blob that is neither noise nor a scenery-wide band. */
function isFaceLike(blob: SkinBlob, width: number, height: number): boolean {
  const share = blob.count / (width * height);
  if (share < MIN_COMPONENT_SHARE || share > MAX_COMPONENT_SHARE) return false;

  const boxWidth = blob.maxX - blob.minX + 1;
  const boxHeight = blob.maxY - blob.minY + 1;
  if (boxWidth < MIN_BBOX_SIDE || boxHeight < MIN_BBOX_SIDE) return false;

  const fill = blob.count / (boxWidth * boxHeight);
  if (fill < MIN_BBOX_FILL) return false;

  const aspect = boxWidth / boxHeight;
  if (aspect < MIN_ASPECT || aspect > MAX_ASPECT) return false;

  return blob.borderTouches <= MAX_BORDER_TOUCHES;
}

/**
 * Focus point from an already-sampled 64×64 RGB buffer, or null when the frame
 * contains no face-like skin blob. Exported separately from the sharp call so
 * the decision stays readable and testable with synthetic samples.
 */
export function focusFromSample(
  data: Buffer,
  width: number,
  height: number,
  channels: number,
): FocusPoint | null {
  const mask = new Uint8Array(width * height);
  for (let i = 0; i < mask.length; i++) {
    const offset = i * channels;
    if (isSkinTone(data[offset], data[offset + 1], data[offset + 2])) mask[i] = 1;
  }

  let best: SkinBlob | null = null;
  for (const blob of findSkinBlobs(mask, width, height)) {
    if (!isFaceLike(blob, width, height)) continue;
    if (!best || blob.count > best.count) best = blob;
  }
  if (!best) return null;

  const x = clampAxis(best.sumX / best.count / (width - 1));
  const y = clampAxis(best.sumY / best.count / (height - 1));

  // Close to what #142 already does? Then keep one knob for all photos instead
  // of introducing a per-photo nudge nobody can see.
  if (Math.abs(x - 0.5) < 0.02 && Math.abs(y - DEFAULT_FOCUS_Y) < 0.05) return null;

  return { x, y };
}

/**
 * Decodes an already-generated thumbnail (not the original — that would cost a
 * second full-resolution decode per image) and derives its focus point.
 */
export async function computeFocusFromThumbnail(thumbBytes: Buffer): Promise<FocusPoint | null> {
  const sharp = sharpInstance();
  if (!sharp) return null;
  try {
    const { data, info } = await sharp(thumbBytes)
      .resize(SAMPLE_SIZE, SAMPLE_SIZE, { fit: 'fill' })
      .removeAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });
    return focusFromSample(data, info.width, info.height, info.channels);
  } catch {
    return null;
  }
}

function mtimeKey(mtimeMs: number | null): number {
  return mtimeMs !== null && Number.isFinite(mtimeMs) && mtimeMs > 0 ? Math.trunc(mtimeMs) : 0;
}

/** `.data/focus/<md5(path, mtime, algo version)>.json` — derived cache, safe to delete. */
export function focusCachePath(cacheDir: string, photo: string, mtimeMs: number | null): string {
  const hash = crypto
    .createHash('md5')
    .update(`${photo}-${mtimeKey(mtimeMs)}-${FOCUS_KEY_VERSION}`)
    .digest('hex');
  return path.join(cacheDir, 'focus', `${hash}.json`);
}

export interface FocusEntry {
  /** True once the heuristic has run for this (path, mtime) — point may still be null. */
  computed: boolean;
  point: FocusPoint | null;
}

/**
 * Reads the cache entry. `computed: false` means "never looked at" and lets the
 * caller do the one-off decode; a stored `null` point is a real answer and must
 * NOT be recomputed — most photos in a landscape folder have no focus at all,
 * and without the negative entry every folder visit would re-decode all of them
 * on the 1-CPU prod box.
 */
export function readFocusEntry(
  cacheDir: string,
  photo: string,
  mtimeMs: number | null,
): FocusEntry {
  try {
    const raw = JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ focusCachePath(cacheDir, photo, mtimeMs), 'utf8'),
    ) as { x?: unknown; y?: unknown };
    if (
      typeof raw.x === 'number' && Number.isFinite(raw.x) &&
      typeof raw.y === 'number' && Number.isFinite(raw.y)
    ) {
      return { computed: true, point: { x: clampAxis(raw.x), y: clampAxis(raw.y) } };
    }
    // JSON null (or a shape we do not understand): treated as "no point".
    return { computed: true, point: null };
  } catch {
    return { computed: false, point: null };
  }
}

/** Stores a point, or an explicit no-point marker when the heuristic found none. */
export function writeFocusPoint(
  cacheDir: string,
  photo: string,
  mtimeMs: number | null,
  point: FocusPoint | null,
): void {
  try {
    const target = focusCachePath(cacheDir, photo, mtimeMs);
    fs.mkdirSync(/*turbopackIgnore: true*/ path.dirname(target), { recursive: true });
    fs.writeFileSync(
      /*turbopackIgnore: true*/ target,
      JSON.stringify({
        path: photo,
        mtimeMs: mtimeKey(mtimeMs),
        x: point ? Number(point.x.toFixed(4)) : null,
        y: point ? Number(point.y.toFixed(4)) : null,
      }),
    );
  } catch {
    // Derived cache only: a failed write must never fail the image request.
  }
}
