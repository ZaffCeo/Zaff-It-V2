#!/usr/bin/env node
/**
 * api-lookup — the API you actually have installed, not the one in a model's
 * training data.
 *
 * WHY THIS EXISTS
 *
 * Twice in round 38 I wrote code against an API that does not exist:
 * `TYPOGRAPHY.headlineSm` (the real key is `titleMd`) and `SURFACE_CREAM.textMuted`
 * guessed at rather than read. Both were caught by `tsc`, both cost a build cycle.
 * The cause is not carelessness, it is that guessing is cheaper than finding: the
 * truth was in a 700-line `tokens.ts` and a 400-file `node_modules/react-native`.
 *
 * Context7 solves this class of problem for the wider ecosystem — it pulls
 * version-specific docs from a hosted index. It is not reachable from this sandbox
 * (`mcp.context7.com` and `api.context7.com` both return 000). But **the exact
 * declarations for every installed package are already on disk**: ~1,800 `.d.ts`
 * files across react-native, reanimated, expo-image, flash-list, supabase-js.
 * They are the same information Context7 would serve, at the precise version
 * pinned in this repo, with no network and nothing to hallucinate.
 *
 * WHAT IT DOES NOT DO
 *
 * It does not know about anything you have not installed, and it does not read
 * prose docs. If a package is missing, it says so rather than guessing.
 *
 * USAGE
 *   node scripts/api-lookup.mjs tokens TYPOGRAPHY
 *       → every TYPOGRAPHY.* key with its type, read from the real declaration
 *   node scripts/api-lookup.mjs tokens --keys SURFACE_CREAM
 *       → just the member names
 *   node scripts/api-lookup.mjs expo-image Image props
 *       → search a package's declaration files for a symbol
 *   node scripts/api-lookup.mjs tokens --verify TYPOGRAPHY.headlineSm
 *       → exit 1 if that path does not exist (for scripts and pre-commit)
 *   node scripts/api-lookup.mjs --packages
 *       → what is installed and how much declaration surface each carries
 *
 * EXIT CODES
 *   0 found · 1 not found or bad usage · 2 package not installed
 */

import { existsSync, readFileSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const TOKENS_FILE = join(ROOT, 'packages/shared/src/tokens.ts');
/*
 * Directories never worth walking. `build` and `dist` are deliberately NOT here:
 * an enormous number of npm packages — expo-image among them — ship their
 * published .d.ts files *inside* build/. Pruning it made the tool silently report
 * "no declaration mentions contentFit" for a package where it appears seven
 * times, which is the exact failure mode this tool exists to prevent.
 */
const STOP = new Set(['node_modules', '.git', 'coverage', '.expo', '__tests__', '.turbo']);

/** Every `.d.ts` under a package directory, in a stable order. */
function declarationFiles(pkgDir) {
  const out = [];
  const walk = (dir, seen) => {
    // This workspace is a pnpm monorepo: `node_modules/react-native` is a
    // symlink into .pnpm/... and readdir with `withFileTypes` reports the LINK,
    // not the directory behind it. Following it by realpath is what makes the
    // difference between 328 declarations and zero — the first version of this
    // script silently reported 0 for flash-list and supabase-js that way.
    let real;
    try {
      real = realpathSync(dir);
    } catch {
      return;
    }
    if (seen.has(real)) return;
    seen.add(real);

    for (const entry of readdirSync(real, { withFileTypes: true })) {
      const full = join(real, entry.name);
      if (entry.isDirectory()) {
        if (STOP.has(entry.name)) continue;
        walk(full, seen);
      } else if (entry.name.endsWith('.d.ts')) {
        try {
          if (statSync(full).size < 400_000) out.push(full);
        } catch {
          /* a dangling link is not a declaration */
        }
      }
    }
  };
  walk(pkgDir, new Set());
  return out.sort();
}

/** Locate a package's directory, preferring the workspace-local copy. */
function resolvePackage(name) {
  const candidates = [
    join(ROOT, 'apps/mobile/node_modules', name),
    join(ROOT, 'node_modules', name),
    join(ROOT, 'packages/shared/node_modules', name),
  ];
  return candidates.find((dir) => existsSync(dir)) ?? null;
}

/**
 * Some packages ship no `.d.ts` at all — flash-list v2 and supabase-js both
 * publish TypeScript sources that consumers compile. Searching `.ts` handles
 * those; the declarations-only search would have reported them as empty.
 */
function typeFiles(pkgDir) {
  const decls = declarationFiles(pkgDir);
  if (decls.length > 0) return decls;
  const out = [];
  const seen = new Set();
  const walk = (dir) => {
    let real;
    try {
      real = realpathSync(dir);
    } catch {
      return;
    }
    if (seen.has(real)) return;
    seen.add(real);
    for (const entry of readdirSync(real, { withFileTypes: true })) {
      const full = join(real, entry.name);
      if (entry.isDirectory()) {
        if (STOP.has(entry.name) || (entry.name === 'src' && out.length > 400)) continue;
        walk(full);
      } else if (/\.(d\.)?tsx?$/.test(entry.name) && !entry.name.endsWith('.test.ts')) {
        try {
          if (statSync(full).size < 400_000) out.push(full);
        } catch {
          /* ignore */
        }
      }
    }
  };
  walk(pkgDir);
  return out.sort();
}

/**
 * Read a `const X = { ... } as const` block out of a TS source file and list its
 * top-level keys.
 *
 * Deliberately a brace counter rather than a regex or a real parser: the goal is
 * one section of one known file, the file is formatted by the same toolchain, and
 * a dependency-free reader is one more thing that cannot drift.
 */
function objectKeys(source, name) {
  const head = new RegExp(`(?:export\\s+)?const\\s+${name}\\s*(?::[^=]+)?=\\s*\\{`);
  const match = head.exec(source);
  if (!match) return null;

  const start = source.indexOf('{', match.index);
  let depth = 0;
  let end = start;
  for (let i = start; i < source.length; i++) {
    if (source[i] === '{') depth++;
    else if (source[i] === '}') {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  const body = source.slice(start + 1, end);

  const keys = new Map();
  let nested = 0;
  let line = '';
  for (const ch of body) {
    if (ch === '{' || ch === '[') nested++;
    if (ch === '}' || ch === ']') nested--;
    if (nested === 0 && ch === ',') {
      const key = /^\s*([A-Za-z0-9_$]+)\s*:/.exec(line);
      if (key) keys.set(key[1], line.trim());
      line = '';
    } else {
      line += ch;
    }
  }
  const tail = /^\s*([A-Za-z0-9_$]+)\s*:/.exec(line);
  if (tail) keys.set(tail[1], line.trim());
  return keys;
}

/**
 * The dotted values under a token group, e.g. `TYPOGRAPHY.titleMd.fontSize: 15`.
 *
 * A token object is nested (`{ titleMd: { fontSize: 15, lineHeight: 20 } }`), and
 * the question that actually gets asked is "what keys exist at the leaf", which a
 * plain key list cannot answer.
 */
function flattenGroup(source, name) {
  const keys = objectKeys(source, name);
  if (!keys) return null;
  const flat = [];
  for (const [key, raw] of keys) {
    const inner = raw.indexOf('{');
    if (inner === -1) {
      flat.push([`${name}.${key}`, raw.replace(/^\s*[A-Za-z0-9_$]+\s*:\s*/, '')]);
      continue;
    }
    // One level of nesting is what token files use; recurse shallowly.
    let depth = 0;
    let body = '';
    for (const ch of raw.slice(inner)) {
      if (ch === '{') depth++;
      if (ch === '}') depth--;
      if (depth > 0 && !(depth === 1 && ch === '{')) body += ch;
    }
    for (const line of body.split(',')) {
      const leaf = /^\s*([A-Za-z0-9_$]+)\s*:\s*(.+)$/.exec(line);
      if (leaf) flat.push([`${name}.${key}.${leaf[1]}`, leaf[2].trim()]);
    }
  }
  return flat;
}

function cmdPackages() {
  const wanted = [
    'react-native',
    'react',
    'expo',
    'expo-image',
    '@shopify/flash-list',
    'react-native-reanimated',
    '@react-navigation/native',
    '@supabase/supabase-js',
  ];
  console.log('Installed versions and declaration surface\n');
  for (const name of wanted) {
    const dir = resolvePackage(name);
    if (!dir) {
      console.log(`  ${name.padEnd(30)} not installed`);
      continue;
    }
    let version = '?';
    try {
      version = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).version;
    } catch {
      /* version is cosmetic here */
    }
    const files = declarationFiles(dir).length || typeFiles(dir).length;
    console.log(`  ${name.padEnd(30)} ${version.padEnd(12)} ${files} .d.ts`);
  }
  console.log(
    '\nThese declarations are the exact API this repo compiles against — ' +
      'authoritative over any model memory.',
  );
}

function cmdTokens(group, { verify, keysOnly }) {
  if (!existsSync(TOKENS_FILE)) {
    console.error(`tokens file not found: ${TOKENS_FILE}`);
    return 1;
  }
  const source = readFileSync(TOKENS_FILE, 'utf8');

  if (verify) {
    const [root, ...rest] = verify.split('.');
    if (root !== group) {
      console.error(`--verify expects a path under ${group}, got ${verify}`);
      return 1;
    }
    const flat = flattenGroup(source, group);
    if (!flat) {
      console.error(`${group} is not a plain object literal in tokens.ts`);
      return 1;
    }
    const hit = flat.find(([path]) => path === verify);
    if (hit) {
      console.log(`OK   ${hit[0]} = ${hit[1]}`);
      return 0;
    }
    const near = flat
      .map(([path]) => path)
      .filter((path) => path.startsWith(`${group}.${rest[0]}`));
    console.error(`MISSING  ${verify}`);
    if (near.length > 0) {
      console.error('\nClosest real options:');
      for (const path of near.slice(0, 12)) console.error(`  ${path}`);
    }
    return 1;
  }

  const flat = flattenGroup(source, group);
  if (!flat) {
    // Fall back to a plain key list for shapes that are not `const X = {...}`.
    const keys = objectKeys(source, group);
    if (!keys) {
      console.error(`${group} not found in tokens.ts`);
      return 1;
    }
    for (const key of keys.keys()) console.log(key);
    return 0;
  }
  /*
   * A group built by spreading another object (`{ ...DERIVED }`) has no keys a
   * text reader can see. Returning an empty list here would be the worst outcome
   * for a lookup tool: it reads exactly like "this group is empty", and the next
   * thing anyone does is conclude the tokens do not exist. Say what is actually
   * happening and point at the type, which the compiler can resolve.
   */
  if (flat.length === 0) {
    const spread = /(?:export\s+)?const\s+\w+\s*=\s*\{\s*\.\.\.(\w+)/.exec(
      source.slice(source.indexOf(`const ${group}`)),
    );
    console.error(
      `${group} is assembled at runtime (${spread ? `it spreads ...${spread[1]}` : 'no literal keys'}), ` +
        'so its members cannot be listed from the source text.\n' +
        'The compiler knows them: hover the symbol in your editor, or grep for a\n' +
        'usage — `grep -rh "BRAND_COLORS\\." apps/mobile/src | sort -u`.',
    );
    return 1;
  }

  if (keysOnly) {
    const seen = new Set();
    for (const [path] of flat) {
      const key = path.split('.')[1];
      if (!seen.has(key)) {
        seen.add(key);
        console.log(key);
      }
    }
    return 0;
  }
  for (const [path, value] of flat) console.log(`${path.padEnd(42)} ${value}`);
  return 0;
}

function cmdPackage(pkgName, query) {
  const dir = resolvePackage(pkgName);
  if (!dir) {
    console.error(`${pkgName} is not installed — nothing to look up.`);
    return 2;
  }
  const files = typeFiles(dir);
  const needle = query.toLowerCase();
  let hits = 0;
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    if (!text.toLowerCase().includes(needle)) continue;
    const lines = text.split('\n');
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].toLowerCase().includes(needle)) continue;
      // Three lines of context: a declaration's meaning is usually its signature
      // plus a doc comment above it.
      const from = Math.max(0, i - 2);
      const to = Math.min(lines.length, i + 3);
      console.log(`\n${relative(ROOT, file)}:${i + 1}`);
      for (let j = from; j < to; j++) console.log(`  ${lines[j]}`);
      hits++;
      if (hits >= 25) {
        console.log('\n(25 matches — narrow the query)');
        return 0;
      }
    }
  }
  if (hits === 0) {
    console.error(`No declaration in ${pkgName} mentions "${query}".`);
    console.error(
      'If the package is right, the symbol may be in a subpath export — try a shorter term.',
    );
    return 1;
  }
  return 0;
}

function main(argv) {
  const args = argv.slice(2);
  if (args.length === 0 || args[0] === '--help' || args[0] === '-h') {
    console.log(
      readFileSync(import.meta.filename, 'utf8')
        .split('*/')[0]
        .replace(/^\/\*\*?/, ''),
    );
    return 0;
  }
  if (args[0] === '--packages') return cmdPackages();

  const [target, ...rest] = args;
  if (target === 'tokens') {
    const verifyIndex = rest.indexOf('--verify');
    const verifyPath = verifyIndex >= 0 ? rest[verifyIndex + 1] : null;
    // `--verify TYPOGRAPHY.titleMd` carries its own group; the other two forms
    // name the group on its own.
    const group = verifyPath ? verifyPath.split('.')[0] : rest.find((a) => !a.startsWith('--'));
    if (!group) {
      console.error('usage: api-lookup.mjs tokens <GROUP> [--keys] | tokens --verify GROUP.path');
      return 1;
    }
    return cmdTokens(group, {
      verify: verifyPath,
      keysOnly: rest.includes('--keys'),
    });
  }

  const query = rest.filter((a) => !a.startsWith('--')).join(' ');
  if (!query) {
    console.error('usage: api-lookup.mjs <package> <symbol>');
    return 1;
  }
  return cmdPackage(target, query);
}

process.exitCode = main(process.argv);
