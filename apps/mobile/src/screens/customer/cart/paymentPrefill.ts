/**
 * What the customer picked, translated into Razorpay's own prefill vocabulary.
 *
 * ── WHY A SEPARATE FILE ───────────────────────────────────────────────────
 * This is the one place where our five rails meet the gateway's four method names,
 * and the mapping is a *claim about Razorpay's API* — so it is written in prose, kept
 * pure, and tested, instead of being buried in a component.
 *
 * ── WHAT PREFILL CAN AND CANNOT DO ────────────────────────────────────────
 * `prefill.method` opens the checkout on the right tab (UPI / card / wallet); the
 * `vpa` and `wallet` keys fill in the handle and the wallet. It does **not** pick a
 * UPI *app*: app choice belongs to Razorpay's UPI screen (and, on a phone, to the
 * system intent), which is why a Paytm tap opens UPI and not Paytm directly. Saying
 * otherwise would be a promise this file cannot keep.
 */
import type { RazorpayPrefill } from '@/integrations/razorpay/checkout';
import type { PaymentChoice } from './PaymentMethodsPage';

export function prefillForChoice(choice: PaymentChoice): RazorpayPrefill | undefined {
  if (choice.method === 'cod') return undefined;
  switch (choice.rail) {
    case 'upi_intent':
      return { method: 'upi' };
    case 'upi_collect':
      return { method: 'upi', vpa: choice.vpa };
    case 'card':
      return { method: 'card' };
    case 'netbanking':
      return { method: 'netbanking' };
    case 'wallet':
      return { method: 'wallet', wallet: choice.wallet };
    case 'qr':
      /* A QR is scanned from another device — there is no tab to pre-open, and
       * Razorpay's own checkout shows its QR option. */
      return undefined;
    default:
      return undefined;
  }
}
