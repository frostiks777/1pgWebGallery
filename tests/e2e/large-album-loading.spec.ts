import { test, expect } from '@playwright/test';

// Tiny valid 1x1 WebP image so <img> fires onLoad with naturalWidth > 0.
const TINY_WEBP = Buffer.from(
  'UklGRiQAAABXRUJQVlA4IBgAAAAwAQCdASoBAAEAAwA0JaQAA3AA/vuUAAA=',
  'base64',
);

// #225 (client slice of #223): opening a 590-photo album used to send 126–590
// simultaneous /api/images requests, overflowing the server's 22-slot sharp
// queue into 503 storms and permanent ✕ cards.
test.describe('large album loading & retry across layouts (#225)', () => {
  test('bounds concurrent thumbnail requests and prioritizes bottom cards on fast scroll in AlbumLayout', async ({
    page,
  }) => {
    let inFlight = 0;
    let peakInFlight = 0;
    let server503Count = 0;

    await page.addInitScript(() => localStorage.setItem('obsidian:mode', 'album'));

    await page.route('**/api/photos**', async (route) => {
      const photos = Array.from({ length: 200 }, (_, i) => ({
        name: `DSC${String(i + 1).padStart(5, '0')}.jpg`,
        path: `/Photos/BigAlbum/DSC${String(i + 1).padStart(5, '0')}.jpg`,
        size: 4_000_000,
        lastModified: '2026-10-23T10:00:00.000Z',
        mimeType: 'image/jpeg',
      }));
      await route.fulfill({ json: { success: true, mode: 'webdav', photos } });
    });
    await page.route('**/api/focus**', (route) => route.fulfill({ json: { focus: {} } }));

    await page.route('**/api/images**', async (route) => {
      inFlight += 1;
      peakInFlight = Math.max(peakInFlight, inFlight);
      if (inFlight > 22) {
        server503Count += 1;
        inFlight -= 1;
        await route.fulfill({
          status: 503,
          headers: { 'Retry-After': '3' },
          json: { error: 'Image processing queue is full' },
        });
        return;
      }
      await new Promise((r) => setTimeout(r, 90));
      inFlight -= 1;
      await route.fulfill({
        status: 200,
        contentType: 'image/webp',
        body: TINY_WEBP,
      });
    });

    await page.goto('/');
    await expect(page.getByText('200 Frames')).toBeVisible();

    // Jump straight to the bottom of the 200-card album.
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));

    const lastImg = page.locator('main img.obs-thumb-crop').last();
    await expect(lastImg).toHaveClass(/opacity-100/, { timeout: 20_000 });
    await expect
      .poll(() => lastImg.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);

    expect(peakInFlight).toBeLessThanOrEqual(12);
    expect(server503Count).toBe(0);
    await expect(page.locator('main').getByText('✕')).toHaveCount(0);
  });

  test('Honeycomb and Minimalism retry a transient 503 thumbnail and recover', async ({ page }) => {
    const failedOnce = new Set<string>();

    await page.route('**/api/photos**', async (route) => {
      await route.fulfill({
        json: {
          success: true,
          mode: 'webdav',
          photos: [
            {
              name: '01_test.jpg',
              path: '/Photos/RetryAlbum/01_test.jpg',
              size: 1_000_000,
              lastModified: '2026-10-23T10:00:00.000Z',
              mimeType: 'image/jpeg',
            },
          ],
        },
      });
    });
    await page.route('**/api/focus**', (route) => route.fulfill({ json: { focus: {} } }));

    await page.route('**/api/images**', async (route) => {
      const url = new URL(route.request().url());
      const key = url.searchParams.get('retry') ? 'retry' : 'initial';
      if (key === 'initial' && !failedOnce.has(url.pathname + url.search)) {
        failedOnce.add(url.pathname + url.search);
        await route.fulfill({ status: 503, body: 'busy' });
        return;
      }
      await route.fulfill({ status: 200, contentType: 'image/webp', body: TINY_WEBP });
    });

    // Test Honeycomb (chip index 2)
    await page.addInitScript(() => localStorage.setItem('obsidian:mode', 'honeycomb'));
    await page.goto('/');
    const honeyImg = page.locator('main img.obs-thumb-crop').first();
    await expect(honeyImg).toHaveClass(/opacity-100/, { timeout: 15_000 });
    await expect
      .poll(() => honeyImg.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);

    // Switch to Minimalism (chip index 4); reset tracker so Minimalism hits 503 once too.
    failedOnce.clear();
    await page.locator('header button[aria-pressed]').nth(4).click();
    const minImg = page.locator('main img.obs-thumb-crop').first();
    await expect(minImg).toHaveClass(/opacity-100/, { timeout: 15_000 });
    await expect
      .poll(() => minImg.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(0);
  });
});
