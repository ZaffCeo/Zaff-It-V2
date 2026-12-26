import assert from 'node:assert/strict';
import test from 'node:test';

import worker from '../../../worker/index.ts';

type FetchEnv = { ASSETS: { fetch: (req: Request) => Promise<Response> } };

const env: FetchEnv = {
  ASSETS: {
    fetch: async () => new Response('asset-bytes', { headers: { 'content-type': 'text/plain' } }),
  },
};

test('/healthz answers 200 JSON and never touches the asset store', async () => {
  let assetCalled = false;
  const spyEnv: FetchEnv = {
    ASSETS: {
      fetch: async () => {
        assetCalled = true;
        return new Response('asset');
      },
    },
  };
  const res = await worker.fetch(new Request('https://web.zaff-it.in/healthz'), spyEnv as never);
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') ?? '', /application\/json/);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = (await res.json()) as { ok: boolean };
  assert.equal(body.ok, true);
  assert.equal(assetCalled, false);
});

test('a normal path still goes through the asset binding', async () => {
  const res = await worker.fetch(new Request('https://web.zaff-it.in/index.html'), env as never);
  assert.equal(res.status, 200);
  assert.equal(await res.text(), 'asset-bytes');
});
