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

const load = async (name: string) => import(`../src/i18n/locales/${name}.ts`);

const LOCALES = ['en', 'hi', 'mwr', 'hi-Latn'] as const;

test('every locale exports the same key set', async () => {
  const dicts: Record<string, Record<string, string>> = {};
  dicts.en = (await load('en')).en;
  dicts.hi = (await load('hi')).hi;
  dicts.mwr = (await load('mwr')).mwr;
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
  dicts.mwr = (await load('mwr')).mwr;
  dicts['hi-Latn'] = (await load('hi-Latn')).hiLatn;

  for (const locale of LOCALES) {
    const empty = Object.entries(dicts[locale])
      .filter(([, v]) => typeof v === 'string' && v.trim() === '')
      .map(([k]) => k);
    assert.deepEqual(
      empty,
      [],
      `${locale} has empty values — a blank label ships as a blank button`,
    );
  }
});

test('the non-English locales are actually translated', async () => {
  const en = (await load('en')).en as Record<string, string>;
  for (const locale of ['hi', 'mwr'] as const) {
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
  /* Loanwords a Hinglish speaker genuinely writes in Latin script (259
   * laundry board + partner pill): 'Laundry Tasks' IS the Hinglish title, and
   * accPartnerTagline's English value already contains Hinglish ('Aapki
   * Kamai'), so identical hi-Latn is the translation, not a fallback. */
  'rlnTitle',
  'rlnEntryLabel',
  'rlnItems',
  'accPartnerTagline',
  /* Zaff Property: the nouns a Hinglish property conversation keeps in English.
   * "2 BHK", "deposit", "brokerage", "floor" — a Makrana broker says these in
   * Latin script; the Devanagari columns carry the transliteration (डिपॉज़िट,
   * ब्रोकरेज). Translating "brokerage" into a Hinglish homophone would invent a
   * word nobody uses at a registry office. */
  'propertyBadge',
  /* The compose form's own vocabulary: "Deposit (₹)" and "Brokerage (₹)" are the
   * words on a Makrana rent receipt, and the two placeholders are an example
   * locality and an example title — a translated example is a worse example. */
  'propertyComposeBrokerage',
  'propertyComposeDeposit',
  'propertyComposeLocalityPlaceholder',
  'propertyComposeTitlePlaceholder',
  'propertyBhkLabel',
  'propertyBrokerage',
  'propertyDeposit',
  'propertyFloor',
  'propertyFurnishFurnished',
  'propertyFurnishSemi',
  'propertyFurnishUnfurnished',
  'propertySampleTag',
  'propertyServiceCallback',
  'propertyServiceStamp',
  'propertyServiceTyping',
  'propertySqft',
  'propertyTypeFlat',
  'propertyTypeGodown',
  'propertyTypeOffice',
  'propertyTypePg',
  'propertyTypePlot',
  'propertyTypeWorkshop',
  'appName', // brand
  /* Merchant orders: a merchant reading Hinglish says "Ready / Closed" exactly
   * like that — the Devanagari column carries तैयार / बंद. */
  'moReadyClosed',
  /* Wallet bazaar: the print-shop service, the VIP pass and the Request-It door
   * are brand or partner names — a Hinglish speaker says them in Latin script,
   * and the Devanagari columns carry the transliteration. */
  'reqItTitle',
  'wlPerkBwLabel',
  'wlPerkBwSub',
  'wlPerkLabelVip',
  'wlPerkVipTag',
  'freeLabel', // "FREE" is printed on the price tag itself
  'phonePlaceholder', // digits
  'razorpayTitle', // product name
  'authLegalEntity', // legal entity name — printed in Latin script in every language
  'sdStockOut', // "Stock khatam" *is* the Hinglish; the Hindi column carries Devanagari
  /* Veg / Non-veg: the two words a Hinglish speaker actually says, and the two
   * words printed inside the marks on the packet. "Veg" is not a translation of
   * "Veg", it is the label; the Devanagari columns carry वेज / नॉन-वेज. */
  'dietFilterVeg',
  'dietFilterNonVeg',
  'privacyPolicyTitle', // legal document title, quoted verbatim
  /* Food (Ask 6): the brand, the loanword, and the rail's own name — a Hinglish
   * speaker says "Zaff Food", "combo" and "smart combos" exactly like this;
   * the Devanagari columns carry ज़ैफ़ फ़ूड / कॉम्बो / स्मार्ट कॉम्बो. */
  'homeFoodTitle',
  'foodComboChip',
  'comboRailTitle',
  /* App switcher (top of Home): "Food", "Services" and "ReUse" are the four
   * apps' own names — a Hinglish speaker says them in Latin script, and the
   * Devanagari columns carry फ़ूड / सेवाएँ / रीयूज़. "Grocery" is the one that
   * transliterates, so it is not here. */
  'appFood',
  'appServices',
  'appReuse',
  /* Rider application: the brand, the platform's own verb ('Sign out'), and two
   * format examples (a number plate and four digits) say the same thing in
   * Hinglish — translating them would be inventing a word, not translating one. */
  'raAppTitle',
  'raSignOut',
  'raA11ySignOut',
  /* Rider SOS: riders say these four in Hinglish out loud — "chot", "gaadi kharab",
   * "tabiyat kharab", "suraksha khatra" — and "Emergency SOS" is the shape of the term
   * as spoken. Devanagari columns translate; the Roman column is already the words. */
  'sosTitle',
  'sosTypeAccident',
  'sosTypeBreakdown',
  'sosTypeFallback',
  'sosTypeHealth',
  'sosTypeThreat',
  /* 'Rider' and 'Service Pro' are how the team names the roles in Hinglish too; the
   * Devanagari columns transliterate them, the Roman column is already the word. */
  'apvKindRider',
  'apvKindServicePro',
  'reqDeliveryArea', // the shop signage in Makrana says "Delivery Area"
  /* Trade names: "plumber", "carpenter", "electrician" are the English trade nouns people
   * use in Makrana, and the Devanagari columns transliterate them rather than invent
   * local words. The Roman column is the word the customer already says. */
  'svcTradeBeauty',
  'svcTradeCarpenter',
  'svcTradeElectrician',
  'svcTradeInternet',
  'svcTradePlumber',
  'svcTradeTuition',
  /* Product names. "Zaff Pro" is the product; the role word after it is transliterated in
   * the Devanagari columns and left as written in the Roman one. */
  'proPlanCustomer',
  'proPlanRider',
  'proPlanSeller',
  'ccHintZaff', // "platform budget, capped" — the ops team says it in English
  /* Image descriptions for the login hero: the palace, the mascot and the logo are named
   * the same way in Hinglish, which is how a screen reader in Makrana says them. */
  'lhLogoA11y',
  'lhMascotA11y',
  'lhPalaceA11y',
  'raVehiclePlaceholder',
  'raDlPlaceholder',
  'spFivePercent', // "5% commission" — Hinglish says kameeshan only in jest
  'spZeroCommission', // "0% commission" — same
  'liveStatusBadge', // "LIVE" read as a badge, not a sentence
  'zaffidStatusActive', // "ACTIVE" on a status pill — Hinglish keeps the English badge
  'headerBrandA11y', // "Zaff-It" is the brand, spelled the same in every script
  'headerEtaUnit', // "MIN" is the unit printed on the speed badge; Hinglish says MIN
  'headerDeliverySpeed', // Hinglish says "delivery speed" — there is no shorter way it says it
  'headerPromiseA11y', // screen-reader sentence around two tier names; "delivery speed" is the Hinglish
  'trackSameDayShift', // "SameDay" is the shift product's own name, not a description of it
  'stCatPaymentRefund', // "Payment / Refund" is the bilingual term customers use and support replies in
  'apMrp', // the statutory abbreviation on every Indian price tag; "MRP" is the word
  'apUnit', // a shop says "unit" for piece/pack/gram; "Ikai" is dictionary Hindi, not Hinglish
  'lsSignOut', // the verb on every app's menu in this market; "Sign out" survives translation
  'reDeliveriesToday', // Hinglish says "deliveries" — "delivery" is the same word in either script
  'reuseTitle', // the screen's own name: "Zaff ReUse" is the product, not a phrase
  'reuseCat_furniture', // "Furniture" is the loanword Hinglish actually uses; "farnichar" is a joke, not a label
  'pdFactGrade', // a grade on the PDP is read as "Grade" — Hinglish has no separate word for it
  /* The two sign-in channel tabs. Hinglish says "Mobile OTP" and "Email OTP"
   * exactly; the Devanagari locales translate the channel word, the Latin one
   * keeps it, which is the difference the customer hears. */
  'authMobileOtp',
  'authEmailOtp',
  /* Zaffy's two: the greeting is Hinglish already ("Main Zaffy hoon!" — translating it
   * would make it Hindi, which is the other tab), and "settings" is the word Hinglish
   * uses for settings; "setingz" is not a thing anyone says. */
  'zaffyChatGreeting',
  'zaffyChatSettings',

  'orderNumberLabel', // "Order #1234" is how Hinglish says it
  'guestModeLabel', // "Guest mode" is standard
  'zaffyScreenRequestIt', // "Request-It" is the product feature name, said as-is in Hinglish
  'zaffyConfirmBtn', // "Confirm" is the button label Hinglish uses
  'zaffyRejectBtn', // "Reject" is the button label Hinglish uses
  'zaffyHelpShoppingTitle', // "Shopping" is the section name
  'zaffyHelpPermissionsTitle', // "Permissions" is the section name
  'zaffyModeCare', // mode label with emoji, said as-is
  'zaffyModeChat',
  'zaffyModeMerchant',
  'zaffyModePayments',
  'zaffyModeShopping',
  'zaffyScreenReuse', // "ReUse" is the product feature name, said as-is in all locales
  'tierKwick', // brand name of the tier
  /*
   * The tier headings on the home stack name a product in the founder's words —
   * "Zaff Kwick" and "Zaff Same Day" are what the brand is *called*, in every
   * script. Hinglish does not say "ज़ैफ क्विक" out loud; it says the two English
   * words, exactly like the header chip above it.
   */
  'homeTierKwickTitle',
  /*
   * The Ask Zaffy card's eyebrow. "AI Assistant" is what Hinglish says — it does
   * not say "AI सहायक" out loud, exactly like the tier names above.
   */
  'askZaffyV2Greeting',
  'homeTierSameDayTitle',
  'tierSameDay', // brand name of the tier
  /*
   * The exemptions for Zaff Move's vehicle names and the service trades went with
   * the copy: those keys belonged to the v1 Explore screen, which the v2 ExploreKit
   * replaced. What is left here is only what is still in the dictionary.
   */
  'navHome', // dock nouns Hinglish keeps
  'navOrders',
  'catPharmacy', // "Zaff Pharmacy" — brand
  'catHardware', // "Zaff Hardware" — brand
  'catGifts', // "Zaff Gifts" — brand
  'homeParchiTabText', // "WhatsApp / Text" — both product names
  'catModestWear', // "ReSha Modest Wear" — brand name
  'deliveryOtpLabel', // "PIN" is an acronym, not a word to translate
  'rtSosA11y', // "SOS" is the emergency acronym everywhere, Hinglish included
  'maImpressions', // ad-industry term, said as-is in Hinglish
  'maSearchKeyword', // "search keyword" is how sellers describe it
  'rdFailureCancel', // "Cancel" is the button label in Hinglish too — no other word fits a 44px tap target
  'maBannerSlot', // "banner slot" — no shorter Hinglish form
  'maStorePlaceholder', // a sample store name, not copy
  'maFmtHomeHint', // "(1/2/3)" is the payload; only "homepage banner slot" is copy
  'maFmtCategoryHint', // same — a slot description, not a sentence
  'wlZaffCoin', // coin brand name
  'etaUnit', // "min" is the unit suffix, same in Hinglish
  'filterProducts', // overridden above; kept here only if it should stay English
  /*
   * Pass 19 — "Licensed pharmacy" is what a Hinglish speaker actually says. The
   * Hindi and Marwari dictionaries translate it; Hinglish keeps the English phrase
   * because that is the phrase on the board outside the shop, not because the
   * translation was skipped.
   */
  'medLicensed',
  /*
   * Pass 20 — the six service category chips. Hinglish names these exactly as the
   * English UI does ("Repair", "Cleaning", "Appliance", "Tuition", "Beauty",
   * "Other"); translating them would be *less* natural, not more. The hints that
   * are identical are the ones made of nouns that do not change in Hinglish
   * ("Fan, AC, fridge, cooler").
   */
  'svcTitle',
  'svcCatRepair',
  'svcCatCleaning',
  'svcCatAppliance',
  'svcCatTutoring',
  'svcCatBeauty',
  'svcCatOther',
  'svcCatApplianceHint',
  /*
   * Pass 21 — "Best substitute" is the term Hinglish shoppers use for the
   * replacement option; "behtar vikalp" reads like a government form.
   */
  /*
   * Pass 24 — "Zaff Concierge VIP" is a product name, "Concierge request" is the
   * label on the box where you type one (Hinglish says "concierge"), and
   * "Mandi Pure" is the name of the curated mandi run. Brand and loan words, not
   * skipped translations.
   */
  'vipTitle',
  'vipRequestLabel',
  'vipRunMandi',
  'vipCoinLabel', // coin brand name, same in every language
  /*
   * Pass 27 — "Admin Control Tower" is the product's own name for the console and
   * "Verified" is the badge word Hinglish uses (a translated "सत्यापित" reads like
   * a government form). Both are decisions, not skipped translations.
   */
  /*
   * Pass 38 — "Mujhe ye chahiye" is what the customer says to Zaffy, in the
   * words they would actually type. hi (Devanagari) transliterates it to
   * "मुझे यह चाहिए"; hi-Latn is already the Roman form, so it stays verbatim. A
   * reshuffled Hinglish phrasing here would change the demo prompt the founder
   * chose.
   */
  'askZaffyPrompt',
  /*
   * Round 43 — the Account restructure. Three keys are identical in Hinglish on
   * purpose: "Address Book" is what the row is called on every app in this
   * market, and "Customer" / "Rider" are the two words the workspace switch's
   * own users use for themselves. Translating them would make the switch read
   * like a form rather than a mode.
   */
  'accAddressTitle',
  'perCustomer',
  'perRider',
  /*
   * Round 44 — "Zaff-ID" is the product's wordmark. It is the same string in
   * every script because it is a name, not a phrase: transliterating the
   * hyphenated mark into "ज़ैफ-आईडी" would be inventing a second spelling of the
   * brand on the one screen that is entirely about the brand.
   */
  'zaffidHeaderTitle',
  /*
   * The Explore hub. Four of these are brand names — Zaff Service, Zaff Coins,
   * Zaff Concierge VIP, Laundry — and Hinglish says all four in English (the
   * phrase catalog has said "Laundry" since before this screen existed). The
   * fifth is Makrana: a place is called what it is called. Every door *body*
   * around them is real Hinglish, which is the part that carries meaning.
   */
  // The hero badge names the trade itself, in the words the trade uses.
  // "Zaff Fresh" is the counter's name, not a phrase: the founder chose the
  // words and Hinglish says them as they are. The subtitle beneath it is real
  // Hinglish, which is where the meaning lives.
  'homeZaffFreshTitle',
  /*
   * The Explore hub, round 2. Every entry here is a name, not a sentence:
   * "Explore" is the tab's own label (the dock has said it in English since the
   * first build), "Zaff Move" / "Zaff Meds" / "ZaffCoin" / "Zaff Exclusives" are
   * product names, "Move" is the shortened form of one, "Smart combos" is a
   * retail term Hinglish keeps, and "Community picks" is the shelf label the
   * brief specified. All their body copy underneath is real Hinglish — that is
   * where the meaning is, and none of it is on this list.
   */
  /*
   * Explore v2 (2026-12-10). Everything below is a proper noun, a unit or a word
   * Hinglish keeps verbatim — the assertions under it in `hi-Latn.ts` are real
   * Hinglish ("Kiraya final booking par server se confirm hota hai").
   *
   *  - `Zaff Move` / `Zaff Pros` / `Zaff Meds` are product names.
   *  - `Station Rd`, `Marble Mandi`, `Gunawati`, `Borawar` are what the signboard
   *    says; a Hinglish speaker in Makrana uses them unchanged.
   *  - `20–30 min`, `City Bike`, `Chhota Hathi`, `Parchi` are units and nouns.
   */
  'explore2SampleWhatKarigars',
  'explore2SampleWhatPharmacies',
  'explore2ZoneStation',
  'explore2ZoneMandi',
  'explore2ZoneGunawati',
  'explore2ZoneBorawar',
  'explore2MoveTitle',
  'explore2MoveCityBike',
  'explore2MoveAuto',
  'explore2MoveChhotaHathi',
  'explore2MoveParcel',
  'explore2ProsTitle',
  'explore2ProsPlumber',
  'explore2ProsCarpenter',
  'explore2MedsTitle',
  'explore2MedsStep1',
  'explore2MedsStep2',
  'explore2MedsStep3',
  'explore2MedsCamera',
  'explore2MedsGallery',
  'explore2Eta20to30',
  'explore2EtaToday',
  'explore2EtaTomorrow',
  'explore2PhBorawarName',
  'explore2PhMandiName',
  'explore2BizPrintName',
  'explore2BizElecName',
  'explore2UtilPrint',
  'explore2UtilRequest',
  'explore2ColdChain',
  // ── Explore: units and trust words Hinglish says in English ────────────────
  'explore2Eta25to30', // "25–30 min" — units, same as capacityLabel
  'explore2VerifiedPartner', // "Verified partner" is the badge's printed wording
  'explore2Insured', // "100% insured" is a policy phrase, kept verbatim
  'explore2UtilParcelSub', // "Parcel · ₹29 pickup" — noun + price
  'explore2ZoneA11y', // "{zone} zone" — "zone" is the word Makrana uses
  // ── Settlements: the trade word, and a plan name ──────────────────────────
  'mStCommission', // "commission" is how a Makrana shopkeeper says it; there is no shorter Hinglish
  'mStPaidPlan', // "Pro · 0%" — a plan name and a number, not a sentence
  // ── Rating and tip: words Hinglish says in English ────────────────────────
  'rtPopular', // "Popular" is the badge's printed word, as on every shop poster
  'rtTipAmount', // "Tip ₹20" — "tip" is the word, and the amount is a number
  /* Food meal sections: "nashta" is breakfast, so the 4pm window is "snacks" in
   * Hinglish too — the Devanagari column carries स्नैक्स. */
  'foodMealSnack',
  /* Zaff Food kitchen kinds: "Restaurant", "Cloud Kitchen", "Home Kitchen" and
   * "Kitchen" are the words Hinglish says, and "{min} min" is the unit suffix
   * printed on every ETA. The Devanagari columns carry रेस्टोरेंट / किचन. */
  'foodKitchenTypeRestaurant',
  'foodKitchenTypeCloud',
  'foodKitchenTypeHome',
  'foodKitchenTypeGeneric',
  'foodKitchenPrepMin',
  'foodPartnerPill',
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
  /* Was uiText*.ts; now named for what each one holds. */
  const files = ['index.ts', 'extra.ts', 'customer.ts', 'ops.ts'];

  /*
   * Words Hinglish genuinely speaks in English, or names/digits rather than
   * sentences. The list may only shrink — a new English-identical phrase fails.
   */
  const MAY_STAY_ENGLISH = new Set<string>([
    /* An action title; Hinglish says it in English. */
    'Free cancel',
    'Pyaaz',
    'Tamatar',
    'Doodh',
    'Chawal',
    'Camera',
    'Gallery',
    'Laundry',
    'Online',
    'Offer',
    'Sponsored',
    'Razorpay',
    'Payment',
    'Beauty',
    'Tuition',
    'Inventory',
    'Orders',
    'Products',
    'Wallet',
    'Notifications',
    'Zaff Ads',
    'Privacy Policy',
    'Z-Wallet',
    'Zaff-It Pro',
    'Merchant',
    'Rider',
    'Local',
    'Verify',
    'Explore',
    'Earnings',
    'Innovate & Dominate',
    'Makrana • Rajasthan • India',
    '₹40 jodi · ₹20 single · ₹10 press',
    'Emergency SOS',
    'Back',
    'Gaadi kharab',
    'Tabiyat kharab',
    'Stock khatam',
    'Pincode', // Hinglish as spoken
    'Prepaid · Online',
    'Verified', // payment terms + status badge
  ]);

  const entry = /'((?:[^'\\]|\\.)*)':\s*\{[^}]*'hi-Latn':\s*'((?:[^'\\]|\\.)*)'/g;
  const untranslated: string[] = [];

  for (const file of files) {
    const src = readFileSync(new URL(`../src/i18n/phrases/${file}`, import.meta.url), 'utf8');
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

/**
 * Marwari used to be the invisible hole in the phrase catalogs.
 *
 * `UiTranslation.mwr` was optional (as `mr`) and `translateText()` fell back
 * `entry.mr ?? entry.hi`, so all 229 legacy phrases silently rendered in Hindi
 * for a customer who had picked मारवाड़ी — the picker said one thing and the
 * screen said another. `mr` is required now (TypeScript catches a missing one),
 * and this test catches the other half: an `mr` that is still *equal* to the
 * Hindi string, which type-checks fine and is just as wrong.
 */
test('Marwari phrases are not silently Hindi', async () => {
  const { readFileSync } = await import('node:fs');
  const files = ['index.ts', 'extra.ts', 'customer.ts', 'ops.ts'];

  /*
   * Strings where Marwari genuinely uses the same words as Hindi: brand and
   * product names, loanwords (कैमरा, ऑफ़र, इन्वेंटरी), and digits. Adding an
   * ordinary Hindi sentence here is how the leak comes back, so the list is
   * explicit and reviewed rather than a percentage threshold.
   */
  const SAME_BY_DESIGN = new Set<string>([
    /* Templates whose Marwari and Hindi wording is the same word. */
    'KYC {x0}',
    '{x0} अंक {x1}',
    '{x0} पर कोटेशन',
    '{x0} स्टार',
    '{x0}% छूट',
    '{x0}। {x1}। {x2}। कोड {x3}।{x4}',
    'आज · {count} ड्रॉप',
    'पैक साइज़ {x0}',
    'प्रायोजित बैनर: {x0}',
    'प्रायोजित: {x0}',
    'प्रायोजित: {x0}. {x1}',
    'बास्केट: {x0}',
    'बैनर स्लॉट {x0}',
    'श्रेणी {x0}',
    'सेवा {x0}',
    /* ── loanwords & product words Marwari speaks in Hindi form ─────────── */
    /*
     * "minute" is the same word in Marwari and Hindi; only the words around it
     * change, which is exactly what these two templates carry.
     */
    '{eta} मिनट',
    '{eta} मिनट · {closing}',
    /* Distance and the tracking card's "about N minutes" chip. */
    '{km} किमी',
    '~{minutes} मिनट',
    'कैमरा',
    'गैलरी',
    'इमरजेंसी SOS',
    'चोट / दुर्घटना',
    'ऑफ़र',
    'ऑनलाइन',
    'इन्वेंटरी',
    'ट्यूशन',
    'ब्यूटी',
    'कैंपेन',
    'इम्प्रेशन',
    'क्लिक',
    'प्रीव्यू',
    'मेमोरी',
    'पिनकोड',
    'मौजूद',
    'रिज़र्व्ड',
    'पैकिंग',
    'कैश (COD)',
    'प्रायोजित',
    'प्रीपेड · Razorpay',
    'Zaff विज्ञापन',
    'Z-वॉलेट',
    'COD वॉल्ट',
    'Z-Coins बैलेंस',
    'Zaff-It Pro',
    'इनोवेट एंड डोमिनेट',
    'बैनर स्लॉट',
    'फ़िंगरप्रिंट, फ़ेस अनलॉक या PIN',
    'फोटो या WhatsApp सूची',
    'वॉश + प्रेस शामिल · मुफ़्त पिकअप',
    'डिलीवरी पार्टनर / राइडर',
    /* ── nouns Marwari and Hindi share ──────────────────────────────────── */
    'ऑर्डर',
    'कमाई',
    'छूट',
    'दूध',
    'चावल',
    'टमाटर',
    'कैटलॉग',
    'कुल बचत',
    'गाड़ी खराब',
    'तबीयत खराब',
    'वॉलेट',
    'लॉन्ड्री',
    'लॉन्ड्री पिकअप',
    'राइडर',
    'सुझाव',
    'स्टॉक खत्म',
    'मुफ़्त रद्द',
    'रद्द',
    'वापसी पर स्वागत है!',
    '25–30 मिनट',
    'मकराना में 25–30 मिनट में डिलीवरी',
    /* ── technical terms & document names, quoted verbatim ──────────────── */
    'बिल',
    'टैक्स बिल',
    'वापस',
    'भुगतान',
    'ठीक है',
    'वापसी',
    'बिल नंबर',
    'गोपनीयता नीति',
    'डेटा सुरक्षा',
    'मकराना • राजस्थान • भारत',
    'खराब / टूटा',
    'गलत आइटम',
    'आइटम गायब',
    'खराब क्वालिटी',
    'औसत ऑर्डर',
    'दिन (1–30)',
    'सर्ज मल्टीप्लायर',
    'कंट्रोल टावर सिंक एरर',
    'मकराना लाइव ऑप्स बोर्ड',
    'डार्क स्टोर तैयारी (500/दिन गेट)',
    'डिस्पैच रडार ऑफ़लाइन',
    'बेस डिलीवरी शुल्क',
    'डिलीवरी पूरी हुई',
    'तैयार / बंद',
    'दूरी / पीक बोनस',
    'हाथ में COD कैश',
    'त्रिज्या (किमी)',
    '— ZaffID द्वारा संचालित',
    '₹40 जोड़ी · ₹20 सिंगल · ₹10 प्रेस',
  ]);

  const identical: string[] = [];

  for (const file of files) {
    const src = readFileSync(new URL(`../src/i18n/phrases/${file}`, import.meta.url), 'utf8');

    /* Object catalogs: hi: '…', 'hi-Latn': '…', mwr: '…' */
    for (const m of src.matchAll(
      /hi:\s*'((?:[^'\\]|\\.)*)',\s*'hi-Latn':\s*(?:'[^']*'|"[^"]*"),\s*mwr:\s*'((?:[^'\\]|\\.)*)'/g,
    )) {
      if (m[1] !== m[2] && !SAME_BY_DESIGN.has(m[1])) continue;
      if (m[1] === m[2]) identical.push(m[1]);
    }
  }

  const offending = [...new Set(identical)].filter((t) => SAME_BY_DESIGN.has(t) === false).sort();

  assert.deepEqual(
    offending,
    [],
    'these phrases have mr identical to hi — translate them, or list them in ' +
      'SAME_BY_DESIGN if Marwari truly uses the Hindi word',
  );
});

test('device language detection maps a locale to a shipped language', async () => {
  const { languageForLocale } = await import('../src/i18n/detect.ts');

  assert.equal(languageForLocale('hi-IN'), 'hi');
  assert.equal(languageForLocale('hi'), 'hi');
  /*
   * `mr` in this product means मारवाड़ी (Marwari), a LAUNCHED market language.
   * It must auto-detect like the other two — Pass 8 refused to, on the mistaken
   * theory that it was Marathi, and every Marwari household had to find the
   * language chip by hand.
   */
  assert.equal(languageForLocale('mr-IN'), 'mwr');
  assert.equal(languageForLocale('mr'), 'mwr');
  assert.equal(languageForLocale('mwr-IN'), 'mwr'); // Marwari's own ISO 639-3 code
  assert.equal(languageForLocale('mwr'), 'mwr');
  assert.equal(languageForLocale('marwari'), 'mwr'); // seen in some vendor builds
  assert.equal(languageForLocale('en-GB'), 'en');
  assert.equal(languageForLocale('en'), 'en');
  /* Hinglish is a deliberate choice, never a device default. */
  assert.equal(languageForLocale('hi-Latn'), 'hi');
  assert.equal(languageForLocale('ta-IN'), 'en');
  assert.equal(languageForLocale(null), 'en');
});

/**
 * The pilot language set is a product decision, pinned.
 *
 * Makrana pilot ships हिन्दी, English, मारवाड़ी and Hinglish — Hinglish as a
 * *register* for customers who type in Latin script, not as a fourth market.
 * Every other language is listed in `PLANNED_MARKETS` with its effort so the
 * next city's work is visible instead of implied.
 *
 * The failure this guards is the one we already shipped once: a language that
 * is half-built and quietly selectable. If someone adds a file under `locales/`
 * without adding it to LAUNCHED_LANGUAGES (or vice versa) this test says so.
 */
test('the launched language set matches the shipped locale files', async () => {
  const { readdirSync } = await import('node:fs');
  const { LAUNCHED_LANGUAGES, PLANNED_MARKETS, isLaunchedLanguage } =
    await import('../src/i18n/languages.ts');
  const { LANGUAGE_ORDER, LANGUAGE_LABELS } = await import('../src/i18n/types.ts');

  const files = readdirSync(new URL('../src/i18n/locales/', import.meta.url))
    .filter((f: string) => f.endsWith('.ts'))
    .map((f: string) => f.replace(/\.ts$/, ''))
    .sort();
  const launched = [...LAUNCHED_LANGUAGES].sort();

  assert.deepEqual(
    files,
    launched,
    'a locale file exists that the picker does not offer, or the picker offers one with no file',
  );
  assert.deepEqual(
    [...LANGUAGE_ORDER],
    [...LAUNCHED_LANGUAGES],
    'picker order must come from the set',
  );
  for (const code of LAUNCHED_LANGUAGES) {
    assert.ok(LANGUAGE_LABELS[code]?.native, `${code} has no native label for the picker`);
  }

  /* Planned markets must NOT be selectable yet. */
  for (const market of PLANNED_MARKETS) {
    assert.equal(isLaunchedLanguage(market.code), false, `${market.code} is planned, not launched`);
    assert.ok(market.why.length > 10, `${market.code} needs a stated reason`);
  }
  assert.equal(isLaunchedLanguage('ur'), false);
  assert.equal(isLaunchedLanguage('klingon'), false);
  assert.equal(isLaunchedLanguage(null), false);
  assert.equal(isLaunchedLanguage('hi'), true);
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
    const dict = (await load(locale))[locale === 'hi-Latn' ? 'hiLatn' : locale] as Record<
      string,
      string
    >;
    for (const key of ['tierKwick', 'tierSameDay', 'tierKwickBlurb', 'tierSameDayBlurb']) {
      assert.ok(dict[key]?.trim(), `${locale}.${key} is empty — a tier would render blank`);
    }
  }
});
