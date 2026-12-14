/**
 * COD shortfalls — the money a rider collected short, and the admin decision that
 * closes it.
 *
 * `083` records the gap instead of refusing the delivery (refusing is what makes a
 * rider lie about the amount) and leaves the row at `status = 'shortfall'` for an
 * admin. `087` surfaces it to the rider and blocks new COD orders. Nobody called
 * `resolve_cod_shortfall`, so the block could not be lifted by any screen in the app:
 * the rider saw "₹200 short" for ever.
 *
 * The failure modes worth a test:
 *
 *   1. showing a negative "shortfall" on a row that is not actually short,
 *   2. offering a resolution value the RPC rejects, and
 *   3. counting a shortfall twice by deriving money from two different columns.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import {
  daysWaiting,
  isResolution,
  parseShortfalls,
  shortfallSummary,
  type CodShortfall,
} from '../src/features/admin/codShortfalls.ts';

const here = dirname(fileURLToPath(import.meta.url));
const read = (p: string) => readFileSync(join(here, '..', '..', '..', p), 'utf8');
const code = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/--[^\n]*/g, '')
    .replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const SHORTFALL_SQL = code(read('infrastructure/database/083_shield_cod_collections.sql'));

const NOW = Date.parse('2026-11-26T18:00:00Z');

const ROWS = [
  {
    order_id: 'o1111111-1111-4111-8111-111111111111',
    rider_id: 'r1111111-1111-4111-8111-111111111111',
    expected_paise: 85_000,
    collected_paise: 80_000,
    shortfall_reason: '  customer had no change  ',
    collected_at: '2026-11-24T10:00:00Z',
  },
  {
    order_id: 'o2222222-2222-4222-8222-222222222222',
    rider_id: 'r2222222-2222-4222-8222-222222222222',
    expected_paise: 12_000,
    collected_paise: 12_000,
    shortfall_reason: null,
    collected_at: '2026-11-26T09:00:00Z',
  },
];

const NUMBERS = { 'o1111111-1111-4111-8111-111111111111': 'ZAF-90001' };

test('the shortfall is expected minus collected, and never negative', () => {
  const [real] = parseShortfalls([ROWS[0]], NUMBERS);
  assert.equal(real!.shortfallPaise, 5_000);
  assert.equal(real!.expectedPaise, 85_000);
  assert.equal(real!.collectedPaise, 80_000);

  /* A row that is square (or over) is not a shortfall to settle, whatever its
   * status says. Showing a negative number would invite an admin to "recover"
   * money nobody owes. */
  const [square] = parseShortfalls([ROWS[1]]);
  assert.equal(square!.shortfallPaise, 0);
  const [over] = parseShortfalls([{ ...ROWS[1], collected_paise: 13_000 }]);
  assert.equal(over!.shortfallPaise, 0);
});

test('order numbers come from the second read and are optional', () => {
  const [withNumber, without] = parseShortfalls([ROWS[0], ROWS[1]], NUMBERS);
  assert.equal(withNumber!.orderNumber, 'ZAF-90001');
  assert.equal(without!.orderNumber, null, 'a missing order row must not hide the shortfall');
});

test('the rider’s reason is trimmed, and blank is null', () => {
  const [row, blank] = parseShortfalls([ROWS[0], ROWS[1]]);
  assert.equal(row!.reason, 'customer had no change');
  assert.equal(blank!.reason, null);
  assert.equal(parseShortfalls([{ ...ROWS[0], shortfall_reason: '   ' }])[0]!.reason, null);
});

test('a row with no order or no rider is dropped, not drawn as a dead button', () => {
  assert.deepEqual(parseShortfalls([{ ...ROWS[0], order_id: null }]), []);
  assert.deepEqual(parseShortfalls([{ ...ROWS[0], rider_id: undefined }]), []);
  assert.deepEqual(parseShortfalls(null), []);
  assert.deepEqual(parseShortfalls('nope'), []);
});

test('oldest first, and an unparseable date sorts last', () => {
  const list = parseShortfalls(
    [ROWS[1], { ...ROWS[0], collected_at: 'not a date' }, ROWS[0]],
    NUMBERS,
  );
  assert.deepEqual(
    list.map((s) => s.collectedAt),
    ['2026-11-24T10:00:00Z', '2026-11-26T09:00:00Z', 'not a date'],
    'the oldest real date first, an unreadable one last',
  );
});

test('the header totals what is actually missing', () => {
  const list = parseShortfalls(ROWS, NUMBERS);
  assert.deepEqual(shortfallSummary(list), { count: 2, totalPaise: 5_000 });
  assert.deepEqual(shortfallSummary([]), { count: 0, totalPaise: 0 });
});

test('only the two resolutions the SQL accepts are ever offered', () => {
  /* Read from the migration so the client cannot drift from the constraint. */
  const m = SHORTFALL_SQL.match(/p_resolution not in \(([^)]*)\)/i);
  assert.ok(m, 'resolve_cod_shortfall no longer validates its resolution');
  const allowed = [...m![1]!.matchAll(/'([a-z]+)'/g)].map((x) => x[1]!);
  assert.deepEqual(allowed.sort(), ['recovered', 'waived']);
  for (const value of allowed) assert.ok(isResolution(value), value);
  for (const value of ['waive', 'Waived', '', 'written-off']) {
    assert.equal(isResolution(value), false, value);
  }
});

test('waiting days are whole, non-negative and 0 for garbage', () => {
  assert.equal(daysWaiting('2026-11-24T18:00:00Z', NOW), 2);
  assert.equal(daysWaiting('2026-11-27T00:00:00Z', NOW), 0);
  assert.equal(daysWaiting('nonsense', NOW), 0);
});

/* ------------------------------- wiring -------------------------------- */

test('the hook reads the shortfall rows and calls the resolver', () => {
  const hook = code(read('apps/mobile/src/features/admin/hooks/useCodShortfalls.ts'));
  assert.match(hook, /from\('shield_cod_collections'\)/);
  assert.match(hook, /\.eq\('status', 'shortfall'\)/);
  assert.match(hook, /rpc\('resolve_cod_shortfall'/);
  /* Guarded before the network call, so a bad value never becomes a server error
   * an operator has to read. */
  assert.match(hook, /if \(!isResolution\(resolution\)\) return false/);
});

test('the COD vault renders both decisions against a real shortfall', () => {
  const screen = code(read('apps/mobile/src/screens/admin/AdminVaultScreen.tsx'));
  const panel = code(read('apps/mobile/src/features/admin/components/CodShieldPanels.tsx'));
  assert.match(screen, /const shortfalls = useCodShortfalls\(\)/);
  assert.match(screen, /<CodShieldPanels/);
  assert.match(panel, /shortfalls\.resolve\(s, 'waived'\)/);
  assert.match(panel, /shortfalls\.resolve\(s, 'recovered'\)/);
  assert.match(panel, /shortfallSummary\(shortfalls\.shortfalls\)/);
  assert.match(panel, /formatPaise\(shortfallTotals\.totalPaise\)/);
  /* Every string on the surface comes from the dictionary. */
  for (const key of [
    'vaultShortfallTitle',
    'vaultShortfallBody',
    'vaultShortfallWaive',
    'vaultShortfallRecovered',
    'vaultShortfallLoadFailed',
    'vaultShortfallWaited',
    'vaultShortfallA11y',
  ]) {
    assert.match(panel, new RegExp(`t\\.${key}`), key);
  }
  /* A verified deposit can close a shortfall (087), so the queue reloads with it. */
  assert.match(screen, /await shortfalls\.reload\(\)/);
});

test('the copy exists in all four dictionaries with the same placeholders', () => {
  const locales = ['en', 'hi', 'hi-Latn', 'mwr'];
  const placeholders = (src: string, key: string): string[] => {
    const m = src.match(new RegExp(`${key}:\\s*(?:\\n\\s*)?'([^']*)'`));
    assert.ok(m, `${key} missing`);
    return [...m![1]!.matchAll(/\{(\w+)\}/g)].map((x) => x[1]!).sort();
  };
  for (const locale of locales) {
    const src = read(`apps/mobile/src/i18n/locales/${locale}.ts`);
    assert.deepEqual(placeholders(src, 'vaultShortfallBody'), ['amount', 'count'], locale);
    assert.deepEqual(placeholders(src, 'vaultShortfallA11y'), ['amount', 'order'], locale);
    assert.deepEqual(placeholders(src, 'vaultShortfallWaited'), ['days'], locale);
  }
});

export type { CodShortfall };
