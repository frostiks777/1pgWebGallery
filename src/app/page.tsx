'use client';

import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef, useSyncExternalStore } from 'react';
import dynamic from 'next/dynamic';
import {
  RefreshCw,
  ImageOff,
  Loader2,
  Folder,
  ChevronUp,
  XCircle,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { JustifiedLayout } from '@/components/gallery/JustifiedLayout';
import {
  GalleryChrome,
  GalleryCountRow,
  GalleryFooter,
  type MediaFilter,
  type SortOption as GallerySortOption,
  type WebDavIndicator,
} from '@/components/gallery/GalleryChrome';
import type { Photo, CollageLayout } from '@/components/gallery/types';
import { imageUrl as buildImageUrl } from '@/lib/imageUrl';

// #219 (#119): `masonry` is the SSR/default layout, so it stays eager to avoid
// an extra network hop and layout shift on first paint. The other five layouts
// and the closed Lightbox (@radix-ui/react-dialog) were ~60% of the initial app
// chunk despite never running on initial `/` load; importing each module
// directly (bypassing `@/components/gallery`) lets Turbopack emit separate
// async chunks.
const MasonryLayout = dynamic(() => import('@/components/gallery/MasonryLayout').then((m) => m.MasonryLayout));
const BentoLayout = dynamic(() => import('@/components/gallery/BentoLayout').then((m) => m.BentoLayout));
const HoneycombLayout = dynamic(() => import('@/components/gallery/HoneycombLayout').then((m) => m.HoneycombLayout));
const WaveLayout = dynamic(() => import('@/components/gallery/WaveLayout').then((m) => m.WaveLayout));
const MinimalismLayout = dynamic(() => import('@/components/gallery/MinimalismLayout').then((m) => m.MinimalismLayout));
const AlbumLayout = dynamic(() => import('@/components/gallery/AlbumLayout').then((m) => m.AlbumLayout));
const EditorialLayout = dynamic(() => import('@/components/gallery/EditorialLayout').then((m) => m.EditorialLayout));
const Lightbox = dynamic(() => import('@/components/gallery/Lightbox').then((m) => m.Lightbox), { ssr: false });
// #302: AuthGate is only rendered when the password gate is active and locked,
// and TimelineView only when a folder spans 2+ months — lazy-loading both keeps
// them (and their icons/scrubber) out of the initial `/` bundle.
const AuthGate = dynamic(() => import('@/components/gallery/AuthGate').then((m) => m.AuthGate), { ssr: false });
const TimelineView = dynamic(() => import('@/components/gallery/TimelineView').then((m) => m.TimelineView), { ssr: false });

function hasMultipleMonths(photos: Photo[]): boolean {
  let firstKey: string | null = null;
  for (const photo of photos) {
    const rawDate = photo.lastModified ? new Date(photo.lastModified) : null;
    const key =
      rawDate !== null && !Number.isNaN(rawDate.getTime())
        ? `${rawDate.getFullYear()}-${rawDate.getMonth()}`
        : 'unknown';
    if (firstKey === null) {
      firstKey = key;
    } else if (key !== firstKey) {
      return true;
    }
  }
  return false;
}

type SortOption = GallerySortOption;

const VALID_OBSIDIAN_MODES: CollageLayout[] = [
  'masonry',
  'honeycomb',
  'minimalism',
  'album',
  'justified',
  'editorial',
];

interface FolderInfo {
  name: string;
  path: string;
  lastModified?: string;
  previewPhotos?: string[];
}

interface PhotosResponse {
  success: boolean;
  mode: 'demo' | 'webdav';
  photos: Photo[];
  error?: string;
}

interface FoldersResponse {
  success: boolean;
  folders: FolderInfo[];
  error?: string;
}

function layoutCountLabel(layout: CollageLayout): string {
  switch (layout) {
    case 'masonry':
      return 'MASONRY';
    case 'bento':
      return 'BENTO';
    case 'honeycomb':
      return 'HONEYCOMB';
    case 'wave':
      return 'WAVE';
    case 'minimalism':
      return 'MINIMAL';
    case 'album':
      return 'ALBUM';
    case 'justified':
      return 'JUSTIFIED';
    case 'editorial':
      return 'EDITORIAL';
    default:
      return 'JUSTIFIED';
  }
}

function sortCountParts(opt: SortOption): { line: string; arrow: string } {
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

function isValidLayout(raw: string): boolean {
  return VALID_OBSIDIAN_MODES.includes(raw as CollageLayout);
}

const SORT_STORAGE_KEY = 'obsidian:sortByPath';
const DEFAULT_SORT_OPTION: SortOption = 'date-desc';
const VALID_SORT_OPTIONS: readonly SortOption[] = ['name-asc', 'name-desc', 'date-asc', 'date-desc'];

function isValidSortOption(raw: unknown): raw is SortOption {
  return typeof raw === 'string' && VALID_SORT_OPTIONS.includes(raw as SortOption);
}

function parseSortMap(raw: string): Record<string, SortOption> {
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const result: Record<string, SortOption> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (isValidSortOption(v)) result[k] = v;
    }
    return result;
  } catch {
    return {};
  }
}

/**
 * A minimal localStorage-backed external store.
 *
 * Reading a persisted value into state from an effect is the
 * setState-in-effect anti-pattern, and doing it in a lazy `useState`
 * initializer instead would hydrate the server-rendered "masonry/light" markup
 * with whatever happens to be in storage — a hydration mismatch.
 * `useSyncExternalStore` is the supported way out: the server snapshot is the
 * fallback, the stored value lands right after hydration, and the component
 * re-renders on its own when it changes.
 *
 * Same-tab writes notify the local listeners directly (the native `storage`
 * event only fires in *other* tabs), so both paths stay in sync.
 */
function createStoredStore<T extends string>(opts: {
  keys: string[];
  read: () => T;
  server: T;
  write: (next: T) => void;
}) {
  const listeners = new Set<() => void>();
  const notify = () => {
    for (const listener of listeners) listener();
  };
  const onStorage = (e: StorageEvent) => {
    if (e.key === null || opts.keys.includes(e.key)) notify();
  };
  // The cross-tab listener is bound on the first subscriber and released with
  // the last one. Binding it in the factory body instead left a permanent
  // `window` listener per store, with no path that could ever remove it — and
  // StrictMode's double-invoke of the `useMemo` that calls this factory doubled
  // it. `subscribe` is the only place `useSyncExternalStore` guarantees to pair
  // an effect with its cleanup.
  let windowBound = false;
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      if (!windowBound && typeof window !== 'undefined') {
        window.addEventListener('storage', onStorage);
        windowBound = true;
      }
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0 && windowBound) {
          window.removeEventListener('storage', onStorage);
          windowBound = false;
        }
      };
    },
    getSnapshot: opts.read,
    getServerSnapshot: () => opts.server,
    set(next: T) {
      opts.write(next);
      notify();
    },
  };
}

// Stable identity so `useMemo` dependents don't churn on every render.
const NO_COVERS: string[] = [];

// #143: /api/focus accepts at most 200 paths per request, and a cold thumbnail
// cache cannot answer on the first pass — one retry after the tiles have had
// time to request their thumbnails fills the rest.
const FOCUS_BATCH_SIZE = 200;
const FOCUS_RETRY_DELAY_MS = 4_000;

type MutationResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number };

// Mutations must be judged by the server answer, not by the request being
// sent: a 401/500 (or a malformed 200 without success:true) used to be
// swallowed by a bare catch, leaving the optimistic UI ahead of the server.
async function callMutation<T extends { success?: unknown }>(
  url: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: unknown,
): Promise<MutationResult<T>> {
  try {
    const res = await fetch(url, {
      method,
      headers: { 'Content-Type': 'application/json' },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      data = null;
    }
    if (!res.ok) return { ok: false, status: res.status };
    if (!data || typeof data !== 'object' || (data as { success?: unknown }).success !== true) {
      return { ok: false, status: res.status };
    }
    return { ok: true, data: data as T };
  } catch {
    return { ok: false, status: 0 };
  }
}

export default function GalleryPage() {
  // The unsorted folder listing straight from the API.
  const [originalPhotos, setOriginalPhotos] = useState<Photo[]>([]);
  // #143: per-photo crop focus, merged into `visiblePhotos` below. Separate
  // state so a late focus answer re-renders tiles without touching the listing.
  const [photoFocus, setPhotoFocus] = useState<Record<string, [number, number]>>({});
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [mutationError, setMutationError] = useState<string | null>(null);
  const [mode, setMode] = useState<'demo' | 'webdav'>('demo');
  // Layout lives in localStorage ('obsidian:mode'). Read through an external
  // store, written on change — the old pair of "read on mount" + "persist on
  // change" effects needed a `layoutPersistReady` ref to avoid writing the
  // default back over the stored value on first render.
  const layoutStore = useMemo(
    () =>
      createStoredStore<CollageLayout>({
        keys: ['obsidian:mode'],
        read: () => {
          try {
            const raw = localStorage.getItem('obsidian:mode');
            // 'empire' is the retired layout this replaces — falls back to masonry.
            return raw && isValidLayout(raw) ? (raw as CollageLayout) : 'justified';
          } catch {
            return 'justified';
          }
        },
        server: 'justified',
        write: (next) => {
          try {
            localStorage.setItem('obsidian:mode', next);
          } catch {
            /* ignore quota */
          }
        },
      }),
    [],
  );
  const layout = useSyncExternalStore(layoutStore.subscribe, layoutStore.getSnapshot, layoutStore.getServerSnapshot);
  const setLayout = useCallback((next: CollageLayout) => layoutStore.set(next), [layoutStore]);

  // prefers-reduced-motion: the media query *is* the state, so subscribe to it
  // instead of mirroring it into a `useState` from a mount effect (and its
  // 'change' listener). Server snapshot is "no preference".
  const reducedMotionQuery = useMemo(
    () => (typeof window === 'undefined' ? null : window.matchMedia('(prefers-reduced-motion: reduce)')),
    [],
  );
  const subscribeReducedMotion = useCallback(
    (onChange: () => void) => {
      if (!reducedMotionQuery) return () => { };
      reducedMotionQuery.addEventListener('change', onChange);
      return () => reducedMotionQuery.removeEventListener('change', onChange);
    },
    [reducedMotionQuery],
  );
  const readReducedMotion = useCallback(() => reducedMotionQuery?.matches ?? false, [reducedMotionQuery]);
  const preferReducedMotion = useSyncExternalStore(subscribeReducedMotion, readReducedMotion, () => false);

  // Folder navigation state (declared before sort because sort is keyed by path).
  // currentPath is relative to PHOTOS_DIR, empty string = root.
  const [currentPath, setCurrentPath] = useState('');

  // Per-folder sort lives in localStorage ('obsidian:sortByPath') as a JSON map
  // keyed by `currentPath` ('' = root). Root and each child folder are independent
  // and default to `date-desc`.
  const sortStore = useMemo(
    () =>
      createStoredStore<string>({
        keys: [SORT_STORAGE_KEY],
        read: () => {
          try {
            return localStorage.getItem(SORT_STORAGE_KEY) ?? '{}';
          } catch {
            return '{}';
          }
        },
        server: '{}',
        write: (next) => {
          try {
            localStorage.setItem(SORT_STORAGE_KEY, next);
          } catch {
            /* ignore quota */
          }
        },
      }),
    [],
  );
  const sortMapRaw = useSyncExternalStore(sortStore.subscribe, sortStore.getSnapshot, sortStore.getServerSnapshot);
  const sortByPath = useMemo(() => parseSortMap(sortMapRaw), [sortMapRaw]);
  const sortOption: SortOption = sortByPath[currentPath] ?? DEFAULT_SORT_OPTION;
  const setSortOption = useCallback(
    (next: SortOption) => {
      const current = parseSortMap(sortStore.getSnapshot());
      current[currentPath] = next;
      sortStore.set(JSON.stringify(current));
    },
    [sortStore, currentPath],
  );

  // What the gallery renders: the API listing in the selected sort order.
  // Derived rather than stored — sorting is a pure function of two pieces of
  // state, so it needs no synchronizing effect, and every writer below only has
  // to touch `originalPhotos`.
  const photos = useMemo(() => {
    const sorted = [...originalPhotos].sort((a, b) => {
      switch (sortOption) {
        case 'name-asc': return a.name.localeCompare(b.name, undefined, { numeric: true });
        case 'name-desc': return b.name.localeCompare(a.name, undefined, { numeric: true });
        case 'date-asc': return new Date(a.lastModified).getTime() - new Date(b.lastModified).getTime();
        case 'date-desc': return new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime();
        default: return 0;
      }
    });
    return sorted;
  }, [sortOption, originalPhotos]);

  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [currentPhotoIndex, setCurrentPhotoIndex] = useState(0);

  // Hidden photos (per-directory)
  const [hiddenPaths, setHiddenPaths] = useState<string[]>([]);

  // Photos marked for deletion (client-side pending list)
  const [deletePendingPaths, setDeletePendingPaths] = useState<string[]>([]);

  // Panorama photos (per-directory)
  const [panoramaPaths, setPanoramaPaths] = useState<string[]>([]);

  // Cover photos for the current folder (shown as folder preview in parent).
  // Stored per directory: a missing key means "not fetched for that folder
  // yet", which is exactly what the old `coversInitialized` flag expressed —
  // except it had to be reset from a folder-change effect.
  const [coversByDir, setCoversByDir] = useState<Record<string, string[]>>({});
  const MAX_COVERS = 3;

  // Scroll-to-top visibility
  const [showScrollTop, setShowScrollTop] = useState(false);

  // Auth state
  const [authRequired, setAuthRequired] = useState(false);
  const [isAuthenticated, setIsAuthenticated] = useState(true);
  // False until GET /api/auth has answered. `isAuthenticated` defaults to
  // true (correct for demo mode), but acting on that guess before the
  // password gate is known fired a 401 PATCH for anonymous visitors (#199).
  const [authResolved, setAuthResolved] = useState(false);
  const [authPassword, setAuthPassword] = useState('');
  const [authTotpEnabled, setAuthTotpEnabled] = useState(false);
  const [authTotpCode, setAuthTotpCode] = useState('');
  const [authPasskeyCount, setAuthPasskeyCount] = useState(0);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState(false);
  const [authErrorMessage, setAuthErrorMessage] = useState<string | null>(null);
  const skipBeforeUnload = useRef(false);
  const deleteInFlightRef = useRef(false);
  // Mirrors currentPath synchronously so async responses can be checked against
  // the folder the user is on now, before React commits the state update.
  const currentPathRef = useRef('');
  // Each loader gets a request id so a late response from an older visit
  // (A -> B -> A) or an older request in the same folder cannot overwrite a
  // newer listing. Metadata mutations also bump their id to discard an
  // in-flight GET that started before the mutation.
  const folderRequestSeqRef = useRef(0);
  const photoRequestSeqRef = useRef(0);
  const metadataRequestSeqRef = useRef(0);

  // Dark / light theme — same external-store treatment as the layout. With no
  // stored preference the OS setting wins, which is why `read` can only be
  // evaluated in the browser; the server snapshot is the light default.
  const themeStore = useMemo(
    () =>
      createStoredStore<'light' | 'dark'>({
        keys: ['obsidian:theme', 'theme'],
        read: () => {
          try {
            const saved = localStorage.getItem('obsidian:theme') || localStorage.getItem('theme');
            if (saved === 'dark' || saved === 'light') return saved;
          } catch {
            /* ignore */
          }
          return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
        },
        server: 'light',
        write: (next) => {
          try {
            localStorage.setItem('obsidian:theme', next);
            localStorage.setItem('theme', next);
          } catch {
            /* ignore quota */
          }
        },
      }),
    [],
  );
  const theme = useSyncExternalStore(themeStore.subscribe, themeStore.getSnapshot, themeStore.getServerSnapshot);
  const setTheme = useCallback((next: 'light' | 'dark') => themeStore.set(next), [themeStore]);

  // The only DOM work left for the theme, and it sets no state:
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', theme);
    root.classList.toggle('dark', theme === 'dark');
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme(theme === 'dark' ? 'light' : 'dark');
  }, [setTheme, theme]);

  // Check auth status on mount
  useEffect(() => {
    fetch('/api/auth')
      .then((r) => r.json())
      .then((data: { authenticated: boolean; required: boolean; totpEnabled?: boolean; passkeyCount?: number }) => {
        setAuthRequired(data.required);
        setIsAuthenticated(data.authenticated);
        setAuthTotpEnabled(Boolean(data.totpEnabled));
        setAuthPasskeyCount(typeof data.passkeyCount === 'number' ? data.passkeyCount : 0);
        setAuthResolved(true);
      })
      // On failure `authResolved` stays false on purpose: guessing "no gate"
      // and mutating would reintroduce the anonymous 401 (#199); covers just
      // stay uninitialised until the next page load.
      .catch(() => { });
  }, []);

  const [folders, setFolders] = useState<FolderInfo[]>([]);
  // Starts true: the initial load kicks off in a mount effect, and the folder
  // spinner is what that load shows. Callers that start a load later set the
  // flag themselves.
  const [isFoldersLoading, setIsFoldersLoading] = useState(true);

  const coverPaths = useMemo(() => coversByDir[currentPath] ?? NO_COVERS, [coversByDir, currentPath]);
  const coversInitialized = currentPath in coversByDir;
  const setCoverPaths = useCallback(
    (next: string[] | ((prev: string[]) => string[])) => {
      setCoversByDir((all) => {
        const prev = all[currentPath] ?? [];
        return { ...all, [currentPath]: typeof next === 'function' ? next(prev) : next };
      });
    },
    [currentPath],
  );

  const canLoadData = authResolved && (!authRequired || isAuthenticated);
  const isLocked = authResolved && authRequired && !isAuthenticated;

  // Fetch per-directory metadata (hidden + panoramas + covers) whenever folder changes
  useEffect(() => {
    if (!canLoadData) return;
    const dir = currentPath;
    const seq = ++metadataRequestSeqRef.current;
    const controller = new AbortController();
    const dirParam = dir ? `?dir=${encodeURIComponent(dir)}` : '?dir=';
    Promise.all([
      fetch(`/api/hidden${dirParam}`, { signal: controller.signal }).then((r) => r.json()).catch(() => ({ paths: [] })),
      fetch(`/api/panoramas${dirParam}`, { signal: controller.signal }).then((r) => r.json()).catch(() => ({ paths: [] })),
      fetch(`/api/covers${dirParam}`, { signal: controller.signal }).then((r) => r.json()).catch(() => ({ paths: [] })),
    ]).then(([hiddenData, panoramaData, coverData]) => {
      // A slow metadata response from the previous folder (or from before a
      // mutation in this folder) must not overwrite the current state.
      if (controller.signal.aborted || currentPathRef.current !== dir || metadataRequestSeqRef.current !== seq) return;
      if (Array.isArray(hiddenData.paths)) setHiddenPaths(hiddenData.paths);
      if (Array.isArray(panoramaData.paths)) setPanoramaPaths(panoramaData.paths);
      // Always write the key, empty list included: its presence is what marks
      // this folder's covers as loaded.
      setCoverPaths(Array.isArray(coverData.paths) ? coverData.paths : []);
    });
    return () => controller.abort();
  }, [canLoadData, currentPath, setCoverPaths]);

  // Auto-populate covers on first visit to a folder that has none yet
  useEffect(() => {
    // Never guess the gate state: until /api/auth answers, `isAuthenticated`
    // is the demo-mode default and a PATCH would answer 401 for anonymous
    // visitors, which is exactly the console error Lighthouse flagged (#199).
    if (!authResolved) return;
    // Mutating .data/dir-meta is owner-only (#151); the anonymous read path
    // already degrades to `{ paths: [] }`, so there is nothing to initialise.
    if (authRequired && !isAuthenticated) return;
    if (!coversInitialized || coverPaths.length > 0 || isLoading || photos.length === 0) return;
    const firstN = photos.slice(0, MAX_COVERS).map((p) => p.path);
    fetch('/api/covers', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ paths: firstN, dir: currentPath }),
    })
      .then((resp) => {
        // Only reflect the covers locally once the server has actually
        // accepted them. A plain `.catch(() => {}).then(...)` ran the `then`
        // on rejection too, so a failed PATCH left the UI advertising covers
        // that were never persisted.
        if (resp.ok) setCoverPaths(firstN);
      })
      .catch(() => { });
  }, [authResolved, authRequired, isAuthenticated, coversInitialized, coverPaths.length, isLoading, photos, currentPath, MAX_COVERS, setCoverPaths]);

  // Scroll-to-top: show button after scrolling 300px
  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 300);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  // Confirm before leaving / closing the page (skip on planned reloads)
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (skipBeforeUnload.current) return;
      e.preventDefault();
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, []);

  // Thumbnail generation state
  const [genStatus, setGenStatus] = useState<'idle' | 'running' | 'done'>('idle');
  const [genProgress, setGenProgress] = useState(0);
  const [genTooltip, setGenTooltip] = useState('Сгенерировать миниатюры для текущей папки');

  // Reads the batch job status off the server. Kept as a function of `data`
  // rather than as the fetch itself, so the poll below and the one-shot mount
  // check can each own their own request (and their own cancellation).
  const applyGenerateStatus = useCallback((data: {
    running?: boolean;
    progress?: number;
    done?: number;
    total?: number;
    skipped?: number;
    errors?: number;
    finishedAt?: string | null;
  }) => {
    if (data.running) {
      setGenStatus('running');
      setGenProgress(data.progress || 0);
      setGenTooltip(`Generating... ${data.done}/${data.total} (${data.progress}%)`);
    } else if (data.finishedAt) {
      setGenStatus('done');
      setGenProgress(100);
      const skipped = data.skipped || 0;
      const errors = data.errors || 0;
      setGenTooltip(`Done: ${data.done} processed, ${skipped} skipped${errors > 0 ? `, ${errors} errors` : ''}. Click to re-check.`);
    }
  }, []);

  const fetchGenerateStatus = useCallback(
    () => fetch('/api/images/generate').then((r) => r.json()).then(applyGenerateStatus).catch(() => { }),
    [applyGenerateStatus],
  );

  useEffect(() => {
    if (genStatus !== 'running') return;
    const iv = setInterval(fetchGenerateStatus, 2000);
    return () => clearInterval(iv);
  }, [genStatus, fetchGenerateStatus]);

  // One-shot status check on mount. The state writes live in the promise
  // chain, not in the effect body, so this is a fetch — not a setState-in-effect.
  useEffect(() => {
    if (!canLoadData) return;
    let cancelled = false;
    fetch('/api/images/generate')
      .then((r) => r.json())
      .then((data) => {
        if (!cancelled) applyGenerateStatus(data);
      })
      .catch(() => { });
    return () => {
      cancelled = true;
    };
  }, [canLoadData, applyGenerateStatus]);

  const handleGenerate = useCallback(async () => {
    try {
      setGenStatus('running');
      setGenProgress(0);
      setGenTooltip('Starting...');
      await fetch('/api/images/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: currentPath || undefined }),
      });
    } catch {
      setGenStatus('idle');
      setGenTooltip('Generate all thumbnails');
    }
  }, [currentPath]);

  // The two loaders below touch state only inside their promise callbacks.
  // That is deliberate: the folder-change effect that used to call them set
  // `isLoading`/`isFoldersLoading` synchronously, which is exactly the
  // setState-in-effect pattern. Callers now own the "a load started" flags —
  // `goToPath` and `handleRefresh` for later loads, and the initial `true`
  // values for the mount load.
  const fetchFolders = useCallback((path: string) => {
    const seq = ++folderRequestSeqRef.current;
    const params = path ? `?path=${encodeURIComponent(path)}` : '';
    return fetch(`/api/folders${params}`)
      .then((r) => r.json())
      .then((data: FoldersResponse) => {
        if (currentPathRef.current !== path || folderRequestSeqRef.current !== seq) return;
        setFolders(data.success ? data.folders : []);
      })
      .catch(() => {
        if (currentPathRef.current !== path || folderRequestSeqRef.current !== seq) return;
        setFolders([]);
      })
      .finally(() => {
        if (currentPathRef.current === path && folderRequestSeqRef.current === seq) {
          setIsFoldersLoading(false);
        }
      });
  }, []);

  const fetchPhotos = useCallback((path: string) => {
    const seq = ++photoRequestSeqRef.current;
    const params = path ? `?path=${encodeURIComponent(path)}` : '';
    return fetch(`/api/photos${params}`)
      .then((r) => r.json())
      .then((data: PhotosResponse) => {
        // A folder switch can happen while a slow request (e.g. the listing
        // reload after a partial delete) is in flight; never let its response
        // overwrite the folder the user is looking at now.
        if (currentPathRef.current !== path || photoRequestSeqRef.current !== seq) return;
        setMode(data.mode);
        if (data.success) {
          setError(null);
          setOriginalPhotos(data.photos);
        } else {
          setError(data.error || 'Failed to fetch photos');
          setOriginalPhotos([]);
        }
      })
      .catch((err: unknown) => {
        if (currentPathRef.current !== path || photoRequestSeqRef.current !== seq) return;
        setError(err instanceof Error ? err.message : 'Failed to load photos');
        setOriginalPhotos([]);
      })
      .finally(() => {
        if (currentPathRef.current === path && photoRequestSeqRef.current === seq) {
          setIsLoading(false);
        }
      });
  }, []);

  // Initial load — wait until GET /api/auth confirms access so anonymous
  // visitors behind the full-site gate never fire 401 data requests (#289).
  useEffect(() => {
    if (!canLoadData) return;
    fetchFolders('');
    fetchPhotos('');
  }, [canLoadData, fetchFolders, fetchPhotos]);

  // #143: crop focus is fetched in the background and only ever changes
  // `object-position`, so tiles render exactly as #142 immediately and sharpen
  // later without a layout shift. The retry pass exists because a cold
  // thumbnail cache has nothing to derive a focus from on the first ask:
  // /api/images writes it while the tiles' thumbnails are being generated.
  useEffect(() => {
    // Never guess the gate state: until /api/auth answers, `isAuthenticated`
    // is the demo-mode default and POST /api/focus returns 403 for anonymous
    // visitors, logging a console error in Lighthouse (same pattern as #199).
    if (!authResolved) return;
    const paths = originalPhotos.map((photo) => photo.path);
    if ((authRequired && !isAuthenticated) || paths.length === 0) {
      setPhotoFocus({});
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const fetchFocus = async (chunk: string[]): Promise<Record<string, [number, number]>> => {
      const res = await fetch('/api/focus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paths: chunk }),
        signal: controller.signal,
      });
      if (!res.ok) return {};
      const data = (await res.json()) as { points?: Record<string, [number, number]> };
      return data.points ?? {};
    };

    const fetchAll = async (subset: string[]): Promise<Record<string, [number, number]>> => {
      const points: Record<string, [number, number]> = {};
      for (let i = 0; i < subset.length; i += FOCUS_BATCH_SIZE) {
        Object.assign(points, await fetchFocus(subset.slice(i, i + FOCUS_BATCH_SIZE)));
      }
      return points;
    };

    void (async () => {
      try {
        const first = await fetchAll(paths);
        if (cancelled) return;
        setPhotoFocus(first);

        const missing = paths.filter((path) => !first[path]);
        if (missing.length === 0) return;
        retryTimer = setTimeout(async () => {
          if (cancelled) return;
          try {
            const late = await fetchAll(missing);
            if (!cancelled && Object.keys(late).length > 0) {
              setPhotoFocus((prev) => ({ ...prev, ...late }));
            }
          } catch {
            // Folder changed mid-retry — the first pass is enough.
          }
        }, FOCUS_RETRY_DELAY_MS);
      } catch {
        // Abort on folder switch is the common case; a failed batch keeps every
        // tile on the #142 default, which is also what a photo without focus uses.
      }
    })();

    return () => {
      cancelled = true;
      controller.abort();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [authResolved, authRequired, isAuthenticated, originalPhotos]);

  const handleAuthSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError(false);
    setAuthErrorMessage(null);
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          password: authPassword,
          totpCode: authTotpEnabled ? authTotpCode : undefined,
        }),
      });
      if (res.ok) {
        skipBeforeUnload.current = true;
        window.location.reload();
        return;
      } else {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        const msg =
          errData.error && errData.error !== 'Invalid password'
            ? errData.error
            : 'Неверный пароль';
        setAuthErrorMessage(msg);
        setAuthError(true);
        setTimeout(() => setAuthError(false), 3000);
      }
    } catch {
      setAuthErrorMessage('Ошибка сети');
      setAuthError(true);
      setTimeout(() => setAuthError(false), 3000);
    } finally {
      setAuthLoading(false);
    }
  }, [authPassword, authTotpEnabled, authTotpCode]);

  const handleLogout = useCallback(async () => {
    try {
      await fetch('/api/auth', { method: 'DELETE' });
    } catch {
      /* ignore network errors and lock UI regardless */
    }
    setIsAuthenticated(false);
    setAuthPassword('');
    setOriginalPhotos([]);
    setFolders([]);
    setPhotoFocus({});
    setLightboxOpen(false);
  }, []);

  const handlePhotoClick = useCallback((photo: Photo, index: number) => {
    setCurrentPhotoIndex(index);
    setLightboxOpen(true);
  }, []);

  // Folder navigation = the event that starts the load. Keeping the fetch here
  // (instead of reacting to `currentPath` from an effect) is what lets the
  // loaders stay free of synchronous state writes.
  const goToPath = useCallback((path: string) => {
    currentPathRef.current = path;
    setCurrentPath(path);
    setIsLoading(true);
    setIsFoldersLoading(true);
    setError(null);
    setMutationError(null);
    fetchFolders(path);
    fetchPhotos(path);
  }, [fetchFolders, fetchPhotos]);

  // folder.path is relative to PHOTOS_DIR (e.g. "Event1" or "Event1/Sub")
  const navigateInto = useCallback((folder: FolderInfo) => {
    goToPath(folder.path);
  }, [goToPath]);

  // Breadcrumbs: split current absolute path into segments for display.
  // The first breadcrumb is always "Home" (maps to path="").
  const breadcrumbs: { label: string; path: string }[] = useMemo(() => {
    if (!currentPath) return [{ label: 'Home', path: '' }];
    const segments = currentPath.split('/').filter(Boolean);
    const crumbs: { label: string; path: string }[] = [{ label: 'Home', path: '' }];
    segments.forEach((seg, i) => {
      crumbs.push({
        label: seg,
        path: segments.slice(0, i + 1).join('/'),
      });
    });
    return crumbs;
  }, [currentPath]);

  const handleRefresh = useCallback(() => {
    setIsLoading(true);
    setIsFoldersLoading(true);
    setError(null);
    setMutationError(null);
    fetchFolders(currentPath);
    fetchPhotos(currentPath);
  }, [currentPath, fetchFolders, fetchPhotos]);

  const scrollToTop = useCallback(() => {
    const start = window.scrollY;
    if (start === 0) return;
    const duration = 1000;
    const startTime = performance.now();
    const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
    const step = (now: number) => {
      const p = Math.min((now - startTime) / duration, 1);
      window.scrollTo(0, start * (1 - ease(p)));
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }, []);

  const reportMutationFailure = useCallback((status: number, fallbackMessage: string) => {
    if (status === 401) {
      const message = 'Сессия истекла. Войдите снова.';
      setMutationError(message);
      if (authRequired) {
        setAuthErrorMessage(message);
        setAuthError(true);
        setIsAuthenticated(false);
      }
      return;
    }
    setMutationError(fallbackMessage);
  }, [authRequired]);

  const handleHidePhoto = useCallback(async (photo: Photo) => {
    setMutationError(null);
    const dir = currentPath;
    const result = await callMutation<{ success?: boolean }>('/api/hidden', 'POST', {
      path: photo.path,
      dir,
    });
    if (!result.ok) {
      reportMutationFailure(result.status, 'Не удалось скрыть фото. Попробуйте ещё раз.');
      return;
    }
    if (currentPathRef.current !== dir) return;
    metadataRequestSeqRef.current += 1;

    const currentVisible = photos.filter((p) => !hiddenPaths.includes(p.path));
    const hiddenIdx = currentVisible.findIndex((p) => p.path === photo.path);
    const newVisible = currentVisible.filter((p) => p.path !== photo.path);

    if (lightboxOpen) {
      if (newVisible.length === 0) {
        setLightboxOpen(false);
      } else {
        setCurrentPhotoIndex(Math.min(Math.max(hiddenIdx, 0), newVisible.length - 1));
      }
    }

    setHiddenPaths((prev) => (prev.includes(photo.path) ? prev : [...prev, photo.path]));
  }, [currentPath, lightboxOpen, photos, hiddenPaths, reportMutationFailure]);

  const handleShowAll = useCallback(async () => {
    setMutationError(null);
    const dir = currentPath;
    const result = await callMutation<{ success?: boolean }>('/api/hidden', 'PATCH', {
      paths: [],
      dir,
    });
    if (!result.ok) {
      reportMutationFailure(result.status, 'Не удалось показать скрытые фото. Попробуйте ещё раз.');
      return;
    }
    if (currentPathRef.current !== dir) return;
    metadataRequestSeqRef.current += 1;
    setHiddenPaths([]);
  }, [currentPath, reportMutationFailure]);

  const handleDeletePhoto = useCallback((photo: Photo) => {
    const currentVisible = photos.filter(
      (p) => !hiddenPaths.includes(p.path) && !deletePendingPaths.includes(p.path),
    );
    const idx = currentVisible.findIndex((p) => p.path === photo.path);
    const newVisible = currentVisible.filter((p) => p.path !== photo.path);

    if (lightboxOpen) {
      if (newVisible.length === 0) {
        setLightboxOpen(false);
      } else {
        setCurrentPhotoIndex(Math.min(Math.max(idx, 0), newVisible.length - 1));
      }
    }

    setDeletePendingPaths((prev) => (prev.includes(photo.path) ? prev : [...prev, photo.path]));
    setHiddenPaths((prev) => (prev.includes(photo.path) ? prev : [...prev, photo.path]));
  }, [photos, hiddenPaths, deletePendingPaths, lightboxOpen]);

  const handleConfirmDelete = useCallback(async () => {
    if (deletePendingPaths.length === 0 || deleteInFlightRef.current) return;
    if (!window.confirm(`Удалить ${deletePendingPaths.length} фото без возможности восстановления?`)) return;

    deleteInFlightRef.current = true;
    const pending = deletePendingPaths;
    const dir = currentPath;
    setMutationError(null);
    const restorePending = () => {
      setHiddenPaths((prev) => prev.filter((p) => !pending.includes(p)));
      setDeletePendingPaths((prev) => prev.filter((p) => !pending.includes(p)));
    };

    try {
      const result = await callMutation<{ success?: boolean; deleted?: number; errors?: number }>(
        '/api/photos/delete',
        'POST',
        { paths: pending, dir },
      );
      if (!result.ok) {
        restorePending();
        reportMutationFailure(result.status, 'Не удалось удалить фото. Попробуйте ещё раз.');
        return;
      }

      const deleted = typeof result.data.deleted === 'number' ? result.data.deleted : 0;
      const errors = typeof result.data.errors === 'number' ? result.data.errors : 0;
      if (deleted < pending.length || errors > 0) {
        restorePending();
        if (deleted > 0) {
          // The response reports only counts, not which paths failed, so ask
          // the server for the surviving listing instead of guessing.
          if (currentPathRef.current === dir) void fetchPhotos(dir);
          setMutationError(
            `Удалено ${deleted} из ${pending.length} фото. Не удалось удалить остальные — список обновлён.`,
          );
        } else {
          setMutationError('Не удалось удалить фото. Попробуйте ещё раз.');
        }
        return;
      }

      // The sorted view is derived from originalPhotos, so dropping the photos
      // here is enough — the gallery re-sorts itself.
      if (currentPathRef.current === dir) {
        setOriginalPhotos((prev) => prev.filter((p) => !pending.includes(p.path)));
      }
      restorePending();
    } finally {
      deleteInFlightRef.current = false;
    }
  }, [deletePendingPaths, currentPath, fetchPhotos, reportMutationFailure]);

  const handleRestoreDeleted = useCallback(() => {
    setHiddenPaths((prev) => prev.filter((p) => !deletePendingPaths.includes(p)));
    setDeletePendingPaths([]);
  }, [deletePendingPaths]);

  const handleTogglePanorama = useCallback(async (photo: Photo) => {
    const isCurrentlyPanorama = panoramaPaths.includes(photo.path);
    setMutationError(null);
    const dir = currentPath;
    const result = await callMutation<{ success?: boolean }>(
      '/api/panoramas',
      isCurrentlyPanorama ? 'DELETE' : 'POST',
      { path: photo.path, dir },
    );
    if (!result.ok) {
      reportMutationFailure(result.status, 'Не удалось изменить отметку панорамы. Попробуйте ещё раз.');
      return;
    }
    if (currentPathRef.current !== dir) return;
    metadataRequestSeqRef.current += 1;
    setPanoramaPaths((prev) => {
      const currently = prev.includes(photo.path);
      if (isCurrentlyPanorama) return currently ? prev.filter((p) => p !== photo.path) : prev;
      return currently ? prev : [...prev, photo.path];
    });
  }, [currentPath, panoramaPaths, reportMutationFailure]);

  const handleToggleCover = useCallback(async (photo: Photo) => {
    const isCurrentlyCover = coverPaths.includes(photo.path);
    const dir = currentPath;
    setMutationError(null);
    const result = await callMutation<{ success?: boolean; covers?: unknown }>(
      '/api/covers',
      isCurrentlyCover ? 'DELETE' : 'POST',
      { path: photo.path, dir },
    );
    if (!result.ok) {
      reportMutationFailure(result.status, 'Не удалось изменить обложку. Попробуйте ещё раз.');
      return;
    }
    if (currentPathRef.current === dir) metadataRequestSeqRef.current += 1;
    const covers = result.data.covers;
    if (Array.isArray(covers) && covers.every((p): p is string => typeof p === 'string')) {
      setCoverPaths(covers);
      return;
    }
    setCoverPaths((prev) => {
      if (isCurrentlyCover) return prev.filter((p) => p !== photo.path);
      if (prev.includes(photo.path)) return prev;
      if (prev.length >= MAX_COVERS) return [...prev.slice(1), photo.path];
      return [...prev, photo.path];
    });
  }, [currentPath, coverPaths, MAX_COVERS, reportMutationFailure, setCoverPaths]);

  const [mediaFilter, setMediaFilter] = useState<MediaFilter>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Photos visible to the user (hidden ones filtered out), with the #143 crop
  // focus merged in so layouts and the lightbox read it straight off the photo.
  const visiblePhotos = useMemo(() => {
    const shown = photos.filter((p) => !hiddenPaths.includes(p.path));
    if (Object.keys(photoFocus).length === 0) return shown;
    return shown.map((p) => {
      const focus = photoFocus[p.path];
      return focus ? { ...p, focus } : p;
    });
  }, [photos, hiddenPaths, photoFocus]);

  const hasVideos = useMemo(() => visiblePhotos.some((p) => Boolean(p.videoPath)), [visiblePhotos]);
  const hasCovers = useMemo(
    () => visiblePhotos.some((p) => coverPaths.includes(p.path)),
    [visiblePhotos, coverPaths],
  );

  const filteredPhotos = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return visiblePhotos.filter((p) => {
      if (mediaFilter === 'video' && !p.videoPath) return false;
      if (mediaFilter === 'covers' && !coverPaths.includes(p.path)) return false;
      if (q && !p.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [visiblePhotos, mediaFilter, searchQuery, coverPaths]);

  // Hidden photos that belong to the currently displayed folder only
  const hiddenInCurrentFolder = useMemo(
    () => originalPhotos.filter((p) => hiddenPaths.includes(p.path)),
    [originalPhotos, hiddenPaths],
  );

  const deletePendingInFolder = useMemo(
    () => originalPhotos.filter((p) => deletePendingPaths.includes(p.path)),
    [originalPhotos, deletePendingPaths],
  );

  const sortedFolders = useMemo(() => {
    return [...folders].sort((a, b) => {
      switch (sortOption) {
        case 'name-asc': return a.name.localeCompare(b.name, undefined, { numeric: true });
        case 'name-desc': return b.name.localeCompare(a.name, undefined, { numeric: true });
        case 'date-asc': {
          const ta = a.lastModified ? new Date(a.lastModified).getTime() : 0;
          const tb = b.lastModified ? new Date(b.lastModified).getTime() : 0;
          return ta !== tb ? ta - tb : a.name.localeCompare(b.name, undefined, { numeric: true });
        }
        case 'date-desc': {
          const ta = a.lastModified ? new Date(a.lastModified).getTime() : 0;
          const tb = b.lastModified ? new Date(b.lastModified).getTime() : 0;
          return ta !== tb ? tb - ta : a.name.localeCompare(b.name, undefined, { numeric: true });
        }
        default: return a.name.localeCompare(b.name, undefined, { numeric: true });
      }
    });
  }, [folders, sortOption]);

  const renderLayoutFor = useCallback((items: Photo[]) => {
    const onSectionPhotoClick = (photo: Photo, localIndex: number) => {
      const globalIdx = filteredPhotos.findIndex((p) => p.path === photo.path);
      handlePhotoClick(photo, globalIdx >= 0 ? globalIdx : localIndex);
    };
    const commonProps = {
      photos: items,
      onPhotoClick: onSectionPhotoClick,
      onHidePhoto: handleHidePhoto,
      onDeletePhoto: handleDeletePhoto,
      panoramaPaths,
      onTogglePanorama: handleTogglePanorama,
      coverPaths,
      onToggleCover: handleToggleCover,
    };
    switch (layout) {
      case 'masonry': return <MasonryLayout    {...commonProps} />;
      case 'bento': return <BentoLayout      {...commonProps} />;
      case 'honeycomb': return <HoneycombLayout  {...commonProps} />;
      case 'wave': return <WaveLayout       {...commonProps} />;
      case 'minimalism': return <MinimalismLayout {...commonProps} />;
      case 'album': return <AlbumLayout      {...commonProps} />;
      case 'justified': return <JustifiedLayout  {...commonProps} />;
      case 'editorial': return <EditorialLayout  {...commonProps} />;
      default: return <JustifiedLayout  {...commonProps} />;
    }
  }, [layout, filteredPhotos, handlePhotoClick, handleHidePhoto, handleDeletePhoto, panoramaPaths, handleTogglePanorama, coverPaths, handleToggleCover]);

  const isDateSort = sortOption === 'date-desc' || sortOption === 'date-asc';
  // Folders already separate single-event shoots, so timeline grouping and the
  // right-edge scrubber only activate when a folder spans 2+ months.
  const useTimeline = useMemo(
    () => isDateSort && hasMultipleMonths(filteredPhotos),
    [isDateSort, filteredPhotos],
  );

  const renderLayout = useMemo(
    () =>
      useTimeline ? (
        <TimelineView photos={filteredPhotos} renderSectionPhotos={renderLayoutFor} />
      ) : (
        renderLayoutFor(filteredPhotos)
      ),
    [useTimeline, renderLayoutFor, filteredPhotos],
  );

  const isAtRoot = currentPath === '';

  const sortParts = sortCountParts(sortOption);

  const webDavIndicator = useMemo<WebDavIndicator>(() => {
    if (isLoading) return 'pending';
    if (mode === 'demo') return 'demo';
    if (error) return 'disconnected';
    return 'connected';
  }, [isLoading, mode, error]);

  if (isLocked) {
    return (
      <AuthGate
        password={authPassword}
        onPasswordChange={setAuthPassword}
        totpEnabled={authTotpEnabled}
        totpCode={authTotpCode}
        onTotpCodeChange={setAuthTotpCode}
        passkeyCount={authPasskeyCount}
        onPasskeySuccess={() => {
          skipBeforeUnload.current = true;
          window.location.reload();
        }}
        onSubmit={handleAuthSubmit}
        loading={authLoading}
        error={authError}
        errorMessage={authErrorMessage}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-[var(--bg)] text-[var(--fg)]">
      {/* #286: only show breadcrumbs inside subfolders — mounting the bar on `/`
          after /api/folders resolves grew the sticky header by ~48 px on mobile
          WebDAV and shifted the entire page down (CLS 0.143). */}
      <GalleryChrome
          mode={mode}
          webDavIndicator={webDavIndicator}
          layout={layout}
          onLayoutChange={setLayout}
          sortOption={sortOption}
          onSortChange={setSortOption}
          authRequired={authRequired}
          isAuthenticated={isAuthenticated}
          authPassword={authPassword}
          onAuthPasswordChange={setAuthPassword}
          onAuthSubmit={handleAuthSubmit}
          authLoading={authLoading}
          authError={authError}
          onLogout={handleLogout}
          hiddenInCurrentFolder={hiddenInCurrentFolder.length}
          onShowAllHidden={hiddenInCurrentFolder.length > 0 ? handleShowAll : undefined}
          deletePendingCount={deletePendingInFolder.length}
          onRestoreDeleted={deletePendingInFolder.length > 0 ? handleRestoreDeleted : undefined}
          onConfirmDelete={deletePendingInFolder.length > 0 ? handleConfirmDelete : undefined}
          genStatus={genStatus}
          genProgress={genProgress}
          genTooltip={genTooltip}
          onGenerate={handleGenerate}
          onRefresh={handleRefresh}
          isLoading={isLoading}
          isFoldersLoading={isFoldersLoading}
          theme={theme}
          onToggleTheme={toggleTheme}
          breadcrumbs={breadcrumbs}
          onBreadcrumbNavigate={goToPath}
          showBreadcrumbs={mode === 'webdav' && currentPath !== ''}
        />

        <main className="flex-1">
          {/* The count row is the gallery caption, so it lives inside <main>:
              kept as a sibling above it, its insertion on the first data load
              pushed the whole main column 122 px down and produced CLS 0.19
              (#202). Inside main its appearance moves nothing above it. */}
          {visiblePhotos.length > 0 && !isLoading && !isFoldersLoading && !error && (
            <GalleryCountRow
              photoCount={filteredPhotos.length}
              layoutLabel={layoutCountLabel(layout)}
              sortLine={sortParts.line}
              sortArrow={sortParts.arrow}
              folderTitle={currentPath !== '' ? breadcrumbs[breadcrumbs.length - 1]?.label : undefined}
              mediaFilter={mediaFilter}
              onMediaFilterChange={setMediaFilter}
              hasVideos={hasVideos}
              hasCovers={hasCovers}
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
            />
          )}

          {/* Folder grid */}
          {folders.length > 0 && (
            <div className="gallery-grid-shell mb-8 mt-8 pt-1">
              {isFoldersLoading ? (
                <div className="flex items-center gap-2 text-[var(--obs-muted)] py-4 font-mono text-sm">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--amber)]" />
                  <span>Загрузка папок…</span>
                </div>
              ) : (
                <>
                  {isAtRoot && photos.length === 0 ? null : (
                    <p className="text-xs font-mono uppercase tracking-[0.18em] text-[var(--obs-muted)] mb-3">
                      Папки
                    </p>
                  )}
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-3">
                    {sortedFolders.map((folder) => {
                      const previews = folder.previewPhotos ?? [];
                      // Covers come from dir-meta as paths only, so there is no
                      // mtime to put in the URL; v=4 still invalidates the preset.
                      return (
                        <button
                          key={folder.path}
                          type="button"
                          onClick={() => navigateInto(folder)}
                          className={`group flex flex-col items-center gap-2 p-3 rounded-[var(--r-md)] border border-[var(--rule)] bg-[var(--bg-elev)]/80 hover:border-[var(--amber-border)] hover:shadow-[var(--shadow-card)] transition-all text-left ${preferReducedMotion ? '' : 'hover:scale-[1.03] active:scale-[0.97]'
                            }`}
                        >
                          {previews.length === 0 ? (
                            <Folder className="h-10 w-10 text-amber-400 group-hover:text-amber-500 transition-colors my-2" />
                          ) : previews.length === 1 ? (
                            <div className="w-full aspect-[4/3] rounded-[var(--r-sm)] overflow-hidden bg-black/20">
                              <img
                                src={buildImageUrl(previews[0], 'thumbnail')}
                                alt=""
                                className="obs-thumb-crop w-full h-full object-cover"
                                loading="lazy"
                              />
                            </div>
                          ) : previews.length === 2 ? (
                            <div className="w-full aspect-[4/3] rounded-[var(--r-sm)] overflow-hidden bg-black/20 grid grid-cols-2 gap-0.5">
                              <img
                                src={buildImageUrl(previews[0], 'thumbnail')}
                                alt=""
                                className="obs-thumb-crop w-full h-full object-cover"
                                loading="lazy"
                              />
                              <img
                                src={buildImageUrl(previews[1], 'thumbnail')}
                                alt=""
                                className="obs-thumb-crop w-full h-full object-cover"
                                loading="lazy"
                              />
                            </div>
                          ) : (
                            <div className="w-full aspect-[4/3] rounded-[var(--r-sm)] overflow-hidden bg-black/20 grid grid-cols-[2fr_1fr] grid-rows-2 gap-0.5">
                              <img
                                src={buildImageUrl(previews[0], 'thumbnail')}
                                alt=""
                                className="obs-thumb-crop w-full h-full object-cover row-span-2"
                                loading="lazy"
                              />
                              <img
                                src={buildImageUrl(previews[1], 'thumbnail')}
                                alt=""
                                className="obs-thumb-crop w-full h-full object-cover"
                                loading="lazy"
                              />
                              <img
                                src={buildImageUrl(previews[2], 'thumbnail')}
                                alt=""
                                className="obs-thumb-crop w-full h-full object-cover"
                                loading="lazy"
                              />
                            </div>
                          )}
                          <span className="text-xs font-medium text-[var(--fg)] text-center leading-snug line-clamp-2 w-full">
                            {folder.name}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          {/* Loading state: wait for both photos and folders before painting the
              grid so a slower /api/folders response never inserts the folder
              shelf above already-rendered photos, and keep min-h-[100svh] so
              GalleryFooter starts below the fold instead of shifting off-screen
              when cards mount (CLS 0.11 on 390×844, #286). */}
          {(isLoading || (isFoldersLoading && folders.length === 0)) && (
            <div className="flex flex-col items-center justify-center min-h-[100svh]">
              <div className="flex flex-col items-center gap-3">
                <Loader2 className="h-10 w-10 text-[var(--amber)] animate-spin" />
                <p className="text-[var(--obs-muted)] font-mono text-sm">Загрузка фото…</p>
              </div>
            </div>
          )}

          {!isLoading && error && (
            <div className={`flex items-center justify-center min-h-[30vh] ${preferReducedMotion ? '' : 'gallery-layout-enter'}`}>
              <Card className="max-w-md w-full bg-white/80 dark:bg-slate-800/80 backdrop-blur-sm border-red-200 dark:border-red-900">
                <CardContent className="pt-6">
                  <div className="flex items-start gap-4">
                    <div className="flex-shrink-0 w-10 h-10 bg-red-100 dark:bg-red-900/30 rounded-full flex items-center justify-center">
                      <XCircle className="h-5 w-5 text-red-500" />
                    </div>
                    <div className="flex-1">
                      <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-1">Ошибка</h3>
                      <p className="text-sm text-slate-500 dark:text-slate-400 mb-3">{error}</p>
                      <Button size="sm" onClick={handleRefresh}>
                        <RefreshCw className="h-3 w-3 mr-1" />Повторить
                      </Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {!isLoading && !isFoldersLoading && !error && visiblePhotos.length === 0 && folders.length === 0 && (
            <div className={`flex items-center justify-center min-h-[30vh] ${preferReducedMotion ? '' : 'gallery-layout-enter'}`}>
              <Card className="max-w-sm w-full bg-white/80 dark:bg-slate-800/80 backdrop-blur-sm">
                <CardContent className="pt-6 text-center">
                  <ImageOff className="h-12 w-12 text-slate-300 dark:text-slate-600 mx-auto mb-3" />
                  <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-1">Папка пуста</h3>
                  <p className="text-sm text-slate-500 dark:text-slate-400">Здесь нет фотографий и подпапок.</p>
                </CardContent>
              </Card>
            </div>
          )}

          {!isLoading && !error && visiblePhotos.length > 0 && filteredPhotos.length === 0 && (
            <div className="gallery-grid-shell py-12 text-center font-mono text-sm text-[var(--obs-muted)]">
              Ничего не найдено по текущему фильтру.{' '}
              <button
                type="button"
                onClick={() => {
                  setMediaFilter('all');
                  setSearchQuery('');
                }}
                className="text-[var(--amber)] underline underline-offset-4 hover:opacity-80"
              >
                Сбросить
              </button>
            </div>
          )}

          {!isLoading && !isFoldersLoading && !error && filteredPhotos.length > 0 && (
            <div
              key={layout}
              className={preferReducedMotion ? '' : 'gallery-layout-enter'}
            >
              <div className="gallery-grid-shell">{renderLayout}</div>
            </div>
          )}
        </main>

        <GalleryFooter />

        {mutationError && (
          <div
            role="alert"
            className="fixed left-1/2 top-4 z-[100] w-[min(92vw,32rem)] -translate-x-1/2"
          >
            <div className="flex items-start gap-2 rounded-[var(--r-md)] border border-red-500/50 bg-[var(--bg-elev)] px-3 py-2 text-sm text-red-600 shadow-[var(--shadow-card)] dark:text-red-400">
              <XCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span className="flex-1">{mutationError}</span>
              <button
                type="button"
                onClick={() => setMutationError(null)}
                aria-label="Закрыть сообщение об ошибке"
                className="shrink-0 rounded p-0.5 hover:bg-red-500/10"
              >
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          </div>
        )}

        {lightboxOpen && (
          <Lightbox
            photos={filteredPhotos}
            currentIndex={currentPhotoIndex}
            isOpen={lightboxOpen}
            onClose={() => setLightboxOpen(false)}
            onHidePhoto={handleHidePhoto}
            onDeletePhoto={handleDeletePhoto}
            coverPaths={coverPaths}
            onToggleCover={handleToggleCover}
          />
        )}

        {/* Scroll to top button */}
        {showScrollTop && (
          <button
            type="button"
            onClick={scrollToTop}
            className={`fixed bottom-6 right-6 z-50 h-11 w-11 rounded-full border border-[var(--amber-border)] bg-[var(--amber-tint)] text-[var(--amber)] shadow-lg backdrop-blur-sm hover:bg-[rgba(230,168,90,0.2)] transition-colors flex items-center justify-center ${preferReducedMotion ? '' : 'gallery-layout-enter'
              }`}
            aria-label="Прокрутить вверх"
          >
            <ChevronUp className="h-5 w-5" />
          </button>
        )}
      </div>
  );
}
