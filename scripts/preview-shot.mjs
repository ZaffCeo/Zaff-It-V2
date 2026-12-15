#!/usr/bin/env node
/**
 * Screenshot the exported web app, so a change to the UI can be *looked at*
 * instead of argued about.
 *
 * ## Why this file exists
 *
 * Every visual claim in this repo used to be a promise: "the dock is a pill",
 * "the page is alabaster". Nobody in the loop could see the pixels, so a wrong
 * colour shipped as confidently as a right one. This script drives the committed
 * `apps/mobile/dist` in a real browser and writes PNGs.
 *
 * ## What it needs (and why each piece is unusual)
 *
 * The sandbox has no browser and no apt, and only npm/pypi are reachable, so the
 * browser is assembled from npm:
 *
 * ```bash
 * mkdir -p /tmp/tools && cd /tmp/tools && npm init -y
 * npm i playwright-core @sparticuz/chromium
 * ```
 *
 * `@sparticuz/chromium` ships a brotli-compressed Chromium *inside the package*
 * (it is built for AWS Lambda), so nothing is fetched from a CDN at run time.
 * It needs `libnss3`, `libnspr4` and `libnssutil3`, which a slim image does not
 * have; `scripts/lib/nss-stub.sh` builds no-op stand-ins that satisfy the dynamic
 * linker. A page over `http://` never calls into NSS, so the stubs are safe —
 * they are not safe for browsing HTTPS, and this script does not.
 *
 * ## Usage
 *
 * ```bash
 * node scripts/preview-shot.mjs --url http://127.0.0.1:8080/#/ --out /tmp/home.png
 * node scripts/preview-shot.mjs --url … --steps "click=Get started|shot=/tmp/a.png"
 * ```
 *
 * Steps: `click=<text>` · `type=<text>` · `wait=<ms>` · `scroll=<px>` ·
 * `shot=<path>` · `text` · `goto=<path>`.
 *
 * `goto=` re-enters the app on a deep link *after* onboarding, which is the only
 * way to photograph a screen behind a gate (language → Get started) without
 * teaching this script to fill in a login form.
 *
 * `type=` focuses the first visible input and types at 60 ms per key, because a
 * debounced search box (this app has one, `useWebCatalogue`) only behaves like it
 * does for a person if the keystrokes arrive spaced out. A `fill()` would land in
 * one event and quietly skip the state the screenshot is meant to prove.
 */
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';

const require = createRequire(import.meta.url);

function arg(name, fallback = undefined) {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return fallback;
  const value = process.argv[index + 1];
  return value && !value.startsWith('--') ? value : true;
}

/**
 * Both packages must come from the same install: `playwright-core` is a driver
 * and `@sparticuz/chromium` is the binary it drives, so resolving one without the
 * other is a configuration error, not a fallback.
 */
function loadDeps() {
  const roots = [process.env.PREVIEW_TOOLS, '/tmp/tools'].filter(Boolean);
  for (const root of roots) {
    if (!existsSync(join(root, 'node_modules'))) continue;
    try {
      const chromiumModule = require(join(root, 'node_modules/@sparticuz/chromium'));
      // `@sparticuz/chromium` ships CJS with a default export; the ESM import in
      // the docs is sugar over this, and `require` gives the wrapper object.
      const sparticuz = chromiumModule.default ?? chromiumModule;
      const playwright = require(join(root, 'node_modules/playwright-core'));
      return { sparticuz, playwright };
    } catch {
      /* try the next root */
    }
  }
  console.error(
    'preview-shot: no browser toolchain. Run:\n' +
      '  mkdir -p /tmp/tools && cd /tmp/tools && npm init -y &&\n' +
      '  npm i playwright-core @sparticuz/chromium\n' +
      'then build the NSS stubs with scripts/lib/nss-stub.sh and export\n' +
      'LD_LIBRARY_PATH=/tmp/nssstub. Nothing was captured.',
  );
  process.exit(1);
}

const { sparticuz, playwright } = loadDeps();
const url = arg('url', 'http://127.0.0.1:8080/');
const out = arg('out', '/tmp/preview.png');
const width = Number(arg('width', 390));
const height = Number(arg('height', 844));

const executablePath = await sparticuz.executablePath();
const browser = await playwright.chromium.launch({
  executablePath,
  args: [...sparticuz.args, '--no-sandbox', '--disable-gpu'],
  headless: true,
});

const page = await browser.newPage({
  viewport: { width, height },
  deviceScaleFactor: 2,
});

/* A React error boundary failing to paint is the most common "blank screenshot":
   print it instead of saving a white rectangle and calling it a design. */
const errors = [];
page.on('pageerror', (error) => errors.push(error.message.slice(0, 300)));

await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 }).catch((error) => {
  console.log(`preview-shot: navigation failed — ${error.message}`);
});
await page.waitForTimeout(2500);

const steps = String(arg('steps', '') || '')
  .split('|')
  .filter(Boolean);

if (steps.length === 0) {
  await page.screenshot({ path: out });
  console.log(`preview-shot: ${out}`);
} else {
  for (const step of steps) {
    const [kind, ...rest] = step.split('=');
    const value = rest.join('=');
    if (kind === 'click') {
      const target = page.getByText(value, { exact: false }).first();
      await target
        .click({ timeout: 8000 })
        .catch((error) =>
          console.log(`preview-shot: click "${value}" failed — ${error.message.slice(0, 90)}`),
        );
      await page.waitForTimeout(2200);
    } else if (kind === 'type') {
      const input = page.locator('input:visible').first();
      await input
        .click({ timeout: 8000 })
        .then(() => page.keyboard.type(value, { delay: 60 }))
        .catch((error) => console.log(`preview-shot: type failed — ${error.message.slice(0, 90)}`));
      await page.waitForTimeout(1200);
    } else if (kind === 'goto') {
      const target = /^https?:/i.test(value) ? value : new URL(value, url).toString();
      const response = await page
        .goto(target, { waitUntil: 'networkidle', timeout: 60_000 })
        .catch((error) => {
          console.log(`preview-shot: goto failed — ${error.message.slice(0, 120)}`);
          return null;
        });
      console.log(`preview-shot: goto ${target} → ${response ? response.status() : 'no response'}`);
      await page.waitForTimeout(2500);
    } else if (kind === 'wait') {
      await page.waitForTimeout(Number(value));
    } else if (kind === 'scroll') {
      await page.mouse.move(width / 2, height / 2);
      await page.mouse.wheel(0, Number(value));
      await page.waitForTimeout(1400);
    } else if (kind === 'shot') {
      await page.screenshot({ path: value });
      console.log(`preview-shot: ${value}`);
    } else if (kind === 'text') {
      const text = (await page.innerText('body')).replace(/\n+/g, ' | ');
      console.log(`preview-text: ${text.slice(0, 800)}`);
    }
  }
}

if (errors.length > 0) {
  console.log('preview-shot: page errors (a blank area may be one of these):');
  for (const error of errors.slice(0, 5)) console.log(`  · ${error}`);
}

await browser.close();
