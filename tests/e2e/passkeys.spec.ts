import { test, expect } from '@playwright/test';
import type { NextRequest } from 'next/server';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';

const PASSWORD = 'passkey-test-password';

function validCookieToken(): string {
  const salt = process.env.WEBDAV_URL ?? 'gallery-salt';
  return createHash('sha256').update(`${salt}:${PASSWORD}`).digest('hex');
}

function makeReq(url: string, opts: { cookie?: string; body?: unknown; host?: string } = {}): NextRequest {
  const parsed = new URL(url);
  return {
    url,
    nextUrl: parsed,
    headers: new Headers({
      host: opts.host ?? parsed.host,
      'x-real-ip': '127.0.0.1',
      'x-forwarded-proto': parsed.protocol.replace(':', ''),
    }),
    cookies: {
      get: (name: string) => (name === 'gallery-auth' && opts.cookie ? { value: opts.cookie } : undefined),
    },
    json: async () => opts.body ?? {},
  } as unknown as NextRequest;
}

test.describe('Passkeys / WebAuthn (#289)', () => {
  test('anonymous management endpoints return 401', async () => {
    const prevPass = process.env.WEBDAV_LOGON_PASSWORD;
    process.env.WEBDAV_LOGON_PASSWORD = PASSWORD;
    try {
      const route = await import('../../src/app/api/auth/passkey/route');
      expect((await route.GET(makeReq('http://localhost:3100/api/auth/passkey'))).status).toBe(401);
      expect(
        (await route.POST(makeReq('http://localhost:3100/api/auth/passkey', { body: { action: 'register-options' } })))
          .status,
      ).toBe(401);
      expect(
        (await route.DELETE(makeReq('http://localhost:3100/api/auth/passkey', { body: { id: 'x' } }))).status,
      ).toBe(401);
    } finally {
      if (prevPass === undefined) delete process.env.WEBDAV_LOGON_PASSWORD;
      else process.env.WEBDAV_LOGON_PASSWORD = prevPass;
    }
  });

  test('registers a Passkey via Chromium Virtual Authenticator, logs in with it, and deletes it', async ({
    page,
    context,
  }) => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gallery-passkey-'));
    const prevPass = process.env.WEBDAV_LOGON_PASSWORD;
    const prevCache = process.env.CACHE_DIR;
    process.env.WEBDAV_LOGON_PASSWORD = PASSWORD;
    process.env.CACHE_DIR = tmpDir;

    const cdp = await context.newCDPSession(page);
    await cdp.send('WebAuthn.enable');
    const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
      options: {
        protocol: 'ctap2',
        transport: 'internal',
        hasResidentKey: true,
        hasUserVerification: true,
        isUserVerified: true,
        automaticPresenceSimulation: true,
      },
    });

    try {
      const passkeyRoute = await import('../../src/app/api/auth/passkey/route');
      const cookie = validCookieToken();
      let authed = true;

      await page.route('**/api/auth', async (route) => {
        const method = route.request().method();
        if (method === 'GET') {
          const listRes = await passkeyRoute.GET(makeReq('http://localhost:3100/api/auth/passkey', { cookie }));
          const listData = (await listRes.json()) as { passkeys: unknown[] };
          return route.fulfill({
            json: {
              authenticated: authed,
              required: true,
              totpEnabled: false,
              passkeyCount: listData.passkeys.length,
            },
          });
        }
        if (method === 'DELETE') {
          authed = false;
          return route.fulfill({ json: { success: true } });
        }
        return route.continue();
      });

      await page.route('**/api/auth/totp', (route) => route.fulfill({ json: { enabled: false, enabledAt: null } }));

      await page.route('**/api/auth/passkey', async (route) => {
        const req = route.request();
        const method = req.method();
        const body = method === 'GET' ? undefined : req.postDataJSON();
        const mockReq = makeReq(req.url(), { cookie: authed ? cookie : undefined, body });
        const res =
          method === 'GET'
            ? await passkeyRoute.GET(mockReq)
            : method === 'DELETE'
              ? await passkeyRoute.DELETE(mockReq)
              : await passkeyRoute.POST(mockReq);
        const text = await res.text();
        if (method === 'POST' && body?.action === 'login-verify' && res.status === 200) {
          authed = true;
        }
        return route.fulfill({
          status: res.status,
          contentType: 'application/json',
          body: text,
        });
      });

      await page.goto('/');
      await expect(page.locator('.obs-photo-card').first()).toBeVisible();

      // Open Security modal and register a Passkey on the virtual authenticator.
      await page.getByRole('button', { name: 'Безопасность' }).click();
      await expect(page.getByRole('dialog', { name: 'Безопасность' })).toBeVisible();
      await page.getByLabel('Название Passkey').fill('Test MacBook');
      await page.getByRole('button', { name: 'Привязать' }).click();
      await expect(page.getByText('Test MacBook')).toBeVisible();
      await page.getByRole('button', { name: 'Закрыть' }).click();

      // Logout -> reload AuthGate -> login with Passkey in 1 click!
      await page.getByRole('button', { name: 'Выйти' }).click();
      await page.reload();
      await expect(page.getByRole('button', { name: 'Войти по Passkey' })).toBeVisible();
      await page.getByRole('button', { name: 'Войти по Passkey' }).click();
      await expect(page.locator('.obs-photo-card').first()).toBeVisible();

      // Open Security modal via mobile drawer (390×844) to verify MobileMenuSheet
      // closes and does not trap focus/pointer-events on mobile Chrome: delete
      // the desktop key first (same virtual authenticator is in excludeCredentials),
      // then type and register a mobile key.
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByLabel('Открыть меню').click();
      await page.getByRole('dialog').getByRole('button', { name: 'Безопасность' }).click();
      await expect(page.getByRole('dialog', { name: 'Безопасность' })).toBeVisible();
      await page.getByRole('button', { name: 'Удалить Passkey Test MacBook' }).click();
      await expect(page.getByText('Test MacBook')).toHaveCount(0);
      await page.getByLabel('Название Passkey').fill('Android Chrome');
      await page.getByRole('button', { name: 'Привязать' }).click();
      await expect(page.getByText('Android Chrome')).toBeVisible();
    } finally {
      await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }).catch(() => {});
      if (prevPass === undefined) delete process.env.WEBDAV_LOGON_PASSWORD;
      else process.env.WEBDAV_LOGON_PASSWORD = prevPass;
      if (prevCache === undefined) delete process.env.CACHE_DIR;
      else process.env.CACHE_DIR = prevCache;
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
