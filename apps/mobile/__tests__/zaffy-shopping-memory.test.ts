/**
 * Shopping memory: consent, promotion and what may enter the prompt.
 *
 * The dangerous failures are not crashes, they are sentences: telling a customer
 * "aapko Tata Salt pasand hai" when they never said it, or quoting last week's
 * price as this week's. These tests pin the rules that prevent both.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../../../supabase/functions/_shared/memoryPolicy.ts');

const NOW = new Date('2026-12-22T10:00:00Z');

const row = (over: Record<string, unknown> = {}) => ({
  id: 'm1',
  memory_type: 'brand',
  memory_content: 'prefers Amul milk',
  source: 'customer_confirmed' as const,
  status: 'confirmed' as const,
  user_approved: true,
  evidence_count: 1,
  ...over,
});

test('memory is OFF unless the customer switched it on', async () => {
  const { memoryEnabled } = await load();
  assert.equal(memoryEnabled(null), false, 'no row is OFF');
  assert.equal(memoryEnabled(undefined), false);
  assert.equal(memoryEnabled({}), false);
  assert.equal(memoryEnabled({ enabled: false }), false);
  /* Anything that is not exactly true is off — a string "true" is not consent. */
  assert.equal(memoryEnabled({ enabled: 'true' }), false);
  assert.equal(memoryEnabled({ enabled: 1 }), false);
  assert.equal(memoryEnabled({ enabled: true }), true);
});

test('only confirmed, unexpired rows are stated as facts', async () => {
  const { usableFacts } = await load();
  const rows = [
    row(),
    row({ id: 'm2', status: 'pending' }),
    row({ id: 'm3', status: 'rejected' }),
    row({ id: 'm4', expires_at: '2026-12-01T00:00:00Z' }),
    row({ id: 'm5', status: 'expired' }),
  ];
  assert.deepEqual(
    usableFacts(rows, NOW).map((r) => r.id),
    ['m1'],
  );
});

test('a remembered price or stock claim never reaches the prompt', async () => {
  const { usableFacts, looksLikeLiveFact } = await load();
  /* Memory is not a cache of live data: quoting ₹45 later is a wrong price. */
  assert.equal(looksLikeLiveFact('atta ₹45 per kg'), true);
  assert.equal(looksLikeLiveFact('usually buys the 5 kg pack'), false);
  const rows = [
    row({ memory_content: 'atta ₹45 per kg' }),
    row({ id: 'm2', memory_content: 'usually buys 5 kg atta' }),
  ];
  assert.deepEqual(
    usableFacts(rows, NOW).map((r) => r.id),
    ['m2'],
  );
});

test('an inferred pattern is asked about, never asserted', async () => {
  const { pendingQuestions, memoryPromptBlock } = await load();
  const rows = [
    row({
      id: 'i1',
      source: 'behaviour_derived',
      status: 'pending',
      evidence_count: 3,
      memory_content: '2 litre milk weekly',
    }),
    row({
      id: 'i2',
      source: 'system_inferred',
      status: 'pending',
      evidence_count: 1,
      memory_content: 'likes brown bread',
    }),
  ];
  /* One mention is not a pattern. */
  assert.deepEqual(
    pendingQuestions(rows, NOW).map((r) => r.id),
    ['i1'],
  );
  const block = String(memoryPromptBlock(rows, NOW, 'hi-Latn'));
  assert.match(block, /ASK before using/);
  assert.match(block, /must come from a tool result/);
  assert.doesNotMatch(block, /likes brown bread/, 'a one-off must not be in the prompt at all');
});

test('an empty or unusable memory set produces no prompt block', async () => {
  const { memoryPromptBlock } = await load();
  assert.equal(memoryPromptBlock([], NOW, 'en'), null);
  /* A one-off has nothing worth asking about; a repeated pattern does, and it
     enters as a question, not as a fact. */
  assert.equal(
    memoryPromptBlock(
      [row({ status: 'pending', source: 'system_inferred', evidence_count: 1 })],
      NOW,
      'en',
    ),
    null,
  );
  assert.match(
    String(
      memoryPromptBlock(
        [row({ status: 'pending', source: 'behaviour_derived', evidence_count: 4 })],
        NOW,
        'en',
      ),
    ),
    /ASK before using/,
  );
});

test('promotion needs a customer action, and never resurrects a rejected row', async () => {
  const { canPromote } = await load();
  assert.equal(canPromote({ source: 'system_inferred', status: 'pending' }, false), false);
  assert.equal(canPromote({ source: 'system_inferred', status: 'pending' }, true), true);
  assert.equal(canPromote({ source: 'behaviour_derived', status: 'pending' }, true), true);
  assert.equal(canPromote({ source: 'customer_confirmed', status: 'rejected' }, true), false);
  assert.equal(canPromote({ source: 'customer_confirmed', status: 'expired' }, true), false);
});

test('the dedupe key is stable and scoped to the type', async () => {
  const { memoryKeyFor } = await load();
  assert.equal(memoryKeyFor('brand', 'Amul Milk'), 'brand:amul-milk');
  assert.equal(memoryKeyFor('brand', '  amul   milk '), 'brand:amul-milk');
  assert.equal(memoryKeyFor('habit', 'Amul Milk'), 'habit:amul-milk');
});

test('the migration enforces the same rules the prompt does', async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const sql = readFileSync(
    join(
      import.meta.dirname,
      '..',
      '..',
      '..',
      'infrastructure/database/238_zaffy_shopping_memory.sql',
    ),
    'utf8',
  );
  assert.match(
    sql,
    /zaffy_memories_confirmed_needs_approval/,
    'confirmation requires approval in SQL',
  );
  assert.match(sql, /zaffy_memories_inferred_not_confirmed/, 'inferred cannot be confirmed in SQL');
  assert.match(
    sql,
    /alter column memory_enabled set default false/,
    'consent must default to OFF on the existing settings column, not a second table',
  );
  assert.doesNotMatch(
    sql,
    /create table[^;]*zaffy_memory_settings/i,
    'no duplicate settings table',
  );
  /* Owner RLS already exists on zaffy_user_memories (019); this migration must
     extend it, never weaken it. */
  assert.doesNotMatch(sql, /disable row level security/i, 'RLS must not be switched off');
  assert.doesNotMatch(
    sql,
    /drop policy[^;]*zaffy_mem_(select|write|update|delete)_own/i,
    'owner policies stay',
  );
  assert.match(sql, /trg_zaffy_memory_audit/, 'every change must be audited by a trigger');
  /* The stage adds no tables at all: it extends the memory and settings tables
     that already exist, so there is one user system and one settings row. */
  assert.doesNotMatch(sql, /create table/i, 'extend existing tables, do not add new ones');
});
