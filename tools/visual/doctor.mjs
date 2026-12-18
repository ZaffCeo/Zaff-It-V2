#!/usr/bin/env node
/**
 * Is the eyesight working? Launch the browser, load a page, and report what it saw.
 * Run this after a fresh clone (`npm install` inside tools/visual) before blaming the app.
 */
import { chromiumLaunchOptions, launchBrowser } from './browser.mjs';

const opts = await chromiumLaunchOptions();
console.log('chromium   ', opts.executablePath);
console.log('lib path   ', opts.env.LD_LIBRARY_PATH);

const browser = await launchBrowser();
try {
  console.log('version    ', browser.version());
  const page = await browser.newPage({ viewport: { width: 393, height: 852 } });
  await page.setContent(
    '<main style="font:600 20px system-ui;padding:24px">Zaff-IT · eyes OK</main>',
  );
  const text = await page.evaluate(() => document.body.innerText);
  console.log('rendered   ', JSON.stringify(text));
} finally {
  await browser.close();
}
