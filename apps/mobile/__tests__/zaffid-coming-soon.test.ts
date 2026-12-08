/**
 * ZaffID ships as an explanation, not a signup.
 *
 * ## Why this needs a test and not just a review
 *
 * Migration 029 shipped **real** ZaffID issuance: `zaff_identities`, a public-ID
 * format with a CHECK constraint, `get_or_create_my_zaffid()`, and a
 * `zaff_connected_apps` catalogue. The screen that used to exist wired all of
 * that up, including a live "Create Your ZaffID" button.
 *
 * The product decision changed: ZaffID is being built as its own product, and
 * this app's job is to explain it, not to issue it. That is a one-line change
 * to get wrong in either direction —
 *
 * (Round 43 note: the account surface for this went from `ZaffIdCard.tsx` to
 * `ZaffIdRow.tsx` when the card was collapsed to a single row. The rules below
 * did not change and were moved with it. The old file is deleted rather than
 * kept as a second, divergent implementation of the same rules.)
 *
 *   - wiring `get_or_create_my_zaffid` back in silently starts creating real
 *     identities for anyone who opens the screen;
 *   - a placeholder `ZAFF-000000` would put a fake ID in front of a customer.
 *
 * Both are invisible in a diff that "improves the copy". So they are pinned
 * here, where a future edit fails a test instead of shipping.
 *
 * ## What is NOT pinned
 *
 * The *reading* RPC. `my_zaffid()` is fine and necessary: some accounts already
 * hold an identity from 029, and showing them "Coming Soon" would be a lie about
 * their own account. The screen is allowed to read; it is not allowed to write.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..');

const screen = readFileSync(join(appDir, 'src/screens/customer/account/ZaffIdScreen.tsx'), 'utf8');
const card = readFileSync(join(appDir, 'src/screens/customer/account/ZaffIdRow.tsx'), 'utf8');
const config = readFileSync(join(appDir, 'src/core/config/zaffId.ts'), 'utf8');

/**
 * Strip the prose. Every one of these files *mentions* the forbidden things in
 * its own explanation of why they are forbidden — which is the documentation
 * working as intended, and exactly what a naive grep would trip over.
 */
const code = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '') // block comments
    .replace(/^\s*\/\/.*$/gm, '') // line comments
    .replace(/\/\/.*$/gm, '');

test('the ZaffID screen never issues an identity', () => {
  const src = code(screen);
  assert.doesNotMatch(
    src,
    /get_or_create_my_zaffid/,
    'ZaffIdScreen must not call get_or_create_my_zaffid — that RPC creates a real, ' +
      'permanent identity. ZaffID is its own product now; this screen explains it.',
  );
  assert.doesNotMatch(
    src,
    /set_my_zaffid_status/,
    'ZaffIdScreen must not mutate identity status. It is a read-only explanation.',
  );
  assert.doesNotMatch(
    src,
    /\.insert\(|\.upsert\(|\.update\(|\.delete\(/,
    'ZaffIdScreen must not write to the database at all.',
  );
});

test('it still READS an identity that already exists', () => {
  /*
   * The other half of the honesty requirement. Migration 029 issued real IDs;
   * an account holding one must see it, not "Coming Soon". If someone "tidies"
   * the read away to keep the Coming Soon story simple, this fails.
   */
  assert.match(
    code(screen),
    /rpc\('my_zaffid'\)/,
    'ZaffIdScreen must read my_zaffid() so an account that already holds an ID sees it',
  );
});

test('no fake or placeholder ZaffID anywhere', () => {
  for (const [name, src] of [
    ['ZaffIdScreen', screen],
    ['ZaffIdRow', card],
  ] as const) {
    assert.doesNotMatch(
      code(src),
      /["'`]ZAFF-[A-Z0-9]{4,}/,
      `${name} contains a hard-coded ZaffID-shaped literal. IDs come from the database ` +
        `or not at all — a placeholder is indistinguishable from a real one to a customer.`,
    );
  }
});

test('no claim, create or sign-in-with-ZaffID affordance', () => {
  for (const [name, src] of [
    ['ZaffIdScreen', screen],
    ['ZaffIdRow', card],
  ] as const) {
    const src_ = code(src);
    assert.doesNotMatch(
      src_,
      /['"`](Claim|Create|Get)\s+(your\s+)?ZaffID/i,
      `${name} offers a claim/create button. There is nothing to claim yet, and a ` +
        `control that cannot work is worse than none.`,
    );
    assert.doesNotMatch(
      src_,
      /signInWithZaffId|signInWithIdToken\(\s*\{\s*provider:\s*['"]zaffid/i,
      `${name} starts a ZaffID sign-in. SSO does not exist; the seam is documented, not wired.`,
    );
  }
});

test('the product state is one constant, defaulting to coming_soon', () => {
  assert.match(
    code(config),
    /export const ZAFFID_STATUS: ZaffIdStatus = 'coming_soon'/,
    'ZAFFID_STATUS must default to coming_soon. Flipping it to live is a product ' +
      'decision that must be made deliberately, in this file, with the product shipped.',
  );
});

test('no product is badged as connected to ZaffID', () => {
  /*
   * ── WHY THIS IS STRICTER THAN IT LOOKS ──────────────────────────────────
   * Migration 029 seeds `zaff_ads` as 'connected' with the comment "advertiser
   * identity rides ZaffID". That comment is false: `028_w4c_zaff_ads.sql` and
   * `030_zaff_ads_phase1.sql` never mention `zaff_identities` — Zaff Ads
   * resolves its advertiser from `auth.uid()`.
   *
   * A previous version of this very test asserted "Zaff-It and Zaff Ads may be
   * live", because it was written by reading 029's comment rather than the code
   * that would have had to back it. The badge shipped. This test exists so that
   * mistake cannot recur: a `live` badge requires an integration, and there are
   * zero of those today.
   *
   * When ZaffID authentication is real, this test should be updated *together
   * with* the code that makes the claim true — not before it.
   */
  const live = [...code(config).matchAll(/name:\s*'([^']+)'[^}]*state:\s*'live'/g)].map(
    (m) => m[1],
  );
  assert.deepEqual(
    live,
    [],
    `no Zaff product authenticates against ZaffID yet, so no row may be 'live'; found: ${live.join(', ')}`,
  );
});

test('existing auth and role logic are untouched by the ZaffID surface', () => {
  for (const [name, src] of [
    ['ZaffIdScreen', screen],
    ['ZaffIdRow', card],
  ] as const) {
    const src_ = code(src);
    assert.doesNotMatch(
      src_,
      /signInWithOtp|signOut\(|get_or_create_my_zaffid|setRoles\(|setActivePersona\(/,
      `${name} must not touch authentication or persona state. ZaffID is a future ` +
        `identity system; today it changes nothing about how anyone signs in.`,
    );
  }
});
