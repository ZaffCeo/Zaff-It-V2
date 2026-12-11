/**
 * The home header's two facts: what the address line says, and how fast we promise.
 *
 * ## Why these are functions and not assertions on the component
 *
 * Both answers are *data*, not layout: the bar prints one truncated line of an
 * address, and the speed badge prints a range derived from the catalogue. Getting
 * either wrong is invisible in a screenshot — a truncated address looks deliberate,
 * and "25-30 MIN" looked plausible for months because it had been typed by hand.
 *
 * The rules that matter:
 *
 *  1. **The bar and the menu must show the same address.** They both go through
 *     `formatAddressLabel`, so a divergence is a test failure rather than a bug.
 *  2. **Truncation happens at a word boundary.** "Home • Station Road, Nea…" reads
 *     as a rendering fault; "Home • Station Road…" reads as a shorter address.
 *  3. **The ETA is the catalogue's, never a literal.** Out-of-stock rows cannot set
 *     a delivery promise, and an empty catalogue has no promise to make.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  addressIcon,
  formatAddressLabel,
  shortAddressLabel,
} from '../src/features/address/addressLabel.ts';
import { deriveDeliveryEta, formatEtaLabel } from '../src/features/home/components/header/eta.ts';

const ROOT = join(import.meta.dirname, '..', 'src');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');

const HOME = {
  label: 'Home',
  line1: 'Station Road, Near Marble Mandi',
  city: 'Makrana',
  pincode: '341505',
};

test('the full label is what the menu prints, and the bar prints a prefix of it', () => {
  const full = formatAddressLabel(HOME);
  assert.equal(full, 'Home • Station Road, Near Marble Mandi, Makrana 341505');

  const short = shortAddressLabel(HOME, 30);
  assert.ok(short.length <= 31, `bar label too long: ${short}`);
  assert.ok(full.startsWith(short.replace('…', '')), 'the bar must not invent words');
  assert.ok(short.endsWith('…'));
});

test('truncation cuts at a word, not mid-word', () => {
  const short = shortAddressLabel(HOME, 24);
  /* The trailing comma before the cut is dropped: "Station Road,…" is punctuation
     left over from a word that is no longer there. */
  assert.equal(short, 'Home • Station Road…');
  /* And a label that already fits is returned untouched — no stray ellipsis. */
  assert.equal(
    shortAddressLabel({ label: 'Work', line1: 'MI Road', city: 'Jaipur' }, 60),
    'Work • MI Road, Jaipur',
  );
});

test('an address with no pincode still reads as one line', () => {
  assert.equal(
    formatAddressLabel({ label: 'Other', line1: 'Gandhi Chowk', city: 'Makrana' }),
    'Other • Gandhi Chowk, Makrana',
  );
});

test('an empty part never leaves a dangling separator', () => {
  /*
   * The regression this file exists for, in its smallest form. The label used to be
   * built by interpolation — `` `${label} • ${line1}` `` — so a row with no street line
   * printed "Home •, Makrana": a bullet with nothing after it, then a comma hanging off
   * the bullet. The address form allows that row (a label and a city are enough) and the
   * GPS path writes one (`GPS • 27.0378, 74.7250` with an empty `city` field), and the
   * string is shown in the header bar *and* at the top of the address menu.
   */
  assert.equal(formatAddressLabel({ label: 'Home', line1: '', city: 'Makrana' }), 'Home, Makrana');
  assert.equal(
    formatAddressLabel({ label: 'Home', line1: '   ', city: 'Makrana' }),
    'Home, Makrana',
  );
  // No label: the street line is the address, so it must not be prefixed by a bullet.
  assert.equal(
    formatAddressLabel({ label: '', line1: 'Station Road', city: 'Makrana' }),
    'Station Road, Makrana',
  );
  // Pincode with no city must not produce ", 341505" or "Makrana ".
  assert.equal(
    formatAddressLabel({ label: 'Work', line1: 'MI Road', city: '', pincode: '302001' }),
    'Work • MI Road, 302001',
  );
  // Nothing at all is the empty string, not " • , " — callers treat '' as "no address".
  assert.equal(formatAddressLabel({ label: '', line1: '', city: '' }), '');
  // And the bar's version of an empty address is empty too, so the fallback label wins.
  assert.equal(shortAddressLabel({ label: '', line1: '', city: '' }), '');
});

test('the icon follows the label, and an unknown label gets a pin', () => {
  assert.equal(addressIcon('Home'), 'home');
  assert.equal(addressIcon('home 2'), 'home');
  assert.equal(addressIcon('Work'), 'work');
  assert.equal(addressIcon('Office'), 'work');
  assert.equal(addressIcon('Mama ka ghar'), 'pin');
});

test('the delivery estimate is the catalogue’s widest honest window', () => {
  const eta = deriveDeliveryEta([
    { eta_min_minutes: 25, eta_max_minutes: 30, available_to_sell: 4 },
    { eta_min_minutes: 20, eta_max_minutes: 35, available_to_sell: 9 },
  ]);
  assert.deepEqual(eta, { minMinutes: 20, maxMinutes: 35 });
  assert.equal(formatEtaLabel(eta, 'MIN'), '20-35 MIN');
});

test('out-of-stock rows cannot set a delivery promise', () => {
  const eta = deriveDeliveryEta([
    { eta_min_minutes: 5, eta_max_minutes: 10, available_to_sell: 0 },
    { eta_min_minutes: 25, eta_max_minutes: 30, available_to_sell: 2 },
  ]);
  assert.deepEqual(eta, { minMinutes: 25, maxMinutes: 30 });
});

test('a single-minute window collapses, and no data means no badge', () => {
  assert.equal(
    formatEtaLabel(deriveDeliveryEta([{ eta_min_minutes: 30, eta_max_minutes: 30 }]), 'MIN'),
    '30 MIN',
  );
  assert.equal(formatEtaLabel(deriveDeliveryEta([]), 'MIN'), null);
  assert.equal(formatEtaLabel(deriveDeliveryEta([{ available_to_sell: 5 }]), 'MIN'), null);
  assert.equal(
    formatEtaLabel(deriveDeliveryEta([{ eta_min_minutes: 40, eta_max_minutes: 10 }]), 'MIN'),
    null,
    'a max below the min is bad data, not a promise',
  );
});

test('the header keeps the search bar out of its own folder', () => {
  /*
   * The brief for this pass was explicit: redesign the top two rows and leave the
   * search capsule and its pills untouched. That is enforced structurally — nothing
   * under `header/` may import the search system, so a future edit cannot quietly
   * start restyling the capsule from here.
   */
  for (const file of [
    'features/home/components/header/HomeHeaderTop.tsx',
    'features/home/components/header/AddressBar.tsx',
    'features/home/components/header/AddressMenu.tsx',
    'features/home/components/header/ZaffCoinPill.tsx',
  ]) {
    /* Comments are stripped first: this file's own prose names the search system,
       which is documentation rather than a dependency. */
    const source = read(file)
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/[^\n]*/g, '$1');
    assert.equal(
      /features\/search|components\/SearchBar/.test(source),
      false,
      `${file} reaches into the search system`,
    );
  }
});

test('every header string exists in all four dictionaries', () => {
  const keys = [
    'headerYourAddresses',
    'headerUseGps',
    'headerAddAddress',
    'headerNoAddresses',
    'headerLocationDenied',
    'headerLocationOutside',
    'headerLocationFailed',
    'headerCoinsA11y',
    'headerAddressA11y',
    'headerEtaUnit',
    'headerWalletA11y',
    'headerProfileA11y',
    'headerBrandA11y',
    'headerDismissMenu',
    'headerSelectAddress',
  ];
  for (const lang of ['en', 'hi', 'hi-Latn', 'mwr']) {
    const dict = read(`i18n/locales/${lang}.ts`);
    for (const key of keys) {
      assert.ok(dict.includes(`${key}:`), `${lang} is missing ${key}`);
    }
  }
});
