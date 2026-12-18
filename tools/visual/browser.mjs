/**
 * A Chromium that this sandbox can actually run.
 *
 * Sandbox egress is an allowlist: `registry.npmjs.org`, `github.com`, `pypi.org` and their
 * file hosts. That rules out both usual ways to get a browser —
 * `npx playwright install` and `puppeteer`'s install hook — because both fetch from a CDN
 * (`cdn.playwright.dev`, `storage.googleapis.com`) that answers HTTP 000 from here.
 *
 * So the binary comes from npm instead: `@sparticuz/chromium` ships a brotli-packed
 * Chromium build plus the shared libraries it needs. It is built for Amazon Linux 2023 and
 * we are on Debian 12, which is why the libraries have to be pointed at explicitly through
 * `LD_LIBRARY_PATH` — without it the binary dies at startup with a missing `libnss3`.
 *
 * Everything lands in `/tmp` (a few tens of MB, not part of the repo) and is extracted once
 * per sandbox; the driver is `playwright-core`, which brings the API without a second copy
 * of a browser.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { brotliDecompressSync } from 'node:zlib';

const require = createRequire(import.meta.url);

const LIB_ROOT = '/tmp/zaff-chromium';
const LIB_DIR = `${LIB_ROOT}/lib`;
const STAMP = `${LIB_ROOT}/.ready`;

function chromiumPackage() {
  return require('@sparticuz/chromium');
}

/** Extract the AL2023 shared libraries if this sandbox has not done it yet. */
function ensureLibs() {
  if (existsSync(STAMP) && existsSync(LIB_DIR)) return LIB_DIR;

  mkdirSync(LIB_ROOT, { recursive: true });
  const pkgDir = require.resolve('@sparticuz/chromium/package.json').replace(/package\.json$/, '');
  const packed = readFileSync(`${pkgDir}bin/al2023.tar.br`);
  const tarPath = `${LIB_ROOT}/al2023.tar`;
  writeFileSync(tarPath, brotliDecompressSync(packed));
  execFileSync('tar', ['-xf', tarPath, '-C', LIB_ROOT], { stdio: 'ignore' });
  if (!existsSync(LIB_DIR)) throw new Error(`chromium libs missing after extract: ${LIB_DIR}`);
  writeFileSync(STAMP, new Date().toISOString());
  return LIB_DIR;
}

/**
 * Everything `playwright-core` needs to launch this Chromium, plus the env it must inherit.
 * `env` is returned rather than mutated so a caller can log what it used.
 */
export async function chromiumLaunchOptions({ headless = true } = {}) {
  const chromium = chromiumPackage();
  const libDir = ensureLibs();
  const executablePath = await chromium.executablePath();

  const ld = [libDir, process.env.LD_LIBRARY_PATH].filter(Boolean).join(':');

  return {
    executablePath,
    headless,
    env: { ...process.env, LD_LIBRARY_PATH: ld },
    /*
     * Deliberately NOT `chromium.args`. That list is tuned for AWS Lambda's one-shot
     * environment and includes `--single-process`, `--no-zygote`, `--in-process-gpu` and
     * `--headless=shell`; combined with Playwright's own defaults the browser dies at
     * startup with `FATAL:check.cc(381) Check failed: false` before the first page loads.
     * These six are enough for a phone-sized screenshot.
     */
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--disable-dev-shm-usage',
      '--disable-gpu',
      '--hide-scrollbars',
      '--font-render-hinting=none',
    ],
  };
}

/** Launch a Chromium and hand back the browser object. */
export async function launchBrowser(options) {
  const { chromium } = await import('playwright-core');
  const launch = await chromiumLaunchOptions(options);
  // playwright reads the environment at spawn time, so the lib path must be live.
  process.env.LD_LIBRARY_PATH = launch.env.LD_LIBRARY_PATH;
  return chromium.launch(launch);
}
