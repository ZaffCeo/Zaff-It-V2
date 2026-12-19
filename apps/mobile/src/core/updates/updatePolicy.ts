/**
 * When the app is allowed to look for an OTA bundle.
 *
 * The `updates` block in `app.config.ts` is already correct — an update URL derived
 * from the project id, `runtimeVersion: appVersion` so a JS bundle can never land on a
 * native shell that lacks the module it calls, and `fallbackToCacheTimeout: 3000`.
 * `expo-updates` therefore checks on cold start by itself. What the app has never had is
 * a *foreground* check: a customer who keeps the app open for days never receives a fix,
 * which during a pilot is most of them.
 *
 * ## Why the decision is a pure function
 *
 * The interesting part is not the call, it is the guard rails around it — six hours
 * minimum between checks, never in development, never on web, never twice at once, and
 * never while the app is going to the background. Those are arithmetic and comparisons;
 * `node --test` can hold them, and the hook stays a thin wrapper.
 *
 * ## What this deliberately does NOT do
 *
 * It does not reload. An update that arrives in the middle of a checkout would throw
 * away a cart the customer has just filled, so the bundle is downloaded and *offered*.
 * The row that offers it lives in Account; the reload is one tap, and it is the
 * customer's.
 */

/** Six hours. Long enough to be invisible, short enough to matter in a pilot week. */
export const UPDATE_CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

export type AppStateName = 'active' | 'background' | 'inactive' | 'unknown';

export interface UpdateCheckContext {
  /** `Updates.isEnabled` and not a web build — the platform can receive an OTA at all. */
  supported: boolean;
  appState: AppStateName;
  /** Epoch ms. */
  now: number;
  /** Epoch ms of the last completed check, or null if there has never been one. */
  lastCheckedAt: number | null;
  /** A check is already in flight. */
  checking: boolean;
  /** Override for tests; defaults to `UPDATE_CHECK_INTERVAL_MS`. */
  intervalMs?: number;
}

/**
 * True only when every guard rail agrees.
 *
 * Ordered cheapest-first so the reason is obvious when one of them fails during a
 * debugging session: platform, then lifecycle, then concurrency, then the clock.
 */
export function shouldCheckForUpdate(context: UpdateCheckContext): boolean {
  if (!context.supported) return false;
  if (context.appState !== 'active') return false;
  if (context.checking) return false;
  const interval = context.intervalMs ?? UPDATE_CHECK_INTERVAL_MS;
  if (context.lastCheckedAt === null) return true;
  // A clock that went backwards (timezone change, manual date) must not lock the app out
  // of updates for a week, so a negative elapsed counts as "due" — the cost of being
  // wrong here is one extra check, and the cost of the other answer is a customer on an
  // old bundle until the wall clock catches up.
  const elapsed = context.now - context.lastCheckedAt;
  if (elapsed < 0) return true;
  return elapsed >= interval;
}

/** Where a gate is in its lifecycle, for the row that offers the restart. */
export type UpdateStatus = 'idle' | 'checking' | 'downloading' | 'ready' | 'unavailable';

/**
 * What the account row should say, given a status.
 *
 * Pure, so the screen does not carry a four-way ternary — and so "ready" cannot be
 * shown for an update that never finished downloading.
 */
export function updateRowVisible(status: UpdateStatus): boolean {
  return status === 'ready';
}
