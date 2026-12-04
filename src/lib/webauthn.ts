import { randomBytes } from 'crypto';
import type { NextRequest } from 'next/server';

interface PendingChallenge {
  challenge: string;
  purpose: 'register' | 'login';
  expiresAt: number;
}

const CHALLENGE_TTL_MS = 5 * 60 * 1000;
const MAX_CHALLENGES = 1000;
const challenges = new Map<string, PendingChallenge>();

function sweepChallenges(now: number): void {
  if (challenges.size <= MAX_CHALLENGES) return;
  for (const [id, entry] of challenges) {
    if (entry.expiresAt <= now) challenges.delete(id);
  }
  while (challenges.size > MAX_CHALLENGES) {
    const oldest = challenges.keys().next().value;
    if (!oldest) break;
    challenges.delete(oldest);
  }
}

export function saveChallenge(challenge: string, purpose: 'register' | 'login'): string {
  const now = Date.now();
  const id = randomBytes(16).toString('base64url');
  challenges.set(id, { challenge, purpose, expiresAt: now + CHALLENGE_TTL_MS });
  sweepChallenges(now);
  return id;
}

export function consumeChallenge(id: string, purpose: 'register' | 'login'): string | null {
  const entry = challenges.get(id);
  if (!entry) return null;
  challenges.delete(id);
  if (entry.purpose !== purpose || entry.expiresAt <= Date.now()) return null;
  return entry.challenge;
}

export function resolveWebAuthnRp(req: NextRequest): { rpID: string; origin: string; rpName: string } {
  const envRpId = process.env.AUTH_RP_ID?.trim();
  const envOrigin = process.env.AUTH_ORIGIN?.trim();
  if (envRpId && envOrigin) {
    return { rpID: envRpId, origin: envOrigin, rpName: 'Photo Gallery' };
  }

  const forwardedHost = req.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || req.headers.get('host') || new URL(req.url).host;
  const forwardedProto = req.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const proto = forwardedProto || (req.url.startsWith('https') ? 'https' : 'http');

  // Strip port from hostname for rpID (WebAuthn spec forbids ports in rpID).
  const rpID = envRpId || host.replace(/:\d+$/, '');
  const origin = envOrigin || `${proto}://${host}`;
  return { rpID, origin, rpName: 'Photo Gallery' };
}

export function bytesToBase64Url(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64url');
}

export function base64UrlToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const buf = Buffer.from(b64, 'base64url');
  const copy = new Uint8Array(new ArrayBuffer(buf.byteLength));
  copy.set(buf);
  return copy;
}
