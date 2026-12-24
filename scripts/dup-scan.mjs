#!/usr/bin/env node
/**
 * dup-scan — cross-file duplication, measured instead of asserted.
 *
 * A six-line window is normalised (trimmed, whitespace collapsed, comments and
 * imports dropped) and hashed; a window that appears in more than one file is
 * reported with its hit count. Six lines is the shortest length at which a
 * finding is usually a real copy rather than an idiom — `flexDirection: 'row'`
 * alone will never reach it, a whole `stateContainer` block will.
 *
 * Run: node scripts/dup-scan.mjs [--min-hits N] [--window N]
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SRC = join(ROOT, 'apps/mobile/src');
const arg = (name, fallback) => {
  const i = process.argv.indexOf(name);
  return i === -1 ? fallback : Number(process.argv[i + 1]);
};
const WINDOW = arg('--window', 6);
const MIN_HITS = arg('--min-hits', 2);
const MIN_KEY = 90;

const walk = (dir, out = []) => {
  for (const entry of readdirSync(dir)) {
    const path = join(dir, entry);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (/\.(ts|tsx)$/.test(entry)) out.push(path);
  }
  return out;
};

const skip = (line) =>
  !line ||
  line.startsWith('//') ||
  line.startsWith('*') ||
  line.startsWith('/*') ||
  line.startsWith('import ');

const windows = new Map();
for (const file of walk(SRC)) {
  const lines = readFileSync(file, 'utf8')
    .split('\n')
    .map((line) => line.trim().replace(/\s+/g, ' '));
  for (let i = 0; i + WINDOW <= lines.length; i += 1) {
    const body = lines.slice(i, i + WINDOW).filter((line) => !skip(line));
    if (body.length < WINDOW - 1) continue;
    const key = body.join('|');
    if (key.length < MIN_KEY) continue;
    const hit = `${relative(ROOT, file)}:${i + 1}`;
    if (!windows.has(key)) windows.set(key, []);
    windows.get(key).push(hit);
  }
}

const findings = [...windows.entries()]
  .map(([key, hits]) => ({ key, hits, files: [...new Set(hits.map((hit) => hit.split(':')[0]))] }))
  .filter((f) => f.hits.length >= MIN_HITS && f.files.length >= 2)
  .sort((a, b) => b.hits.length - a.hits);

console.log(`dup-scan: ${findings.length} cross-file ${WINDOW}-line blocks`);
for (const f of findings.slice(0, 15)) {
  console.log(
    `\n  x${f.hits.length}  ${f.files.map((p) => p.replace('apps/mobile/src/', '')).join('  <->  ')}`,
  );
  console.log(`      ${f.key.split('|').slice(0, 3).join(' / ').slice(0, 140)}`);
}
