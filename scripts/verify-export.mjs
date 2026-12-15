#!/usr/bin/env node
/**
 * verify-export — prove the committed web export belongs to this source tree.
 *
 * ## Why this exists
 *
 * `apps/mobile/dist` is tracked in Git because the Cloudflare Worker serves it
 * as static assets and the Worker's dashboard build has no build command we can
 * see or trust. That trades one failure mode (a deploy with no assets, which is
 * what produced the live 500 / white screen) for another: a `dist/` that no
 * longer matches `src/`. Shipping stale assets is worse than a 500, because the
 * app loads and silently runs old code.
 *
 * This script is the guard. Two independent checks, both cheap:
 *
 *   1. **Shape.** index.html exists, has a `#root` mount point, and references
 *      bundle files that are present on disk. A half-finished export, or one
 *      whose `_expo/static` directory was lost, fails here.
 *   2. **Freshness.** The bundle records a fingerprint of the inputs it was
 *      built from (`dist/.build-fingerprint`, written by `npm run build`). This
 *      check recomputes that fingerprint from the working tree and compares.
 *
 * A content hash, not modification times. The first version of this script
 * compared mtimes, passed locally, and then failed in CI with "source changed 0
 * min after the last build" — `git checkout` stamps every file at checkout time,
 * so on a fresh clone the source is always newer than a committed asset. mtimes
 * describe the checkout; the hash describes the code.
 *
 * Hashing the *export itself* would not work: Expo's output is not
 * byte-reproducible (asset/file names carry content hashes that vary between
 * runs). Hashing the *inputs* answers the question that matters — "was this
 * export produced from the current source?" — and a rebuild always satisfies it.
 *
 * Exit code 1 means: run `npm run build` and commit the result.
 */
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { computeFingerprint } from './build-fingerprint.mjs';

const ROOT = process.cwd();
const DIST = join(ROOT, 'apps/mobile/dist');
const problems = [];

const mtime = (p) => {
  try {
    return statSync(p).mtimeMs;
  } catch {
    return 0;
  }
};

// ── 1. Shape ────────────────────────────────────────────────────────────────
let html = '';
try {
  html = readFileSync(join(DIST, 'index.html'), 'utf8');
} catch {
  problems.push(
    'apps/mobile/dist/index.html is missing. The Worker would deploy with no assets (HTTP 500 on every request). Run `npm run build`.',
  );
}

if (html) {
  if (!/<div id="root">/.test(html)) {
    problems.push('index.html has no <div id="root"> — this is not the Expo web shell.');
  }
  // Every script/stylesheet the shell references must exist on disk, or the
  // page loads blank: the exact symptom this whole check exists to prevent.
  const referenced = [...html.matchAll(/(?:src|href)="(\/_expo\/[^"]+)"/g)].map((m) =>
    m[1].replace(/^\//, ''),
  );
  if (referenced.length === 0) problems.push('index.html references no /_expo/ assets.');
  for (const asset of referenced) {
    if (mtime(join(DIST, asset)) === 0)
      problems.push(`index.html references ${asset}, which is not in dist/.`);
  }
  console.log(`export: index.html + ${referenced.length} referenced asset(s) present`);
}

// ── 2. Freshness ────────────────────────────────────────────────────────────
const FP_FILE = join(DIST, '.build-fingerprint');
let recorded = '';
try {
  recorded = readFileSync(FP_FILE, 'utf8').trim();
} catch {
  problems.push(
    'dist/.build-fingerprint is missing — this export was not produced by `npm run build`, so nothing proves which source it came from. Run `npm run build`.',
  );
}

if (recorded) {
  const { fingerprint, fileCount } = computeFingerprint(ROOT);
  if (recorded !== fingerprint) {
    problems.push(
      `dist/ is stale: it was built from a different source tree.\n` +
        `      committed build: ${recorded.slice(0, 16)}…\n` +
        `      current source : ${fingerprint.slice(0, 16)}…  (${fileCount} input files)\n` +
        `      Run \`npm run build\` and commit apps/mobile/dist.`,
    );
  } else {
    console.log(
      `export: built from the current source (${fileCount} input files, ${fingerprint.slice(0, 12)}…)`,
    );
  }
}

// ── 3. Weight ───────────────────────────────────────────────────────────────
/*
 * The gate that was missing.
 *
 * `apps/mobile/dist` is what a customer downloads before seeing anything. It
 * shipped for weeks with 19 icon-font families while the app imported exactly
 * one (`Ionicons`): 3,971 KB of TTFs, of which 380 KB could ever be drawn.
 * Nothing caught it, because every existing check asked "is dist current?" and
 * none asked "is dist *lean*?" — a stale bundle and an obese one fail the same
 * way in a browser and look identical on disk.
 *
 * The budgets are measured, not guesses: they are today's numbers rounded up a
 * little. They may only go down. Raising one is a deliberate edit a reviewer
 * sees, which is the point — the last time nobody had to see it, 3.5 MB of dead
 * glyphs shipped to phones on 4G.
 */
const WEIGHT_BUDGET = {
  /** Icon-font families. One is used (Ionicons); a second means an import crept back to the barrel. */
  fonts: 1,
  /** KB of .ttf in dist. Ionicons is ~384 KB. */
  fontKb: 420,
  /**
   * KB of JS.
   *
   * History: 7,087 KB before the icon-font fix, 6,672 KB after it, 6,788 KB
   * with the ZaffID work, 6,926 KB with the React Compiler on, 7,197 KB with the
   * staged product imagery, 6,901 KB after the December dependency refresh.
   *
   * The compiler costs **+138 KB raw (+2.0%)** and is the only raise here that
   * was bought rather than absorbed. It is deliberate: the app carried 250
   * `useCallback` + 89 `useMemo` sites because the compiler was off, all 243
   * source files compile clean under it, and Meta measures ~12% faster initial
   * load. Paying 2% of download for that is the right trade — but it is still a
   * raise, which is why this comment exists and a reviewer sees it.
   *
   * 7,018 KB — the Explore hub (2026-11-27). This is a **screen, not a library**:
   * the founder's nine-section premium IA replaced a four-door list with a full
   * discovery surface (231-line screen + 224-line stylesheet + two bundled hero
   * photographs, which cost 423 KB of *assets*, not JS). No dependency was added;
   * `git diff apps/mobile/package.json` is empty for that change. The raise is
   * the smallest honest one that fits the code the brief asked for, and the
   * i18n side was paid for by deleting 8 duplicate keys before this number was
   * touched.
   *
   * 7,045 KB — code splitting (2026-11-27). `React.lazy` moved 22 screens into
   * their own chunks, which costs ~5 KB of duplicated module-header glue in the
   * main chunk. The trade is not a wash and the numbers are the reason: the main
   * entry chunk went 7,030 -> 6,571 KB (-459 KB, -6.5%), so a cold start parses
   * 6.5% less JavaScript before first paint. The files that grew are the ones
   * nobody has downloaded yet.
   *
   * **This budget now measures the total, and total is no longer the number that
   * matters.** The number that matters is the entry chunk, checked separately
   * below — a future growth in a *lazy* screen must not be able to hide inside a
   * total that has 470 KB of slack in it.
   *
   * 7,060 KB — the Explore hub becomes a real services surface (2026-11-27).
   *
   * This one is worth being precise about, because it is the kind of raise the
   * note below exists to forbid. It is **not** a library: `package.json` gained
   * no dependency. What it is, measured:
   *
   *   +140 translation strings   35 new keys x 4 locales (en, hi-Latn, hi, mwr).
   *                              Content, and the reason Hinglish no longer shows
   *                              four blanks on the two biggest cards.
   *   +6 sections                Services grid, Move chips, Print, Eco return.
   *   +1 animation module        `SectionReveal`, which the tab pays for once.
   *
   * The entry chunk moved 6,571 -> 6,590 KB (+19). Explore is a tab root and stays
   * eager on purpose: a tab one tap from a cold start must not show a spinner.
   *
   * 7,080 KB — Buy Again and Morning Essentials on Home (2026-11-26).
   *
   * Same rule, same answer: no dependency was added. What the +20 KB is, measured
   * against the 6,590 KB entry chunk:
   *
   *   +2 rails                  BuyAgainRail + MorningEssentialsRail, both eager
   *                             because they render above the feed's first card —
   *                             lazy-loading them would blank the top of the
   *                             screen a customer opens the app on.
   *   +1 empty shelf            `HomeEmptyShelf`, extracted out of the screen.
   *   +16 strings               4 keys x 4 locales, minus 2 dead ones removed.
   *   -0 libraries              `package.json` is unchanged by this round.
   *
   * The rails reuse `expo-image`, `Ionicons` and the shared token module, all of
   * which were already in the entry chunk.
   *
   * 7,082 KB — the rail renames itself instead of vanishing (2026-11-26).
   *
   * +2 KB, and again not a library: `useBreakfastRail` replaces `useMorningWindow`
   * (a phase instead of a boolean, so the rename can happen on screen), and three
   * new strings x 4 locales land in the entry chunk because Home is the first
   * screen. The closed state adds no dependency at all — it reads `stores.is_open`,
   * which the header was already rendering for the shop cards.
   *
   * 7,088 KB — the rider's live map (2026-11-26).
   *
   * +6 KB, measured, and the split was done first — this is the residual, not the
   * whole feature:
   *
   *   - `LiveRouteMap` (since renamed `ZaffMap.tsx`; the `LiveRouteMap` screen
   *     wrapper is gone) itself is **not** in the entry chunk. It is
   *     `React.lazy`'d and ships as its own 44 KB chunk, loaded only when a rider
   *     actually has an assignment. Adding it eagerly moved the entry chunk by
   *     17 KB; the gate rejected that and was right to.
   *   - +3 KB  `mapHtml.ts` (now `features/map/zaffMapHtml.ts`) — the page
   *            builder. Stays eager because the screen imports it for types and
   *            the CSP string; it is pure string work with no dependency.
   *   - +1 KB  one new string x 4 locales (the "no location" fallback).
   *   - -0     no dependency added: `react-native-webview` was already in the
   *            tree and in every shipped APK.
   *
   * The tile server was OpenStreetMap's public one for the pilot — `OSM_TILE_URL`
   * in `features/map/zaffMapConfig.ts`, still the fallback; the template is now
   * `EXPO_PUBLIC_ZAFFMAP_TILE_URL` when set. Either way it is a hosted tile
   * service, not a library, so it costs nothing in this bundle.
   *
   *   - +1 KB  the honest category (Zaff Fresh rail fix). `isProduceProduct` adds
   *            name matching, the loader stops inventing 'Groceries', and
   *            `filterCatalogue` guards `''.includes('')`. Same three files, no
   *            dependency — the comment is what grew.
   *
   *   - +99 KB the founder's Explore (2026-12-10): a hub plus three verticals
   *            (Move, Pros, Meds), their seed data, and copy in four locales.
   *            Itemised, because "the bundle grew" is not an argument:
   *              · 54 KB — the four screens, emitted as their own chunks
   *                (`ExploreScreen` 18, `ZaffMoveScreen` 14, `ZaffMedsScreen` 12,
   *                `ZaffProsScreen` 10). All four are `React.lazy`, the hub
   *                included — see `withTabFallback`.
   *              · ~27 KB — `exploreSeed`/`exploreLogic`, pulled by the hub
   *                chunk, not the entry (it used to be in the entry; that was the
   *                6680 KB failure and why the hub went lazy).
   *              · ~18 KB — ~150 new dictionary keys × 4 locales (en, hi, mwr,
   *                hi-Latn), which is the cost of the screens being translatable
   *                at all rather than hardcoded English.
   *            No dependency was added: icons are Ionicons, images are webp in
   *            `assets/`, and `expo-image-picker` was already in the tree.
   *
   *   - +1 KB  review fixes on the above: three fare-basis keys × 4 locales (the
   *            basis line moved into the dictionary so its money goes through
   *            `formatINR`), and the quote now carries integer paise.
   *
   *   - +2 KB  attachments that actually arrive: `RequestIt` gains a base64 → bytes
   *            decoder and the presigned R2 PUT, and Zaff Meds asks the camera for
   *            permission before launching it. No dependency; the upload reuses the
   *            existing `r2-presign-upload` function with a new `customer_request_photo`
   *            purpose. Growth is in the lazy `RequestIt` chunk, not the entry.
   *
   * The entry chunk — the number a cold start parses — is unchanged by that: the
   * Explore subtrees stay behind `React.lazy`, and the 11 dictionary keys this pass
   * stopped needing were deleted rather than left to pay rent.
   *
   *   - +1 KB  Home reads every active store, not `activeStores[0]`. The page is a
   *            merge (cheapest listing per product, produce first) with a second
   *            RPC loop. This is the fix for **the Zaff Fresh rail never
   *            appearing**: the first store by creation order carried zero
   *            produce, and the godown that had eight fruits was third.
   *            No dependency; growth is in the eager Home chunk because that is
   *            the screen a cold start opens on.
   *
   *   - +3 KB  the catalogue gets its pictures. Eleven of sixteen live products
   *            had `image_url = null`, so their card was an emoji: a 🧂 where the
   *            Tata Salt bag belongs. Five photographs are now bundled — one
   *            produce shot (watermelon, which had no vocabulary entry at all) and
   *            four pack shots for the branded SKUs — and all of them ride the
   *            eager Home chunk, because Home is what a cold start opens on and an
   *            image source cannot be lazy-loaded (it would flash the emoji first).
   *
   *            The cost is module registration, a few hundred bytes an asset, not
   *            the image bytes themselves — those ship as separate files. Zero
   *            dependencies added. This is why `packArtIndex.ts` keeps its word
   *            table apart from the `require`s: the matcher is imported by the
   *            test suite, so it must stay free of Metro transforms.
   *
   *            A deliberate exception to "split the bundle instead": an image
   *            source is synchronous by contract. When these move to
   *            `media.zaff-it.in` (see infrastructure/database/notes/
   *            094-product-images.md) the `require`s go and this line comes back
   *            down with them.
   *
   * Raised 6,905 → 6,953 for the merchant photo flow, and the raise is only
   * allowed because the bytes are *not* in the entry chunk: `expo-image-manipulator`,
   * `expo-file-system` and `expo-crypto` (≈48 KB) sit behind the `React.lazy`
   * boundary in `MerchantInventoryScreen`, so a cold start still parses exactly the
   * same entry bundle as before — the 6,402 KB ceiling above is unchanged and is
   * what enforces it. Async bytes cost a merchant 48 KB the first time they add a
   * photo; eager bytes would cost every customer on every launch.
   *
   * Do not raise this again to pay for a library that loads on the critical path.
   * Split the bundle instead.
   */
  /*
   * 6,989 → 6,997 for the Explore rebuild: the header is its own component now
   * (source-over duplicate modules cost a little), the three ecosystem cards are
   * full-width rows with an extra text node each, and the empty directory state
   * pulls in the mascot scene. No new dependency.
   */
  /*
   * 6,997 → 7,006 for the loose catalogue (migration 100): 37 `require()` entries
   * in `looseArt.ts`, so 37 asset records — path, content hash, dimensions, scale —
   * land in the bundle. The 588 KB of photographs are separate hashed files and
   * cost the JS nothing; this is the registry, ~250 B per SKU. A lazy import is not
   * an option here: `catalogueArtFor` runs during render, so a deferred table shows
   * the emoji on the first frame and swaps to the photo after, which is worse than
   * either state. No new dependency.
   */
  /*
   * 7,006 → 7,020 for the mixed feed shapes (`FeedStyleSlots.tsx`): the deals
   * 2×2, the one-line restock list, the collection card and the featured pick,
   * plus their seven phrase-catalogue entries in three languages. No dependency
   * was added — this is ~14 KB of our own components, and the alternative is a
   * four-hundred-row catalogue that renders as one identical card.
   *
   * 7,021 for the store-card truncation fix (a `numberOfLines` + two style
   * properties); measured, not estimated, and the entry chunk is unchanged.
   *
   * 7,024 for the approved chrome: the espresso dock palette and the sticky
   * pill's crescent saddle (a pure geometry module, an SVG path and the shared
   * `dockTheme`), plus the three-column card. No dependency was added —
   * `react-native-svg` was already in the entry chunk via the dock — so this is a
   * few KB of our own code for the components on screen on every route.
   */
  /*
   * 7043 -> 7071 for the smart search system (2026-11-26). The bar was one file
   * that opened with the placeholder and closed with a chip row; it is now a glass
   * capsule with an aurora rim, four pills with real counts, a suggestion panel and
   * a reworked Ask Zaffy card, plus 19 new strings in each of four dictionaries.
   * +28 KB is the copy and the three components; nothing here is a dependency.
   * The numbers to watch when this grows again are the entry budget below and the
   * per-route lazy loading in AppNavigator, not this total.
   */
  /* 7,112 -> 7,114: the two home sections extracted out of `HomeHeader`
   * (`ShopByCategorySection`, `StoresNearbySection`) and the four localised store
   * strings. Three modules cost a little more than one; the file they left went from
   * 725 to 581 lines, which is the trade. */
  /* 7,114 → 7,119: offer selection. `beats` is no longer "cheaper wins" — it scores
   * price, promise and trust (see `docs/ZSCFE-MAPPING.md`), and the four new a11y
   * strings live in all four dictionaries. Everything else this turn *shrank*: the
   * replace-basket modal that was written twice is one shared dialog, which is why
   * the total only moves 5 KB. */
  /* 7,119 → 7,122: the home tier stack. `SAME_DAY_CATEGORIES` and its art map used
   * to be reachable only through the lazy ShopByCategory route; the section that
   * renders above the fold now needs them, plus three tier labels in four
   * dictionaries. Measured +4 KB total. */
  /* 7,122 → 7,221: whole-UI language coverage (2026-11-26). Roughly 250 source
   * strings that had no entry in the phrase catalog — wallet, orders, invoices,
   * services, auth, the home hero carousel — now carry Hindi, Hinglish and Marwari
   * alongside the English key. Devanagari is three bytes per character in UTF-8, so
   * a long sentence costs ~300 bytes per language before it is minified: this is
   * *content*, not a dependency, and it is what "poora UI translate" actually
   * weighs. Measured 7,221, no slack. If it grows again the fix is to split the
   * catalogs per language behind a lazy import, not to raise this number twice. */
  /* 7,221 → 7,247 (2026-11-26, second pass): the a11y labels, the native
   * Alerts/share sheets and the 58 sentence templates those needed. +26 KB. */
  /* 7,247 → 7,248 (2026-11-26, third pass): the assurance strip's three claims
   * ("100% Original", "25-30 Min Drop", "Mandi Pricing") came out of HomeHeader
   * and into four dictionaries. Three short strings × 4 languages, +1 KB. The
   * English-only badge row was the last visible English on the Hindi home feed.
   * 7,248 → 7,249: the LIVE / COMING SOON service-chip rows in the same pass.
   * 7,249 → 7,255 (2026-11-26, fourth pass): the search field's eight rotating
   * placeholders × four languages = 32 short lines, and they are entry code
   * because SearchBar is on the first screen. +6 KB of curated copy, no code.
   * 7,255 → 7,256: the same pass, after the lint fix moved two `Animated.Value`s
   * from refs to state initialisers. Rounding, not a dependency.
   * 7,256 → 7,257: the category-page banner registry (one `require` table and two
   * aspect-ratio helpers). The creatives themselves are assets, not JS.
   * 7,257 → 7,258: the same registry's prefix match, so a tile that opens by
   * name ("Fruits & Veggies") and a deep link by slug ("fruits") share a creative. */
  /* 7266 -> 7419 (2026-12-26): the session's admin work, measured rather than guessed.
   *   · the vertical queue (laundry + medicine) and its transition table
   *   · the three Shield queues on the COD Vault — shortfalls, appeals, live blocks —
   *     with their parsers, hooks and copy in four locales
   *   · the rider's cash shortfall line
   * Every byte of that is operator-facing and now lives in chunks, not the entry: the
   * entry budget above fell by 273 KB in the same change. Raised to the measured total
   * with slack 0, so the next addition still has to argue for itself. */
  jsKb: 7552, // +58 KB 2026-11-26: the live delivery map, measured, no dependency. +8 KB of it is the tracking card, which is now its own `React.lazy` chunk (`RiderTrackCard-*.js`) — the rest is the ZAFFMAP page builder (`features/map/zaffMapHtml.ts`, ~7 KB: the page, the CSP, the rider mover, the distance chip) plus the rider screens that were built but never rebuilt into `dist` for three rounds. The builder sits in `__common` because three lazily-loaded screens share it; the next honest win is a dynamic import inside `ZaffMap`, and the note is here so it is not rediscovered. // +8 KB 2026-11-27: the payment-verification client (core/api/payments.ts, on the Pay path so it cannot be lazy) and the "confirming with the bank" string x 4 dictionaries. No new dependency. // +10 KB 2026-11-26: the server-side checkout quote (139) — the quote client (features/checkout/quote.ts), the extracted order-submit flow and the refused-charge notice. Content, not a dependency, and it cannot be lazy: it is the code that runs when a customer taps Pay, so lazily fetching it would mean a spinner between the tap and the request. +18 KB 2026-11-26: seller plans & trial (137) — plan ladder sheet (lazy) + 32 strings x 4 dictionaries + the dashboard Plan card. // +8 KB 2026-11-26: seller commission on the Settlements card (see ENTRY_KB_BUDGET's note) — the same bytes appear in the entry chunk and the export total. // +1 KB 2026-11-26: the cart's savings line goes through the phrase catalog in four languages ("You save {x0} on delivery") instead of an English template literal — content, not a dependency. // +1 KB 2026-11-26: the intent-level tracking wrappers (search pairs itself with search_no_results) // +3 KB 2026-11-26: core/analytics (event schema + bounded buffer) is imported by App.tsx's app_open // +1 KB 2026-11-26: core/logging/sentrySink.ts — crash reporting with no dependency (Sentry's store endpoint over fetch) // +1 KB 2026-11-26: core/logging/logger.ts (one seam + phone redaction) is reached from every screen that used to call the console // +2 KB 2026-11-26: Under ₹99 and Daily Essentials rails (railBuilders.ts) are reachable from the home header, so they are in the entry graph // +24 KB 2026-11-26: merchant self-serve catalogue — 30 strings x 4 dictionaries (Devanagari/Hinglish/Marwari) plus the lazily-split AddProductSheet chunk. The strings cannot be lazy: the customer build reaches the merchant persona through the workspace switch, so the dictionary is shared by construction.
  /*
   * 7,024 → 7,043 for the sticky pill's split and its quote layer:
   *
   *   - the pill is now six files instead of one (shell, thumbnails, summary,
   *     totals, CTA, container), which costs a little more than the inline version
   *     because each module carries its own small runtime wrapper;
   *   - `cartQuote` (the `cart-preview` mapping and the basket signature),
   *     `cartQuoteStore` and `useCartQuoteSync` are new, and they are in the entry
   *     chunk by necessity: the pill floats over every browsing screen, so there is
   *     no lazy boundary that would keep them out of a cold start;
   *   - `cartValidity`, `cartPillRules` and `overlayPresence` are pure and small.
   *
   * No dependency was added — `npm ls` is unchanged; `react-native-svg` and the
   * icon font were already in the entry chunk. This is our own code for the one
   * piece of chrome that is on screen on every route.
   */
};
const BUNDLE = { fonts: [] };
const walkDir = (dir, out = []) => {
  let entries;
  try {
    entries = readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) walkDir(full, out);
    else out.push(full);
  }
  return out;
};
const distFiles = walkDir(DIST);
for (const f of distFiles) if (f.endsWith('.ttf')) BUNDLE.fonts.push(f);
const fontKb = Math.round(BUNDLE.fonts.reduce((n, f) => n + statSync(f).size, 0) / 1024);
const jsKb = Math.round(
  distFiles.filter((f) => f.endsWith('.js')).reduce((n, f) => n + statSync(f).size, 0) / 1024,
);

/*
 * The entry chunk gets its own ceiling, because it is the only JS a cold start
 * parses before the first pixel. Measured 6,571 KB after code splitting; the
 * ceiling sits just above today's number so a regression in an *eager* import
 * fails here rather than hiding inside the total's slack.
 */
/*
 * Lowered 6,656 → 6,402 (total 7,199 → 6,905) after the dependency refresh: the
expo and dotlottie bumps removed ~297 KB, and the ratchet only goes down. It had
been raised 6,652 → 6,656 for `ProductStage`, the
 * blurred-backdrop product treatment that renders on every tile of the home
 * grid. That is +2 KB of our own code, not a dependency — the import it did pull
 * in (`expo-linear-gradient`, for the bottom fade) was removed and replaced with
 * four static slices precisely to keep this number small. The budget may only go
 * down from here; the next eager growth fails again.
 */
/*
 * Raised 6,402 → 6,410 with the merchant photo flow, and this one is a genuine
 * eager cost: eleven new sentences × four languages in the phrase catalogue
 * (`i18n/phrases/ops.ts`), because the dictionary is looked up at render time for
 * whichever language is active — translating a refusal cannot be lazy without
 * making the merchant wait for a fetch to read why their photo was rejected.
 *
 * +8 KB of copy is not the "+50 KB of library" the comment above warns about, and
 * the three photo libraries themselves remain behind the `React.lazy` boundary.
 */
/*
 * Raised 6,410 → 6,422 for deep links: `expo-linking` was already a dependency
 * but nothing imported it, so its ~10 KB only became real bytes the moment
 * `App.tsx` needed a prefix. It cannot be lazy — a link is resolved before the
 * first screen exists, so the config has to be in the entry chunk. That is the
 * whole cost of `zaffit://` opening the right screen instead of the home screen.
 */
/*
 * Raised 6,422 → 6,426 for the empty breakfast shelf: one card (~2 KB) plus two
 * sentences × four languages in the phrase catalogue. The alternative was leaving
 * the row to vanish when the catalogue has no breakfast items — which is exactly
 * the state the app is in today, and a gap is not a saving.
 */
/*
 * Raised 6,426 → 6,434 for the produce shelf (migration 099): 29 new vocabulary
 * entries — Hindi and English synonyms each — plus ten `require()` entries for the
 * new vegetable art. The word lists are the cheap half of the feature (the rail can
 * dedupe and split fruit from vegetable with no network call) and they have to be
 * synchronous, because a rail that renders its vegetables one round trip late is a
 * rail that flickers. ~8 KB.
 */
/*
 * Raised 6,434 → 6,450 for the same 37 loose SKU photographs. The entry chunk is
 * what a cold start parses, so the honest question is whether the registry belongs
 * there — and it does: the home and Explore rails render loose rows on the very
 * first screen, so the table cannot be behind a route split. 16 KB for 37 real
 * photographs where the alternative is 37 emoji tiles.
 */
/*
 * Raised 6,450 → 6,464 for the same feed shapes. The four blocks render on the
 * home route itself, so there is no lazy boundary to move them behind — a
 * `React.lazy` here would show a blank gap in the middle of the feed on every
 * cold start, which is worse than the 14 KB.
 *
 * 6,464 → 6,467 for the dock/pill redesign. The same argument applies with less
 * room to argue: the dock is rendered by the tab navigator on *every* route and
 * the pill is drawn above the feed on Home, so there is no lazy boundary at all —
 * the choice is 3 KB or a chrome-less first frame. It is code (a path builder, a
 * palette and the saddle), not a dependency; `npm ls` is unchanged by this
 * commit.
 *
 * 6,468 → 6,486 for the same reason the pill's weight went up: the pill's pieces
 * are separate modules now, and the quote layer (`cartQuote`, `cartQuoteStore`,
 * `useCartQuoteSync`) has to be in the first parse because the pill is on every
 * browsing route. The alternative — a lazy quote fetch — would mean the pill shows
 * a local estimate for the first seconds of every cold start, which is exactly the
 * "a number nobody checked" problem this release is fixing. Still no dependency.
 */
/*
 * The entry chunk's history, so the next person can see what spent it.
 *
 *   6486 -> 6514  the smart search system (2026-11-26): the capsule, the pills and
 *                 the suggestion panel are all on the home screen, so they are on
 *                 the cold-start path by definition — there is no lazy route.
 *   6557 -> 6558  the home sections extracted from `HomeHeader` (2026-11-26):
 *                 `ShopByCategorySection` and `StoresNearbySection` are on the
 *                 cold-start path (they are the first screen), so splitting the file
 *                 costs one module wrapper rather than buying anything back.
 *   6552 -> 6557  the delivery-speed menu (2026-11-26): the Kwick / Same Day switch
 *                 moved out of the feed and into the address bar's promise chip, so
 *                 the menu that changes it is on the cold-start path. Net +5 KB for
 *                 the two rows (`DeliveryPromiseMenu`) and the 140ms reveal
 *                 (`MenuReveal`) that both header menus now share — and -56dp of
 *                 feed, which is the point of the move.
 *   6514 -> 6552  the home header's GPS option (2026-11-26): `expo-location` is
 *                 ~36 KB and the address menu that offers "Use Current Location"
 *                 is in the header. Metro's web export inlines dynamic imports, so
 *                 moving the import into a `await import()` did not move a byte —
 *                 tried and measured. 6550 KB is what ships; 2 KB of slack.
 *
 * The rule this budget protects is unchanged: a feature that can live behind a tap
 * should live behind a tap. That is why the wallet, orders and every other heavy
 * screen are lazy routes, and why this file fails rather than warns.
 */
/*
 * 6558 -> 6562 for the offer-selection score (2026-12-09): `offerScore`, `prepEta`
 * and the four a11y keys in four dictionaries are on the cold-start path — the Home
 * feed cannot rank offers it has not loaded. Measured 6560, 2 KB of slack.
 */
/*
 * 6562 -> 6566 for the two-tier "Shop By Category" stack (2026-12-09): it is the
 * third block on the first screen, so it cannot be a lazy route, and it pulls the
 * Same Day tile metadata into the entry chunk. Measured 6565, 1 KB of slack.
 */
/* 6,566 → 6,664 (2026-11-26): the same coverage batch lands in the entry chunk
 * because `LocalizedText` is entry code, so the catalog it reads is too. Measured
 * 6,664. The split described above is the way back down. */
/* 6,695 → 6,696 (2026-11-26, third pass): the assurance-strip strings above.
 * 6,696 → 6,703 (2026-11-26, fourth pass): the search placeholders, same reason —
 * the copy lives in the entry chunk because the search bar does. */
// 6703 -> 6706 (2026-11-26): the two new rails and their dictionary keys land in
// the cold-start chunk. Deliberate: both are pure array filters over rows the feed
// already holds, so the honest trade is +3 KB of code against zero extra queries.
// 6706 -> 6708 (2026-11-26): the crash transport is imported by App.tsx at boot,
// so it is genuinely cold-start code — lazy-loading it would mean the first error a
// user hits is the one we cannot report. 2 KB is the honest price of seeing crashes
// on a release build at all.
// 6708 -> 6711 (2026-11-26): the analytics seam is cold-start code because `app_open`
// fires at boot. Lazy-loading it would mean the first session that matters — the cold
// one — is the one we cannot measure. 3 KB for the vocabulary and a bounded buffer.
/* 6711 -> 6566 (2026-12-26): the seven admin screens and the rider tree moved out of
 * the entry into their own chunks. The bytes did not disappear — they are still in
 * dist/ (the total below went up accordingly) — but a shopper no longer parses an
 * approvals form, a vault, a coin console or fifteen rider screens before the home
 * screen paints. `roles` decides the root one authenticated query after boot, so
 * whoever needs those chunks fetches them inside their own session, behind the same
 * cream fallback every other deferred route uses.
 *
 * That is -273 KB (-4%) of cold-start parse, which is the number this whole check
 * exists for. */
/* +14 KB 2026-11-26: same change — the shared dictionary is parsed first by every
   cold start, and four languages of 30 merchant strings is 14 KB of entry, not a
   dependency that can be split out. */
const ENTRY_KB_BUDGET = 6640; // +12 KB 2026-11-26: the shared ZAFFMAP page builder (see JS_KB_BUDGET's note) — the tracking card itself was split out of the entry chunk rather than counted here, which is why this raise is 12 KB and not 20. // +6 KB 2026-11-27: the same verification client plus the confirming string in the entry graph (see JS_KB_BUDGET's note). // +10 KB 2026-11-26: the checkout quote client (139) is in the entry graph because it is on the Pay path. See JS_KB_BUDGET's note. // +14 KB 2026-11-26: seller plans & trial (137) — the Plan card on the merchant dashboard plus 32 strings x 4 dictionaries for the Plan & trial sheet. The sheet itself is React.lazy; the strings cannot be, because the customer build reaches the merchant persona through the workspace switch and therefore shares one dictionary.
// Previous: 6586 for the Settlements card's commission explainer (8 strings x 4 dictionaries).
const entryKb = Math.round(
  distFiles.filter((f) => /\/index-[^/]+\.js$/.test(f)).reduce((n, f) => n + statSync(f).size, 0) /
    1024,
);
if (entryKb > ENTRY_KB_BUDGET) {
  problems.push(
    `the entry chunk (what a cold start parses first) is ${entryKb} KB, budget ` +
      `${ENTRY_KB_BUDGET} KB. This is the number that matters — move the import to a ` +
      `React.lazy route rather than raising this.`,
  );
}

if (BUNDLE.fonts.length > WEIGHT_BUDGET.fonts) {
  problems.push(
    `${BUNDLE.fonts.length} icon-font families in dist/, budget ${WEIGHT_BUDGET.fonts}: ` +
      `${BUNDLE.fonts.map((f) => f.split('/').pop().split('.')[0]).join(', ')}\n` +
      `      Something imported from the '@expo/vector-icons' barrel instead of ` +
      `'@expo/vector-icons/Ionicons'. The barrel pulls every family into the web export.`,
  );
}
if (fontKb > WEIGHT_BUDGET.fontKb) {
  problems.push(`dist/ ships ${fontKb} KB of fonts, budget ${WEIGHT_BUDGET.fontKb} KB.`);
}
if (jsKb > WEIGHT_BUDGET.jsKb) {
  problems.push(
    `dist/ ships ${jsKb} KB of JS, budget ${WEIGHT_BUDGET.jsKb} KB. ` +
      `Find the added dependency before raising this number.`,
  );
}
console.log(
  `export: weight ${jsKb} KB JS + ${fontKb} KB fonts (${BUNDLE.fonts.length} family/ies)`,
);

// ── Result ──────────────────────────────────────────────────────────────────
if (problems.length > 0) {
  console.error('\nverify-export: FAILED');
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}

console.log('verify-export: OK — dist/ is complete and current');
