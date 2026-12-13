/**
 * Every `eas build --profile X` in the repo must name a profile that exists.
 *
 * It did not: `eas:build:android:preview` asked for `preview` while `eas.json` has
 * `customer-preview`, `seller-preview`, `rider-preview` and their production twins.
 * The failure only appears when someone runs the command with an authenticated
 * EAS CLI — i.e. after the release has been promised. This test moves that failure
 * to CI, where it belongs, and keeps it from coming back.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const rootPackage = JSON.parse(
  readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
) as { scripts: Record<string, string> };
const eas = JSON.parse(readFileSync(new URL('../eas.json', import.meta.url), 'utf8')) as {
  build: Record<string, unknown>;
};
const appPackage = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { scripts: Record<string, string> };

const profiles = Object.keys(eas.build).filter((key) => !key.startsWith('_'));

test('every --profile in a package script exists in eas.json', () => {
  const missing: string[] = [];
  for (const scripts of [rootPackage.scripts, appPackage.scripts]) {
    for (const [name, command] of Object.entries(scripts)) {
      for (const match of command.matchAll(/--profile\s+([\w.-]+)/g)) {
        if (!profiles.includes(match[1]!)) missing.push(`${name} -> ${match[1]}`);
      }
    }
  }
  assert.deepEqual(missing, [], `easy to type, impossible to catch at build time until now`);
});

test('every build profile declares its APP_VARIANT', () => {
  const silent = profiles.filter((profile) => {
    const config = eas.build[profile] as { env?: Record<string, string> } | undefined;
    return !config?.env?.APP_VARIANT;
  });
  assert.deepEqual(silent, [], 'a profile without APP_VARIANT builds the wrong app identity');
});

test('no profile promises a demo OTP that the app no longer has', () => {
  /*
   * The demo login was deleted outright — a code path that signs anyone in is one
   * environment variable away from a production bypass. The flag outlived it, so
   * every profile advertised a convenience the bundle could not deliver. The test
   * now asserts the opposite of what it used to: the flag must be absent.
   */
  for (const profile of profiles) {
    const config = eas.build[profile] as { env?: Record<string, string> };
    assert.equal(
      config.env?.EXPO_PUBLIC_DEMO_OTP,
      undefined,
      `${profile} still advertises a demo OTP the app does not implement`,
    );
  }
});

/*
 * Rider is the deliberate exception: it is `internal` + APK because riders are handed
 * a file, not a Play Store listing. Everything that says `store` must ship an app
 * bundle, because Play rejects an APK upload for a new listing.
 */
test('anything distributed through a store ships an app bundle', () => {
  for (const profile of profiles) {
    const config = eas.build[profile] as {
      distribution?: string;
      android?: { buildType?: string };
    };
    if (config.distribution !== 'store') continue;
    assert.equal(config.android?.buildType, 'app-bundle', profile);
  }
});
