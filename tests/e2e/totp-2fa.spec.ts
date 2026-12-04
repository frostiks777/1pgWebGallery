import { test, expect } from '@playwright/test';
import type { NextRequest } from 'next/server';
import { createHash } from 'crypto';
import { promises as fs } from 'fs';
import os from 'os';
import path from 'path';

const PASSWORD = 'totp-test-password';

function validCookieToken(): string {
  const salt = process.env.WEBDAV_URL ?? 'gallery-salt';
  return createHash('sha256').update(`${salt}:${PASSWORD}`).digest('hex');
}

function makeReq(url: string, opts: { cookie?: string; body?: unknown } = {}): NextRequest {
  return {
    url,
    nextUrl: new URL(url),
    headers: new Headers({ 'x-real-ip': '127.0.0.1', 'x-forwarded-proto': 'https' }),
    cookies: {
      get: (name: string) => (name === 'gallery-auth' && opts.cookie ? { value: opts.cookie } : undefined),
    },
    json: async () => opts.body ?? {},
  } as unknown as NextRequest;
}

test.describe('TOTP 2FA (#289)', () => {
  test('RFC 6238 TOTP generation and verification', async () => {
    const { generateTotpCode, verifyTotpCode, base32Encode } = await import('../../src/lib/totp');
    // RFC 6238 SHA1 test vector: ASCII "12345678901234567890" at T = 59s -> 287082 (6 digits)
    const secret = base32Encode(Buffer.from('12345678901234567890', 'ascii'));
    expect(generateTotpCode(secret, 59_000)).toBe('287082');
    expect(verifyTotpCode(secret, '287082', 1, 59_000)).toBe(true);
    expect(verifyTotpCode(secret, '000000', 1, 59_000)).toBe(false);
  });

  test('setup -> enable -> enforces TOTP on POST /api/auth -> disable', async () => {
    const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'gallery-totp-'));
    const prevPass = process.env.WEBDAV_LOGON_PASSWORD;
    const prevCache = process.env.CACHE_DIR;
    process.env.WEBDAV_LOGON_PASSWORD = PASSWORD;
    process.env.CACHE_DIR = tmpDir;

    try {
      const totpRoute = await import('../../src/app/api/auth/totp/route');
      const authRoute = await import('../../src/app/api/auth/route');
      const { generateTotpCode } = await import('../../src/lib/totp');
      const cookie = validCookieToken();

      // Anonymous access to /api/auth/totp is rejected with 401.
      expect((await totpRoute.GET(makeReq('http://localhost/api/auth/totp'))).status).toBe(401);

      // Setup returns a fresh secret + otpauth URI.
      const setupRes = await totpRoute.POST(
        makeReq('http://localhost/api/auth/totp', { cookie, body: { action: 'setup' } }),
      );
      expect(setupRes.status).toBe(200);
      const { secret, uri } = (await setupRes.json()) as { secret: string; uri: string };
      expect(secret.length).toBeGreaterThanOrEqual(16);
      expect(uri.startsWith('otpauth://totp/')).toBe(true);

      // Enable fails with wrong code, succeeds with valid code.
      const badEnable = await totpRoute.POST(
        makeReq('http://localhost/api/auth/totp', { cookie, body: { action: 'enable', secret, code: '000000' } }),
      );
      expect(badEnable.status).toBe(400);

      const validCode = generateTotpCode(secret);
      const okEnable = await totpRoute.POST(
        makeReq('http://localhost/api/auth/totp', { cookie, body: { action: 'enable', secret, code: validCode } }),
      );
      expect(okEnable.status).toBe(200);

      // GET /api/auth now reports totpEnabled: true.
      const statusData = (await (await authRoute.GET(makeReq('http://localhost/api/auth'))).json()) as {
        totpEnabled: boolean;
      };
      expect(statusData.totpEnabled).toBe(true);

      // POST /api/auth without totpCode fails with 401; with valid totpCode succeeds.
      const noCode = await authRoute.POST(
        makeReq('http://localhost/api/auth', { body: { password: PASSWORD } }),
      );
      expect(noCode.status).toBe(401);

      const withCode = await authRoute.POST(
        makeReq('http://localhost/api/auth', { body: { password: PASSWORD, totpCode: generateTotpCode(secret) } }),
      );
      expect(withCode.status).toBe(200);

      // Disable TOTP -> password-only login works again.
      expect((await totpRoute.DELETE(makeReq('http://localhost/api/auth/totp', { cookie }))).status).toBe(200);
      const afterDisable = await authRoute.POST(
        makeReq('http://localhost/api/auth', { body: { password: PASSWORD } }),
      );
      expect(afterDisable.status).toBe(200);
    } finally {
      if (prevPass === undefined) delete process.env.WEBDAV_LOGON_PASSWORD;
      else process.env.WEBDAV_LOGON_PASSWORD = prevPass;
      if (prevCache === undefined) delete process.env.CACHE_DIR;
      else process.env.CACHE_DIR = prevCache;
      await fs.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
