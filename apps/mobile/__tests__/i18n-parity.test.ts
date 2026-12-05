/**
 * The dictionary contract, checked at test time rather than trusted.
 *
 * `TranslationDictionary` makes TypeScript reject a *missing* key, which covers the
 * common case. It does not cover the ones that actually shipped problems:
 *
 *   - a key that exists but is an empty string or a copy of the English text
 *     (an untranslated placeholder that type-checks perfectly);
 *   - a category tile whose `titleKey` points at nothing;
 *   - the four locale files drifting out of step after a merge.
 *
 * These run over the real modules, no React, so a broken dictionary fails CI
 * instead of shipping as "English inside the Hindi screen".
 */
import assert from 'node:assert/strict';
import test from 'node:test';

const load = async (name: string) => import(`../src/i18n/${name}.ts`);

const LOCALES = ['en', 'hi', 'mr', 'hi-Latn'] as const;

test('every locale exports the same key set', async () => {
  const dicts: Record<string, Record<string, string>> = {};
  dicts.en = (await load('en')).en;
  dicts.hi = (await load('hi')).hi;
  dicts.mr = (await load('mr')).mr;
  dicts['hi-Latn'] = (await load('hi-Latn')).hiLatn;

  const enKeys = Object.keys(dicts.en).sort();
  assert.ok(enKeys.length > 150, `expected the full dictionary, found ${enKeys.length} keys`);

  for (const locale of LOCALES) {
    const keys = Object.keys(dicts[locale]).sort();
    const missing = enKeys.filter((k) => !keys.includes(k));
    const extra = keys.filter((k) => !enKeys.includes(k));
    assert.deepEqual(missing, [], `${locale} is missing keys that en has`);
    assert.deepEqual(extra, [], `${locale} has keys that en does not`);
  }
});

test('no locale ships an empty string', async () => {
  const dicts: Record<string, Record<string, string>> = {};
  dicts.en = (await load('en')).en;
  dicts.hi = (await load('hi')).hi;
  dicts.mr = (await load('mr')).mr;
  dicts['hi-Latn'] = (await load('hi-Latn')).hiLatn;

  for (const locale of LOCALES) {
    const empty = Object.entries(dicts[locale])
      .filter(([, v]) => typeof v === 'string' && v.trim() === '')
      .map(([k]) => k);
    assert.deepEqual(empty, [], `${locale} has empty values — a blank label ships as a blank button`);
  }
});

test('the non-English locales are actually translated', async () => {
  const en = (await load('en')).en as Record<string, string>;
  for (const locale of ['hi', 'mr'] as const) {
    const dict = (await load(locale))[locale] as Record<string, string>;

    /*
     * Devanagari locales: almost nothing should match English beyond brand names,
     * so 25% identical means the file was copied and abandoned.
     */
    const identical = Object.keys(en).filter((k) => dict[k] === en[k]);
    const ratio = identical.length / Object.keys(en).length;
    assert.ok(
      ratio < 0.25,
      `${locale}: ${Math.round(ratio * 100)}% of strings are identical to English — ` +
        `${identical.slice(0, 6).join(', ')}… are probably untranslated`,
    );
  }
});

/**
 * Hinglish is allowed to *use* English words — but the list is explicit.
 *
 * A ratio threshold cannot tell "Hinglish that legitimately says 'Order'" from
 * "nobody got round to this key": both are the English string. This pass found
 * 81 of 251 hi-Latn keys still carrying English copy, which a 60%-identical
 * budget happily accepted. So the keys that may equal English are enumerated,
 * and the list may only shrink — add a new English-identical key and this fails.
 *
 * `BRAND_OR_TERM` entries are words Hinglish genuinely speaks in English:
 * product/brand names, screen nouns ("Wallet", "Basket"), and things like
 * currency or a phone-number placeholder.
 */
const LATN_MAY_STAY_ENGLISH = new Set<string>([
  'appName', // brand
  'freeLabel', // "FREE" is printed on the price tag itself
  'phonePlaceholder', // digits
  'otpPlaceholder', // dots
  'razorpayTitle', // product name
  'privacyPolicyTitle', // legal document title, quoted verbatim
  'liveStatusBadge', // "LIVE" read as a badge, not a sentence
  'orderNumberLabel', // "Order #1234" is how Hinglish says it
  'guestModeLabel', // "Guest mode" is standard
  'tierKwick', // brand name of the tier
  'tierSameDay', // brand name of the tier
  'navHome', // dock nouns Hinglish keeps
  'navOrders',
  'catPharmacy', // "Zaff Pharmacy" — brand
  'catHardware', // "Zaff Hardware" — brand
  'catGifts', // "Zaff Gifts" — brand
  'homeParchiTabText', // "WhatsApp / Text" — both product names
  'catModestWear', // "ReSha Modest Wear" — brand name
  'deliveryOtpLabel', // "PIN" is an acronym, not a word to translate
  'riderAssignedLabel', // the role's name in Indian logistics English
  'wlZaffCoin', // coin brand name
  'etaUnit', // "min" is the unit suffix, same in Hinglish
  'filterProducts', // overridden above; kept here only if it should stay English
]);

test('hi-Latn does not quietly fall back to English copy', async () => {
  const en = (await load('en')).en as Record<string, string>;
  const dict = (await load('hi-Latn')).hiLatn as Record<string, string>;

  const untranslated = Object.keys(en)
    .filter((k) => dict[k] === en[k] && !LATN_MAY_STAY_ENGLISH.has(k))
    .sort();

  assert.deepEqual(
    untranslated,
    [],
    'these hi-Latn keys still hold the English string — translate them, or add ' +
      'them to LATN_MAY_STAY_ENGLISH if Hinglish really says it that way: ' +
      untranslated.join(', '),
  );
});

/**
 * The legacy source-text catalogs are the OTHER half of the translation system
 * (see docs/CODE_STRUCTURE.md §4): `LocalizedText` looks English phrases up in
 * `uiText*.ts`. A ratio budget cannot police them the way it polices the keyed
 * dictionary, because the key *is* the English sentence — so an entry whose
 * hi-Latn value equals its key means "nobody translated this", which is exactly
 * how `Products` / `Shops` / `Services` reached a Hinglish home screen.
 */
test('the legacy phrase catalogs translate hi-Latn too', async () => {
  /*
   * Read as source text rather than imported: the catalogs use extension-less
   * relative imports (`./uiTextExtra`), which Node's ESM loader refuses and the
   * app's bundler accepts. Parsing the literal entries keeps the check honest
   * without inventing a build step just for a test.
   */
  const { readFileSync } = await import('node:fs');
  const files = ['uiText.ts', 'uiTextExtra.ts', 'uiTextCustomer.ts', 'uiTextOps.ts'];

  /*
   * Words Hinglish genuinely speaks in English, or names/digits rather than
   * sentences. The list may only shrink — a new English-identical phrase fails.
   */
  const MAY_STAY_ENGLISH = new Set<string>([
    'Pyaaz', 'Tamatar', 'Doodh', 'Chawal',
    'Camera', 'Gallery', 'Laundry', 'Online', 'Offer', 'Sponsored', 'Razorpay',
    'Payment', 'Beauty', 'Tuition', 'Inventory', 'Orders', 'Products', 'Wallet',
    'Notifications', 'Zaff Ads', 'Privacy Policy', 'Z-Wallet', 'Zaff-It Pro',
    'Merchant', 'Rider', 'Local', 'Verify', 'Explore', 'Earnings',
    'Innovate & Dominate', 'Makrana • Rajasthan • India',
    '₹40 jodi · ₹20 single · ₹10 press', 'Emergency SOS', 'Back',
    'Gaadi kharab', 'Tabiyat kharab', 'Stock khatam', 'Pincode', // Hinglish as spoken
    'Prepaid · Razorpay', 'Verified', // payment terms + status badge
  ]);

  const entry = /'((?:[^'\\]|\\.)*)':\s*\{[^}]*'hi-Latn':\s*'((?:[^'\\]|\\.)*)'/g;
  const untranslated: string[] = [];

  for (const file of files) {
    const src = readFileSync(new URL(`../src/i18n/${file}`, import.meta.url), 'utf8');
    for (const m of src.matchAll(entry)) {
      const [, key, latn] = m;
      if (latn !== key) continue;
      if (MAY_STAY_ENGLISH.has(key)) continue;
      /* Very short labels and anything without a real word are not sentences. */
      if (!/[A-Za-z]{4,}/.test(key)) continue;
      untranslated.push(key);
    }
  }

  assert.deepEqual(
    [...new Set(untranslated)].sort(),
    [],
    'these phrases have an English hi-Latn value — translate them, or list them ' +
      'in MAY_STAY_ENGLISH if Hinglish really says it that way',
  );
});

test('every category tile points at a dictionary key that exists', async () => {
  const { ALL_CATEGORY_META } = await import('../src/features/catalogue/categoryMeta.ts');
  const en = (await load('en')).en as Record<string, string>;

  for (const tile of ALL_CATEGORY_META) {
    assert.ok(
      typeof tile.titleKey === 'string' && tile.titleKey.length > 0,
      `tile "${tile.id}" has no titleKey — its name cannot be translated`,
    );
    assert.ok(
      en[tile.titleKey] !== undefined,
      `tile "${tile.id}" points at "${tile.titleKey}", which the dictionary does not have`,
    );
  }

  // Two tiles sharing a key would show the same name — usually a copy-paste slip.
  const keys = ALL_CATEGORY_META.map((t) => t.titleKey);
  assert.equal(new Set(keys).size, keys.length, 'two category tiles share a titleKey');
});

test('the tier promises are translated too', async () => {
  for (const locale of LOCALES) {
    const dict = (await load(locale))[
      locale === 'hi-Latn' ? 'hiLatn' : locale
    ] as Record<string, string>;
    for (const key of ['tierKwick', 'tierSameDay', 'tierKwickBlurb', 'tierSameDayBlurb']) {
      assert.ok(dict[key]?.trim(), `${locale}.${key} is empty — a tier would render blank`);
    }
  }
});
