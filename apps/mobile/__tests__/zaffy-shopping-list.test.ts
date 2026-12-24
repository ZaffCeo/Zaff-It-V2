/**
 * The shopping list's language half, pinned.
 *
 * The quantities are the part that must not be guessed, so they are the part
 * most heavily tested: "2 litre doodh", "doodh 2 litre", "aadha kilo chini" and
 * "1/2 kg chini" all have one correct reading, and a list that silently drops
 * the number is worse than no list.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { directPlan } from '../../../supabase/functions/_shared/directAnswers.ts';
import { readFileSync } from 'node:fs';
import {
  emptyListReply,
  formatListAdded,
  formatListReply,
  LIST_LIMIT,
  listFullReply,
  listIntent,
  parseListItems,
} from '../../../supabase/functions/_shared/shoppingList.ts';

test('a list command is recognised, and a cart request is not', () => {
  assert.equal(listIntent('monthly grocery list banao'), 'show');
  assert.equal(listIntent('meri list dikhao'), 'show');
  assert.equal(listIntent('show my shopping list'), 'show');
  assert.equal(listIntent('list me 2 litre doodh daal do'), 'add');
  assert.equal(listIntent('लिस्ट में दूध डाल दो'), 'add');
  assert.equal(listIntent('list clear kar do'), 'clear');
  assert.equal(listIntent('meri list khali kar do'), 'clear');

  /* No list word: this is a cart request, and guessing would empty the wrong
     place. */
  assert.equal(listIntent('2 litre doodh daal do'), null);
  assert.equal(listIntent('doodh kitne ka hai'), null);
  assert.equal(listIntent('order track karo'), null);
});

test('reading the list is a free answer; adding to it is not', () => {
  assert.equal(directPlan('meri list dikhao', 'customer', 'user'), 'get_shopping_list');
  assert.equal(directPlan('shopping list banao', 'customer', 'user'), 'get_shopping_list');
  /* A write must go through the tool loop, where the customer is asked first. */
  assert.equal(directPlan('list me 2 litre doodh daal do', 'customer', 'user'), null);
  assert.equal(directPlan('list clear kar do', 'customer', 'user'), null);
  /* And staff sessions have no personal list. */
  assert.equal(directPlan('meri list dikhao', 'merchant', 'user'), null);
});

test('quantity before the item, in digits', () => {
  const lines = parseListItems('list me 2 litre doodh daal do');
  assert.deepEqual(lines, [{ name: 'doodh', qty: 2, unit: 'litre' }]);
});

test('quantity after the item', () => {
  const lines = parseListItems('list me doodh 2 litre daal do');
  assert.deepEqual(lines, [{ name: 'doodh', qty: 2, unit: 'litre' }]);
});

test('several items separated by commas and aur', () => {
  const lines = parseListItems('shopping list banao: 2 litre doodh, 1 bread aur 500 g chini');
  assert.deepEqual(lines, [
    { name: 'doodh', qty: 2, unit: 'litre' },
    { name: 'bread', qty: 1, unit: null },
    { name: 'chini', qty: 500, unit: 'g' },
  ]);
});

test('spoken numbers and fractions are read, not dropped', () => {
  assert.deepEqual(parseListItems('list me aadha kilo chini'), [
    { name: 'chini', qty: 0.5, unit: 'kg' },
  ]);
  assert.deepEqual(parseListItems('list me 1/2 kg chini'), [
    { name: 'chini', qty: 0.5, unit: 'kg' },
  ]);
  assert.deepEqual(parseListItems('list me do dozen ande'), [
    { name: 'ande', qty: 2, unit: 'dozen' },
  ]);
});

test('an item with no number is one unit, not zero', () => {
  assert.deepEqual(parseListItems('list me bread daal do'), [
    { name: 'bread', qty: 1, unit: null },
  ]);
});

test('framing words do not end up in the item name', () => {
  const lines = parseListItems('mujhe list me please add karo 1 kg atta');
  assert.equal(lines.length, 1);
  assert.equal(lines[0].name, 'atta');
  assert.equal(lines[0].qty, 1);
  assert.equal(lines[0].unit, 'kg');
});

test('a quantity on its own is not an item', () => {
  assert.deepEqual(parseListItems('list me 2 daal do'), []);
  assert.deepEqual(parseListItems('list me add karo'), []);
});

test('the reply lists what is left first, then what is ticked', () => {
  const text = String(
    formatListReply(
      [
        { name: 'doodh', qty: 2, unit: 'litre', checked: true },
        { name: 'bread', qty: 1, checked: false },
      ],
      'en',
    ),
  );
  assert.match(text, /has 2 items/);
  const bread = text.indexOf('bread');
  const doodh = text.indexOf('doodh');
  assert.ok(bread >= 0 && doodh > bread, 'unchecked line comes first');
  assert.match(text, /doodh ✓/);
});

test('an empty list says so, with the sentence that starts one', () => {
  assert.match(String(formatListReply([], 'en')), /list is empty/);
  assert.match(String(formatListReply([], 'hi-Latn')), /list khali hai/);
});

test('the reply is localised in all four languages', () => {
  const rows = [{ name: 'doodh', qty: 1 }];
  for (const lang of ['hi', 'hi-Latn', 'mwr']) {
    const text = String(formatListReply(rows, lang));
    assert.doesNotMatch(text, /Your list has/);
  }
  assert.match(String(formatListReply(rows, 'hi')), /लिस्ट में/);
  assert.match(String(formatListReply(rows, 'mwr')), /लिस्ट में/);
});

test('rows we cannot read return null rather than an invented list', () => {
  assert.equal(formatListReply(null, 'en'), null);
  assert.equal(
    formatListReply([{ qty: 2 }], 'en'),
    'Your list is empty. Say "list me 2 litre doodh daal do" and I will start it.',
  );
});

test('the add confirmation names exactly what was written', () => {
  const added = [
    { name: 'doodh', qty: 2, unit: 'litre' },
    { name: 'bread', qty: 1, unit: null },
  ];
  const rows = [
    { name: 'doodh', qty: 2, unit: 'litre', checked: false },
    { name: 'bread', qty: 1, checked: false },
  ];
  const text = String(formatListAdded(added, rows, 'en'));
  assert.match(text, /^Added: 2 litre doodh, 1 bread\./);
  assert.match(text, /Your list has 2 items/);
  /* Nothing is invented: the confirmation carries the parsed line, not a guess. */
  assert.doesNotMatch(text, /1 litre/);
});

test('the add confirmation is localised', () => {
  const added = [{ name: 'doodh', qty: 2, unit: 'litre' }];
  assert.match(String(formatListAdded(added, [{ name: 'doodh', qty: 2 }], 'hi')), /जोड़ दिया/);
  assert.match(String(formatListAdded(added, [{ name: 'doodh', qty: 2 }], 'mwr')), /घाल दिया/);
});

test('nothing to confirm or unreadable rows return null', () => {
  assert.equal(formatListAdded([], [], 'en'), null);
  assert.equal(formatListAdded([{ name: 'doodh', qty: 1 }], null, 'en'), null);
});

test('the full-list message carries the limit that produced it', () => {
  assert.match(listFullReply('en'), new RegExp(String(LIST_LIMIT)));
  assert.match(listFullReply('hi'), new RegExp(String(LIST_LIMIT)));
});

test('"list se cart banao" is a cart fill, not a list add', () => {
  /* The words for it ("daal do", "banao") are already claimed by add and show,
   * so the cart word has to win or the customer gets a duplicate line instead of
   * a cart. */
  assert.equal(listIntent('list se cart banao'), 'cart');
  assert.equal(listIntent('meri list ka cart bana do'), 'cart');
  assert.equal(listIntent('poori list cart me daal do'), 'cart');
  assert.equal(listIntent('लिस्ट से कार्ट बनाओ'), 'cart');
  /* Without the list word this is an ordinary cart request for the model. */
  assert.equal(listIntent('doodh cart me daal do'), null);
  /* The old intents still resolve. */
  assert.equal(listIntent('list me 2 litre doodh daal do'), 'add');
  assert.equal(listIntent('meri list dikhao'), 'show');
  assert.equal(listIntent('list clear kar do'), 'clear');
});

test('the cart-from-list path answers without a model round', () => {
  const fn = readFileSync(
    new URL('../../../supabase/functions/zaffy-ai-assistant/index.ts', import.meta.url),
    'utf8',
  );
  assert.match(
    fn,
    /listIntent\(query\) === 'cart'/,
    'the cart intent must be handled before the tool loop',
  );
  assert.match(
    fn,
    /name: 'fill_cart_from_list'/,
    'and it must exist as a tool for the model to reach',
  );
  assert.match(fn, /formatCartFromListReply\(/, 'the reply is formatted, not generated');
});

test('an empty list is told to write one first, not given an empty cart', () => {
  assert.match(emptyListReply('en'), /list is empty/i);
  assert.match(emptyListReply('hi'), /लिस्ट खाली है/);
});
