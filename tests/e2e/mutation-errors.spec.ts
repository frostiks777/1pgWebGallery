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

  test('partial delete does not overwrite the listing after switching folders', async ({
    page,
  }) => {
    const rootPhotos = [
      {
        name: 'root-1.jpg',
        path: '/demo-photos/01_mountain_sunset.jpg',
        lastModified: '2025-01-01T10:00:00.000Z',
        size: 100,
        mimeType: 'image/jpeg',
      },
      {
        name: 'root-2.jpg',
        path: '/demo-photos/02_tropical_beach.jpg',
        lastModified: '2025-02-01T10:00:00.000Z',
        size: 100,
        mimeType: 'image/jpeg',
      },
    ];
    const otherPhotos = [
      {
        name: 'other-1.jpg',
        path: '/demo-photos/03_enchanted_forest.jpg',
        lastModified: '2025-03-01T10:00:00.000Z',
        size: 100,
        mimeType: 'image/jpeg',
      },
    ];

    await page.route('**/api/folders**', (route) => {
      const p = new URL(route.request().url()).searchParams.get('path') ?? '';
      return route.fulfill({
        json: {
          success: true,
          folders:
            p === ''
              ? [{ name: 'Other', path: 'Other', lastModified: '2025-01-01T00:00:00.000Z', previewPhotos: [] }]
              : [],
        },
      });
    });
    await mockDirMeta(page, { covers: [rootPhotos[0].path] });
    await page.route('**/api/photos**', (route) => {
      const url = new URL(route.request().url());
      if (url.pathname.endsWith('/delete')) return route.fallback();
      const p = url.searchParams.get('path') ?? '';
      return route.fulfill({
        json: {
          success: true,
          mode: 'webdav',
          photos: p === '' ? rootPhotos : otherPhotos,
        },
      });
    });

    let releaseDelete!: () => void;
    const deleteGate = new Promise<void>((resolve) => {
      releaseDelete = resolve;
    });
    let deletedDir: string | undefined;
    await page.route('**/api/photos/delete', async (route) => {
      const body = route.request().postDataJSON() as { paths: string[]; dir: string };
      deletedDir = body.dir;
      await deleteGate;
      return route.fulfill({
        json: { success: true, deleted: 1, errors: body.paths.length - 1 },
      });
    });

    await page.goto('/');
    const cards = page.locator('.obs-photo-card');
    await expect(cards).toHaveCount(2);

    await markFirstVisibleForDelete(page);
    await markFirstVisibleForDelete(page);
    const confirm = page.getByRole('button', { name: 'Удалить навсегда' });
    await expect(confirm).toBeVisible();
    const deleteRequest = page.waitForRequest(
      (req) => req.method() === 'POST' && req.url().includes('/api/photos/delete'),
    );
    page.once('dialog', (dialog) => dialog.accept());
    await confirm.click();
    await deleteRequest;

    // The user leaves the root folder while the slow delete is still in flight.
    await page.getByRole('button', { name: 'Other' }).click();
    await expect(cards).toHaveCount(1);

    releaseDelete();
    await expect(page.getByRole('alert').filter({ hasText: 'Удалено 1 из 2' })).toBeVisible();
    await expect(cards).toHaveCount(1);
    expect(deletedDir).toBe('');
  });

  test('show-all response from the previous folder does not clear the new folder hidden list', async ({
    page,
  }) => {
    const rootPhotos = [
      {
        name: 'root-hidden.jpg',
        path: '/demo-photos/01_mountain_sunset.jpg',
        lastModified: '2025-01-01T10:00:00.000Z',
        size: 100,
        mimeType: 'image/jpeg',
      },
      {
        name: 'root-visible.jpg',
        path: '/demo-photos/02_tropical_beach.jpg',
        lastModified: '2025-02-01T10:00:00.000Z',
        size: 100,
        mimeType: 'image/jpeg',
      },
    ];
    const otherPhotos = [
      {
        name: 'other-hidden.jpg',
        path: '/demo-photos/03_enchanted_forest.jpg',
        lastModified: '2025-03-01T10:00:00.000Z',
        size: 100,
        mimeType: 'image/jpeg',
      },
    ];

    await page.route('**/api/folders**', (route) => {
      const p = new URL(route.request().url()).searchParams.get('path') ?? '';
      return route.fulfill({
        json: {
          success: true,
          folders:
            p === ''
              ? [{ name: 'Other', path: 'Other', lastModified: '2025-01-01T00:00:00.000Z', previewPhotos: [] }]
              : [],
        },
      });
    });
    await mockDirMeta(page, { covers: [rootPhotos[0].path] });
    await page.route('**/api/photos**', (route) => {
      const p = new URL(route.request().url()).searchParams.get('path') ?? '';
      return route.fulfill({
        json: {
          success: true,
          mode: 'webdav',
          photos: p === '' ? rootPhotos : otherPhotos,
        },
      });
    });

    let releaseHidden!: () => void;
    const hiddenGate = new Promise<void>((resolve) => {
      releaseHidden = resolve;
    });
    let patchedDir: string | undefined;
    await page.route('**/api/hidden**', async (route) => {
      const request = route.request();
      if (request.method() === 'GET') {
        const dir = new URL(request.url()).searchParams.get('dir') ?? '';
        return route.fulfill({
          json: { paths: dir === '' ? [rootPhotos[0].path] : [otherPhotos[0].path] },
        });
      }
      const body = request.postDataJSON() as { dir: string };
      patchedDir = body.dir;
      await hiddenGate;
      return route.fulfill({ json: { success: true } });
    });

    await page.goto('/');
    const cards = page.locator('.obs-photo-card');
    await expect(cards).toHaveCount(1);
    const showAll = page.getByRole('button', { name: /Показать 1 скрытых фото/ });
    await expect(showAll).toBeVisible();

    const patchRequest = page.waitForRequest(
      (req) => req.method() === 'PATCH' && req.url().includes('/api/hidden'),
    );
    await showAll.click();
    await patchRequest;

    const otherHidden = page.waitForResponse(
      (res) =>
        res.request().method() === 'GET' &&
        res.url().includes('/api/hidden') &&
        res.url().includes('dir=Other'),
    );
    await page.getByRole('button', { name: 'Other' }).click();
    await otherHidden;
    await expect(cards).toHaveCount(0);
    await expect(showAll).toBeVisible();

    const patchResponse = page.waitForResponse(
      (res) => res.request().method() === 'PATCH' && res.url().includes('/api/hidden'),
    );
    releaseHidden();
    await patchResponse;
    await page.waitForTimeout(200);
    await expect(cards).toHaveCount(0);
    await expect(showAll).toBeVisible();
    expect(patchedDir).toBe('');
  });

  test('stale folders response from the previous folder does not replace the new folder list', async ({
    page,
  }) => {
    const folder = (name: string) => ({
      name,
      path: name,
      lastModified: '2025-01-01T00:00:00.000Z',
      previewPhotos: [],
    });
    let releaseAFolders!: () => void;
    const aFoldersGate = new Promise<void>((resolve) => {
      releaseAFolders = resolve;
    });
    let signalAFoldersStarted!: () => void;
    const aFoldersStarted = new Promise<void>((resolve) => {
      signalAFoldersStarted = resolve;
    });

    await page.route('**/api/folders**', async (route) => {
      const p = new URL(route.request().url()).searchParams.get('path') ?? '';
      if (p === 'Alpha') {
        signalAFoldersStarted();
        await aFoldersGate;
        return route.fulfill({ json: { success: true, folders: [folder('StaleFromA')] } });
      }
      const folders =
        p === '' ? [folder('Alpha'), folder('Beta')] : p === 'Beta' ? [folder('SubB')] : [];
      return route.fulfill({ json: { success: true, folders } });
    });
    await mockDirMeta(page, { covers: [] });
    await page.route('**/api/photos**', (route) =>
      route.fulfill({ json: { success: true, mode: 'webdav', photos: [] } }),
    );

    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Alpha', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Alpha', exact: true }).click();
    await aFoldersStarted;

    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Beta', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Beta', exact: true }).click();
    await expect(page.getByRole('button', { name: 'SubB', exact: true })).toBeVisible();

    releaseAFolders();
    await page.waitForTimeout(200);
    await expect(page.getByRole('button', { name: 'SubB', exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'StaleFromA', exact: true })).toHaveCount(0);
  });

  test('stale metadata response from the previous folder does not hide photos in the new folder', async ({
    page,
  }) => {
    const photo = {
      name: 'shared.jpg',
      path: '/demo-photos/01_mountain_sunset.jpg',
      lastModified: '2025-01-01T10:00:00.000Z',
      size: 100,
      mimeType: 'image/jpeg',
    };

    await page.route('**/api/folders**', (route) => {
      const p = new URL(route.request().url()).searchParams.get('path') ?? '';
      return route.fulfill({
        json: {
          success: true,
          folders:
            p === ''
              ? [{ name: 'Other', path: 'Other', lastModified: '2025-01-01T00:00:00.000Z', previewPhotos: [] }]
              : [],
        },
      });
    });
    await mockDirMeta(page, { covers: [photo.path] });
    await page.route('**/api/photos**', (route) =>
      route.fulfill({ json: { success: true, mode: 'webdav', photos: [photo] } }),
    );

    let releaseRootHidden!: () => void;
    const rootHiddenGate = new Promise<void>((resolve) => {
      releaseRootHidden = resolve;
    });
    let signalRootHiddenStarted!: () => void;
    const rootHiddenStarted = new Promise<void>((resolve) => {
      signalRootHiddenStarted = resolve;
    });
    await page.route('**/api/hidden**', async (route) => {
      const request = route.request();
      if (request.method() === 'GET') {
        const dir = new URL(request.url()).searchParams.get('dir') ?? '';
        if (dir === '') {
          signalRootHiddenStarted();
          await rootHiddenGate;
          return route.fulfill({ json: { paths: [photo.path] } }).catch(() => undefined);
        }
        return route.fulfill({ json: { paths: [] } });
      }
      return route.fulfill({ json: { success: true } });
    });

    await page.goto('/');
    await rootHiddenStarted;
    const cards = page.locator('.obs-photo-card');
    await expect(cards).toHaveCount(1);

    const otherHidden = page.waitForResponse(
      (res) =>
        res.request().method() === 'GET' &&
        new URL(res.url()).pathname === '/api/hidden' &&
        new URL(res.url()).searchParams.get('dir') === 'Other',
    );
    await page.getByRole('button', { name: 'Other' }).click();
    await otherHidden;
    await expect(cards).toHaveCount(1);

    releaseRootHidden();
    await page.waitForTimeout(200);
    await expect(cards).toHaveCount(1);
  });

  test('slow metadata GET started before a hide mutation does not resurrect the photo', async ({
    page,
  }) => {
    const hiddenPhoto = {
      name: 'slow-metadata-hidden.jpg',
      path: '/demo-photos/01_mountain_sunset.jpg',
      lastModified: '2025-01-01T10:00:00.000Z',
      size: 100,
      mimeType: 'image/jpeg',
    };
    const visiblePhoto = {
      name: 'slow-metadata-visible.jpg',
      path: '/demo-photos/02_tropical_beach.jpg',
      lastModified: '2025-02-01T10:00:00.000Z',
      size: 100,
      mimeType: 'image/jpeg',
    };

    await page.route('**/api/folders**', (route) =>
      route.fulfill({ json: { success: true, folders: [] } }),
    );
    await mockDirMeta(page, { covers: [visiblePhoto.path] });
    await page.route('**/api/photos**', (route) =>
      route.fulfill({ json: { success: true, mode: 'webdav', photos: [hiddenPhoto, visiblePhoto] } }),
    );

    let releaseHiddenGet!: () => void;
    const hiddenGetGate = new Promise<void>((resolve) => {
      releaseHiddenGet = resolve;
    });
    let signalHiddenGetStarted!: () => void;
    const hiddenGetStarted = new Promise<void>((resolve) => {
      signalHiddenGetStarted = resolve;
    });
    await page.route('**/api/hidden**', async (route) => {
      const request = route.request();
      if (request.method() === 'GET') {
        signalHiddenGetStarted();
        await hiddenGetGate;
        return route.fulfill({ json: { paths: [] } });
      }
      return route.fulfill({ json: { success: true } });
    });

    await page.goto('/');
    await hiddenGetStarted;
    const cards = page.locator('.obs-photo-card');
    await expect(cards).toHaveCount(2);

    await page.getByRole('button', { name: /открыть фото/i }).first().hover();
    await page.getByRole('button', { name: 'Скрыть фото' }).first().click();
    await expect(cards).toHaveCount(1);
    const showAll = page.getByRole('button', { name: /Показать 1 скрытых фото/ });
    await expect(showAll).toBeVisible();

    const hiddenGetResponse = page.waitForResponse(
      (res) =>
        res.request().method() === 'GET' && new URL(res.url()).pathname === '/api/hidden',
    );
    releaseHiddenGet();
    await hiddenGetResponse;
    await page.waitForTimeout(200);
    await expect(cards).toHaveCount(1);
    await expect(showAll).toBeVisible();
  });

  test('stale A -> B -> A listing does not replace the newer visit to A', async ({ page }) => {
    const photo = (name: string, path: string) => ({
      name,
      path,
      lastModified: '2025-01-01T10:00:00.000Z',
      size: 100,
      mimeType: 'image/jpeg',
    });
    const staleA = photo('stale-a.jpg', '/demo-photos/01_mountain_sunset.jpg');
    const freshA = photo('fresh-a.jpg', '/demo-photos/02_tropical_beach.jpg');
    const betaPhoto = photo('beta.jpg', '/demo-photos/03_enchanted_forest.jpg');

    await page.route('**/api/folders**', (route) => {
      const p = new URL(route.request().url()).searchParams.get('path') ?? '';
      return route.fulfill({
        json: {
          success: true,
          folders:
            p === ''
              ? [
                  { name: 'Alpha', path: 'Alpha', lastModified: '2025-01-01T00:00:00.000Z', previewPhotos: [] },
                  { name: 'Beta', path: 'Beta', lastModified: '2025-01-01T00:00:00.000Z', previewPhotos: [] },
                ]
              : [],
        },
      });
    });
    await mockDirMeta(page, { covers: [staleA.path] });

    let releaseFirstAlpha!: () => void;
    const firstAlphaGate = new Promise<void>((resolve) => {
      releaseFirstAlpha = resolve;
    });
    let signalFirstAlphaStarted!: () => void;
    const firstAlphaStarted = new Promise<void>((resolve) => {
      signalFirstAlphaStarted = resolve;
    });
    let alphaVisits = 0;
    await page.route('**/api/photos**', async (route) => {
      const p = new URL(route.request().url()).searchParams.get('path') ?? '';
      if (p === 'Alpha') {
        alphaVisits += 1;
        if (alphaVisits === 1) {
          signalFirstAlphaStarted();
          await firstAlphaGate;
          return route.fulfill({ json: { success: true, mode: 'webdav', photos: [staleA] } });
        }
        return route.fulfill({ json: { success: true, mode: 'webdav', photos: [freshA] } });
      }
      const photos = p === 'Beta' ? [betaPhoto] : [];
      return route.fulfill({ json: { success: true, mode: 'webdav', photos } });
    });

    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Alpha', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Alpha', exact: true }).click();
    await firstAlphaStarted;

    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Beta', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Beta', exact: true }).click();
    await expect(page.getByRole('button', { name: /beta\.jpg/ })).toBeVisible();

    await page.getByRole('button', { name: 'Home', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Alpha', exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Alpha', exact: true }).click();
    await expect(page.getByRole('button', { name: /fresh-a\.jpg/ })).toBeVisible();

    const firstAlphaResponse = page.waitForResponse((res) => {
      const url = new URL(res.url());
      return url.pathname === '/api/photos' && url.searchParams.get('path') === 'Alpha';
    });
    releaseFirstAlpha();
    await firstAlphaResponse;
    await page.waitForTimeout(200);
    await expect(page.getByRole('button', { name: /fresh-a\.jpg/ })).toBeVisible();
    await expect(page.getByRole('button', { name: /stale-a\.jpg/ })).toHaveCount(0);
  });
});
