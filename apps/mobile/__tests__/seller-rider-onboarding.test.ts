/**
 * Seller & Rider end-to-end onboarding contracts and Rider KYC decomposition.
 *
 * Pins the five fixes that complete standalone Seller and Rider onboarding:
 *   1. First-time OTP login unlocks past LoginOtp on SellerApp and RiderApp.
 *   2. SellerApp mounts two doors (Claim pre-seeded shop + Register new shop)
 *      using the single shared MerchantRegistrationScreen under screens/merchant/.
 *   3. Seller Dashboard + Store show the readiness checklist, KYC resubmission,
 *      account sign out / 4-language picker, and gate customer switching cleanly.
 *   4. Rider onboarding captures vehicle, zone, masked Aadhaar, and UPI, while
 *      useRiderKyc decomposes `kind === 'rider'` payloads into the 4 checklist docs.
 *   5. Rider shift selfie uploads honestly through ZISE (`rider_shift_selfie`)
 *      and standalone rider screens keep navigation inside RiderApp.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

import {
  buildRiderKycDocuments,
  type RiderVerificationRow,
} from '../src/features/rider/kyc-documents.ts';

const MOBILE = new URL('..', import.meta.url).pathname.replace(/\/$/, '');
const SRC = join(MOBILE, 'src');
const readSrc = (rel: string): string => readFileSync(join(SRC, rel), 'utf8');

function sampleRow(overrides: Partial<RiderVerificationRow> = {}): RiderVerificationRow {
  return {
    id: 'vr-1',
    kind: 'rider',
    status: 'approved',
    display_name: 'Ramesh',
    payload: {
      vehicle_number: 'RJ21AB1234',
      dl_last4: '4321',
      aadhaar_last4: '9876',
      upi_id: 'ramesh@ybl',
    },
    review_note: null,
    created_at: '2026-12-25T00:00:00Z',
    ...overrides,
  };
}

test('buildRiderKycDocuments returns empty list when no rows exist', () => {
  assert.deepEqual(buildRiderKycDocuments([]), []);
});

test('buildRiderKycDocuments unpacks kind=rider payload into 4 masked checklist docs', () => {
  const docs = buildRiderKycDocuments([sampleRow()]);
  assert.deepEqual(
    docs.map((d) => ({ docKey: d.docKey, status: d.status, detail: d.detail })),
    [
      { docKey: 'dl', status: 'verified', detail: '•••• 4321' },
      { docKey: 'rc', status: 'verified', detail: 'RJ21AB1234' },
      { docKey: 'aadhaar', status: 'verified', detail: '•••• 9876' },
      { docKey: 'upi', status: 'verified', detail: 'ramesh@ybl' },
    ],
  );
});

test('buildRiderKycDocuments supports fallback keys and leaves missing fields pending', () => {
  const docs = buildRiderKycDocuments([
    sampleRow({
      status: 'approved',
      payload: {
        vehicle: 'RJ21EV0099',
        dl_last4: '1122',
        govt_id_last4: '5544',
      },
    }),
  ]);
  const byKey = new Map(docs.map((d) => [d.docKey, d]));
  assert.equal(byKey.get('dl')?.status, 'verified');
  assert.equal(byKey.get('rc')?.detail, 'RJ21EV0099');
  assert.equal(byKey.get('aadhaar')?.detail, '•••• 5544');
  assert.equal(byKey.get('upi')?.status, 'pending');
  assert.match(byKey.get('upi')?.detail ?? '', /^__MISSING__/);
});

test('buildRiderKycDocuments marks rejected rows and preserves review note', () => {
  const docs = buildRiderKycDocuments([
    sampleRow({
      status: 'rejected',
      review_note: 'Blurry DL photo',
      payload: { vehicle_number: 'RJ21AB1234' },
    }),
  ]);
  assert.ok(docs.every((d) => d.status === 'rejected'));
  assert.equal(docs.find((d) => d.docKey === 'rc')?.detail, 'RJ21AB1234 — Blurry DL photo');
  assert.equal(docs.find((d) => d.docKey === 'dl')?.detail, '__MISSING__ — Blurry DL photo');
});

test('buildRiderKycDocuments maps legacy granular rows by kind', () => {
  const docs = buildRiderKycDocuments([
    sampleRow({ id: 'old-dl', kind: 'driving_license', status: 'pending', payload: null }),
    sampleRow({ id: 'old-upi', kind: 'upi', status: 'approved', payload: null }),
  ]);
  assert.deepEqual(
    docs.map((d) => ({ id: d.id, docKey: d.docKey, status: d.status })),
    [
      { id: 'old-dl', docKey: 'dl', status: 'pending' },
      { id: 'old-upi', docKey: 'upi', status: 'verified' },
    ],
  );
});

test('cold-start auth unblocks onboarding on Sign In and standalone variant session restore', () => {
  const loginOtp = readSrc('screens/customer/auth/LoginOtpScreen.tsx');
  assert.match(
    loginOtp,
    /completeOnboarding/,
    'LoginOtpScreen must complete onboarding on sign-in for Seller/Rider variants',
  );

  const appShell = readFileSync(join(MOBILE, 'App.tsx'), 'utf8');
  assert.match(appShell, /APP_VARIANT === 'seller' \|\| APP_VARIANT === 'rider'/);
  assert.match(appShell, /completeOnboarding\(\)/);
});

test('SellerApp offers both Claim and Register doors using unified MerchantRegistrationScreen', () => {
  assert.equal(
    existsSync(join(SRC, 'screens/customer/merchant/MerchantRegistrationScreen.tsx')),
    false,
    'Duplicate MerchantRegistrationScreen under screens/customer/merchant must stay deleted',
  );
  assert.equal(existsSync(join(SRC, 'screens/merchant/MerchantRegistrationScreen.tsx')), true);

  const sellerApp = readSrc('navigation/SellerApp.tsx');
  assert.match(sellerApp, /name="LinkShop"/);
  assert.match(sellerApp, /name="MerchantRegister"/);
  assert.match(sellerApp, /@\/screens\/merchant\/MerchantRegistrationScreen/);

  const customerApp = readSrc('navigation/CustomerApp.tsx');
  assert.match(customerApp, /@\/screens\/merchant\/MerchantRegistrationScreen/);

  const linkShop = readSrc('screens/merchant/LinkShopScreen.tsx');
  assert.match(linkShop, /merchant_claim_account/);
  assert.match(linkShop, /MerchantRegister/);
  assert.match(linkShop, /LANGUAGE_ORDER/);
  assert.match(linkShop, /unregisterPushToken/);
  assert.match(linkShop, /supabase\.auth\.signOut/);
  assert.match(linkShop, /signOutReset/);

  const registration = readSrc('screens/merchant/MerchantRegistrationScreen.tsx');
  assert.match(registration, /register_as_merchant/);
  assert.match(registration, /p_kind:\s*'seller'/);
  assert.match(registration, /useHeldRoles/);
  assert.match(registration, /setRole\('merchant'\)/);
  assert.match(registration, /setActivePersona\('merchant'\)/);
});

test('Seller Dashboard & Store expose onboarding checklist, KYC resubmission, and variant guards', () => {
  const dash = readSrc('screens/merchant/MerchantDashboardScreen.tsx');
  assert.match(dash, /SellerDashboardBanner/);

  const store = readSrc('screens/merchant/MerchantStoreScreen.tsx');
  assert.match(store, /SellerOnboardingCard/);
  assert.match(store, /SellerAccountCard/);
  assert.match(store, /APP_VARIANT === 'customer' \|\| APP_VARIANT === 'web'/);

  for (const screen of [
    'screens/merchant/MerchantOrdersScreen.tsx',
    'screens/merchant/MerchantInventoryScreen.tsx',
    'screens/merchant/MerchantAdsScreen.tsx',
  ]) {
    const src = readSrc(screen);
    assert.match(src, /APP_VARIANT/, `${screen} must keep back navigation inside SellerApp`);
  }
});

test('Rider onboarding & KYC stay strictly on valid verification kinds and ZISE camera selfie', () => {
  const appScreen = readSrc('screens/rider/RiderApplicationScreen.tsx');
  assert.match(appScreen, /aadhaarLast4/);
  assert.match(appScreen, /upiId/);
  assert.match(appScreen, /useHeldRoles/);
  assert.match(appScreen, /LANGUAGE_ORDER/);
  assert.match(appScreen, /unregisterPushToken/);

  const hook = readSrc('features/rider/hooks/useRiderKyc.ts');
  assert.match(hook, /p_kind:\s*'rider'/);
  assert.doesNotMatch(
    hook,
    /p_kind:\s*'(?:driving_license|vehicle_rc|aadhaar|upi)'/,
    'useRiderKyc must never submit invalid verification_requests.kind values',
  );
  assert.match(hook, /purpose:\s*'rider_shift_selfie'/);
  assert.match(hook, /capture:\s*'camera'/);

  const uploadPlan = readSrc('features/zise/uploadPlan.ts');
  assert.match(uploadPlan, /'merchant_kyc'/);
  assert.match(uploadPlan, /'rider_shift_selfie'/);

  for (const screen of [
    'screens/rider/RiderShiftKycScreen.tsx',
    'screens/rider/RiderTasksScreen.tsx',
    'screens/rider/RiderEarningsScreen.tsx',
  ]) {
    const src = readSrc(screen);
    assert.match(src, /APP_VARIANT [!=]== 'rider'/, `${screen} must guard navigation by APP_VARIANT`);
  }
});
