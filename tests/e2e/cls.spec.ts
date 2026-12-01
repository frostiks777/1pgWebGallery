import { test, expect } from '@playwright/test';

declare global {
  interface Window {
    __clsShifts?: number[];
  }
}

// #202: the first data render used to grow the sticky header (the layout chips
// appeared) and insert the gallery caption above <main>, moving the whole
// column 122 px — CLS 0.19 in the Lighthouse run behind #119. The artificial
// API delay is what makes the shift observable at all: on a fast local server
// the browser can paint the hydrated, photo-filled page as its first frame and
// the bug hides itself.
test('the first data render does not shift the gallery column', async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await route.continue();
  });

  await page.addInitScript(() => {
    const shifts: number[] = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as Array<
        PerformanceEntry & { value?: number; hadRecentInput?: boolean }
      >) {
        if (!entry.hadRecentInput && typeof entry.value === 'number') {
          shifts.push(entry.value);
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
    window.__clsShifts = shifts;
  });

  await page.goto('/');
  await expect(page.locator('.obs-photo-card').first()).toBeVisible();
  await page.waitForTimeout(500);

  // An observer that failed to register would leave `__clsShifts` unset and the
  // assertion below would silently read 0 — guard the instrument itself.
  await expect(page.evaluate(() => Array.isArray(window.__clsShifts))).resolves.toBe(true);

  const cls = await page.evaluate(() => (window.__clsShifts ?? []).reduce((sum, value) => sum + value, 0));

  // Lighthouse treats CLS <= 0.1 as "good" and its `layout-shifts` audit passes
  // at that threshold. Today the value is 0.046 — the footer moving once the
  // gallery grows past the phone viewport — so this margin is only for noise.
  expect(cls).toBeLessThan(0.1);
});
