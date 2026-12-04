import { test, expect } from '@playwright/test';
import type { NextRequest } from 'next/server';
import { createHash } from 'crypto';

const PASSWORD = 'gate-secret-password';

function makeProxyReq(
  url: string,
  opts: { method?: string; cookie?: string; bearer?: string; ip?: string } = {},
): NextRequest {
  const headers = new Headers({ 'x-real-ip': opts.ip ?? `gate-${Date.now()}-${Math.random()}` });
  if (opts.bearer) headers.set('authorization', `Bearer ${opts.bearer}`);
  return {
    nextUrl: new URL(url),
    method: opts.method ?? 'GET',
    headers,
    cookies: {
      get: (name: string) => (name === 'gallery-auth' && opts.cookie ? { value: opts.cookie } : undefined),
    },
  } as unknown as NextRequest;
}

function validCookieToken(): string {
  const salt = process.env.WEBDAV_URL ?? 'gallery-salt';
  return createHash('sha256').update(`${salt}:${PASSWORD}`).digest('hex');
}

test.describe('full-site auth gate (#289)', () => {
  test('proxy blocks anonymous data APIs with 401 and allows health, auth, cookie, and bearer token', async () => {
    const prevPass = process.env.WEBDAV_LOGON_PASSWORD;
    const prevToken = process.env.API_SECRET_TOKEN;
    process.env.WEBDAV_LOGON_PASSWORD = PASSWORD;
    process.env.API_SECRET_TOKEN = 'cron-token';
    try {
      const { proxy } = await import('../../src/proxy');

      for (const path of [
        '/api/photos',
        '/api/folders',
        '/api/images?path=a.jpg&size=thumbnail',
        '/api/video-stream?path=a.mp4',
        '/api/focus',
      ]) {
        const anon = proxy(makeProxyReq(`http://localhost${path}`, { bearer: 'cron-token' }));
        expect(anon.status, `bearer should pass ${path}`).toBe(200);
      }

      // Without API_SECRET_TOKEN configured, browser session cookie alone gates data routes.
      delete process.env.API_SECRET_TOKEN;
      for (const path of [
        '/api/photos',
        '/api/folders',
        '/api/images?path=a.jpg&size=thumbnail',
        '/api/video-stream?path=a.mp4',
        '/api/focus',
      ]) {
        expect(proxy(makeProxyReq(`http://localhost${path}`)).status, `anon blocked on ${path}`).toBe(401);
        expect(
          proxy(makeProxyReq(`http://localhost${path}`, { cookie: validCookieToken() })).status,
          `cookie allowed on ${path}`,
        ).toBe(200);
      }

      // Public endpoints remain reachable anonymously.
      expect(proxy(makeProxyReq('http://localhost/api/health')).status).toBe(200);
      expect(proxy(makeProxyReq('http://localhost/api/auth')).status).toBe(200);
    } finally {
      if (prevPass === undefined) delete process.env.WEBDAV_LOGON_PASSWORD;
      else process.env.WEBDAV_LOGON_PASSWORD = prevPass;
      if (prevToken === undefined) delete process.env.API_SECRET_TOKEN;
      else process.env.API_SECRET_TOKEN = prevToken;
    }
  });

  test('DELETE /api/auth clears the gallery-auth cookie', async () => {
    const { DELETE } = await import('../../src/app/api/auth/route');
    const req = {
      url: 'https://ap-p-g.duckdns.org/api/auth',
      headers: new Headers({ 'x-real-ip': '127.0.0.1', 'x-forwarded-proto': 'https' }),
    } as unknown as NextRequest;

    const res = await DELETE(req);
    expect(res.status).toBe(200);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('gallery-auth=');
    expect(setCookie).toContain('Max-Age=0');
  });

  test('locks the UI behind AuthGate until login, fires zero data fetches while locked, and locks again on logout', async ({
    page,
  }) => {
    let authed = false;
    const blockedRequests: string[] = [];

    await page.route('**/api/auth', async (route) => {
      const method = route.request().method();
      if (method === 'GET') {
        return route.fulfill({ json: { authenticated: authed, required: true } });
      }
      if (method === 'POST') {
        const body = route.request().postDataJSON() as { password?: string };
        if (body.password === 'correct-pass') {
          authed = true;
          return route.fulfill({ json: { success: true } });
        }
        return route.fulfill({ status: 401, json: { success: false, error: 'Invalid password' } });
      }
      if (method === 'DELETE') {
        authed = false;
        return route.fulfill({ json: { success: true } });
      }
      return route.continue();
    });

    for (const pattern of [
      '**/api/photos**',
      '**/api/folders**',
      '**/api/covers**',
      '**/api/hidden**',
      '**/api/panoramas**',
      '**/api/focus**',
      '**/api/images/generate**',
    ]) {
      await page.route(pattern, async (route) => {
        if (!authed) {
          blockedRequests.push(route.request().url());
          return route.fulfill({ status: 401, json: { error: 'Unauthorized' } });
        }
        return route.continue();
      });
    }

    await page.goto('/');
    await expect(page.getByText('Вход в галерею')).toBeVisible();
    await expect(page.locator('.obs-photo-card')).toHaveCount(0);
    await page.waitForTimeout(300);
    expect(blockedRequests).toEqual([]);

    // Wrong password shows error and stays locked.
    await page.getByLabel('Пароль').fill('wrong');
    await page.getByRole('button', { name: 'Войти' }).click();
    await expect(page.getByText('Неверный пароль')).toBeVisible();
    expect(blockedRequests).toEqual([]);

    // Correct password unlocks the gallery.
    await page.getByLabel('Пароль').fill('correct-pass');
    await page.getByRole('button', { name: 'Войти' }).click();
    await expect(page.locator('.obs-photo-card').first()).toBeVisible();

    // Logout locks the gallery back to AuthGate.
    await page.getByRole('button', { name: 'Выйти' }).click();
    await expect(page.getByText('Вход в галерею')).toBeVisible();
    await expect(page.locator('.obs-photo-card')).toHaveCount(0);
  });
});
