/**
 * Zaff-It web serving worker — explicit ASSETS handler.
 * Serves the Expo web export (apps/mobile/dist) with SPA fallback
 * (wrangler.jsonc: not_found_handling = single-page-application) and the
 * security headers that used to live in vercel.json before the move to
 * Cloudflare Workers.
 */
interface Env {
  ASSETS: Fetcher;
}

/**
 * Content-Security-Policy.
 *
 * The Expo web export inlines its bootstrap script and styles, so
 * 'unsafe-inline' is required for script-src/style-src — a stricter policy
 * breaks the deployed app. Everything else is locked down:
 *   - default-src 'self'   → nothing loads from origins we did not name
 *   - connect-src          → Supabase REST/realtime, Razorpay, R2 media only
 *   - frame-ancestors 'none' → nobody may frame us (matches X-Frame-Options)
 *   - object-src 'none', base-uri 'self' → no plugin embeds, no <base> hijack
 *   - form-action 'self'   → a hijacked form cannot post off-site
 *
 * 'unsafe-eval' is deliberately absent. If a future dependency needs it,
 * adding it must be a reviewable decision, not a default.
 */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob: https:",
  "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://api.razorpay.com https://checkout.razorpay.com https://media.zaff-it.in https://*.r2.dev",
  "frame-src 'self' https://api.razorpay.com https://checkout.razorpay.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  'upgrade-insecure-requests',
].join('; ');

const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self), payment=(self)',
  'X-DNS-Prefetch-Control': 'on',
  'Content-Security-Policy': CONTENT_SECURITY_POLICY,
};

/** Generic body the client sees on an unexpected failure. */
const INTERNAL_ERROR_BODY = 'Zaff-It: internal error. Please retry in a moment.';

export default {
  async fetch(request, env): Promise<Response> {
    try {
      const response = await env.ASSETS.fetch(request);
      // Immutable hashed assets keep the Worker's cache; HTML must revalidate.
      const headers = new Headers(response.headers);
      Object.entries(SECURITY_HEADERS).forEach(([key, value]) => headers.set(key, value));
      if ((headers.get('content-type') ?? '').includes('text/html')) {
        headers.set('Cache-Control', 'no-cache');
      }
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers,
      });
    } catch (error) {
      // The exception string can contain binding names and asset paths. Log it
      // server-side (Cloudflare tail) and return a fixed message — a raw
      // `${String(error)}` in the body hands an attacker a free recon surface.
      console.error('zaff-it serving error', error);
      return new Response(INTERNAL_ERROR_BODY, {
        status: 500,
        headers: {
          'content-type': 'text/plain; charset=utf-8',
          ...SECURITY_HEADERS,
        },
      });
    }
  },
} satisfies ExportedHandler<Env>;
