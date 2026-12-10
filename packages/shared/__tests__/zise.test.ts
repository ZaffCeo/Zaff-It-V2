/**
 * The ZISE media contract: vocabulary, validation, keys, quota, transitions.
 *
 * The block that matters most is `the SQL and the TypeScript say the same
 * words`. The v1.1 archive shipped three layers that each used a different
 * column name and purpose enum, and the failure was invisible until an insert
 * was attempted — in production, on a real upload. These tests read the
 * migrations and fail the build when the TypeScript enum and the CHECK
 * constraint stop agreeing, so that class of bug costs a red CI run instead.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  PURPOSE_RULES,
  mayServePublicly,
  QUOTA_ALARM_BANDS,
  ZISE_ASSET_STATUSES,
  ZISE_ENTITY_TYPES,
  ZISE_EXT_BY_MIME,
  ZISE_MIME_TYPES,
  ZISE_NAMESPACES,
  ZISE_PROVIDERS,
  ZISE_PURPOSES,
  ZISE_SESSION_STATUSES,
  ZISE_VISIBILITIES,
  canInitPurpose,
  inconsistentPurposeRules,
  isServable,
  isZisePurpose,
  mimeFromExtension,
  nextStatus,
  objectKeyFor,
  publicUrlFor,
  quotaBand,
  validateUploadInit,
  wouldExceedQuota,
} from '../src/zise.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

const HASH = 'a'.repeat(64);

/* ══════════════════════════════════════════════════════════════════════════
 * The vocabulary is the database's, not ours
 * ══════════════════════════════════════════════════════════════════════════ */

test('the purpose list matches 095 CHECK constraint exactly', () => {
  const sql = read('infrastructure/database/095_zise_media_registry.sql');
  const block = /purpose in \(([\s\S]*?)\)/.exec(sql);
  assert.ok(block, 'could not find the purpose CHECK in 095');
  const inSql = [...block[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(inSql, [...ZISE_PURPOSES]);
});

test('the namespace, visibility, provider and status lists match 095', () => {
  const sql = read('infrastructure/database/095_zise_media_registry.sql');
  const enumOf = (needle: string) => {
    const re = new RegExp(`${needle} in \\(([^)]*)\\)`);
    const m = re.exec(sql);
    assert.ok(m, `could not find ${needle} in 095`);
    // `[a-z0-9_]`, not `[a-z_]`: the provider enum contains 'r2', and a
    // letters-only class silently dropped it — the test then "passed" against a
    // truncated enum, which is the failure mode a parity test exists to prevent.
    return [...m[1].matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]).sort();
  };
  assert.deepEqual(enumOf('namespace'), [...ZISE_NAMESPACES].sort());
  assert.deepEqual(enumOf('visibility'), [...ZISE_VISIBILITIES].sort());
  assert.deepEqual(enumOf('storage_provider'), [...ZISE_PROVIDERS].sort());
  assert.deepEqual(enumOf('status'), [...ZISE_ASSET_STATUSES].sort());
});

test('the session statuses match 096', () => {
  const sql = read('infrastructure/database/096_zise_upload_sessions.sql');
  const block = /status in \(([^)]*)\)/.exec(sql);
  assert.ok(block, 'could not find the session status CHECK in 096');
  const inSql = [...block[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
  assert.deepEqual(inSql, [...ZISE_SESSION_STATUSES]);
});

test('retention days in TypeScript mirror media_retention_expiry() in SQL', () => {
  const sql = read('infrastructure/database/095_zise_media_registry.sql');
  const fn = /select case p_purpose([\s\S]*?)end;/.exec(sql);
  assert.ok(fn, 'could not find media_retention_expiry');
  const daysInSql = new Map<string, number | null>();
  for (const m of fn[1].matchAll(/when '([a-z_]+)'\s+then p_from \+ interval '(\d+) days'/g)) {
    daysInSql.set(m[1], Number(m[2]));
  }
  for (const purpose of ZISE_PURPOSES) {
    const sqlDays = daysInSql.get(purpose) ?? null;
    assert.equal(
      PURPOSE_RULES[purpose].retentionDays,
      sqlDays,
      `${purpose}: TS says ${PURPOSE_RULES[purpose].retentionDays}, SQL says ${sqlDays}`,
    );
  }
});

test('every purpose rule satisfies the constraints it will be inserted under', () => {
  // A purpose added with namespace 'user' and visibility 'public' would be
  // rejected by media_assets_private_never_public at insert time — i.e. at
  // runtime, on somebody's prescription. Catch it here instead.
  assert.deepEqual(inconsistentPurposeRules(), []);
});

test('every purpose has an extension for every MIME it accepts', () => {
  for (const purpose of ZISE_PURPOSES) {
    for (const mime of PURPOSE_RULES[purpose].mime) {
      assert.ok(ZISE_EXT_BY_MIME[mime], `${purpose} accepts ${mime} with no extension mapping`);
    }
  }
});

test('no public purpose is private-only storage, and vice versa', () => {
  for (const purpose of ZISE_PURPOSES) {
    const rule = PURPOSE_RULES[purpose];
    assert.equal(rule.provider, rule.visibility === 'public' ? 'r2' : 'supabase_private');
    assert.ok(ZISE_MIME_TYPES.includes(rule.mime[0]));
  }
});

test('medical and order evidence are always private', () => {
  for (const purpose of ['merchant_kyc', 'customer_request_photo', 'delivery_proof'] as const) {
    assert.equal(PURPOSE_RULES[purpose].visibility, 'private', `${purpose} must be private`);
    assert.equal(PURPOSE_RULES[purpose].provider, 'supabase_private');
  }
});

test('no purpose accepts SVG', () => {
  for (const purpose of ZISE_PURPOSES) {
    assert.ok(!PURPOSE_RULES[purpose].mime.includes('image/svg+xml' as never));
  }
  assert.ok(!(ZISE_MIME_TYPES as readonly string[]).includes('image/svg+xml'));
});

/* ══════════════════════════════════════════════════════════════════════════
 * Validation
 * ══════════════════════════════════════════════════════════════════════════ */

const validInit = {
  purpose: 'product_image',
  mimeType: 'image/webp',
  byteSize: 200_000,
  sha256: HASH,
};

test('a well-formed request normalises, and derives the extension itself', () => {
  const out = validateUploadInit(validInit);
  assert.ok(out.ok);
  assert.equal(out.ext, 'webp');
  assert.equal(out.rule.prefix, 'catalogue');
  assert.equal(out.idempotencyKey, null);
});

test('an unknown purpose is a validation error, not a crash', () => {
  const out = validateUploadInit({ ...validInit, purpose: 'parchi-scan' });
  assert.equal(out.ok, false);
  assert.equal(!out.ok && out.code, 'VALIDATION_ERROR');
});

test('a MIME the purpose does not allow is refused by name', () => {
  const out = validateUploadInit({ ...validInit, mimeType: 'application/pdf' });
  assert.equal(!out.ok && out.code, 'MIME_NOT_ALLOWED');
});

test('size over the purpose ceiling is refused, and the ceiling is named', () => {
  const out = validateUploadInit({
    ...validInit,
    byteSize: PURPOSE_RULES.product_image.maxBytes + 1,
  });
  assert.equal(!out.ok && out.code, 'TOO_LARGE');
  assert.match(!out.ok ? out.message : '', /8388608/);
});

test('size exactly at the ceiling is allowed — the limit is inclusive', () => {
  const out = validateUploadInit({
    ...validInit,
    byteSize: PURPOSE_RULES.product_image.maxBytes,
  });
  assert.ok(out.ok);
});

test('zero, negative and fractional sizes are refused', () => {
  for (const byteSize of [0, -1, 1.5]) {
    const out = validateUploadInit({ ...validInit, byteSize });
    assert.equal(!out.ok && out.code, 'VALIDATION_ERROR', `size ${byteSize} was accepted`);
  }
});

test('checksum must be 64 lowercase hex characters', () => {
  for (const sha256 of ['', 'a'.repeat(63), 'A'.repeat(64), `${'a'.repeat(63)}g`, 'x'.repeat(64)]) {
    const out = validateUploadInit({ ...validInit, sha256 });
    assert.equal(!out.ok && out.code, 'CHECKSUM_INVALID', `sha ${sha256} was accepted`);
  }
});

test('idempotency key is optional, but not any string when given', () => {
  assert.ok(validateUploadInit({ ...validInit, idempotencyKey: null }).ok);
  assert.ok(validateUploadInit({ ...validInit, idempotencyKey: 'abc12345' }).ok);

  for (const idempotencyKey of ['short', 'has space', 'a'.repeat(129), 'semi;colon']) {
    const out = validateUploadInit({ ...validInit, idempotencyKey });
    assert.equal(!out.ok && out.code, 'IDEMPOTENCY_INVALID', `key ${idempotencyKey} was accepted`);
  }
});

test('entityType and entityId must be given together', () => {
  const onlyType = validateUploadInit({ ...validInit, entityType: 'product' });
  assert.equal(!onlyType.ok && onlyType.code, 'VALIDATION_ERROR');

  const onlyId = validateUploadInit({
    ...validInit,
    entityId: '0f00b1a0-0000-4000-8000-00000000a1b2',
  });
  assert.equal(!onlyId.ok && onlyId.code, 'VALIDATION_ERROR');

  const both = validateUploadInit({
    ...validInit,
    entityType: 'product',
    entityId: '0f00b1a0-0000-4000-8000-00000000a1b2',
  });
  assert.ok(both.ok);

  const unknown = validateUploadInit({
    ...validInit,
    entityType: 'spaceship',
    entityId: '0f00b1a0-0000-4000-8000-00000000a1b2',
  });
  assert.equal(!unknown.ok && unknown.code, 'VALIDATION_ERROR');
});

test('normalization preserves a retry key at the maximum length and its entity linkage', () => {
  const idempotencyKey = 'AZaz09_-'.repeat(16);
  const entityId = '0f00b1a0-0000-4000-8000-00000000a1b2';
  const out = validateUploadInit({ ...validInit, idempotencyKey, entityType: 'product', entityId });
  assert.ok(out.ok);
  assert.equal(out.idempotencyKey, idempotencyKey);
  assert.equal(out.entityType, 'product');
  assert.equal(out.entityId, entityId);
  assert.equal(out.sha256, validInit.sha256);
  assert.equal(out.byteSize, validInit.byteSize);
});

test('upload policy errors are reported before a malformed checksum', () => {
  const cases = [
    { overrides: { byteSize: Number.NaN }, code: 'VALIDATION_ERROR' },
    { overrides: { mimeType: 'application/pdf' }, code: 'MIME_NOT_ALLOWED' },
    { overrides: { byteSize: PURPOSE_RULES.product_image.maxBytes + 1 }, code: 'TOO_LARGE' },
  ];
  for (const { overrides, code } of cases) {
    const out = validateUploadInit({ ...validInit, sha256: 'bad', ...overrides });
    assert.ok(!out.ok);
    assert.equal(out.code, code);
  }
});

test('entity types match the registry CHECK constraint exactly', () => {
  // The first version of the enum had 'prescription' and no 'ticket' — a parchi
  // attached to a prescription entity passed validation here and could never be
  // inserted. Parity with the migration is the only thing that closes that.
  const sql = read('infrastructure/database/095_zise_media_registry.sql');
  const block = /entity_type in \(([^)]*)\)/.exec(sql);
  assert.ok(block, 'could not find the entity_type CHECK in 095');
  const inSql = [...block[1].matchAll(/'([a-z_]+)'/g)].map((m) => m[1]).sort();
  assert.deepEqual(inSql, [...ZISE_ENTITY_TYPES].sort());
});

test('entity types are a closed set', () => {
  assert.ok(ZISE_ENTITY_TYPES.includes('ticket'));
  assert.ok(!(ZISE_ENTITY_TYPES as readonly string[]).includes('parchi'));
  assert.ok(!(ZISE_ENTITY_TYPES as readonly string[]).includes('prescription'));
});

test('isZisePurpose and mimeFromExtension agree with the tables', () => {
  for (const purpose of ZISE_PURPOSES) assert.ok(isZisePurpose(purpose));
  assert.equal(isZisePurpose('media-quarantine'), false);
  assert.equal(mimeFromExtension('JPG'), 'image/jpeg');
  assert.equal(mimeFromExtension('jpeg'), 'image/jpeg');
  assert.equal(mimeFromExtension('svg'), null);
});

test('mimeFromExtension never answers with something off the prototype chain', () => {
  // `MIME_BY_EXT['constructor']` is the Object constructor and `['__proto__']`
  // is Object.prototype; both type-check as "not undefined" and would flow into
  // an object key as "[object Object]". The extension comes from a client.
  for (const hostile of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf']) {
    assert.equal(mimeFromExtension(hostile), null, `${hostile} leaked a prototype value`);
  }
});

/* ══════════════════════════════════════════════════════════════════════════
 * Who may upload what
 * ══════════════════════════════════════════════════════════════════════════ */

test('roles gate each purpose, and admin is implied everywhere', () => {
  assert.ok(canInitPurpose('product_image', ['merchant']));
  assert.equal(canInitPurpose('product_image', ['customer']), false);
  assert.ok(canInitPurpose('customer_request_photo', ['customer']));
  assert.equal(canInitPurpose('merchant_kyc', ['rider']), false);

  for (const purpose of ZISE_PURPOSES) {
    assert.ok(canInitPurpose(purpose, ['admin']), `admin was refused ${purpose}`);
  }
});

test('a caller with no role may set an avatar and nothing else', () => {
  assert.ok(canInitPurpose('user_avatar', []));
  for (const purpose of ZISE_PURPOSES) {
    if (purpose === 'user_avatar') continue;
    assert.equal(canInitPurpose(purpose, []), false, `no-role caller uploaded ${purpose}`);
  }
});

/* ══════════════════════════════════════════════════════════════════════════
 * Object keys must not carry personal data
 * ══════════════════════════════════════════════════════════════════════════ */

test('an object key is prefix/owner/date/uuid.ext', () => {
  const key = objectKeyFor({
    purpose: 'product_image',
    ownerUserId: '0f00b1a0-0000-4000-8000-00000000a1b2',
    ext: 'webp',
    uuid: '11111111-2222-4333-8444-555555555555',
    ymd: '2026-11-26',
  });
  assert.equal(
    key,
    'catalogue/0f00b1a0-0000-4000-8000-00000000a1b2/2026-11-26/11111111-2222-4333-8444-555555555555.webp',
  );
});

test('a key cannot be polluted into a path traversal', () => {
  const key = objectKeyFor({
    purpose: 'merchant_kyc',
    ownerUserId: '0f00b1a0-0000-4000-8000-00000000a1b2',
    ext: '../../etc/passwd',
    uuid: '../../secret',
    ymd: '2026-11-26',
  });
  assert.ok(!key.includes('..'), key);
  assert.equal(key.split('/').length, 4);
});

test('two uploads of the same file never collide', () => {
  const base = {
    purpose: 'product_image' as const,
    ownerUserId: '0f00b1a0-0000-4000-8000-00000000a1b2',
    ext: 'jpg',
    ymd: '2026-11-26',
  };
  const a = objectKeyFor({ ...base, uuid: 'aaaaaaaa-0000-4000-8000-000000000001' });
  const b = objectKeyFor({ ...base, uuid: 'aaaaaaaa-0000-4000-8000-000000000002' });
  assert.notEqual(a, b);
});

/* ══════════════════════════════════════════════════════════════════════════
 * Public URLs: quarantine means the URL does not exist yet
 * ══════════════════════════════════════════════════════════════════════════ */

test('a public URL exists only for a ready public asset', () => {
  const base = { baseUrl: 'https://cdn.example/', objectKey: 'catalogue/x/y.webp' };
  assert.equal(
    publicUrlFor({ ...base, visibility: 'public', status: 'ready' }),
    'https://cdn.example/catalogue/x/y.webp',
  );
});

test('a quarantined asset has no public URL, even if it is public', () => {
  // This is the whole point of quarantine: the URL is issued after verification,
  // not before. A client that has the key still cannot fetch an unverified file.
  assert.equal(
    publicUrlFor({
      baseUrl: 'https://cdn.example',
      objectKey: 'catalogue/x/y.webp',
      visibility: 'public',
      status: 'quarantined',
    }),
    null,
  );
});

test('a private asset never gets a public URL, at any status', () => {
  for (const status of ZISE_ASSET_STATUSES) {
    assert.equal(
      publicUrlFor({
        baseUrl: 'https://cdn.example',
        objectKey: 'kyc/x/y.jpg',
        visibility: 'private',
        status,
      }),
      null,
      `${status} leaked a public URL`,
    );
  }
});

test('a missing CDN base produces null rather than "/key"', () => {
  assert.equal(
    publicUrlFor({ baseUrl: null, objectKey: 'a/b.jpg', visibility: 'public', status: 'ready' }),
    null,
  );
});

/* ══════════════════════════════════════════════════════════════════════════
 * Quota bands
 * ══════════════════════════════════════════════════════════════════════════ */

test('quota bands fire at 70, 85 and 95 percent', () => {
  const limit = 1000;
  assert.equal(quotaBand(0, limit), 'ok');
  assert.equal(quotaBand(699, limit), 'ok');
  assert.equal(quotaBand(700, limit), 'warn');
  assert.equal(quotaBand(849, limit), 'warn');
  assert.equal(quotaBand(850, limit), 'serious');
  assert.equal(quotaBand(949, limit), 'serious');
  assert.equal(quotaBand(950, limit), 'critical');
  assert.equal(quotaBand(5000, limit), 'critical');
});

test('the bands are the documented internal thresholds', () => {
  assert.deepEqual([...QUOTA_ALARM_BANDS], [0.7, 0.85, 0.95]);
});

test('a zero or negative limit is critical, not a division by zero', () => {
  assert.equal(quotaBand(0, 0), 'critical');
  assert.equal(quotaBand(10, -5), 'critical');
  // The ratio is never NaN for a sane limit, so a caller can compare bands.
  assert.equal(quotaBand(0, 1), 'ok');
});

test('live bytes already include in-flight, and are counted once', () => {
  // media_owner_usage().live_bytes includes quarantined uploads; in_flight_bytes
  // is a subset of it, not an addition. The first version of this helper took
  // three numbers and added them, so 100 ready + 45 quarantined + 50 incoming
  // was refused against a 200-byte limit although the real occupancy was 195.
  assert.equal(wouldExceedQuota({ liveBytes: 145, incomingBytes: 50, limitBytes: 200 }), false);
  assert.equal(wouldExceedQuota({ liveBytes: 145, incomingBytes: 60, limitBytes: 200 }), true);
  assert.equal(wouldExceedQuota({ liveBytes: 0, incomingBytes: 1, limitBytes: 1 }), false);
  assert.equal(wouldExceedQuota({ liveBytes: 0, incomingBytes: 2, limitBytes: 1 }), true);
});

/* ══════════════════════════════════════════════════════════════════════════
 * Status machine
 * ══════════════════════════════════════════════════════════════════════════ */

test('the only way out of quarantine is a confirm or a reject', () => {
  assert.equal(nextStatus('quarantined', 'confirm'), 'ready');
  assert.equal(nextStatus('quarantined', 'reject'), 'rejected');
  assert.equal(nextStatus('quarantined', 'archive'), null);
  assert.equal(nextStatus('quarantined', 'purge'), null);
});

test('a quarantined asset cannot be purged directly — it was never approved', () => {
  // Deliberate: purge is a retention decision about a file we kept. An upload
  // nobody confirmed is expired by the sweeper and rejected, so the audit trail
  // says "never accepted" rather than "accepted then deleted".
  assert.equal(nextStatus('quarantined', 'purge'), null);
});

test('a purged asset is final', () => {
  for (const action of ['confirm', 'reject', 'archive', 'purge'] as const) {
    assert.equal(nextStatus('purged', action), null, `purged could go to ${action}`);
  }
});

test('archive then purge, and nothing from rejected', () => {
  assert.equal(nextStatus('ready', 'archive'), 'archived');
  assert.equal(nextStatus('archived', 'purge'), 'purged');
  for (const action of ['confirm', 'reject', 'archive', 'purge'] as const) {
    assert.equal(nextStatus('rejected', action), null);
  }
});

test('a ready asset can be rejected, but it cannot be confirmed again or purged directly', () => {
  assert.equal(nextStatus('ready', 'reject'), 'rejected');
  assert.equal(nextStatus('ready', 'confirm'), null);
  assert.equal(nextStatus('ready', 'purge'), null);
  for (const action of ['confirm', 'reject', 'archive'] as const) {
    assert.equal(nextStatus('archived', action), null, `archived accepted ${action}`);
  }
});

test('servable means ready, exactly as media_is_servable() says', () => {
  // A private ready asset is servable — through a signed read. Conflating this
  // with "publicly servable" is how a KYC document ends up behind a CDN URL.
  assert.ok(isServable({ status: 'ready' }));
  for (const status of ZISE_ASSET_STATUSES) {
    if (status === 'ready') continue;
    assert.equal(isServable({ status }), false, `${status} was reported servable`);
  }
});

test('publicly servable needs ready AND public AND a public namespace', () => {
  const base = {
    status: 'ready' as const,
    visibility: 'public' as const,
    namespace: 'catalog' as const,
  };
  assert.ok(mayServePublicly(base));
  assert.ok(mayServePublicly({ ...base, namespace: 'shop' }));

  assert.equal(mayServePublicly({ ...base, status: 'quarantined' }), false);
  assert.equal(mayServePublicly({ ...base, visibility: 'private' }), false);
  // The row the CHECK refuses. If it ever existed, it must still not serve.
  assert.equal(mayServePublicly({ ...base, namespace: 'user' }), false);
  assert.equal(mayServePublicly({ ...base, namespace: 'order' }), false);
});
