import { test, expect } from '@playwright/test';

const ROOT_FOLDERS = [
  { name: 'Alpha', path: 'Alpha', lastModified: '2025-01-01T10:00:00.000Z', previewPhotos: [] },
  { name: 'Beta', path: 'Beta', lastModified: '2025-06-01T10:00:00.000Z', previewPhotos: [] },
];

const PHOTOS_BY_PATH: Record<string, Array<{ name: string; path: string; lastModified: string; size: number }>> = {
  '': [
    { name: '01_old.jpg', path: '/demo-photos/01_mountain_lake.jpg', lastModified: '2025-01-01T10:00:00.000Z', size: 100 },
    { name: '02_new.jpg', path: '/demo-photos/02_tropical_beach.jpg', lastModified: '2025-06-01T10:00:00.000Z', size: 100 },
  ],
  Alpha: [
    { name: 'a1.jpg', path: '/demo-photos/01_mountain_lake.jpg', lastModified: '2025-02-01T10:00:00.000Z', size: 100 },
    { name: 'a2.jpg', path: '/demo-photos/02_tropical_beach.jpg', lastModified: '2025-07-01T10:00:00.000Z', size: 100 },
  ],
  Beta: [
    { name: 'b1.jpg', path: '/demo-photos/01_mountain_lake.jpg', lastModified: '2025-03-01T10:00:00.000Z', size: 100 },
    { name: 'b2.jpg', path: '/demo-photos/02_tropical_beach.jpg', lastModified: '2025-08-01T10:00:00.000Z', size: 100 },
  ],
};

test.describe('per-folder independent sorting', () => {
  test('defaults to date-desc in root and child folders, persists independently per path', async ({ page }) => {
    await page.route('**/api/folders**', async (route) => {
      const url = new URL(route.request().url());
      const p = url.searchParams.get('path') ?? '';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          folders: p === '' ? ROOT_FOLDERS : [],
        }),
      });
    });

    await page.route('**/api/photos**', async (route) => {
      const url = new URL(route.request().url());
      const p = url.searchParams.get('path') ?? '';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          mode: 'webdav',
          photos: PHOTOS_BY_PATH[p] ?? [],
        }),
      });
    });

    await page.goto('/');

    // Root defaults to DATE ↓ (date-desc), so Beta (newer) appears before Alpha.
    const sortBtn = () => page.locator('button[aria-label^="Сортировка:"]').first();
    await expect(sortBtn()).toHaveAttribute('aria-label', 'Сортировка: DATE ↓');

    // Change root sort to NAME ↑
    await sortBtn().click();
    await page.getByRole('menuitemradio', { name: /Имя \(А→Я\)|По имени \(А|name/i }).or(
      page.locator('[role="menuitemradio"]').first(),
    ).first().click();
    await expect(sortBtn()).toHaveAttribute('aria-label', 'Сортировка: NAME ↑');

    // Navigate into child folder "Alpha": must default to DATE ↓, not inherit root's NAME ↑
    await page.getByRole('button', { name: 'Alpha' }).click();
    await expect(sortBtn()).toHaveAttribute('aria-label', 'Сортировка: DATE ↓');

    // Change Alpha's sort to DATE ↑ (3rd radio item: name-asc, name-desc, date-asc, date-desc)
    await sortBtn().click();
    await page.locator('[role="menuitemradio"]').nth(2).click();
    await expect(sortBtn()).toHaveAttribute('aria-label', 'Сортировка: DATE ↑');

    // Navigate back to root via Home breadcrumb: root still has NAME ↑
    await page.getByRole('button', { name: 'Home' }).click();
    await expect(sortBtn()).toHaveAttribute('aria-label', 'Сортировка: NAME ↑');

    // Navigate into sibling folder "Beta": must still default to DATE ↓
    await page.getByRole('button', { name: 'Beta' }).click();
    await expect(sortBtn()).toHaveAttribute('aria-label', 'Сортировка: DATE ↓');

    // Back to root and reload: root sort persists via localStorage
    await page.getByRole('button', { name: 'Home' }).click();
    await expect(sortBtn()).toHaveAttribute('aria-label', 'Сортировка: NAME ↑');
    await page.reload();
    await expect(sortBtn()).toHaveAttribute('aria-label', 'Сортировка: NAME ↑');

    // Enter Alpha after reload: Alpha's DATE ↑ also persisted
    await page.getByRole('button', { name: 'Alpha' }).click();
    await expect(sortBtn()).toHaveAttribute('aria-label', 'Сортировка: DATE ↑');
  });
});
