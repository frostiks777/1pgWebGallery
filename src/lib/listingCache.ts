import fs from 'fs';
import fsp from 'fs/promises';
import path from 'path';
import crypto from 'crypto';

// Every folder open used to hit WebDAV with a PROPFIND even when the user had
// just been in that folder. 30s is the freshness compromise: direct cloud
// uploads appear within one window, while our own delete path invalidates
// immediately (see /api/photos/delete).
const TTL_MS = 30_000;

const CACHE_DIR = process.env.CACHE_DIR || path.join(process.cwd(), '.data');
const LISTING_DIR = path.join(CACHE_DIR, 'listing');

export type ListingState = 'HIT' | 'STALE' | 'MISS';

interface Entry<T> {
  fetchedAt: number;
  data: T;
}

export interface CachedListing<T> {
  data: T;
  state: ListingState;
}

// One in-flight refresh per key: ten users opening the same cold folder must
// produce one PROPFIND, not ten.
const inflight = new Map<string, Promise<Entry<unknown>>>();

// In-memory copy of the on-disk entries. /api/images reads the listing once per
// thumbnail request to key its cache by the source mtime (#128), so a cold
// folder with ~400 photos would otherwise JSON.parse the same file hundreds of
// times per page — measurable CPU on the single-core prod box. Keeping the
// parsed listing here turns that into a Map lookup. FIFO-capped: the process is
// long-lived, and this box has ~800 MB total.
const memo = new Map<string, Entry<unknown>>();
const MEMO_LIMIT = 100;

function remember<T>(key: string, entry: Entry<T>): void {
  memo.set(key, entry);
  if (memo.size > MEMO_LIMIT) {
    const oldest = memo.keys().next();
    if (!oldest.done) memo.delete(oldest.value);
  }
}

function fileFor(key: string): string {
  const hash = crypto.createHash('sha1').update(key).digest('hex');
  return path.join(LISTING_DIR, `${hash}.json`);
}

function readEntry<T>(key: string): Entry<T> | null {
  const cached = memo.get(key) as Entry<T> | undefined;
  if (cached) return cached;
  try {
    const raw = fs.readFileSync(/*turbopackIgnore: true*/ fileFor(key), 'utf8');
    const parsed = JSON.parse(raw) as Entry<T>;
    if (!parsed || typeof parsed.fetchedAt !== 'number' || !('data' in parsed)) return null;
    remember(key, parsed);
    return parsed;
  } catch {
    return null;
  }
}

async function writeEntry<T>(key: string, entry: Entry<T>): Promise<void> {
  const target = fileFor(key);
  await fsp.mkdir(/*turbopackIgnore: true*/ LISTING_DIR, { recursive: true });
  const tmp = `${target}.${process.pid}.${Date.now()}.tmp`;
  await fsp.writeFile(tmp, JSON.stringify(entry));
  // rename is atomic within one filesystem: a reader never sees a half file.
  await fsp.rename(tmp, target);
  remember(key, entry);
}

function refresh<T>(key: string, fetcher: () => Promise<T>): Promise<Entry<T>> {
  const existing = inflight.get(key) as Promise<Entry<T>> | undefined;
  if (existing) return existing;
  const job = (async () => {
    const data = await fetcher();
    const entry: Entry<T> = { fetchedAt: Date.now(), data };
    await writeEntry(key, entry);
    return entry;
  })().finally(() => {
    inflight.delete(key);
  });
  inflight.set(key, job);
  return job;
}

export async function getListing<T>(
  key: string,
  fetcher: () => Promise<T>,
): Promise<CachedListing<T>> {
  const entry = readEntry<T>(key);
  if (entry && Date.now() - entry.fetchedAt < TTL_MS) {
    return { data: entry.data, state: 'HIT' };
  }
  if (entry) {
    // Serve stale immediately and refresh behind the response. A failed
    // refresh leaves the old file in place, so the next request retries.
    void refresh(key, fetcher).catch(() => {});
    return { data: entry.data, state: 'STALE' };
  }
  const fresh = await refresh(key, fetcher);
  return { data: fresh.data, state: 'MISS' };
}

export function invalidateListing(key: string): void {
  // The memo would otherwise keep serving the deleted folder's photos until the
  // next process restart — /api/images would key thumbnails for files that are
  // no longer there.
  memo.delete(key);
  try {
    fs.rmSync(/*turbopackIgnore: true*/ fileFor(key), { force: true });
  } catch {
    // A missing cache file is already the desired state.
  }
}
