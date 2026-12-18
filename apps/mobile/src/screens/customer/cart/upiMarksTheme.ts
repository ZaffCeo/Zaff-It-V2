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
} as const;
