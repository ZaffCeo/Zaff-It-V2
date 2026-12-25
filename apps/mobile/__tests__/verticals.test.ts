import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { VERTICALS, VERTICAL_LIST, verticalForRoute } from '../src/features/verticals/registry.ts';
import { crossLinksFor } from '../src/features/verticals/crossLinks.ts';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const MIGRATIONS = join(ROOT, 'infrastructure', 'database');
const EN_LOCALE = join(ROOT, 'apps', 'mobile', 'src', 'i18n', 'locales', 'en.ts');

const migrationSql = readdirSync(MIGRATIONS)
  .filter((name) => name.endsWith('.sql'))
  .map((name) => readFileSync(join(MIGRATIONS, name), 'utf8'))
  .join('\n');

const enLocale = readFileSync(EN_LOCALE, 'utf8');

const ROUTES_EVERY_VERTICAL_LINK_MAY_USE = new Set(['ZaffMove', 'ReUse', 'Property', 'Food']);

test('every vertical in the registry owns real tables', () => {
  for (const vertical of VERTICAL_LIST) {
    assert.ok(
      migrationSql.includes(`public.${vertical.tablePrefix}`),
      `no migration creates a public.${vertical.tablePrefix}* table for ${vertical.id}`,
    );
  }
});

test('a table prefix belongs to exactly one vertical and routes are unique', () => {
  const prefixes = VERTICAL_LIST.map((v) => v.tablePrefix);
  assert.equal(new Set(prefixes).size, prefixes.length);
  const routes = VERTICAL_LIST.map((v) => v.route);
  assert.equal(new Set(routes).size, routes.length);
});

test('the registry names itself in a locale that exists', () => {
  for (const vertical of VERTICAL_LIST) {
    assert.match(
      enLocale,
      new RegExp(`\\n  ${vertical.nameKey}:`),
      `${vertical.id} nameKey ${vertical.nameKey} is not in en.ts`,
    );
  }
});

test('route lookup round-trips', () => {
  assert.equal(verticalForRoute('Property')?.id, 'property');
  assert.equal(verticalForRoute('CartTab'), null);
  assert.equal(VERTICALS.reuse.money, 'none', 'ReUse never holds the customer money');
  assert.equal(VERTICALS.property.money, 'none', 'Property never holds the customer money');
});

test('a vertical never links to itself', () => {
  for (const vertical of VERTICAL_LIST) {
    for (const link of crossLinksFor({ vertical: vertical.id })) {
      assert.notEqual(link.route, vertical.route, `${vertical.id} linked to itself`);
    }
  }
});

test('cross-links only use routes that exist and label keys that are translated', () => {
  const contexts = [
    { vertical: 'food' as const },
    { vertical: 'reuse' as const, category: 'furniture' },
    { vertical: 'reuse' as const, category: 'books' },
    { vertical: 'property' as const, intent: 'rent' as const },
    { vertical: 'property' as const, intent: 'sale' as const },
    { vertical: 'property' as const, intent: 'commercial' as const },
  ];
  for (const context of contexts) {
    for (const link of crossLinksFor(context)) {
      assert.ok(
        ROUTES_EVERY_VERTICAL_LINK_MAY_USE.has(link.route),
        `${context.vertical} linked to unknown route ${link.route}`,
      );
      assert.match(
        enLocale,
        new RegExp(`\\n  ${link.labelKey}:`),
        `${link.labelKey} is not in en.ts`,
      );
    }
  }
});

test('the link sets are the ones we argued for, and they are stable', () => {
  assert.deepEqual(
    crossLinksFor({ vertical: 'property', intent: 'rent' }).map((l) => l.id),
    ['move', 'reuse-furniture'],
  );
  assert.deepEqual(
    crossLinksFor({ vertical: 'property', intent: 'commercial' }).map((l) => l.id),
    ['move'],
    'a shop has no home to furnish',
  );
  assert.deepEqual(
    crossLinksFor({ vertical: 'reuse', category: 'appliances' }).map((l) => l.id),
    ['move', 'property-rent'],
  );
  assert.deepEqual(
    crossLinksFor({ vertical: 'reuse', category: 'books' }).map((l) => l.id),
    [],
    'a paperback does not need a tempo',
  );
  assert.deepEqual(
    crossLinksFor({ vertical: 'food' }).map((l) => l.id),
    ['reuse-party', 'property-kitchen'],
  );
});

test('the property deep link carries the intent the screen filters on', () => {
  const kitchen = crossLinksFor({ vertical: 'food' }).find((l) => l.id === 'property-kitchen');
  assert.equal(kitchen?.params?.intent, 'commercial');
  const rent = crossLinksFor({ vertical: 'reuse', category: 'furniture' }).find(
    (l) => l.id === 'property-rent',
  );
  assert.equal(rent?.params?.intent, 'rent');
});
