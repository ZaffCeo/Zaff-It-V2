/**
 * The SQL harness has to say *why* it failed.
 *
 * `sql-tamper` was red for weeks with a single line of output — "Process
 * completed with exit code 1" — because `fetch_postgres` sent apt's output to
 * /dev/null, then carried on to `dpkg-deb -x *.deb` and `postgres --version`, so
 * the visible errors were about the *consequences* of a failed download rather
 * than the download itself. The job's real log only exists as an uploaded
 * artifact, which is not much better than no log.
 *
 * These tests pin the reporting contract: named stages, a GitHub annotation on
 * failure (annotations are readable through the API even when the log is not),
 * a fail-fast download, and a cluster that does not die over a missing pg_cron.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';

const ROOT = new URL('../../..', import.meta.url).pathname;
const SCRIPT = join(ROOT, 'infrastructure', 'tests', 'disposable', 'run.sh');
const src = readFileSync(SCRIPT, 'utf8');

test('the harness still parses', () => {
  // `bash -n` catches the failure mode a shell edit actually has: a typo that
  // only shows up two stages into a 25-minute CI job.
  execFileSync('bash', ['-n', SCRIPT], { stdio: 'pipe' });
});

test('every stage goes through run_stage, and a failure is announced', () => {
  assert.match(src, /^run_stage\(\) \{/m, 'run_stage is gone — stages can fail silently again');

  /*
   * The annotation format is the whole point: `::error title=…::…` is what turns
   * a red job into a named stage in the checks tab and the API.
   */
  assert.match(
    src,
    /printf '::error title=sql-tamper %s::%s\\n'/,
    'the stage failure no longer emits a GitHub annotation',
  );
  /*
   * A `::error` message is one line. Without escaping, the tail of the log is cut
   * at the first newline and the annotation ends at "last 6 follow" — which is
   * exactly what the first version of this change did in CI.
   */
  assert.match(src, /escape_annotation\(\)/, 'annotation escaping was removed');
  assert.match(src, /%0A/, 'annotations no longer carry multi-line text (%%0A)');

  const all = /all\)([\s\S]*?);;/m.exec(src);
  assert.ok(all, 'the `all` branch of the dispatch is missing');
  for (const stage of ['fetch_postgres', 'start_cluster', 'build_db', 'run_tests']) {
    assert.match(
      all![1],
      new RegExp(`run_stage\\s+${stage}\\s+${stage}\\s*\\|\\|\\s*exit 1`),
      `stage ${stage} does not fail fast through run_stage`,
    );
  }
});

test('a failed package download stops there, and says which packages', () => {
  /*
   * Before: `apt-get download …` was followed unconditionally by `dpkg-deb -x`
   * and `postgres --version`. After: it returns 1 with the package list, so the
   * annotation names the cause instead of two derived errors.
   */
  const fetch = /fetch_postgres\(\) \{([\s\S]*?)\n\}/.exec(src);
  assert.ok(fetch, 'fetch_postgres is gone');
  assert.match(
    fetch![1],
    /apt could not download: \$\{pkgs\[\*\]\}/,
    'the download failure is unnamed',
  );
  assert.match(
    fetch![1],
    /download "\$\{pkgs\[@\]\}" \); then[\s\S]{0,400}return 1/,
    'the download failure does not return non-zero — the stage would carry on',
  );
});

test('a failing SQL suite names itself in an annotation', () => {
  /*
   * The whole point of the exercise: "the SQL job is red" has to become
   * "shield_tamper.sql failed because …" in a channel that can be read without
   * the artifact download.
   */
  const tests = /run_tests\(\) \{([\s\S]*?)\n\}/.exec(src);
  assert.ok(tests, 'run_tests is gone');
  assert.match(
    tests![1],
    /details="\$details%0A\$name/,
    'a failing suite is not collected for the summary',
  );
  assert.match(
    tests![1],
    /announce "suites" "suites that failed \(\$failed\):/,
    'the failing suites never reach one annotation',
  );
  assert.match(tests![1], /escape_annotation/, 'the suite annotation is not escaped');
});

test('a migration that fails names itself in an annotation', () => {
  /*
   * `build_db` deliberately carries on after a failed migration so one broken
   * file does not hide five suites — but that means the *suites* take the blame
   * for a schema the migrations never built. Five of them were red on a missing
   * column that a failed ALTER explains; the annotation now points at the file.
   */
  const build = /build_db\(\) \{([\s\S]*?)\n\}/.exec(src);
  assert.ok(build, 'build_db is gone');
  assert.match(
    build![1],
    /details="\$details%0A\$name/,
    'a failed migration is not collected for the summary',
  );
  assert.match(build![1], /escape_annotation/, 'the migration annotation is not escaped');
});

test('the failure path asks the schema its own questions', () => {
  /*
   * A suite name is not a cause. When the job goes red, CI now runs `run.sh diag`,
   * which announces whether `orders` has the wallet columns the suites read, what
   * state the immutability triggers are in, and whether pg_cron was installed —
   * the three facts that decide which failure is the real one.
   */
  assert.match(src, /^diag\(\) \{/m, 'diag is gone — a red run is back to guessing');
  for (const probe of ['wallet%', 'pg_trigger', 'pg_cron', 'reuse_listings']) {
    assert.ok(src.includes(probe), `diag no longer checks ${probe}`);
  }
  assert.match(src, /announce "diag/, 'diag output does not reach an annotation');

  const ci = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(
    ci,
    /- name: Schema facts behind the failure\n\s+if: failure\(\)\n\s+run: bash infrastructure\/tests\/disposable\/run\.sh diag/,
    'CI does not run diag when the SQL job fails',
  );
});

test('CI installs pg_cron before it builds the database', () => {
  /*
   * Ubuntu's postgresql-16 has no pg_cron and the PGDG repo is not configured on
   * the runner, so `apt-get download postgresql-16-cron` could never succeed. The
   * first migration that calls `cron.schedule` aborted there, and everything after
   * that line was missing — the wallet columns and the immutability triggers among
   * them. The step builds pg_cron with the image's own pg_config instead.
   */
  const ci = readFileSync(join(ROOT, '.github', 'workflows', 'ci.yml'), 'utf8');
  assert.match(
    ci,
    /- name: PostgreSQL 16 extensions \(pg_cron, postgis\)/,
    'the extensions step is gone',
  );
  assert.match(ci, /github\.com\/citusdata\/pg_cron/, 'pg_cron is no longer built from source');
  assert.match(
    ci,
    /sudo make -C \/tmp\/pg_cron install/,
    'pg_cron is not installed into the image tree',
  );
  assert.match(
    ci,
    /postgresql-16-postgis-3/,
    'postgis is not installed — 167_geo_indexing.sql cannot apply without it',
  );
  assert.ok(
    ci.indexOf('- name: PostgreSQL 16 extensions') <
      ci.indexOf('- name: Build the database and run every SQL suite'),
    'pg_cron must be installed before the suites run',
  );
});

test('pg_cron is preloaded only when it exists', () => {
  // A missing pg_cron used to take down the cluster with "could not access file
  // pg_cron", which reads as a harness bug rather than a missing package.
  assert.match(src, /pg_cron\.so/, 'the pg_cron presence check was removed');
  assert.match(
    src,
    /if \[ -f "\$cronlib" \]; then[\s\S]{0,300}shared_preload_libraries/,
    'shared_preload_libraries is set unconditionally again',
  );
});

test('an installed PostgreSQL 16 is used instead of downloading one', () => {
  // The ubuntu-24.04 runner image carries /usr/lib/postgresql/16/bin; using it
  // removes three of the four packages the harness used to need from apt.
  assert.match(
    src,
    /for dir in \/usr\/lib\/postgresql\/"\$PG_VERSION"\/bin/,
    'the already-installed-PostgreSQL shortcut is gone',
  );
});
