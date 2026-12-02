import { test, expect } from '@playwright/test';
import sharp from 'sharp';
import { POSTER_PLACEHOLDER_PNG } from '../../src/lib/posterPlaceholder';

/**
 * #184: a video above VIDEO_PREVIEW_MAX_MB is never rasterised on request. The
 * route answers with a small Play placeholder (200) instead of 413, because an
 * <img> cannot read a status: the old 413 made the card burn its retries and
 * end on the "failed" cross, which reads as a broken photo.
 *
 * The fixture replaces the server: the demo set has no video that large (#102).
 */

const LARGE_VIDEO = {
  name: 'C1122.MP4',
  path: '/Photos/2026.08.Thailand/C1122.MP4',
  size: 100 * 1024 * 1024,
  lastModified: '2026-11-01T00:00:00.000Z',
  mimeType: 'video/mp4',
  videoPath: '/Photos/2026.08.Thailand/C1122.MP4',
};

test.describe('video poster placeholder (#184)', () => {
  test.beforeEach(async ({ page }) => {
    await page.route('**/api/folders**', (route) =>
      route.fulfill({ json: { success: true, folders: [] } }),
    );
    await page.route('**/api/photos**', (route) =>
      route.fulfill({ json: { success: true, mode: 'demo', photos: [LARGE_VIDEO] } }),
    );
    // Serve the actual server placeholder bytes so UI tests fail if the PNG is
    // ever truncated or mis-proportioned again.
    await page.route('**/api/images**', (route) =>
      route.fulfill({ status: 200, contentType: 'image/png', body: POSTER_PLACEHOLDER_PNG }),
    );
  });

  test('placeholder PNG is complete and keeps the Play icon inside the centered safe area', async () => {
    const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    const PNG_IEND = Buffer.from([0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82]);

    expect(POSTER_PLACEHOLDER_PNG.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
    expect(POSTER_PLACEHOLDER_PNG.subarray(-8).equals(PNG_IEND)).toBe(true);

    const { data, info } = await sharp(POSTER_PLACEHOLDER_PNG)
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    expect(info.width).toBe(640);
    expect(info.height).toBe(360);

    const bgR = data[0];
    const bgG = data[1];
    const bgB = data[2];

    let minX = info.width;
    let maxX = -1;
    let minY = info.height;
    let maxY = -1;

    for (let y = 0; y < info.height; y++) {
      for (let x = 0; x < info.width; x++) {
        const idx = (y * info.width + x) * info.channels;
        if (
          Math.abs(data[idx] - bgR) > 10 ||
          Math.abs(data[idx + 1] - bgG) > 10 ||
          Math.abs(data[idx + 2] - bgB) > 10
        ) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    expect(maxX).toBeGreaterThan(minX);
    expect(maxY).toBeGreaterThan(minY);
    expect(minY).toBeGreaterThanOrEqual(info.height * 0.25);
    expect(maxY).toBeLessThanOrEqual(info.height * 0.75);
    expect(minX).toBeGreaterThanOrEqual(info.width * 0.3);
    expect(maxX).toBeLessThanOrEqual(info.width * 0.7);
    expect(Math.abs((minY + maxY) / 2 - info.height / 2)).toBeLessThanOrEqual(4);
  });

  test('a placeholder keeps the card alive instead of a failed load', async ({ page }) => {
    const posterRequests: string[] = [];
    page.on('request', (request) => {
      if (request.url().includes('/api/images')) posterRequests.push(request.url());
    });

    await page.goto('/');

    const card = page.locator('.obs-photo-card').filter({ hasText: 'C1122.MP4' }).first();
    await expect(card).toBeVisible();
    await expect(card.locator('img')).toHaveCount(1);
    await expect(page.getByText('Не удалось загрузить')).toHaveCount(0);
    // The card does ask for a poster: that request is what lets a batch-generated
    // poster appear later without any client change.
    expect(posterRequests.some((url) => url.includes('C1122.MP4'))).toBe(true);
  });

  test('Album tile centers standalone video placeholder without clipping', async ({ page }) => {
    await page.goto('/');

    await page.getByRole('button', { name: 'Album' }).first().click();

    const img = page.locator('main img.obs-thumb-crop').first();
    await expect(img).toBeVisible();
    await expect
      .poll(() =>
        img.evaluate((el: HTMLImageElement) => ({
          complete: el.complete,
          w: el.naturalWidth,
          h: el.naturalHeight,
          objectPosition: getComputedStyle(el).objectPosition,
        })),
      )
      .toEqual({
        complete: true,
        w: 640,
        h: 360,
        objectPosition: '50% 50%',
      });

    await page.getByRole('button', { name: /C1122/i }).first().click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    const lightboxImg = dialog.locator('img').first();
    await expect
      .poll(() =>
        lightboxImg.evaluate((el: HTMLImageElement) => ({
          complete: el.complete,
          w: el.naturalWidth,
          h: el.naturalHeight,
        })),
      )
      .toEqual({
        complete: true,
        w: 640,
        h: 360,
      });
  });

  test('clicking the card still opens the video', async ({ page }) => {
    await page.goto('/');

    const card = page.locator('.obs-photo-card').filter({ hasText: 'C1122.MP4' }).first();
    await expect(card).toBeVisible();
    await card.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();
    await expect(dialog.locator('video')).toHaveCount(1);
  });

  test('standalone video shows Play fallback instead of error cross when 503 retries exhaust (#237)', async ({ page }) => {
    await page.clock.install();
    await page.route('**/api/images**', (route) =>
      route.fulfill({ status: 503, json: { error: 'Poster generation busy' } }),
    );

    await page.goto('/');
    await page.getByRole('button', { name: 'Album' }).first().click();

    const cardBtn = page.getByRole('button', { name: /C1122/i }).first();
    await expect(cardBtn).toBeVisible();

    // Advance past all 6 grid retry delays (2+4+7+10+14+18 = 55s + max 2s jitter each)
    for (let i = 0; i < 8; i++) {
      await page.clock.runFor(12_000);
    }

    await expect(page.locator('main').getByText('✕')).toHaveCount(0);
    await expect(page.locator('main [data-testid="video-error-fallback"]')).toHaveCount(1);
  });
});
