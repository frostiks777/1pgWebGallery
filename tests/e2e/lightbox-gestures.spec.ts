import { test, expect } from '@playwright/test';

test.describe('Lightbox gestures, zoom, immersive mode & slideshow (#276)', () => {
  test('supports double-click zoom, reset with 0, Home/End, and slideshow toggle', async ({ page }) => {
    await page.goto('/');
    // Pick a photo (.jpg) rather than demo-clip.mp4 so double-click zoom hits
    // an <img> instead of a <video> overlay when demo-clip.mp4 sorts first by mtime.
    const photoCard = page
      .locator('.obs-photo-card', { has: page.locator('img[src*=".jpg"]') })
      .first();
    await expect(photoCard).toBeVisible();
    await photoCard.click();

    const dialog = page.getByRole('dialog');
    await expect(dialog).toBeVisible();

    const zoomResetBtn = dialog.getByRole('button', { name: /Масштаб \d+% — сбросить/ });
    await expect(zoomResetBtn).toHaveText('100%');

    // Double-click image toggles 100% -> 200%
    const mainImg = dialog.locator('img[fetchpriority="high"]');
    await expect(mainImg).toBeVisible();
    await mainImg.dblclick();
    await expect(zoomResetBtn).toHaveText('200%');

    // Pressing '0' resets zoom back to 100%
    await page.keyboard.press('0');
    await expect(zoomResetBtn).toHaveText('100%');

    // End / Home jump to last and first frame
    const frameCounter = dialog.getByText(/«кадр \d+\/\d+»/).first();
    await page.keyboard.press('End');
    await expect(frameCounter).not.toContainText(/«кадр 1\/\d+»/);
    await page.keyboard.press('Home');
    await expect(frameCounter).toContainText(/«кадр 1\/\d+»/);

    // Slideshow toggle
    const playBtn = dialog.getByRole('button', { name: 'Запустить слайдшоу' });
    await playBtn.click();
    await expect(dialog.getByRole('button', { name: 'Пауза слайдшоу' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Пауза слайдшоу' }).click();
    await expect(playBtn).toBeVisible();
  });
});
