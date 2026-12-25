/**
 * The crash screen must be a screen, not a blank page.
 *
 * A React boundary only catches what happens during render. Everything else —
 * a rejected promise, a throw in a timer, a `fetch` that fails after unmount —
 * needs the global hooks. Both paths funnel into one reporter, and this pins
 * that shape so neither half can be removed quietly.
 *
 * Node has no DOM and no React Native, so these tests exercise the reporter and
 * the source contract rather than mounting the component. That is deliberate: a
 * jsdom render would prove the JSX parses, not that a customer sees something
 * instead of white. The assertions that matter are "the boundary exists around
 * the navigator" and "every error route reaches the reporter".
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf8');

const boundary = read('apps/mobile/src/components/ErrorBoundary.tsx');
const app = read('apps/mobile/App.tsx');

test('the boundary wraps the navigator, inside the providers', () => {
  /* Order matters: inside SafeAreaProvider so the crash card gets insets, and
   * outside NavigationContainer so a throw in a screen cannot unmount the tree. */
  const safeAreaAt = app.indexOf('<SafeAreaProvider>');
  const boundaryAt = app.indexOf('<ErrorBoundary>');
  /*
   * `<NavigationContainer` and not `<NavigationContainer>`: the navigator now
   * takes a `linking` prop, and the contract this test exists for is "the boundary
   * wraps the navigator", not "the navigator has no props". Matching the exact
   * empty tag made a legitimate prop look like a removed boundary.
   */
  const navAt = app.indexOf('<NavigationContainer');
  const navCloseAt = app.indexOf('</NavigationContainer>');
  const boundaryCloseAt = app.indexOf('</ErrorBoundary>');
  assert.ok(safeAreaAt > 0 && boundaryAt > 0 && navAt > 0, 'all three must be present');
  assert.ok(safeAreaAt < boundaryAt, 'boundary must sit inside SafeAreaProvider');
  assert.ok(boundaryAt < navAt, 'boundary must wrap NavigationContainer');
  assert.ok(navCloseAt < boundaryCloseAt, 'boundary must close after the navigator');
});

test('deep links are wired for the customer build only', () => {
  /* One linking config, and only where the screen names in it exist. */
  assert.match(app, /linking=\{linking\}/);
  assert.match(app, /const linking = APP_VARIANT === 'customer' \? CUSTOMER_LINKING : undefined;/);
});

test('the global hooks are installed and torn down with the app', () => {
  assert.match(app, /useEffect\(\(\) => installGlobalErrorHooks\(\), \[\]\)/);
  /* The returned disposer must be the effect's return value — a bare call would
   * leak listeners across fast-refresh cycles and double-report every error. */
  assert.match(
    boundary,
    /return \(\) => \{\s*\n\s*globalThis\.removeEventListener\('unhandledrejection'/,
  );
});

test('all three error routes reach the same reporter', () => {
  for (const source of ['boundary', 'unhandledrejection', 'error']) {
    assert.match(boundary, new RegExp(`source: '${source}'`), `missing reporter path: ${source}`);
  }
});

test('a caught error is reported with its stack, then recovered on demand', () => {
  assert.match(boundary, /static getDerivedStateFromError/);
  assert.match(boundary, /componentDidCatch\(error: Error, info: React\.ErrorInfo\)/);
  assert.match(boundary, /componentStack: info\.componentStack/);
  assert.match(boundary, /this\.setState\(\{ error: null, componentStack: null \}\)/);
});

test('dev rethrows so the stack stays loud; production renders the card', () => {
  /* A swallowed error during development is worse than a crash: the boundary
   * would turn every render bug into a tidy card and hide the stack that fixes it. */
  assert.match(boundary, /if \(__DEV__\) throw error;/);
  assert.match(boundary, /accessibilityRole="alert"/);
});

test('the crash screen is translated, not English-only', () => {
  /* The moment something breaks is the worst time to hand a Marwari-speaking
   * shopkeeper English. Copy comes from the dictionary keys. */
  const copyBlock = boundary.slice(
    boundary.indexOf('const COPY'),
    boundary.indexOf('const MAX_REPORTS'),
  );
  for (const key of ['crashTitle', 'crashBody', 'crashRetry']) {
    assert.match(
      copyBlock,
      new RegExp(`${key.slice(5).toLowerCase()}: '${key}'`),
      `COPY must map to ${key}`,
    );
    assert.ok(
      read('apps/mobile/src/i18n/types.ts').includes(`${key}: string`),
      `${key} missing from the dictionary type`,
    );
  }
  for (const locale of ['en', 'hi', 'mwr', 'hi-Latn']) {
    assert.ok(
      read(`apps/mobile/src/i18n/locales/${locale}.ts`).includes('crashTitle:'),
      `${locale} is missing the crash copy`,
    );
  }
});

test('the reporter buffer is bounded and returns copies', () => {
  assert.match(boundary, /const MAX_REPORTS = 20;/);
  assert.match(boundary, /if \(reports\.length > MAX_REPORTS\) reports\.shift\(\)/);
  assert.match(boundary, /recentClientErrors = \(\): ClientErrorReport\[\] => reports\.slice\(\)/);
});

test('the retry button is a labelled, pressable control', () => {
  assert.match(boundary, /getTranslation\(/);
  assert.match(boundary, /accessibilityRole="button"/);
  assert.match(boundary, /accessibilityLabel=\{t\[COPY\.retry\]\}/);
});

test('every colour comes from tokens', () => {
  const hexes = boundary.match(/#[0-9A-Fa-f]{6}\b/g) ?? [];
  assert.deepEqual(hexes, [], `hardcoded colours in the crash screen: ${hexes.join(', ')}`);
});
