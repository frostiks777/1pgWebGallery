import { NextRequest, NextResponse } from 'next/server';
import { isAuthRequired, validateAuthCookie, checkPassword, buildAuthCookie, buildLogoutCookie } from '@/lib/auth';
import { readAuthCredentials } from '@/lib/auth-store';
import { verifyTotpCode } from '@/lib/totp';

function getClientInfo(req: NextRequest): { ip: string; ua: string } {
  // Match src/proxy.ts getClientIp (#253): trust X-Real-IP from nginx first,
  // then the rightmost X-Forwarded-For hop, so auth logs cannot be spoofed.
  const realIp = req.headers.get('x-real-ip')?.trim();
  let ip = realIp || 'unknown';
  if (!realIp) {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) {
      const hops = forwarded.split(',').map((h) => h.trim()).filter(Boolean);
      if (hops.length > 0) ip = hops[hops.length - 1];
    }
  }
  const ua = req.headers.get('user-agent') ?? 'unknown';
  return { ip, ua };
}

export async function GET(req: NextRequest) {
  if (!isAuthRequired()) {
    return NextResponse.json({ authenticated: true, required: false, totpEnabled: false, passkeyCount: 0 });
  }
  const authenticated = validateAuthCookie(req);
  const creds = await readAuthCredentials();
  return NextResponse.json({
    authenticated,
    required: true,
    totpEnabled: Boolean(creds.totp?.enabled),
    passkeyCount: creds.passkeys.length,
  });
}

export async function POST(req: NextRequest) {
  const { ip, ua } = getClientInfo(req);
  const timestamp = new Date().toISOString();

  if (!isAuthRequired()) {
    return NextResponse.json({ success: true });
  }

  let body: { password?: string; totpCode?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request' }, { status: 400 });
  }

  const password = body.password ?? '';
  const passwordOk = checkPassword(password);
  if (!passwordOk) {
    console.warn(`[AUTH FAILURE] IP: ${ip} | UA: ${ua} | ${timestamp}`);
    return NextResponse.json({ success: false, error: 'Неверный пароль' }, { status: 401 });
  }

  const creds = await readAuthCredentials();
  if (creds.totp?.enabled) {
    const totpCode = body.totpCode ?? '';
    if (!verifyTotpCode(creds.totp.secret, totpCode)) {
      console.warn(`[AUTH FAILURE] IP: ${ip} | UA: ${ua} | reason=totp | ${timestamp}`);
      return NextResponse.json({ success: false, error: 'Неверный код 2FA' }, { status: 401 });
    }
  }

  console.info(`[AUTH SUCCESS] IP: ${ip} | UA: ${ua} | ${timestamp}`);
  const proto = req.headers.get('x-forwarded-proto');
  const isSecure = proto === 'https' || req.url.startsWith('https');
  const cookie = buildAuthCookie(isSecure);
  const res = NextResponse.json({ success: true });
  res.cookies.set(cookie.name, cookie.value, cookie.options as Parameters<typeof res.cookies.set>[2]);
  return res;
}

export async function DELETE(req: NextRequest) {
  const { ip, ua } = getClientInfo(req);
  const timestamp = new Date().toISOString();
  console.info(`[AUTH LOGOUT] IP: ${ip} | UA: ${ua} | ${timestamp}`);
  const proto = req.headers.get('x-forwarded-proto');
  const isSecure = proto === 'https' || req.url.startsWith('https');
  const cookie = buildLogoutCookie(isSecure);
  const res = NextResponse.json({ success: true });
  res.cookies.set(cookie.name, cookie.value, cookie.options as Parameters<typeof res.cookies.set>[2]);
  return res;
}
