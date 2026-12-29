/**
 * Every bundled pack image must have a licence record.
 *
 * Why: the app used to ship 26 photographs of third-party packaging with no
 * author, source or licence recorded anywhere (docs/legal/third-party-names-2026-12-23.md).
 * They were replaced on 2026-12-28 by own unbranded art and Open Food Facts
 * photos, and this test keeps it that way: a new `require` in packArt.ts with no
 * entry in assets/catalogue/CREDITS.json fails, and so does a "Preview" /
 * unlicensed stock row creeping back in.
 */
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import test from 'node:test';

const ROOT = resolve(import.meta.dirname, '../../..');
const ASSETS = join(ROOT, 'apps/mobile/assets');
const PACK_ART = join(ROOT, 'apps/mobile/src/features/catalogue/packArt.ts');
const CREDITS = join(ASSETS, 'catalogue/CREDITS.json');

type Credit = {
  file: string;
  sku: string;
  product: string;
  source: string;
  licence: string;
  author: string;
  url: string;
};

const credits = (JSON.parse(readFileSync(CREDITS, 'utf8')) as { images: Credit[] }).images;

const requiredAssets = (): string[] => {
  const source = readFileSync(PACK_ART, 'utf8');
  return [...source.matchAll(/require\('\.\.\/\.\.\/\.\.\/assets\/([^']+)'\)/g)].map(
    (match) => match[1] as string,
  );
};

test('every pack image required by packArt.ts has a CREDITS.json entry', () => {
  const required = requiredAssets();
  assert.ok(required.length > 0, 'expected packArt.ts to require at least one image');
  const covered = new Set(credits.map((credit) => credit.file));
  for (const file of required) {
    assert.ok(covered.has(file), `${file} is required by packArt.ts but missing from CREDITS.json`);
    assert.ok(existsSync(join(ASSETS, file)), `${file} is listed but does not exist`);
  }
  for (const credit of credits) {
    assert.ok(required.includes(credit.file), `${credit.file} is in CREDITS.json but not required`);
  }
});

test('no pack entry is an unlicensed stock preview', () => {
  for (const credit of credits) {
    assert.notEqual(credit.source.trim(), '', `${credit.file} has no source`);
    assert.notEqual(credit.licence.trim(), '', `${credit.file} has no licence`);
    assert.notEqual(credit.author.trim(), '', `${credit.file} has no author`);
    assert.ok(
      !/preview|stock library|unlicensed|istock|dreamstime|shutterstock|alamy|depositphotos/i.test(
        `${credit.source} ${credit.licence}`,
      ),
      `${credit.file} still records a stock preview: ${credit.source}`,
    );
    const isOwn = /Own work/i.test(credit.licence);
    const isOff = /Open Food Facts/.test(credit.source);
    assert.ok(isOwn || isOff, `${credit.file} must be own art or an Open Food Facts photo`);
    if (isOff) assert.match(credit.url, /^https:\/\/world\.openfoodfacts\.org\//);
  }
});
