#!/usr/bin/env node
/**
 * image-credits — the licence record for every remote food photo we ship.
 *
 * Why this exists: 14 of the food-menu seed rows point at
 * `upload.wikimedia.org`. Those files are free licences, but 13 of them are
 * **CC BY-SA**, which requires attribution — and until this script existed the
 * repository had no record of who took them. A hotlink is not a licence.
 *
 * What it does: reads every `upload.wikimedia.org` URL out of the SQL seeds,
 * asks the Commons API for `LicenseShortName`, `Artist` and `LicenseUrl`, and
 * writes `apps/mobile/assets/food/CREDITS.json`. It exits 1 if any file is
 * missing or non-free, so a future seed cannot quietly add a fair-use image.
 *
 * Run: node scripts/catalogue/image-credits.mjs [--write]
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../..');
const OUT = join(ROOT, 'apps/mobile/assets/food/CREDITS.json');
const API = 'https://commons.wikimedia.org/w/api.php';
const UA = 'ZaffIt-image-credits/1.0 (dev@zaff-it.in)';

const sqlFiles = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path);
    else if (entry.endsWith('.sql')) sqlFiles.push(path);
  }
};
walk(join(ROOT, 'infrastructure/database'));

const urls = new Set();
for (const file of sqlFiles) {
  for (const match of readFileSync(file, 'utf8').matchAll(
    /https:\/\/upload\.wikimedia\.org[^'"\s)]+/g,
  )) {
    urls.add(match[0]);
  }
}

/** `.../commons/thumb/a/ab/Name.jpg/960px-Name.jpg` → `File:Name.jpg`. */
const fileTitle = (url) => {
  const parts = url.split('/commons/')[1]?.split('/');
  if (parts === undefined) return null;
  const name = url.includes('/thumb/') ? parts.at(-2) : parts.at(-1);
  /* The API returns titles with spaces; URLs use underscores. */
  return name === undefined ? null : `File:${decodeURIComponent(name).replace(/_/g, ' ')}`;
};

const titles = [...new Set([...urls].map(fileTitle).filter((t) => t !== null))].sort();
if (titles.length === 0) {
  console.log('image-credits: no remote images referenced by the seeds');
  process.exit(0);
}

const params = new URLSearchParams({
  action: 'query',
  format: 'json',
  titles: titles.join('|'),
  prop: 'imageinfo',
  iiprop: 'extmetadata|url',
  iiextmetadatafilter: 'LicenseShortName|Artist|LicenseUrl|UsageTerms|NonFree',
});
const response = await fetch(`${API}?${params}`, { headers: { 'User-Agent': UA } });
if (!response.ok) {
  console.error(`image-credits: Commons API returned ${response.status}`);
  process.exit(2);
}
const pages = (await response.json()).query.pages;

const stripHtml = (value) =>
  value
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
const problems = [];
const credits = [];

for (const page of Object.values(pages)) {
  const info = page.imageinfo?.[0];
  if (info === undefined) {
    problems.push(`${page.title}: not found on Commons`);
    continue;
  }
  const meta = info.extmetadata ?? {};
  const field = (key) => stripHtml(meta[key]?.value ?? '');
  const licence = field('LicenseShortName');
  const nonFree = field('NonFree').toLowerCase() === 'true';
  if (nonFree || licence === '') {
    problems.push(`${page.title}: ${nonFree ? 'non-free' : 'no licence recorded'}`);
  }
  credits.push({
    file: page.title,
    licence,
    licenceUrl: field('LicenseUrl'),
    author: field('Artist'),
    url: info.descriptionurl,
    usedBy: [...urls].filter((url) => fileTitle(url) === page.title),
  });
}

credits.sort((a, b) => a.file.localeCompare(b.file));
const payload = {
  generatedBy: 'scripts/catalogue/image-credits.mjs',
  note: 'CC BY / CC BY-SA require the author and licence to be shown with the photo. Anything listed here must be credited in the app.',
  images: credits,
};

if (process.argv.includes('--write')) {
  writeFileSync(OUT, `${JSON.stringify(payload, null, 2)}\n`);
  console.log(`image-credits: wrote ${credits.length} entries to ${OUT.replace(ROOT + '/', '')}`);
} else {
  console.log(JSON.stringify(payload, null, 2));
}

if (problems.length > 0) {
  console.error(`image-credits: ${problems.length} problem(s)\n  ${problems.join('\n  ')}`);
  process.exit(1);
}
