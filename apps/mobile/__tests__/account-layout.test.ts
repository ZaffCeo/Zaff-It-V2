/**
 * The Account tab's shape — what is on it, in what order, and what is not.
 *
 * ── WHY A LAYOUT TEST ───────────────────────────────────────────────────────
 * Every property below was a real defect that a screenshot would not show and a
 * typechecker cannot see:
 *
 *   1. A guest was asked to sign in THREE times above the fold — a black
 *      "Sign in or create account" banner, then a card whose name slot said
 *      "Sign in", then a "COMING SOON" chip. The screen's first job for a guest
 *      is one door, not three.
 *   2. Address Book lived in "Account & security", next to passkeys, as though a
 *      delivery address were a credential. It belongs with orders.
 *   3. Medicine / Laundry / Home Services were a storefront strip three
 *      quarters down the profile. They are on Home already, at full width.
 *   4. ZaffID was a full card explaining a product that cannot be claimed, in
 *      the top third of the screen, on every visit.
 *   5. A plain customer saw a green "CUSTOMER · CURRENTLY ACTIVE" card telling
 *      them what the tab title already said.
 *
 * Each is cheap to reintroduce accidentally and expensive to notice. So they are
 * pinned here, in reading order, as facts about the source.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..');
const read = (p: string) => readFileSync(join(appDir, p), 'utf8');

/** Strips comments so a comment describing a rule cannot satisfy it. */
const code = (src: string): string =>
  src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/[^\n]*/g, '$1');

const screen = code(read('src/screens/customer/account/AccountComplianceScreen.tsx'));
const hero = code(read('src/screens/customer/account/IdentityHero.tsx'));
const partner = code(read('src/screens/customer/account/PartnerSection.tsx'));

/** Index of the first occurrence, asserting it exists. */
const at = (haystack: string, needle: string, what: string): number => {
  const i = haystack.indexOf(needle);
  assert.notEqual(i, -1, `${what} is missing (looked for ${needle})`);
  return i;
};

test('1 — a guest sees ONE sign-in, and it is the hero', () => {
  /*
   * The old screen rendered the guest CTA banner and the identity card
   * unconditionally, so both appeared. Now the hero owns both states and the
   * screen renders exactly one `<IdentityHero`.
   */
  const heroes = [...screen.matchAll(/<IdentityHero\b/g)];
  assert.equal(heroes.length, 1, `expected exactly one IdentityHero, found ${heroes.length}`);

  /* The old duplicate affordances must not come back as separate blocks. */
  assert.doesNotMatch(
    screen,
    /styles\.guestCta\b/,
    'the separate black sign-in banner is back — it duplicates the hero',
  );
  assert.doesNotMatch(
    screen,
    /navigate\('LoginOtp'\)[\s\S]{0,80}guestSignInTitle/,
    'a second guest sign-in block reappeared',
  );
});

test('2 — the hero renders the guest pitch and the identity, never both', () => {
  /* Both trees exist in the file; the branch is what makes that safe. */
  assert.match(
    hero,
    /if \(isGuest\) \{[\s\S]{0,900}t\.guestSignInTitle/,
    'guest branch must lead with the pitch',
  );
  assert.match(
    hero,
    /if \(isGuest\) \{[\s\S]*?return \([\s\S]*?\);\s*\}[\s\S]{0,120}const masked = maskPhone/,
    'the signed-in branch must come after an early return, not as a sibling',
  );
});

test('3 — the phone number is masked, and shown once', () => {
  const mask = hero.slice(at(hero, 'export const maskPhone', 'maskPhone'));
  assert.match(mask.slice(0, 600), /'•'\.repeat/, 'maskPhone must actually mask the middle digits');
  assert.match(
    mask.slice(0, 900),
    /slice\(-4\)/,
    'the last four digits stay visible — they are how you recognise your own number',
  );

  /* The header used to print the raw number under the title, so the profile
   * showed it twice and one of those times unmasked. */
  assert.doesNotMatch(
    screen,
    /profile\.phone \?\? phone \?\?/,
    'the raw phone number is printed in the screen header again',
  );
});

test('4 — Address Book sits with orders, not with security', () => {
  const ordersCard = at(screen, 't.accGroupOrders', 'the orders group');
  const addressInOrders = at(screen, "navigation.navigate('AddressBook')", 'the Address Book row');
  const securityCard = at(screen, 't.accGroupAccount', 'the account & security group');

  assert.ok(
    addressInOrders > ordersCard && addressInOrders < securityCard,
    'Address Book must be rendered between the orders group and the security group',
  );
});

test('5 — the services strip is not on the profile', () => {
  /* Home renders all three; a second catalogue with worse navigation is not a
   * feature. The routes still exist and are still reachable from Home. */
  for (const forbidden of ["navigate('Medicine')", "navigate('Laundry')", "navigate('Services')"]) {
    assert.equal(screen.includes(forbidden), false, `${forbidden} is back on the Account tab`);
  }
  assert.doesNotMatch(screen, /ComingSoonCard/, 'the services strip markup is back');
});

test('6 — ZaffID is a row, not a card', () => {
  assert.match(screen, /<ZaffIdRow\b/, 'ZaffID must render through ZaffIdRow');
  assert.equal(screen.includes('ZaffIdCard'), false, 'the full ZaffID card is back on the screen');
  assert.equal(
    existsSync(join(appDir, 'src/screens/customer/account/ZaffIdCard.tsx')),
    false,
    'ZaffIdCard was deleted in round 43 — a second ZaffID implementation would drift',
  );
});

test('7 — VIP Concierge is inside Pro, so Pro must link to it', () => {
  /*
   * The row left the orders card. `VipConcierge` is still a registered route,
   * so it needs an entry point or the screen becomes unreachable dead code.
   */
  assert.equal(
    screen.includes("navigate('VipConcierge')"),
    false,
    'VIP Concierge is back in the Account list — it is a Pro benefit, not an order feature',
  );
  const pro = code(read('src/screens/customer/account/ProScreen.tsx'));
  assert.match(
    pro,
    /navigate\('VipConcierge'\)/,
    'ProScreen must link to VipConcierge, or the route has no entry point',
  );
});

test('8 — one role gets the pitch, several get the switch, never both', () => {
  assert.match(
    partner,
    /if \(!multiRole\) \{[\s\S]{0,700}return \(/,
    'single-role must return the pitch early',
  );
  const singleRole = partner.slice(0, partner.indexOf('if (!multiRole)'));
  assert.equal(
    singleRole.includes('accSwitchWorkspace'),
    false,
    'the switch is rendered before the multi-role check',
  );

  /* The green "you are a customer" confirmation card is gone for everyone. */
  assert.equal(
    screen.includes('PersonaWorkspace'),
    false,
    'PersonaWorkspace is deleted; a state-confirmation card must not return',
  );
  assert.equal(
    partner.includes('personaCard'),
    false,
    'the persona card markup came back inside the partner section',
  );
});

test('9 — the reading order is hero, tiles, orders, security, preferences, partner, legal', () => {
  /* Anchors in the order the founder specified. This is the one assertion that
   * catches a reordering that leaves every individual piece correct. */
  const order = [
    ['hero', '<IdentityHero'],
    ['quick tiles', 'styles.statsRow'],
    ['orders group', 't.accGroupOrders'],
    ['security group', 't.accGroupAccount'],
    ['preferences', 't.languageTitle'],
    ['partner', '<PartnerSection'],
    ['legal', 't.accGroupLegal'],
  ] as const;
  let prev = -1;
  for (const [name, needle] of order) {
    const i = at(screen, needle, `the ${name} section`);
    assert.ok(i > prev, `${name} is out of order — it should come after the previous section`);
    prev = i;
  }
});

test('10 — the legal row is named in English when the app is in English', () => {
  /*
   * "Data Safety aur Privacy" is Hinglish. The English dictionary said that, so
   * an English-mode customer read two languages in one row title. The Hinglish
   * phrasing stays where it belongs — the hi-Latn dictionary.
   */
  const legal = read('src/i18n/legalCopy.ts');
  const enBlock = legal.slice(0, legal.indexOf("'hi'"));
  const m = enBlock.match(/legalDataSafetyTitle:\s*'([^']*)'/);
  assert.ok(m, 'the English legal title is missing');
  assert.doesNotMatch(m![1], /\baur\b/i, `the English dictionary still holds Hinglish: "${m![1]}"`);
});

test('11 — a guest tile shows an action, never a dash', () => {
  /*
   * Three tiles reading "— — —" is not an empty state, it is what a rendering
   * failure looks like. A guest's tiles name the thing they can do:
   * Activate / Invite / Join.
   */
  const tiles = screen.slice(at(screen, 'styles.statsRow', 'the quick-action row'));
  assert.equal(
    tiles.slice(0, 1200).includes("value={isGuest ? '\u2014'"),
    false,
    'a guest tile renders an em dash again',
  );
  for (const key of ['t.accActionActivate', 't.accActionInvite', 't.accProJoin']) {
    assert.ok(tiles.slice(0, 1200).includes(key), `the guest tile value ${key} is missing`);
  }
});
