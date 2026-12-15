-- ===========================================================================
-- ZAFF-IT Migration 158: indexes for the columns RLS actually filters on
-- ---------------------------------------------------------------------------
-- A policy is a WHERE clause the database runs for you, on every request, against
-- rows the caller may not see. If that column has no index, hiding the other rows
-- costs a sequential scan, and the bill arrives as "the app got slow" months
-- later. The published measure for this: `auth.uid() = user_id` was 171 ms
-- unindexed and under 0.1 ms with an index (docs/INFRA_SCALE_OPTIONS.md §2).
--
-- ## How this list was produced
--
-- Not by reading policies. Measured, with `scripts/check-rls-indexes.mjs`:
--
--   * every table in `public` that has a policy;
--   * every *identity* column that policy's USING / WITH CHECK mentions
--     (user_id, customer_id, store_id, rider_id, merchant_id, owner_user_id,
--     provider_id, subject_id, identity_id, entity_id, accessed_by_user_id,
--     order_id, delivery_task_id, service_zone_id) — and only if the column
--     exists on that same table, because a policy joining `orders.customer_id`
--     says nothing about `orders`;
--   * kept only where no index *leads* with that column;
--   * booleans and small enums (`is_active`, `status`, `visibility`) are
--     deliberately excluded: an index there is one the planner ignores and every
--     write pays for.
--
-- That left the 25 pairs below across this repo's schema and production.
--
-- ## Why the loop instead of 25 `create index` lines
--
-- Five of these tables (`media_*`, `seller_payouts`) come from migrations this
-- repository carries but production does not have applied yet. A plain
-- `create index` on a table that does not exist aborts the whole migration, and a
-- migration that only works on one environment is a migration that will be run
-- twice by hand later. So each pair is applied **only if** the table, the column
-- and the absence of a leading index all hold — the same three conditions the
-- checker tests.
--
-- Idempotent, additive, and it changes no policy and no API surface: only how
-- long a filter takes.
--
-- Reversal: drop the indexes named `idx_<table>_<column>`.
-- ===========================================================================

do $$
declare
    r record;
    v_made int := 0;
begin
    for r in
        select tbl, col from (values
        ('ad_campaigns', 'merchant_id'),
        ('coupon_redemptions', 'user_id'),
        ('media_access_logs', 'accessed_by_user_id'),
        ('media_assets', 'entity_id'),
        ('medicine_orders', 'rider_id'),
        ('return_requests', 'store_id'),
        ('reviews', 'user_id'),
        ('rider_sos_events', 'rider_id'),
        ('rider_tips', 'customer_id'),
        ('seller_payouts', 'merchant_id'),
        ('seller_payouts', 'store_id'),
        ('seller_plan_requests', 'store_id'),
        ('seller_settlements', 'merchant_id'),
        ('service_quotes', 'provider_id'),
        ('service_requests', 'customer_id'),
        ('shield_reviews', 'subject_id'),
        ('shield_risk_profiles', 'subject_id'),
        ('shield_rto_events', 'rider_id'),
        ('shop_documents', 'merchant_id'),
        ('store_ratings', 'customer_id'),
        ('store_ratings', 'store_id'),
        ('subscriptions', 'user_id'),
        ('zaff_identity_events', 'identity_id'),
        ('zaffy_feedback', 'user_id'),
        ('zaffy_messages', 'user_id')
        ) as t(tbl, col)
    loop
        if exists (
            select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r' and c.relname = r.tbl
        ) and exists (
            select 1 from pg_attribute a join pg_class c on c.oid = a.attrelid
            join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = r.tbl
              and a.attname = r.col and a.attnum > 0 and not a.attisdropped
        ) and not exists (
            select 1 from pg_index i
            join pg_class c on c.oid = i.indrelid
            join pg_attribute a on a.attrelid = i.indrelid and a.attnum = i.indkey[0]
            join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relname = r.tbl and a.attname = r.col
        ) then
            execute format(
                'create index if not exists %I on public.%I (%I)',
                'idx_' || r.tbl || '_' || r.col, r.tbl, r.col
            );
            v_made := v_made + 1;
        end if;
    end loop;
    raise notice '158: % policy indexes created (of % checked)', v_made, 25;
end;
$$;
