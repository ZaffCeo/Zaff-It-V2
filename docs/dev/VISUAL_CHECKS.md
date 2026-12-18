# Seeing the app instead of guessing at it

Until round 148 the loop was: change a screen, run the gates, describe what it *should* look like,
and find out later. That is not enough for a pixel-matched mock — every round of this project's
payment page has been corrected by the founder's screenshots afterwards.

This file is the cheap way to look.

## What it takes

Three pieces, none of which belong in this repo's dependencies:

1. **A static server over the web export** — `apps/mobile/dist` is a real export, so
   `python3 -m http.server 4173 --bind 0.0.0.0` inside it is enough.
2. **A headless Chromium that runs without root.** `@sparticuz/chromium` ships the browser
   *inside its npm tarball* (no CDN download), and `puppeteer-core` is pure JS:

   ```bash
   mkdir -p /tmp/eyes && cd /tmp/eyes && npm init -y
   npm i puppeteer-core@23 @sparticuz/chromium@131
   ```

3. **`LD_LIBRARY_PATH=/tmp/al2023/lib`** — the package extracts its own NSS/NSPR libraries
   there. Without it the binary dies with `libnspr4.so: cannot open shared object file`, and
   `apt-get` cannot help (no root, no apt network).

## The script

```js
// /tmp/eyes/shot.mjs
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';

const [url, out] = process.argv.slice(2);
const browser = await puppeteer.launch({
  args: [...chromium.args, '--no-sandbox'],
  executablePath: await chromium.executablePath(),
  headless: true,
});
const page = await browser.newPage();
await page.setViewport({ width: 393, height: 852, deviceScaleFactor: 2 }); // an iPhone 15
await page.goto(url, { waitUntil: 'networkidle2' });
await new Promise((r) => setTimeout(r, 3000));
await page.screenshot({ path: out });
console.log(await page.evaluate(() => document.body.innerText.slice(0, 600))); // the real copy
await browser.close();
```

```bash
LD_LIBRARY_PATH=/tmp/al2023/lib node /tmp/eyes/shot.mjs http://127.0.0.1:4173 out.png
```

`document.body.innerText` is worth as much as the image: it is the sentence the customer actually
sees, so it catches a wrong string that a screenshot makes you squint at.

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
