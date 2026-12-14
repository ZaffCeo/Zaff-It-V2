/**
 * Variant isolation — static half of the two-role guarantee.
 *
 * ## The two halves
 *
 * `scripts/check-variant-isolation.mjs` (`npm run variant:isolation`) builds the
 * three Android bundles and greps the Hermes bytecode. That is the authoritative
 * check, and it is the only one that can see what actually ships.
 *
 * It is also slow — three exports, minutes — so it cannot run on every save. The
 * failure it exists to catch is cheap to introduce and invisible in review: one
 * `import { SellerApp } from '@/navigation/SellerApp'` at the top of `App.tsx`
 * put the merchant and rider trees back inside the customer APK, and the bundle
 * still built, typechecked and rendered correctly.
 *
 * These tests run in milliseconds and guard the *shape* that makes the bundle
 * gate meaningful. They do not replace it; they make it very hard to break the
 * wiring without noticing at the next `npm test`.
 *
 * ## What is actually being pinned
 *
 * 1. `App.tsx` imports exactly one root, through the `variant-root` specifier,
 *    and names no variant root directly.
 * 2. Metro maps `variant-root` per variant, and refuses to build an unknown one.
 * 3. Each `src/variants/<v>/index.*` re-exports only its own navigator — the
 *    seller root must not pull in the customer navigator, and vice versa.
 * 4. Admin screens are reachable from exactly one place (`variants/web`), never
 *    from a variant that becomes an APK.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = join(here, '..');
const srcDir = join(appDir, 'src');

const read = (p) => readFileSync(join(appDir, p), 'utf8');

/** Variants that are compiled into an APK. `web` is deliberately absent. */
const APK_VARIANTS = ['customer', 'seller', 'rider'];

const ROOT_FOR = {
  customer: 'CustomerApp',
  seller: 'SellerApp',
  rider: 'RiderApp',
};

/**
 * A variant root exists at all.
 *
 * The extension differs on purpose — the three APK roots are `.ts`, web is
 * `.tsx` because it renders JSX — so this checks either. Metro's resolver does
 * the same thing (see `metro.config.js`), and hard-coding `.ts` there once
 * produced a "Failed to get the SHA-1" error that pointed at the wrong problem.
 */
test('every variant has a root module', () => {
  for (const v of [...APK_VARIANTS, 'web']) {
    const candidates = ['index.ts', 'index.tsx'].map((f) => join(srcDir, 'variants', v, f));
    assert.ok(
      candidates.some((c) => existsSync(c)),
      `src/variants/${v}/index.(ts|tsx) is missing — APP_VARIANT=${v} would resolve to nothing`,
    );
  }
});

test('App.tsx imports one root, through variant-root, and no variant directly', () => {
  const app = read('App.tsx');

  assert.match(
    app,
    /import\s+AppRoot\s+from\s+'variant-root'/,
    'App.tsx must import its root from the "variant-root" specifier',
  );

  /*
   * The exact bug this whole mechanism exists for. `import { SellerApp } from
   * …` at the top of App.tsx is enough to put the merchant tree in every
   * customer APK: the bundler resolves imports before it folds branches.
   */
  /*
   * Only *import statements* count. The file's own doc comment explains the bug
   * by naming the three roots it used to import, and that explanation is worth
   * keeping — a check that made the reason unwritable would get the reason
   * deleted first.
   */
  const imports = app.match(/^import[\s\S]*?from '[^']+';$/gm) ?? [];
  const importText = imports.join('\n');

  for (const name of Object.values(ROOT_FOR)) {
    assert.doesNotMatch(
      importText,
      new RegExp(`\\b${name}\\b`),
      `App.tsx must not import ${name} — that ships it in every variant. ` +
        `Only src/variants/<variant>/index.* may name a variant root.`,
    );
  }

  assert.doesNotMatch(
    importText,
    /\bRootNavigator\b/,
    'RootNavigator was deleted; importing it again undoes the variant split.',
  );
});

test('metro maps variant-root to a path per variant and rejects unknowns', () => {
  const metro = read('metro.config.js');

  for (const v of [...APK_VARIANTS, 'web']) {
    assert.match(
      metro,
      new RegExp(`\\b${v}:\\s*'\\./src/variants/${v}'`),
      `metro.config.js must map APP_VARIANT='${v}' to ./src/variants/${v}`,
    );
  }

  /*
   * A typo must fail the build rather than fall back to customer: a customer app
   * published under the seller's package name is a duplicate identity that Play
   * rejects after the build cost ten minutes.
   */
  assert.match(
    metro,
    /throw new Error\([\s\S]*?Unknown APP_VARIANT/,
    'metro must throw on an unknown variant',
  );
});

test('each APK variant root re-exports only its own navigator', () => {
  const foreign = {
    customer: ['SellerApp', 'RiderApp', 'AdminTabs', 'AdminVaultScreen'],
    seller: ['CustomerApp', 'RiderApp', 'AdminTabs', 'AdminVaultScreen'],
    rider: ['CustomerApp', 'SellerApp', 'AdminTabs', 'AdminVaultScreen'],
  };

  for (const v of APK_VARIANTS) {
    const text = read(join('src', 'variants', v, 'index.ts'));
    assert.match(
      text,
      new RegExp(`export \\{ default \\} from '@/navigation/${ROOT_FOR[v]}'`),
      `src/variants/${v} must re-export ${ROOT_FOR[v]}`,
    );
    for (const name of foreign[v]) {
      assert.doesNotMatch(
        text,
        new RegExp(`\\b${name}\\b`),
        `src/variants/${v} mentions ${name} — a ${v} APK must not carry it`,
      );
    }
  }
});

test('admin screens are reachable only from the web variant', () => {
  /*
   * Admin is the highest-value leak: it is the only role whose screens are not
   * an APK at all. `variants/web/index.tsx` is allowed to import them because
   * the web build is multi-role by design (the admin console lives there until
   * `apps/admin` ships) and every admin RPC is gated by `is_admin()` in
   * Postgres, not by the bundle.
   *
   * The navigators are the thing to check: if `SellerApp` or `RiderApp` ever
   * imported an admin screen, that screen would ride along in a Play Store APK.
   */
  for (const nav of ['CustomerApp', 'SellerApp', 'RiderApp']) {
    const text = read(join('src', 'navigation', `${nav}.tsx`));
    assert.doesNotMatch(
      text,
      /from '@\/screens\/admin\//,
      `${nav}.tsx imports an admin screen — admin screens belong to the web variant only`,
    );
  }

  const web = read(join('src', 'variants', 'web', 'index.tsx'));
  /*
   * Mounted here, and only as a *dynamic* import.
   *
   * A static `from '@/screens/admin/…'` would put all seven admin screens in the
   * entry chunk — the code a customer parses before the home screen paints — for a
   * console they will never open. `React.lazy` keeps them in the web build (which
   * is where the console lives until `apps/admin` ships) without charging every
   * shopper for them.
   */
  assert.doesNotMatch(
    web,
    /from '@\/screens\/admin\//,
    'admin screens must not be statically imported into the web entry — use React.lazy',
  );
  for (const screen of [
    'AdminApprovalsScreen',
    'AdminOpsBoardScreen',
    'AdminMerchantsScreen',
    'AdminVaultScreen',
    'AdminCoinVaultScreen',
    'AdminZonesScreen',
    'CatalogReviewScreen',
  ]) {
    /* `includes` rather than a RegExp: the path is a literal, and escaping a
     * dynamic path through a template into a pattern is how this assertion broke the
     * first time (a `\(` became a group-opener and matched nothing). */
    assert.ok(
      web.includes(`import('@/screens/admin/${screen}')`),
      `${screen} is not mounted from the web variant`,
    );
  }
  /* The rider tree is deferred for the same reason: a customer is not a rider. */
  assert.ok(web.includes("import('@/navigation/RiderApp')"), 'the rider tree is not deferred');
});

test('the variant constant refuses an unknown APP_VARIANT', () => {
  const variant = read(join('src', 'core', 'config', 'variant.ts'));
  assert.match(
    variant,
    /Unknown APP_VARIANT/,
    'variant.ts must throw on an unknown APP_VARIANT, not fall back to customer',
  );
  for (const v of [...APK_VARIANTS, 'web']) {
    assert.match(variant, new RegExp(`'${v}'`), `variant.ts must know the '${v}' variant`);
  }
});
