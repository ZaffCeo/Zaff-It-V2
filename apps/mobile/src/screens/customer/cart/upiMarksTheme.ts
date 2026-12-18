/**
 * Brand colours for the UPI marks in the payment sheet.
 *
 * These two are not theme colours and must never follow ours: a themed Paytm mark is a
 * wrong logo. They are named here, in a *Theme file, because that is the only place the
 * hex-literal ratchet allows a colour to be introduced.
 */
export const UPI_MARK_BRAND = {
  paytm: '#20336B',
  googlePay: '#4285F4',
  /* PhonePe's app-icon purple and BHIM's two chevron colours. Same rule as above:
   * a themed PhonePe mark is a wrong logo, so these live here and never follow ours. */
  phonePe: '#5F259F',
  bhimGreen: '#008C44',
  bhimOrange: '#F47920',
} as const;

/**
 * Wallet tints for the payment page's wallet row.
 *
 * Each one is that wallet's own brand colour, so — like the UPI marks — it must not be
 * pulled from our palette. The keys are also the Razorpay wallet codes we send, which is
 * why the id and the colour live together: adding a wallet means adding one line here and
 * one to `WALLETS`.
 */
export const WALLET_TINT = {
  amazonpay: '#FF9900',
  mobikwik: '#1F5FBF',
  freecharge: '#E4002B',
  airtelmoney: '#E40000',
} as const;

export type WalletId = keyof typeof WALLET_TINT;
