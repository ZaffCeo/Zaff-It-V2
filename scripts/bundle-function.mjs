#!/usr/bin/env node
// Flattens one edge function and its `../_shared/*.ts` imports into a single
// file, so the function can be deployed through the management API (no Docker).
//
// ## Why this exists
//
// `supabase functions deploy` bundles with Docker. Every GitHub runner has it, so
// CI (`.github/workflows/deploy-functions.yml`) uses the real deploy path and
// nobody needs this script day to day. But Docker is not always available, and a
// fix still has to reach production — the machine that first deployed these
// functions had no Docker either, which is why `auth-otp-guard` and
// `razorpay-create-refund` exist live but were never committed.
//
// ## What it does, precisely
//
// The dependency graph in `_shared/` is flat by design: those modules import only
// each other, never `npm:` packages. Concatenating them in dependency order with
// their relative imports removed is therefore a faithful bundle, not an
// approximation. `npm:` imports stay at the top of the entry file untouched.
//
// Three shapes are handled, and nothing else — a fourth shape should fail loudly
// rather than flatten wrongly:
//   1. `import { a, b } from '../_shared/x.ts'`   (single- or multi-line)
//   2. `import X from '../_shared/x.ts'` / `import * as X from …`
//   3. `export { A as B } from './y.ts'`  → local alias, so both names resolve
//   4. `await import('../_shared/y.ts')`  → namespace object built from y's
//      value exports
//
// The output is then type-checked by the caller with `deno check`, which is what
// catches a bad flatten — a missing symbol or a name collision fails there, not
// in production.
//
// ## Usage
//
//   node scripts/bundle-function.mjs zaffy-ai-assistant
//   deno check --config supabase/functions/deno.json <the printed path>
import { readFileSync, writeFileSync, existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const functionsDir = join(root, 'supabase', 'functions');

/**
 * `import {...} from './x.ts';` — the brace form, possibly spanning lines.
 * The brace body is `[^}]*` on purpose: `[\s\S]*?` also matches across a
 * neighbouring `import ... from 'npm:...'` line and deletes it, which silently
 * drops `z` and `createClient` from scope.
 */
const IMPORT_NAMED = /^import\s+\{([^}]*)\}\s+from\s+'((?:\.{1,2}\/)[^']+\.ts)';?[^\n]*\n/gm;
/** `import X from './x.ts';` and `import * as X from './x.ts';` */
const IMPORT_DEFAULT = /^import\s+(?:\*\s+as\s+)?([\w$]+)\s+from\s+'(\.{1,2}\/[^']+\.ts)';?[^\n]*\n/gm;
/** `export { A as B } from './y.ts';` */
const REEXPORT = /^export\s+\{([^}]*)\}\s+from\s+'(\.{1,2}\/[^']+\.ts)';?[^\n]*\n/gm;
/** `await import('./y.ts')` */
const DYNAMIC_IMPORT = /await\s+import\s*\(\s*'(\.{1,2}\/[^']+\.ts)'\s*\)/g;

/**
 * Value exports of a module, so a lazily-imported one can become a namespace
 * object. Type-only exports are excluded — they cannot appear in an object
 * literal, and the flatten keeps the type declarations themselves.
 */
function valueExports(code) {
  const names = new Set();
  for (const m of code.matchAll(
    /^export\s+(?:const|let|var|function|class|enum)\s+([\w$]+)/gm,
  )) {
    names.add(m[1]);
  }
  for (const m of code.matchAll(/^export\s+\{([^}]*)\}(?![\s]*from)/gm)) {
    for (const part of m[1].split(',')) {
      const piece = part.trim();
      if (!piece || piece.startsWith('type ')) continue;
      const [from, to] = piece.split(/\s+as\s+/).map((s) => s.trim());
      names.add(to ?? from);
    }
  }
  return [...names];
}

/** Reads a module: strips relative imports, reports the files it depends on. */
function loadModule(absPath) {
  const raw = readFileSync(absPath, 'utf8');
  const deps = [];
  const push = (spec) => deps.push(resolve(dirname(absPath), spec));

  let code = raw.replace(IMPORT_NAMED, (_, _names, spec) => {
    push(spec);
    return '';
  });
  code = code.replace(IMPORT_DEFAULT, (_, _bind, spec) => {
    push(spec);
    return '';
  });
  code = code.replace(REEXPORT, (_, named, spec) => {
    push(spec);
    // `export { TAGLINES as SIGNATURES } from './identity.ts'` becomes a local
    // alias of the symbol the flattened bundle already defines, so a consumer of
    // either name sees the same value.
    return `${named
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean)
      .map((p) => {
        const [from, to] = p.split(/\s+as\s+/).map((s) => s.trim());
        return `const ${to ?? from} = ${from};`;
      })
      .join('\n')}\n`;
  });
  const dynamicTargets = [];
  code = code.replace(DYNAMIC_IMPORT, (_, spec) => {
    const target = resolve(dirname(absPath), spec);
    push(spec);
    dynamicTargets.push(target);
    const base = spec.split('/').pop().replace(/\.ts$/, '');
    return `__namespace_${base}`;
  });

  return { code, deps, raw, dynamicTargets };
}

/** Depth-first, dependency before dependent, each module emitted once. */
const emitted = new Set();
const order = [];

function visit(absPath) {
  if (emitted.has(absPath)) return;
  emitted.add(absPath);
  const mod = loadModule(absPath);
  for (const dep of mod.deps) visit(dep);
  order.push({ absPath, ...mod });
}

const slug = process.argv[2];
if (!slug) {
  console.error('usage: node scripts/bundle-function.mjs <function-slug>');
  process.exit(1);
}
const entryPath = join(functionsDir, slug, 'index.ts');
if (!existsSync(entryPath)) {
  console.error(`no such function: supabase/functions/${slug}/index.ts`);
  process.exit(1);
}

visit(entryPath);

const chunks = [];
const namespaces = [];
const needsNamespace = new Set();
for (const { dynamicTargets } of order) {
  for (const target of dynamicTargets) needsNamespace.add(target);
}
for (const { absPath, code, raw } of order) {
  const rel = absPath.startsWith(functionsDir)
    ? absPath.slice(functionsDir.length + 1)
    : absPath;
  chunks.push(`// ===== ${rel} =====\n${code.trim()}\n`);
  // A module that some other module imports dynamically needs a namespace
  // object standing in for the module namespace the runtime would have built.
  if (needsNamespace.has(absPath)) {
    const base = absPath.split('/').pop().replace(/\.ts$/, '');
    const names = valueExports(raw);
    namespaces.push(
      `// Stands in for \`await import('./${base}.ts')\` in the flattened bundle.\n` +
        `const __namespace_${base} = { ${names.join(', ')} };\n`,
    );
  }
}

const out = [
  `// GENERATED by scripts/bundle-function.mjs from supabase/functions/${slug}/`,
  '// Do not edit. Edit the sources and re-run the script.',
  '',
  ...chunks,
  ...namespaces,
].join('\n');

// The flatten must not touch the `npm:` imports: they are the only thing keeping
// `z` and `createClient` in scope. Assert rather than assume — a regex that
// over-reaches produces a bundle that only fails at runtime.
for (const spec of ['npm:@supabase/supabase-js', 'npm:zod']) {
  if (
    (readFileSync(entryPath, 'utf8').match(new RegExp(`from '${spec}`, 'g')) ?? []).length >
      0 &&
    (out.match(new RegExp(`from '${spec}`, 'g')) ?? []).length === 0
  ) {
    console.error(`bundle lost the entry file's ${spec} import`);
    process.exit(1);
  }
}

// A fixed /tmp path is guessable and the file is then handed to a deploy, so a
// local attacker could pre-create it or swap it between write and use. A fresh
// directory with mode 0700 (mkdtempSync) removes both games.
const outDir = mkdtempSync(join(tmpdir(), 'zaff-bundle-'));
const outPath = join(outDir, `${slug}.bundle.ts`);
writeFileSync(outPath, out);
console.log(outPath);
console.log(`${out.split('\n').length} lines, ${out.length} bytes`);
