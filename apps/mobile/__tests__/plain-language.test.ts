/**
 * Plain language, enforced.
 *
 * The rule, in the founder's words: no technical terms in the app, and nothing a
 * customer cannot understand. That is a rule about *every* string in four
 * languages, so it cannot live in a review — it lives here.
 *
 * ── WHAT IS BANNED, AND WHERE ───────────────────────────────────────────────
 *
 * `TECHNICAL` is read against **all four locales**. These words do not belong on
 * any surface, customer or staff: they are the names of the machinery, not of
 * anything a person doing their job would say out loud. The one that prompted this
 * file was `Idempotency Ref: 1ab3d6c9-…` printed under the pay control on the
 * checkout screen.
 *
 * `CUSTOMER` is read against customer surfaces only (see `isCustomerKey`). Staff
 * screens may say "sync" and "stock count" because that is the job; a shopper may
 * not be told that something "synced" or that a "server" answered.
 *
 * ── WHY A LIST OF WORDS AND NOT A SENTENCE CHECK ────────────────────────────
 *
 * A test cannot judge tone. It can catch the exact class of bug that shipped: a
 * developer printing the thing they were looking at. The banned list is short,
 * literal, and grows only when something new leaks — deliberately not a style
 * linter, because a style linter on copy gets disabled within a sprint.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const SRC = join(import.meta.dirname, '..', 'src');
const LOCALES = ['en', 'hi', 'hi-Latn', 'mwr'] as const;

type Dictionary = Record<string, string>;

/** Bundle one locale so the test reads the dictionary itself, not its source. */
async function loadLocale(locale: string): Promise<Dictionary> {
  const tmp = mkdtempSync(join(tmpdir(), `locale-${locale}-`));
  const outfile = join(tmp, `${locale}.mjs`);
  await build({
    entryPoints: [join(SRC, 'i18n', 'locales', `${locale}.ts`)],
    outfile,
    bundle: true,
    format: 'esm',
    platform: 'neutral',
    logLevel: 'silent',
  });
  const module = (await import(outfile)) as Record<string, Dictionary>;
  /* Every locale exports one dictionary under its own name; find it by shape. */
  const found = Object.values(module).find(
    (value) => value && typeof value === 'object' && typeof value === ('string' as unknown),
  );
  const dictionary = Object.values(module).find(
    (value): value is Dictionary =>
      Boolean(value) && typeof value === 'object' && !Array.isArray(value),
  );
  assert.ok(dictionary ?? found, `${locale} exports no dictionary`);
  return dictionary as Dictionary;
}

/**
 * Words that name the machinery. Matched case-insensitively as whole words so
 * "idempotency" cannot hide inside a sentence.
 */
const TECHNICAL: ReadonlyArray<[string, RegExp]> = [
  ['idempotency', /\bidempoten/i],
  ['payload', /\bpayload/i],
  ['RPC', /\brpc\b/i],
  ['Supabase', /\bsupabase\b/i],
  ['PostgREST', /\bpostgrest\b/i],
  ['UUID', /\buuid\b/i],
  ['JWT', /\bjwt\b/i],
  ['row-level security', /row[- ]level security/i],
  ['stack trace', /stack trace/i],
  ['api key', /\bapi key/i],
  ['webhook', /\bwebhook/i],
  ['endpoint', /\bendpoint/i],
  ['HTTP status', /\bhttp\s?\d{3}\b/i],
  ['null/undefined', /\bnull\b.*\bundefined\b|\bundefined\b.*\bnull\b/i],
];

/**
 * Customer surfaces: the keys a shopper's screen reads. Staff dictionaries share
 * the same file, so the check is by key prefix rather than by locale.
 */
const CUSTOMER_PREFIXES = [
  'home',
  'cart',
  'checkout',
  'pd',
  'ld',
  'explore',
  'order',
  'wallet',
  'pro',
  'zaffy',
  'swipeToPay',
  'placeOrder',
  'tab',
  'catalog',
];

const CUSTOMER: ReadonlyArray<[string, RegExp]> = [
  ['server', /\bserver\b/i],
  ['session', /\bsession\b/i],
  ['sync', /\bsync/i],
  ['token', /\btoken\b/i],
  ['cache', /\bcache\b/i],
  ['invalid', /\binvalid\b/i],
];

const isCustomerKey = (key: string) => CUSTOMER_PREFIXES.some((prefix) => key.startsWith(prefix));

const dictionaries = new Map<string, Dictionary>();
for (const locale of LOCALES) {
  dictionaries.set(locale, await loadLocale(locale));
}

test('no locale ships a word that names the machinery', () => {
  const offenders: string[] = [];
  for (const [locale, dictionary] of dictionaries) {
    for (const [key, value] of Object.entries(dictionary)) {
      if (typeof value !== 'string') continue;
      for (const [label, pattern] of TECHNICAL) {
        if (pattern.test(value)) offenders.push(`${locale}.${key} — ${label}: ${value}`);
      }
    }
  }
  assert.deepEqual(
    offenders,
    [],
    `technical wording reached a dictionary:\n${offenders.join('\n')}`,
  );
});

test('customer copy never mentions servers, sessions or syncing', () => {
  const offenders: string[] = [];
  for (const [locale, dictionary] of dictionaries) {
    for (const [key, value] of Object.entries(dictionary)) {
      if (!isCustomerKey(key) || typeof value !== 'string') continue;
      for (const [label, pattern] of CUSTOMER) {
        if (pattern.test(value)) offenders.push(`${locale}.${key} — ${label}: ${value}`);
      }
    }
  }
  assert.deepEqual(offenders, [], `customer copy used a technical word:\n${offenders.join('\n')}`);
});

test('every locale carries the same keys', () => {
  const base = Object.keys(dictionaries.get('en') ?? {}).sort();
  for (const locale of LOCALES.slice(1)) {
    const keys = Object.keys(dictionaries.get(locale) ?? {}).sort();
    assert.deepEqual(
      keys.filter((key) => !base.includes(key)),
      [],
      `${locale} has keys English does not`,
    );
    assert.deepEqual(
      base.filter((key) => !keys.includes(key)),
      [],
      `${locale} is missing keys English has`,
    );
  }
});
