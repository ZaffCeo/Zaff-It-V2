/**
 * One Node major, one place to change it.
 *
 * On 2026-12-19 the repo was running **three** answers to "which Node?": the
 * gate workflow used 24, five deploy/diagnostic workflows pinned 22, the sandbox
 * that produced every green local run had 22, and `engines` said `>=20.0.0` —
 * which is not a version, it is a shrug (it allows 20, 21, 23 and 25 too).
 *
 * That drift is invisible until it bites: a green local run on a version CI never
 * uses, or a `node:test` file that passes on 24 and silently differs on 22. The
 * fix is not "remember to bump them together" — it is `.nvmrc` as the single
 * answer, `node-version-file` in every workflow, and this test, which fails by
 * name the moment two of them disagree again.
 */
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = new URL('../../..', import.meta.url).pathname;
const WORKFLOWS = join(ROOT, '.github', 'workflows');

const nvmrc = readFileSync(join(ROOT, '.nvmrc'), 'utf8').trim();
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
  engines?: { node?: string };
};

/** `.nvmrc` may say `24`, `24.4.1` or `v24`; the major is what the other two must agree on. */
const majorOf = (raw: string) => {
  const m = /^v?(\d+)(?:\.\d+){0,2}$/.exec(raw);
  assert.ok(m, `.nvmrc is "${raw}" — expected a version like 24 or 24.4.1`);
  return Number(m![1]);
};

const MAJOR = majorOf(nvmrc);

test('.nvmrc is the single source of truth for the major', () => {
  assert.ok(Number.isInteger(MAJOR) && MAJOR >= 20, `.nvmrc major ${MAJOR} looks wrong`);
});

test('engines.node names that exact major and no other', () => {
  const range = pkg.engines?.node;
  assert.ok(range, 'package.json has no engines.node — nothing tells `npm i` what this tree needs');

  /*
   * `>=20.0.0` was the old value and it is why this test exists: a lower bound
   * alone allows every future major, so "supported" stopped meaning anything.
   * The shape demanded here is a closed window: >=MAJOR.0.0 <MAJOR+1.0.0.
   */
  assert.deepEqual(
    range.match(/\d+/g)?.map(Number),
    [MAJOR, 0, 0, MAJOR + 1, 0, 0],
    `engines.node is "${range}" but .nvmrc says ${MAJOR} — expected ` +
      `">=${MAJOR}.0.0 <${MAJOR + 1}.0.0"`,
  );
});

test('every workflow takes its Node from .nvmrc instead of hardcoding one', () => {
  const files = readdirSync(WORKFLOWS).filter((f) => f.endsWith('.yml'));
  assert.ok(files.length >= 8, `only ${files.length} workflows found — did .github move?`);

  const offenders: string[] = [];
  const fileDriven: string[] = [];
  for (const file of files) {
    const src = readFileSync(join(WORKFLOWS, file), 'utf8');
    if (!src.includes('setup-node')) continue;
    if (/^\s*node-version:/m.test(src)) offenders.push(`${file} (hardcodes node-version)`);
    if (src.includes('node-version-file: .nvmrc')) fileDriven.push(file);
  }

  assert.deepEqual(
    offenders,
    [],
    'these workflows pin their own Node version — delete the line and use ' +
      '`node-version-file: .nvmrc`, so the tree has one answer: ' +
      offenders.join(', '),
  );
  /*
   * Not vacuous: if the check above passes because nobody installs Node at all,
   * it is not protecting anything. At least the gate workflow has to be in here.
   */
  assert.ok(fileDriven.length >= 5, `only ${fileDriven.length} workflows read .nvmrc`);
  assert.ok(fileDriven.includes('ci.yml'), 'ci.yml is not reading .nvmrc');
});
