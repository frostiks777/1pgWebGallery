import { test, expect, type APIRequestContext, type Page, type Route } from '@playwright/test';

/**
 * #313: mutations used to fire-and-forget: a 401/500 (or a partial
 * /api/photos/delete response) still changed local state, so the gallery
 * disagreed with the server and refreshed items "came back". These specs pin
 * that failed mutations leave the visible state untouched and show the error.
 */
type PhotoListing = {
  success: boolean;
  mode: string;
  photos: { name: string; path: string; lastModified: string; size: number; mimeType: string }[];
};

async function loadListing(request: APIRequestContext): Promise<PhotoListing> {
  const res = await request.get('/api/photos');
  expect(res.ok()).toBeTruthy();
  return (await res.json()) as PhotoListing;
}

type MutationHandler = (route: Route) => Promise<void> | void;

async function mockDirMeta(
  page: Page,
  opts: {
    hidden?: string[];
    panoramas?: string[];
    covers?: string[];
    onHidden?: MutationHandler;
    onPanoramas?: MutationHandler;
    onCovers?: MutationHandler;
  } = {},
): Promise<void> {
  const install = async (pattern: string, paths: string[], onMutation?: MutationHandler) => {
    await page.route(pattern, async (route) => {
      if (route.request().method() === 'GET') {
        return route.fulfill({ json: { paths } });
      }
      if (onMutation) return onMutation(route);
      return route.fulfill({ json: { success: true, covers: paths } });
    });
  };
  await install('**/api/hidden**', opts.hidden ?? [], opts.onHidden);
  await install('**/api/panoramas**', opts.panoramas ?? [], opts.onPanoramas);
  await install('**/api/covers**', opts.covers ?? [], opts.onCovers);
}

async function markFirstVisibleForDelete(page: Page): Promise<void> {
  await page.getByRole('button', { name: /открыть фото/i }).first().hover();
  await page.getByRole('button', { name: 'Удалить фото' }).first().click();
}

test.describe('mutation error handling (#313)', () => {
  test('500 on hide keeps the photo visible and reports an error', async ({ page, request }) => {
    const listing = await loadListing(request);
    let posts = 0;
    await mockDirMeta(page, {
      // Non-empty covers skip the auto-init PATCH on first load.
      covers: [listing.photos[0].path],
      onHidden: (route) => {
        posts += 1;
        return route.fulfill({ status: 500, json: { error: 'Internal Server Error' } });
      },
    });
    await page.goto('/');
    const cards = page.locator('.obs-photo-card');
    await expect(cards.first()).toBeVisible();
    const before = await cards.count();

    await page.getByRole('button', { name: /открыть фото/i }).first().hover();
    await page.getByRole('button', { name: 'Скрыть фото' }).first().click();

    await expect(page.getByRole('alert').filter({ hasText: 'Не удалось скрыть фото' })).toBeVisible();
    await expect(cards).toHaveCount(before);
    expect(posts).toBe(1);
  });

  test('401 on hide in a gated session locks the UI and shows the session error', async ({
    page,
    request,
  }) => {
    const listing = await loadListing(request);
    await page.route('**/api/auth', (route) => {
      if (route.request().method() === 'GET') {
        return route.fulfill({
          json: { authenticated: true, required: true, totpEnabled: false, passkeyCount: 0 },
        });
      }
      return route.continue();
    });
    await mockDirMeta(page, {
      covers: [listing.photos[0].path],
      onHidden: (route) => route.fulfill({ status: 401, json: { error: 'Unauthorized' } }),
    });
    await page.goto('/');
    await expect(page.locator('.obs-photo-card').first()).toBeVisible();

    await page.getByRole('button', { name: /открыть фото/i }).first().hover();
    await page.getByRole('button', { name: 'Скрыть фото' }).first().click();

    await expect(page.getByText('Вход в галерею')).toBeVisible();
    await expect(page.getByText('Сессия истекла. Войдите снова.')).toBeVisible();
    await expect(page.locator('.obs-photo-card')).toHaveCount(0);
  });

  test('401 without an active gate also leaves hide state unchanged', async ({ page, request }) => {
    const listing = await loadListing(request);
    await mockDirMeta(page, {
      covers: [listing.photos[0].path],
      onHidden: (route) => route.fulfill({ status: 401, json: { error: 'Unauthorized' } }),
    });
    await page.goto('/');
    const cards = page.locator('.obs-photo-card');
    await expect(cards.first()).toBeVisible();
    const before = await cards.count();

    await page.getByRole('button', { name: /открыть фото/i }).first().hover();
    await page.getByRole('button', { name: 'Скрыть фото' }).first().click();

    await expect(page.getByRole('alert').filter({ hasText: 'Сессия истекла' })).toBeVisible();
    await expect(cards).toHaveCount(before);
  });

  test('500 on show-all keeps hidden photos hidden and reports an error', async ({
    page,
    request,
  }) => {
    const listing = await loadListing(request);
    const hiddenPath = listing.photos[0].path;
    await mockDirMeta(page, {
      hidden: [hiddenPath],
      covers: [listing.photos[1].path],
      onHidden: (route) => route.fulfill({ status: 500, json: { error: 'boom' } }),
    });
    await page.goto('/');
    const cards = page.locator('.obs-photo-card');
    await expect(cards.first()).toBeVisible();
    const before = await cards.count();
    const showAll = page.getByRole('button', { name: /Показать 1 скрытых фото/ });
    await expect(showAll).toBeVisible();

    await showAll.click();

    await expect(page.getByRole('alert').filter({ hasText: 'Не удалось показать скрытые фото' })).toBeVisible();
    await expect(showAll).toBeVisible();
    await expect(cards).toHaveCount(before);
  });

  test('500 on panorama toggle keeps the panorama state unchanged', async ({ page, request }) => {
    const listing = await loadListing(request);
    await mockDirMeta(page, {
      covers: [listing.photos[0].path],
      onPanoramas: (route) => route.fulfill({ status: 500, json: { error: 'boom' } }),
    });
    await page.goto('/');
    await expect(page.locator('.obs-photo-card').first()).toBeVisible();
    const markButtons = page.getByRole('button', { name: 'Отметить как панораму' });
    const before = await markButtons.count();

    await page.getByRole('button', { name: /открыть фото/i }).first().hover();
    await markButtons.first().click();

    await expect(page.getByRole('alert').filter({ hasText: 'Не удалось изменить отметку панорамы' })).toBeVisible();
    await expect(markButtons).toHaveCount(before);
    await expect(page.getByRole('button', { name: 'Снять отметку панорамы' })).toHaveCount(0);
  });

  test('500 on cover toggle keeps the cover state unchanged', async ({ page, request }) => {
    const listing = await loadListing(request);
    let coverPosts = 0;
    await mockDirMeta(page, {
      covers: [listing.photos[listing.photos.length - 1].path],
      onCovers: (route) => {
        if (route.request().method() === 'POST') coverPosts += 1;
        return route.fulfill({ status: 500, json: { error: 'boom' } });
      },
    });
    await page.goto('/');
    await expect(page.locator('.obs-photo-card').first()).toBeVisible();
    const removeButtons = page.getByRole('button', { name: 'Убрать с обложки' });
    const removeBefore = await removeButtons.count();

    await page.getByRole('button', { name: /открыть фото/i }).first().hover();
    await page.getByRole('button', { name: 'Сделать обложкой папки' }).first().click();

    await expect(page.getByRole('alert').filter({ hasText: 'Не удалось изменить обложку' })).toBeVisible();
    await expect(removeButtons).toHaveCount(removeBefore);
    expect(coverPosts).toBe(1);
  });

  test('500 on delete restores pending photos and reports an error', async ({ page, request }) => {
    const listing = await loadListing(request);
    await mockDirMeta(page, { covers: [listing.photos[0].path] });
    await page.route('**/api/photos/delete', (route) =>
      route.fulfill({ status: 500, json: { error: 'boom' } }),
    );
    await page.goto('/');
    const cards = page.locator('.obs-photo-card');
    await expect(cards.first()).toBeVisible();
    const before = await cards.count();

    await markFirstVisibleForDelete(page);
    await expect(cards).toHaveCount(before - 1);
    const confirm = page.getByRole('button', { name: 'Удалить навсегда' });
    await expect(confirm).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await confirm.click();

    await expect(page.getByRole('alert').filter({ hasText: 'Не удалось удалить фото' })).toBeVisible();
    await expect(cards).toHaveCount(before);
    await expect(page.getByRole('button', { name: 'Удалить навсегда' })).toHaveCount(0);
  });

  test('partial delete reloads the listing and reports the failure', async ({ page, request }) => {
    const listing = await loadListing(request);
    expect(listing.photos.length).toBeGreaterThanOrEqual(2);
    await mockDirMeta(page, { covers: [listing.photos[0].path] });
    let currentListing = listing;
    let requestedPaths: string[] = [];
    await page.route('**/api/photos', (route) => route.fulfill({ json: currentListing }));
    await page.route('**/api/photos/delete', (route) => {
      const body = route.request().postDataJSON() as { paths: string[] };
      requestedPaths = body.paths;
      const deleted = new Set([body.paths[0]]);
      currentListing = {
        ...listing,
        photos: listing.photos.filter((photo) => !deleted.has(photo.path)),
      };
      return route.fulfill({
        json: { success: true, deleted: 1, errors: body.paths.length - 1 },
      });
    });
    await page.goto('/');
    const cards = page.locator('.obs-photo-card');
    await expect(cards.first()).toBeVisible();
    const before = await cards.count();

    await markFirstVisibleForDelete(page);
    await markFirstVisibleForDelete(page);
    const confirm = page.getByRole('button', { name: 'Удалить навсегда' });
    await expect(confirm).toBeVisible();
    page.once('dialog', (dialog) => dialog.accept());
    await confirm.click();

    await expect(page.getByRole('alert').filter({ hasText: 'Не удалось удалить' })).toBeVisible();
    await expect(cards).toHaveCount(before - 1);
    await expect(page.getByRole('button', { name: 'Удалить навсегда' })).toHaveCount(0);
    expect(requestedPaths).toHaveLength(2);
  });
});
