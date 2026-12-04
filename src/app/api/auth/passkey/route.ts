import { NextRequest, NextResponse } from 'next/server';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransport,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server';
import { buildAuthCookie, isAuthRequired, validateAuthCookie } from '@/lib/auth';
import { readAuthCredentials, writeAuthCredentials } from '@/lib/auth-store';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  consumeChallenge,
  resolveWebAuthnRp,
  saveChallenge,
} from '@/lib/webauthn';

function getClientInfo(req: NextRequest): { ip: string; ua: string } {
  const realIp = req.headers.get('x-real-ip')?.trim();
  let ip = realIp || 'unknown';
  if (!realIp) {
    const forwarded = req.headers.get('x-forwarded-for');
    if (forwarded) {
      const hops = forwarded.split(',').map((h) => h.trim()).filter(Boolean);
      if (hops.length > 0) ip = hops[hops.length - 1];
    }
  }
  return { ip, ua: req.headers.get('user-agent') ?? 'unknown' };
}

function requireSession(req: NextRequest): NextResponse | null {
  if (!isAuthRequired()) {
    return NextResponse.json({ error: 'Authentication is not configured' }, { status: 400 });
  }
  if (!validateAuthCookie(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  return null;
}

export async function GET(req: NextRequest) {
  const denied = requireSession(req);
  if (denied) return denied;

  const creds = await readAuthCredentials();
  return NextResponse.json({
    passkeys: creds.passkeys.map((pk) => ({
      id: pk.id,
      name: pk.name,
      createdAt: pk.createdAt,
    })),
  });
}

export async function DELETE(req: NextRequest) {
  const denied = requireSession(req);
  if (denied) return denied;

  let body: { id?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const id = (body.id ?? '').trim();
  if (!id) return NextResponse.json({ error: 'Missing passkey id' }, { status: 400 });

  const creds = await readAuthCredentials();
  const next = creds.passkeys.filter((pk) => pk.id !== id);
  if (next.length === creds.passkeys.length) {
    return NextResponse.json({ error: 'Passkey not found' }, { status: 404 });
  }
  creds.passkeys = next;
  await writeAuthCredentials(creds);
  return NextResponse.json({ success: true, remaining: next.length });
}

export async function POST(req: NextRequest) {
  if (!isAuthRequired()) {
    return NextResponse.json({ error: 'Authentication is not configured' }, { status: 400 });
  }

  let body: {
    action?: string;
    challengeId?: string;
    response?: unknown;
    name?: string;
  };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const { rpID, origin, rpName } = resolveWebAuthnRp(req);

  if (body.action === 'register-options') {
    const denied = requireSession(req);
    if (denied) return denied;

    const creds = await readAuthCredentials();
    const options = await generateRegistrationOptions({
      rpName,
      rpID,
      userName: 'owner',
      userDisplayName: 'Владелец галереи',
      attestationType: 'none',
      excludeCredentials: creds.passkeys.map((pk) => ({
        id: pk.id,
        transports: pk.transports as AuthenticatorTransport[] | undefined,
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'preferred',
      },
    });
    const challengeId = saveChallenge(options.challenge, 'register');
    return NextResponse.json({ options, challengeId });
  }

  if (body.action === 'register-verify') {
    const denied = requireSession(req);
    if (denied) return denied;

    const challengeId = (body.challengeId ?? '').trim();
    const expectedChallenge = consumeChallenge(challengeId, 'register');
    if (!expectedChallenge || !body.response) {
      return NextResponse.json({ error: 'Истёк срок запроса, попробуйте снова' }, { status: 400 });
    }

    try {
      const verification = await verifyRegistrationResponse({
        response: body.response as RegistrationResponseJSON,
        expectedChallenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
      });

      if (!verification.verified || !verification.registrationInfo) {
        return NextResponse.json({ error: 'Не удалось подтвердить Passkey' }, { status: 400 });
      }

      const { credential } = verification.registrationInfo;
      const creds = await readAuthCredentials();
      const label = (body.name ?? '').trim().slice(0, 60) || `Устройство #${creds.passkeys.length + 1}`;
      const record = {
        id: credential.id,
        publicKey: bytesToBase64Url(credential.publicKey),
        counter: credential.counter,
        transports: credential.transports,
        name: label,
        createdAt: new Date().toISOString(),
      };
      creds.passkeys = [...creds.passkeys.filter((pk) => pk.id !== record.id), record];
      await writeAuthCredentials(creds);
      return NextResponse.json({
        verified: true,
        passkey: { id: record.id, name: record.name, createdAt: record.createdAt },
      });
    } catch (err) {
      console.warn('[AUTH PASSKEY REGISTER ERROR]', err);
      return NextResponse.json({ error: 'Ошибка проверки Passkey' }, { status: 400 });
    }
  }

  if (body.action === 'login-options') {
    const creds = await readAuthCredentials();
    if (creds.passkeys.length === 0) {
      return NextResponse.json({ error: 'Нет привязанных Passkey' }, { status: 400 });
    }
    const options = await generateAuthenticationOptions({
      rpID,
      userVerification: 'preferred',
      allowCredentials: creds.passkeys.map((pk) => ({
        id: pk.id,
        transports: pk.transports as AuthenticatorTransport[] | undefined,
      })),
    });
    const challengeId = saveChallenge(options.challenge, 'login');
    return NextResponse.json({ options, challengeId });
  }

  if (body.action === 'login-verify') {
    const { ip, ua } = getClientInfo(req);
    const timestamp = new Date().toISOString();
    const challengeId = (body.challengeId ?? '').trim();
    const expectedChallenge = consumeChallenge(challengeId, 'login');
    const authResponse = body.response as AuthenticationResponseJSON | undefined;

    if (!expectedChallenge || !authResponse?.id) {
      console.warn(`[AUTH FAILURE] IP: ${ip} | UA: ${ua} | reason=passkey-challenge | ${timestamp}`);
      return NextResponse.json({ error: 'Истёк срок входа по Passkey' }, { status: 401 });
    }

    const creds = await readAuthCredentials();
    const stored = creds.passkeys.find((pk) => pk.id === authResponse.id);
    if (!stored) {
      console.warn(`[AUTH FAILURE] IP: ${ip} | UA: ${ua} | reason=passkey-unknown | ${timestamp}`);
      return NextResponse.json({ error: 'Passkey не найден' }, { status: 401 });
    }

    try {
      const verification = await verifyAuthenticationResponse({
        response: authResponse,
        expectedChallenge,
        expectedOrigin: origin,
        expectedRPID: rpID,
        requireUserVerification: false,
        credential: {
          id: stored.id,
          publicKey: base64UrlToBytes(stored.publicKey),
          counter: stored.counter,
          transports: stored.transports as AuthenticatorTransport[] | undefined,
        },
      });

      if (!verification.verified) {
        console.warn(`[AUTH FAILURE] IP: ${ip} | UA: ${ua} | reason=passkey-verify | ${timestamp}`);
        return NextResponse.json({ error: 'Не удалось войти по Passkey' }, { status: 401 });
      }

      stored.counter = verification.authenticationInfo.newCounter;
      await writeAuthCredentials(creds);

      console.info(`[AUTH SUCCESS] IP: ${ip} | UA: ${ua} | method=passkey | ${timestamp}`);
      const proto = req.headers.get('x-forwarded-proto');
      const isSecure = proto === 'https' || req.url.startsWith('https');
      const cookie = buildAuthCookie(isSecure);
      const res = NextResponse.json({ success: true });
      res.cookies.set(cookie.name, cookie.value, cookie.options as Parameters<typeof res.cookies.set>[2]);
      return res;
    } catch (err) {
      console.warn(`[AUTH FAILURE] IP: ${ip} | UA: ${ua} | reason=passkey-error | ${timestamp}`, err);
      return NextResponse.json({ error: 'Ошибка проверки Passkey' }, { status: 401 });
    }
  }

  return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
}
