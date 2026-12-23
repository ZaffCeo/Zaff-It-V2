import type { TranslationDictionary } from '@/i18n/types';

/**
 * Why a payment did not complete, as a code — not as a sentence.
 *
 * ── THE PROBLEM ─────────────────────────────────────────────────────────────
 * Every refusal used to become one sentence in one language:
 *
 *   "Payment failed — the order is saved, retry from Orders."
 *
 * Two of the most common Indian failure modes are not failures at all. A UPI
 * daily limit and a new-account per-day cap mean "not today", not "something is
 * broken": the money was never taken, another method will work right now, and the
 * customer is one tap from paying. Telling that person their payment *failed* is
 * how a cart dies at the last step.
 *
 * ── WHY IT RETURNS A CODE ───────────────────────────────────────────────────
 * The old path kept the words in the screen, so the dictionary never saw them and
 * the moment a payment breaks is the one moment the app answered in English. The
 * classifier below decides *what happened*; `paymentErrorCopy` maps that to the
 * customer's language, and the switch has no `default` so a new kind cannot ship
 * without deciding what it says.
 *
 * ── THE RULES THE COPY OBEYS ────────────────────────────────────────────────
 *   1. Never the bare word "failed" as a heading.
 *   2. Always say whether money moved. (For every kind below: it did not, except
 *      `unconfirmed`, where the honest answer is "we are checking".)
 *   3. No jokes on this screen. Zaffy is for the happy moments.
 *
 * Nothing here talks to the network or to React — the Razorpay answers arrive as
 * strings and this file is the only place that interprets them.
 */

/** The failure classes a customer can be told apart from one another. */
export type PaymentErrorKind =
  'upi_limit' | 'insufficient' | 'cancelled' | 'unconfirmed' | 'unknown';

export interface PaymentErrorInfo {
  kind: PaymentErrorKind;
  /**
   * What the gold button does. `retry` reopens the payment window, where Razorpay
   * itself lets the customer switch method — the only way to act on "another
   * method will work" without changing an order that already exists.
   * `status` sends them to the order, because nothing here can be fixed by
   * paying again until the bank has answered.
   */
  primary: 'retry' | 'status';
}

export interface PaymentErrorInput {
  /**
   * Where the answer came from.
   *   * `failed`      — Razorpay's `payment.failed` event, or the server saying
   *                     the provider reported a failed payment.
   *   * `dismissed`   — the customer closed the window. Never a failure.
   *   * `unconfirmed` — we could not reach the bank (offline, timeout, gateway).
   */
  stage: 'failed' | 'dismissed' | 'unconfirmed';
  /** Razorpay's `error.description` — the bank's own words, already human. */
  description?: string | null;
  /** Razorpay's `error.code`, e.g. `BAD_REQUEST_ERROR`, `NETWORK_ERROR`. */
  code?: string | null;
  /** Razorpay's `error.reason`, e.g. `payment_failed`. */
  reason?: string | null;
}

const UNCONFIRMED: PaymentErrorInfo = { kind: 'unconfirmed', primary: 'status' };
const UNKNOWN: PaymentErrorInfo = { kind: 'unknown', primary: 'retry' };
const CANCELLED: PaymentErrorInfo = { kind: 'cancelled', primary: 'retry' };
const UPI_LIMIT: PaymentErrorInfo = { kind: 'upi_limit', primary: 'retry' };
const INSUFFICIENT: PaymentErrorInfo = { kind: 'insufficient', primary: 'retry' };

/**
 * Classify one payment failure.
 *
 * Matching is on lower-cased substrings of the provider's own description, with
 * the stable `code` taking precedence where Razorpay gives one. The order below is
 * the whole design: the first match wins, so a message that mentions both a limit
 * and a balance is reported as the balance problem (which the customer can act on
 * immediately) rather than the limit.
 */
export function describePaymentError(input: PaymentErrorInput): PaymentErrorInfo {
  if (input.stage === 'dismissed') return CANCELLED;
  if (input.stage === 'unconfirmed') return UNCONFIRMED;

  const text = `${input.description ?? ''} ${input.reason ?? ''}`.toLowerCase();
  const code = (input.code ?? '').toLowerCase();

  /*
   * We never reached the bank, so we do not know what the bank would have said.
   * Razorpay labels this `NETWORK_ERROR` / `GATEWAY_ERROR`; the wording in the
   * description varies, so both are checked.
   */
  if (
    code === 'network_error' ||
    code === 'gateway_error' ||
    code === 'server_error' ||
    code === 'checkout_init_error' ||
    /\bnetwork\b|\btimed? ?out\b|\btimeout\b|\bgateway\b/.test(text)
  ) {
    return UNCONFIRMED;
  }

  /* The customer closed the sheet themselves, possibly mid-UPI-app. */
  if (/\bcancel/.test(text)) return CANCELLED;

  /* Not our call and not a fault: the account is short. */
  if (
    /\binsufficient\b|\blow balance\b|\bnot enough (funds|balance)\b|\bbalance is low\b/.test(text)
  ) {
    return INSUFFICIENT;
  }

  /*
   * The limit case. Razorpay phrases it several ways ("UPI transaction limit was
   * exceeded", "maximum UPI transaction limit reached", "exceeds the per-day
   * limit"), so the match needs a limit word *and* a UPI/transaction word — a
   * bare "limit" would also catch "card limit exceeded" and promise the wrong fix.
   */
  const mentionsLimit = /\blimit\b|\blimit(s)? (was|were) (reached|exceeded)\b|\bexceed/.test(text);
  const mentionsUpi = /\bupi\b|\btransaction\b|\bvpa\b|\bper[- ]day\b/.test(text);
  if (mentionsLimit && mentionsUpi) return UPI_LIMIT;

  return UNKNOWN;
}

export interface PaymentErrorCopy {
  title: string;
  body: string;
  /** The gold button. */
  primaryLabel: string;
}

/**
 * The words a customer reads, in their language.
 *
 * `paymentSavedBody` doubles as the "we do not know why" body: it is the sentence
 * that promises the only thing we can promise in that case — the order is saved and
 * the money was not taken.
 */
export function paymentErrorCopy(
  info: PaymentErrorInfo,
  t: TranslationDictionary,
): PaymentErrorCopy {
  switch (info.kind) {
    case 'upi_limit':
      return {
        title: t.paymentFailedTitle,
        body: t.payUpiLimitBody,
        primaryLabel: t.payTryAnother,
      };
    case 'insufficient':
      return {
        title: t.paymentFailedTitle,
        body: t.payInsufficientBody,
        primaryLabel: t.payTryAnother,
      };
    case 'cancelled':
      return {
        title: t.paymentClosedTitle,
        body: t.payCancelledBody,
        primaryLabel: t.payTryAgain,
      };
    case 'unconfirmed':
      return {
        title: t.payUnconfirmedTitle,
        body: t.payUnconfirmedBody,
        primaryLabel: t.payCheckStatus,
      };
    case 'unknown':
      return {
        title: t.paymentFailedTitle,
        body: t.paymentSavedBody,
        primaryLabel: t.payTryAgain,
      };
  }
}
