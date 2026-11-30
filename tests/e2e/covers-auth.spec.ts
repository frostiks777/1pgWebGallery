import { test, expect } from '@playwright/test';

/**
 * #199: with `WEBDAV_LOGON_PASSWORD` active every anonymous page load fired
 * `PATCH /api/covers` (auto-init of covers on first visit to a folder), got a
 * 401 and logged a browser console error. Lighthouse turns one error like that
 * into a zero-scored "Browser errors were logged to the console" audit.
 *
 * Mutations stay owner-only on purpose (#151, covered by dir-meta-auth.spec.ts)
 * — the fix is client-side: the page must not ask before it knows the gate
 * state, and must not ask at all as an anonymous visitor.
 */

test('anonymous visitor behind the password gate does not PATCH covers', async ({ page }) => {
  let patchCalls = 0;

  await page.route('**/api/auth', (route) =>
    route.fulfill({ json: { authenticated: false, required: true } }),
  );
  await page.route('**/api/covers**', async (route) => {
    if (route.request().method() === 'PATCH') {
      patchCalls++;
      return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
    }
    return route.fulfill({ json: { paths: [] } });
  });

  await page.goto('/');
  // Desktop and mobile toolbars both render the field; one is CSS-hidden.
  await expect(page.getByLabel('Пароль').first()).toBeVisible();
  // The grid keeps loading behind the gate; that is when auto-init used to fire.
  await expect(page.locator('.obs-photo-card').first()).toBeVisible();
  await page.waitForTimeout(500);

  expect(patchCalls).toBe(0);
});

test('authenticated visitor still auto-initialises covers', async ({ page }) => {
  let patchCalls = 0;

  // GET is pinned to an empty list so the init condition is reached regardless
  // of what .data/dir-meta holds from earlier runs; the PATCH is answered here
  // and never hits the disk.
  await page.route('**/api/covers**', async (route) => {
    if (route.request().method() === 'PATCH') {
      patchCalls++;
      return route.fulfill({ json: { success: true, covers: [] } });
    }
    return route.fulfill({ json: { paths: [] } });
  });

  await page.goto('/');
  await expect(page.locator('.obs-photo-card').first()).toBeVisible();
  await expect.poll(() => patchCalls, { timeout: 10_000 }).toBeGreaterThan(0);
});
