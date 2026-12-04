import { NextRequest, NextResponse } from 'next/server';
import { isAuthRequired, validateAuthCookie } from '@/lib/auth';

// ─────────────────────────────────────────────────────────────────────────────
// In-memory rate limiter (resets on server restart).
// For multi-instance deployments, replace with Redis/Upstash.
// ─────────────────────────────────────────────────────────────────────────────

const rateMap = new Map<string, { count: number; ts: number }>();
const authRateMap = new Map<string, { count: number; ts: number }>();
const RATE_LIMIT      = parseInt(process.env.API_RATE_LIMIT      || '3000',  10); // requests per window
const AUTH_RATE_LIMIT = parseInt(process.env.API_AUTH_RATE_LIMIT || '10',    10); // login attempts per window
const RATE_WINDOW     = parseInt(process.env.API_RATE_WINDOW     || '60000', 10); // ms (default: 1 min)

// How many IPs we keep before sweeping the entries whose window has rolled
// over. Without it the map grows by one entry per new IP for as long as the
// process lives — a slow leak on a ~800 MB box that is never restarted.
const RATE_MAP_MAX = parseInt(process.env.API_RATE_MAP_MAX || '10000', 10);

/**
 * Drop entries past their window, then enforce RATE_MAP_MAX as a hard ceiling
 * by evicting the oldest entries if a flood of distinct IPs arrives inside a
 * single window (#253).
 */
function sweepMap(map: Map<string, { count: number; ts: number }>, now: number): void {
  if (map.size <= RATE_MAP_MAX) return;
  const cutoff = now - RATE_WINDOW;
  for (const [ip, entry] of map) {
    if (entry.ts < cutoff) map.delete(ip);
  }
  if (map.size <= RATE_MAP_MAX) return;
  for (const ip of map.keys()) {
    map.delete(ip);
    if (map.size <= RATE_MAP_MAX) break;
  }
}

function checkBucket(
  map: Map<string, { count: number; ts: number }>,
  ip: string,
  limit: number,
): boolean {
  const now   = Date.now();
  const entry = map.get(ip) ?? { count: 0, ts: now };
  if (now - entry.ts > RATE_WINDOW) {
    entry.count = 0;
    entry.ts    = now;
  }
  entry.count++;
  map.set(ip, entry);
  // Sweep after the write: the current IP's entry was just refreshed, so it is
  // never the one deleted.
  sweepMap(map, now);
  return entry.count <= limit;
}

/**
 * Resolve the client IP from the trusted proxy hop (#253).
 *
 * nginx sets X-Real-IP from $remote_addr and appends $remote_addr to
 * X-Forwarded-For ($proxy_add_x_forwarded_for). Reading the first hop of
 * X-Forwarded-For let any client spoof an arbitrary IP and bypass the limiter.
 */
function getClientIp(req: NextRequest): string {
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;
  const forwarded = req.headers.get('x-forwarded-for');
  if (forwarded) {
    const hops = forwarded.split(',').map((h) => h.trim()).filter(Boolean);
    if (hops.length > 0) return hops[hops.length - 1];
  }
  return 'unknown';
}

// ─────────────────────────────────────────────────────────────────────────────
// Optional Bearer-token authentication.
// Set API_SECRET_TOKEN in .env to enable. Leave unset to keep the API open
// (suitable for fully private / intranet deployments protected at network level).
// ─────────────────────────────────────────────────────────────────────────────

function hasValidApiBearer(req: NextRequest): boolean {
  const apiToken = process.env.API_SECRET_TOKEN;
  if (!apiToken) return false;

  const authHeader = req.headers.get('authorization');
  if (!authHeader?.startsWith('Bearer ')) return false;

  const provided = authHeader.slice(7);
  // Constant-time comparison to prevent timing-based token enumeration
  if (provided.length !== apiToken.length) return false;
  let diff = 0;
  for (let i = 0; i < provided.length; i++) {
    diff |= provided.charCodeAt(i) ^ apiToken.charCodeAt(i);
  }
  return diff === 0;
}

function checkApiAuth(req: NextRequest): boolean {
  const apiToken = process.env.API_SECRET_TOKEN;
  if (!apiToken) return true; // auth disabled when no token is configured
  return hasValidApiBearer(req);
}

// ─────────────────────────────────────────────────────────────────────────────
// Proxy entry point (Next.js 16 — replaces middleware.ts)
// ─────────────────────────────────────────────────────────────────────────────

export function proxy(req: NextRequest) {
  const ip = getClientIp(req);

  // Tight per-IP throttle on auth mutations (#253, #289): covers /api/auth and
  // upcoming /api/auth/* (TOTP/Passkey) so brute-force stays capped at 10/min.
  const isAuthPost =
    (req.nextUrl.pathname === '/api/auth' || req.nextUrl.pathname.startsWith('/api/auth/')) &&
    req.method === 'POST';
  if (isAuthPost && !checkBucket(authRateMap, ip, AUTH_RATE_LIMIT)) {
    return NextResponse.json(
      { error: 'Too Many Requests' },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  }

  // Exempt on purpose: one gallery page pulls dozens of thumbnails through this
  // route, so a per-IP budget trips on ordinary browsing — the "Too Many
  // Requests" failure 24be971 fixed (same commit raised the default 300 -> 3000).
  // Only GET is exempt: POST /api/images/generate starts heavy background work
  // and must stay rate-limited (#92/#116).
  const isImageGetRequest =
    req.nextUrl.pathname.startsWith('/api/images') && req.method === 'GET';

  if (!isImageGetRequest && !checkBucket(rateMap, ip, RATE_LIMIT)) {
    return NextResponse.json(
      { error: 'Too Many Requests' },
      { status: 429, headers: { 'Retry-After': '60' } },
    );
  }

  // Public on purpose: an external monitor must not hold API_SECRET_TOKEN, and
  // the body carries only booleans (see src/app/api/health/route.ts). The rate
  // limit above still applies, so the exemption is auth-only.
  const isHealthRequest = req.nextUrl.pathname === '/api/health';

  if (!isHealthRequest && !checkApiAuth(req)) {
    return NextResponse.json(
      { error: 'Unauthorized' },
      { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } },
    );
  }

  // Full-site session gate (#289): when WEBDAV_LOGON_PASSWORD is set, every
  // data route requires a valid gallery-auth cookie (or API_SECRET_TOKEN for
  // headless cron jobs such as nightly /api/video-transcode). Only /api/health
  // and /api/auth* stay reachable anonymously.
  const isAuthRoute =
    req.nextUrl.pathname === '/api/auth' || req.nextUrl.pathname.startsWith('/api/auth/');
  if (isAuthRequired() && !isHealthRequest && !isAuthRoute && !hasValidApiBearer(req) && !validateAuthCookie(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: '/api/:path*',
};
