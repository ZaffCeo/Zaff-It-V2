/**
 * Android WebView external UPI / bank app intent detection.
 *
 * Razorpay checkout opens UPI apps via `upi://`, `intent://`, or app-specific
 * schemes (`tez://`, `phonepe://`, `paytmmp://`, `gpay://`, `bhim://`, `credpay://`).
 * Returning `true` from WebView `onShouldStartLoadWithRequest` for custom schemes
 * triggers `net::ERR_UNKNOWN_URL_SCHEME` on Android, so we intercept them here and
 * hand off cleanly via `Linking.openURL`.
 */
const EXTERNAL_UPI_PREFIXES = [
  'intent://',
  'upi://',
  'tez://',
  'phonepe://',
  'paytmmp://',
  'paytm://',
  'gpay://',
  'bhim://',
  'credpay://',
] as const;

export function isExternalUpiScheme(rawUrl: string): boolean {
  const lower = rawUrl.trim().toLowerCase();
  return EXTERNAL_UPI_PREFIXES.some((prefix) => lower.startsWith(prefix));
}
