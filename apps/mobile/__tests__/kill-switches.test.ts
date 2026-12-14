import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import {
  KILL_SWITCHES,
  effectiveFor,
  enabledForChoice,
  switchStateFor,
  type FlagRow,
} from '../src/features/admin/killSwitches.ts';
import { ALL_FLAGS } from '../src/core/flags/flagNames.ts';

test('the console only offers switches the app actually reads', () => {
  /* A switch the customer app never consults is a row that changes nothing, and an
   * operator who flips it has been told a lie. */
  const offered = KILL_SWITCHES.map((s) => s.flag);
  const unknown = offered.filter((flag) => !(ALL_FLAGS as readonly string[]).includes(flag));
  assert.deepEqual(unknown, [], 'these flags are not in flagNames.ts, so the app ignores them');
  assert.equal(new Set(offered).size, offered.length, 'a flag listed twice would render twice');
});

test('every switch has its own copy keys', () => {
  const keys = KILL_SWITCHES.flatMap((s) => [s.titleKey, s.bodyKey]);
  assert.equal(new Set(keys).size, keys.length, 'two switches sharing a key show the same label');
  for (const key of keys) assert.match(key, /^killSwitch[A-Za-z]+$/);
});

test('a missing platform row means ON, exactly like the SQL', () => {
  const state = switchStateFor([], 'payments.cod');
  assert.equal(state.platform, true);
  assert.equal(state.choice, 'inherit');
  assert.equal(effectiveFor(state), true);
});

test('a zone row beats the platform row in both directions', () => {
  const rows: FlagRow[] = [
    { flag: 'payments.cod', enabled: false, scope: 'platform' },
    { flag: 'payments.cod', enabled: true, scope: 'zone', note: 'prepaid only this week' },
  ];
  const state = switchStateFor(rows, 'payments.cod');
  assert.equal(state.platform, false);
  assert.equal(state.choice, 'on');
  assert.equal(effectiveFor(state), true);
  assert.equal(state.note, 'prepaid only this week');
});

test('rows for another flag are not mistaken for this one', () => {
  const rows: FlagRow[] = [{ flag: 'zaffy.chat', enabled: false, scope: 'zone' }];
  const state = switchStateFor(rows, 'payments.cod');
  assert.equal(state.choice, 'inherit');
  assert.equal(state.note, null);
});

test('"platform" is a clear, and the other two are booleans', () => {
  /* This mapping is the whole reason the control has three states: null is not a
   * value the writer can store, it is a delete. */
  assert.equal(enabledForChoice('inherit'), null);
  assert.equal(enabledForChoice('on'), true);
  assert.equal(enabledForChoice('off'), false);
});

test('the panel writes through the endpoint and never touches the table', () => {
  const hook = readFileSync(
    new URL('../src/features/admin/hooks/useKillSwitches.ts', import.meta.url),
    'utf8',
  );
  assert.match(hook, /functions\.invoke\(\s*'admin-set-feature-flag'/);
  assert.doesNotMatch(
    hook,
    /from\('zone_feature_flags'\)/,
    'the table is deny-all and service-role only: a direct write would silently fail',
  );
  assert.match(hook, /rpc\('zone_feature_flags_for'/, 'reads go through the scoped reader');
  assert.match(
    hook,
    /clearFeatureFlagCache\(\)/,
    'after a flip the same device must not keep showing the old answer',
  );
});
