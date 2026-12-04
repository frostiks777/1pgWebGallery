import { NextRequest, NextResponse } from 'next/server';
import { isAuthRequired, validateAuthCookie, checkPassword, buildAuthCookie, buildLogoutCookie } from '@/lib/auth';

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
    return NextResponse.json({ authenticated: true, required: false });
  }
  const authenticated = validateAuthCookie(req);
  return NextResponse.json({ authenticated, required: true });
}

export async function POST(req: NextRequest) {
  const { ip, ua } = getClientInfo(req);
  const timestamp = new Date().toISOString();

  if (!isAuthRequired()) {
    return NextResponse.json({ success: true });
  }

  let body: { password?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, error: 'Invalid request' }, { status: 400 });
  }

  const password = body.password ?? '';
  const ok = checkPassword(password);

  if (ok) {
    console.info(`[AUTH SUCCESS] IP: ${ip} | UA: ${ua} | ${timestamp}`);
    const proto = req.headers.get('x-forwarded-proto');
    const isSecure = proto === 'https' || req.url.startsWith('https');
    const cookie = buildAuthCookie(isSecure);
    const res = NextResponse.json({ success: true });
    res.cookies.set(cookie.name, cookie.value, cookie.options as Parameters<typeof res.cookies.set>[2]);
    return res;
  } else {
    console.warn(`[AUTH FAILURE] IP: ${ip} | UA: ${ua} | ${timestamp}`);
    return NextResponse.json({ success: false, error: 'Invalid password' }, { status: 401 });
  }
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
