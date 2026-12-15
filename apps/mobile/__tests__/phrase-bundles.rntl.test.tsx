/**
 * Phrase lookup — the runtime half of the translation split.
 *
 * `translateText` and `translateTemplate` used to read a catalogue built at module
 * scope from all eight translator files, which is why ~320 KB of three unused
 * languages sat in the entry chunk. They now read a per-language bundle that
 * `i18n/index.ts` registers when the language is chosen.
 *
 * What must survive that change, and each fails silently on screen rather than in
 * a type:
 *
 *   1. Missing phrases render the **English source**, never a blank or a key.
 *   2. English is the source language: `translateText` is a no-op and a template
 *      is only filled, never translated. (Getting this wrong once shipped
 *      Hinglish "30 min" onto an English screen.)
 *   3. `{named}` slots are filled *after* translation, so numbers are never
 *      reworded, and an unknown template still fills.
 */
import {
  forgetPhrases,
  hasPhrases,
  registerPhrases,
  translateTemplate,
  translateText,
} from '../src/i18n/phrases';
import { PHRASES as HI } from '../src/i18n/phrases/generated/hi';
import { PHRASES as MWR } from '../src/i18n/phrases/generated/mwr';

beforeEach(() => {
  forgetPhrases();
});

test('nothing is resident until a bundle is registered', () => {
  expect(hasPhrases('en')).toBe(true);
  expect(hasPhrases('hi')).toBe(false);
  expect(translateText('Out of Stock', 'hi')).toBe('Out of Stock');
});

test('a registered bundle translates, and English stays the source', () => {
  registerPhrases('hi', HI);
  const source = 'Out of Stock';
  expect(translateText(source, 'en')).toBe(source);
  expect(translateText(source, 'hi')).toBe(HI.catalog[source]);
  expect(translateText(source, 'hi')).not.toBe(source);
});

test('a string with no entry falls back to the English source', () => {
  registerPhrases('hi', HI);
  const unknown = 'A string nobody translated — 42';
  expect(translateText(unknown, 'hi')).toBe(unknown);
});

test('whitespace differences still match the catalogue', () => {
  registerPhrases('hi', HI);
  expect(translateText('  Out of Stock  ', 'hi')).toBe(HI.catalog['Out of Stock']);
});

test('templates translate then fill, so numbers are never reworded', () => {
  registerPhrases('mwr', MWR);
  const source = '{count} item(s) • {pay} • {total}';
  const translated = translateTemplate(source, 'mwr', { count: 3, pay: 'COD', total: '₹240' });
  expect(translated).toContain('3');
  expect(translated).toContain('₹240');
  expect(translated).not.toContain('{count}');
  expect(translated).not.toBe(source);
});

test('an unknown template is filled rather than dropped', () => {
  registerPhrases('hi', HI);
  expect(translateTemplate('{a} of {b}', 'hi', { a: 1, b: 2 })).toBe('1 of 2');
});

test('English templates are filled only, never translated', () => {
  const source = '{count} item(s) • {total}';
  expect(translateTemplate(source, 'en', { count: 2, total: '₹99' })).toBe('2 item(s) • ₹99');
});

test('each language bundle carries both tables', () => {
  for (const bundle of [HI, MWR]) {
    expect(Object.keys(bundle.catalog).length).toBeGreaterThan(500);
    expect(Object.keys(bundle.templates).length).toBeGreaterThan(10);
  }
});
