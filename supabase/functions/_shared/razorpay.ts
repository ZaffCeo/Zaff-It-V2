/**
 * Razorpay primitives shared by the payment Edge Functions.
 *
 * Why a module: three functions now make the same two security decisions —
 * "is this signature from Razorpay?" and "is this the amount we charged?" — and
 * a decision made twice is a decision that can disagree with itself. Everything
 * here is pure (no Deno.*, no fetch) so the same code the functions run is the
 * code the Node proof exercises (`apps/mobile/__tests__/razorpay-signatures.test.ts`).
 *
 * The two signatures are different secrets on purpose (Razorpay docs):
 *
 *   checkout  HMAC_SHA256( `${order_id}|${razorpay_payment_id}`, KEY_SECRET )
 *             returned to the browser as `razorpay_signature`. The order id must
 *             be the one WE stored when we created the order — never the one the
 *             browser echoes back, or a cheap order's signature could mark an
 *             expensive order paid.
 *
 *   webhook   HMAC_SHA256( rawRequestBody, WEBHOOK_SECRET )
 *             sent as `X-Razorpay-Signature`. Must be computed over the bytes as
 *             received, before JSON parsing — a re-serialised body never matches.
 *
 * Both comparisons are constant-time over bytes: comparing hex strings with `==`
 * leaks how much of a forged signature was right, one byte at a time.
 */

const encoder = new TextEncoder();

export type AmountCheck =
  | { ok: true }
  | { ok: false; reason: 'missing' | 'amount' | 'currency'; detail: string };

/** Lowercase hex → bytes. `null` for anything that is not clean, even-length hex. */
export function hexToBytes(hex: string | null | undefined): Uint8Array | null {
  if (typeof hex !== 'string') return null;
  const clean = hex.trim().toLowerCase();
  if (clean.length === 0 || clean.length % 2 !== 0) return null;
  if (!/^[0-9a-f]+$/.test(clean)) return null;
  const out = new Uint8Array(clean.length / 2);
  for (let i = 0; i < out.length; i += 1) {
    out[i] = Number.parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export function bytesToHex(bytes: Uint8Array): string {
  let hex = '';
  for (const byte of bytes) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

/** Constant-time byte comparison. Length is not secret; content is. */
export function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a[i] ^ b[i];
  return diff === 0;
}

/** Compare a computed signature with the hex string the caller supplied. */
export function signaturesMatch(expectedHex: string, receivedHex: string | null | undefined): boolean {
  const received = hexToBytes(receivedHex);
  if (!received) return false;
  const expected = hexToBytes(expectedHex);
  if (!expected) return false;
  return timingSafeEqual(expected, received);
}

export async function hmacSha256Hex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return bytesToHex(new Uint8Array(signature));
}

/** `X-Razorpay-Signature` over the raw request body. */
export async function verifyWebhookSignature(
  rawBody: string,
  signatureHex: string | null | undefined,
  webhookSecret: string,
): Promise<boolean> {
  if (!webhookSecret || !signatureHex) return false;
  const expected = await hmacSha256Hex(webhookSecret, rawBody);
  return signaturesMatch(expected, signatureHex);
}

/**
 * `razorpay_signature` from Checkout.
 *
 * `orderId` must be the value stored on our payment row. The body's
 * `razorpay_order_id` is only allowed to *match* it.
 */
export async function verifyCheckoutSignature(params: {
  orderId: string | null | undefined;
  paymentId: string | null | undefined;
  signature: string | null | undefined;
  keySecret: string;
}): Promise<boolean> {
  const { orderId, paymentId, signature, keySecret } = params;
  if (!orderId || !paymentId || !signature || !keySecret) return false;
  const expected = await hmacSha256Hex(keySecret, `${orderId}|${paymentId}`);
  return signaturesMatch(expected, signature);
}

/**
 * The amount we charged vs the amount the provider says it took.
 *
 * `amount` from Razorpay is in the smallest unit (paise for INR). A mismatch is
 * never "close enough": the order was priced at one number and the customer was
 * charged another, which is a refund or a capture-level bug, not a rounding
 * difference.
 */
export function amountsMatch(
  local: { amountPaise: number | null | undefined; currency: string | null | undefined },
  provider: { amount: number | null | undefined; currency: string | null | undefined },
): AmountCheck {
  if (typeof provider.amount !== 'number' || typeof provider.currency !== 'string') {
    return { ok: false, reason: 'missing', detail: 'provider payment has no amount/currency' };
  }
  if (typeof local.amountPaise !== 'number') {
    return { ok: false, reason: 'missing', detail: 'local payment has no amount' };
  }
  if (provider.amount !== local.amountPaise) {
    return {
      ok: false,
      reason: 'amount',
      detail: `provider ${provider.amount} paise vs local ${local.amountPaise} paise`,
    };
  }
  const localCurrency = (local.currency ?? 'INR').toUpperCase();
  if (provider.currency.toUpperCase() !== localCurrency) {
    return {
      ok: false,
      reason: 'currency',
      detail: `provider ${provider.currency} vs local ${localCurrency}`,
    };
  }
  return { ok: true };
}

export type RazorpayPaymentStatus = 'created' | 'authorized' | 'captured' | 'refunded' | 'failed' | 'unknown';

/** Razorpay payment entity status → the five values its API documents. */
export function normalizePaymentStatus(status: unknown): RazorpayPaymentStatus {
  const value = typeof status === 'string' ? status.trim().toLowerCase() : '';
  switch (value) {
    case 'created':
    case 'authorized':
    case 'captured':
    case 'refunded':
    case 'failed':
      return value;
    default:
      return 'unknown';
  }
}

/**
 * Only a captured payment is money in the bank.
 *
 * `authorized` is a hold that can still expire or be voided (Razorpay releases
 * an uncaptured authorisation after 3 days), so it is never collected revenue;
 * `refunded` means the money went back. This is the single predicate the payment
 * functions use before they write `status='captured'`.
 */
export function isCollectedStatus(status: unknown): boolean {
  return normalizePaymentStatus(status) === 'captured';
}

/** Statuses a local payment row may still move away from when a capture lands. */
export const LOCALLY_CAPTURABLE = ['created', 'authorized', 'pending'] as const;

/** Statuses that are already final — a capture must never overwrite them. */
export const LOCALLY_TERMINAL = ['captured', 'refunded', 'partially_refunded'] as const;

/** PostgREST `.not('status', 'in', ...)` fragment for the terminal set. */
export function terminalStatusFilter(): string {
  return `(${LOCALLY_TERMINAL.map((s) => `"${s}"`).join(',')})`;
}

/*
 * `orders.payment_state` vocabulary. The DB derives this from `payments.status`
 * (139/142 trigger); the functions only ever read it back, so these values exist
 * here to keep the API responses honest and typed.
 */
export type OrderPaymentState =
  | 'unpaid'
  | 'paid'
  | 'failed'
  | 'refund_pending'
  | 'partially_refunded'
  | 'refunded';
