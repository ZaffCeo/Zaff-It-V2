/**
 * The parity query has to be trustworthy, because it is the only thing in the
 * repo that compares the code to the *deployed* database.
 *
 * The failures worth testing are the quiet ones:
 *
 *  - a scan that silently finds nothing (every name would then "exist", and the
 *    report would read all-clear while a rider cannot accept a delivery);
 *  - a scan that only matches one spelling, so `create function` without `or
 *    replace`, or an upper-case file, drops out of the expectation;
 *  - a generated query that writes anything. It is pasted into production by
 *    hand; it may only read the catalogue.
 *  - a committed `.sql` that has gone stale against the migrations it summarises.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { expectedObjects, renderSql } from '../../../scripts/lib/parity-sql.mjs';

const generated = readFileSync(
  new URL('../../../infrastructure/audit/prod-parity.sql', import.meta.url),
  'utf8',
);

/** A tiny fake migration set, so the parser is tested on its rules, not on today's files. */
const fakeTree = (files) => {
  const readFile = (path) => {
    const name = path.split('/').pop();
    if (!(name in files)) throw new Error(`unexpected read: ${path}`);
    return files[name];
  };
  return expectedObjects(readFile, () => Object.keys(files), '/fake');
};

test('the scan finds both spellings and ignores the schema prefix', () => {
  const { functions, tables } = fakeTree({
    '001_a.sql': 'create or replace function public.alpha() returns void as $$ begin end; $$;',
    '002_b.sql': 'CREATE FUNCTION beta(p_x uuid) RETURNS void AS $$ BEGIN END; $$;',
    '003_c.sql': 'create table if not exists public.gamma (id uuid primary key);',
    '004_d.sql': 'CREATE TABLE delta (id uuid);',
  });

  assert.deepEqual([...functions.keys()].sort(), ['alpha', 'beta']);
  assert.deepEqual([...tables.keys()].sort(), ['delta', 'gamma']);
});

test('each object is attributed to the migration that first defined it', () => {
  const { functions } = fakeTree({
    '010_first.sql': 'create function public.alpha() returns void as $$ begin end; $$;',
    '011_second.sql': 'create or replace function public.alpha() returns int as $$ begin end; $$;',
  });

  assert.equal(functions.get('alpha'), '010_first.sql');
});

test('another schema is not mistaken for a public table', () => {
  /* `create table private.x (` used to capture "private" as the table name, which
     then reported as missing from public for ever. */
  const { tables } = fakeTree({
    '001_a.sql': 'create table private.audit_notes (id uuid);\ncreate table public.real (id uuid);',
  });

  assert.deepEqual([...tables.keys()], ['real']);
});

test('only function definitions count — a grant or a comment is not a definition', () => {
  const { functions } = fakeTree({
    '001_a.sql': [
      '-- create function public.commented_out() ... (this is a comment)',
      'grant execute on function public.alpha(uuid) to authenticated;',
      'create function public.alpha() returns void as $$ begin end; $$;',
    ].join('\n'),
  });

  assert.deepEqual(
    [...functions.keys()],
    ['alpha'],
    'a grant line must not look like a definition',
  );
});

test('the generated query is read-only', () => {
  const body = generated
    .split('\n')
    .filter((line) => !line.trimStart().startsWith('--'))
    .join('\n')
    .toLowerCase();

  for (const verb of ['insert ', 'update ', 'delete ', 'truncate ', 'alter ', 'drop ', 'create ']) {
    assert.ok(!body.includes(verb), `prod-parity.sql contains "${verb}" — it must only read`);
  }
  assert.ok(body.includes('pg_proc'), 'the query no longer reads the function catalogue');
  assert.ok(
    body.includes('information_schema.tables'),
    'the query no longer reads the table catalogue',
  );
});

test('the committed query is current with the migrations on disk', () => {
  const expected = expectedObjects();
  assert.equal(
    renderSql(expected),
    generated,
    'infrastructure/audit/prod-parity.sql is stale — run `npm run parity:sql`',
  );
  /* A generator that returned nothing would make the check above vacuously true. */
  assert.ok(expected.functions.size > 150, `only ${expected.functions.size} functions found`);
  assert.ok(expected.tables.size > 100, `only ${expected.tables.size} tables found`);
});

test('objects the app depends on are in the expectation', () => {
  const { functions, tables } = expectedObjects();

  /* One from each end of the timeline, and the ones production was missing when
   * docs/audit/production-parity.md was written — if the scanner ever stops at an
   * early migration, these are the names that disappear first. */
  for (const fn of [
    'create_checkout_order', // 003
    'my_cod_status', // 086
    'respond_to_delivery_offer', // 089 — rider accept, missing in prod
    'rider_confirm_pickup', // 092 — missing in prod
    'claim_order_refund', // 093 — missing in prod
  ]) {
    assert.ok(functions.has(fn), `${fn} is not in the parity expectation`);
  }
  for (const table of ['orders', 'media_assets', 'zone_feature_flags']) {
    assert.ok(tables.has(table), `${table} is not in the parity expectation`);
  }
});
