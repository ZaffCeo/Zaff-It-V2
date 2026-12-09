#!/usr/bin/env node
/**
 * Every tool Zaffy can call must have a permission tier.
 *
 * ── WHY ─────────────────────────────────────────────────────────────────────
 * The charter's rule is "enforce Level 1/2/3 on the backend, never rely on
 * prompt text". `_shared/permissions.ts` is that enforcement, and it fails
 * closed: an unclassified tool name is refused at runtime.
 *
 * But failing closed at runtime means a new feature silently stops working and
 * the shopkeeper reads it as "Zaffy is broken". So the same question is asked at
 * build time, where the answer is a red check instead of a support ticket:
 * every tool registered in `ALL_TOOLS` must appear in exactly one of
 * LEVEL_1_TOOLS / LEVEL_2_TOOLS / LEVEL_3_TOOLS.
 *
 * ── THE OTHER DIRECTION ─────────────────────────────────────────────────────
 * A name in LEVEL_3_TOOLS that is ALSO in ALL_TOOLS means a restricted action is
 * registered and executable — the exact thing the charter forbids. That is a
 * hard failure, not a warning: if the gate can pass while `place_order` is a
 * live tool, the gate proves nothing.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FN = join(ROOT, 'supabase/functions/zaffy-ai-assistant/index.ts');
const PERMS = join(ROOT, 'supabase/functions/_shared/permissions.ts');

/**
 * Tool names from the edge function's tool definitions.
 *
 * `name: 'x',` is the shape in this file for every tool. Matches only inside the
 * tool array region (after `const customerTools` / `merchantTools` declare
 * arrays) so an unrelated object literal with a `name` field is not picked up.
 */
function toolNames(source) {
  const start = source.indexOf('const customerTools');
  if (start === -1) return [];
  const region = source.slice(start);
  const end = region.indexOf('export const ALL_TOOLS');
  const body = end === -1 ? region : region.slice(0, end);
  return [...body.matchAll(/^\s*name:\s*'([a-z0-9_]+)'/gm)].map((m) => m[1]);
}

/** Names inside one `export const LEVEL_N_TOOLS = new Set([...])`. */
function setMembers(source, constName) {
  const m = new RegExp(`export const ${constName} = new Set\\(\\[([\\s\\S]*?)\\]\\);`).exec(source);
  if (!m) return null;
  return [...m[1].matchAll(/'([a-z0-9_]+)'/g)].map((x) => x[1]);
}

const fnSource = readFileSync(FN, 'utf8');
const permsSource = readFileSync(PERMS, 'utf8');

const problems = [];

const registered = [...new Set(toolNames(fnSource))];
if (registered.length === 0) {
  problems.push('could not read any tool names from the edge function — the parser is stale');
}

const l1 = setMembers(permsSource, 'LEVEL_1_TOOLS');
const l2 = setMembers(permsSource, 'LEVEL_2_TOOLS');
const l3 = setMembers(permsSource, 'LEVEL_3_TOOLS');
for (const [name, set] of [
  ['LEVEL_1_TOOLS', l1],
  ['LEVEL_2_TOOLS', l2],
  ['LEVEL_3_TOOLS', l3],
]) {
  if (set === null)
    problems.push(`_shared/permissions.ts: ${name} not found — the gate cannot check it`);
}

if (problems.length === 0) {
  const tiered = new Set([...l1, ...l2, ...l3]);

  for (const tool of registered) {
    const inL1 = l1.includes(tool);
    const inL2 = l2.includes(tool);
    const inL3 = l3.includes(tool);
    const count = [inL1, inL2, inL3].filter(Boolean).length;
    if (count === 0) {
      problems.push(
        `tool "${tool}" is registered but has NO permission tier — it would be refused at runtime ` +
          '(fail-closed) and read to the user as "Zaffy is broken". Add it to LEVEL_1_TOOLS or LEVEL_2_TOOLS.',
      );
    } else if (count > 1) {
      problems.push(`tool "${tool}" is in more than one level — a tool has exactly one tier`);
    }
  }

  /* The charter's hard rule: a restricted action must not be executable. */
  for (const tool of l3) {
    if (registered.includes(tool)) {
      problems.push(
        `LEVEL_3 tool "${tool}" is ALSO registered in ALL_TOOLS — a restricted action is executable. ` +
          "The charter: 'backend must reject any Level 3 tool call'. Remove the tool, or demote it deliberately.",
      );
    }
  }

  /* A tier that names a tool nobody registers is dead config; it will never
   * protect anything and it hides the fact that the real tool is untiered. */
  for (const tieredName of tiered) {
    if (!registered.includes(tieredName) && !l3.includes(tieredName)) {
      problems.push(
        `"${tieredName}" is in a permission tier but is not a registered tool — stale entry, ` +
          'or a tool that was renamed and left untiered under its new name.',
      );
    }
  }
}

if (problems.length) {
  console.error(`permissions FAILED — ${problems.length} problem(s)`);
  for (const p of problems) console.error(`  x ${p}`);
  console.error(
    `\n${registered.length} tools registered · L1 ${l1?.length ?? '?'} · L2 ${l2?.length ?? '?'} · L3 ${l3?.length ?? '?'}`,
  );
  process.exit(1);
}

/*
 * `deno check` — the same command CI runs.
 *
 * Added after a real miss: the charter work typechecked in `npm run verify`
 * (which uses tsc on apps/mobile) but failed CI's Deno job, because the edge
 * functions are a separate program with their own config and `tsc -p
 * apps/mobile` never looks at them. A local gate that disagrees with CI is worse
 * than no gate: it teaches you to trust a green tick that means nothing.
 *
 * Skipped (not failed) when Deno is absent, so the check stays usable in an
 * environment without it — but the CI job is the authority, and this mirrors it
 * rather than replacing it.
 */
import { spawnSync } from 'node:child_process';
const deno = spawnSync('deno', ['--version'], { encoding: 'utf8' });
if (deno.status === 0) {
  const functions = readdirSync(join(ROOT, 'supabase/functions'), { withFileTypes: true })
    .filter((d) => d.isDirectory() && d.name !== '_shared')
    .map((d) => `supabase/functions/${d.name}/index.ts`)
    .filter((f) => existsSync(join(ROOT, f)));
  const failures = [];
  for (const f of functions) {
    const run = spawnSync('deno', ['check', '--config', 'supabase/functions/deno.json', f], {
      cwd: ROOT,
      encoding: 'utf8',
    });
    if (run.status !== 0) {
      failures.push(`${f}\n${(run.stderr || run.stdout || '').split('\n').slice(0, 6).join('\n')}`);
    }
  }
  if (failures.length) {
    console.error(`permissions FAILED — ${failures.length} edge function(s) do not typecheck`);
    for (const f of failures) console.error(f);
    process.exit(1);
  }
  console.log(`edge functions typecheck — ${functions.length} functions via deno check`);
} else {
  console.log('edge functions typecheck — SKIPPED (deno not installed; CI runs it)');
}

console.log(
  `permissions OK — ${registered.length} tools registered, all tiered ` +
    `(L1 ${l1.length}, L2 ${l2.length}, L3 ${l3.length} restricted)`,
);
