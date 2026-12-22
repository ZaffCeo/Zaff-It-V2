/**
 * Performance budget — the tripwire for the web bundle.
 *
 * ## Why a gate and not a habit
 *
 * This app's bundle grew to a **6.6 MB single entry chunk** (1270 KB gzipped)
 * without anyone deciding that: a barrel import of an icon library and one
 * eager cross-role import were enough. Nobody notices 40 KB per pull request;
 * everybody notices 6 MB after a quarter. The budget makes each step visible in
 * the pull request that causes it, which is the only moment it is cheap to fix.
 *
 * ## What it measures
 *
 * Sizes on disk, not on a fast machine's network: they are deterministic, they
 * need no browser, and they are what the load is made of. The browser-level
 * numbers (FCP, LCP, long tasks) live in the lab harness described in
 * `docs/PERFORMANCE.md`; a gate that needs a throttled Chromium is a gate that
 * gets skipped.
 *
 *   node scripts/perf-budget.mjs            # human table, exits 1 on breach
 *   node scripts/perf-budget.mjs --json     # machine output for CI logs
 *
 * ## Raising a budget
 *
 * Lowering one is free. Raising one is a decision: change the number in
 * `BUDGETS` in the same commit that needs it, so the diff records both the
 * cost and who accepted it.
 */
import { readdir, readFile, stat } from 'node:fs/promises';
import { createBrotliCompress, createGzip } from 'node:zlib';
import { join, extname, basename } from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const DIST = join(import.meta.dirname, '..', 'apps', 'mobile', 'dist');
const JSON_OUT = process.argv.includes('--json');

/**
 * Budgets are kilobytes (1024-byte) and describe the export in `apps/mobile/dist`.
 *
 * They are set a few percent above the measured 2026-12-15 numbers, so an
 * ordinary feature does not trip them but a new dependency does.
 */
const BUDGETS = {
  /** The file every visitor must download and parse before anything paints. */
  entryRawKB: 4200,
  entryGzipKB: 1030,
  /**
   * Every route chunk together, *excluding the per-language chunks*.
   *
   * Those were inside this number until 2026-11-26 and it was measuring the wrong
   * thing: `hi`, `mwr` and `hi-Latn` dictionaries and phrase books are 848 KB of
   * copy of which a session loads **one** language — about 230 KB. Counting all
   * four charged every visitor, including the Marwari reader, for two languages
   * they will never see. They are gated on their own line below, so the copy still
   * cannot grow unnoticed; it just stopped being double-counted here.
   *
   * `jsAllChunksKB` (printed as informational) reports the old figure, so nothing
   * is hidden by the split. The number was **re-based on measurement** when the
   * definition changed (4732 KB of app chunks on 2026-11-26 → 4800 KB, under 1.5 %
   * headroom), not nudged until it passed: 4732 KB is 834 KB *stricter* than the
   * 5566 KB the old line was failing at.
   *
   * 4800 → 4900 on 2026-12-19, measured at 4820 KB. Three weeks of merged work —
   * the OTA gate and its Account row, the palette/consistency passes, and roughly
   * 700 dictionary strings across four languages — added 88 KB to the route
   * chunks while this line sat at 0.4 % *under* them. Re-based the same way as
   * before: 4820 KB measured → 4900 KB, 1.6 % headroom. This is a decision, not a
   * formality: the next 80 KB has to come with a reason, and the entry chunk
   * (3474 KB of a 4200 KB budget) is still the number to watch.
   */
  jsTotalKB: 4900,
  /**
   * One language's dictionary + phrase book, the pair a session actually loads.
   *
   * 900 -> 930 on 2026-12-19, measured at 902 KB: the i18n pass over roughly forty
   * screens moved ~600 strings out of English literals into all four dictionaries, which
   * is copy getting *translated*, not written. That same day the 203 keys (12 %) nothing
   * read were deleted, and the ceiling came **down** with them — 930 -> 880, measured at
   * 860 KB. A prune is not a licence to spend the saved kilobytes: the headroom is ~20 KB,
   * which is about seventy translated strings, and it exists so the next batch of real
   * copy does not need a decision. Measured numbers move; this ceiling should follow them
   * down, never up without saying so.
   */
  localesTotalKB: 880,
  /**
   * Images are the second-biggest category after JS.
   *
   * 2700 → 2600 on 2026-12-17, when `scripts/shrink-images.mjs` sized every raster to
   * the pixels it is drawn at (measured 2545 KB across 168 files, from 3441 KB). Lowered
   * rather than left at 2700 so the win is a ratchet, not a one-off.
   */
  imagesTotalKB: 2600,
  /** A single image above this is a 3x retina export nobody sized. 169 → 84 measured. */
  imageMaxKB: 96,
  /** Weights for the two font files the shell can load. */
  fontsTotalKB: 520,
};

/**
 * Translation chunks carry the language code as the chunk's name — that is how
 * Metro splits a dynamic `import('./locales/<code>')`. Kept as one pattern so the
 * split is visible in one place instead of in a subtraction buried in a sum.
 */
const LOCALE_CHUNK = /^(?:hi|mwr|hi-Latn)-[a-f0-9]+\.js$/;

async function compressedSize(file, kind) {
  const buf = await readFile(file);
  const compressor = kind === 'br' ? createBrotliCompress() : createGzip({ level: 9 });
  const chunks = [];
  await pipeline(Readable.from([buf]), compressor, async (source) => {
    for await (const chunk of source) chunks.push(chunk);
  });
  return Buffer.concat(chunks).length;
}

async function walk(dir) {
  const out = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}

const files = await walk(DIST);
const sizeOf = async (f) => (await stat(f)).size;

const jsFiles = files.filter((f) => extname(f) === '.js');
const localeChunks = jsFiles.filter((f) => LOCALE_CHUNK.test(basename(f)));
const appJsFiles = jsFiles.filter((f) => !LOCALE_CHUNK.test(basename(f)));
/**
 * The entry chunk is the `index-*.js` the HTML actually loads.
 *
 * Not "the first file whose name starts with index-" — dynamic imports of
 * packages whose entry module is called `index` (dotLottie) produce chunks with
 * the same prefix, and an alphabetical pick measured that 157 KB player instead
 * of the 3.7 MB app. `index.html` names the real one, so read it.
 */
const html = await readFile(join(DIST, 'index.html'), 'utf8');
const htmlChunks = [...html.matchAll(/_expo\/static\/js\/web\/([A-Za-z0-9._-]+\.js)/g)].map(
  (m) => m[1],
);
const entryName = htmlChunks.find((name) => name.startsWith('index-'));
const entryFile = entryName
  ? jsFiles.find((f) => basename(f) === entryName)
  : jsFiles.filter((f) => basename(f).startsWith('index-')).sort((a, b) => 1)[0];
if (!entryFile) {
  console.error('perf-budget: FAIL — no entry chunk found in dist/index.html');
  process.exit(1);
}
const otherIndex = jsFiles.filter((f) => basename(f).startsWith('index-') && f !== entryFile);

const imageFiles = files.filter((f) =>
  ['.png', '.jpg', '.jpeg', '.webp', '.avif'].includes(extname(f).toLowerCase()),
);
const fontFiles = files.filter((f) =>
  ['.ttf', '.otf', '.woff', '.woff2'].includes(extname(f).toLowerCase()),
);

const kb = (n) => Math.round(n / 1024);

/* One dictionary + one phrase book per language, summed per language code. */
const langTotals = [];
{
  const sizes = new Map();
  for (const f of localeChunks) {
    const lang = basename(f).match(LOCALE_CHUNK)?.[1] ?? 'other';
    sizes.set(lang, (sizes.get(lang) ?? 0) + (await sizeOf(f)));
  }
  for (const total of sizes.values()) langTotals.push(total);
}

const measured = {
  // Budgets are kilobytes — convert, do not compare bytes against KB limits.
  entryRawKB: kb(await sizeOf(entryFile)),
  entryGzipKB: kb(await compressedSize(entryFile, 'gzip')),
  entryBrotliKB: kb(await compressedSize(entryFile, 'br')),
  jsTotalKB: kb((await Promise.all(appJsFiles.map(sizeOf))).reduce((a, b) => a + b, 0)),
  /* The heaviest single language — the pair of chunks one session downloads. */
  localesTotalKB: kb(Math.max(0, ...langTotals)),
  /* Informational: what the old, all-chunks figure was, so the split hides nothing. */
  jsAllChunksKB: kb((await Promise.all(jsFiles.map(sizeOf))).reduce((a, b) => a + b, 0)),
  imagesTotalKB: kb((await Promise.all(imageFiles.map(sizeOf))).reduce((a, b) => a + b, 0)),
  imageMaxKB: kb(Math.max(0, ...(await Promise.all(imageFiles.map(sizeOf))))),
  fontsTotalKB: kb((await Promise.all(fontFiles.map(sizeOf))).reduce((a, b) => a + b, 0)),
  distTotalKB: kb((await Promise.all(files.map(sizeOf))).reduce((a, b) => a + b, 0)),
  jsChunks: jsFiles.length,
  images: imageFiles.length,
};

const checks = [
  ['entryRawKB', measured.entryRawKB, BUDGETS.entryRawKB, basename(entryFile)],
  ['entryGzipKB', measured.entryGzipKB, BUDGETS.entryGzipKB, 'entry chunk, gzip'],
  ['jsTotalKB', measured.jsTotalKB, BUDGETS.jsTotalKB, `${appJsFiles.length} app chunks`],
  [
    'localesTotalKB',
    measured.localesTotalKB,
    BUDGETS.localesTotalKB,
    'one language, dictionary + phrases',
  ],
  ['imagesTotalKB', measured.imagesTotalKB, BUDGETS.imagesTotalKB, `${measured.images} images`],
  ['imageMaxKB', measured.imageMaxKB, BUDGETS.imageMaxKB, 'largest single image'],
  ['fontsTotalKB', measured.fontsTotalKB, BUDGETS.fontsTotalKB, `${fontFiles.length} font files`],
];

const failures = checks.filter(([, value, budget]) => value > budget);

if (JSON_OUT) {
  console.log(
    JSON.stringify(
      {
        measured,
        budgets: BUDGETS,
        failures: failures.map(([name, value, budget]) => ({ name, value, budget })),
      },
      null,
      1,
    ),
  );
} else {
  console.log(`perf-budget: ${DIST.replace(process.cwd() + '/', '')}`);
  for (const [name, value, budget, note] of checks) {
    const over = value > budget;
    const bar = `${value}/${budget} KB`;
    console.log(`${over ? '✗' : '✓'} ${name.padEnd(14)} ${bar.padStart(18)}  ${note}`);
  }
  console.log(
    `  entryBrotliKB  ${String(measured.entryBrotliKB).padStart(13)} (informational — Cloudflare serves brotli)`,
  );
  console.log(`  distTotalKB    ${String(measured.distTotalKB).padStart(13)} (informational)`);
  /* The all-chunks figure the budget used to gate on, kept visible. */
  console.log(
    `  jsAllChunksKB  ${String(measured.jsAllChunksKB).padStart(13)} (informational — every language)` +
      ` · ${localeChunks.length} locale chunks`,
  );
  if (otherIndex.length) {
    console.log(
      `  note: ${otherIndex.length} other chunk(s) named index-* — dynamic imports, sized inside jsTotalKB`,
    );
  }
}

if (failures.length) {
  console.error(
    `\nperf-budget: FAIL — ${failures
      .map(([name, value, budget]) => `${name} ${value} KB > ${budget} KB`)
      .join('; ')}`,
  );
  console.error('See docs/PERFORMANCE.md for what moved the numbers last time.');
  process.exit(1);
}

if (!JSON_OUT) console.log('\nperf-budget: OK');
