'use client';

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import { Loader2, CircleDashed, EyeOff, Undo2, Trash2, LogIn, LogOut, Shield, ChevronDown, Search, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import type { CollageLayout } from './types';

// #286: Sheet pulls @radix-ui/react-dialog + react-remove-scroll (~38 KB) into
// the initial chunk even though the mobile drawer starts closed.
const MobileMenuSheet = dynamic(
  () => import('./MobileMenuSheet').then((m) => m.MobileMenuSheet),
  { ssr: false },
);
// #289: keep 2FA/Passkey setup dialog out of the initial `/` bundle.
const SecurityModal = dynamic(
  () => import('./SecurityModal').then((m) => m.SecurityModal),
  { ssr: false },
);
import {
  IconAperture,
  IconMasonry,
  IconHoneycomb,
  IconMinimal,
  IconAlbum,
  IconJustified,
  IconEditorial,
  IconSort,
  IconCheck,
  IconRefresh,
  IconSun,
  IconMoon,
  IconMenu,
} from './obsidian-icons';

export type SortOption = 'name-asc' | 'name-desc' | 'date-asc' | 'date-desc';
export type MediaFilter = 'all' | 'video' | 'covers';

/** WebDAV / source indicator for header subtitle */
export type WebDavIndicator = 'demo' | 'connected' | 'disconnected' | 'pending';

function WebDavStatusDot({ status }: { status: WebDavIndicator }) {
  const { colorClass, title, pulse } = (() => {
    switch (status) {
      case 'connected':
        return { colorClass: 'bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.55)]', title: 'WebDAV: подключено', pulse: false };
      case 'disconnected':
        return { colorClass: 'bg-red-500 shadow-[0_0_6px_rgba(239,68,68,0.45)]', title: 'WebDAV: ошибка подключения', pulse: false };
      case 'pending':
        return { colorClass: 'bg-[var(--obs-muted)]', title: 'Проверка подключения…', pulse: true };
      default:
        return { colorClass: 'bg-zinc-400 dark:bg-zinc-500', title: 'Локальные демо-фото', pulse: false };
    }
  })();
  return (
    <span className="inline-flex shrink-0 items-center justify-center" title={title}>
      <span
        className={cn(
          'inline-block size-[6px] shrink-0 rounded-full',
          colorClass,
          pulse && 'motion-safe:animate-pulse',
        )}
        aria-hidden
      />
    </span>
  );
}

const LAYOUT_CHIPS: {
  value: CollageLayout;
  label: string;
  Icon: typeof IconMasonry;
  isNew?: boolean;
}[] = [
  { value: 'masonry', label: 'Masonry', Icon: IconMasonry },
  { value: 'honeycomb', label: 'Honeycomb', Icon: IconHoneycomb },
  { value: 'minimalism', label: 'Minimal', Icon: IconMinimal },
  { value: 'album', label: 'Album', Icon: IconAlbum },
  { value: 'justified', label: 'Justified', Icon: IconJustified },
  { value: 'editorial', label: 'Editorial', Icon: IconEditorial },
];

function sortLabel(opt: SortOption): { line: string; arrow: string } {
  switch (opt) {
    case 'name-asc':
      return { line: 'ИМЯ', arrow: '↑' };
    case 'name-desc':
      return { line: 'ИМЯ', arrow: '↓' };
    case 'date-asc':
      return { line: 'ДАТА', arrow: '↑' };
    case 'date-desc':
      return { line: 'ДАТА', arrow: '↓' };
  }
}

function iconBtnClass(active?: boolean) {
  return cn(
    'h-[30px] w-[30px] shrink-0 inline-flex items-center justify-center rounded-[var(--r-md)] transition-all duration-[180ms]',
    active
      ? 'bg-[var(--amber-tint)] text-[var(--amber)]'
      : 'text-[var(--fg)] hover:bg-black/[0.06] dark:hover:bg-white/[0.05]',
  );
}

function ToolbarMeta({
  hiddenInCurrentFolder,
  onShowAllHidden,
  deletePendingCount,
  onRestoreDeleted,
  onConfirmDelete,
}: Pick<
  GalleryChromeProps,
  'hiddenInCurrentFolder' | 'onShowAllHidden' | 'deletePendingCount' | 'onRestoreDeleted' | 'onConfirmDelete'
>) {
  return (
    <>
      {hiddenInCurrentFolder > 0 && onShowAllHidden && (
        <button
          type="button"
          onClick={onShowAllHidden}
          className={cn(iconBtnClass(), 'max-md:min-h-11 max-md:min-w-11')}
          aria-label={`Показать ${hiddenInCurrentFolder} скрытых фото`}
          title={`Показать ${hiddenInCurrentFolder} скрытых`}
        >
          <EyeOff className="h-4 w-4" />
        </button>
      )}
      {deletePendingCount > 0 && onRestoreDeleted && onConfirmDelete && (
        <>
          <button
            type="button"
            onClick={onRestoreDeleted}
            className={cn(iconBtnClass(), 'max-md:min-h-11 max-md:min-w-11')}
            aria-label="Восстановить помеченные к удалению"
            title="Восстановить"
          >
            <Undo2 className="h-4 w-4 text-[var(--amber)]" />
          </button>
          <button
            type="button"
            onClick={onConfirmDelete}
            className="h-[30px] px-2 rounded-[var(--r-md)] text-xs font-mono bg-red-600/90 text-white hover:bg-red-600 max-md:min-h-11 inline-flex items-center gap-1"
            aria-label="Удалить навсегда"
            title="Удалить навсегда"
          >
            <Trash2 className="h-3.5 w-3.5" />
            <span>({deletePendingCount})</span>
          </button>
        </>
      )}
    </>
  );
}

const SORT_MENU_OPTIONS: { value: SortOption; label: string }[] = [
  { value: 'name-asc', label: 'Имя · по возрастанию' },
  { value: 'name-desc', label: 'Имя · по убыванию' },
  { value: 'date-asc', label: 'Дата · старые сначала' },
  { value: 'date-desc', label: 'Дата · новые сначала' },
];

// #286: lightweight menu replaces @radix-ui/react-dropdown-menu + floating-ui
// in the always-mounted header while preserving the menuitemradio contract.
function SortDropdown({
  sortOption,
  onSortChange,
}: {
  sortOption: SortOption;
  onSortChange: (sort: SortOption) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const sl = sortLabel(sortOption);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative inline-flex">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-haspopup="menu"
        aria-expanded={open}
        data-state={open ? 'open' : 'closed'}
        className={cn(
          'inline-flex h-[30px] min-h-[30px] items-center justify-center gap-1 rounded-[var(--r-md)] border border-[var(--surface-border)] bg-[var(--surface-0)] px-2',
          'font-mono text-xs leading-none text-[var(--fg)] hover:bg-[var(--accent-tint-soft)] data-[state=open]:bg-[var(--accent-tint-soft)]',
          'transition-all duration-[180ms] max-md:min-h-11 max-md:min-w-0',
        )}
        // Must contain the visible "NAME ↑" label (WCAG 2.5.3): a bare
        // "Сортировка" name contradicts what the button shows.
        aria-label={`Сортировка: ${sl.line} ${sl.arrow}`}
      >
        <IconSort className="size-[13px] shrink-0 opacity-80" />
        {/* leading-none on the button doesn't reliably reach these text nodes' own line box
            (measured against the deployed font: the button's line-height alone left them
            sitting flush against the top of their box) — leading-[1.6] set directly on each
            span is what actually centers the glyph ink. */}
        <span className="tracking-wide leading-[1.6]">{sl.line}</span>
        <span className="tabular-nums text-[var(--amber)] leading-[1.6]">{sl.arrow}</span>
        <ChevronDown className="size-3 shrink-0 opacity-60" aria-hidden />
      </button>
      {open && (
        <div
          role="menu"
          aria-label="Сортировка"
          className="absolute right-0 top-full z-[100] mt-1 min-w-[11rem] rounded-[var(--r-md)] border border-[var(--border)] bg-[var(--popover)] p-1 font-mono text-xs text-[var(--popover-foreground)] shadow-md"
        >
          <div className="px-2 py-1.5 text-xs font-medium uppercase tracking-[0.14em] text-[var(--obs-muted)]">
            Сортировка
          </div>
          <div className="-mx-1 my-1 h-px bg-[var(--border)]" />
          {SORT_MENU_OPTIONS.map((opt) => {
            const checked = sortOption === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                role="menuitemradio"
                aria-checked={checked}
                onClick={() => {
                  onSortChange(opt.value);
                  setOpen(false);
                }}
                className="relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-7 pr-2 text-left text-xs outline-none hover:bg-[var(--accent-tint-soft)] focus:bg-[var(--accent-tint-soft)]"
              >
                <span className="pointer-events-none absolute left-2 flex size-3.5 items-center justify-center">
                  {checked && <span className="size-2 rounded-full bg-[var(--amber)]" />}
                </span>
                {opt.label}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ToolbarSortGenRefreshTheme({
  sortOption,
  onSortChange,
  genStatus,
  genProgress,
  genTooltip,
  onGenerate,
  onRefresh,
  isLoading,
  isFoldersLoading,
  theme,
  onToggleTheme,
}: Pick<
  GalleryChromeProps,
  | 'sortOption'
  | 'onSortChange'
  | 'genStatus'
  | 'genProgress'
  | 'genTooltip'
  | 'onGenerate'
  | 'onRefresh'
  | 'isLoading'
  | 'isFoldersLoading'
  | 'theme'
  | 'onToggleTheme'
>) {
  const genActive = genStatus === 'running' || genStatus === 'done';
  return (
    <>
      <SortDropdown sortOption={sortOption} onSortChange={onSortChange} />
      <button
        type="button"
        onClick={onGenerate}
        disabled={genStatus === 'running'}
        className={cn(iconBtnClass(genActive), 'relative max-md:min-h-11 max-md:min-w-11')}
        aria-label={genTooltip}
        title={genTooltip}
      >
        {genStatus === 'running' ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            <span className="absolute -bottom-0.5 -right-0.5 text-xs font-bold font-mono bg-[var(--amber)] text-[#1a0f05] rounded-full min-w-[16px] h-4 px-0.5 flex items-center justify-center">
              {genProgress}
            </span>
          </>
        ) : genStatus === 'done' ? (
          <IconCheck className="h-4 w-4 text-[var(--amber)]" />
        ) : (
          <CircleDashed className="h-4 w-4 opacity-70" />
        )}
      </button>
      <button
        type="button"
        onClick={onRefresh}
        disabled={isLoading || isFoldersLoading}
        className={cn(iconBtnClass(), 'max-md:min-h-11 max-md:min-w-11')}
        aria-label="Обновить"
        title="Обновить"
      >
        <IconRefresh className={cn('h-4 w-4', (isLoading || isFoldersLoading) && 'animate-spin')} />
      </button>
      <button
        type="button"
        onClick={onToggleTheme}
        className={cn(iconBtnClass(), 'max-md:min-h-11 max-md:min-w-11')}
        aria-label={theme === 'dark' ? 'Тёмная тема' : 'Светлая тема'}
        title={theme === 'dark' ? 'Тёмная тема' : 'Светлая тема'}
      >
        {theme === 'dark' ? <IconMoon className="h-4 w-4" /> : <IconSun className="h-4 w-4" />}
      </button>
    </>
  );
}

export interface GalleryChromeProps {
  mode: 'demo' | 'webdav';
  webDavIndicator: WebDavIndicator;
  layout: CollageLayout;
  onLayoutChange: (layout: CollageLayout) => void;
  sortOption: SortOption;
  onSortChange: (sort: SortOption) => void;
  authRequired: boolean;
  isAuthenticated: boolean;
  authPassword: string;
  onAuthPasswordChange: (v: string) => void;
  onAuthSubmit: (e: FormEvent) => void;
  authLoading: boolean;
  authError: boolean;
  onLogout?: () => void;
  hiddenInCurrentFolder: number;
  onShowAllHidden?: () => void;
  deletePendingCount: number;
  onRestoreDeleted?: () => void;
  onConfirmDelete?: () => void;
  genStatus: 'idle' | 'running' | 'done';
  genProgress: number;
  genTooltip: string;
  onGenerate: () => void;
  onRefresh: () => void;
  isLoading: boolean;
  isFoldersLoading: boolean;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  breadcrumbs?: { label: string; path: string }[];
  onBreadcrumbNavigate?: (path: string) => void;
  showBreadcrumbs: boolean;
}

export function GalleryChrome({
  mode,
  webDavIndicator,
  layout,
  onLayoutChange,
  sortOption,
  onSortChange,
  authRequired,
  isAuthenticated,
  authPassword,
  onAuthPasswordChange,
  onAuthSubmit,
  authLoading,
  authError,
  onLogout,
  hiddenInCurrentFolder,
  onShowAllHidden,
  deletePendingCount,
  onRestoreDeleted,
  onConfirmDelete,
  genStatus,
  genProgress,
  genTooltip,
  onGenerate,
  onRefresh,
  isLoading,
  isFoldersLoading,
  theme,
  onToggleTheme,
  breadcrumbs,
  onBreadcrumbNavigate,
  showBreadcrumbs,
}: GalleryChromeProps) {
  const sortGenProps = {
    sortOption,
    onSortChange,
    genStatus,
    genProgress,
    genTooltip,
    onGenerate,
    onRefresh,
    isLoading,
    isFoldersLoading,
    theme,
    onToggleTheme,
  };

  const passwordBlock =
    authRequired && !isAuthenticated ? (
      <form onSubmit={onAuthSubmit} className="flex items-center gap-1.5 shrink-0">
        <label className="relative flex h-[30px] w-[180px] max-w-[min(180px,50vw)] items-stretch gap-1.5 rounded-[var(--r-md)] border border-[var(--surface-border)] bg-[var(--surface-0)] px-2 max-md:h-11 max-md:w-full max-md:max-w-none max-md:min-h-11">
          <span
            className="flex shrink-0 items-center font-mono text-xs leading-none tracking-[0.12em] text-[var(--pass-label-color)]"
            aria-hidden
          >
            ПАРОЛЬ
          </span>
          <input
            type="password"
            value={authPassword}
            onChange={(e) => onAuthPasswordChange(e.target.value)}
            className={cn(
              'min-h-0 min-w-0 flex-1 self-stretch border-0 bg-transparent py-0 font-mono text-[13px] leading-none tracking-[0.18em] text-[var(--fg)] outline-none placeholder:text-[var(--obs-muted-dim)]',
              authError && 'text-red-400',
            )}
            placeholder=""
            autoComplete="current-password"
            disabled={authLoading}
            aria-label="Пароль"
          />
        </label>
        <button
          type="submit"
          disabled={authLoading || !authPassword}
          className={cn(iconBtnClass(), 'max-md:min-h-11 max-md:min-w-11')}
          aria-label="Войти"
        >
          {authLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" strokeWidth={1.75} />}
        </button>
      </form>
    ) : null;

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [securityOpen, setSecurityOpen] = useState(false);

  // Must close MobileMenuSheet before opening SecurityModal: Sheet is backed by
  // @radix-ui/react-dialog, which sets `pointer-events: none` on document.body
  // and traps focus inside the drawer — leaving it open blocks touch and typing
  // inside SecurityModal on mobile Chrome.
  const securityButton =
    authRequired && isAuthenticated ? (
      <button
        type="button"
        onClick={() => {
          setMobileMenuOpen(false);
          setSecurityOpen(true);
        }}
        className={cn(iconBtnClass(), 'max-md:min-h-11 max-md:min-w-11')}
        aria-label="Безопасность"
        title="Безопасность"
      >
        <Shield className="h-4 w-4" strokeWidth={1.75} />
      </button>
    ) : null;

  const logoutButton =
    authRequired && isAuthenticated && onLogout ? (
      <button
        type="button"
        onClick={() => {
          setMobileMenuOpen(false);
          onLogout();
        }}
        className={cn(iconBtnClass(), 'max-md:min-h-11 max-md:min-w-11')}
        aria-label="Выйти"
        title="Выйти"
      >
        <LogOut className="h-4 w-4" strokeWidth={1.75} />
      </button>
    ) : null;

  const desktopToolbar = (
    <div className="hidden md:flex flex-wrap items-center justify-end gap-2">
      {passwordBlock}
      <ToolbarMeta
        hiddenInCurrentFolder={hiddenInCurrentFolder}
        onShowAllHidden={onShowAllHidden}
        deletePendingCount={deletePendingCount}
        onRestoreDeleted={onRestoreDeleted}
        onConfirmDelete={onConfirmDelete}
      />
      <ToolbarSortGenRefreshTheme {...sortGenProps} />
      {securityButton}
      {logoutButton}
    </div>
  );

  const mobileSheet = (
    <div className="flex md:hidden items-center gap-2">
      {passwordBlock}
      <button
        type="button"
        onClick={() => setMobileMenuOpen(true)}
        className={cn(iconBtnClass(), 'min-h-11 min-w-11')}
        aria-label="Открыть меню"
        aria-expanded={mobileMenuOpen}
      >
        <IconMenu />
      </button>
      {mobileMenuOpen && (
        <MobileMenuSheet
          open={mobileMenuOpen}
          onOpenChange={setMobileMenuOpen}
          primaryControls={
            <>
              <ToolbarSortGenRefreshTheme {...sortGenProps} />
              {securityButton}
              {logoutButton}
            </>
          }
          metaControls={
            <ToolbarMeta
              hiddenInCurrentFolder={hiddenInCurrentFolder}
              onShowAllHidden={onShowAllHidden}
              deletePendingCount={deletePendingCount}
              onRestoreDeleted={onRestoreDeleted}
              onConfirmDelete={onConfirmDelete}
            />
          }
        />
      )}
    </div>
  );

  const [headerHidden, setHeaderHidden] = useState(false);
  const lastScrollY = useRef(0);

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      if (y < 80) {
        setHeaderHidden(false);
      } else if (y > lastScrollY.current + 12 && y > 120) {
        setHeaderHidden(true);
      } else if (y < lastScrollY.current - 12) {
        setHeaderHidden(false);
      }
      lastScrollY.current = y;
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  return (
    <header
      className={cn(
        'sticky top-0 z-50 border-b border-[var(--rule)] transition-transform duration-300',
        headerHidden ? '-translate-y-full' : 'translate-y-0',
      )}
      style={{
        background: 'var(--header-bg)',
        backdropFilter: 'blur(14px)',
      }}
    >
      <div className="mx-auto max-w-[1440px] px-5 py-2 max-sm:px-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div
              className="gallery-logo-box flex h-[30px] w-[30px] shrink-0 items-center justify-center rounded-[var(--r-md)] text-[var(--amber)]"
              aria-hidden
            >
              <IconAperture />
            </div>
            <div className="flex min-w-0 items-center gap-2">
              <h1 className="text-sm font-semibold leading-tight tracking-tight text-[var(--fg)] sm:text-base truncate">
                Photo Gallery
              </h1>
              {/* leading-[1.4] avoids JetBrains Mono glyph clipping while keeping dot/text centered. */}
              <p className="hidden sm:flex items-center gap-1.5 font-mono text-xs uppercase leading-[1.4] tracking-[0.12em] text-[var(--obs-muted)] shrink-0">
                <WebDavStatusDot status={webDavIndicator} />
                <span title={mode === 'webdav' ? 'WebDAV' : 'Demo'}>
                  {mode === 'webdav' ? 'webdav' : 'demo'}
                </span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 justify-end shrink-0">
            {desktopToolbar}
            {mobileSheet}
          </div>
        </div>

        {showBreadcrumbs && breadcrumbs && breadcrumbs.length > 0 && onBreadcrumbNavigate && (
          <nav
            className="flex items-center gap-0.5 mt-1 overflow-x-auto scrollbar-none"
            aria-label="Путь к папке"
          >
            {breadcrumbs.map((crumb, idx) => {
              const isLast = idx === breadcrumbs.length - 1;
              return (
                <span key={crumb.path + String(idx)} className="flex items-center gap-0.5 shrink-0">
                  {idx > 0 && <span className="text-[var(--obs-muted-dim)] text-xs">/</span>}
                  <button
                    type="button"
                    disabled={isLast}
                    onClick={() => !isLast && onBreadcrumbNavigate(crumb.path)}
                    className={cn(
                      'h-6 max-md:min-h-11 px-1.5 text-xs font-medium rounded-[var(--r-sm)] font-mono tracking-wide',
                      isLast
                        ? 'text-[var(--fg)] cursor-default opacity-90'
                        : 'text-[var(--obs-muted)] hover:text-[var(--amber)] hover:bg-[rgba(255,255,255,0.05)]',
                    )}
                  >
                    {crumb.label}
                  </button>
                </span>
              );
            })}
          </nav>
        )}

        {/* Always mounted, even while photos load or a folder is empty: the row
            used to appear only with the first data render, and growing the
            sticky header by 58 px shifted <main> and the footer (CLS 0.19,
            #202). The layout switcher is global chrome, so a stable height is
            cheaper than a nicer empty screen. */}
        <div
          className="-mx-1 flex gap-1 overflow-x-auto px-1 pt-1.5 pb-0.5 scrollbar-none [mask-image:linear-gradient(to_right,black_calc(100%-20px),transparent)] [-webkit-mask-image:linear-gradient(to_right,black_calc(100%-20px),transparent)]"
        >
          {LAYOUT_CHIPS.map(({ value, label, Icon, isNew }) => {
            const active = layout === value;
            return (
              // The text label is hidden below `sm`, and Lighthouse measures the
              // stand at 390px: without this the chips are unnamed icon buttons
              // exactly on the width the audit reports.
              <button
                key={value}
                type="button"
                aria-pressed={active}
                // Must include the "NEW" badge: below `sm` the visible text of
                // the chip is exactly that badge, and an accessible name that
                // omits visible text breaks WCAG 2.5.3.
                aria-label={isNew ? `${label} NEW` : label}
                onClick={() => onLayoutChange(value)}
                className={cn(
                  'flex items-center gap-1.5 shrink-0 rounded-[var(--r-md)] px-2.5 py-[5px] max-md:min-h-11 text-[12px] transition-all duration-[180ms] border',
                  active
                    ? 'gallery-chip-active relative font-semibold text-[var(--accent-on)]'
                    : 'font-medium text-[var(--obs-muted)] bg-[var(--surface-0)] border-[var(--surface-border)] hover:bg-[var(--accent-tint-soft)] hover:border-[var(--amber-border)] hover:text-[var(--amber)]',
                )}
              >
                <Icon className="shrink-0 opacity-90" />
                <span className="hidden sm:inline whitespace-nowrap leading-none">{label}</span>
                {isNew && (
                  <span
                    className={cn(
                      'ml-0.5 rounded px-1 py-0.5 text-xs font-bold uppercase tracking-[0.08em] leading-none',
                      active
                        ? 'text-[var(--accent-on)] bg-[rgba(0,0,0,0.12)] dark:bg-[rgba(26,15,5,0.25)]'
                        : 'text-[var(--amber)] bg-[var(--accent-badge-bg)]',
                    )}
                  >
                    NEW
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
      {securityOpen && <SecurityModal open={securityOpen} onClose={() => setSecurityOpen(false)} />}
    </header>
  );
}

export function GalleryCountRow({
  photoCount,
  layoutLabel,
  sortLine,
  sortArrow,
  folderTitle,
  mediaFilter = 'all',
  onMediaFilterChange,
  hasVideos = false,
  hasCovers = false,
  searchQuery = '',
  onSearchQueryChange,
}: {
  photoCount: number;
  layoutLabel: string;
  sortLine: string;
  sortArrow: string;
  folderTitle?: string;
  mediaFilter?: MediaFilter;
  onMediaFilterChange?: (filter: MediaFilter) => void;
  hasVideos?: boolean;
  hasCovers?: boolean;
  searchQuery?: string;
  onSearchQueryChange?: (q: string) => void;
}): ReactNode {
  const showFilters = Boolean(onMediaFilterChange && (hasVideos || hasCovers));
  return (
    <div className="gallery-grid-shell mt-5 pt-1 pb-1 space-y-2.5">
      {folderTitle && (
        <h2
          className="text-2xl sm:text-3xl tracking-tight text-[var(--fg)] leading-tight"
          style={{ fontFamily: 'var(--serif)' }}
        >
          {folderTitle}
        </h2>
      )}
      <div className="flex flex-wrap items-center gap-2.5 text-xs font-mono uppercase tracking-[0.18em] text-[var(--obs-muted)]">
        <span className="min-w-0 shrink whitespace-normal sm:whitespace-nowrap">
          {photoCount} фото · {layoutLabel} · {sortLine} {sortArrow}
        </span>
        <span className="h-px min-w-[2rem] flex-1 bg-[var(--rule)]" aria-hidden />
        {showFilters && onMediaFilterChange && (
          <div className="flex items-center gap-1" role="group" aria-label="Фильтр медиа">
            {(
              [
                { value: 'all', label: 'Все', show: true },
                { value: 'video', label: 'Видео', show: hasVideos },
                { value: 'covers', label: 'Обложки', show: hasCovers },
              ] as const
            )
              .filter((item) => item.show)
              .map(({ value, label }) => {
                const active = mediaFilter === value;
                return (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onMediaFilterChange(value)}
                    className={cn(
                      'rounded-[var(--r-sm)] px-2 py-0.5 text-xs font-mono normal-case tracking-normal transition-colors border',
                      active
                        ? 'border-[var(--amber-border)] bg-[var(--amber-tint)] text-[var(--amber)] font-semibold'
                        : 'border-[var(--surface-border)] bg-[var(--surface-0)] text-[var(--obs-muted)] hover:text-[var(--fg)]',
                    )}
                  >
                    {label}
                  </button>
                );
              })}
          </div>
        )}
        {onSearchQueryChange && (
          <label className="relative flex items-center w-[150px] sm:w-[180px]">
            <Search className="pointer-events-none absolute left-2 h-3.5 w-3.5 text-[var(--obs-muted)]" aria-hidden />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => onSearchQueryChange(e.target.value)}
              placeholder="Поиск…"
              aria-label="Поиск фото по имени"
              className="h-7 w-full rounded-[var(--r-sm)] border border-[var(--surface-border)] bg-[var(--surface-0)] pl-7 pr-6 font-sans text-xs normal-case tracking-normal text-[var(--fg)] placeholder:text-[var(--obs-muted-dim)] outline-none focus:border-[var(--amber-border)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => onSearchQueryChange('')}
                className="absolute right-1.5 text-[var(--obs-muted)] hover:text-[var(--fg)]"
                aria-label="Очистить поиск"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </label>
        )}
      </div>
    </div>
  );
}

export function GalleryFooter(): ReactNode {
  return (
    <footer className="mt-auto border-t border-[var(--rule)] bg-[var(--bg)] px-6 py-10 pb-7 max-sm:px-4">
      <div className="mx-auto flex max-w-[1440px] flex-col items-center gap-6 text-center md:flex-row md:items-center md:justify-between md:gap-4 md:text-left">
        <p className="order-2 font-mono text-xs tracking-[0.12em] text-[var(--obs-muted)] md:order-1 md:w-[min(100%,220px)] md:shrink-0 md:text-left">
          © photo.gallery · 1pg
        </p>
        <p
          className="order-1 w-full max-w-xl px-2 text-center text-sm italic leading-snug text-[var(--obs-muted)] md:order-2 md:flex-1"
          style={{ fontFamily: 'var(--serif)' }}
        >
          every frame a held breath.
        </p>
        <p className="order-3 font-mono text-xs tracking-[0.18em] text-[var(--obs-muted)] md:w-[min(100%,220px)] md:shrink-0 md:text-right">
          <button
            type="button"
            // leading-[1.7]: at this 10px size the default line-height leaves the glyph ink
            // sitting flush against the top of the button's box (measured against the deployed
            // font) — this is the smallest value that centers it.
            className="hover:text-[var(--amber)] transition-colors leading-[1.7]"
            onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          >
            ↑ НАВЕРХ
          </button>
        </p>
      </div>
    </footer>
  );
}
