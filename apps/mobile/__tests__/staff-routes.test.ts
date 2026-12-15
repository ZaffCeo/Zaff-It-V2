/**
 * Tab routes must exist, be mounted, and be labelled on the dock.
 *
 * This is the bug class the rider app had: `RiderEarnings` was a real route with a
 * real screen behind it — the handover OTP screen. The dock drew a cash icon
 * labelled "Earnings" and the route name matched, so nothing in the code looked
 * wrong; only a rider trying to see a payout found out.
 *
 * Three separate mistakes become visible here:
 *
 *   1. a route declared in the param list but never mounted (dead declaration);
 *   2. a mounted route that is not declared (typo in the name, silently untyped);
 *   3. a mounted route with no entry in the dock's visual table — `FALLBACK_VISUAL`
 *      renders an `ellipse-outline` with an EMPTY label, so the tab is a nameless
 *      circle nobody can identify.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const read = (path: string): string =>
  readFileSync(new URL(`../src/${path}`, import.meta.url), 'utf8');

const TYPES = read('navigation/types.ts');
const DOCK = read('core/navigation/docks/StaffDock.tsx');

const parametList = (name: string): string[] => {
  const start = TYPES.indexOf(`export type ${name} = {`);
  assert.ok(start > -1, `${name} not found in navigation/types.ts`);
  const body = TYPES.slice(start, TYPES.indexOf('};', start));
  return [...body.matchAll(/^ {2}([A-Z][A-Za-z]+):/gm)].map((m) => m[1]!).filter(Boolean);
};

const navigatorRoutes = (file: string, component: string): string[] => {
  const src = read(file);
  /*
   * The attribute may be on the line after the tag: Prettier splits a `<Screen`
   * with three attributes, and a formatting-only change must not read as a
   * missing route.
   */
  const re = new RegExp(`<${component}\\.Screen\\b[^>]*?name="([A-Za-z]+)"`, 'gs');
  return [...src.matchAll(re)].map((m) => m[1]!);
};

const dockVisuals = (): Set<string> =>
  new Set([...DOCK.matchAll(/^ {2}([A-Z][A-Za-z]+): \{ icon:/gm)].map((m) => m[1]!));

for (const [file, component, list] of [
  ['navigation/RiderApp.tsx', 'RiderTab', 'RiderTabParamList'],
  ['navigation/BusinessTabs.tsx', 'MerchantTab', 'MerchantTabParamList'],
] as const) {
  test(`${list}: declared, mounted and labelled — all three agree`, () => {
    const declared = parametList(list).sort();
    const mounted = [...navigatorRoutes(file, component)].sort();
    assert.deepEqual(mounted, declared, `${file} mounts a different set than ${list} declares`);

    const visuals = dockVisuals();
    const unlabelled = mounted.filter((route) => !visuals.has(route));
    assert.deepEqual(
      unlabelled,
      [],
      `these routes have no dock visual, so the tab renders a blank circle: ${unlabelled.join(', ')}`,
    );
  });
}

test('the earnings tab renders the earnings screen, not the handover screen', () => {
  const src = read('navigation/RiderApp.tsx');
  const earnings = src.slice(src.indexOf('name="RiderEarnings"'));
  const mount = earnings.slice(0, earnings.indexOf('/>') + 2);
  assert.match(mount, /RiderEarningsScreen/, 'the Earnings tab must mount RiderEarningsScreen');

  const handover = src.slice(src.indexOf('name="RiderHandover"'));
  assert.match(
    handover.slice(0, handover.indexOf('</RiderTab.Screen>')),
    /RiderDeliveryOtpScreen/,
    'the Handover tab must mount the OTP screen',
  );
});

test('the dock labels the rider tabs a rider actually uses', () => {
  const visuals = dockVisuals();
  for (const route of ['RiderDuty', 'RiderHandover', 'RiderEarnings', 'RiderProfile']) {
    assert.ok(visuals.has(route), `${route} has no icon/label`);
  }
});
