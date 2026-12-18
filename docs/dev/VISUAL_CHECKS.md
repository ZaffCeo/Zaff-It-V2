# Seeing the app instead of guessing at it

Until round 148 the loop was: change a screen, run the gates, describe what it *should* look like,
and find out later. That is not enough for a pixel-matched mock — every round of this project's
payment page has been corrected by the founder's screenshots afterwards.

This file is the cheap way to look.

## What it takes — now checked in (round 153)

`tools/visual/` is a real package with a lockfile, so none of this is rebuilt by hand again:

```bash
npm run eyes:setup     # npm install inside tools/visual (no root install, no workspaces entry)
npm run eyes:doctor    # launches Chromium, renders a line of text, prints the version
```

```bash
npm run eyes -- http://127.0.0.1:4173/?preview=payment docs/design/shots/x.png
npm run eyes -- <url> out.png --click "More Payment Options" --full
# flags: --width 393 --height 852 --dpr 2 --wait 3000 --full --scroll end
# --click "text" is repeatable and runs in order, so a whole flow is scriptable:
npm run eyes -- http://127.0.0.1:4173/ out.png --click "Get started" --click "Fresh Fruits"
# every click prints the sentence that appeared next, so a dead end is obvious in the log.
```

Under the hood the driver is **`playwright-core`** and the binary is **`@sparticuz/chromium`**
(both from npm). The split matters, because this sandbox is not free to fetch what it likes:

| Host | Needed for | Reachable |
|---|---|---|
| `registry.npmjs.org` | every package | yes |
| `github.com` | source, API | yes |
| `cdn.playwright.dev` | `npx playwright install` | **no** (HTTP 000) |
| `storage.googleapis.com` | `puppeteer` install hook | **no** |
| `cdn.jsdelivr.net`, `unpkg.com` | CDN assets, fonts | **no** |
| `upload.wikimedia.org` | BHIM logo | **no** |

So: `playwright` itself cannot download its browser here, but `playwright-core` (the API, no
browser) plus a browser that arrives *inside an npm tarball* works — that is exactly what
`tools/visual/browser.mjs` assembles.

Two things that used to be manual and are now handled in `browser.mjs`:

* **Shared libraries.** Chromium is built for Amazon Linux 2023, we run Debian 12. The package
  ships `bin/al2023.tar.br`; the script brotli-decompresses it into `/tmp/zaff-chromium/lib`
  once per sandbox and sets `LD_LIBRARY_PATH` for the launch. `/tmp` is disposable, so a fresh
  sandbox re-extracts rather than failing with `libnspr4.so: cannot open shared object file`.
* **Launch arguments** (`--no-sandbox`, `--disable-dev-shm-usage`, `--hide-scrollbars`,
  `--font-render-hinting=none`) so a screenshot looks like a phone, not like a broken container.

`document.body.innerText` is printed with every shot: it is the sentence the customer actually
reads, and it catches a wrong string that the image only makes you squint at. Console errors
come with it for the same reason.

## Brand marks without a CDN

`npm run mark -- phonepe` prints the title, the brand colour and the path length of any of the
3,296 marks in `simple-icons` (CC0; the marks themselves stay their owners' trademarks), and
`npm run mark -- phonepe --svg /tmp/phonepe.svg` writes the file. This is the replacement for
"fetch the logo from the internet" when the internet is an allowlist: the same icon set, but
published to npm.

## Reaching a screen that needs a cart or a session

The sandbox cannot reach `*.supabase.co`, so signed-in flows stop at a skeleton. For a screen whose
props are known, a throwaway harness renders it directly:

1. Add `apps/mobile/preview-<screen>.tsx` that imports the screen and passes fixture props.
2. In `App.tsx`, before the normal return, branch on a query parameter:

   ```tsx
   if (typeof window !== 'undefined' &&
       new URLSearchParams(window.location.search).get('preview') === 'payment') {
     const { PaymentPagePreview } = require('./preview-payment.tsx');
     return <SafeAreaProvider><PaymentPagePreview /></SafeAreaProvider>;
   }
   ```

3. `npm run build:web`, then screenshot `http://127.0.0.1:4173/?preview=payment`.

**Delete the harness and the branch before committing**, and rebuild. Debug routes have a habit of
shipping — this app is variant-gated precisely because of that.

## What this still cannot show

- **Real data.** Fixtures, not the customer's basket.
- **Native chrome.** No status bar, no keyboard, no safe-area insets, and font metrics are the
  browser's rather than the device's, so wrapping can differ by a line.
- **The image budget.** `apps/mobile/dist` is the real export, so a full-page screenshot is still
  the fastest way to see that a rail's images are missing.

Current shots live in `docs/design/shots/`. Refresh them in the same commit as the change they
show, or they become a lie with a timestamp.
