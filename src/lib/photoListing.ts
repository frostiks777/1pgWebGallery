import type { FileStat, WebDAVClient } from 'webdav';
import { getListing, type CachedListing } from './listingCache';
import { photoParentDir } from './imageCacheKey';

// One folder listing serves two callers now: GET /api/photos (what the page
// renders) and GET /api/images (which source mtime its cache keys are built
// from, #128). They must share key AND shape on purpose: if the image route
// believed a fresher listing than the page did, it would key a fresh URL to a
// stale mtime (or vice versa) — the exact poisoning the fix is about.
//
// Sharing getListing also means the common path — page load, then N thumbnail
// requests — costs the same single PROPFIND it did before; only a request that
// arrives after the 30 s window pays for a refresh.

export interface ListingPhoto {
  name: string;
  path: string;
  size: number;
  lastModified: string;
  mimeType: string;
  videoPath?: string;
}

const STAT_TIMEOUT_MS = 10_000;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout ${ms}ms: ${label}`)), ms);
    promise.then(
      value => { clearTimeout(timer); resolve(value); },
      error => { clearTimeout(timer); reject(error); },
    );
  });
}

/** Fetch a folder listing from WebDAV in the shape /api/photos returns. */
export async function fetchPhotoListing(directory: string): Promise<ListingPhoto[]> {
  const { getPhotosFromDirectory } = await import('./webdav');
  const photos = await getPhotosFromDirectory(directory);
  return photos.map(photo => ({
    name: photo.name,
    path: photo.path,
    size: photo.size,
    lastModified: photo.lastModified.toISOString(),
    mimeType: photo.mimeType,
    videoPath: photo.videoPath,
  }));
}

export function getPhotoListing(directory: string): Promise<CachedListing<ListingPhoto[]>> {
  return getListing<ListingPhoto[]>(`webdav:${directory}`, () => fetchPhotoListing(directory));
}

/** `FileStat.lastmod` is an ISO string; the webdav client exposes it under `data` on some calls. */
export function mtimeFromFileStat(stat: FileStat | undefined | null): number | null {
  const lastmod = stat?.lastmod;
  if (!lastmod) return null;
  const parsed = Date.parse(lastmod);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Source mtime for one WebDAV file, used as the cache key ingredient (#128).
 *
 * The listing is the primary source because it is already cached for /api/photos
 * and gives the same answer the page used to build the URL. The direct `stat`
 * is only the fallback for entries the listing does not know about (a file
 * uploaded after the last refresh, a hidden folder) — one PROPFIND, and only on
 * that path.
 */
export async function findPhotoMtime(
  photo: string,
  client: WebDAVClient | null,
): Promise<number | null> {
  try {
    // A listing refresh is a full PROPFIND; without a budget a slow storage
    // would turn every thumbnail request into a hung route. On timeout the
    // stat fallback below (or the "unknown mtime" cache slot) keeps serving.
    const listing = await withTimeout(
      getPhotoListing(photoParentDir(photo)),
      15_000,
      `listing ${photoParentDir(photo)}`,
    );
    const entry = listing.data.find(candidate => candidate.path === photo);
    const parsed = entry ? Date.parse(entry.lastModified) : NaN;
    if (Number.isFinite(parsed)) return parsed;
  } catch {
    // Fall through to stat: an unreadable listing must not disable the cache.
  }

  if (!client) return null;
  try {
    const stat = await withTimeout(client.stat(photo), STAT_TIMEOUT_MS, `stat ${photo}`);
    const data = ('data' in stat ? stat.data : stat) as FileStat;
    return mtimeFromFileStat(data);
  } catch {
    return null;
  }
}
