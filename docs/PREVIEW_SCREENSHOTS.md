# Seeing the app while you change it

Every UI claim in this repo used to be unverifiable from inside the repo: "the
dock is a pill", "the page is alabaster", "the badge is terracotta". This sets up
a browser so the export can be photographed, and it is deliberately cheap to
rebuild because `node_modules` is never committed.

## One-time setup (about a minute)

```bash
mkdir -p /tmp/tools && cd /tmp/tools && npm init -y
npm i playwright-core @sparticuz/chromium        # ~70 MB, no CDN downloads at run time
cd - && bash scripts/lib/nss-stub.sh             # writes /tmp/nssstub
```

Why it is assembled this way:

- **`@sparticuz/chromium`** ships a complete Chromium _inside the npm tarball_
  (it targets AWS Lambda). The sandbox has no apt and cannot reach a browser CDN,
  so this is the only way in.
- **`scripts/lib/nss-stub.sh`** builds no-op `libnss3 / libnspr4 / libnssutil3`.
  Chromium links against NSS for TLS trust; this image has no NSS. A headless
  page over `http://` never calls those 37 functions, so stubs are enough. They
  are **not** a browser for HTTPS — do not use this pipeline against real sites.
- **`playwright-core`** is the driver. `playwright` would try to download its own
  browser, which fails here.

## Every time

```bash
cd apps/mobile && npm run build:web && cd -      # ~2 minutes
cd apps/mobile && npx serve dist -l 41207 &      # or any static server on 0.0.0.0
LD_LIBRARY_PATH=/tmp/nssstub node scripts/preview-shot.mjs \
  --url http://127.0.0.1:41207/ \
  --steps 'click=Get started|wait=2500|shot=/tmp/home.png|scroll=900|shot=/tmp/home2.png'
```

Steps understood by the script: `click=<text>` · `type=<text>` · `wait=<ms>` ·
`scroll=<px>` · `shot=<path>` · `text` (dumps the visible text, useful when a
screen is blank) · `goto=<path>` (re-enter on a deep link after onboarding).

`type=` clicks the first visible input and types at 60 ms/key rather than filling
it in one event, because this app debounces search (450 ms in
`useWebCatalogue`) and a one-shot fill would photograph a state no customer sees.

## Screens behind the onboarding gate

`goto=` exists because every customer screen sits behind language → Get started,
and a `goto` before that gate is redirected straight back to it. The pattern that
works:

```bash
LD_LIBRARY_PATH=/tmp/nssstub node scripts/preview-shot.mjs --url http://127.0.0.1:41777/ \
  --width 390 --height 844 --out /tmp/x.png \
  --steps 'click=English|wait=1200|click=Get started|wait=2500|goto=/search?q=maggi%20noodles|wait=5000|shot=/tmp/rail.png|text'
```

For Hindi, the gate's own labels change with the language, so the second click is
`click=शुरू करें`, not `click=Get started`.

## Brand tagline (round 48)

`docs/preview-brand-tagline-{en,hi,mwr}-390.png` are the onboarding screen in
three of the four languages, taken from the same export:

| language | what the screen says                              |
| -------- | ------------------------------------------------- |
| English  | hero artwork only — "ZAFF-IT™ · Need-It? Zaff-It" |
| Hindi    | artwork + `चाहिए? ज़ैफ़-इट करो!` in gold             |
| Marwari  | artwork + `चाहिज़े? ज़ैफ़-इट करो!` in gold             |

The hero is one picture and cannot be re-lettered per language, so the tagline
below it is text, drawn from `t.brandTagline`, and it renders in every language
_except_ English — where the artwork already says the same words, two centimetres
above. Its colour is `WARM.gold` (`#BFAE56`), not `BRAND_COLORS.goldenYellow`:
measured in the built bundle, `goldenYellow` is now an alias of the leaf-green
brand colour, and the first attempt rendered the tagline green against a gold
artwork. The screenshots are how that was caught.

## Product detail, rebuilt (round 51)

`docs/preview-pdp-390.png`, `…-pdp-lower-390.png`, and the out-of-stock pair
`…-pdp-oos-390.png` / `…-pdp-oos-lower-390.png`.

What the four shots are meant to settle, top to bottom: one offer pill and one ETA
pill on the hero (the discount is printed once, not in three places); a title
block whose subtitle is `pack · category` (the category used to appear twice); a
pack-pill row built from real siblings (250 g / 500 g / 1 kg — the middle one
active); three trust chips on one line; the collapsible details card; the similar
rail; and a sticky bar that offers _Notify Me_ instead of a dead "Out of Stock"
button when the shelf is empty.

Store names are gone from every shot on purpose: there is no "Available from
Local Shops", no "Selected store" tag and no per-shop row any more. Routing picks
the shop; the customer never sees one.

As with the round-49 hero, the data behind these shots is a Playwright route (the
sandbox browser cannot reach Supabase) — three routes, in fact, because the page
asks for the product, its category's shelf and the prices of that shelf. So the
pack sizes and neighbours are stand-ins; the layout, the interaction, the token
palette and the copy are the shipped code.

## Product detail hero (round 49)

`docs/preview-product-detail-390.png` and `…-detail-zoom-390.png`.

The hero is now 340 px tall with a 16 px inset (a portrait pouch at inset 0 was
cropped by the frame — visible in the first attempt), and one tap on it opens the
photo full-width on a black stage with the name and pack size underneath.

Both shots are taken with two Playwright routes, because this sandbox's browser
cannot reach Supabase: `**/rest/v1/store_products**` returns one row in the exact
shape the screen's `select` asks for, and the packshot is a stand-in image. What
the screenshots prove is layout and interaction (hero size, zoom hint, the
lightbox opening on tap), not the catalogue's own data.

Two faults this exercise caught before shipping:

- the old guard skipped the fetch whenever a deep link carried no store, and the
  query never filtered by store — so a shared `/product/<id>` link rendered the
  _fallback_ product (a different item entirely). Fixed: only the product id is
  required.
- the lightbox backdrop was `rgba(8,9,10,0.94)`, and page text still read through
  it, which looks like a broken overlay; it is opaque now.

## Search-miss rail (round 47)

`docs/preview-search-web-catalogue-390.png` (English),
`…-catalogue-hi-390.png` (Hindi) and `…-web-request-390.png` (the CTA's
destination) were taken from a 390×844 export of this branch.

**What was faked, and why.** The sandbox browser has no outbound HTTPS — every
request to `*.supabase.co` and `images.openfoodfacts.org` dies with
`ERR_CONNECTION_CLOSED`, which is also the correct demonstration that the rail
fails silently. So the screenshots were taken with two Playwright route
overrides:

1. `**/functions/v1/catalog-lookup` → the **real** JSON body the deployed
   function (v3, search-a-licious source) wrote to `external_lookup_cache` for
   `maggi noodles`, copied out of production with `execute_query` (six rows; five
   appear in the shot).
2. `**/images.openfoodfacts.org/**` → three Maggi packshots pulled with image
   search. The real OFF image URLs were never rendered here, so the photos in
   these PNGs are stand-ins of the right product, not the OFF bytes.

Everything else is the committed build: layout, copy, translations, the tap
target and the Request-It screen it opens (prefilled with the item's name).

Two layout faults were found by looking at these PNGs rather than at the code,
and both are fixed in the same commit:

- a tile with no `quantity` on the OFF row sat higher than its neighbours, so the
  row of request buttons stepped;
- a 59-character OFF name wrapped to three lines and printed _over_ the quantity
  line — `numberOfLines` did not clip it in the web build, so the label is now
  truncated at 28 characters before it is laid out.

`--width 390 --height 844` is the default (iPhone 14 logical size at 2× DPR).

## What it is good for

- Catching the thing no test asserts: two colours that both pass WCAG but make
  a page look like two apps.
- Checking a chrome change (dock, header, badges) across screens in one run.
- Keeping the _evidence_: `/tmp/*.png` gets attached to the review of the change.

## What it cannot do

- It is not a device: no safe-area insets, no spring animations, no haptics.
- The web export has no backend in the sandbox, so data-driven screens show the
  error banner ("We could not reach Zaff-It") below whatever renders from cache.
- Fonts render with the system stack, so letter-spacing judgements are approximate.

## Round 128 — the screenshots that changed the build

`docs/audit-screenshots/128-home-top.png`, `128-reuse-block.png`,
`128-grid-and-deals.png`. Taken at 390 × 844 from the committed export with the catalogue
and ReUse queries routed to prod rows (the sandbox browser cannot resolve `supabase.co`):

- the trust strip is gone from the first screen, the bell is in the header;
- the ReUse banner renders the artwork edge to edge with nothing on top of it;
- the mid-feed categories are circles, "Today's deals" is two tiles on the page, and the
  product grid is two-up with 13.5 dp names and 17 dp prices.

## Round 129 — the band, and a browser that installs without apt

`docs/audit-screenshots/129-reuse-band.png` (band + the sale rail + More services),
`129-band-and-services.png` (the band in its slot above the services strip) and
`129-band-closeup.png` (the band at 3×, for judging the door's rim and its arrow).
390 × 844 at DPR 3, from the committed export.

**How they were taken, because the old route was dead.** Round 128's sandbox had a
Chromium in `/tmp` and a hand-built NSS directory; both were gone this round. `apt` has no
package lists and no sudo, and the sandbox cannot resolve `cdn.playwright.dev`,
`storage.googleapis.com` or `deb.debian.org` — only `registry.npmjs.org`, `github.com` and
PyPI. The route that works entirely from npm:

```bash
# 1. a Chromium that ships itself, and the driver
cd /tmp/shot && npm i @sparticuz/chromium puppeteer-core
# 2. the missing shared libraries, which the same package already carries as a
#    brotli'd AL2023 tarball (libnss3 / libnspr4 / libnssutil3)
node -e "const f=require('fs'),z=require('zlib');f.writeFileSync('/tmp/al2023.tar',z.brotliDecompressSync(f.readFileSync('/tmp/shot/node_modules/@sparticuz/chromium/bin/al2023.tar.br')))"
mkdir -p /tmp/al2023 && tar -xf /tmp/al2023.tar -C /tmp/al2023
# 3. serve the export and drive it
LD_LIBRARY_PATH=/tmp/al2023/lib node /tmp/shot/cap.mjs
```

`@sparticuz/chromium` extracts its binary to `/tmp/chromium`, and pointing
`LD_LIBRARY_PATH` at `/tmp/al2023/lib` is the whole fix for `error while loading shared
libraries: libnspr4.so`. Do **not** run `npm i --prefix …` from the repo root inside a
workspace: npm ignores the prefix for the lockfile and rewrites the root `package.json`
(this happened, and the file had to be restored from git). Install from `/tmp`.

**What the shots show, and what they do not.**

- the band is 116 dp tall (was 152) with the art at 96 dp on the left and the Explore door
  on the right, both on the page's own paper — no card, no frame, no hairline;
- the door is the artwork's own green with a gold rim, an AA label and a gold arrow;
- the rail under the band is `reuse_listings` **routed to the 10 real active production
  rows** (all `deal='sell'`, none with a photo — exactly as prod returns them). No invented
  listings, no invented prices;
- each card's picture box shows a tofu square, and that is the sandbox: the no-photo tile
  is a category emoji and this Chromium has no emoji font. On a phone it renders 🚲 🛋️ 🔌.
  Nothing is broken in the build;
- the header, the dock and the service cards are the real chrome; the counts in them are
  fixtures.
