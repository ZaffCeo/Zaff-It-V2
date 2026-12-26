/**
 * Prevents Android EAS Prebuild crashes caused by misencoded raster assets
 * (for example, WebP payloads saved with a `.png` extension, which fail Jimp
 * during `withAndroidDangerousBaseMod` and `aapt2` resource crunching) and
 * pins Expo app config schema invariants across customer, seller, and rider.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_DIR = path.resolve(THIS_DIR, '..');
const require = createRequire(import.meta.url);

function walkFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (entry.isFile()) {
      out.push(full);
    }
  }
  return out;
}

function sniffFormat(buf: Buffer): 'png' | 'jpeg' | 'webp' | 'unknown' {
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'jpeg';
  }
  if (
    buf.length >= 12 &&
    buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buf.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'webp';
  }
  return 'unknown';
}

test('every raster image in assets/ and public/ matches its extension magic bytes', () => {
  const dirs = [path.join(MOBILE_DIR, 'assets'), path.join(MOBILE_DIR, 'public')];
  const mismatches: string[] = [];

  for (const dir of dirs) {
    for (const file of walkFiles(dir)) {
      const ext = path.extname(file).toLowerCase();
      if (ext !== '.png' && ext !== '.jpg' && ext !== '.jpeg' && ext !== '.webp') continue;
      const head = fs.readFileSync(file).subarray(0, 16);
      const actual = sniffFormat(head);
      const expected = ext === '.png' ? 'png' : ext === '.webp' ? 'webp' : 'jpeg';
      if (actual !== expected) {
        mismatches.push(`${path.relative(MOBILE_DIR, file)}: ext=${ext} actual=${actual}`);
      }
    }
  }

  assert.deepEqual(
    mismatches,
    [],
    `Assets with mismatched extensions break Android Prebuild/aapt2:\n${mismatches.join('\n')}`,
  );
});

test('app.json and app.config.ts satisfy Expo SDK 58 schema across customer, seller, and rider', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(MOBILE_DIR, 'app.json'), 'utf8')) as {
    expo: Record<string, unknown>;
  };

  assert.equal('_comment' in appJson.expo, false, 'app.json must not contain _comment metadata');

  type ResolvedExpoExp = {
    android: {
      package?: string;
      versionCode?: number;
      permissions?: string[];
      [key: string]: unknown;
    };
  };

  const { getConfig } = require('expo/config') as {
    getConfig: (dir: string) => { exp: ResolvedExpoExp };
  };

  const prevVariant = process.env.APP_VARIANT;
  try {
    const versionCodes: number[] = [];
    for (const variant of ['customer', 'seller', 'rider'] as const) {
      process.env.APP_VARIANT = variant;
      const { exp } = getConfig(MOBILE_DIR);
      assert.equal(exp.android.package, `com.zafftechnology.zaffit.${variant}`);
      assert.equal(
        'targetSdkVersion' in exp.android,
        false,
        `android.targetSdkVersion must live in app.json expo-build-properties only (${variant})`,
      );
      assert.equal(typeof exp.android.versionCode, 'number');
      versionCodes.push(exp.android.versionCode as number);

      const perms = exp.android.permissions ?? [];
      if (variant === 'rider') {
        assert.ok(perms.includes('android.permission.ACCESS_BACKGROUND_LOCATION'));
      } else {
        assert.equal(perms.includes('android.permission.ACCESS_BACKGROUND_LOCATION'), false);
      }
    }
    assert.equal(new Set(versionCodes).size, 3, 'Each app variant needs a distinct versionCode');
  } finally {
    if (prevVariant === undefined) {
      delete process.env.APP_VARIANT;
    } else {
      process.env.APP_VARIANT = prevVariant;
    }
  }
});

test('Maestro checkout E2E targets customer variant package ID and v2 UI flow', () => {
  const flow = fs.readFileSync(path.join(MOBILE_DIR, '.maestro/customer_checkout.yml'), 'utf8');
  assert.match(flow, /^appId:\s*com\.zafftechnology\.zaffit\.customer/m);
  assert.match(flow, /Basket/);
  assert.match(flow, /Proceed to Pay|Place Cash Order/);
});

test('SellerApp renders ScreenSkeleton fallback instead of blank null during lazy onboarding', () => {
  const sellerApp = fs.readFileSync(path.join(MOBILE_DIR, 'src/navigation/SellerApp.tsx'), 'utf8');
  assert.equal(sellerApp.includes('fallback={null}'), false);
  assert.match(sellerApp, /fallback=\{<ScreenSkeleton\b/);
});
