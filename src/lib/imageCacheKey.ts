import crypto from 'crypto';
import { IMAGE_CACHE_KEY_VERSION } from './cacheVersions';

// Server-side identity of one generated thumbnail.
//
// The URL already carries `v=<preset>-<source mtime>` (src/lib/imageUrl.ts) so
// the browser and nginx treat a replaced photo as a different resource. The
// server layers did not: they keyed on path + size only. So a replaced photo
// produced a new URL, missed the CDN cache, then HIT the stale local .data /
// .thumbs-v2 entry and re-poisoned the new URL for a year (#128).
//
// Both server layers now follow the same rule the URL already follows, and the
// co-located file name carries the mtime too: a WebDAV thumbnail has no other
// cheap way to prove which version of the source it was made from — one
// PROPFIND per thumbnail read would cost more than regenerating it.

/** `photo` is the gallery path, e.g. `/demo-photos/a.jpg` or `/Photos/2024/a.jpg`. */
export function photoParentDir(photo: string): string {
  const slash = photo.lastIndexOf('/');
  return slash > 0 ? photo.slice(0, slash) : '/';
}

/** File name without its extension — the stem co-located thumbnails are named after. */
export function photoBaseName(photo: string): string {
  const fname = photo.slice(photo.lastIndexOf('/') + 1);
  const dot = fname.lastIndexOf('.');
  return dot > 0 ? fname.slice(0, dot) : fname;
}

/**
 * `null` means the source mtime could not be resolved (storage down, file
 * outside the listing, demo file missing). It must stay deterministic: a
 * separate "unknown" slot keeps the old, cache-friendly behaviour instead of
 * dropping the cache for every image while WebDAV is flaky. The next request
 * with a resolvable mtime writes the fresh entry; the unknown one is orphaned
 * and swept by the batch cleanup (POST /api/images/generate).
 */
function normalizedMtime(mtimeMs: number | null): number {
  return mtimeMs !== null && Number.isFinite(mtimeMs) && mtimeMs > 0 ? Math.trunc(mtimeMs) : 0;
}

/** md5 name of a thumbnail in `.data/` (CACHE_DIR). */
export function imageCacheHash(photo: string, size: string, mtimeMs: number | null): string {
  return crypto
    .createHash('md5')
    .update(`${photo}-${size}-${normalizedMtime(mtimeMs)}-${IMAGE_CACHE_KEY_VERSION}`)
    .digest('hex');
}

/**
 * File name of the co-located copy next to the source, e.g.
 * `photo.m1732820000000.webp`. The `.m<digits>` suffix is what the reader looks
 * for: an old-mtime file is simply never requested again, and the batch
 * cleanup deletes it because only current names are expected.
 */
export function colocatedThumbFileName(
  photo: string,
  mtimeMs: number | null,
  ext: string,
): string {
  const mtime = normalizedMtime(mtimeMs);
  return `${photoBaseName(photo)}${mtime ? `.m${mtime}` : ''}${ext}`;
}
