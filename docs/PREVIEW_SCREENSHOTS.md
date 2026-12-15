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

- **`@sparticuz/chromium`** ships a complete Chromium *inside the npm tarball*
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

Steps understood by the script: `click=<text>` · `wait=<ms>` · `scroll=<px>` ·
`shot=<path>` · `text` (dumps the visible text, useful when a screen is blank).

`--width 390 --height 844` is the default (iPhone 14 logical size at 2× DPR).

## What it is good for

- Catching the thing no test asserts: two colours that both pass WCAG but make
  a page look like two apps.
- Checking a chrome change (dock, header, badges) across screens in one run.
- Keeping the *evidence*: `/tmp/*.png` gets attached to the review of the change.

## What it cannot do

- It is not a device: no safe-area insets, no spring animations, no haptics.
- The web export has no backend in the sandbox, so data-driven screens show the
  error banner ("We could not reach Zaff-It") below whatever renders from cache.
- Fonts render with the system stack, so letter-spacing judgements are approximate.
