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

const SECURITY_HEADERS: Record<string, string> = {
  'Strict-Transport-Security': 'max-age=63072000; includeSubDomains; preload',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(self), microphone=(self), geolocation=(self), payment=(self)',
  'X-DNS-Prefetch-Control': 'on',
};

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
    } catch (e) {
      return new Response(`Zaff-It serving error: ${String(e)}`, {
        status: 500,
        headers: { 'content-type': 'text/plain; charset=utf-8' },
      });
    }
  },
} satisfies ExportedHandler<Env>;
