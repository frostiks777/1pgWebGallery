import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import type { WebDAVClient } from 'webdav';
import { isAuthRequired, validateAuthCookie } from '@/lib/auth';
import { isVideoFile } from '@/lib/videoExt';
import { findPhotoMtime } from '@/lib/photoListing';
import { readTmpThumb } from '@/lib/localThumbCache';
import { computeFocusFromThumbnail, readFocusEntry, writeFocusPoint } from '@/lib/focus';
import { withSharpSlot, SharpQueueFullError } from '@/lib/sharpQueue';

// Batch crop-focus lookup for the grid (#143).
//
// Deliberately NOT part of GET /api/photos: that route must stay a pure listing
// (JSON cache, hundreds of entries, no image work). Here a caller sends the
// paths it is about to render and gets back only the photos that HAVE a focus
// point; everything else keeps #142's static `--thumb-focus`. Missing entries
// are not an error — that is the normal state for a photo whose thumbnail has
// not been generated yet.

const CACHE_DIR = process.env.CACHE_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), '.data');

/** One folder is ~589 photos on the owner's set; 200 keeps the JSON body small and the loop bounded. */
const MAX_PATHS = 200;

/**
 * Lazy fill is capped because the focus comes from a sharp decode: without a cap
 * a single request from a cold cache would queue hundreds of decodes behind the
 * 1-CPU slot, delaying the thumbnails the user is actually waiting for. The
 * rest is picked up by the next visit (the file cache makes it idempotent).
 */
const MAX_LAZY_PER_REQUEST = 32;

let _dav: WebDAVClient | null = null;
function dav(): WebDAVClient | null {
  if (_dav) return _dav;
  const { WEBDAV_URL: u, WEBDAV_USERNAME: n, WEBDAV_PASSWORD: p } = process.env;
  if (!u || !n || !p) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { createClient } = require('webdav');
    _dav = createClient(u, { username: n, password: p }) as WebDAVClient;
    return _dav;
  } catch { return null; }
}

function safePublicPath(photo: string): string | null {
  const publicRoot = path.join(/*turbopackIgnore: true*/ process.cwd(), 'public');
  const segs = photo.split('/').filter(s => s.length > 0 && s !== '..' && s !== '.');
  const fp = path.join(publicRoot, ...segs);
  if (!fp.startsWith(publicRoot + path.sep)) return null;
  return fp;
}

/** Demo: the file on disk is the source of truth. WebDAV: the shared listing cache answers. */
async function resolveMtime(photo: string, isDemo: boolean): Promise<number | null> {
  if (isDemo) {
    const fp = safePublicPath(photo);
    if (!fp) return null;
    try {
      return fs.statSync(/*turbopackIgnore: true*/ fp).mtimeMs;
    } catch {
      return null;
    }
  }
  const photosDir = process.env.PHOTOS_DIR || '/Photos';
  const normalized = photosDir.endsWith('/') ? photosDir : photosDir + '/';
  if (!photo.startsWith(normalized) && photo !== photosDir) return null;
  return findPhotoMtime(photo, dav());
}

export async function POST(request: NextRequest) {
  try {
    if (isAuthRequired() && !validateAuthCookie(request)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
    }
    const rawPaths = (body as { paths?: unknown } | null)?.paths;
    if (!Array.isArray(rawPaths)) {
      return NextResponse.json({ error: 'Expected { paths: string[] }' }, { status: 400 });
    }
    const paths = rawPaths.filter(
      (p): p is string => typeof p === 'string' && p.length > 0 && p.length <= 1024,
    );
    if (paths.length > MAX_PATHS) {
      return NextResponse.json(
        { error: `Too many paths: ${paths.length} > ${MAX_PATHS}` },
        { status: 400 },
      );
    }

    const points: Record<string, [number, number]> = {};
    let lazyBudget = MAX_LAZY_PER_REQUEST;

    // Sequential on purpose: the lazy decodes go through one global sharp slot,
    // so parallelising here would only add promise churn on a 1-CPU box.
    for (const photo of paths) {
      // A video's "photo" is a generated poster frame, not a composition the
      // owner cropped; the image route already refuses to derive a focus for it
      // at generation time, and the lazy path must agree — otherwise a random
      // face-like patch in a poster silently moves that tile's crop.
      if (isVideoFile(photo)) continue;

      const isDemo = photo.split('/').filter(Boolean)[0] === 'demo-photos';
      const mtimeMs = await resolveMtime(photo, isDemo);
      if (mtimeMs === null) continue;

      const cached = readFocusEntry(CACHE_DIR, photo, mtimeMs);
      if (cached.computed) {
        // Includes the negative entry: a landscape is not re-decoded on every visit.
        if (cached.point) points[photo] = [cached.point.x, cached.point.y];
        continue;
      }

      // Lazy fill from the thumbnail /api/images already wrote locally. No
      // WebDAV read and no original decode: a photo whose thumbnail was never
      // generated simply has no point yet.
      if (lazyBudget <= 0) continue;
      const thumb = readTmpThumb(CACHE_DIR, photo, 'thumbnail', mtimeMs);
      if (!thumb) continue;

      lazyBudget--;
      try {
        const point = await withSharpSlot(() => computeFocusFromThumbnail(thumb));
        // Persist a negative answer too: otherwise every later visit re-decodes
        // this thumbnail just to rediscover that it has no face-like blob.
        writeFocusPoint(CACHE_DIR, photo, mtimeMs, point);
        if (point) points[photo] = [point.x, point.y];
      } catch (err) {
        if (!(err instanceof SharpQueueFullError)) {
          console.warn('[Focus] lazy computation failed:', err);
        }
      }
    }

    return NextResponse.json({ points });
  } catch (err) {
    console.error('[Focus] unhandled:', err);
    return NextResponse.json({ error: 'Focus lookup failed' }, { status: 500 });
  }
}
