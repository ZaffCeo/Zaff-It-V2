-- 180 — the grants and the RLS that the history left open.
--
-- `check-grant-hygiene.mjs` and `check-db-invariants.mjs` went green on 2026-11-26
-- after five old migrations were corrected — 144, 145, 146, 157, 174 — and 169's
-- function revoke learned the `public` role. But **editing a migration does not
-- re-run it**. Production already had those tables, so the open grants and the
-- missing RLS were still there while the checkers said "OK", which is the worst
-- combination: a green sheet over a real hole.
--
-- This file applies the same statements to a database that already exists. It is
-- idempotent by construction (revoke and enable are both safe to repeat), and it
-- guards each name with `to_regclass` so the disposable CI database — which runs
-- every migration in order and may not have every table — never fails on a name.
--
-- What was actually open, measured on production the same day: anon held ALL on
-- ten public tables through Supabase's DEFAULT PRIVILEGES, including
-- `seller_payout_accounts` (bank details) and `finance_ledger`. `_off_req` and
-- `_off_stage` had no RLS at all. `apply_master_catalogue()` was callable by any
-- signed-in user because the revoke it did have named `anon, authenticated` and
-- never `PUBLIC`, which is where the default EXECUTE grant lives.

begin;

do $$
declare
  t text;
  guarded text[] := array[
    -- 144 — GST invoices, their counter, the tax config, the credit notes
    'ops_tax_config',
    'hsn_codes',
    'finance_document_counters',
    'credit_notes',
    'credit_note_lines',
    -- 145 — bank details and payout runs
    'seller_payout_accounts',
    'seller_payouts',
    -- 146 — the ledger and its fee table
    'ops_payment_fee_config',
    'finance_ledger',
    -- 157 — the rider's last known position
    'rider_live_position',
    -- 174 — the Open Food Facts staging tables
    '_off_req',
    '_off_stage'
  ];
begin
  foreach t in array guarded loop
    if to_regclass('public.' || t) is not null then
      execute format('revoke all on public.%I from public, anon, authenticated', t);
    end if;
  end loop;
end
$$;

-- RLS on the two staging tables. They are internal (pg_net writes them, the
-- ingest reads them) and they are on INTERNAL_ONLY in the checker, so deny-all
-- with no policy is the intended lock, not an oversight.
do $$
begin
  if to_regclass('public._off_req') is not null then
    alter table public._off_req enable row level security;
  end if;
  if to_regclass('public._off_stage') is not null then
    alter table public._off_stage enable row level security;
  end if;
end
$$;

-- The revoke that never revoked. `apply_master_catalogue` upserts the master
-- catalogue into a store; it is an admin/ops action, so it belongs to the service
-- role. `from anon, authenticated` left the default PUBLIC EXECUTE grant intact,
-- which is exactly what `check-grant-hygiene` rule 1 exists to catch.
revoke all on function public.apply_master_catalogue(uuid, text[]) from public, anon, authenticated;
grant execute on function public.apply_master_catalogue(uuid, text[]) to service_role;

commit;
