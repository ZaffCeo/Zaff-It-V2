import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const MOBILE_SRC = path.resolve(THIS_DIR, '../src');

function readSrc(relPath: string): string {
  return fs.readFileSync(path.join(MOBILE_SRC, relPath), 'utf8');
}

const REQUIRED_PAYMENT_KEYS = [
  'payPlaceCodCta',
  'payProcessingCta',
  'payOpeningSecure',
  'paySheetDismiss',
  'payPageTag',
  'payTotalToPay',
  'paySecurePayments',
  'payUseCoins',
  'payAvailable',
  'payCoinsSavingPrefix',
  'payCoinsSavingTail',
  'payUpdatingTotal',
  'payUpiTitle',
  'payUpiMeta',
  'payUpiPopular',
  'paySheetCod',
  'paySheetCodMeta',
  'paySheetCodOff',
  'payMoreWays',
  'paySheetWallets',
  'payWalletsMeta',
  'payCardEmi',
  'payCardsMeta',
  'payLater',
  'payLaterSoon',
  'payNetBanking',
  'payBanksMeta',
  'paySheetVpaLabel',
  'paySheetVpaPlaceholder',
  'payVerify',
  'paySheetVpaBad',
  'payTrustSecureTitle',
  'payTrustFastTitle',
  'payTrustFastMeta',
  'payNowCta',
  'payTrustLine',
] as const;

test('CheckoutFooter replaces InfinitySplitLoopSlider with fixed Obsidian+Gold CTA button', () => {
  const footer = readSrc('screens/customer/cart/CheckoutFooter.tsx');

  assert.equal(
    footer.includes('InfinitySplitLoopSlider'),
    false,
    'CheckoutFooter must not import or render InfinitySplitLoopSlider',
  );
  assert.match(footer, /useSafeAreaInsets/);
  assert.match(footer, /WARM\.ink/);
  assert.match(footer, /BRAND_GRADIENTS\.goldWarm/);
  assert.match(footer, /testID="checkout-pay-button"/);
  assert.match(footer, /testID="checkout-cta-confirmed"/);
  assert.match(footer, /accessibilityLiveRegion="polite"/);
  assert.match(footer, /ActivityIndicator/);
  assert.match(footer, /blockedReason/);
});

test('CartCheckoutScreen routes fixed CTA through online sheet, COD submit, or LoginOtp', () => {
  const screen = readSrc('screens/customer/cart/CartCheckoutScreen.tsx');

  assert.equal(
    screen.includes('InfinitySplitLoopSlider'),
    false,
    'CartCheckoutScreen must not reference InfinitySplitLoopSlider',
  );
  assert.match(screen, /<CheckoutFooter/);
  assert.match(screen, /<PaymentMethodsPage/);
  assert.match(screen, /paySheet\.openSheet/);
  assert.match(screen, /handlePlaceOrder/);
  assert.match(screen, /LoginOtp/);
  assert.match(screen, /selectedMethod=\{effectivePaymentMethod\}/);
  assert.match(screen, /codEnabled=\{codAvailability\?\.available !== false\}/);
  assert.match(screen, /updatingTotal=\{validating\}/);
});

test('PaymentMethodsPage binds primary CTA to active selection and keeps @upi inline', () => {
  const page = readSrc('screens/customer/cart/PaymentMethodsPage.tsx');
  const styles = readSrc('screens/customer/cart/paymentMethodsPageStyles.ts');

  assert.match(page, /testID="payment-pay-cta"/);
  assert.match(page, /submitCurrentChoice/);
  assert.match(page, /onPress=\{submitCurrentChoice\}/);
  assert.match(page, /vpaInputRef/);
  assert.match(page, /isValidVpa/);
  assert.match(page, /updatingTotal/);
  assert.match(page, /selectedMethod/);

  // Ensure the primary bottom CTA does not hardcode prefill rail: 'card' inside onPress
  const ctaIndex = page.indexOf('testID="payment-pay-cta"');
  assert.notEqual(ctaIndex, -1);
  const ctaSnippet = page.slice(Math.max(0, ctaIndex - 120), ctaIndex + 260);
  assert.equal(
    ctaSnippet.includes("rail: 'card'"),
    false,
    'Primary payment CTA must dispatch via submitCurrentChoice(), never hardcode rail: card',
  );

  // Zero ad-hoc fallback helper calls
  assert.equal(
    /\bline\s*\(\s*t\b/.test(page),
    false,
    'PaymentMethodsPage must use typed dictionary keys instead of fallback line(t, ...)',
  );

  // Styles keep zero raw hex literals and minimum touch sizing
  assert.equal(/#[0-9A-Fa-f]{3,8}\b/.test(styles), false, 'Styles must use tokens, not hex literals');
  assert.match(styles, /CARD_SHADOW/);
  assert.match(styles, /TABULAR/);
});

test('RazorpayCheckoutScreen handles slow networks, script errors, and clean order metadata', () => {
  const gateway = readSrc('screens/customer/cart/RazorpayCheckoutScreen.tsx');

  assert.match(gateway, /formatINR\(amountPaise\)/);
  assert.match(gateway, /filter\(Boolean\)\.join\('/);
  assert.match(gateway, /accessibilityRole="button"/);
  assert.match(gateway, /testID="payment-webview-loading"/);
  assert.match(gateway, /testID="payment-confirming-state"/);
  assert.match(gateway, /onError/);
  assert.match(gateway, /onHttpError/);
  assert.match(gateway, /onerror/);
  assert.match(gateway, /typeof Razorpay === 'undefined'/);
  assert.equal(
    gateway.includes('Opening the payment window'),
    false,
    'Inline gateway HTML must not show hardcoded English status copy',
  );
});

test('All four locales provide new payment CTA keys and drop removed slider copy', () => {
  const typesSrc = readSrc('i18n/types.ts');
  const localeFiles = [
    'i18n/locales/en.ts',
    'i18n/locales/hi.ts',
    'i18n/locales/hi-Latn.ts',
    'i18n/locales/mwr.ts',
  ];

  for (const deprecatedKey of ['swipeToPayPrompt', 'swipeToPaySuffix']) {
    assert.equal(
      typesSrc.includes(deprecatedKey),
      false,
      `i18n/types.ts should not retain removed key ${deprecatedKey}`,
    );
  }

  for (const key of REQUIRED_PAYMENT_KEYS) {
    assert.match(typesSrc, new RegExp(`\\b${key}\\b`), `i18n/types.ts missing ${key}`);
    for (const localeFile of localeFiles) {
      const content = readSrc(localeFile);
      assert.match(
        content,
        new RegExp(`\\b${key}:`),
        `${localeFile} must define ${key}`,
      );
    }
  }
});
