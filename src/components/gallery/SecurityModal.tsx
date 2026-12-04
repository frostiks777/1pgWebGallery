'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { createPortal } from 'react-dom';
import { Loader2, Shield, ShieldCheck, X, Copy, Check } from 'lucide-react';

interface SecurityModalProps {
  open: boolean;
  onClose: () => void;
}

export function SecurityModal({ open, onClose }: SecurityModalProps) {
  const [loading, setLoading] = useState(true);
  const [totpEnabled, setTotpEnabled] = useState(false);
  const [setupSecret, setSetupSecret] = useState<string | null>(null);
  const [setupUri, setSetupUri] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch('/api/auth/totp')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed'))))
      .then((data: { enabled?: boolean }) => {
        if (!cancelled) {
          setTotpEnabled(Boolean(data.enabled));
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Не удалось загрузить настройки безопасности');
          setLoading(false);
        }
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      cancelled = true;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open, onClose]);

  if (!open) return null;

  const startTotpSetup = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/totp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'setup' }),
      });
      const data = (await res.json()) as { secret?: string; uri?: string; error?: string };
      if (!res.ok || !data.secret || !data.uri) {
        setError(data.error ?? 'Ошибка генерации ключа');
        return;
      }
      setSetupSecret(data.secret);
      setSetupUri(data.uri);
      setCode('');
    } catch {
      setError('Ошибка сети');
    } finally {
      setBusy(false);
    }
  };

  const confirmTotpEnable = async (e: FormEvent) => {
    e.preventDefault();
    if (!setupSecret) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/totp', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'enable', secret: setupSecret, code }),
      });
      const data = (await res.json()) as { enabled?: boolean; error?: string };
      if (!res.ok) {
        setError(data.error ?? 'Неверный код 2FA');
        return;
      }
      setTotpEnabled(true);
      setSetupSecret(null);
      setSetupUri(null);
      setCode('');
    } catch {
      setError('Ошибка сети');
    } finally {
      setBusy(false);
    }
  };

  const disableTotp = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/totp', { method: 'DELETE' });
      if (!res.ok) {
        setError('Не удалось отключить 2FA');
        return;
      }
      setTotpEnabled(false);
      setSetupSecret(null);
      setSetupUri(null);
    } catch {
      setError('Ошибка сети');
    } finally {
      setBusy(false);
    }
  };

  const copySecret = async () => {
    if (!setupSecret) return;
    try {
      await navigator.clipboard.writeText(setupSecret);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      /* ignore clipboard denial */
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[1200] flex items-center justify-center bg-black/60 backdrop-blur-sm px-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Безопасность"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md rounded-[var(--r-lg)] border border-[var(--rule)] bg-[var(--bg-elev)] p-5 text-[var(--fg)] shadow-[var(--shadow-card)]"
      >
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-[var(--amber)]" />
            <h2 className="font-mono text-xs font-semibold uppercase tracking-[0.16em]">
              Безопасность
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="h-8 w-8 inline-flex items-center justify-center rounded-[var(--r-sm)] text-[var(--obs-muted)] hover:text-[var(--fg)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading ? (
          <div className="flex items-center justify-center py-8">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--amber)]" />
          </div>
        ) : (
          <div className="flex flex-col gap-4">
            <section className="rounded-[var(--r-md)] border border-[var(--rule)] bg-[var(--surface-0)] p-4">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[var(--amber)]" />
                  <h3 className="text-sm font-medium">Двухфакторный вход (TOTP 2FA)</h3>
                </div>
                <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--obs-muted)]">
                  {totpEnabled ? 'Включён' : 'Выключен'}
                </span>
              </div>
              <p className="text-xs text-[var(--obs-muted)] mb-3">
                Google Authenticator, 1Password или Bitwarden — 6-значный код потребуется при входе по паролю.
              </p>

              {totpEnabled ? (
                <button
                  type="button"
                  onClick={disableTotp}
                  disabled={busy}
                  className="h-9 px-3 rounded-[var(--r-md)] border border-red-500/40 text-xs font-mono text-red-500 hover:bg-red-500/10 disabled:opacity-50"
                >
                  Отключить 2FA
                </button>
              ) : setupSecret ? (
                <form onSubmit={confirmTotpEnable} className="flex flex-col gap-3">
                  <div className="rounded-[var(--r-sm)] border border-[var(--rule)] bg-[var(--bg)] p-2.5">
                    <p className="font-mono text-xs text-[var(--obs-muted)] mb-1">
                      Секретный ключ (добавьте вручную в приложение 2FA):
                    </p>
                    <div className="flex items-center justify-between gap-2">
                      <code className="font-mono text-xs break-all text-[var(--fg)]">{setupSecret}</code>
                      <button
                        type="button"
                        onClick={copySecret}
                        aria-label="Скопировать ключ"
                        className="h-8 w-8 shrink-0 inline-flex items-center justify-center rounded-[var(--r-sm)] border border-[var(--rule)] text-[var(--obs-muted)] hover:text-[var(--fg)]"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-[var(--amber)]" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    {setupUri && (
                      <a
                        href={setupUri}
                        className="mt-2 inline-block font-mono text-xs text-[var(--amber)] underline underline-offset-4"
                      >
                        Открыть в приложении 2FA
                      </a>
                    )}
                  </div>
                  <label className="flex flex-col gap-1">
                    <span className="font-mono text-xs uppercase tracking-[0.12em] text-[var(--obs-muted)]">
                      Подтвердите 6-значным кодом
                    </span>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={code}
                      onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      aria-label="Код подтверждения 2FA"
                      className="h-10 rounded-[var(--r-md)] border border-[var(--surface-border)] bg-[var(--bg)] px-3 font-mono text-sm tracking-[0.25em] text-[var(--fg)] outline-none focus:border-[var(--amber-border)]"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={busy || code.length !== 6}
                    className="gallery-chip-active h-9 rounded-[var(--r-md)] border font-mono text-xs font-semibold uppercase tracking-[0.14em] disabled:opacity-50"
                  >
                    Подтвердить и включить
                  </button>
                </form>
              ) : (
                <button
                  type="button"
                  onClick={startTotpSetup}
                  disabled={busy}
                  className="gallery-chip-active h-9 px-3 rounded-[var(--r-md)] border font-mono text-xs font-semibold uppercase tracking-[0.14em] disabled:opacity-50"
                >
                  Настроить 2FA
                </button>
              )}
            </section>

            {error && <p className="font-mono text-xs text-red-500">{error}</p>}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
