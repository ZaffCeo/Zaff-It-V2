/**
 * The social layer must never ship a dead link.
 *
 * ## Why this is a test and not a convention
 *
 * `core/config/social.ts` is designed to be filled in later — that is the whole
 * point of building the places before the accounts exist. The danger in that
 * design is a half-filled file: one real Instagram URL next to five
 * `url: null`s that someone rendered anyway "so it looks finished".
 *
 * A disabled icon is bad. An icon that opens `null` is worse. An icon that opens
 * a 404 is worse still, because the customer concludes the app is broken rather
 * than the account being unannounced.
 *
 * So the rule is enforced: **null means not rendered**, and the components that
 * consume the config must actually honour it.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..');

const social = readFileSync(join(appDir, 'src/core/config/social.ts'), 'utf8');
const followRow = readFileSync(join(appDir, 'src/components/SocialFollowRow.tsx'), 'utf8');
const brandFooter = readFileSync(join(appDir, 'src/components/BrandFooter.tsx'), 'utf8');

/** Strip prose so the files' own explanations don't trip the checks. */
const code = (src: string): string =>
  src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/\/\/.*$/gm, '');

test('every configured channel points at a real https URL', () => {
  /*
   * Nothing may be `http:` (mixed content on the web build), a bare handle
   * (`@zaffit` as a URL opens a search), or a placeholder domain. A channel is
   * either absent or complete.
   */
  const urls = [...code(social).matchAll(/url:\s*'([^']*)'/g)].map((m) => m[1]);
  for (const url of urls) {
    assert.match(
      url,
      /^https:\/\/[a-z0-9.-]+\.[a-z]{2,}(\/.*)?$/i,
      `social channel URL "${url}" is not a real https URL. Use null until the account exists.`,
    );
  }
});

test('a null channel is never rendered — the components filter first', () => {
  /*
   * `liveSocialChannels()` is the only sanctioned way to read the list. If a
   * component starts mapping `SOCIAL_CHANNELS` directly, the nulls come with it.
   */
  for (const [name, src] of [
    ['SocialFollowRow', followRow],
    ['BrandFooter', brandFooter],
  ] as const) {
    assert.doesNotMatch(
      code(src),
      /SOCIAL_CHANNELS\.map|SOCIAL_CHANNELS\.filter/,
      `${name} reads SOCIAL_CHANNELS directly. Use liveSocialChannels() so null ` +
        `entries cannot reach the screen.`,
    );
  }
  assert.match(
    code(followRow),
    /liveSocialChannels\(\)/,
    'SocialFollowRow must filter through liveSocialChannels()',
  );
});

test('the row renders nothing at all when no channel is live', () => {
  /*
   * Not a placeholder, not a disabled state — `null`. This is the difference
   * between a feature that is not ready and an app that looks unfinished.
   */
  assert.match(
    code(followRow),
    /if\s*\(\s*channels\.length\s*===\s*0\s*\)\s*return\s+null/,
    'SocialFollowRow must return null when there are no live channels',
  );
});

test('share never fires without a real store listing', () => {
  /*
   * `Share.share()` with a message that links nowhere sends a friend to a dead
   * end, and the customer who sent it has no idea. The guard is the URL itself.
   */
  assert.match(
    code(brandFooter),
    /APP_SHARE_URL\s*!==\s*null/,
    'BrandFooter must guard the share button on APP_SHARE_URL being set',
  );
});

test('every social icon meets the 44x44 touch minimum', () => {
  /*
   * The pixel audit found 24 tap targets under 44×44 on the home screen. This
   * component is new code and is not allowed to add a 25th — a social icon is
   * small by nature, so the hit area has to be explicit rather than implied.
   */
  assert.match(
    code(followRow),
    /width:\s*44[\s\S]{0,60}height:\s*44/,
    'SocialFollowRow footer icons must be 44×44',
  );
});

test('no social block asks for a follow before the customer has ordered', () => {
  /*
   * Guardrail against the obvious growth-hack: a modal or banner on first open.
   * "Follow us to unlock" has no mechanism behind it in this codebase, so it
   * would be a promise the product cannot keep — the same category of lie as a
   * fake ZaffID.
   */
  const c = code(social);
  assert.doesNotMatch(
    c,
    /follow.{0,20}(to\s+)?(unlock|get\s+\d+|for\s+₹|discount)/i,
    'social config promises something in exchange for a follow; nothing implements that',
  );
});
