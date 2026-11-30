// The image pipeline has three independent cache layers. They must move
// together when their keys change: bumping only one leaves stale bytes served
// under a fresh key - D2/D3 in plan A0 were exactly that class of bug, fixed
// by hand across six call sites. Keep the three constants below in one place.
//
// 1. URL version (`v=4-<mtime>`) - what the browser and nginx cache on.
// 2. Local cache key (`-v4`) - the md5 name of files in .data/; since #128 it
//    also contains the source mtime (see src/lib/imageCacheKey.ts).
// 3. Co-located file names on WebDAV (`.thumbs-v2/<size>/<base>.m<mtime>.webp`).
//
// The folder itself is still `.thumbs-v2`: the naming scheme changed, not the
// preset, and a new folder name would orphan every old thumbnail on the storage
// with nothing walking it. `POST /api/images/generate` deletes files whose name
// no longer matches the current source mtime.

export const IMAGE_PRESET_VERSION = 4;
export const IMAGE_CACHE_KEY_VERSION = 'v4';
export const DEFAULT_COLOCATED_THUMBS_DIR = '.thumbs-v2';
