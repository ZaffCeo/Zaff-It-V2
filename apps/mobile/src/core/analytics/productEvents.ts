/**
 * Intent-level wrappers around `track`.
 *
 * Screens call `trackSearch(q, total)` rather than assembling a payload: the mapping
 * from "what the customer did" to "what we record" lives in one place, so the two can
 * never drift, and a screen stays a one-line change instead of a five-line one — which
 * matters, because every screen in this repo has a line budget for a reason.
 *
 * `search` also fires `search_no_results` from here. That pairing is a rule ("a query
 * that found nothing is the catalogue research"), not something each call site should
 * have to remember to do.
 */

import { track } from './analytics.ts';
import type { PaymentErrorKind } from '@/core/errors/paymentErrors';

export function trackProductView(productId: string): void {
  track('view_item', { product_id: productId });
}

export function trackAddToCart(productId: string, quantity = 1): void {
  track('add_to_cart', { product_id: productId, quantity });
}

export function trackSearch(query: string, results: number): void {
  const trimmed = query.trim();
  if (trimmed.length === 0) return;
  track('search', { query: trimmed, results });
  if (results === 0) track('search_no_results', { query: trimmed });
}

/**
 * The step between "basket has things" and "order placed".
 *
 * Without it the funnel read `add_to_cart` → nothing, so a drop at checkout was
 * invisible: you could not tell a basket abandoned from a payment that failed.
 */
export function trackCheckoutStarted(itemCount: number, subtotalPaise: number): void {
  if (itemCount <= 0) return;
  track('checkout_started', { item_count: itemCount, subtotal_paise: subtotalPaise });
}

/** The funnel's last step. Per store-group order: a split basket places several. */
export function trackOrderPlaced(itemCount: number): void {
  if (itemCount <= 0) return;
  track('order_placed', { item_count: itemCount });
}

/** A payment that did not complete, as the classifier's kind — never a sentence. */
export function trackPaymentFailed(reason: PaymentErrorKind): void {
  track('payment_failed', { reason });
}
