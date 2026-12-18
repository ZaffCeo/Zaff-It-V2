#!/usr/bin/env node
/**
 * Screenshot a running page, the way a customer would see it.
 *
 *   node tools/visual/shot.mjs http://127.0.0.1:4173/?preview=payment out.png
 *   node tools/visual/shot.mjs <url> out.png --click "More Payment Options" --full
 *
 * Flags: --width 393  --height 852  --dpr 2  --full  --wait 3000  --scroll end
 *        --click "text"   (repeatable, clicked in order, so a whole flow can be scripted)
 *
 * Prints the page's visible text and any console errors, because half the value of a
 * screenshot is the moment you notice the page said nothing.
 */
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { launchBrowser } from './browser.mjs';

const argv = process.argv.slice(2);
const positional = argv.filter((a) => !a.startsWith('--'));
const flag = (name, fallback) => {
  const i = argv.indexOf(`--${name}`);
  return i === -1 ? fallback : argv[i + 1];
};
const has = (name) => argv.includes(`--${name}`);
/** Every `--click "text"` in order, so a multi-step flow can be scripted. */
const allFlags = (name) =>
  argv.reduce((acc, a, i) => (a === `--${name}` && argv[i + 1] ? [...acc, argv[i + 1]] : acc), []);

const url = positional[0];
const out = positional[1] ?? 'shot.png';
if (!url) {
  console.error('usage: node tools/visual/shot.mjs <url> <out.png> [flags]');
  process.exit(2);
}

const width = Number(flag('width', 393));
const height = Number(flag('height', 852));
const dpr = Number(flag('dpr', 2));
const wait = Number(flag('wait', 3000));

const browser = await launchBrowser();
try {
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: dpr,
  });

  const logs = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') logs.push(`[${m.type()}] ${m.text()}`);
  });
  page.on('pageerror', (e) => logs.push(`[pageerror] ${String(e)}`));

  await page.goto(url, { waitUntil: 'networkidle', timeout: 60_000 }).catch((e) => {
    logs.push(`[goto] ${e.message}`);
  });
  await page.waitForTimeout(wait);

  for (const clickText of allFlags('click')) {
    await page
      .getByText(clickText, { exact: false })
      .first()
      .click({ timeout: 10_000 })
      .catch((e) => logs.push(`[click "${clickText}"] ${e.message}`));
    await page.waitForTimeout(1200);
    // A single-page app changes what is on screen without a navigation, so re-print it.
    console.log(`clicked "${clickText}" · ${(await page.evaluate(() => document.body.innerText)).slice(0, 120).replace(/\n+/g, ' | ')}`);
  }

  const scroll = flag('scroll', null);
  if (scroll === 'end' || has('full')) {
    await page.evaluate(() => {
      const scroller = [...document.querySelectorAll('div')].find(
        (d) => d.scrollHeight > d.clientHeight + 40,
      );
      if (scroller) scroller.scrollTop = scroller.scrollHeight;
      else window.scrollTo(0, document.body.scrollHeight);
    });
    await page.waitForTimeout(500);
  }

  const target = resolve(out);
  mkdirSync(dirname(target), { recursive: true });
  await page.screenshot({ path: target, fullPage: has('full') && scroll !== 'viewport' });

  const text = (await page.evaluate(() => document.body.innerText)).slice(0, 700);
  const size = await page.evaluate(() => [innerWidth, innerHeight]);
  console.log(`saved ${target} · ${size[0]}x${size[1]} @${dpr}x`);
  console.log('--- text ---\n' + text);
  if (logs.length) console.log('--- console ---\n' + logs.slice(0, 12).join('\n'));
} finally {
  await browser.close();
}
