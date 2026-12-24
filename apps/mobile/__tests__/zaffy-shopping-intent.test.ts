/**
 * The shopping layer: budget, intent, and the one question worth asking.
 *
 * These are the assertions that separate a shopping companion from a keyword
 * bot. "Mujhe bread chahiye" must produce a question about white/brown/milk —
 * not a search for the literal string, and certainly not a model call. And the
 * opposite failure matters just as much: "mere paise refund karo" must produce
 * nothing at all from this file, because a cheerful product question in front of
 * a refund request is the worst thing Zaffy could say.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async () => import('../../../supabase/functions/_shared/shopping.ts');
const catalogue = async () => import('../../../supabase/functions/_shared/productAnswers.ts');

const LANGS = ['en', 'hi', 'mwr', 'hi-Latn'] as const;

test('a budget is read from the ways customers actually write it', async () => {
  const { parseBudget } = await load();
  const cases: Array<[string, number]> = [
    ['mere paas ₹500 hain', 50000],
    ['500 rs ka budget', 50000],
    ['₹100 ke andar snacks dikhao', 10000],
    ['budget hai 2000', 200000],
    ['1,500 rupees tak', 150000],
  ];
  for (const [text, paise] of cases) {
    assert.equal(parseBudget(text), paise, text);
  }
});

test('a quantity is never mistaken for a budget', async () => {
  const { parseBudget } = await load();
  for (const text of ['1 kg apple chahiye', '2 packet add karo', '500 g paneer', '3 piece']) {
    assert.equal(parseBudget(text), null, text);
  }
  /* And a nonsense ceiling is refused rather than filtering the shop to nothing. */
  assert.equal(parseBudget('₹0 me kuch do'), null);
  assert.equal(parseBudget('₹999999 ka budget'), null);
});

test('the intent carries what the sentence actually said', async () => {
  const { shoppingIntent } = await load();
  const bread = shoppingIntent('Mujhe bread chahiye');
  assert.ok(bread);
  assert.equal(bread.discovery, 'bread');
  assert.equal(bread.category, 'dairy-breakfast');
  assert.equal(bread.budgetPaise, null);

  const budgeted = shoppingIntent('₹100 ke andar snacks dikhao');
  assert.ok(budgeted);
  assert.equal(budgeted.budgetPaise, 10000);
  assert.equal(budgeted.category, 'snacks-biscuits');
  assert.equal(budgeted.discovery, 'snacks');

  const apple = shoppingIntent('1 kg apple chahiye');
  assert.ok(apple);
  assert.equal(apple.category, 'fruits-veggies');
  assert.equal(apple.quantity, '1 kg');
  assert.equal(apple.budgetPaise, null);

  assert.equal(shoppingIntent('mehmaan aa rahe hain, snacks chahiye')?.occasion, 'guests');
  assert.equal(shoppingIntent('monthly ration chahiye')?.occasion, 'monthly');
});

test('support questions are never turned into a product suggestion', async () => {
  const { shoppingIntent } = await load();
  for (const q of [
    'mere paise refund karo',
    'mera order kahan hai',
    'wallet me kitna hai',
    'product damaged mila',
    'payment fail ho gaya',
    'meri complaint solve nahi hui',
    'delivery address change karna hai',
    'expired product mila',
  ]) {
    assert.equal(shoppingIntent(q), null, q);
  }
});

test('a broad request gets one clarifying question, in every language', async () => {
  const { clarifyReply, shoppingIntent } = await load();
  const intent = shoppingIntent('Mujhe bread chahiye');
  assert.ok(intent);
  for (const lang of LANGS) {
    const reply = clarifyReply(intent, lang);
    assert.ok(reply, lang);
    assert.match(reply, /white|White/i, `${lang}: must name the variants`);
  }
  /* English copy is the one the brief wrote; keep it exactly. */
  assert.equal(clarifyReply(intent, 'en'), 'Sure! White, brown or milk bread?');
});

test('a budgeted request is answerable, so it is not asked a question', async () => {
  const { clarifyReply, shoppingIntent } = await load();
  const budgeted = shoppingIntent('₹100 ke andar snacks dikhao');
  assert.ok(budgeted);
  assert.equal(clarifyReply(budgeted, 'en'), null);
  /* "kuch achha suggest karo" has no topic at all, but it does have a prompt. */
  const vague = shoppingIntent('kuch achha suggest karo');
  assert.ok(vague);
  assert.match(String(clarifyReply(vague, 'en')), /grocery|snacks/i);
});

test('the budget filter keeps only what the customer can afford, cheapest first', async () => {
  const { withinBudget } = await load();
  const rows = [
    { name: 'b', selling_price_paise: 9000 },
    { name: 'a', selling_price_paise: 3000 },
    { name: 'c', selling_price_paise: 25000 },
  ];
  assert.deepEqual(
    withinBudget(rows, 10000).map((r) => r.name),
    ['a', 'b'],
  );
  /* No budget means no filter — and the input must not be mutated. */
  assert.equal(withinBudget(rows, null).length, 3);
  assert.equal(rows[0].name, 'b');
});

test('nothing in budget names the cheapest real option instead of lying', async () => {
  const { formatCatalogueAnswer } = await catalogue();
  const rows = [
    { name: 'Lays', unit_label: '52 g', selling_price_paise: 2000, available_to_sell: 5 },
    { name: 'Kurkure', unit_label: '90 g', selling_price_paise: 3000, available_to_sell: 4 },
  ];
  const fits = formatCatalogueAnswer(rows, 'en', 3, 2500);
  assert.match(String(fits), /Lays/);
  assert.doesNotMatch(String(fits), /Kurkure/, 'over-budget rows must not be listed');

  const none = formatCatalogueAnswer(rows, 'en', 3, 1000);
  assert.match(String(none), /₹10/, 'the real cheapest price must be named');
  assert.match(String(none), /Lays/);
});

test('the charter in the prompt is the brief, rule for rule', async () => {
  const { shoppingCharter } = await load();
  const charter = shoppingCharter();
  for (const rule of [
    'PRODUCT AWARENESS',
    'SMART SUGGESTIONS',
    'BUDGET INTELLIGENCE',
    'HONEST ASSISTANCE',
    'ACTION CONFIRMATION',
    'GOLDEN PRINCIPLE',
  ]) {
    assert.match(charter, new RegExp(rule), rule);
  }
  /* The golden principle is the one line the brief calls most important. */
  assert.match(charter, /not to make the customer buy more/);
});

test('the edge function asks the charter, and runs clarify before any model call', async () => {
  const { readFileSync } = await import('node:fs');
  const { join } = await import('node:path');
  const src = readFileSync(
    join(import.meta.dirname, '..', '..', '..', 'supabase/functions/zaffy-ai-assistant/index.ts'),
    'utf8',
  );
  assert.match(src, /shoppingCharter\(\)/, 'the prompt must carry the charter');
  const clarifyAt = src.indexOf('const clarify = intent ? clarifyReply');
  const toolLoopAt = src.indexOf('// 5. Tool loop');
  assert.ok(clarifyAt > 0 && toolLoopAt > clarifyAt, 'clarify must run before the tool loop');
  assert.match(src, /catalogueTerm\(intent\)/, 'a budgeted discovery must reach the catalogue');
});
