import { test, expect } from '@playwright/test';

test.describe('Quick filter & filename search (#277)', () => {
  test('filters by Video chip and searches by filename', async ({ page }) => {
    await page.goto('/');
    const cards = page.locator('.obs-photo-card');
    await expect(cards.first()).toBeVisible();
    const initialCount = await cards.count();
    expect(initialCount).toBeGreaterThan(1);

    // Filter to videos only
    const videoBtn = page.getByRole('button', { name: 'Видео' });
    await expect(videoBtn).toBeVisible();
    await videoBtn.click();
    await expect(videoBtn).toHaveAttribute('aria-pressed', 'true');
    const videoCount = await cards.count();
    expect(videoCount).toBeGreaterThan(0);
    expect(videoCount).toBeLessThan(initialCount);

    // Reset to all
    await page.getByRole('button', { name: 'Все' }).click();
    await expect(cards).toHaveCount(initialCount);

    // Search by filename
    const searchInput = page.getByLabel('Поиск фото по имени');
    await searchInput.fill('aurora');
    await expect(cards).toHaveCount(1);

    // Clear search
    await page.getByLabel('Очистить поиск').click();
    await expect(cards).toHaveCount(initialCount);
  });
});
