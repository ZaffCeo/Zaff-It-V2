/**
 * Shape check for a customer's own UPI ID (VPA).
 *
 * Deliberately narrow and purely syntactic: `name@handle`, 2–30 characters before the
 * `@`, a handle that starts with a letter. Whether the handle exists, is live, and
 * belongs to this customer is Razorpay's answer, never ours — so this file must not
 * grow a "valid bank" list that would drift out of date and reject a real customer.
 */
export const VPA_PATTERN = /^[a-zA-Z0-9.\-_]{2,30}@[a-zA-Z][a-zA-Z0-9.]{1,19}$/;

export function isValidVpa(vpa: string): boolean {
  return VPA_PATTERN.test(vpa.trim());
}
