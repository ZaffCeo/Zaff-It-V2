/**
 * Idempotency keys for order placement.
 *
 * A retried checkout that carries a fresh key is a second order, and a second
 * order is a double charge. The key therefore has to be generated once per
 * attempt and reused on every retry of that attempt — which is why this lives
 * in its own file instead of being retyped inside whichever screen is placing
 * an order today.
 */

/**
 * RFC 4122 version 4 UUID.
 *
 * `expo-crypto` would do this, but checkout must work before the crypto module
 * has loaded and the shape is checked by the RPC's `uuid` parameter, so the
 * small in-house version keeps one dependency out of the payment path.
 */
export function generateUuidV4(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}
