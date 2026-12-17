# Performance — measured, not asserted

**Date:** 2026-12-15 · **Branch:** `arena/565f9ef2-zaff-it-v2` · **Bundle measured:** `apps/mobile/dist`

Every number in this document came out of this repository, in this sandbox, with the commands in
[Reproducing the numbers](#reproducing-the-numbers). Where something could not be measured here it is
marked **not measured** with the reason — not rounded up into a claim.

---

## 1. What was wrong

The web export was served as **one 6.6 MB JavaScript file**. Not "the app is a bit heavy" — a single
blocking chunk that every visitor had to download, parse and evaluate before the first screen could
paint, on the phone this app is for. Route-level splitting existed in the code (`React.lazy` on 25
screens, and chunks for `RiderApp`, `WalletScreen`, admin screens were being emitted) but it was
undone by two imports:

| Finding                                | Bytes inside the entry chunk           | Why                                                                                                                                                         |
| -------------------------------------- | -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `lucide-react-native` barrel import    | **2 284 KB (34 %)**                    | 5 files imported 14 icons from the package root. Metro has no tree-shaking, so every icon in the library shipped.                                           |
| Merchant console imported eagerly      | ~350 KB                                | `BusinessTabs` + six merchant screens + `StaffDock` were statically imported into the _customer_ entry, for a tab most shoppers never see.                  |
| dotLottie player `require`d at boot    | 157 KB JS + **1 833 KB WASM**          | `configureDotLottieWasm()` ran from `App.tsx` to assign a URL, pulling the player in; the renderer then fetched 1.8 MB of WebAssembly to animate a sparkle. |
| 132 PNG/JPEG images, unoptimised       | 4 041 KB total, 1 803 KB on first load | Designer exports copied verbatim: 256×256 category tiles at ~80 KB each.                                                                                    |
| No immutable caching for hashed assets | —                                      | `run_worker_first` was off, so the assets binding answered everything with `max-age=0, must-revalidate` and the Worker's headers never ran.                 |

Composition of the entry chunk, measured from a `--dump-sourcemap` build (bytes attributed per
original source by decoding the source map, not by counting occurrences):

```
2284 KB  34.4%  node_modules/lucide-react-native
1675 KB  25.3%  apps/mobile/src        (of which ~820 KB is i18n copy: hi, mwr, hi-Latn, en, phrases)
 649 KB   9.8%  node_modules/react-native-reanimated
 311 KB   4.7%  node_modules/react-native-web
 277 KB   4.2%  node_modules/react-native-gesture-handler
 204 KB   3.1%  node_modules/react-dom
 157 KB   2.4%  node_modules/@lottiefiles/dotlottie-web
 126 KB   1.9%  node_modules/@supabase/auth-js
```

---

## 2. What changed

One commit per unit, each measured on its own.

### 2.1 Icon imports: barrel → per-icon modules (`lucide-react-native`)

`import { ArrowRight, Scale, Wallet } from 'lucide-react-native'` becomes three deep imports from
`lucide-react-native/icons/*`. The package already publishes per-icon modules with an `exports` map;
the visual output is identical because it is the same icon modules, only resolved individually.

### 2.2 The merchant console is deferred, not just gated

`BusinessTabs` is now `React.lazy` + `withRouteFallback`, like every other explicit-intent screen. The
role check that decides whether the tab exists at all is untouched — this only decides when its bytes
arrive.

### 2.3 Lottie: connection- and device-gated, loaded on demand

`LocalLottie.web.tsx` no longer `require`s the player at module scope (dynamic `import()` → its own
chunk), and never starts before the page is idle. `core/platform/lottieAffordability.ts` decides
whether the 1.8 MB WASM renderer is worth it at all:

- skip when `saveData` is set, or `effectiveType` is `slow-2g`/`2g`/`3g`, or the measured downlink is
  under 1.5 Mbps;
- skip when `navigator.hardwareConcurrency < 4` — compiling 1.8 MB of WebAssembly on a two-core phone
  cost **~1.1 s of blocking time** in the measurement, to animate a sparkle;
- otherwise start after `load`, inside `requestIdleCallback`.

Every Lottie in this app is decorative and sits on a gradient that already looks correct on its own,
so skipping is invisible; the ten tests in `__tests__/lottie-affordability.test.ts` pin that policy.

### 2.4 Images: PNG/JPEG → WebP (`scripts/optimize-images.mjs`)

`sharp` (devDependency) encodes a WebP sibling next to each raster in `apps/mobile/assets/**`, and the
`require()`s point at it. Originals stay in the tree — `app.json` still needs `icon.png` /
`adaptive-icon.png`, and a designer's export stays the source of truth. Measured conversion:

```
31 files · 2.79 MB → 0.76 MB  (73 % smaller)
category tiles        65–91 KB → 4–10 KB each   (89–94 %)
zaffy-mascot.png     189 KB → 35 KB
splash-logo.png      331 KB → 84 KB
banner-festival.jpg  147 KB → 76 KB
```

The mascot's transparency requirement survived the format change; the test that checks it now reads
the WebP alpha flag instead of the PNG colour type (`__tests__/ask-zaffy-banner.test.ts`).

### 2.5 Caching and headers that never ran

`wrangler.jsonc` had no `run_worker_first`, so **Workers Static Assets answered asset requests itself
and `worker/index.ts` was never invoked for them**. Two consequences, both proved with
`wrangler dev` before the fix:

- every response — entry chunk, images, icon font — carried `Cache-Control: public, max-age=0,
must-revalidate`;
- the security headers (CSP, HSTS, `X-Frame-Options`, `nosniff`) applied to the HTML fallback only,
  not to JS, images or fonts.

`run_worker_first: true` makes the Worker the entry point; it forwards to `env.ASSETS.fetch()` and
sets headers on the way back. `cacheControlFor()` then applies `immutable` to anything content-hashed
(`/_expo/static/**`, `name.<hash>.ext`, `name-<hash>.ext`), one day to stable files (`/fonts/**`,
icons, manifest), and `no-cache` to HTML. Verified with `curl -D-` against `wrangler dev`:

```
/                                    → Cache-Control: no-cache
/_expo/static/js/web/index-491a….js  → Cache-Control: public, max-age=31536000, immutable
/assets/assets/banner-festival.….webp → Cache-Control: public, max-age=31536000, immutable
/fonts/noto-sans-devanagari.woff2    → Cache-Control: public, max-age=86400
/CustomerTabs/HomeTab (SPA fallback) → Cache-Control: no-cache
```

**Not measured:** the browser-level saving of the caching change. It only shows on a second visit
against the real edge (Cloudflare's own edge cache sits in front of the Worker), and this sandbox has
no HTTPS egress. What is proven is the header the browser will receive.

### 2.6 Locale dictionaries: one language in the bundle, the rest on demand

`i18n/index.ts` imported all four locale files statically, so every visitor parsed
Hindi (177 KB), Marwari (166 KB) and Hinglish (60 KB) — three languages they cannot
read — inside the entry chunk. A session uses one.

English stays eager (it is the master copy and the fallback for a missing key); the
other three are per-language chunks behind `import()`. `getTranslation` stays
synchronous — it answers with the loaded dictionary or English, so 200 call sites
were untouched — and `loadLanguage()` caches both the result and the in-flight
promise, because three pickers (splash, login, account) can ask at once.

The new `LocaleGate` holds the first render on the app's cream ground until the
device's language is resident, and the fetch starts at mount, in parallel with the
rest of boot: a Hindi customer must not watch an English splash while Hindi
arrives. The pickers `await loadLanguage()` _before_ committing a switch, so the
screen never blinks through English on the way to Marwari. A failed chunk is not
cached as a failure — it leaves English readable and can be retried.

**This is a parse and memory win more than a download win.** Devanagari compresses
extremely well in brotli, so the entry fell 401 KB raw but only 38 KB on the wire.

While verifying this on screen, a separate defect surfaced: the search field's
placeholder rendered as ▯▯▯ boxes in Hindi, because the typography scale names a
Latin family and the placeholder was the one string not passed through the Indic
font layer. `AuroraSearchField` now appends the Devanagari face to the field's
family (web only — React Native has no fallback lists). Screenshot-verified.

### 2.7 Phrase catalogue: derived per-language bundles

The other half of the translation weight was the phrase catalogue — every string
as `'English source': { hi, 'hi-Latn', mwr }`, composed at module scope so a screen
could translate a literal like `'Out of Stock'` without anyone hand-wiring a key.
That shape is right for a translator and wrong for a bundle: **~320 KB** of three
languages in the entry chunk, next to the dictionaries §2.6 already split.

The interleaved files stay the single source of truth; `scripts/gen-phrase-bundles.mjs`
derives one bundle per language into `phrases/generated/<language>.ts`, loaded by
the same `loadLanguage()` call as the dictionary — so `LocaleGate` covers both and
no screen can render Hindi labels with English phrases. `npm run i18n:bundles:check`
(part of `quality:check`) fails the build when a translator edit has not been
regenerated, which makes drift impossible rather than unlikely. Generated files are
excluded from Prettier and from the emoji ratchet for the same reason: they are
machine copies of already-reviewed copy.

The switch rule moved into the store while doing this: `setLanguage` now awaits the
chunks and only then writes `language`, so all three pickers get "never switch
before it is translated" without repeating the rule — which also kept
`AccountComplianceScreen` inside its file-length budget.

Two existing audit tests moved with the data rather than being silenced: the
delivery-savings check read `phrases/index.ts` as text (it now reads every phrase
file), and the emoji baseline gained `catalog.ts` with the one emoji that used to
live in `index.ts`.

---

## 3. Results

### 3.1 Bundle, from `apps/mobile/dist`

|                              | Before (`0caac12`) | After        | Change                   |
| ---------------------------- | ------------------ | ------------ | ------------------------ |
| Entry chunk, raw             | 6 632 KB           | **3 330 KB** | −50 %                    |
| Entry chunk, gzip -9         | 1 270 KB           | **841 KB**   | −34 %                    |
| Entry chunk, brotli          | —                  | 653 KB       | (what Cloudflare serves) |
| All JS (every chunk)         | 7 408 KB           | 5 335 KB     | −28 %                    |
| dist total                   | 15 MB              | 11 MB        | −27 %                    |
| Images on disk               | 4 041 KB           | 2 584 KB     | −36 %                    |
| First-load images            | 1 803 KB           | **551 KB**   | −69 %                    |
| dotLottie WASM on first load | 1 833 KB           | **0**        | skipped by policy        |

### 3.2 Throttled lab run

Chromium, 9 Mbps down / 3 Mbps up / 40 ms RTT, **4× CPU slowdown** (mid-range Android), medians of
three runs, served with brotli and the production headers. "Tap → usable" is the wall-clock time from
tapping **Get started** on the splash to the home feed being in the DOM.

| Metric                   | Before   | After        | Change          |
| ------------------------ | -------- | ------------ | --------------- |
| First contentful paint   | 3 180 ms | **2 296 ms** | −884 ms (−28 %) |
| Largest contentful paint | 3 344 ms | **2 372 ms** | −972 ms (−29 %) |
| DOMContentLoaded         | 2 733 ms | **1 864 ms** | −869 ms         |
| Long-task blocking time  | 1 696 ms | **1 074 ms** | −622 ms (−37 %) |
| Total transferred        | 5 099 KB | **1 728 KB** | −66 %           |
| JS transferred           | 962 KB   | 677 KB       | −30 %           |
| JS heap after load       | 32 MB    | **17 MB**    | −47 %           |
| Tap → home text in DOM   | 2 459 ms | 2 443 ms     | **flat**        |

The flat last row is the honest weak spot: removing 3.3 MB did not move time-to-home, because that
path is dominated by the home screen's own data round trip to Supabase and by JavaScript evaluation
under 4× CPU throttling, not by static bytes. It is the next thing to attack, and it is listed in §5
rather than glossed over.

---

## 4. Reproducing the numbers

```bash
# Bundle sizes and the budget gate (no browser needed)
npm run build            # exports apps/mobile/dist
npm run perf:budget      # prints the table, exits 1 on a breach

# Image pipeline
node scripts/optimize-images.mjs          # dry run, prints what would be written
node scripts/optimize-images.mjs --write  # writes the .webp siblings

# Headers, exactly as production sees them
npx wrangler dev --port 8788 --ip 0.0.0.0
curl -s -D- -o /dev/null http://127.0.0.1:8788/_expo/static/js/web/index-*.js
```

The throttled lab harness is **not committed**: it needs `playwright-core` + `@sparticuz/chromium`
and a Chromium that can start in this sandbox (see `docs/PREVIEW_SCREENSHOTS.md`). It lives in
`/tmp/tools/perf.mjs` during a session and is rebuilt from that document's recipe. What it does, so it
can be rewritten from this paragraph alone:

1. launch Chromium, 390×844, CDP `Network.emulateNetworkConditions` at `latency: 40`,
   `downloadThroughput: 9 Mbps / 8`, and `Emulation.setCPUThrottlingRate: 4`;
2. `addInitScript` a buffered `PerformanceObserver` for `largest-contentful-paint` and `longtask`
   **before** `goto` — an observer registered after `load` reports no LCP at all;
3. wait for a paint entry before reading (on 4× CPU the `load` event fires _before_ first paint);
4. sum `content-length` from the `response` event for transfer bytes: `transferSize` is 0 without
   `Timing-Allow-Origin`, which is why an earlier version reported "0 KB transferred";
5. tap "Get started", then report time to the home feed's text;
6. median of three runs — the first run is always slower (font cache), so a single run is not a
   number.

---

## 5. What is still on the table

Ordered by estimated win per unit of risk. None of these were done, and none are implied to be done.

1. **`Ionicons.ttf` is 381 KB, uncompressed, on every first load** and only ~135 glyphs are used —
   the largest single asset after the entry chunk. Subsetting is the obvious fix; the risk is
   dynamic icon names (`name={icon}` from data), which a subset can silently blank. Needs an
   inventory of every runtime-constructed name first.
2. **The remaining entry-chunk weight is libraries**, not copy: `react-native-reanimated` (649 KB)
   and `gesture-handler` (277 KB) measured before the splits, plus `react-dom`. Both are used, but
   their web builds are larger than the interactions here need; a web-only preset is worth measuring.
3. **Lottie WASM is still 1.8 MB when it does load.** If the edge does not compress
   `application/wasm`, pre-compressing it (`.br` sibling + Worker `Content-Encoding`) would cut it by
   roughly two thirds for the devices the policy does allow.
4. **Time to home after the tap** — the number that did not move. Prefetching the home feed's first
   page during the splash, and rendering the shell before the data arrives, is where the next second
   is.
5. **No service worker.** A precache of the entry chunk + font would make every repeat visit
   instant, which the immutable headers have now made safe to do.
6. **App icons**: `icon-512.png` and `apple-touch-icon.png` are 152 KB each, PNG, 1024×1024,
   downscaled by the browser to 512. Not on the critical path, but they are the two largest files in
   the export.

### 5b. The image pass of 2026-12-17 — sized to the pixels it is drawn at

`imagesTotalKB 3441 > 2700` and `imageMaxKB 169 > 160` had been failing since the
round-113 slider art landed, with no PR to fix it. `scripts/shrink-images.mjs` now does
what `optimize-images.mjs` could not: it resizes each raster to the largest edge its
*display* can use at 3× density, then re-encodes at quality 86.

| what | before | after | why the cap |
| --- | --- | --- | --- |
| `assets/slider/*` | 387 KB (720 px for a 96 dp thumb) | 70 KB (288 px) | the thumb never exceeds 96 dp |
| `public/icon-512.png` + `apple-touch-icon.png` | 152 KB each, both 1024², both declared `1024x1024` | 22 KB / 4 KB | 512 and 180 are the sizes iOS and Chrome read |
| `public/icon-192.png` | did not exist | 5 KB | the manifest declared a 1024 as a 512 and had no 192 |
| banners and explore heroes | 308 KB (1056–1100 px) | 230 KB (900 px) | full-width cards at 358 dp |
| product and cut-out photographs | 640 px | 512 px | ~150 dp cards |

Measured after the pass: **2545 KB across 168 files**, largest single image **84 KB**.
Budgets lowered to **2600 KB** and **96 KB** in the same commit, so the win is a ratchet.

Full-screen art is deliberately exempt (`splash-*`, the login background, `z-track`,
which is stretched rather than sliced on narrow phones) — softening those is visible.

Originals are in git history; the script skips any file already under its cap, so it is
safe to re-run after a new export.

---

## 6. The gate

`scripts/perf-budget.mjs`, wired as `npm run perf:budget` and appended to `quality:check`. It reads
`apps/mobile/dist` (no browser), prints the table above and **exits 1** when:

| Budget               | Limit    |
| -------------------- | -------- |
| entry chunk, raw     | 4 200 KB |
| entry chunk, gzip -9 | 1 030 KB |
| all JS               | 5 500 KB |
| images, total        | 2 700 KB |
| largest single image | 160 KB   |
| fonts, total         | 520 KB   |

Budgets sit a few percent above the measured values: an ordinary feature passes, a new dependency
does not. Lowering a budget is free; raising one goes in the same commit that needs it, so the diff
records the cost and who accepted it.
