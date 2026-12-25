/**
 * The shape of an Edge Function log line, and the two promises `log.ts` makes:
 * a sensitive value never reaches the line, and logging never throws.
 *
 * Both are pinned here because both fail silently. A log that leaks a phone
 * number still looks like a working log, and a logger that throws on a circular
 * object only fails on the request that happened to carry one — the checkout
 * that turned into a 500 for a reason nobody could reproduce.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  createLogger,
  hashId,
  newRequestId,
  withRequestLog,
} from '../../../supabase/functions/_shared/log.ts';

const capture = () => {
  const lines: string[] = [];
  return { lines, sink: (line: string) => lines.push(line) };
};

const parsed = (lines: string[]) => lines.map((l) => JSON.parse(l) as Record<string, unknown>);

test('one JSON object per line, with the fields the log viewer groups on', () => {
  const { lines, sink } = capture();
  const log = createLogger({ fn: 'checkout-create-order', requestId: 'req_abc123', sink });

  log.info('order created', { orderId: '812' });

  assert.equal(lines.length, 1);
  const record = parsed(lines)[0];
  for (const key of ['ts', 'level', 'fn', 'msg', 'request_id', 'ms']) {
    assert.ok(key in record, `missing ${key}`);
  }
  assert.equal(record.level, 'info');
  assert.equal(record.fn, 'checkout-create-order');
  assert.equal(record.request_id, 'req_abc123');
  assert.equal(record.msg, 'order created');
  assert.equal(record.orderId, '812');
  assert.match(String(record.ts), /^\d{4}-\d{2}-\d{2}T/);
});

test('the auth id is hashed, never written raw', () => {
  const { lines, sink } = capture();
  const userId = '9f8e7d6c-5b4a-3210-9f8e-7d6c5b4a3210';
  createLogger({ fn: 'f', userId, sink }).info('x');

  const record = parsed(lines)[0];
  assert.equal(record.user, hashId(userId));
  assert.equal(String(record.user).length, 8);
  assert.ok(!lines[0].includes(userId), 'raw user id leaked into the line');
});

test('sensitive keys are redacted at any depth, including inside arrays', () => {
  const { lines, sink } = capture();
  createLogger({ fn: 'f', sink }).error('payment failed', {
    orderId: '812',
    phone: '9829012345',
    address: 'Near Bus Stand, Makrana',
    razorpay_key_secret: 'sk_live_should_never_appear',
    customer: { email: 'asha@example.com', mobile: '9829012345' },
    attempts: [{ token: 'abc123', status: 502 }],
  });

  const raw = lines[0];
  for (const secret of [
    '9829012345',
    'Near Bus Stand',
    'sk_live_should_never_appear',
    'asha@example.com',
  ]) {
    assert.ok(!raw.includes(secret), `leaked: ${secret}`);
  }
  const record = parsed([raw])[0];
  assert.equal(record.orderId, '812');
  assert.equal(record.phone, '[redacted]');
  const attempts = record.attempts as Record<string, unknown>[];
  assert.equal(attempts[0].token, '[redacted]');
  assert.equal(attempts[0].status, 502);
});

test('a phone number or email under an innocent key is still scrubbed', () => {
  const { lines, sink } = capture();
  createLogger({ fn: 'f', sink }).warn('razorpay echoed', {
    detail: 'contact +919829012345 or asha@example.com',
  });

  const record = parsed(lines)[0];
  assert.equal(record.detail, 'contact [redacted] or [redacted]');
});

test('long strings are truncated so one line stays one line', () => {
  const { lines, sink } = capture();
  createLogger({ fn: 'f', sink }).error('html body', { detail: 'x'.repeat(5000) });

  const record = parsed(lines)[0];
  assert.ok(String(record.detail).length <= 301, 'string not truncated');
  assert.ok(String(record.detail).endsWith('…'));
});

test('a circular object does not throw and does not recurse forever', () => {
  const { lines, sink } = capture();
  const loop: Record<string, unknown> = { orderId: '812' };
  loop.self = loop;

  assert.doesNotThrow(() => createLogger({ fn: 'f', sink }).error('boom', { loop }));
  assert.equal(parsed(lines)[0].msg, 'boom');
});

test('an Error is logged as name, message and the top of the stack', () => {
  const { lines, sink } = capture();
  createLogger({ fn: 'f', sink }).error('failed', { err: new TypeError('bad input') });

  const record = parsed(lines)[0];
  assert.match(String(record.err), /TypeError: bad input/);
});

test('LOG_LEVEL hides the levels below it', () => {
  const { lines, sink } = capture();
  const log = createLogger({ fn: 'f', level: 'warn', sink });
  log.debug('d');
  log.info('i');
  log.warn('w');
  log.error('e');

  assert.deepEqual(
    parsed(lines).map((r) => r.level),
    ['warn', 'error'],
  );
});

test('child() merges fields into every later line', () => {
  const { lines, sink } = capture();
  const log = createLogger({ fn: 'f', sink }).child({ orderId: '812' });
  log.info('a');
  log.info('b');

  assert.deepEqual(
    parsed(lines).map((r) => r.orderId),
    ['812', '812'],
  );
});

test('request ids are short, prefixed and unique', () => {
  const a = newRequestId();
  const b = newRequestId();
  assert.match(a, /^req_[0-9a-f]{12}$/);
  assert.notEqual(a, b);
});

test('withRequestLog logs exactly one completion line carrying status and ms', async () => {
  const { lines, sink } = capture();
  const handler = withRequestLog(
    'checkout-create-order',
    async (_req, log) => {
      log.info('order created', { orderId: '812' });
      return new Response('ok', { status: 201 });
    },
    { sink },
  );

  const res = await handler(
    new Request('https://edge.local/checkout-create-order', { method: 'POST' }),
  );
  assert.equal(res.status, 201);

  const records = parsed(lines);
  assert.deepEqual(
    records.map((r) => r.msg),
    ['order created', 'request'],
  );
  const completion = records[1];
  assert.equal(completion.status, 201);
  assert.equal(completion.method, 'POST');
  assert.equal(completion.route, '/checkout-create-order');
  assert.equal(completion.request_id, records[0].request_id);
  assert.equal(typeof completion.ms, 'number');
});

test('withRequestLog keeps the caller-supplied request id when it is sane', async () => {
  const { lines, sink } = capture();
  const handler = withRequestLog('f', () => new Response('ok'), { sink });
  await handler(
    new Request('https://edge.local/f', { headers: { 'x-request-id': 'req_from_client01' } }),
  );
  assert.equal(parsed(lines)[0].request_id, 'req_from_client01');
});

test('withRequestLog logs the throw and rethrows, so the platform still sees it', async () => {
  const { lines, sink } = capture();
  const handler = withRequestLog(
    'f',
    () => {
      throw new Error('supabase down');
    },
    { sink },
  );

  await assert.rejects(() => handler(new Request('https://edge.local/f')), /supabase down/);
  const record = parsed(lines)[0];
  assert.equal(record.msg, 'unhandled');
  assert.match(String(record.err), /supabase down/);
});
