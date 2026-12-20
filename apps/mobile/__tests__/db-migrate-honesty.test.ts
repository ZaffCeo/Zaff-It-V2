/**
 * A green plan run has to say, in words, that it wrote nothing.
 *
 * The failure this file exists for is not a crash. A merge added two migrations
 * (203, 204), the push-triggered `Migrate database` run went green, and production
 * still did not have them — because a push is always a *plan*, and the check next
 * to the merge commit read "success". The tick was honest about the job finishing
 * and silent about the thing a reader actually wanted to know.
 *
 * The job summary now carries the sentence. This file keeps it there by running
 * the step's own shell rather than pattern-matching its text: the `run:` block is
 * lifted out of the workflow, its working files are pointed at a private
 * directory, and bash executes it. Deleting the sentence, dropping the
 * `::warning::`, or losing the count fails here the way it would fail a reader.
 *
 * Run with: node --test apps/mobile/__tests__/*.test.ts
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = join(import.meta.dirname, '..', '..', '..');
const workflow = readFileSync(join(ROOT, '.github', 'workflows', 'db-migrate.yml'), 'utf8');

const indentOf = (line: string) => line.length - line.trimStart().length;

/** The `run: |` body of one step, dedented. Assertions below fail the test if absent. */
function stepScript(stepName: string): string {
  const lines = workflow.split('\n');
  const start = lines.findIndex((line) => line.trim() === `- name: ${stepName}`);
  assert.notEqual(start, -1, `db-migrate.yml has no step named "${stepName}"`);
  const nameIndent = indentOf(lines[start]);

  let runIndex = -1;
  for (let i = start + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') continue;
    if (indentOf(line) <= nameIndent) break; // the next step, or the end of the list
    if (line.trim() === 'run: |') {
      runIndex = i;
      break;
    }
  }
  assert.notEqual(runIndex, -1, `step "${stepName}" has no run block`);

  const bodyIndent = indentOf(lines[runIndex]) + 2;
  const body: string[] = [];
  for (let i = runIndex + 1; i < lines.length; i++) {
    const line = lines[i];
    if (line.trim() === '') {
      body.push('');
      continue;
    }
    if (indentOf(line) < bodyIndent) break;
    body.push(line.slice(bodyIndent));
  }
  return body.join('\n');
}

/**
 * Runs the given step against a scratch directory holding the two files the job
 * leaves behind for it, and returns what the run printed and what it wrote to the
 * job summary.
 */
function runStep(
  script: string,
  files: { pending: string[] | null; known: number },
): { stdout: string; summary: string } {
  // The step writes its working files to /tmp. They are pointed at a private
  // directory so that parallel test files cannot collide; nothing else about the
  // script is rewritten, so the assertions still exercise the real shell.
  assert.match(script, /\/tmp\//, 'the step no longer works in /tmp — this harness needs updating');

  const dir = mkdtempSync(join(tmpdir(), 'db-migrate-plan-'));
  try {
    if (files.pending !== null) {
      writeFileSync(join(dir, 'pending.txt'), files.pending.map((name) => `${name}\n`).join(''));
    }
    // The job writes one filename per line and counts them with `wc -l`, so the
    // stand-in has to be lines too — a single line holding "205" would count as 1.
    const known = Array.from({ length: files.known }, (_, i) => `applied_${i + 1}.sql\n`).join('');
    writeFileSync(join(dir, 'known.txt'), known);

    const summaryPath = join(dir, 'summary.md');
    const stdout = execFileSync('bash', ['-c', script.replaceAll('/tmp/', `${dir}/`)], {
      encoding: 'utf8',
      env: { ...process.env, GITHUB_STEP_SUMMARY: summaryPath },
    });
    return { stdout, summary: readFileSync(summaryPath, 'utf8') };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const PLAN = stepScript('Plan only');
const HEADLINE = '### Migrate database — **plan only, nothing was written**';

test('a plan with files waiting says so in the summary, and warns in the run', () => {
  const waiting = ['203_off_attribution_licence.sql', '204_scratch_table_lockdown.sql'];
  const { stdout, summary } = runStep(PLAN, { pending: waiting, known: 205 });

  // The headline is the sentence a reader needs before anything else on the page.
  assert.ok(summary.startsWith(HEADLINE), `summary did not open with "${HEADLINE}"`);
  assert.ok(
    summary.includes(
      '**2 migration file(s) are in this repository and not in the live database.**',
    ),
    'the summary does not say how many files are waiting',
  );
  assert.ok(
    summary.includes('| files in the database (ledger) | 205 |'),
    'the summary does not say what the ledger already has',
  );
  assert.ok(
    summary.includes('| files waiting for an apply | 2 |'),
    'the summary does not repeat the pending count in the table',
  );
  for (const name of waiting) {
    assert.ok(summary.includes(`- \`${name}\``), `the summary does not list ${name}`);
  }
  assert.ok(
    summary.includes('Actions → Migrate database → Run workflow → mode: apply'),
    'the summary does not tell the reader how to actually apply it',
  );

  // A summary is easy to miss. The run log gets the same warning, as an annotation.
  assert.ok(
    stdout.includes('::warning::2 migration file(s) are pending.'),
    'the run did not raise a warning annotation for pending files',
  );
  assert.ok(
    stdout.includes('Plan mode: nothing was written.'),
    'the run log does not say the mode out loud',
  );
});

test('a plan with nothing pending says what it checked, and does not cry wolf', () => {
  const { stdout, summary } = runStep(PLAN, { pending: null, known: 207 });

  assert.ok(summary.startsWith(HEADLINE), 'the headline is not conditional on pending files');
  assert.ok(
    summary.includes(
      'Nothing to apply — the live database already matches the 207 file(s) this ledger knows about.',
    ),
    'a clean plan does not say what it compared',
  );
  assert.ok(
    !summary.includes('files waiting for an apply'),
    'a clean plan still shows a pending table',
  );
  assert.ok(!stdout.includes('::warning::'), 'a clean plan raised a warning anyway');
});

test('every plan count comes from the files, not from a number in the workflow', () => {
  // A hardcoded count would make the summary confidently wrong the first time a
  // migration lands. Both numbers must be read back from the job's working files.
  assert.ok(
    PLAN.includes('wc -l < /tmp/pending.txt'),
    'the pending count is not read from pending.txt',
  );
  assert.ok(PLAN.includes('wc -l < /tmp/known.txt'), 'the ledger count is not read from known.txt');
  assert.ok(
    PLAN.includes('>> "$GITHUB_STEP_SUMMARY"'),
    'the summary is not written to the job summary',
  );
});

test('an apply run lists what it wrote, so the other mode is audible too', () => {
  const apply = stepScript('Apply pending migrations');
  assert.ok(
    apply.includes('### Migrate database — **apply, ${applied} file(s) written**'),
    'an apply run does not state how many files it wrote',
  );
  assert.ok(apply.includes('>> "$GITHUB_STEP_SUMMARY"'), 'an apply run writes no summary');
});

test('nothing merges its way into production schema', () => {
  // A push is always a plan; only a dispatch can carry mode=apply.
  assert.ok(
    workflow.includes("MODE: ${{ inputs.mode || 'plan' }}"),
    'the job mode no longer defaults to plan',
  );
  assert.ok(!workflow.includes('MODE: apply'), 'a mode of apply is hardcoded somewhere');
  assert.ok(
    workflow.includes("if: env.MODE == 'apply'"),
    'the apply step is not gated on mode=apply',
  );
  assert.ok(workflow.includes("if: env.MODE == 'plan'"), 'the plan step is not gated on mode=plan');
});
