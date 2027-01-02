/**
 * The canned FAQ answers must match the numbers the database actually charges.
 *
 * This is the whole reason the answers are written down instead of generated:
 * a model can say "delivery ₹199" and nobody notices until a customer argues at
 * the counter. So this test does not re-state the numbers — it **reads the
 * migration SQL** and fails if the FAQ text and the schema disagree.
 *
 * If a fee changes, the migration changes and this test tells you which sentence
 * to update. A number in prose that no test reads is a number that will rot.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';

const SQL = new URL('../../../infrastructure/database/', import.meta.url);
const read = (name: string) => readFileSync(new URL(name, SQL), 'utf8');

const load = async () => import('../../../supabase/functions/_shared/faq.ts');

/** ₹ from paise, the way the answer text writes it. */
const rupees = (paise: number) => `₹${paise / 100}`;

test('the delivery fee and free threshold in the answers match 209', async () => {
  const { FAQ_ENTRIES } = await load();
  const sql = read('209_delivery_tiers_launch15.sql');

  /*
   * 209 sets the uniform three-tier rule in one UPDATE. The test reads the
   * numbers from that statement rather than restating them — a fee change
   * lands here as a failing sentence, not a customer argument at the counter.
   * (The old anchor, the 004 MKN-CENTRAL seed row, prices the world that
   * 209 retired: ₹20 / ₹199.)
   */
  const upd = /UPDATE public\.service_zones[\s\S]*?;/.exec(sql)?.[0] ?? '';
  const base = Number(/base_delivery_fee_paise\s*=\s*(\d+)/.exec(upd)?.[1]);
  const mid = Number(/mid_delivery_fee_paise\s*=\s*(\d+)/.exec(upd)?.[1]);
  const free2 = Number(/free_delivery_threshold2_paise\s*=\s*(\d+)/.exec(upd)?.[1]);
  assert.ok(
    Number.isFinite(base) && Number.isFinite(mid) && Number.isFinite(free2),
    `could not read zone fees from 209 (got ${base}/${mid}/${free2})`,
  );

  const fee = FAQ_ENTRIES.find((e) => e.id === 'delivery_fee')!;
  const free = FAQ_ENTRIES.find((e) => e.id === 'free_delivery')!;

  for (const lang of ['en', 'hi', 'mwr', 'hi-Latn'] as const) {
    /* The fee sentence must name all three steps: ₹30, ₹15, and the ₹299
       free line — dropping any tier is how a customer gets quoted wrong. */
    assert.ok(
      fee.answers[lang].includes(rupees(base)),
      `${lang} delivery_fee must say ${rupees(base)}`,
    );
    assert.ok(
      fee.answers[lang].includes(rupees(mid)),
      `${lang} delivery_fee must say ${rupees(mid)}`,
    );
    assert.ok(
      fee.answers[lang].includes(rupees(free2)),
      `${lang} delivery_fee must say ${rupees(free2)}`,
    );
    assert.ok(
      free.answers[lang].includes(rupees(free2)),
      `${lang} free_delivery must say ${rupees(free2)}`,
    );
  }
});

test('the medicine day/night prices in the answers match the migration', async () => {
  const { FAQ_ENTRIES } = await load();
  const sql = read('069_medicine_delivery.sql');

  const day = Number(/day_delivery_paise\s+integer\s+not null\s+default\s+(\d+)/.exec(sql)?.[1]);
  const night = Number(
    /night_delivery_paise\s+integer\s+not null\s+default\s+(\d+)/.exec(sql)?.[1],
  );
  assert.ok(
    Number.isFinite(day) && Number.isFinite(night),
    'could not read medicine prices from 069',
  );

  const med = FAQ_ENTRIES.find((e) => e.id === 'medicine')!;
  for (const lang of ['en', 'hi', 'mwr', 'hi-Latn'] as const) {
    assert.ok(
      med.answers[lang].includes(rupees(day)),
      `${lang} medicine must say ${rupees(day)} by day`,
    );
    assert.ok(
      med.answers[lang].includes(rupees(night)),
      `${lang} medicine must say ${rupees(night)} at night`,
    );
  }
});

test('every FAQ entry is complete in all four shipped languages', async () => {
  const { FAQ_ENTRIES } = await load();
  const langs = ['en', 'hi', 'mwr', 'hi-Latn'] as const;

  for (const entry of FAQ_ENTRIES) {
    assert.ok(entry.id.length > 0);
    assert.ok(entry.patterns.length > 0, `${entry.id} must be reachable`);
    assert.ok(
      entry.patterns.every((p) => p === p.toLowerCase()),
      `${entry.id}: patterns are matched lowercased`,
    );
    for (const lang of langs) {
      const text = entry.answers[lang];
      assert.ok(typeof text === 'string' && text.trim().length > 0, `${entry.id} missing ${lang}`);
      assert.ok(text.length < 400, `${entry.id}/${lang} is too long to be a canned answer`);
    }
    /* Marwari must not be a copy of Hindi — the Pass 8 bug, in one line. */
    assert.notEqual(entry.answers.mwr, entry.answers.hi, `${entry.id}: mwr is identical to hi`);
  }
});

test('a customer question matches the intended entry', async () => {
  const { matchFaq } = await load();

  const cases: [string, string][] = [
    ['delivery charge kitna hai', 'delivery_fee'],
    ['delivery ka charge?', 'delivery_fee'],
    ['डिलीवरी चार्ज कितना है', 'delivery_fee'],
    ['delivery free kab hoti hai', 'free_delivery'],
    ['kya Muft delivery milti hai', 'free_delivery'],
    ['cod hai kya', 'cod'],
    ['cash on delivery available hai?', 'cod'],
    ['कैश ऑन डिलीवरी है क्या', 'cod'],
    ['dawai kitne me aayegi', 'medicine'],
    ['दवाई डिलीवरी चार्ज', 'medicine'],
    ['upi se payment kar sakte hain', 'payment_methods'],
    ['online payment hai kya', 'payment_methods'],
    ['kahan tak delivery karte ho', 'service_area'],
    ['मकराना में डिलीवरी है क्या', 'service_area'],
    ['delivery ka kharcha kitna hai', 'delivery_fee'],
  ];

  for (const [question, expected] of cases) {
    const hit = matchFaq(question, 'hi-Latn');
    assert.ok(hit, `"${question}" matched nothing`);
    assert.equal(hit!.entry.id, expected, `"${question}" matched ${hit!.entry.id}`);
  }
});

test('free delivery beats the generic delivery-fee answer', async () => {
  const { matchFaq } = await load();
  /* Both patterns are present; the specific one must win, or the customer hears
   * "₹20" when asking whether it is free. */
  const hit = matchFaq('delivery free hai ya charge lagta hai', 'hi');
  assert.equal(hit?.entry.id, 'free_delivery');
});

test('personal questions are recognised and never answered from the cache', async () => {
  const { matchFaq, needsLiveData } = await load();
  for (const q of [
    'mera order kahan hai',
    'order status batao',
    'मेरा ऑर्डर कहाँ है',
    'cancel karna hai',
  ]) {
    assert.equal(needsLiveData(q), true, `"${q}" needs real data`);
  }
  /* And a needs_data entry must never serve a canned line as if it were the
   * answer — the assistant would claim to be checking when it is not. */
  assert.equal(matchFaq('mera order kahan hai', 'hi'), null);
  assert.equal(matchFaq('return karna hai', 'hi'), null);
});

test('unrelated chat is not hijacked by a canned answer', async () => {
  const { matchFaq } = await load();
  for (const q of ['hi', 'kaise ho', 'kya kar rahe ho', 'namaste', 'mujhe aata chahiye']) {
    assert.equal(matchFaq(q, 'hi'), null, `"${q}" must go to the model`);
  }
});

test('short patterns match whole words only', async () => {
  const { matchFaq } = await load();
  /* "code" contains "cod" and "कैशलेस" contains "कैश" — neither is a COD question. */
  assert.equal(matchFaq('promo code chahiye', 'hi'), null);
  assert.equal(matchFaq('कैशलेस पेमेंट है क्या', 'hi')?.entry.id, 'payment_methods');
});

test('a static FAQ answer works on later turns, but a bare reply does not', async () => {
  const { mayAnswerMidChat } = await load();
  for (const q of [
    'delivery charge?',
    'delivery charge kitna hai',
    'upi se payment',
    'cod hai kya',
  ]) {
    assert.equal(mayAnswerMidChat(q), true, `"${q}" is a question`);
  }
  for (const q of ['cod', 'haan', 'ok', 'delivery free', '']) {
    assert.equal(mayAnswerMidChat(q), false, `"${q}" may be an answer to the assistant`);
  }
});

test('personal and live-data topics skip the cache and go to a tool', async () => {
  const { needsLiveData, matchFaq } = await load();
  for (const q of [
    'mera wallet kitna hai',
    'coupon kaunsa chalu hai',
    'kitni der me aayega',
    'minimum order kitna hai',
  ]) {
    assert.equal(needsLiveData(q), true, `"${q}" needs real data`);
    assert.equal(matchFaq(q, 'hi'), null, `"${q}" must not be canned`);
  }
});

test('the answer comes back in the asked-for language', async () => {
  const { matchFaq } = await load();
  assert.match(matchFaq('delivery charge', 'en')!.answer, /Delivery is/);
  assert.match(matchFaq('delivery charge', 'hi')!.answer, /डिलीवरी/);
  assert.match(matchFaq('delivery charge', 'mwr')!.answer, /डिलीवरी/);
  /* Hinglish is Latin script — it must never come back in Devanagari. */
  assert.match(matchFaq('delivery charge', 'hi-Latn')!.answer, /^₹199 se kam/);
  /* Unknown language falls back to English rather than returning undefined. */
  assert.match(matchFaq('delivery charge', 'ta' as never)!.answer, /Delivery is/);
});

/**
 * The ReUse answer must not promise money the app never holds.
 *
 * The deal strip's status is called `held` and there is no ReUse payment path in
 * any edge function, so "we keep your money safe" would be a lie in a sentence
 * the customer reads first. This test pins the truth in all four languages; if
 * escrow is ever built, the copy changes here at the same time.
 */
test('the ReUse payment answer says the app takes no money', async () => {
  const { FAQ_ENTRIES } = await load();
  const entry = FAQ_ENTRIES.find((e) => e.id === 'reuse_payment')!;
  assert.ok(entry, 'reuse_payment entry must exist');
  for (const lang of ['en', 'hi', 'mwr', 'hi-Latn'] as const) {
    const text = entry.answers[lang];
    assert.ok(
      /no money|पैसा नहीं|पैसो कोनी|paisa nahi/i.test(text),
      `reuse_payment/${lang} must say the app takes no money`,
    );
  }
});

test('Phase 1 master FAQ entries match the shipped app, not the plan', async () => {
  const { FAQ_ENTRIES } = await load();
  const byId = (id: string) => FAQ_ENTRIES.find((e) => e.id === id);

  for (const id of [
    'about_zaffit',
    'local_shops',
    'zaff_fresh',
    'local_services',
    'price_fixed',
    'competitor_compare',
    'product_missing',
    'privacy',
    'memory',
  ]) {
    assert.ok(byId(id), `${id} entry must exist`);
  }

  const about = byId('about_zaffit')!;
  for (const lang of ['en', 'hi', 'mwr', 'hi-Latn'] as const) {
    assert.match(about.answers[lang], /ZaffmIND Technologies/);
    assert.match(about.answers[lang], /Makrana|मकराना/);
  }

  /* The master FAQ says Borawar; only Makrana is live in the shipping zone. */
  assert.doesNotMatch(about.answers.en, /Borawar/);
  /* Request-It creates a support ticket, not a broadcast to shops. */
  assert.match(byId('product_missing')!.answers.en, /Request-It/);
  assert.match(byId('product_missing')!.answers.en, /team gets your request/i);
  /* Services has a job-post + quotes flow; no provider count is promised. */
  assert.match(byId('local_services')!.answers.en, /Services/);
  assert.match(byId('local_services')!.answers.en, /quotes/i);
  /* Privacy Policy and account deletion both exist in AccountComplianceScreen. */
  assert.match(byId('privacy')!.answers.en, /Privacy Policy/);
  assert.match(byId('privacy')!.answers.en, /Profile/);
  /* Memory waits for approval, can be deleted, and starts off. */
  assert.match(byId('memory')!.answers.en, /approval/i);
  assert.match(byId('memory')!.answers.en, /delete/i);
  assert.match(byId('memory')!.answers.en, /switch starts off/i);
  /* No competitor is called better or worse. */
  assert.doesNotMatch(byId('competitor_compare')!.answers.en, /\bbetter than\b/i);
});

test('Phase 1 aliases and language variations reach the intended entry', async () => {
  const { matchFaq, matchLiveTopic } = await load();
  const statics: [string, string][] = [
    ['what is zaff-it', 'about_zaffit'],
    ['zaff-it kya hai', 'about_zaffit'],
    ['ज़ाफ-इट क्या है', 'about_zaffit'],
    ['what is zaffit', 'about_zaffit'],
    ['will zaff-it replace local shops', 'local_shops'],
    ['dukaan band ho jayegi kya', 'local_shops'],
    ['what is zaff fresh', 'zaff_fresh'],
    ['zaff fresh kya hai', 'zaff_fresh'],
    ['plumber chahiye', 'local_services'],
    ['book local services kaise kare', 'local_services'],
    ['are prices fixed', 'price_fixed'],
    ['daam fixed hote hain kya', 'price_fixed'],
    ['zaff-it vs blinkit', 'competitor_compare'],
    ['difference between zaff-it and zepto', 'competitor_compare'],
    ['product nahi mila to kya kare', 'product_missing'],
    ['can i request a product', 'product_missing'],
    ['mera data safe hai kya', 'privacy'],
    ['privacy policy kahan hai', 'privacy'],
    ['do you remember my preferences', 'memory'],
    ['tumhari memory me kya hai', 'memory'],
    ['prescription chahiye dawai ke liye', 'medicine'],
    ['human se baat karni hai', 'contact_support'],
    ['feedback dena hai', 'contact_support'],
  ];
  for (const [question, expected] of statics) {
    const hit = matchFaq(question, 'hi-Latn');
    assert.ok(hit, `"${question}" matched nothing`);
    assert.equal(hit!.entry.id, expected, `"${question}" matched ${hit!.entry.id}`);
  }

  /* needs_data additions reach the tool topic, never a canned sentence. */
  const live: [string, string][] = [
    ['order late ho gaya', 'order_tracking'],
    ['galat saman aaya', 'returns'],
  ];
  for (const [question, expected] of live) {
    assert.equal(matchLiveTopic(question), expected, `"${question}" live topic`);
  }
  assert.equal(matchFaq('order late ho gaya', 'hi'), null);
  assert.equal(matchFaq('galat saman aaya', 'hi'), null);
});

test('Phase 1 new answers follow the requested language', async () => {
  const { matchFaq } = await load();
  assert.match(matchFaq('zaff-it kya hai', 'en')!.answer, /^Zaff-It is/);
  assert.match(matchFaq('zaff-it kya hai', 'hi')!.answer, /ZaffmIND/);
  assert.match(matchFaq('zaff-it kya hai', 'mwr')!.answer, /ZaffmIND/);
  assert.match(matchFaq('zaff-it kya hai', 'hi-Latn')!.answer, /^Zaff-It, ZaffmIND/);
  assert.notEqual(
    matchFaq('zaff-it kya hai', 'hi')!.answer,
    matchFaq('zaff-it kya hai', 'mwr')!.answer,
  );
  assert.match(matchFaq('mera data safe hai kya', 'en')!.answer, /Privacy Policy/);
  assert.match(matchFaq('mera data safe hai kya', 'hi')!.answer, /Privacy Policy/);
  assert.match(matchFaq('mera data safe hai kya', 'hi-Latn')!.answer, /Privacy Policy/);
});
