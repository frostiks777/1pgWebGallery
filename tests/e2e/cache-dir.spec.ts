import { test, expect } from '@playwright/test';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';

/**
 * Both server cache layers are keyed by the source mtime (#128): the local file
 * name is an md5 that includes it, and the co-located WebP next to the source
 * carries it as a `.m<mtime>` suffix. This test pins that scheme — the batch
 * cleanup and the delete path compute the same names, so a silent change here
 * orphans files forever.
 *
 * The fixture lives in a subdirectory: `getLocalDemoPhotos()` only scans
 * top-level files, so the gallery never requests it and this test does not race
 * the grid.
 */

const FIXTURE_DIR = 'public/demo-photos/.e2e-cache';
const FIXTURE_NAME = '02_tropical_beach.jpg';
const PHOTO_PATH = `/demo-photos/.e2e-cache/${FIXTURE_NAME}`;
const SOURCE = path.join(process.cwd(), 'public/demo-photos', FIXTURE_NAME);
const FIXTURE = path.join(process.cwd(), FIXTURE_DIR, FIXTURE_NAME);

test.beforeAll(() => {
  fs.mkdirSync(path.dirname(FIXTURE), { recursive: true });
  fs.copyFileSync(SOURCE, FIXTURE);
});

test.afterAll(() => {
  fs.rmSync(path.join(process.cwd(), FIXTURE_DIR), { recursive: true, force: true });
});

test('writes demo thumbnails to the mtime-addressed .thumbs-v2 co-located cache', async ({
  request,
}) => {
  const mtime = Math.trunc(fs.statSync(FIXTURE).mtimeMs);
  const coLocated = path.join(
    process.cwd(),
    FIXTURE_DIR,
    '.thumbs-v2',
    'thumbnail',
    `02_tropical_beach.m${mtime}.webp`,
  );

  // A local-cache HIT returns before the co-located write, so clear both
  // entries and force the MISS path this test is about.
  const hash = crypto
    .createHash('md5')
    .update(`${PHOTO_PATH}-thumbnail-${mtime}-v4`)
    .digest('hex');
  for (const ext of ['.webp', '.jpg']) {
    fs.rmSync(path.join(process.cwd(), '.data', `${hash}${ext}`), { force: true });
  }
  fs.rmSync(coLocated, { force: true });

  const response = await request.get(
    `/api/images?path=${encodeURIComponent(PHOTO_PATH)}&size=thumbnail`,
  );
  expect(response.ok()).toBeTruthy();

  // Demo-mode co-located write is synchronous (`writeLocalThumb`), so the
  // file exists by the time the response is read.
  expect(fs.existsSync(coLocated)).toBe(true);
});
