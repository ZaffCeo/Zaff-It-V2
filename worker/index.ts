/**
 * Zaff-It web serving worker — explicit ASSETS handler.
 * Serves the Expo web export (apps/mobile/dist) with SPA fallback
 * (wrangler.jsonc: not_found_handling = single-page-application) and the
 * security headers for the Cloudflare Workers deployment.
 */
import { renderLegalHtmlPage } from './legalPages.ts';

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
  /*
   * `script-src` must allow the Razorpay checkout bundle (it is a third-party
   * <script>, not an iframe) and `'wasm-unsafe-eval'` — Razorpay's fraud engine
   * and other in-page WASM load without it. `connect-src`/`frame-src` already
   * permitted Razorpay, so payments worked over fetch but the checkout *script*
   * was silently blocked, which is why the basket emptied with no error surfaced.
   */
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://api.razorpay.com https://checkout.razorpay.com",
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

/**
 * How long a response may be cached, decided by *what the file is*.
 *
 * The assets binding answers every request with `max-age=0, must-revalidate`,
 * which is correct for `index.html` and wrong for everything the export names by
 * content hash: a returning customer revalidated 40 requests — 40 round trips of
 * pure latency before the app could trust a single byte it already had. On a
 * 40 ms link that is over a second of the third visit spent asking whether
 * anything changed.
 *
 * The rules, in order:
 *   - `/_expo/static/**` is Metro's own output, every filename carries a hash.
 *   - Anything carrying a long hex run in its name is a hashed asset. Metro
 *     writes `name.<32 hex>.js`; Expo's asset copier writes
 *     `banner-festival.<32 hex>.webp`. Both are content-addressed, so both are
 *     immutable — matching only one of the two shapes is how half the images
 *     kept revalidating.
 *   - `/fonts/**`, icons and the manifest keep their names, so they get a day —
 *     long enough to help, short enough that replacing art does not need a purge.
 *   - HTML is always revalidated (handled at the call site, below).
 */
export function cacheControlFor(pathname: string): string | null {
  if (pathname.startsWith('/_expo/static/')) return 'public, max-age=31536000, immutable';
  if (/[.-][0-9a-f]{16,}\.[a-z0-9]+$/i.test(pathname)) return 'public, max-age=31536000, immutable';
  if (
    pathname.startsWith('/fonts/') ||
    pathname.startsWith('/wasm/') ||
    pathname === '/manifest.webmanifest' ||
    pathname === '/icon-512.png' ||
    pathname === '/icon-192.png' ||
    pathname === '/apple-touch-icon.png'
  ) {
    return 'public, max-age=86400';
  }
  return null;
}

/** Generic body the client sees on an unexpected failure. */
const INTERNAL_ERROR_BODY = 'Zaff-It: internal error. Please retry in a moment.';

export default {
  async fetch(request, env): Promise<Response> {
    // Uptime probe. Answered before the asset lookup so a monitor gets a fast,
    // cacheless 200 even while a deploy is swapping assets, and so the body
    // carries no build hash or binding name an attacker could fingerprint.
    const pathname = new URL(request.url).pathname;
    if (pathname === '/healthz') {
      return new Response(JSON.stringify({ ok: true, service: 'zaff-it-web' }), {
        status: 200,
        headers: {
          'content-type': 'application/json; charset=utf-8',
          'cache-control': 'no-store',
          ...SECURITY_HEADERS,
        },
      });
    }
    const legalHtml = renderLegalHtmlPage(pathname);
    if (legalHtml !== null) {
      return new Response(legalHtml, {
        status: 200,
        headers: {
          'content-type': 'text/html; charset=utf-8',
          'cache-control': 'no-cache',
          ...SECURITY_HEADERS,
        },
      });
    }
    try {
      const response = await env.ASSETS.fetch(request);
      // Immutable hashed assets keep the client's cache; HTML must revalidate.
      const headers = new Headers(response.headers);
      Object.entries(SECURITY_HEADERS).forEach(([key, value]) => headers.set(key, value));
      if ((headers.get('content-type') ?? '').includes('text/html')) {
        headers.set('Cache-Control', 'no-cache');
      } else {
        const cacheControl = cacheControlFor(new URL(request.url).pathname);
        if (cacheControl) headers.set('Cache-Control', cacheControl);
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
