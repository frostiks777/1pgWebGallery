import { promises as fs } from 'fs';
import path from 'path';
import { randomBytes } from 'crypto';

// Shared with Passkeys (#293, PR 3/4) so both factors live in one atomic file.
export interface StoredPasskey {
  id: string;
  publicKey: string; // base64url
  counter: number;
  transports?: string[];
  name: string;
  createdAt: string;
}

export interface StoredTotp {
  secret: string;
  enabled: boolean;
  enabledAt: string;
}

export interface AuthCredentials {
  totp?: StoredTotp;
  passkeys: StoredPasskey[];
}

function getAuthDir(): string {
  const cacheDir = process.env.CACHE_DIR || path.join(process.cwd(), '.data');
  return path.join(cacheDir, 'auth');
}

function getCredentialsPath(): string {
  return path.join(getAuthDir(), 'credentials.json');
}

export async function readAuthCredentials(): Promise<AuthCredentials> {
  try {
    const raw = await fs.readFile(getCredentialsPath(), 'utf8');
    const parsed = JSON.parse(raw) as Partial<AuthCredentials>;
    return {
      totp:
        parsed.totp && typeof parsed.totp.secret === 'string' && parsed.totp.enabled
          ? {
              secret: parsed.totp.secret,
              enabled: true,
              enabledAt: String(parsed.totp.enabledAt ?? ''),
            }
          : undefined,
      passkeys: Array.isArray(parsed.passkeys) ? parsed.passkeys : [],
    };
  } catch (err: unknown) {
    if (err && typeof err === 'object' && 'code' in err && (err as { code?: string }).code === 'ENOENT') {
      return { passkeys: [] };
    }
    console.warn('[auth-store] Failed to read credentials.json:', err);
    return { passkeys: [] };
  }
}

export async function writeAuthCredentials(creds: AuthCredentials): Promise<void> {
  const dir = getAuthDir();
  await fs.mkdir(dir, { recursive: true, mode: 0o700 });
  const target = getCredentialsPath();
  // Write to a sibling temp file and rename atomically: credentials.json is
  // read on every login, so a truncated write on crash/power loss would corrupt
  // JSON and lock the owner out until manual SSH recovery.
  const tmp = `${target}.${randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(creds, null, 2), { encoding: 'utf8', mode: 0o600 });
  await fs.rename(tmp, target);
}
