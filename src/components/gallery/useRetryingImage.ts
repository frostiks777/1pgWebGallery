'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

// The server answers `503` while the single ffmpeg slot (#98) or the bounded
// sharp/WebDAV queues (#223) are busy. Because an <img> tag cannot read HTTP
// status codes, the client prevents queue storms from two sides:
//
// 1. A module-level thumbnail scheduler caps concurrent grid <img> loads at
//    MAX_CONCURRENT_THUMBS (10, comfortably below sharpQueue's 22 slots) and
//    prioritises cards inside or closest to the viewport via one shared
//    IntersectionObserver. Scrolled-past cards that have not started yet are
//    dropped from the wait queue so scrolling to the end of a 590-photo album
//    loads what the user is looking at right away.
// 2. Grid thumbnails release their slot during backoff, spread retries with
//    jitter (so 200 retries never fire in the same second), and self-heal if a
//    failed card leaves and re-enters the viewport. Lightbox uses
//    `throttled: false` so full-size viewer loads never wait behind grid cards.

const MAX_CONCURRENT_THUMBS = 10;
const SLOT_WATCHDOG_MS = 30_000;
const VIEWPORT_ROOT_MARGIN = '600px 0px';

const GRID_RETRY_DELAYS_MS = [2_000, 4_000, 7_000, 10_000, 14_000, 18_000];
const LIGHTBOX_RETRY_DELAYS_MS = [5_000, 10_000];

export interface UseRetryingImageOptions {
  /** Set `false` in Lightbox so the opened photo bypasses the grid pool. */
  throttled?: boolean;
  /** First-screen cards start requesting immediately without waiting for IO. */
  eager?: boolean;
}

interface SchedulerWaiter {
  id: symbol;
  seq: number;
  getElement: () => HTMLElement | null;
  onGrant: () => void;
}

const activeSlots = new Map<symbol, ReturnType<typeof setTimeout>>();
const waitQueue: SchedulerWaiter[] = [];
let waiterSeq = 0;
let pumpScheduled = false;

function elementPriority(el: HTMLElement | null): number {
  if (!el || typeof window === 'undefined') return 1_000;
  const rect = el.getBoundingClientRect();
  const vh = window.innerHeight || 900;
  if (rect.width === 0 && rect.height === 0) return 500;
  if (rect.bottom >= 0 && rect.top <= vh) {
    // Cards currently on screen win; top-to-bottom within the viewport.
    return 20_000 - Math.max(0, rect.top);
  }
  const dist = rect.top > vh ? rect.top - vh : -rect.bottom;
  return 10_000 - Math.min(9_000, dist);
}

function releaseThumbSlot(id: symbol): void {
  const timer = activeSlots.get(id);
  if (timer !== undefined) {
    clearTimeout(timer);
    activeSlots.delete(id);
  }
  const idx = waitQueue.findIndex((w) => w.id === id);
  if (idx !== -1) waitQueue.splice(idx, 1);
  schedulePump();
}

function pumpThumbQueue(): void {
  pumpScheduled = false;
  while (activeSlots.size < MAX_CONCURRENT_THUMBS && waitQueue.length > 0) {
    let bestIdx = 0;
    let bestScore = elementPriority(waitQueue[0].getElement());
    let bestSeq = waitQueue[0].seq;
    for (let i = 1; i < waitQueue.length; i++) {
      const candidate = waitQueue[i];
      const score = elementPriority(candidate.getElement());
      // Tie-break by newest enqueued (LIFO) so fast scrolling serves the
      // bottom cards the user just landed on before stale top-of-page cards.
      if (score > bestScore || (score === bestScore && candidate.seq > bestSeq)) {
        bestIdx = i;
        bestScore = score;
        bestSeq = candidate.seq;
      }
    }
    const [entry] = waitQueue.splice(bestIdx, 1);
    const watchdog = setTimeout(() => {
      activeSlots.delete(entry.id);
      schedulePump();
    }, SLOT_WATCHDOG_MS);
    activeSlots.set(entry.id, watchdog);
    entry.onGrant();
  }
}

function schedulePump(): void {
  if (pumpScheduled) return;
  pumpScheduled = true;
  queueMicrotask(pumpThumbQueue);
}

function requestThumbSlot(
  id: symbol,
  getElement: () => HTMLElement | null,
  onGrant: () => void,
): void {
  if (activeSlots.has(id)) return;
  if (waitQueue.some((w) => w.id === id)) return;
  waitQueue.push({ id, seq: ++waiterSeq, getElement, onGrant });
  schedulePump();
}

function reserveActiveSlot(id: symbol): void {
  if (activeSlots.has(id)) return;
  const watchdog = setTimeout(() => {
    activeSlots.delete(id);
    schedulePump();
  }, SLOT_WATCHDOG_MS);
  activeSlots.set(id, watchdog);
}

// One shared IntersectionObserver for the whole gallery avoids creating 590+
// observer instances on large albums.
const observerCallbacks = new WeakMap<Element, (intersecting: boolean) => void>();
let sharedObserver: IntersectionObserver | null = null;

function getSharedObserver(): IntersectionObserver | null {
  if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') {
    return null;
  }
  if (!sharedObserver) {
    sharedObserver = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const cb = observerCallbacks.get(entry.target);
          if (cb) cb(entry.isIntersecting);
        }
      },
      { rootMargin: VIEWPORT_ROOT_MARGIN },
    );
  }
  return sharedObserver;
}

interface RetryingImageState {
  url: string;
  /** Bumped on every retry; part of the URL so React actually re-requests it. */
  token: number;
  /** Retries already spent for the current url lifecycle. */
  failures: number;
  slotGranted: boolean;
  isLoading: boolean;
  hasError: boolean;
}

function freshState(url: string, immediate: boolean): RetryingImageState {
  return {
    url,
    token: 0,
    failures: 0,
    slotGranted: immediate,
    isLoading: true,
    hasError: false,
  };
}

function retryDelayMs(failures: number, throttled: boolean): number {
  if (!throttled) {
    return LIGHTBOX_RETRY_DELAYS_MS[failures];
  }
  const base = GRID_RETRY_DELAYS_MS[failures];
  // Small jitter on the first retry keeps recovery responsive; wider jitter on
  // deeper retries desynchronises 200+ queued thumbnails on a cold album.
  const jitterWindow = failures === 0 ? 400 : 2_000;
  return base + Math.floor(Math.random() * jitterWindow);
}

/**
 * Loads an image URL with bounded grid concurrency, viewport prioritisation,
 * jittered automatic retries on failure, and a manual `retry()`.
 *
 * A retry rewrites the URL (`&retry=N`) instead of reusing it: setting the same
 * `src` back onto an `<img>` does not re-request it, which is exactly why the
 * old "Retry" button in the lightbox did nothing.
 */
export function useRetryingImage(url: string, options: UseRetryingImageOptions = {}) {
  const throttled = options.throttled ?? true;
  const eager = options.eager ?? false;
  const startImmediate = !throttled || eager;

  const [state, setState] = useState<RetryingImageState>(() => freshState(url, startImmediate));

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const slotIdRef = useRef<symbol | null>(null);
  const elementRef = useRef<HTMLElement | null>(null);
  const inViewRef = useRef<boolean>(eager);
  const sawOutOfViewAfterErrorRef = useRef<boolean>(false);
  const loadedUrlRef = useRef<string | null>(null);
  const urlRef = useRef<string>(url);
  const hasErrorRef = useRef<boolean>(false);
  const throttledRef = useRef<boolean>(throttled);

  // Sync latest render values into refs outside render (`react-hooks/refs`).
  useEffect(() => {
    urlRef.current = url;
    hasErrorRef.current = state.hasError;
    throttledRef.current = throttled;
  }, [url, state.hasError, throttled]);

  // A new photo is a new lifecycle — carrying the previous one's error/attempts
  // over would show "Failed to load" on an image that was never loaded. Adjusted
  // during render (React's documented "state follows a prop" pattern) rather
  // than in an effect: `react-hooks/set-state-in-effect` is an error here, and
  // an effect would paint one frame with the old state.
  if (state.url !== url) {
    setState(freshState(url, startImmediate));
  }

  const clearTimer = useCallback(() => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const releaseSlot = useCallback(() => {
    if (slotIdRef.current) {
      releaseThumbSlot(slotIdRef.current);
      slotIdRef.current = null;
    }
  }, []);

  const enqueueIfNeeded = useCallback(() => {
    if (!throttledRef.current) return;
    if (loadedUrlRef.current === urlRef.current) return;
    if (timerRef.current) return;
    const expectedUrl = urlRef.current;
    if (!slotIdRef.current) slotIdRef.current = Symbol('thumb');
    requestThumbSlot(
      slotIdRef.current,
      () => elementRef.current,
      () => {
        setState((s) => (s.url === expectedUrl && !s.slotGranted ? { ...s, slotGranted: true } : s));
      },
    );
  }, []);

  // Drop pending retry/slot when the URL changes or the component unmounts, and
  // reserve or enqueue a slot for eager / visible cards.
  useEffect(() => {
    loadedUrlRef.current = null;
    sawOutOfViewAfterErrorRef.current = false;
    inViewRef.current = eager || !elementRef.current;

    if (throttled) {
      if (eager) {
        if (!slotIdRef.current) slotIdRef.current = Symbol('thumb-eager');
        reserveActiveSlot(slotIdRef.current);
      } else if (inViewRef.current || !getSharedObserver()) {
        enqueueIfNeeded();
      }
    }

    return () => {
      clearTimer();
      releaseSlot();
    };
  }, [url, throttled, eager, clearTimer, releaseSlot, enqueueIfNeeded]);

  const targetRef = useCallback(
    (node: HTMLElement | null) => {
      const prev = elementRef.current;
      const observer = getSharedObserver();
      if (prev && observer) {
        observer.unobserve(prev);
        observerCallbacks.delete(prev);
      }
      elementRef.current = node;
      if (!node || !throttled) return;

      if (!observer) {
        inViewRef.current = true;
        enqueueIfNeeded();
        return;
      }

      observerCallbacks.set(node, (intersecting) => {
        inViewRef.current = intersecting;
        if (intersecting) {
          if (hasErrorRef.current && sawOutOfViewAfterErrorRef.current) {
            sawOutOfViewAfterErrorRef.current = false;
            const expectedUrl = urlRef.current;
            setState((s) =>
              s.url === expectedUrl && s.hasError
                ? { ...s, token: s.token + 1, failures: 0, slotGranted: false, isLoading: true, hasError: false }
                : s,
            );
          }
          enqueueIfNeeded();
        } else {
          if (hasErrorRef.current) {
            sawOutOfViewAfterErrorRef.current = true;
          }
          // Cards scrolled off-screen before getting a slot drop out of the
          // wait queue so visible cards load immediately instead of queueing
          // behind hundreds of off-screen rows.
          if (slotIdRef.current && !activeSlots.has(slotIdRef.current)) {
            releaseSlot();
          }
        }
      });
      observer.observe(node);
    },
    [throttled, enqueueIfNeeded, releaseSlot],
  );

  const src = useMemo(() => {
    if (throttled && !state.slotGranted) {
      return undefined;
    }
    if (state.token === 0) return url;
    const sep = url.includes('?') ? '&' : '?';
    return `${url}${sep}retry=${state.token}`;
  }, [throttled, state.slotGranted, state.token, url]);

  const onLoad = useCallback(() => {
    loadedUrlRef.current = urlRef.current;
    clearTimer();
    releaseSlot();
    // A retry that finally succeeded restores the full budget, so the next
    // transient failure on this card is retried again.
    setState((s) => ({ ...s, isLoading: false, hasError: false, failures: 0, slotGranted: true }));
  }, [clearTimer, releaseSlot]);

  const onError = useCallback(() => {
    clearTimer();
    releaseSlot();
    const maxRetries = throttled ? GRID_RETRY_DELAYS_MS.length : LIGHTBOX_RETRY_DELAYS_MS.length;
    if (state.failures >= maxRetries) {
      setState((s) => ({ ...s, isLoading: false, hasError: true }));
      return;
    }
    const delay = retryDelayMs(state.failures, throttled);
    const expectedUrl = url;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      setState((s) =>
        s.url === expectedUrl
          ? {
              ...s,
              token: s.token + 1,
              failures: s.failures + 1,
              slotGranted: !throttled,
              isLoading: true,
            }
          : s,
      );
      if (throttled && (inViewRef.current || eager || !elementRef.current)) {
        enqueueIfNeeded();
      }
    }, delay);
  }, [clearTimer, releaseSlot, throttled, state.failures, url, eager, enqueueIfNeeded]);

  const retry = useCallback(() => {
    clearTimer();
    releaseSlot();
    loadedUrlRef.current = null;
    // Manual retry always fires immediately and restores the budget — the user
    // asked for it, so it shouldn't be limited by spent automatic attempts.
    setState((s) => ({
      ...s,
      token: s.token + 1,
      failures: 0,
      slotGranted: !throttledRef.current,
      isLoading: true,
      hasError: false,
    }));
    if (throttledRef.current) enqueueIfNeeded();
  }, [clearTimer, releaseSlot, enqueueIfNeeded]);

  return { src, isLoading: state.isLoading, hasError: state.hasError, onLoad, onError, retry, targetRef };
}
