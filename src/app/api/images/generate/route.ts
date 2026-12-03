import { NextRequest, NextResponse } from 'next/server';
import path from 'path';
import fs from 'fs';
import fsp from 'fs/promises';
import os from 'os';
import { pipeline } from 'stream/promises';
import type { Readable } from 'stream';
import type { WebDAVClient, FileStat } from 'webdav';
import { getWebDAVClient } from '@/lib/webdav';
import { isAuthRequired, validateAuthCookie } from '@/lib/auth';
import { isVideoFile, stemOf } from '@/lib/videoExt';
import { isImageFile } from '@/lib/imageExt';
import {
  hasFfmpeg,
  withFfmpegSlot,
  extractVideoPosterFromFile,
  extractVideoPosterBuffer,
  extractVideoPosterViaRange,
} from '@/lib/ffmpeg';
import { VIDEO_POSTER_WIDTH } from '@/lib/imagePresets';
import { DEFAULT_COLOCATED_THUMBS_DIR } from '@/lib/cacheVersions';
import { imageCacheHash, colocatedThumbFileName, photoParentDir } from '@/lib/imageCacheKey';
import { mtimeFromFileStat } from '@/lib/photoListing';
import { IMAGE_PRESETS, optimizeImage, thumbExt, isSharpAvailable, type ImageSize } from '@/lib/imageOptimize';
import { withSharpSlot, SharpQueueFullError } from '@/lib/sharpQueue';

// ─────────────────────────────────────────────────────────────────────────────
// Shared state — lives for the lifetime of the server process
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Streams a WebDAV video to a scratch file, extracts one poster frame from it,
 * and deletes the file — all inside the single global ffmpeg slot.
 *
 * The alternative (`getFileContents(..., { format: 'binary' })` → Buffer) pulls
 * 96–134 MB per video into the heap. This job walks the WHOLE gallery, so that
 * was the single easiest way to exhaust the 823 MB prod box (MEMORY.md,
 * 2026-10-16). At most one source video exists on disk at a time.
 */
async function videoPosterViaFile(
  client: WebDAVClient,
  photoPath: string,
  width?: number,
): Promise<Buffer> {
  const p = photoPath.startsWith('/') ? photoPath : '/' + photoPath;
  let totalSize: number | null = null;
  try {
    const stat = await withTimeout(client.stat(p), 10_000, `stat ${p}`);
    const s = 'data' in stat ? stat.data : stat;
    if (typeof s.size === 'number' && s.size > 0) totalSize = s.size;
  } catch { /* fall back to full download */ }

  return await withFfmpegSlot(async () => {
    if (totalSize !== null) {
      try {
        const res = await extractVideoPosterViaRange(
          {
            totalSize,
            openRange: (start, end, signal) =>
              client.createReadStream(p, { range: { start, end }, signal }) as unknown as Readable,
          },
          { width },
        );
        return res.poster;
      } catch (rangeErr) {
        console.warn(
          `[Generate] range poster failed for ${p}, falling back to full download:`,
          rangeErr instanceof Error ? rangeErr.message : String(rangeErr),
        );
      }
    }

    const workDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'vgen-'));
    const videoPath = path.join(workDir, 'src.mp4');
    try {
      const src = client.createReadStream(p) as unknown as Readable;
      try {
        await withTimeout(
          pipeline(src, fs.createWriteStream(videoPath)),
          VIDEO_DOWNLOAD_TIMEOUT_MS,
          `download ${p}`,
        );
      } catch (err) {
        src.destroy();
        throw err;
      }
      return await extractVideoPosterFromFile(videoPath, { width });
    } finally {
      // Awaited and logged, like the route that serves posters: a fire-and-forget
      // `rm` can lose the race with the still-open write stream and leave a
      // partial video in /tmp for good (issue #100).
      try {
        await fsp.rm(workDir, { recursive: true, force: true });
      } catch (cleanupErr) {
        console.warn('[Generate] failed to remove temp dir', workDir, cleanupErr);
      }
    }
  });
}

interface GenerateStatus {
  running: boolean;
  sizes: ImageSize[];
  total: number;
  done: number;
  skipped: number;
  errors: number;
  cleaned: number;
  lastPhoto: string;
  startedAt: number | null;
  finishedAt: number | null;
}

const status: GenerateStatus = {
  running: false,
  sizes: [],
  total: 0,
  done: 0,
  skipped: 0,
  errors: 0,
  cleaned: 0,
  lastPhoto: '',
  startedAt: null,
  finishedAt: null,
};

// ─────────────────────────────────────────────────────────────────────────────
// Re-use shared infra from src/lib (sharp, presets, cache versions)
// ─────────────────────────────────────────────────────────────────────────────

const CACHE_DIR     = process.env.CACHE_DIR || path.join(/*turbopackIgnore: true*/ process.cwd(), '.data');
const THUMBS_SUBDIR = process.env.COLOCATED_THUMBS_DIR || DEFAULT_COLOCATED_THUMBS_DIR;
const WEBDAV_COLOCATED_ENABLED = process.env.WEBDAV_COLOCATED_CACHE !== 'false';
const VIDEO_DOWNLOAD_TIMEOUT_MS = Number(process.env.VIDEO_DOWNLOAD_TIMEOUT_MS || 120_000);

const ALL_SIZES: ImageSize[] = ['thumbnail', 'medium', 'full'];


function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout ${ms}ms: ${label}`)), ms);
    promise.then(v => { clearTimeout(t); resolve(v); }, e => { clearTimeout(t); reject(e); });
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Thumbnail cache identity — must match /api/images (issue #128)
// ─────────────────────────────────────────────────────────────────────────────

/** One source file plus the mtime its cache entries are keyed by. */
interface PhotoTask {
  path: string;
  mtime: number | null;
}

function tmpCachePath(photo: string, size: ImageSize, mtimeMs: number | null): string {
  return path.join(CACHE_DIR, `${imageCacheHash(photo, size, mtimeMs)}${thumbExt()}`);
}

function tmpCacheExists(photo: string, size: ImageSize, mtimeMs: number | null): boolean {
  return fs.existsSync(tmpCachePath(photo, size, mtimeMs));
}

function writeTmpCache(photo: string, size: ImageSize, mtimeMs: number | null, buf: Buffer): void {
  try {
    if (!fs.existsSync(CACHE_DIR)) fs.mkdirSync(CACHE_DIR, { recursive: true });
    fs.writeFileSync(tmpCachePath(photo, size, mtimeMs), buf);
  } catch {}
}

function davThumbPaths(photo: string, size: ImageSize, mtimeMs: number | null) {
  const dir = `${photoParentDir(photo)}/${THUMBS_SUBDIR}/${size}`;
  return { dir, file: `${dir}/${colocatedThumbFileName(photo, mtimeMs, thumbExt())}` };
}

async function davThumbExists(
  client: WebDAVClient,
  photo: string,
  size: ImageSize,
  mtimeMs: number | null,
): Promise<boolean> {
  try {
    const { file } = davThumbPaths(photo, size, mtimeMs);
    return await withTimeout(client.exists(file), 5_000, `exists ${file}`);
  } catch { return false; }
}

const verifiedDirs = new Set<string>();

async function writeDavThumb(
  client: WebDAVClient,
  photo: string,
  size: ImageSize,
  mtimeMs: number | null,
  buf: Buffer,
): Promise<void> {
  const { dir, file } = davThumbPaths(photo, size, mtimeMs);
  const segs = dir.split('/').filter(Boolean);
  let cur = '';
  for (const seg of segs) {
    cur += '/' + seg;
    if (verifiedDirs.has(cur)) continue;
    try {
      if (!await withTimeout(client.exists(cur), 5_000, `exists ${cur}`)) {
        await withTimeout(client.createDirectory(cur), 5_000, `mkdir ${cur}`);
      }
      verifiedDirs.add(cur);
    } catch {}
  }
  await withTimeout(
    client.putFileContents(file, Buffer.from(buf), { overwrite: true }),
    30_000, `put ${file}`,
  );
}

// ─────────────────────────────────────────────────────────────────────────────
// Background generation job
// ─────────────────────────────────────────────────────────────────────────────

async function runGeneration(scopePath?: string, sizes: ImageSize[] = ALL_SIZES) {
  if (status.running) return;

  status.running    = true;
  status.sizes      = sizes;
  status.done       = 0;
  status.skipped    = 0;
  status.errors     = 0;
  status.cleaned    = 0;
  status.lastPhoto  = '';
  status.startedAt  = Date.now();
  status.finishedAt = null;

  try {
    const client: WebDAVClient | null = (() => {
      try { return getWebDAVClient(); } catch { return null; }
    })();
    const photosDir = process.env.PHOTOS_DIR || '/Photos';
    const thumbsDirName = process.env.COLOCATED_THUMBS_DIR || DEFAULT_COLOCATED_THUMBS_DIR;

    // Scope walk to sub-directory; scopePath is already validated by POST handler
    const startDir = scopePath
      ? `${photosDir}/${scopePath}`.replace(/\/+/g, '/')
      : photosDir;

    // Collect all photo paths by walking subdirectories with Depth:1 requests
    // (Depth:infinity / { deep: true } is rejected by many WebDAV providers).
    // Each task carries the mtime its cache entries must be keyed by (#128);
    // the listing already returned it, so this costs no extra PROPFIND.
    let photoPaths: PhotoTask[] = [];
    const visitedDirs: string[] = [];

    if (client) {
      const walkDir = async (dir: string): Promise<void> => {
        visitedDirs.push(dir);
        let entries: FileStat[];
        try {
          entries = await withTimeout(
            client.getDirectoryContents(dir) as Promise<FileStat[]>,
            30_000, `list ${dir}`,
          );
        } catch (err) {
          console.warn(`[Generate] Cannot list ${dir}:`, err instanceof Error ? err.message : err);
          return;
        }
        const imagesHere: string[] = []; // basenames, for orphan-video stem matching below
        const videosHere: FileStat[] = []; // entries, to keep their mtime
        for (const entry of entries) {
          if (entry.type === 'directory') {
            if (entry.basename.startsWith('.')) continue; // skip .thumbs-v2 and other hidden dirs
            await walkDir(entry.filename);
          } else if (
            isImageFile(entry.basename) &&
            !entry.filename.split('/').includes(thumbsDirName)
          ) {
            photoPaths.push({ path: entry.filename, mtime: mtimeFromFileStat(entry) });
            imagesHere.push(entry.basename);
          } else if (isVideoFile(entry.basename)) {
            videosHere.push(entry);
          }
        }
        // Videos with no companion photo (see src/lib/webdav.ts) are listed
        // in the gallery in their own right — pre-generate their poster
        // thumbnail here too, same as any other photo path.
        const imageStemsHere = new Set(imagesHere.map(stemOf));
        for (const v of videosHere) {
          if (!imageStemsHere.has(stemOf(v.basename))) {
            photoPaths.push({ path: v.filename, mtime: mtimeFromFileStat(v) });
          }
        }
      };
      await walkDir(startDir);
    } else {
      const demoBase = path.join(/*turbopackIgnore: true*/ process.cwd(), 'public', 'demo-photos');
      const demoDir = scopePath ? path.join(demoBase, scopePath) : demoBase;
      const demoPrefix = scopePath ? `/demo-photos/${scopePath}` : '/demo-photos';
      if (fs.existsSync(demoDir)) {
        const allFiles = fs.readdirSync(demoDir);
        const imageStemsHere = new Set(
          allFiles.filter(f => isImageFile(f)).map(stemOf),
        );
        photoPaths = allFiles
          .filter(f => isImageFile(f) ||
            (isVideoFile(f) && !imageStemsHere.has(stemOf(f))))
          .map(f => {
            let mtime: number | null = null;
            try {
              mtime = fs.statSync(path.join(/*turbopackIgnore: true*/ demoDir, f)).mtimeMs;
            } catch {}
            return { path: `${demoPrefix}/${f}`, mtime };
          });
      }
    }

    status.total = photoPaths.length * sizes.length;
    console.info(`[Generate] Starting: ${photoPaths.length} photos × ${sizes.length} sizes = ${status.total} tasks`);

    // Checked once up front (not per-file) — orphan-video poster paths in
    // photoPaths are simply skipped below if ffmpeg isn't installed.
    const ffmpegOK = await hasFfmpeg();

    // Process per-file across all requested sizes so each video (and photo) is
    // downloaded and ffmpeg-decoded at most once per run instead of 3x (#239).
    for (const task of photoPaths) {
      const photoPath = task.path;
      const mtime = task.mtime;
      const missingSizes: ImageSize[] = [];

      for (const size of sizes) {
        try {
          if (tmpCacheExists(photoPath, size, mtime)) {
            if (client && WEBDAV_COLOCATED_ENABLED) {
              const davExists = await davThumbExists(client, photoPath, size, mtime);
              if (davExists) {
                status.skipped++;
                status.done++;
                continue;
              }
              const cached = fs.readFileSync(tmpCachePath(photoPath, size, mtime));
              await writeDavThumb(client, photoPath, size, mtime, cached);
              status.done++;
              status.lastPhoto = `${path.basename(photoPath)} [${size}] → DAV`;
              continue;
            }
            status.skipped++;
            status.done++;
            continue;
          }

          if (client && WEBDAV_COLOCATED_ENABLED) {
            const davExists = await davThumbExists(client, photoPath, size, mtime);
            if (davExists) {
              status.skipped++;
              status.done++;
              continue;
            }
          }

          missingSizes.push(size);
        } catch (err) {
          status.errors++;
          status.done++;
          console.error(`[Generate] FAILED ${photoPath} [${size}]:`,
            err instanceof Error ? err.message : String(err));
        }
      }

      if (missingSizes.length === 0) continue;

      if (isVideoFile(photoPath) && !ffmpegOK) {
        console.warn(`[Generate] Skipping video poster (ffmpeg unavailable): ${photoPath}`);
        status.skipped += missingSizes.length;
        status.done += missingSizes.length;
        continue;
      }

      let original: Buffer;
      try {
        status.lastPhoto = `${path.basename(photoPath)} [${missingSizes[0]}]`;
        if (client && isVideoFile(photoPath)) {
          original = await videoPosterViaFile(client, photoPath, VIDEO_POSTER_WIDTH);
        } else if (client) {
          const p = photoPath.startsWith('/') ? photoPath : '/' + photoPath;
          const ab = await withTimeout(
            client.getFileContents(p, { format: 'binary' }) as Promise<ArrayBuffer>,
            60_000, `fetch ${p}`,
          );
          original = Buffer.from(ab);
        } else {
          const publicRoot = path.join(/*turbopackIgnore: true*/ process.cwd(), 'public');
          const segs = photoPath.split('/').filter(s => s.length > 0 && s !== '..' && s !== '.');
          const fp = path.join(publicRoot, ...segs);
          if (!fp.startsWith(publicRoot + path.sep)) throw new Error('Invalid path');
          original = fs.readFileSync(fp);
        }

        // Demo mode (no WebDAV): small local files, the Buffer path is fine.
        if (!client && isVideoFile(photoPath)) {
          // The slot is taken here, not inside the helper — one path for both
          // modes, so a demo batch can't run ffmpeg in parallel with a poster
          // request (#99).
          original = await withFfmpegSlot(() =>
            extractVideoPosterBuffer(original, { width: VIDEO_POSTER_WIDTH }),
          );
        }
      } catch (err) {
        status.errors += missingSizes.length;
        status.done += missingSizes.length;
        console.error(`[Generate] FAILED ${photoPath} [${missingSizes.join(',')}]:`,
          err instanceof Error ? err.message : String(err));
        continue;
      }

      for (const size of missingSizes) {
        try {
          status.lastPhoto = `${path.basename(photoPath)} [${size}]`;
          // Same shared queue as the on-demand route: the batch takes one of the
          // two slots, leaving one for gallery traffic. It stays sequential, so
          // it never holds more than one original in memory here.
          const result = await withSharpSlot(() => optimizeImage(original, size, { log: false }));

          writeTmpCache(photoPath, size, mtime, result);

          if (client && WEBDAV_COLOCATED_ENABLED) {
            await writeDavThumb(client, photoPath, size, mtime, result);
          }

          status.done++;
          console.info(`[Generate] ${status.done}/${status.total}: ${path.basename(photoPath)} [${size}]`);
        } catch (err) {
          if (err instanceof SharpQueueFullError) {
            // A full queue is a transient "come back later", not a broken photo:
            // keep the run moving and let a rerun fill the gaps once the gallery
            // is idle. Counting it as an error keeps `errors` honest.
            status.errors++;
            status.done++;
            console.warn(`[Generate] sharp queue full, skipped ${photoPath} [${size}]`);
            continue;
          }
          status.errors++;
          status.done++;
          console.error(`[Generate] FAILED ${photoPath} [${size}]:`,
            err instanceof Error ? err.message : String(err));
        }
      }
    }

    // ── Cleanup orphaned thumbnails ──────────────────────────────────────────
    //
    // Orphans include entries for older mtimestamps: a replaced photo keeps its
    // path, so the previous generation's local file and co-located thumbnail are
    // no longer requested by anyone and only current names are expected here
    // (#128). The local sweep is also what eventually removes the "mtime
    // unknown" slots written while storage was unreachable.

    // Local disk cache: only for full (non-scoped) generation
    if (!scopePath && photoPaths.length > 0) {
      try {
        const expectedFiles = new Set<string>();
        for (const task of photoPaths) {
          for (const sz of ALL_SIZES) {
            expectedFiles.add(`${imageCacheHash(task.path, sz, task.mtime)}${thumbExt()}`);
          }
        }
        const cacheEntries = fs.readdirSync(CACHE_DIR, { withFileTypes: true });
        for (const entry of cacheEntries) {
          if (!entry.isFile()) continue;
          if (expectedFiles.has(entry.name)) continue;
          // Only clean thumbnail/preview files (.webp / .jpg), skip metadata
          const ext = path.extname(entry.name).toLowerCase();
          if (ext !== '.webp' && ext !== '.jpg' && ext !== '.jpeg') continue;
          try {
            fs.unlinkSync(path.join(CACHE_DIR, entry.name));
            status.cleaned++;
          } catch {}
        }
        if (status.cleaned > 0) {
          console.info(`[Generate] Local cache cleanup: removed ${status.cleaned} orphaned files`);
        }
      } catch (err) {
        console.warn('[Generate] Local cache cleanup failed:', err instanceof Error ? err.message : err);
      }
    }

    // WebDAV .thumbs-v2 cleanup: remove thumbs for photos that no longer exist,
    // and old-mtime copies of files that were replaced in place.
    if (client && WEBDAV_COLOCATED_ENABLED && visitedDirs.length > 0) {
      const expectedNames = new Map<string, Set<string>>();
      for (const task of photoPaths) {
        const dir = photoParentDir(task.path);
        if (!expectedNames.has(dir)) expectedNames.set(dir, new Set());
        expectedNames.get(dir)!.add(colocatedThumbFileName(task.path, task.mtime, thumbExt()));
      }

      for (const dir of visitedDirs) {
        const validNames = expectedNames.get(dir) ?? new Set<string>();
        for (const size of ALL_SIZES) {
          const thumbDir = `${dir}/${thumbsDirName}/${size}`;
          let thumbEntries: FileStat[];
          try {
            thumbEntries = await withTimeout(
              client.getDirectoryContents(thumbDir) as Promise<FileStat[]>,
              15_000, `list ${thumbDir}`,
            );
          } catch {
            continue;
          }
          for (const te of thumbEntries) {
            if (te.type !== 'file') continue;
            if (validNames.has(te.basename)) continue;
            try {
              await client.deleteFile(te.filename);
              status.cleaned++;
            } catch {}
          }
        }
      }

      if (status.cleaned > 0) {
        console.info(`[Generate] Total cleanup: removed ${status.cleaned} orphaned thumbnails`);
      }
    }

    status.finishedAt = Date.now();
    const elapsed = ((status.finishedAt - status.startedAt!) / 1000).toFixed(1);
    console.info(`[Generate] Done in ${elapsed}s: ${status.done} total, ${status.skipped} skipped, ${status.errors} errors, ${status.cleaned} cleaned`);
  } catch (err) {
    console.error('[Generate] Job failed:', err);
    status.finishedAt = Date.now();
  } finally {
    status.running = false;
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// GET  — returns current generation status
// POST — starts generation in background
// ─────────────────────────────────────────────────────────────────────────────

export async function GET(request: NextRequest) {
  // Batch status exposes lastPhoto (a content name) and progress; it is owner
  // telemetry, not a public listing. 401 is consistent with POST (#116, #151).
  if (isAuthRequired() && !validateAuthCookie(request)) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } },
    );
  }
  return NextResponse.json({
    ...status,
    sharpAvailable: isSharpAvailable(),
    progress: status.total > 0 ? Math.round((status.done / status.total) * 100) : 0,
  });
}

export async function POST(request: NextRequest) {
  // The batch job is heavy (sharp/ffmpeg, WebDAV walks) and used to be reachable
  // by anyone who knew the URL (#92). Check the gallery cookie before touching
  // `status` or parsing the body.
  if (isAuthRequired() && !validateAuthCookie(request)) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } },
    );
  }

  if (status.running) {
    return NextResponse.json({
      message: 'Generation already in progress',
      ...status,
      progress: status.total > 0 ? Math.round((status.done / status.total) * 100) : 0,
    });
  }

  const body = await request.json().catch(() => ({})) as { path?: string; size?: string };
  const rawScopePath = body?.path || undefined;
  // `size` exists for the A0.6 ops migration: after a preset bump only the
  // thumbnail cache is stale, and a full pass would re-encode medium/full for
  // no changed bytes (3x the time and disk). The UI button sends no body and
  // still gets all sizes; `status.sizes` reports what a running job is doing.
  const rawSize = body?.size ?? request.nextUrl.searchParams.get('size') ?? undefined;

  // Validate scopePath: must be a relative path with no traversal sequences
  let scopePath: string | undefined;
  if (rawScopePath !== undefined) {
    if (
      typeof rawScopePath !== 'string' ||
      rawScopePath.includes('..') ||
      path.isAbsolute(rawScopePath) ||
      rawScopePath.length > 1024
    ) {
      return NextResponse.json({ error: 'Invalid scope path' }, { status: 400 });
    }
    scopePath = rawScopePath;
  }

  let sizes: ImageSize[] = ALL_SIZES;
  if (rawSize !== undefined) {
    if (typeof rawSize !== 'string' || !ALL_SIZES.includes(rawSize as ImageSize)) {
      return NextResponse.json({ error: 'Invalid size' }, { status: 400 });
    }
    sizes = [rawSize as ImageSize];
  }

  // Fire-and-forget: start the job but respond immediately
  runGeneration(scopePath, sizes).catch(err => console.error('[Generate] Unhandled:', err));

  return NextResponse.json({
    message: scopePath ? `Generation started for: ${scopePath}` : 'Generation started',
    sizes,
    running: status.running,
    startedAt: status.startedAt,
  });
}
