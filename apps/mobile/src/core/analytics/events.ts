/**
 * The event vocabulary — one place, typed, and deliberately short.
 *
 * ## Why this exists now
 *
 * The app ships zero product events. Every personalised surface the founder has asked
 * for — "fruit dekha to Fresh upar", best sellers, trending near you, feed memory —
 * needs behaviour that is *recorded*, and there is nothing to read. A dashboard on top
 * of that would be a dashboard of nothing.
 *
 * Eight events, not sixty. Each one answers a question a launch decision depends on:
 *   app_open            is anyone coming back?
 *   view_item           what do people look at?
 *   add_to_cart         what converts look → intent?
 *   search              what are people typing?
 *   search_no_results   what are we failing to stock? (the cheapest catalogue research
 *                       that exists, and the one every store ignores)
 *   checkout_started    where does intent die?
 *   order_placed        does intent finish? (the other end of checkout_started)
 *   payment_failed      why does a payment not complete? (kind, never a message)
 *
 * ## What is not here, on purpose
 *
 * No revenue, no phone, no name, no address, no order id. Those live in Postgres and
 * are already answerable there; copying them into an analytics pipeline is how a
 * grocery app ends up with a customer-behaviour database it never agreed to run.
 * `product_id` is an opaque uuid and is the most identifying field allowed.
 */

import type { PaymentErrorKind } from '@/core/errors/paymentErrors';

export interface EventPayloads {
  app_open: { variant: string; cold_start: boolean };
  view_item: { product_id: string; rail?: string };
  add_to_cart: { product_id: string; rail?: string; quantity: number };
  search: { query: string; results: number };
  /** The query that found nothing. This is the event the catalogue team will live in. */
  search_no_results: { query: string };
  checkout_started: { item_count: number; subtotal_paise: number };
  /** Count only: conversion is a rate, and the doc above forbids revenue here. */
  order_placed: { item_count: number };
  /** The classifier's code, never the provider's sentence (which can carry PII). */
  payment_failed: { reason: PaymentErrorKind };
}

export type EventName = keyof EventPayloads;

export const EVENT_NAMES: readonly EventName[] = [
  'app_open',
  'view_item',
  'add_to_cart',
  'search',
  'search_no_results',
  'checkout_started',
  'order_placed',
  'payment_failed',
] as const;

/** A tracked event, after the payload has been type-checked at the call site. */
export interface AnalyticsEvent<K extends EventName = EventName> {
  name: K;
  payload: EventPayloads[K];
  /** Milliseconds since epoch, injected so tests are deterministic. */
  at: number;
}
