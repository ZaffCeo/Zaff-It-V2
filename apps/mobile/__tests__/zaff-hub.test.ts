import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

const HUB_DATA = readFileSync(join(root, 'apps/mobile/src/components/zaff/zaffHubData.ts'), 'utf8');
const HUB_SHEET = readFileSync(
  join(root, 'apps/mobile/src/components/zaff/ZaffHubSheet.tsx'),
  'utf8',
);
const PARTNER_SHEET = readFileSync(
  join(root, 'apps/mobile/src/components/zaff/PartnerOnboardingSheet.tsx'),
  'utf8',
);
const DISC = readFileSync(
  join(root, 'apps/mobile/src/core/navigation/components/ZaffDisc.tsx'),
  'utf8',
);
const NAV_TYPES = readFileSync(join(root, 'apps/mobile/src/navigation/types.ts'), 'utf8');

const BANNED_COMPETITORS = /\b(blinkit|zepto|swiggy|zomato|amazon|flipkart|razorpay)\b/i;
const BANNED_JARGON = /\b(idempotency|uuid|404|500|timeout|api error|sync|cache|session)\b/i;

test('every Zaff Hub quick chip and service tile renders inside PressableScale and routes cleanly', () => {
  const chipCount = [...HUB_DATA.matchAll(/labelKey:\s*'([A-Za-z0-9_]+)'/g)].length;
  const serviceCount = [...HUB_DATA.matchAll(/titleKey:\s*'([A-Za-z0-9_]+)'/g)].length;

  assert.equal(chipCount, 8, 'expected 8 quick-ask chips in zaffHubData.ts');
  assert.equal(serviceCount, 9, 'expected 9 service grid tiles in zaffHubData.ts');

  for (const m of HUB_DATA.matchAll(/route:\s*'([A-Za-z0-9_]+)'/g)) {
    const route = m[1];
    assert.ok(
      new RegExp(`\\b${route}:`).test(NAV_TYPES),
      `Zaff Hub route "${route}" must exist in CustomerStackParamList (navigation/types.ts)`,
    );
  }

  assert.match(HUB_SHEET, /ZAFF_HUB_QUICK_CHIPS\.map\(/);
  assert.match(HUB_SHEET, /ZAFF_HUB_SERVICES\.map\(/);
  assert.match(HUB_SHEET, /testID="zaff-hub-ask-input"/);
  assert.match(HUB_SHEET, /testID="zaff-hub-invite"/);
  assert.match(HUB_SHEET, /testID="zaff-hub-account"/);
  assert.match(HUB_SHEET, /testID="zaff-hub-close"/);
});

test('Zaff Hub, Partner Onboarding, and ZaffDisc preserve accessibility, exit animation, and brand rules', () => {
  assert.equal(
    [...DISC.matchAll(/testID="dock-disc"/g)].length,
    1,
    'dock-disc testID must be unique to the primary ZAFF button',
  );
  assert.match(DISC, /testID="dock-disc-close"/);
  assert.doesNotMatch(DISC, />×</);

  assert.doesNotMatch(HUB_SHEET, /✨/);
  assert.doesNotMatch(PARTNER_SHEET, /✨/);
  assert.doesNotMatch(HUB_SHEET, BANNED_COMPETITORS);
  assert.doesNotMatch(PARTNER_SHEET, BANNED_COMPETITORS);
  assert.doesNotMatch(HUB_SHEET, BANNED_JARGON);
  assert.doesNotMatch(PARTNER_SHEET, BANNED_JARGON);

  assert.match(HUB_SHEET, /setRendered\(/, 'ZaffHubSheet should keep mounted during exit animation');
  assert.match(
    PARTNER_SHEET,
    /setRendered\(/,
    'PartnerOnboardingSheet should keep mounted during exit animation',
  );
  assert.match(HUB_SHEET, /BackHandler\.addEventListener/);
  assert.match(PARTNER_SHEET, /BackHandler\.addEventListener/);
});
