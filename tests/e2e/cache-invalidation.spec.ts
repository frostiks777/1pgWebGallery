import { test, expect } from '@playwright/test';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * Regression test for #128.
 *
 * `v=4-<mtime>` in the image URL already made a replaced photo a different
 * resource for the browser and nginx. The server's own layers kept keying on
 * path + size only, so the request for the new URL missed the CDN and then got
 * the stale local `.data` / co-located `.thumbs-v2` bytes instead — which then
 * re-poisoned the new URL (one year of immutable cache) with the old picture.
 *
 * The fixture is a subdirectory: `getLocalDemoPhotos()` only scans top-level
 * files, so the gallery never requests it and the grid does not race this test.
 */

const FIXTURE_DIR = 'public/demo-photos/.e2e-cache-invalidation';
const FIXTURE_NAME = 'photo.jpg';
const PHOTO_PATH = `/demo-photos/.e2e-cache-invalidation/${FIXTURE_NAME}`;
const FIXTURE = path.join(process.cwd(), FIXTURE_DIR, FIXTURE_NAME);
const ORIGINAL_SOURCE = path.join(process.cwd(), 'public/demo-photos', '01_mountain_sunset.jpg');
const REPLACEMENT_SOURCE = path.join(process.cwd(), 'public/demo-photos', '02_tropical_beach.jpg');

// A fixed, clearly old mtime: the replacement copy gets "now", so the two keys
// differ even if the whole test happens inside one millisecond.
const ORIGINAL_MTIME = new Date('2024-01-01T00:00:00Z');
const ORIGINAL_MTIME_MS = Math.trunc(ORIGINAL_MTIME.getTime());

const THUMB_DIR = path.join(process.cwd(), FIXTURE_DIR, '.thumbs-v2', 'thumbnail');

test.beforeAll(() => {
  fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
});

test.afterAll(() => {
  fs.rmSync(path.join(process.cwd(), FIXTURE_DIR), { recursive: true, force: true });
});

/** Drop this fixture's `.data` entry so a retry also starts from a MISS. */
function clearLocalCache() {
  const hash = crypto
    .createHash('md5')
    .update(`${PHOTO_PATH}-thumbnail-${ORIGINAL_MTIME_MS}-v4`)
    .digest('hex');
  for (const ext of ['.webp', '.jpg']) {
    fs.rmSync(path.join(process.cwd(), '.data', `${hash}${ext}`), { force: true });
  }
}

test('a photo replaced under the same name is regenerated, not served from the stale cache', async ({
  request,
}) => {
  // Retries re-run the test in the same worker: start from an empty fixture
  // directory, otherwise files written by a failed attempt are counted below.
  fs.rmSync(THUMB_DIR, { recursive: true, force: true });
  fs.copyFileSync(ORIGINAL_SOURCE, FIXTURE);
  fs.utimesSync(FIXTURE, ORIGINAL_MTIME, ORIGINAL_MTIME);
  clearLocalCache();

  // Unversioned URL: the server must not rely on the client's `v` for identity.
  const url = `/api/images?path=${encodeURIComponent(PHOTO_PATH)}&size=thumbnail`;

  const first = await request.get(url);
  expect(first.ok()).toBeTruthy();
  expect(first.headers()['content-type']).toContain('image/');
  expect(first.headers()['x-cache']).toBe('MISS');
  const firstBytes = await first.body();

  // Same name, different bytes, new mtime — exactly what replacing a photo does.
  fs.copyFileSync(REPLACEMENT_SOURCE, FIXTURE);
  const replacementMtime = Math.trunc(fs.statSync(FIXTURE).mtimeMs);
  expect(replacementMtime).not.toBe(ORIGINAL_MTIME_MS);

  const second = await request.get(url);
  expect(second.ok()).toBeTruthy();
  const secondBytes = await second.body();

  // A HIT here means one of the server layers still matched the old source.
  expect(second.headers()['x-cache']).toBe('MISS');
  expect(secondBytes.equals(firstBytes)).toBe(false);

  // The co-located layer is mtime-addressed too: the old-mtime file stays on
  // disk (the batch cleanup owns deletion) but a new one was written, and the
  // old one was not silently reused.
  const coLocated = fs.readdirSync(THUMB_DIR);
  expect(coLocated.filter(name => name.startsWith(`photo.m${ORIGINAL_MTIME_MS}.`))).toHaveLength(1);
  expect(coLocated.filter(name => name.startsWith(`photo.m${replacementMtime}.`))).toHaveLength(1);
});
