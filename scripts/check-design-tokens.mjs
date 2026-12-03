#!/usr/bin/env node
/**
 * Design-token guardrail (v1.3).
 *
 * The UI audit found three kinds of drift that no type-checker can catch:
 *   1. Text below the 11px accessibility floor (8px/9px pills and chips).
 *   2. Golden Yellow used as *text* on cream/white surfaces (~1.7:1 contrast).
 *   3. Raw hex literals creeping back into screens instead of tokens.
 *
 * (1) and (2) are hard failures. (3) is reported as a warning count so the
 * remaining mechanical cleanup stays visible without blocking work.
 */
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';

const ROOTS = ['apps/mobile/src', 'packages/shared/src'];
const EXTS = new Set(['.ts', '.tsx']);

const MIN_FONT_SIZE = 11;

async function walk(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const out = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      out.push(...(await walk(full)));
    } else if (EXTS.has(path.extname(entry.name))) {
      out.push(full);
    }
  }
  return out;
}

const files = (await Promise.all(ROOTS.map(walk)))
  .flat()
  // tokens.ts is where the palette itself is defined — it is allowed hex.
  .filter((file) => !file.endsWith(path.join('shared', 'src', 'tokens.ts')));

const errors = [];
let hexCount = 0;
const hexFiles = new Map();

for (const file of files) {
  const source = await readFile(file, 'utf8');
  const lines = source.split('\n');
  const usesCream = /\bSURFACE_CREAM\b/.test(source);
  const usesLight = /\bSURFACE_LIGHT\b/.test(source);

  lines.forEach((line, i) => {
    const where = `${file}:${i + 1}`;
    // `design-ok` on the same or previous line acknowledges a deliberate
    // exception (gold ink on a charcoal surface is correct, not a defect).
    const suppressed =
      /design-ok/.test(line) || (i > 0 && /design-ok/.test(lines[i - 1]));

    // 1. Typography floor
    const fontSize = line.match(/fontSize:\s*(\d+)\b/);
    if (fontSize && Number(fontSize[1]) < MIN_FONT_SIZE) {
      errors.push(
        `${where} — fontSize ${fontSize[1]} is below the ${MIN_FONT_SIZE}px floor`,
      );
    }

    // 2. Gold ink on a light surface
    if (
      !suppressed &&
      (usesCream || usesLight) &&
      /color:\s*BRAND_COLORS\.goldenYellow\b/.test(line)
    ) {
      errors.push(
        `${where} — BRAND_COLORS.goldenYellow as text on a light surface ` +
          `(use BRAND_COLORS.goldPressedText / TEXT_ON_LIGHT.gold)`,
      );
    }

    // 3. Raw hex drift (warning only)
    const hexes = line.match(/#[0-9A-Fa-f]{3,8}\b/g);
    if (hexes && !/rgba?\(/.test(line)) {
      hexCount += hexes.length;
      hexFiles.set(file, (hexFiles.get(file) ?? 0) + hexes.length);
    }
  });
}

if (errors.length > 0) {
  console.error(`\n✖ ${errors.length} design-token violation(s):\n`);
  for (const error of errors.slice(0, 60)) console.error(`  ${error}`);
  if (errors.length > 60) {
    console.error(`  … and ${errors.length - 60} more`);
  }
}

if (hexCount > 0) {
  const worst = [...hexFiles.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([file, count]) => `${count} in ${file}`)
    .join('\n    ');
  console.warn(
    `\n⚠ ${hexCount} raw hex literal(s) in source — prefer shared tokens.\n    ${worst}`,
  );
}

if (errors.length > 0) {
  console.error(`\ncheck:design failed.\n`);
  process.exit(1);
}

console.log('✓ check:design — typography floor + gold-ink contrast OK');
