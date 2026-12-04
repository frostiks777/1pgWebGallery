import { NextRequest, NextResponse } from 'next/server';
import { isAuthRequired, validateAuthCookie } from '@/lib/auth';
import { readAuthCredentials, writeAuthCredentials } from '@/lib/auth-store';
import { buildTotpUri, generateTotpSecret, verifyTotpCode } from '@/lib/totp';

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
    enabled: Boolean(creds.totp?.enabled),
    enabledAt: creds.totp?.enabledAt ?? null,
  });
}

export async function POST(req: NextRequest) {
  const denied = requireSession(req);
  if (denied) return denied;

  let body: { action?: string; secret?: string; code?: string };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  if (body.action === 'setup') {
    const secret = generateTotpSecret();
    const uri = buildTotpUri(secret);
    return NextResponse.json({ secret, uri });
  }

  if (body.action === 'enable') {
    const secret = (body.secret ?? '').trim();
    const code = (body.code ?? '').trim();
    if (!secret || !code) {
      return NextResponse.json({ error: 'Секрет и 6-значный код обязательны' }, { status: 400 });
    }
    if (!verifyTotpCode(secret, code)) {
      return NextResponse.json({ error: 'Неверный код 2FA' }, { status: 400 });
    }
    const creds = await readAuthCredentials();
    creds.totp = {
      secret,
      enabled: true,
      enabledAt: new Date().toISOString(),
    };
    await writeAuthCredentials(creds);
    return NextResponse.json({ enabled: true, enabledAt: creds.totp.enabledAt });
  }

  return NextResponse.json({ error: 'Unsupported action' }, { status: 400 });
}

export async function DELETE(req: NextRequest) {
  const denied = requireSession(req);
  if (denied) return denied;

  const creds = await readAuthCredentials();
  delete creds.totp;
  await writeAuthCredentials(creds);
  return NextResponse.json({ enabled: false });
}
