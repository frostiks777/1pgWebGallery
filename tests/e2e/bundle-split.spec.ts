import { test, expect } from '@playwright/test';

// #219 (slice of #119): the initial `/` load only renders MasonryLayout with a
// closed lightbox. Inactive layouts, the lightbox dialog, the unused toast
// provider, and framer-motion must not ride in the initial script payload.
test.describe('initial bundle split (#219)', () => {
  test('does not download framer-motion, toast, lightbox, or inactive layouts on initial load, then lazy-loads them on demand', async ({
    page,
  }) => {
    const initialScripts: string[] = [];
    const onResponse = async (res: import('@playwright/test').Response) => {
      const url = res.url();
      if (res.request().resourceType() === 'script' && url.includes('/_next/')) {
        try {
          initialScripts.push(await res.text());
        } catch {
          // ignore cancelled dev chunks
        }
      }
    };
    page.on('response', onResponse);

    await page.goto('/');
    await expect(page.locator('.obs-photo-card').first()).toBeVisible();
    // Give any eager chunks a moment to settle before detaching the listener.
    await page.waitForTimeout(200);
    page.off('response', onResponse);

    const combined = initialScripts.join('\n');
    expect(initialScripts.length).toBeGreaterThan(0);

    // framer-motion runtime, dead toast provider, and closed header Radix
    // primitives (Sheet/Dialog, DropdownMenu, Tooltip) stay out of initial load (#219, #286).
    // Assert on runtime symbols rather than package names, which can appear in dev comments.
    expect(combined.includes('ProjectionNode')).toBe(false);
    expect(combined.includes('@radix-ui/react-toast')).toBe(false);
    expect(combined.includes('toast-close')).toBe(false);
    expect(combined.includes('DialogOverlay')).toBe(false);
    expect(combined.includes('RemoveScroll')).toBe(false);
    expect(combined.includes('DropdownMenuContent')).toBe(false);
    expect(combined.includes('TooltipProvider')).toBe(false);

    // Lightbox and non-default layouts stay out of the initial Masonry payload.
    expect(combined.includes('gallery-lightbox-content')).toBe(false);
    expect(combined.includes('album-spin')).toBe(false);
    expect(combined.includes('honeycomb-tile')).toBe(false);

    // Switching through every non-default layout lazy-loads and renders it cleanly.
    // Honeycomb uses `.honeycomb-tile` rather than `.obs-photo-card`, so assert
    // on the accessible card trigger that every layout exposes.
    for (let index = 1; index < 6; index += 1) {
      const chip = page.locator('header button[aria-pressed]').nth(index);
      await chip.click();
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      await expect(page.getByLabel(/открыть фото/i).first()).toBeVisible();
    }

    // Clicking a photo lazy-loads and opens the lightbox.
    await page.getByLabel(/открыть фото/i).first().click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.getByLabel('Закрыть').click();
    await expect(page.getByRole('dialog')).toBeHidden();
  });
});
