/**
 * Substitution consent (258) — the three surfaces of one answer.
 *
 * The customer picks at checkout ('ask' default), the picker rides in the
 * checkout-create-order payload, the edge validates it against the same
 * three values the DB CHECK allows and writes it onto the order, and the
 * merchant's order card prints it at packing time. This test pins the
 * wiring so a rename in one surface cannot silently orphan the others;
 * the column itself is proven in scripts/test-sql-substitution-consent.mjs.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const mobile = join(here, '..');
const root = join(mobile, '..', '..');
const read = (base: string, rel: string) => readFileSync(join(base, rel), 'utf8');

test('checkout sends the consent and defaults to ask-first', () => {
  const flow = read(mobile, 'src/screens/customer/cart/placeOrderFlow.ts');
  assert.match(flow, /substitution_consent: substitutionConsent/);
  const screen = read(mobile, 'src/screens/customer/cart/CartCheckoutScreen.tsx');
  assert.match(screen, /useState<SubstitutionConsent>\('ask'\)/);
  assert.match(screen, /<SubstitutionConsentCard/);
  const quote = read(mobile, 'src/features/checkout/quote.ts');
  assert.match(quote, /type SubstitutionConsent = 'ask' \| 'allow' \| 'never'/);
});

test('the edge validates the same three values and writes them post-creation', () => {
  const fn = read(root, 'supabase/functions/checkout-create-order/index.ts');
  assert.match(fn, /z\.enum\(\['ask', 'allow', 'never'\]\)/);
  assert.match(fn, /update\(\{ substitution_consent: payload\.substitution_consent \}\)/);
  /* Excluded from the idempotency hash: flipping the preference on a retry
   * must not read as a different order. */
  assert.match(fn, /substitution_consent: undefined/);
});

test('the merchant sees the consent on every order card', () => {
  const hook = read(mobile, 'src/features/merchant/hooks/useMerchantOrders.ts');
  assert.match(hook, /substitution_consent,\n/);
  assert.match(hook, /substitutionConsent:/);
  const card = read(mobile, 'src/features/merchant/components/MerchantOrderCard.tsx');
  assert.match(card, /moConsentAsk/);
  assert.match(card, /moConsentAllow/);
  assert.match(card, /moConsentNever/);
});

test('all ten strings exist in the type contract and every locale', () => {
  const keys = [
    'subConsentTitle',
    'subOptionAsk',
    'subOptionAskHint',
    'subOptionAllow',
    'subOptionAllowHint',
    'subOptionNever',
    'subOptionNeverHint',
    'moConsentAsk',
    'moConsentAllow',
    'moConsentNever',
  ];
  for (const rel of [
    'src/i18n/types.ts',
    'src/i18n/locales/en.ts',
    'src/i18n/locales/hi.ts',
    'src/i18n/locales/hi-Latn.ts',
    'src/i18n/locales/mwr.ts',
  ]) {
    const body = read(mobile, rel);
    for (const key of keys) assert.match(body, new RegExp(key), `${rel} is missing ${key}`);
  }
});
