/**
 * Every remote photo we ship must have a licence record in the repository.
 *
 * The app already prints per-dish attribution on the Food screen, but that block
 * reads the row's own `image_attribution` / `image_license` columns — it cannot
 * see a row whose columns were filled in wrong, and it cannot see a URL added to
 * a seed that never reached the screen. This test reads the seeds and the record
 * file that `scripts/catalogue/image-credits.mjs` writes, and fails when a URL has
 * no licence behind it or a licence that forbids commercial use.
 *
 * No network: refresh the record with
 *   node scripts/catalogue/image-credits.mjs --write
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '../../..');
const CREDITS = join(ROOT, 'apps/mobile/assets/food/CREDITS.json');

type Credit = { file: string; licence: string; author: string; usedBy: string[]; url: string };

const readSql = (dir: string): string[] => {
  const files: string[] = [];
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) files.push(...readSql(path));
    else if (entry.endsWith('.sql')) files.push(readFileSync(path, 'utf8'));
  }
  return files;
};

const wikimediaUrls = (): string[] => {
  const found = new Set<string>();
  for (const sql of readSql(join(ROOT, 'infrastructure/database'))) {
    for (const match of sql.matchAll(/https:\/\/upload\.wikimedia\.org[^'"\s)]+/g))
      found.add(match[0]);
  }
  return [...found].sort();
};

test('every Wikimedia URL in the seeds has a licence record', () => {
  const urls = wikimediaUrls();
  assert.ok(urls.length > 0, 'expected the seeds to reference at least one Wikimedia photo');

  const credits = (JSON.parse(readFileSync(CREDITS, 'utf8')) as { images: Credit[] }).images;
  const covered = new Map<string, Credit>();
  for (const credit of credits) for (const url of credit.usedBy) covered.set(url, credit);

  for (const url of urls) {
    const credit = covered.get(url);
    assert.ok(credit !== undefined, `${url} has no entry in CREDITS.json`);
    assert.notEqual(credit.licence.trim(), '', `${url} has an empty licence`);
    assert.ok(
      !/non-free|fair use/i.test(credit.licence),
      `${url} is ${credit.licence} — remove it or replace it with a free photo`,
    );
  }
});

test('the record carries an author and a source for each photo', () => {
  const credits = (JSON.parse(readFileSync(CREDITS, 'utf8')) as { images: Credit[] }).images;
  for (const credit of credits) {
    assert.notEqual(credit.author.trim(), '', `${credit.file} has no author — CC BY requires one`);
    assert.match(
      credit.url,
      /^https:\/\/commons\.wikimedia\.org\//,
      `${credit.file} has no source page`,
    );
  }
});
