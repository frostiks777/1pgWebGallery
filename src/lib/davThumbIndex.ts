import type { FileStat, ResponseDataDetailed } from 'webdav';

// Bounded co-located `.thumbs-v2` lookup and read concurrency (#224, part of #223).
//
// Before this module, every local `.data/` cache miss in GET /api/images fired
// an unthrottled WebDAV `GET /.thumbs-v2/<size>/<file>` with a 10 s timeout
// BEFORE entering `sharpQueue`. Opening a 590-photo album launched hundreds of
// blind GETs at once, saturating WebDAV so requests sat for 10.0 s timing out
// in `readDavThumb` before immediately hitting `503 Image processing queue is
// full`.
//
// Two mechanisms prevent that cascade:
// 1. One coalesced `PROPFIND` per `.thumbs-v2/<size>` directory (30 s TTL, 404
//    cached as an empty set) turns hundreds of blind GETs for missing files
//    into 0 ms in-memory misses.
// 2. Real reads for existing co-located files share a bounded semaphore so the
//    10 s read timeout only ticks while a request actually holds a read slot.

export const DAV_READ_MAX_ACTIVE = 6;
export const DAV_READ_MAX_WAITING = 40;

const DEFAULT_TTL_MS = 30_000;
const ERROR_BACKOFF_MS = 5_000;
const DEFAULT_LIST_TIMEOUT_MS = 10_000;
const MAX_INDEX_DIRS = 200;

export type DavThumbLookup = 'hit' | 'miss' | 'error';

export class DavReadQueueFullError extends Error {
  constructor() {
    super('WebDAV thumbnail read queue is full');
    this.name = 'DavReadQueueFullError';
  }
}

let activeReads = 0;
const readWaiters: Array<() => void> = [];

/**
 * Bounds concurrent WebDAV thumbnail downloads so a burst of cache misses
 * cannot saturate upstream sockets or self-timeout while queued.
 */
export async function withDavReadSlot<T>(job: () => Promise<T>): Promise<T> {
  if (activeReads < DAV_READ_MAX_ACTIVE) {
    activeReads += 1;
  } else if (readWaiters.length < DAV_READ_MAX_WAITING) {
    await new Promise<void>((resolve) => readWaiters.push(resolve));
  } else {
    throw new DavReadQueueFullError();
  }

  try {
    return await job();
  } finally {
    const next = readWaiters.shift();
    if (next) next();
    else activeReads -= 1;
  }
}

interface IndexEntry {
  files: Set<string>;
  expiresAt: number;
  isError: boolean;
}

const dirIndex = new Map<string, IndexEntry>();
const inflightList = new Map<string, Promise<IndexEntry>>();

function rememberDir(dir: string, entry: IndexEntry): void {
  dirIndex.set(dir, entry);
  if (dirIndex.size > MAX_INDEX_DIRS) {
    const oldest = dirIndex.keys().next();
    if (!oldest.done) dirIndex.delete(oldest.value);
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout ${ms}ms: ${label}`)), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function extractBasenames(raw: unknown): Set<string> {
  const list = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { data?: unknown }).data)
      ? (raw as { data: FileStat[] }).data
      : [];
  const names = new Set<string>();
  for (const item of list as FileStat[]) {
    if (!item || item.type === 'directory') continue;
    const base = item.basename || (item.filename ? item.filename.slice(item.filename.lastIndexOf('/') + 1) : '');
    if (base) names.add(base);
  }
  return names;
}

export interface DavDirectoryReader {
  getDirectoryContents(dirPath: string): Promise<FileStat[] | ResponseDataDetailed<FileStat[]>>;
}

/**
 * Checks whether `fileName` exists in WebDAV directory `dir` using a coalesced,
 * TTL-cached directory listing (one PROPFIND per folder instead of N blind GETs).
 */
export async function lookupDavThumbInDir(
  client: DavDirectoryReader,
  dir: string,
  fileName: string,
  opts: { ttlMs?: number; timeoutMs?: number } = {},
): Promise<DavThumbLookup> {
  const ttlMs = opts.ttlMs ?? DEFAULT_TTL_MS;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_LIST_TIMEOUT_MS;
  const now = Date.now();

  const cached = dirIndex.get(dir);
  if (cached && cached.expiresAt > now) {
    if (cached.isError) return 'error';
    return cached.files.has(fileName) ? 'hit' : 'miss';
  }

  let job = inflightList.get(dir);
  if (!job) {
    job = (async (): Promise<IndexEntry> => {
      try {
        const raw = await withTimeout(
          client.getDirectoryContents(dir),
          timeoutMs,
          `listThumbs ${dir}`,
        );
        const entry: IndexEntry = {
          files: extractBasenames(raw),
          expiresAt: Date.now() + ttlMs,
          isError: false,
        };
        rememberDir(dir, entry);
        return entry;
      } catch (err) {
        const status = (err as { status?: number } | null)?.status;
        // 404 means `.thumbs-v2/<size>` has not been created yet — cache an
        // empty set for the normal TTL so 590 concurrent requests skip GETs.
        if (status === 404) {
          const entry: IndexEntry = {
            files: new Set<string>(),
            expiresAt: Date.now() + ttlMs,
            isError: false,
          };
          rememberDir(dir, entry);
          return entry;
        }
        // Transient upstream/timeout error: short negative backoff so a burst
        // does not fire 590 failing PROPFINDs back-to-back.
        const entry: IndexEntry = {
          files: new Set<string>(),
          expiresAt: Date.now() + ERROR_BACKOFF_MS,
          isError: true,
        };
        rememberDir(dir, entry);
        return entry;
      }
    })().finally(() => {
      inflightList.delete(dir);
    });
    inflightList.set(dir, job);
  }

  const resolved = await job;
  if (resolved.isError) return 'error';
  return resolved.files.has(fileName) ? 'hit' : 'miss';
}

/** Records a newly uploaded co-located thumbnail in the cached directory index. */
export function recordDavThumbWritten(dir: string, fileName: string): void {
  const cached = dirIndex.get(dir);
  if (cached && !cached.isError) {
    cached.files.add(fileName);
  }
}

/** Test-only helper to clear module state between assertions. */
export function resetDavThumbIndexForTests(): void {
  dirIndex.clear();
  inflightList.clear();
}
