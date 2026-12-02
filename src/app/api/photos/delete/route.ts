import { NextRequest, NextResponse } from 'next/server';
import { isAuthRequired, validateAuthCookie } from '@/lib/auth';
import { invalidateListing } from '@/lib/listingCache';
import fs from 'fs';
import path from 'path';
import type { FileStat, WebDAVClient } from 'webdav';
import { DEFAULT_COLOCATED_THUMBS_DIR } from '@/lib/cacheVersions';
import { imageCacheHash, colocatedThumbFileName, photoParentDir } from '@/lib/imageCacheKey';
import { mtimeFromFileStat } from '@/lib/photoListing';

const CACHE_DIR = process.env.CACHE_DIR || path.join(process.cwd(), '.data');
const THUMBS_SUBDIR = process.env.COLOCATED_THUMBS_DIR || DEFAULT_COLOCATED_THUMBS_DIR;
const WEBDAV_COLOCATED_ENABLED = process.env.WEBDAV_COLOCATED_CACHE !== 'false';

let sharp: typeof import('sharp') | null = null;
try {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  sharp = require('sharp');
} catch {}

const ALL_SIZES = ['thumbnail', 'medium', 'full'] as const;
type ImageSize = (typeof ALL_SIZES)[number];

const thumbExt = () => (sharp ? '.webp' : '.jpg');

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

function localCachePath(photo: string, size: ImageSize, mtimeMs: number | null): string {
  return path.join(/*turbopackIgnore: true*/ CACHE_DIR, `${imageCacheHash(photo, size, mtimeMs)}${thumbExt()}`);
}

function davThumbPath(photo: string, size: ImageSize, mtimeMs: number | null): string {
  return `${photoParentDir(photo)}/${THUMBS_SUBDIR}/${size}/${colocatedThumbFileName(photo, mtimeMs, thumbExt())}`;
}

async function deleteOne(photoPath: string): Promise<{ path: string; ok: boolean; error?: string }> {
  const client = dav();
  const errors: string[] = [];

  // Confine WebDAV deletes to PHOTOS_DIR, matching /api/images, /api/video-stream,
  // and /api/focus (#252): without this check a gallery user could pass any path
  // readable by the WebDAV account and delete files outside the gallery root.
  if (client) {
    const photosDir = process.env.PHOTOS_DIR || '/Photos';
    const normalizedPhotosDir = photosDir.endsWith('/') ? photosDir : photosDir + '/';
    if (!photoPath.startsWith(normalizedPhotosDir)) {
      return { path: photoPath, ok: false, error: 'Path outside PHOTOS_DIR' };
    }
  }

  // Resolve the source mtime BEFORE deleting the original: cache entries are
  // keyed by it (#128), and once the file is gone there is nothing left to ask.
  // A failed stat only costs the cache cleanup below, never the delete itself;
  // the batch job's orphan sweep picks up whatever is left behind.
  let mtime: number | null = null;
  if (client) {
    try {
      const stat = await client.stat(photoPath);
      mtime = mtimeFromFileStat(('data' in stat ? stat.data : stat) as FileStat);
    } catch {}
  } else {
    try {
      const publicRoot = path.join(/*turbopackIgnore: true*/ process.cwd(), 'public');
      const segs = photoPath.split('/').filter(s => s.length > 0 && s !== '..' && s !== '.');
      const fp = path.join(publicRoot, ...segs);
      if (fp.startsWith(publicRoot + path.sep)) mtime = fs.statSync(fp).mtimeMs;
    } catch {}
  }

  // 1. Delete original from WebDAV
  if (client) {
    try {
      await client.deleteFile(photoPath);
    } catch (err) {
      errors.push(`original: ${err instanceof Error ? err.message : String(err)}`);
    }
  }

  // 2. Delete local cache thumbnails
  for (const size of ALL_SIZES) {
    try {
      const p = localCachePath(photoPath, size, mtime);
      if (fs.existsSync(/*turbopackIgnore: true*/ p)) fs.unlinkSync(/*turbopackIgnore: true*/ p);
    } catch {}
  }

  // 3. Delete WebDAV .thumbs-v2
  if (client && WEBDAV_COLOCATED_ENABLED) {
    for (const size of ALL_SIZES) {
      try {
        await client.deleteFile(davThumbPath(photoPath, size, mtime));
      } catch {}
    }
  }

  if (errors.length > 0) {
    return { path: photoPath, ok: false, error: errors.join('; ') };
  }
  return { path: photoPath, ok: true };
}

export async function POST(request: NextRequest) {
  if (isAuthRequired() && !validateAuthCookie(request)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let body: { paths?: string[]; dir?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const paths = body?.paths;
  if (!Array.isArray(paths) || paths.length === 0) {
    return NextResponse.json({ error: 'paths must be a non-empty array' }, { status: 400 });
  }

  if (paths.length > 200) {
    return NextResponse.json({ error: 'Too many paths (max 200)' }, { status: 400 });
  }

  const validPaths = paths.filter(
    (p): p is string => typeof p === 'string' && p.length > 0 && p.length <= 1024 && !p.includes('..'),
  );

  let deleted = 0;
  let errored = 0;
  const results: { path: string; ok: boolean; error?: string }[] = [];

  for (const photoPath of validPaths) {
    const result = await deleteOne(photoPath);
    results.push(result);
    if (result.ok) {
      deleted++;
      // The cached listing of the parent folder still contains this photo.
      // Dropping it makes the next open issue a PROPFIND (MISS) instead of
      // showing a deleted file for up to 30s.
      const parent = photoPath.slice(0, photoPath.lastIndexOf('/')) || '/';
      invalidateListing(`webdav:${parent}`);
    } else errored++;
  }

  const timestamp = new Date().toISOString();
  console.info(`[Delete] ${deleted} deleted, ${errored} errors | ${timestamp}`);
  if (errored > 0) {
    const failedPaths = results.filter((r) => !r.ok).map((r) => `${r.path}: ${r.error}`);
    console.warn(`[Delete] Failures:`, failedPaths);
  }

  return NextResponse.json({ success: true, deleted, errors: errored });
}
