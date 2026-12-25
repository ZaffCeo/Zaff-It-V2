/**
 * The one place the app's basket quote lives.
 *
 * ## Why a module store instead of a context or a query library
 *
 * The quote is read by the pill (on every browsing screen), by the basket screen
 * and, later, by any "your price changed" banner. Three readers, one writer, no
 * ownership question — that is a store, not a provider. The repo already answers
 * this shape three times (`useScrollVisibility`, the flight bus, `overlayPresence`),
 * always with the same reasoning: the writer is a component far from the readers,
 * and the alternative is a provider that someone eventually mounts twice and then
 * there are two quotes and the pill disagrees with the basket.
 *
 * ## Staleness is a comparison, not a flag
 *
 * `status` only says whether a *request* is in flight. Whether the quote describes
 * the basket on screen is answered by comparing `quote.signature` with
 * `cartSignature(items)` — see `cartQuote.ts`. A `status: 'ready'` quote for a
 * basket the customer edited one tap ago is therefore still correctly treated as
 * stale, and that cannot be defeated by batched state updates.
 *
 * ## Sequence guard
 *
 * Two requests can overlap (an add, then a minus). The older response must not
 * overwrite the newer one, so every request takes a ticket and a response whose
 * ticket is not the latest is dropped. This is the same monotonic-sequence
 * discipline the checkout screen uses, for the same reason.
 */
import { useSyncExternalStore } from 'react';
import { isSupabaseConfigured, supabase, SUPABASE_FUNCTIONS_URL } from '@/core/api/supabase';
import {
  buildCartPreviewRequest,
  cartSignature,
  mapCartPreviewResponse,
  type CartQuote,
} from './cartQuote';

export type CartQuoteStatus = 'idle' | 'loading' | 'ready' | 'failed';

export interface CartQuoteState {
  /** The last successful quote, kept through failures so cached prices survive. */
  quote: CartQuote | null;
  status: CartQuoteStatus;
  /** Signature of the request in flight (or of the last attempt). */
  pendingSignature: string | null;
  /** Human-readable failure, already safe to log. Never rendered raw. */
  error: string | null;
  /** Epoch ms of the last attempt, for backoff and for "checked 2 min ago". */
  attemptedAt: number;
}

const INITIAL: CartQuoteState = {
  quote: null,
  status: 'idle',
  pendingSignature: null,
  error: null,
  attemptedAt: 0,
};

let state: CartQuoteState = INITIAL;
let ticket = 0;
const listeners = new Set<() => void>();

function emit(next: CartQuoteState): void {
  state = next;
  for (const listener of listeners) {
    try {
      listener();
    } catch {
      /* A bad subscriber must never break a quote. */
    }
  }
}

export function getCartQuoteState(): CartQuoteState {
  return state;
}

export function subscribeCartQuote(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Live quote state for components. */
export function useCartQuoteState(): CartQuoteState {
  return useSyncExternalStore(subscribeCartQuote, getCartQuoteState, getCartQuoteState);
}

/** Sign-out / test hook: forget the quote and invalidate anything in flight. */
export function resetCartQuote(): void {
  ticket += 1;
  emit(INITIAL);
}

export interface RefreshCartQuoteInput {
  storeId: string | null;
  items: readonly { productId: string; quantity: number }[];
  addressId?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  /** Force a fetch even if the signature has not changed (pull-to-refresh). */
  force?: boolean;
}

/** How long a `cart-preview` may take before the pill gives up and says "syncing". */
const TIMEOUT_MS = 9000;

/**
 * Asks the server to price the basket.
 *
 * Safe to call on every basket change: it de-duplicates by signature (a quote for
 * this exact basket is not fetched twice) and by in-flight request, and it never
 * throws — a failed quote is a *state*, not an exception, because the caller is
 * usually a `useEffect` with nowhere to put an error.
 */
export async function refreshCartQuote(input: RefreshCartQuoteInput): Promise<void> {
  const signature = cartSignature(input.storeId, input.items);
  if (!signature || !input.storeId) {
    /* Empty basket: there is nothing to price, and keeping the old quote would let
       a stale total survive into the next basket. */
    if (state.quote !== null || state.status !== 'idle') emit({ ...INITIAL });
    return;
  }

  if (
    !input.force &&
    state.quote?.signature === signature &&
    (state.status === 'ready' || state.status === 'loading')
  ) {
    return;
  }
  if (state.status === 'loading' && state.pendingSignature === signature) return;

  ticket += 1;
  const mine = ticket;
  emit({
    ...state,
    status: 'loading',
    pendingSignature: signature,
    error: null,
    attemptedAt: Date.now(),
  });

  if (!isSupabaseConfigured()) {
    /* No backend configured (demo builds): the caller falls back to its local
       estimate, which is correct — but it must never call that estimate confirmed. */
    if (mine === ticket) {
      emit({
        quote: null,
        status: 'failed',
        pendingSignature: signature,
        error: 'not-configured',
        attemptedAt: Date.now(),
      });
    }
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const { data: sessionData } = await supabase.auth.getSession();
    const token = sessionData.session?.access_token ?? '';
    if (!token) {
      if (mine === ticket) {
        emit({
          quote: null,
          status: 'idle',
          pendingSignature: null,
          error: null,
          attemptedAt: Date.now(),
        });
      }
      return;
    }
    const response = await fetch(`${SUPABASE_FUNCTIONS_URL}/cart-preview`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(
        buildCartPreviewRequest({
          storeId: input.storeId,
          items: input.items,
          addressId: input.addressId,
          latitude: input.latitude,
          longitude: input.longitude,
        }),
      ),
      signal: controller.signal,
    });

    if (mine !== ticket) return;

    const body: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      /* Keep the previous quote: a shop that is closed right now does not make the
         prices it quoted ten seconds ago wrong. The status carries the failure. */
      emit({
        ...state,
        status: 'failed',
        pendingSignature: null,
        error: `http-${response.status}`,
        attemptedAt: Date.now(),
      });
      return;
    }

    const quote = mapCartPreviewResponse(body, {
      storeId: input.storeId,
      signature,
      syncedAt: Date.now(),
    });

    emit({
      quote: quote ?? state.quote,
      status: quote ? 'ready' : 'failed',
      pendingSignature: null,
      error: quote ? null : 'unreadable',
      attemptedAt: Date.now(),
    });
  } catch (error) {
    if (mine !== ticket) return;
    emit({
      ...state,
      status: 'failed',
      pendingSignature: null,
      error: error instanceof Error ? error.name : 'network',
      attemptedAt: Date.now(),
    });
  } finally {
    clearTimeout(timer);
  }
}

/** The type the pill's selector reads; re-exported so consumers import one module. */
export type { CartQuote } from './cartQuote';
