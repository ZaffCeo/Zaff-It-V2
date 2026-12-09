#!/usr/bin/env node
/**
 * check-doc-drift — how far is this repo from the ecosystem it depends on?
 *
 * WHY THIS EXISTS
 *
 * `api-lookup.mjs` answers "what does this API look like", but only for what is
 * installed. The other half of writing current code is knowing whether the
 * installed version is still current: reading the declarations of a package six
 * major versions behind teaches you a correct API for a world that moved on.
 *
 * This asks the npm registry for each pinned dependency's latest version and
 * classifies the gap. Patch drift is normal and harmless. A **major** gap is the
 * signal that documentation and this repo have diverged, and that a model relying
 * on its own memory will be wrong in both directions at once.
 *
 * DELIBERATELY NOT PART OF `npm run verify`
 *
 * It needs the network. A gate that fails when the registry is unreachable
 * teaches people to ignore gates. Run it when you are about to work on an area
 * and want to know whether to trust your instincts about that area.
 *
 * USAGE
 *   node scripts/check-doc-drift.mjs            # humans
 *   node scripts/check-doc-drift.mjs --json     # scripts
 *   node scripts/check-doc-drift.mjs --strict   # exit 1 on any major gap
 */

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const MOBILE = join(ROOT, 'apps/mobile/package.json');
const REGISTRY = 'https://registry.npmjs.org';

/**
 * The packages worth watching: the ones whose API this app writes against every
 * day. React and TypeScript are here because a JSX/typing change is a codebase
 * change, not a trivia question.
 */
const WATCHED = [
  'expo',
  'react',
  'react-native',
  'react-dom',
  '@supabase/supabase-js',
  '@shopify/flash-list',
  'expo-image',
  'react-native-reanimated',
  'react-native-safe-area-context',
  'react-native-screens',
  '@react-navigation/native',
  '@react-navigation/native-stack',
  'typescript',
];

const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));

/** `~58.1.0` / `^2.49.0` / `4.7.1` → the numeric parts, or null if not a version. */
function parseVersion(range) {
  if (typeof range !== 'string') return null;
  const match = /(\d+)\.(\d+)\.(\d+)/.exec(range);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

/**
 * Which part of the version actually differs.
 *
 * Semver's own rule, not ours: the fields the author bumps are a promise about
 * what may break, and that promise is the only thing that decides whether an
 * installed API can be trusted to match current docs.
 */
function classify(pinned, latest) {
  if (!pinned || !latest) return 'unknown';
  if (pinned[0] !== latest[0]) return 'major';
  if (pinned[1] !== latest[1]) return 'minor';
  if (pinned[2] !== latest[2]) return 'patch';
  return 'same';
}

async function latestOf(name) {
  const url = `${REGISTRY}/${name.replace('/', '%2f')}`;
  const res = await fetch(url, { headers: { Accept: 'application/vnd.npm.install-v1+json' } });
  if (!res.ok) throw new Error(`${name}: HTTP ${res.status}`);
  const meta = await res.json();
  return meta['dist-tags']?.latest ?? null;
}

function collectPinned() {
  const mobile = readJson(MOBILE);
  const all = { ...mobile.dependencies, ...mobile.devDependencies };
  const rootPath = join(ROOT, 'package.json');
  let root = {};
  try {
    const rootPkg = readJson(rootPath);
    root = { ...rootPkg.dependencies, ...rootPkg.devDependencies };
  } catch {
    /* a repo without a root manifest is still checkable */
  }
  const merged = { ...root, ...all };
  return WATCHED.filter((name) => name in merged).map((name) => ({
    name,
    range: merged[name],
  }));
}

async function main(argv) {
  const json = argv.includes('--json');
  const strict = argv.includes('--strict');

  const pinned = collectPinned();
  const results = await Promise.all(
    pinned.map(async ({ name, range }) => {
      const pinnedVersion = parseVersion(range);
      try {
        const latest = await latestOf(name);
        const latestVersion = parseVersion(latest);
        return {
          name,
          range,
          installed: pinnedVersion ? pinnedVersion.join('.') : null,
          latest,
          gap: classify(pinnedVersion, latestVersion),
        };
      } catch (error) {
        return {
          name,
          range,
          installed: null,
          latest: null,
          gap: 'unreachable',
          error: String(error),
        };
      }
    }),
  );

  const reachable = results.filter((r) => r.gap !== 'unreachable');
  if (reachable.length === 0) {
    if (json)
      console.log(JSON.stringify({ ok: false, reason: 'registry unreachable', results }, null, 2));
    else console.error('npm registry unreachable — drift cannot be measured right now.');
    return 0; // never blocks; it is a lens, not a gate
  }

  const majors = results.filter((r) => r.gap === 'major');

  if (json) {
    console.log(
      JSON.stringify({ ok: majors.length === 0, majors: majors.length, results }, null, 2),
    );
    return strict && majors.length > 0 ? 1 : 0;
  }

  console.log('Documentation drift against the npm registry\n');
  const width = Math.max(...results.map((r) => r.name.length));
  for (const r of results) {
    const mark = r.gap === 'major' ? '!!' : r.gap === 'same' ? '  ' : ' ·';
    const detail =
      r.gap === 'unreachable' ? 'could not reach registry' : `${r.installed} → ${r.latest}`;
    console.log(`  ${mark} ${r.name.padEnd(width)}  ${detail}   (${r.gap})`);
  }

  console.log('');
  if (majors.length === 0) {
    console.log(
      'No major gaps: the declarations in node_modules describe the same API the\n' +
        'ecosystem documents. Reading installed code is safe (see AGENTS.md §1).',
    );
    return 0;
  }
  console.log(
    `${majors.length} major gap(s): ${majors.map((m) => m.name).join(', ')}.\n` +
      'Do not trust memory for those packages — read node_modules declarations\n' +
      'or the pinned version of their docs, not "latest".',
  );
  return strict ? 1 : 0;
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error) => {
    console.error(error);
    process.exitCode = 1;
  },
);
