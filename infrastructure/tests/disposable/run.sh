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

fetch_postgres() {
  local pkgs=(postgresql-"$PG_VERSION" postgresql-client-"$PG_VERSION" libpq5 postgresql-"$PG_VERSION"-cron)
  mkdir -p "$PGROOT" "$APTLISTS/lists/partial" "$APTLISTS/cache/archives/partial"
  # Package lists land in a writable directory: the system one needs root.
  apt-get -o "Dir::State::lists=$APTLISTS/lists" \
          -o "Dir::Cache::archives=$APTLISTS/cache" \
          -o "Dir::State::status=$APTLISTS/status" update >/dev/null
  ( cd "$PGROOT" && apt-get -o "Dir::State::lists=$APTLISTS/lists" \
                             -o "Dir::Cache::archives=$APTLISTS/cache" \
                             -o "Dir::State::status=$APTLISTS/status" download "${pkgs[@]}" >/dev/null )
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
  {
    echo "shared_preload_libraries = 'pg_cron'"
    echo "cron.database_name = '$TEST_DB'"
  } >> "$PGDATA/postgresql.conf"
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
  local failed=0
  mkdir -p /tmp/zaff-migration-logs
  while IFS= read -r f; do
    local name log
    name="$(basename "$f")"
    log="/tmp/zaff-migration-logs/$name.log"
    if ! psql_db -q -f "$f" > "$log" 2>&1; then
      echo "MIGRATION FAILED $name :: $(grep -m1 ERROR "$log" | cut -c1-160)"
      failed=$((failed + 1))
    fi
  done < <(ls "$ROOT"/infrastructure/database/*.sql | sort)
  echo "migrations: $failed file(s) did not apply (see AUDIT_REPORT.md Appendix A)"
}

run_tests() {
  local failed=0
  for f in "$ROOT"/infrastructure/tests/*.sql; do
    local name out
    name="$(basename "$f")"
    out="$(psql_db -f "$f" 2>&1)"
    # The suites do not share one end marker: cross_tenant and tamper files print
    # 'ALL CHECKS PASSED', shield_tamper prints 'shield_tamper: completed'. Accept
    # both, but still require the marker: a file that aborts early must not pass.
    if [ $? -eq 0 ] && grep -qE "ALL CHECKS PASSED|: completed|: all checks completed" <<< "$out"; then
      echo "PASS  $name"
    else
      echo "FAIL  $name"
      grep -E "ERROR|ATTACK|REGRESSION|FAILED" <<< "$out" | head -3
      failed=$((failed + 1))
    fi
  done
  echo "suites failed: $failed"
  [ "$failed" -eq 0 ]
}

case "${1:-all}" in
  up)    fetch_postgres; start_cluster ;;
  build) start_cluster; build_db ;;
  test)  run_tests ;;
  all)   fetch_postgres; start_cluster; build_db; run_tests ;;
  psql)  psql_db ;;
  *)     echo "usage: $0 {up|build|test|all|psql}"; exit 2 ;;
esac
