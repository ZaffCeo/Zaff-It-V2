/**
 * Abortable fetch wrapper (P0 fix): every network request gets a hard deadline
 * so a hung socket can never leave a screen stuck on its loading skeleton
 * forever. Previously the app had ZERO request timeouts — a stalled connection
 * meant an infinite spinner and no error state.
 *
 * Usage:
 *   fetchWithTimeout(url, { method: 'POST' }, 15_000)
 *   supabase client: wired once in `services/supabase.ts` (global.fetch)
 */

export const DEFAULT_FETCH_TIMEOUT_MS = 20_000;

type FetchInput = Parameters<typeof fetch>[0];
type FetchInit = Parameters<typeof fetch>[1];

export class TimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Request timed out after ${Math.round(timeoutMs / 1000)}s`);
    this.name = 'TimeoutError';
  }
}

export function fetchWithTimeout(
  input: FetchInput,
  init?: FetchInit,
  timeoutMs: number = DEFAULT_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const controller = new AbortController();
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  // Honour a caller-supplied signal (e.g. screen unmount) as well as our timer.
  const external = init?.signal ?? null;
  const forwardAbort = () => controller.abort();
  if (external) {
    if (external.aborted) controller.abort();
    else external.addEventListener?.('abort', forwardAbort);
  }

  const cleanup = () => {
    clearTimeout(timer);
    external?.removeEventListener?.('abort', forwardAbort);
  };

  return fetch(input, { ...(init as RequestInit), signal: controller.signal }).then(
    (response) => {
      cleanup();
      return response;
    },
    (error: unknown) => {
      cleanup();
      // A distinct error so callers can show "slow network" instead of a
      // generic failure — and never mistake a timeout for an empty result.
      throw timedOut ? new TimeoutError(timeoutMs) : error;
    },
  );
}
