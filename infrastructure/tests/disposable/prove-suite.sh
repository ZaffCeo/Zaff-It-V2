#!/usr/bin/env bash
# ============================================================================
# infrastructure/tests/disposable/prove-suite.sh — prove a tamper suite can fail
# ============================================================================
#
# WHY THIS EXISTS
# ---------------
# A suite that cannot fail is decoration. `media_registry_rls.sql` was written
# against a migration that is correct, so every assertion passed on the first
# run — and two of those passes were *false*:
#
#   * P5 passed because re-issuing `SET LOCAL ROLE authenticated` silently
#     dropped the LOCAL `request.jwt.claims` set by the assertion before it, so
#     `auth.uid()` still pointed at the previous identity;
#   * R1 passed because the expected-error branch caught `sqlstate 'P0001'`,
#     which is also what `RAISE EXCEPTION` uses — the test caught its own
#     failure message and reported success.
#
# Both were found only by breaking the thing under test on purpose and noticing
# that nothing complained. That is what this script automates.
#
# HOW IT WORKS
# ------------
# For each mutation: rebuild the database from migrations, apply the mutation,
# run the suite, and assert the suite FAILS. The un-mutated baseline must pass,
# otherwise "every mutation fails" merely means the suite is broken.
#
#   ./prove-suite.sh                     # all mutations, media suite
#   ./prove-suite.sh media_registry_rls  # one suite by name
#
# Requires what run.sh requires: a cluster started by `run.sh up`. The psql
# connection mirrors run.sh exactly (socket under /tmp, port $PGPORT, user
# postgres, database $TEST_DB) rather than inventing a POSTGRES_URL that nothing
# else in this harness uses.
# ============================================================================
set -uo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO="$(cd "$HERE/../../.." && pwd)"
SUITE="${1:-media_registry_rls}"
SUITE_FILE="$REPO/infrastructure/tests/$SUITE.sql"

if [ ! -f "$SUITE_FILE" ]; then
  echo "prove-suite: no such suite: $SUITE_FILE" >&2
  exit 2
fi

PGPORT="${PGPORT:-55432}"
TEST_DB="${TEST_DB:-zaff_tamper}"

# Mirrors psql_db() in run.sh. If this drifts from run.sh, the mutation runs
# against a different database than the suites do and every result is noise.
psql_db() { psql -h /tmp -p "$PGPORT" -U postgres --no-psqlrc -v ON_ERROR_STOP=1 -d "$TEST_DB" "$@"; }

if ! psql_db -q -c 'select 1' >/dev/null 2>&1; then
  echo "prove-suite: no database on /tmp:$PGPORT — run 'run.sh up' first" >&2
  exit 2
fi

pass=0
fail=0

# ── Rebuild a database from migrations, apply a mutation, run the suite ──────
# $1 = human description (for output)
# $2 = SQL to apply after migrations (may be empty for the baseline)
# $3 = "pass" | "fail" — what the suite must report
check() {
  local desc="$1" mutation="$2" expect="$3" got

  bash "$HERE/run.sh" build >/dev/null 2>&1 || {
    echo "  ? $desc — database build failed"
    fail=$((fail + 1))
    return
  }

  if [ -n "$mutation" ]; then
    if ! printf '%s\n' "$mutation" | psql_db -q >/dev/null 2>&1; then
      echo "  ? $desc — mutation did not apply (test the mutation, not the tool)"
      fail=$((fail + 1))
      return
    fi
  fi

  if psql_db -q -f "$SUITE_FILE" >/tmp/prove-suite.out 2>&1; then
    got="pass"
  else
    got="fail"
    # The suite's own failure text, so a reader can see which assertion fired.
    local why
    why="$(grep -oE '[A-Z][0-9]+[a-z]? FAILED[^%)]*' /tmp/prove-suite.out | head -1)"
    [ -n "$why" ] && desc="$desc [$why]"
  fi

  if [ "$got" = "$expect" ]; then
    echo "  ✓ $desc -> $got"
    pass=$((pass + 1))
  else
    echo "  ✗ $desc -> got $got, wanted $expect"
    fail=$((fail + 1))
  fi
}

echo "prove-suite: $SUITE"
echo

# The baseline: with nothing broken, the suite must be green. Without this,
# "every mutation fails the suite" would also be true of a suite that only ever
# fails.
check "baseline, nothing broken" "" "pass"

# ── Media registry mutations ────────────────────────────────────────────────
if [ "$SUITE" = "media_registry_rls" ]; then
  check "private namespace allowed to be public" \
    "alter table public.media_assets drop constraint media_assets_private_never_public;" \
    "fail"

  check "expiry trigger removed (client could pick its own retention)" \
    "drop trigger media_assets_stamp on public.media_assets;" \
    "fail"

  check "owner_read policy made permissive (any signed-in user reads anything)" \
    "drop policy media_assets_owner_read on public.media_assets;
     create policy media_assets_owner_read on public.media_assets
       for select to authenticated using (true);" \
    "fail"

  check "legal-hold check removed from purge" \
    "create or replace function public.media_mark_purged(
       p_asset_id uuid, p_reason text default 'retention')
     returns boolean language sql as \$\$
       update public.media_assets
          set status = 'purged', purged_at = now()
        where id = p_asset_id and status <> 'purged'
       returning true
     \$\$;" \
    "fail"

  # ── P16, account erasure ────────────────────────────────────────────────────
  # Both of these are reverse-mutations of things that were genuinely wrong in
  # the first draft of 095: the FK was `on delete restrict`, so a profile with
  # any media could never be deleted, and no trigger recorded why an owner had
  # gone. A tombstone that outlives its owner by blocking deletion is a bug that
  # only the first erasure request would have found.
  check "owner FK back to on delete restrict (account could never be deleted)" \
    "alter table public.media_assets
       drop constraint media_assets_owner_user_id_fkey;
     alter table public.media_assets
       add constraint media_assets_owner_user_id_fkey
       foreign key (owner_user_id) references public.profiles (id) on delete restrict;" \
    "fail"

  check "erasure trigger removed (owner link nulled with no record of why)" \
    "drop trigger profiles_media_erasure on public.profiles;" \
    "fail"

  # ── P17/P18, quota usage ────────────────────────────────────────────────────
  # Both are bug-for-bug reversions of what CodeRabbit found in the first draft:
  # a `security definer` function with no authorization of its own, and namespace
  # sums that counted purge tombstones as storage.
  check "owner-usage guard removed (any signed-in user reads anyone's quota)" \
    "create or replace function public.media_owner_usage(p_owner uuid)
     returns table (live_bytes bigint, live_assets integer, in_flight_bytes bigint,
                    public_bytes bigint, private_bytes bigint)
     language sql stable security definer set search_path = public as \$\$
       select
         coalesce(sum(a.byte_size) filter (where a.status in ('quarantined','ready','archived')), 0)::bigint,
         (count(*) filter (where a.status in ('quarantined','ready','archived')))::integer,
         coalesce(sum(a.byte_size) filter (where a.status = 'quarantined'), 0)::bigint,
         coalesce(sum(a.byte_size) filter (where a.visibility = 'public'
           and a.status in ('quarantined','ready','archived')), 0)::bigint,
         coalesce(sum(a.byte_size) filter (where a.visibility = 'private'
           and a.status in ('quarantined','ready','archived')), 0)::bigint
       from public.media_assets a where a.owner_user_id = p_owner
     \$\$;" \
    "fail"

  check "usage sums count purge tombstones as live storage" \
    "create or replace function public.media_owner_usage(p_owner uuid)
     returns table (live_bytes bigint, live_assets integer, in_flight_bytes bigint,
                    public_bytes bigint, private_bytes bigint)
     language plpgsql stable security definer set search_path = public as \$\$
     begin
       if not (coalesce(auth.uid() = p_owner, false) or public.is_admin()
               or coalesce((current_setting('request.jwt.claims', true)::jsonb ->> 'role'), '') = 'service_role') then
         raise exception 'not permitted' using errcode = '42501';
       end if;
       return query select
         coalesce(sum(a.byte_size) filter (where a.status in ('quarantined','ready','archived')), 0)::bigint,
         (count(*) filter (where a.status in ('quarantined','ready','archived')))::integer,
         coalesce(sum(a.byte_size) filter (where a.status = 'quarantined'), 0)::bigint,
         coalesce(sum(a.byte_size) filter (where a.visibility = 'public'), 0)::bigint,
         coalesce(sum(a.byte_size) filter (where a.visibility = 'private'), 0)::bigint
       from public.media_assets a where a.owner_user_id = p_owner;
     end \$\$;" \
    "fail"

  check "public read policy widened to private namespaces" \
    "drop policy media_assets_public_read on public.media_assets;
     create policy media_assets_public_read on public.media_assets
       for select to anon, authenticated using (true);" \
    "fail"
fi

echo
if [ "$fail" -gt 0 ]; then
  echo "prove-suite: $pass passed, $fail FAILED"
  exit 1
fi
echo "prove-suite: $pass/$pass — every mutation was caught"
