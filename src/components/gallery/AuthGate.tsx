'use client';

import { useState, type FormEvent } from 'react';
import { KeyRound, Loader2, LogIn } from 'lucide-react';
import { IconAperture, IconMoon, IconSun } from './obsidian-icons';

interface AuthGateProps {
  password: string;
  onPasswordChange: (value: string) => void;
  totpEnabled?: boolean;
  totpCode?: string;
  onTotpCodeChange?: (value: string) => void;
  passkeyCount?: number;
  onPasskeySuccess?: () => void;
  onSubmit: (e: FormEvent) => void;
  loading: boolean;
  error: boolean;
  errorMessage?: string | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
}

export function AuthGate({
  password,
  onPasswordChange,
  totpEnabled = false,
  totpCode = '',
  onTotpCodeChange,
  passkeyCount = 0,
  onPasskeySuccess,
  onSubmit,
  loading,
  error,
  errorMessage,
  theme,
  onToggleTheme,
}: AuthGateProps) {
  const [passkeyLoading, setPasskeyLoading] = useState(false);
  const [passkeyError, setPasskeyError] = useState<string | null>(null);

  const handlePasskeyLogin = async () => {
    setPasskeyLoading(true);
    setPasskeyError(null);
    try {
      const optRes = await fetch('/api/auth/passkey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'login-options' }),
      });
      const optData = (await optRes.json()) as {
        options?: Parameters<typeof import('@simplewebauthn/browser').startAuthentication>[0]['optionsJSON'];
        challengeId?: string;
        error?: string;
      };
      if (!optRes.ok || !optData.options || !optData.challengeId) {
        setPasskeyError(optData.error ?? 'Не удалось начать вход по Passkey');
        return;
      }

      const { startAuthentication } = await import('@simplewebauthn/browser');
      const assertion = await startAuthentication({ optionsJSON: optData.options });

      const verifyRes = await fetch('/api/auth/passkey', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'login-verify',
          challengeId: optData.challengeId,
          response: assertion,
        }),
      });
      if (verifyRes.ok) {
        if (onPasskeySuccess) onPasskeySuccess();
        else window.location.reload();
        return;
      }
      const errData = (await verifyRes.json().catch(() => ({}))) as { error?: string };
      setPasskeyError(errData.error ?? 'Не удалось войти по Passkey');
    } catch {
      setPasskeyError('Вход по Passkey отменён или недоступен');
    } finally {
      setPasskeyLoading(false);
    }
  };
  return (
    <div className="min-h-screen flex flex-col items-center justify-center bg-[var(--bg)] text-[var(--fg)] px-4 py-10 relative">
      <button
        type="button"
        onClick={onToggleTheme}
        aria-label={theme === 'dark' ? 'Тёмная тема' : 'Светлая тема'}
        className="fixed top-4 right-4 h-10 w-10 inline-flex items-center justify-center rounded-[var(--r-md)] border border-[var(--rule)] bg-[var(--bg-elev)] text-[var(--fg)] hover:border-[var(--amber-border)] transition-colors"
      >
        {theme === 'dark' ? <IconMoon className="h-4 w-4" /> : <IconSun className="h-4 w-4" />}
      </button>

      <div className="w-full max-w-sm rounded-[var(--r-lg)] border border-[var(--rule)] bg-[var(--bg-elev)] p-6 shadow-[var(--shadow-card)]">
        <div className="flex items-center gap-3 mb-6">
          <div
            className="gallery-logo-box flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--r-md)] text-[var(--amber)]"
            aria-hidden
          >
            <IconAperture />
          </div>
          <div>
            <h1 className="text-base font-semibold tracking-tight text-[var(--fg)]">Photo Gallery</h1>
            <p className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--obs-muted)]">
              Вход в галерею
            </p>
          </div>
        </div>

        {passkeyCount > 0 && (
          <div className="mb-5 flex flex-col gap-2">
            <button
              type="button"
              onClick={handlePasskeyLogin}
              disabled={passkeyLoading || loading}
              className="gallery-chip-active h-11 w-full rounded-[var(--r-md)] border font-mono text-xs font-semibold uppercase tracking-[0.14em] inline-flex items-center justify-center gap-2 transition-opacity disabled:opacity-50"
            >
              {passkeyLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <KeyRound className="h-4 w-4" strokeWidth={1.75} />
              )}
              <span>Войти по Passkey</span>
            </button>
            {passkeyError && <p className="font-mono text-xs text-red-500">{passkeyError}</p>}
            <div className="flex items-center gap-2 my-1">
              <div className="h-px flex-1 bg-[var(--rule)]" />
              <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--obs-muted)]">
                или пароль
              </span>
              <div className="h-px flex-1 bg-[var(--rule)]" />
            </div>
          </div>
        )}

        <form onSubmit={onSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1.5">
            <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--obs-muted)]">
              Пароль
            </span>
            <input
              type="password"
              value={password}
              onChange={(e) => onPasswordChange(e.target.value)}
              autoComplete="current-password"
              autoFocus
              disabled={loading}
              aria-label="Пароль"
              className="h-11 w-full rounded-[var(--r-md)] border border-[var(--surface-border)] bg-[var(--surface-0)] px-3 font-mono text-sm tracking-[0.12em] text-[var(--fg)] outline-none focus:border-[var(--amber-border)]"
            />
          </label>

          {totpEnabled && onTotpCodeChange && (
            <label className="flex flex-col gap-1.5">
              <span className="font-mono text-xs uppercase tracking-[0.14em] text-[var(--obs-muted)]">
                Код 2FA (6 цифр)
              </span>
              <input
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                value={totpCode}
                onChange={(e) => onTotpCodeChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
                disabled={loading}
                aria-label="Код 2FA"
                className="h-11 w-full rounded-[var(--r-md)] border border-[var(--surface-border)] bg-[var(--surface-0)] px-3 font-mono text-sm tracking-[0.25em] text-[var(--fg)] outline-none focus:border-[var(--amber-border)]"
              />
            </label>
          )}

          {error && (
            <p className="font-mono text-xs text-red-500">
              {errorMessage || 'Неверный пароль'}
            </p>
          )}

          <button
            type="submit"
            disabled={loading || !password || (totpEnabled && totpCode.length !== 6)}
            aria-label="Войти"
            className="gallery-chip-active h-11 w-full rounded-[var(--r-md)] border font-mono text-xs font-semibold uppercase tracking-[0.16em] inline-flex items-center justify-center gap-2 transition-opacity disabled:opacity-50"
          >
            {loading ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <LogIn className="h-4 w-4" strokeWidth={1.75} />
            )}
            <span>Войти</span>
          </button>
        </form>
      </div>
    </div>
  );
}
