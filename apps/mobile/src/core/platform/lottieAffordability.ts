/**
 * When a decorative Lottie is worth its bytes.
 *
 * ## The measurement that produced this file
 *
 * A throttled load of the exported app (9 Mbps, 40 ms RTT, 4x CPU) fetched
 * **1.8 MB of `dotlottie-player.wasm`** before the home screen was interactive.
 * That single fetch was the largest thing on the wire — bigger than the entry
 * chunk's compressed size — and it exists to animate a sparkle inside the
 * "Welcome offers" card and a shimmer on the merchant dock.
 *
 * The renderer is WebAssembly, so the cost is not only download: it is compile
 * time on the exact mid-range Android this app is for, competing with the JS the
 * first screen needs.
 *
 * ## The policy
 *
 * * **Never** when the connection asks to be spared (`saveData`) or reports
 *   `slow-2g`/`2g`/`3g`. On those networks 1.8 MB is most of a customer's
 *   patience, and the card already has a gradient and a still mascot that look
 *   correct on their own — every Lottie in this app is decorative.
 * * **Later, not never**, otherwise: the animation starts after the page has
 *   finished loading, in an idle callback. A shimmer that appears 300 ms after
 *   the screen settles reads as polish; the same shimmer stealing bandwidth from
 *   the catalogue does not.
 *
 * Everything here is a pure function of a *snapshot* of the environment plus two
 * scheduling primitives, so it can be tested without a browser.
 */

/** The bits of `navigator.connection` this policy reads, and nothing else. */
export interface ConnectionSnapshot {
  saveData?: boolean;
  effectiveType?: string;
  /** Estimated downlink in Mbps, as Chrome reports it. */
  downlink?: number;
}

/** The bits of the device this policy reads. */
export interface DeviceSnapshot {
  /** `navigator.hardwareConcurrency`. */
  cores?: number;
  /** `navigator.deviceMemory`, in GB. */
  memoryGB?: number;
}

export type LottieDecision = 'skip' | 'when-idle';

/** Connection types where 1.8 MB of WASM is not on the table. */
const THRIFTY_TYPES = new Set(['slow-2g', '2g', '3g']);

/**
 * Below this the WASM compile is what janks, not the download.
 *
 * Two cores is a ₹6-8k Android, which is this app's median device. Compiling
 * 1.8 MB of WebAssembly there cost ~1.1 s of blocking time in the throttled
 * measurement, spent to animate a sparkle next to copy that reads fine still.
 */
const MIN_CORES = 4;

/**
 * Decide whether to animate, from a connection snapshot.
 *
 * Deliberately total: an unknown or missing connection (Safari before 17, some
 * in-app webviews) is treated as capable, because those clients cannot tell us
 * they are on 2G and blocking every animation for everyone would be worse than
 * showing it to the few who are.
 */
export function decideLottie(
  connection: ConnectionSnapshot | undefined | null,
  device?: DeviceSnapshot | null,
): LottieDecision {
  if (device?.cores !== undefined && device.cores < MIN_CORES) return 'skip';
  if (!connection) return 'when-idle';
  if (connection.saveData) return 'skip';
  const type = connection.effectiveType;
  if (type && THRIFTY_TYPES.has(type)) return 'skip';
  // A measured slow link is the same answer as a reported slow type.
  if (
    typeof connection.downlink === 'number' &&
    connection.downlink > 0 &&
    connection.downlink < 1.5
  ) {
    return 'skip';
  }
  return 'when-idle';
}

/** Minimal scheduler surface — `window` in the app, a stub in tests. */
export interface LottieScheduler {
  readyState: () => string;
  onLoad: (cb: () => void) => () => void;
  requestIdle: (cb: () => void) => number;
  cancelIdle: (id: number) => void;
}

/**
 * Run `start` when the page is idle, or never if the connection said no.
 *
 * Returns a cancel function; the caller must call it on unmount, or an animation
 * the user has navigated away from still pays to compile.
 */
export function scheduleLottie(
  connection: ConnectionSnapshot | undefined | null,
  scheduler: LottieScheduler,
  start: () => void,
  device?: DeviceSnapshot | null,
): () => void {
  if (decideLottie(connection, device) === 'skip') return () => {};

  let cancelled = false;
  let idleId: number | null = null;
  let unsubscribe: (() => void) | null = null;

  const arm = () => {
    if (cancelled) return;
    idleId = scheduler.requestIdle(() => {
      idleId = null;
      if (!cancelled) start();
    });
  };

  if (scheduler.readyState() === 'complete') arm();
  else unsubscribe = scheduler.onLoad(arm);

  return () => {
    cancelled = true;
    unsubscribe?.();
    if (idleId !== null) scheduler.cancelIdle(idleId);
  };
}

/** The browser's scheduler, or `null` when there is no DOM (native, tests). */
export function browserLottieScheduler(): LottieScheduler | null {
  if (typeof window === 'undefined' || typeof document === 'undefined') return null;
  const w = window as unknown as {
    requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
    cancelIdleCallback?: (id: number) => void;
  };
  return {
    readyState: () => document.readyState,
    onLoad: (cb) => {
      window.addEventListener('load', cb, { once: true });
      return () => window.removeEventListener('load', cb);
    },
    // Safari lacks requestIdleCallback. A short timeout is the honest fallback:
    // the point is "not before the page is interactive", not a precise idle.
    requestIdle: (cb) =>
      typeof w.requestIdleCallback === 'function'
        ? w.requestIdleCallback(cb, { timeout: 3000 })
        : (setTimeout(cb, 1200) as unknown as number),
    cancelIdle: (id) => {
      if (typeof w.cancelIdleCallback === 'function') w.cancelIdleCallback(id);
      else clearTimeout(id as unknown as ReturnType<typeof setTimeout>);
    },
  };
}

/** This device's capability snapshot, for the core-count gate. */
export function browserDevice(): DeviceSnapshot {
  if (typeof navigator === 'undefined') return {};
  const nav = navigator as unknown as { hardwareConcurrency?: number; deviceMemory?: number };
  return { cores: nav.hardwareConcurrency, memoryGB: nav.deviceMemory };
}

/** This browser's connection snapshot, or `undefined` when it does not report one. */
export function browserConnection(): ConnectionSnapshot | undefined {
  if (typeof navigator === 'undefined') return undefined;
  const nav = navigator as unknown as { connection?: ConnectionSnapshot };
  return nav.connection;
}
