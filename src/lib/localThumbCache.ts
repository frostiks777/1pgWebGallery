import fs from 'fs';
import path from 'path';
import { imageCacheHash } from './imageCacheKey';
import { thumbExt, type ImageSize } from './imageOptimize';

// The local `.data/` thumbnail layer, shared by /api/images (which writes it)
// and /api/focus (which reads an existing thumbnail to derive a crop focus
// without touching WebDAV). Keeping the naming in one place matters: the md5
// name embeds the source mtime (#128), so a reader that recomputed it slightly
// differently would silently miss every thumbnail and never find a focus.

/** Entries older than this are dropped: the browser URL carries the mtime, so a stale file is never requested. */
const TMP_CACHE_TTL_MS = 30 * 86400_000;

export function tmpThumbPath(
  cacheDir: string,
  photo: string,
  size: ImageSize,
  mtimeMs: number | null,
): string {
  return path.join(cacheDir, `${imageCacheHash(photo, size, mtimeMs)}${thumbExt()}`);
}

export function readTmpThumb(
  cacheDir: string,
  photo: string,
  size: ImageSize,
  mtimeMs: number | null,
): Buffer | null {
  try {
    const p = tmpThumbPath(cacheDir, photo, size, mtimeMs);
    if (!fs.existsSync(p)) return null;
    if (Date.now() - fs.statSync(p).mtimeMs > TMP_CACHE_TTL_MS) {
      try { fs.unlinkSync(p); } catch {}
      return null;
    }
    return fs.readFileSync(p);
  } catch {
    return null;
  }
}

export function writeTmpThumb(
  cacheDir: string,
  photo: string,
  size: ImageSize,
  mtimeMs: number | null,
  buf: Buffer,
): void {
  try {
    if (!fs.existsSync(cacheDir)) fs.mkdirSync(cacheDir, { recursive: true });
    fs.writeFileSync(tmpThumbPath(cacheDir, photo, size, mtimeMs), buf);
  } catch {}
}
