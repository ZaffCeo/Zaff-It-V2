/**
 * Verifies the Cloudflare Worker serves static public HTML pages for Play Store
 * compliance URLs (`/privacy-policy`, `/terms`, `/account-deletion`,
 * `/refund-policy`, `/support`, `/data-safety`) with strict security headers
 * before falling through to `ASSETS`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import worker from '../../../worker/index.ts';

const MOCK_ENV = {
  ASSETS: {
    fetch: async () => new Response('asset', { status: 200 }),
  },
} as unknown as Parameters<typeof worker.fetch>[1];

for (const [path, heading] of [
  ['/privacy-policy', 'Privacy Policy'],
  ['/privacy', 'Privacy Policy'],
  ['/terms', 'Terms of Service'],
  ['/terms-of-service', 'Terms of Service'],
  ['/account-deletion', 'Account'],
  ['/delete-account', 'Account'],
  ['/refund-policy', 'Refund'],
  ['/support', 'Support'],
  ['/data-safety', 'Data Safety'],
] as const) {
  test(`worker serves public compliance page for ${path}`, async () => {
    const res = await worker.fetch(new Request(`https://zaff-it.com${path}`), MOCK_ENV);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type') ?? '', /^text\/html/);
    assert.equal(res.headers.get('x-frame-options'), 'DENY');
    const html = await res.text();
    assert.ok(html.includes(heading), `Expected ${path} HTML to mention "${heading}"`);
    assert.ok(html.includes('ZAFF-IT'), `Expected ${path} HTML to identify ZAFF-IT`);
  });
}
