import { test, expect } from '@playwright/test';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * #143: each tile may crop around its own focus point instead of #142's single
 * `--thumb-focus` shift.
 *
 * Server: POST /api/focus turns paths into `{ points: { path: [x, y] } }` from
 * the `.data/focus/<md5(path, mtime, algo)>` cache; it never touches the
 * listing. Client: a point only changes `object-position`, so a tile renders
 * exactly as #142 until the answer arrives (no layout shift).
 *
 * The bundled demo photos are all landscapes with no face-like skin blob, so
 * the heuristic deliberately yields no point for them — that keeps the #142
 * specs meaningful and gives this spec a real negative case.
 */

const LANDSCAPE_PHOTO = '01_mountain_sunset.jpg';
const LANDSCAPE_PATH = `/demo-photos/${LANDSCAPE_PHOTO}`;
const SEEDED_PHOTO = '04_aurora_borealis.jpg';
const SEEDED_PATH = `/demo-photos/${SEEDED_PHOTO}`;
const CACHE_DIR = path.join(process.cwd(), '.data');

/** Same key the route uses: md5(`<path>-<mtime>-<FOCUS_KEY_VERSION>`). */
function seededFocusFile(photo: string, mtimeMs: number, version = 1): string {
  const hash = crypto
    .createHash('md5')
    .update(`${photo}-${Math.trunc(mtimeMs)}-${version}`)
    .digest('hex');
  return path.join(CACHE_DIR, 'focus', `${hash}.json`);
}

test('rejects batches above the 200-path cap', async ({ request }) => {
  const paths = Array.from({ length: 201 }, (_, i) => `/demo-photos/photo-${i}.jpg`);
  const response = await request.post('/api/focus', { data: { paths } });
  expect(response.status()).toBe(400);
  expect(await response.json()).toHaveProperty('error');
});

test('landscapes get no point, unknown paths do not break the batch', async ({ request }) => {
  // Force the lazy path: drop any cached answer, make sure the thumbnail whose
  // focus is derived exists locally, then ask.
  const source = path.join(process.cwd(), 'public', 'demo-photos', LANDSCAPE_PHOTO);
  const mtimeMs = fs.statSync(source).mtimeMs;
  const cacheFile = seededFocusFile(LANDSCAPE_PATH, mtimeMs);
  fs.rmSync(cacheFile, { force: true });
  await request.get(`/api/images?path=${encodeURIComponent(LANDSCAPE_PATH)}&size=thumbnail`);

  const response = await request.post('/api/focus', {
    data: { paths: [LANDSCAPE_PATH, '/demo-photos/does-not-exist.jpg'] },
  });
  expect(response.ok()).toBeTruthy();
  expect(await response.json()).toEqual({ points: {} });

  // Negative entries are cached on purpose: "no point" is an answer, and
  // re-decoding every landscape on every folder visit would burn the 1-CPU box.
  expect(JSON.parse(fs.readFileSync(cacheFile, 'utf8'))).toMatchObject({ x: null, y: null });
});

test('video posters never get a focus point', async ({ request }) => {
  const videoPath = '/demo-photos/demo-clip.mp4';
  // Make sure the poster exists locally, so the lazy path would have something
  // to decode if the route forgot to skip videos.
  await request.get(`/api/images?path=${encodeURIComponent(videoPath)}&size=thumbnail`);

  const response = await request.post('/api/focus', { data: { paths: [videoPath] } });
  expect(response.ok()).toBeTruthy();
  expect(await response.json()).toEqual({ points: {} });
});

test('serves a cached point for a seeded (path, source mtime) entry', async ({ request }) => {
  const source = path.join(process.cwd(), 'public', 'demo-photos', SEEDED_PHOTO);
  const mtimeMs = fs.statSync(source).mtimeMs;
  const cacheFile = seededFocusFile(SEEDED_PATH, mtimeMs);

  fs.mkdirSync(path.dirname(cacheFile), { recursive: true });
  fs.writeFileSync(
    cacheFile,
    JSON.stringify({ path: SEEDED_PATH, mtimeMs: Math.trunc(mtimeMs), x: 0.37, y: 0.22 }),
  );
  try {
    const response = await request.post('/api/focus', { data: { paths: [SEEDED_PATH] } });
    expect(response.ok()).toBeTruthy();
    expect(await response.json()).toEqual({ points: { [SEEDED_PATH]: [0.37, 0.22] } });
  } finally {
    fs.rmSync(cacheFile, { force: true });
  }
});

test('a focused tile crops there, the rest keep #142’s knob', async ({ page }) => {
  await page.route('**/api/focus', async (route) => {
    const body = route.request().postDataJSON() as { paths?: string[] } | null;
    const wantsPoint = (body?.paths ?? []).includes(LANDSCAPE_PATH);
    await route.fulfill({ json: { points: wantsPoint ? { [LANDSCAPE_PATH]: [0.3, 0.2] } : {} } });
  });

  await page.goto('/');

  const focused = page.locator(`.obs-photo-card img[src*="${LANDSCAPE_PHOTO}"]`).first();
  await expect(focused).toBeVisible();
  await expect
    .poll(async () => focused.evaluate((el) => getComputedStyle(el).objectPosition))
    .toBe('30% 20%');

  // No point for this one in the mocked answer → #142's static shift survives.
  const plain = page.locator('.obs-photo-card img[src*="02_tropical_beach"]').first();
  await expect(plain).toBeVisible();
  await expect
    .poll(async () => plain.evaluate((el) => getComputedStyle(el).objectPosition))
    .toBe('50% 25%');
});

test('an empty answer (no cached points at all) keeps #142’s fallback', async ({ page }) => {
  // Same state as a wiped .data/focus or a folder whose thumbnails were never
  // generated: the endpoint answers with no points, and every tile must look
  // exactly like #142. Mocks the answer instead of deleting the cache directory
  // — other tests in this file seed and read that directory in parallel.
  await page.route('**/api/focus', (route) => route.fulfill({ json: { points: {} } }));

  await page.goto('/');

  // Pick a photo (.jpg): standalone videos intentionally center at 50% 50% (#231)
  // and can sort first in a fresh checkout where demo-clip.mp4 has the newest mtime.
  const first = page.locator('.obs-photo-card img[src*=".jpg"]').first();
  await expect(first).toBeVisible();
  await expect
    .poll(async () => first.evaluate((el) => getComputedStyle(el).objectPosition))
    .toBe('50% 25%');
});

test('anonymous visitor behind the password gate does not POST /api/focus', async ({ page }) => {
  let focusCalls = 0;

  // Delay /api/auth slightly so the test also covers the pre-authResolved window
  // while originalPhotos are already loading.
  await page.route('**/api/auth', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 50));
    await route.fulfill({ json: { authenticated: false, required: true } });
  });
  await page.route('**/api/focus', (route) => {
    focusCalls++;
    return route.fulfill({ status: 403, json: { error: 'Forbidden' } });
  });

  await page.goto('/');
  await expect(page.getByLabel('Пароль').first()).toBeVisible();
  await expect(page.locator('.obs-photo-card')).toHaveCount(0);
  await page.waitForTimeout(500);

  expect(focusCalls).toBe(0);
});

test('authenticated visitor behind the password gate still fetches /api/focus', async ({ page }) => {
  let focusCalls = 0;

  await page.route('**/api/auth', (route) =>
    route.fulfill({ json: { authenticated: true, required: true } }),
  );
  await page.route('**/api/focus', (route) => {
    focusCalls++;
    return route.fulfill({ json: { points: { [LANDSCAPE_PATH]: [0.3, 0.2] } } });
  });

  await page.goto('/');

  const focused = page.locator(`.obs-photo-card img[src*="${LANDSCAPE_PHOTO}"]`).first();
  await expect(focused).toBeVisible();
  await expect.poll(() => focusCalls).toBeGreaterThan(0);
  await expect
    .poll(async () => focused.evaluate((el) => getComputedStyle(el).objectPosition))
    .toBe('30% 20%');
});
