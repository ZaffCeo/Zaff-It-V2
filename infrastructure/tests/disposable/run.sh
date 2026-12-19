#!/usr/bin/env bash
# ============================================================================
# disposable/run.sh — build a throwaway PostgreSQL 16 database from the
# migrations and run infrastructure/tests/*.sql against it.
# ============================================================================
#
# WHY THIS EXISTS
# ---------------
# Applying the migrations needs a database, and the RLS and tamper suites in
# infrastructure/tests only mean something when they run against a real one.
# The `sql-tamper` job in .github/workflows/ci.yml calls this script. It creates
# a database from scratch, with no Docker, no root and no credentials:
#
#   * PostgreSQL 16 is unpacked under /tmp/pgroot (downloaded with apt-get
#     download, not installed system-wide).
#   * A cluster is initialised under /tmp/pgdata, socket-only, port 55432,
#     trust auth, so nothing is reachable from the network.
#   * `bootstrap.sql` supplies what Supabase provides: roles anon/authenticated/
#     service_role/supabase_admin, schema `auth` with users/sessions/uid()/role()/
#     jwt(), storage.buckets, pgcrypto in schema `extensions`.
#   * Every file in infrastructure/database is applied in filename order.
#     Failures are reported, not hidden. All 105 files apply to an empty
#     database as of 2026-12-09; AUDIT_REPORT.md Appendix A records the four
#     root causes that stopped the last 8.
#
# USAGE
#   infrastructure/tests/disposable/run.sh up      # download + init + start
#   infrastructure/tests/disposable/run.sh build   # fresh database + migrations
#   infrastructure/tests/disposable/run.sh test    # run infrastructure/tests/*.sql
#   infrastructure/tests/disposable/run.sh all     # up, build, test
#   infrastructure/tests/disposable/run.sh psql    # open a session on the test DB
#
# ENV
#   PG_VERSION=16      PostgreSQL major version to fetch
#   TEST_DB=zaff_tamper
#
# The database is disposable by design: drop it, re-run `build`, and you are
# back to a known state. Nothing here reads or writes a real project.
# ============================================================================
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
PG_VERSION="${PG_VERSION:-16}"
TEST_DB="${TEST_DB:-zaff_tamper}"
PGROOT="${PGROOT:-/tmp/pgroot}"
PGDATA="${PGDATA:-/tmp/pgdata}"
PGPORT="${PGPORT:-55432}"
PGLOG="${PGLOG:-/tmp/pglog.txt}"
APTLISTS="${APTLISTS:-/tmp/aptl}"

export LD_LIBRARY_PATH="$PGROOT/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export PATH="$PGROOT/usr/lib/postgresql/$PG_VERSION/bin:$PATH"

psql_master() { psql -h /tmp -p "$PGPORT" -U postgres --no-psqlrc -v ON_ERROR_STOP=1 "$@"; }
psql_db()     { psql_master -d "$TEST_DB" "$@"; }

# ── Stage runner ────────────────────────────────────────────────────────────
#
# Why this exists: the job's own log is only reachable as an uploaded artifact,
# so a red run used to say "Process completed with exit code 1" and nothing
# else — no stage, no reason. The 20-second failures on 2026-12-19 were read
# blind for a week because the apt output was going to /dev/null.
#
# Every stage now runs through `run_stage`: its output is captured, and on
# failure the stage is named in a GitHub annotation (readable through the API,
# unlike the logs) with the last lines of the real error underneath. `all` also
# stops at the first failed stage, because carrying on after a failed fetch only
# buries the cause under later commands' noise.
# `::error` messages are single-line: newlines, % and carriage returns have to be
# escaped or the annotation is cut at the first one. GitHub unescapes %0A back into
# a line break, which is how the failing suite's own error lines reach the checks
# tab — the one channel that survives when the job log cannot be downloaded.
escape_annotation() { sed -e 's/%/%25/g' -e 's/\r/%0D/g' | awk '{printf "%s%%0A", $0}' | sed 's/%0A$//'; }

announce() { printf '::error title=sql-tamper %s::%s\n' "$1" "$2"; }

run_stage() {
  local name="$1"; shift
  local log="/tmp/sql-tamper-$name.log"
  if ! "$@" > "$log" 2>&1; then
    local lines tail_text
    lines="$(wc -l < "$log" | tr -d ' ')"
    tail_text="$(tail -n 6 "$log" | escape_annotation)"
    announce "$name" "stage '$name' failed after ${lines} lines of output; last 6 follow%0A${tail_text}"
    tail -n 25 "$log" | sed 's/^/    /'
    echo "sql-tamper-$name: FAIL (full output: $log)"
    return 1
  fi
  echo "sql-tamper-$name: ok"
  tail -n 2 "$log" | sed 's/^/    /'
  return 0
}

fetch_postgres() {
  local pkgs=(postgresql-"$PG_VERSION" postgresql-client-"$PG_VERSION" libpq5 postgresql-"$PG_VERSION"-cron)

  # A machine that already has PostgreSQL 16 (a dev laptop, a container image)
  # does not need apt at all. Before this, every run downloaded four packages
  # even when `postgres --version` already answered correctly.
  # The GitHub ubuntu-24.04 image ships PostgreSQL 16 under
  # /usr/lib/postgresql/16/bin (not on PATH), so the download below is only
  # needed for the pieces the image does not carry.
  local dir
  for dir in /usr/lib/postgresql/"$PG_VERSION"/bin "$PGROOT/usr/lib/postgresql/$PG_VERSION/bin"; do
    if [ -x "$dir/postgres" ] && "$dir/postgres" --version 2>/dev/null | grep -q " $PG_VERSION\."; then
      export PATH="$dir:$PATH"
      echo "using the PostgreSQL $PG_VERSION already installed at $dir"
      return 0
    fi
  done
  if command -v postgres >/dev/null 2>&1 &&
     postgres --version 2>/dev/null | grep -q " $PG_VERSION\."; then
    echo "using the PostgreSQL $PG_VERSION already on PATH: $(command -v postgres)"
    return 0
  fi

  mkdir -p "$PGROOT" "$APTLISTS/lists/partial" "$APTLISTS/cache/archives/partial"
  # Package lists land in a writable directory: the system one needs root.
  apt-get -o "Dir::State::lists=$APTLISTS/lists" \
          -o "Dir::Cache::archives=$APTLISTS/cache" \
          -o "Dir::State::status=$APTLISTS/status" update >/dev/null

  # `download` is the step that fails when the runner's apt sources do not carry
  # PostgreSQL 16, and until now its output went to /dev/null while the function
  # carried on to `dpkg-deb -x *.deb` and `postgres --version` — two errors about
  # the consequence instead of one about the cause. Stop here and name the
  # packages, because that message is the whole diagnosis.
  if ! ( cd "$PGROOT" && apt-get -o "Dir::State::lists=$APTLISTS/lists" \
                                    -o "Dir::Cache::archives=$APTLISTS/cache" \
                                    -o "Dir::State::status=$APTLISTS/status" download "${pkgs[@]}" ); then
    echo "FATAL: apt could not download: ${pkgs[*]}" >&2
    echo "  This host's apt sources do not carry PostgreSQL $PG_VERSION." >&2
    echo "  Nothing was installed, so nothing below this line would have run." >&2
    return 1
  fi
  local deb
  for deb in "${pkgs[@]}"; do
    if ! ls "$PGROOT/$deb"_*.deb >/dev/null 2>&1; then
      echo "FATAL: ${deb} produced no .deb in $PGROOT" >&2
      return 1
    fi
  done
  ( cd "$PGROOT" && for f in *.deb; do dpkg-deb -x "$f" "$PGROOT"; rm -f "$f"; done )
  postgres --version
}

start_cluster() {
  if pg_isready -h /tmp -p "$PGPORT" -q; then
    echo "cluster already up on /tmp:$PGPORT"
    return 0
  fi
  # A killed runner leaves a stale pid file and socket behind.
  rm -f "$PGDATA/postmaster.pid" "/tmp/.s.PGSQL.$PGPORT" "/tmp/.s.PGSQL.$PGPORT.lock"
  initdb -D "$PGDATA" -U postgres --no-sync -A trust >/dev/null
  # pg_cron is only a preload library if the extension is actually installed. When
  # it is not, asking postgres to preload it makes the *cluster* fail with
  # "could not access file pg_cron", which reads as a harness bug; starting
  # without it lets the migrations that call `cron.schedule` fail by name instead.
  local cronlib
  cronlib="$(dirname "$(command -v postgres)")/../lib/pg_cron.so"
  if [ -f "$cronlib" ]; then
    {
      echo "shared_preload_libraries = 'pg_cron'"
      echo "cron.database_name = '$TEST_DB'"
    } >> "$PGDATA/postgresql.conf"
  else
    echo "WARN: pg_cron not found at $cronlib — starting without it; any migration" >&2
    echo "      that calls cron.schedule() will now fail by name." >&2
  fi
  pg_ctl -D "$PGDATA" -l "$PGLOG" -o "-p $PGPORT -k /tmp -c listen_addresses=''" start >/dev/null
  sleep 2
  pg_isready -h /tmp -p "$PGPORT"
}

build_db() {
  # A leftover session made `drop database` fail once, and the run then applied
  # every migration on top of the previous build: 11 files failed with "already
  # exists" and the real result was unreadable. Kill stragglers, and stop if the
  # database cannot be recreated — a dirty database must never look like a build.
  psql_master -d postgres -q -c \
    "select pg_terminate_backend(pid) from pg_stat_activity where datname = '$TEST_DB' and pid <> pg_backend_pid()" \
    >/dev/null 2>&1 || true
  if ! psql_master -d postgres -q -c "drop database if exists $TEST_DB" >/dev/null; then
    echo "FATAL: could not drop $TEST_DB" >&2
    return 1
  fi
  if ! psql_master -d postgres -q -c "create database $TEST_DB" >/dev/null; then
    echo "FATAL: could not create $TEST_DB" >&2
    return 1
  fi
  psql_db -q -f "$ROOT/infrastructure/tests/disposable/bootstrap.sql"
  psql_db -q -c 'alter database '"$TEST_DB"' set search_path = "$user", public, extensions'
  local failed=0 details=""
  mkdir -p /tmp/zaff-migration-logs
  while IFS= read -r f; do
    local name log
    name="$(basename "$f")"
    log="/tmp/zaff-migration-logs/$name.log"
    if ! psql_db -q -f "$f" > "$log" 2>&1; then
      local first_error
      first_error="$(grep -m1 ERROR "$log" | cut -c1-300)"
      echo "MIGRATION FAILED $name :: $first_error"
      # A migration that aborts leaves the schema *behind* the repo, and every
      # suite after it fails for a reason that is not its own. Collect instead of
      # announcing one by one: GitHub stops *showing* annotations long before it
      # stops accepting them, and three broken migrations that surface as one
      # annotation per run is how a five-failure job looks like a one-failure job
      # — 170, 171 and 172 all failed on the same `on commit drop` bug and only
      # 172 ever reached the checks tab.
      details="$details%0A$name :: $(printf '%s' "$first_error" | escape_annotation)"
      failed=$((failed + 1))
    fi
  done < <(ls "$ROOT"/infrastructure/database/*.sql | sort)
  if [ "$failed" -gt 0 ]; then
    announce "migrations" "migrations that did not apply ($failed):${details}"
  fi
  echo "migrations: $failed file(s) did not apply (see AUDIT_REPORT.md Appendix A)"
}

run_tests() {
  local failed=0 details="" passed=0 total=0
  for f in "$ROOT"/infrastructure/tests/*.sql; do
    total=$((total + 1))
    local name out
    name="$(basename "$f")"
    out="$(psql_db -f "$f" 2>&1)"
    # The suites do not share one end marker: cross_tenant and tamper files print
    # 'ALL CHECKS PASSED', shield_tamper prints 'shield_tamper: completed'. Accept
    # both, but still require the marker: a file that aborts early must not pass.
    if [ $? -eq 0 ] && grep -qE "ALL CHECKS PASSED|: completed|: all checks completed" <<< "$out"; then
      echo "PASS  $name"
      passed=$((passed + 1))
    else
      echo "FAIL  $name"
      local first_error
      first_error="$(grep -E "ERROR|ATTACK|REGRESSION|FAILED" <<< "$out" | head -3)"
      grep -E "ERROR|ATTACK|REGRESSION|FAILED" <<< "$out" | head -3
      # Collected, not announced one by one: the checks tab shows a limited number
      # of annotations, and a job with six red suites must not read as a job with
      # three. One annotation per stage, every failure line inside it.
      details="$details%0A$name :: $(printf '%s' "$first_error" | escape_annotation)"
      failed=$((failed + 1))
    fi
  done
  if [ "$failed" -gt 0 ]; then
    announce "suites" "suites that failed ($failed):${details}"
  fi
  # The count on one line, because `run_stage` keeps a stage's output in a file and
  # only echoes its last two lines: the job log used to carry no `PASS  ` line at
  # all, so a step that grepped it for eleven of them failed on a green run.
  echo "suites: $passed passed, $failed failed, $total file(s)"
  [ "$failed" -eq 0 ]
}

# ── diag ───────────────────────────────────────────────────────────────────
#
# The suites name themselves now, but a name is not a cause. This prints the few
# facts that decide *why* a suite could fail — and announces them, because the
# job log is an artifact and an annotation is not:
#
#   * does `public.orders` actually have the wallet columns a suite reads?
#   * do the immutability triggers still exist (a tamper suite may have left one
#     disabled, and the next suite then blames the schema)?
#   * is `pg_cron` installed or did the migrations run without it?
#
# CI calls this with `if: failure()`, so a red run answers its own question.
diag() {
  local q facts
  q() { psql_master -d "$TEST_DB" -Atc "$1" 2>/dev/null; }

  facts="$(
    printf 'orders.wallet columns: %s\n' "$(q "select coalesce(string_agg(column_name, ',' order by column_name), '(none)') from information_schema.columns where table_schema='public' and table_name='orders' and column_name like 'wallet%'")"
    printf 'orders columns total: %s\n' "$(q "select count(*) from information_schema.columns where table_schema='public' and table_name='orders'")"
    printf 'orders triggers: %s\n' "$(q "select coalesce(string_agg(tgname || ':' || tgenabled, ',' order by tgname), '(none)') from pg_trigger where tgrelid='public.orders'::regclass and not tgisinternal")"
    printf 'pg_cron installed: %s\n' "$(q "select coalesce((select extversion from pg_extension where extname='pg_cron'), '(absent)')")"
    printf 'reuse_listings rows: %s\n' "$(q "select case when to_regclass('public.reuse_listings') is null then '(no table)' else (select count(*)::text from public.reuse_listings) end")"
    # The two suites that fail on data rather than schema answer to these, and the
    # catalogue work answers to the third.
    printf 'loose SKUs by listing count: %s\n' "$(q "select coalesce(string_agg(cnt || ' listing(s) x ' || n, ', ' order by cnt), '(none)') from (select (select count(*) from public.store_products sp where sp.product_id = p.id) as cnt, count(*) as n from public.products p where p.sku like 'ZAF-LSE-%' group by 1) t")"
    printf 'produce rows without hi_name (e.g.): %s\n' "$(q "select count(*) || coalesce(' :: ' || string_agg(sku, ','), '') from (select p.sku from public.products p join public.categories c on c.id = p.category_id where c.slug = 'fruits-veggies' and (p.hi_name is null or btrim(p.hi_name) = '') limit 5) t")"
    printf 'master rows with a barcode: %s\n' "$(q "select count(*) || ' of ' || (select count(*) from public.catalogue_master) from public.catalogue_master where barcode is not null")"
  )"
  printf '%s\n' "$facts"
  announce "diag $(date -u +%H:%M:%SZ)" "$(printf '%s' "$facts" | escape_annotation)"
}

case "${1:-all}" in
  up)    run_stage fetch_postgres fetch_postgres || exit 1
         run_stage start_cluster  start_cluster  || exit 1 ;;
  build) run_stage start_cluster start_cluster || exit 1
         run_stage build_db      build_db      || exit 1 ;;
  test)  run_stage run_tests run_tests || exit 1 ;;
  all)   run_stage fetch_postgres fetch_postgres || exit 1
         run_stage start_cluster  start_cluster  || exit 1
         run_stage build_db      build_db      || exit 1
         run_stage run_tests     run_tests     || exit 1 ;;
  psql)  psql_db ;;
  diag)  run_stage diag diag ;;
  *)     echo "usage: $0 {up|build|test|all|psql|diag}"; exit 2 ;;
esac
