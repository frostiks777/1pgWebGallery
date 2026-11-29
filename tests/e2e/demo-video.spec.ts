import { test, expect } from '@playwright/test';

/**
 * #102: the demo set had no video, so the poster path (ffmpeg extraction +
 * disk cache) was never exercised by the smoke suite. The fixture is a 2 s
 * H.264 clip with no companion photo: `getLocalDemoPhotos()` lists it as a
 * photo whose image is the extracted poster.
 */

const VIDEO = '/demo-photos/demo-clip.mp4';
const POSTER_URL = `/api/images?path=${encodeURIComponent(VIDEO)}&size=thumbnail`;

test.describe('demo video poster (#102)', () => {
  test('the gallery lists the clip and its poster loads in the card', async ({ page, request }) => {
    // The card cannot show a decoded poster when ffmpeg is missing: the route
    // answers 501 and the <img> stays empty. Probe first so this test reports
    // "skipped" on such a box instead of timing out on naturalWidth.
    const probe = await request.get(POSTER_URL);
    if (probe.status() === 501) {
      expect((await probe.text()).toLowerCase()).toContain('ffmpeg');
      test.skip();
    }

    await page.goto('/');

    const card = page.locator('.obs-photo-card').filter({ hasText: 'demo-clip.mp4' }).first();
    await expect(card).toBeVisible();
    await card.scrollIntoViewIfNeeded();

    const poster = card.locator('img').first();
    await expect(poster).toHaveAttribute('src', /demo-clip\.mp4/);
    // The card is a browser boundary: wait until the poster has decoded, not
    // merely until the <img> exists. A broken response leaves naturalWidth 0.
    await expect
      .poll(() => poster.evaluate((img: HTMLImageElement) => img.naturalWidth))
      .toBeGreaterThan(0);
  });

  test('poster endpoint returns an image and caches the bytes', async ({ request }) => {
    const first = await request.get(POSTER_URL);

    // ffmpeg is optional on a dev box (see AGENTS.md); the route must then say
    // so plainly instead of failing like a crash. In that case the cache half
    // of this test cannot run.
    if (first.status() === 501) {
      expect((await first.text()).toLowerCase()).toContain('ffmpeg');
      test.skip();
    }

    expect(first.status()).toBe(200);
    expect(first.headers()['content-type']).toMatch(/^image\//);

    const firstBody = await first.body();
    expect(firstBody.length).toBeGreaterThan(0);

    const second = await request.get(POSTER_URL);
    expect(second.status()).toBe(200);
    expect(await second.body()).toEqual(firstBody);
  });
});
