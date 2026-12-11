-- ============================================================================
-- 102 — Store reliability: one honest number per shop
-- ============================================================================
--
-- WHY THIS FILE EXISTS
-- --------------------
-- The offer score in docs/ZSDE-PHASE0-AUDIT.md §6 is
--
--     price + clamp(eta_max, 5, 240) × 150 + (1 − clamp(reliability, 0, 1)) × 6000
--
-- and until now `reliability` did not exist. `apps/mobile/src/features/home/
-- catalogueLoader.ts` already carries the field as optional and *neutral when
-- absent*, with a comment saying "when the cron that derives it lands, the loader
-- starts using it without a rewrite". This is that derivation.
--
-- The alternative — adding `stores.reliability_score` and having a cron write a
-- number — was rejected. A stored number is stale by definition, nobody can say
-- which orders produced it, and a shop that fixes its behaviour keeps the old
-- score until the next sweep. A view recomputes from the orders themselves, so
-- the number always matches the evidence and the "why" is the definition itself.
--
-- WHAT IT MEASURES, AND WHAT IT REFUSES TO MEASURE
-- ------------------------------------------------
-- Only orders that ended — `delivered` or `cancelled`. Nothing in flight counts,
-- for or against: a shop with one delivery on the way is not yet measurable.
--
-- The denominator is `delivered + seller_cancelled`, not "all orders". A customer
-- who changes their mind is not evidence about the shop, and counting it would
-- punish the shop for the customer's decision. Attribution uses the only field
-- that records it today: `orders.cancelled_by` matched against the store's
-- `merchants.owner_user_id`. Cancellations we cannot attribute (null actor, or an
-- actor who owns no store — an admin, a rider, a cleanup job) go into
-- `unattributed_cancellations` and affect nothing. Historically every
-- `shield_order_events.actor_role` is null, so that table cannot be used yet; it
-- becomes the better source when the P2 status machines write it.
--
-- An open dispute counts as a thumbs-down until it is resolved. That is
-- deliberate: it is a claim against the shop that nobody has adjudicated yet.
-- Resolving it in the shop's favour removes the penalty on the next read, which
-- a permanent counter could not do.
--
-- NULL IS THE NEUTRAL VALUE, NOT 1.0
-- ----------------------------------
-- A shop with no history gets `score = null`, and every consumer clamps to its
-- own neutral (the audit's formula uses 1). Returning 1.0 from the view would
-- state as fact something never measured, and returning 0.5 would pre-punish a
-- new shop against an established one. `has_enough_history` (five ended orders)
-- lets a caller that wants a defensible ranking ignore thin samples without
-- inventing a second threshold in the app.
--
-- VISIBILITY
-- ----------
-- The view is `security_invoker = false` on purpose: an aggregate that squints
-- through `orders` RLS would only ever see the caller's own orders and produce a
-- per-customer number pretending to be a per-shop one. Only aggregates leave the
-- view — no order id, no customer id, no address — so bypassing RLS here exposes
-- a business signal, not a person's history. **Do not add row-level columns to
-- this view**; that would turn it into the leak it is currently not.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. The view
-- ---------------------------------------------------------------------------
create or replace view public.store_reliability
with (security_invoker = false)
as
with ended_orders as (
    -- Leaf orders only. A multi-seller parent bundles children that each carry
    -- their own store_id; counting the parent too would count one purchase twice
    -- and, once P2 lands, let a parent look like a failed seller order.
    select
        o.id,
        o.store_id,
        o.status,
        o.customer_id,
        o.cancelled_by,
        m.owner_user_id as store_owner_user_id
      from public.orders o
      left join public.stores s    on s.id = o.store_id
      left join public.merchants m on m.id = s.merchant_id
     where o.status in ('delivered', 'cancelled')
       and not exists (
           select 1 from public.orders child where child.parent_order_id = o.id
       )
),
order_stats as (
    select
        eo.store_id,
        count(*)                                                        as orders_considered,
        count(*) filter (where eo.status = 'delivered')                  as delivered_orders,
        count(*) filter (
            where eo.status = 'cancelled'
              and eo.cancelled_by is not null
              and eo.cancelled_by = eo.store_owner_user_id
        )                                                               as seller_cancelled_orders,
        -- The customer owns the order, so this needs no join and no merchant
        -- record: it works for every store, including the ones whose
        -- `merchants.owner_user_id` was never filled in.
        count(*) filter (
            where eo.status = 'cancelled'
              and eo.cancelled_by is not null
              and eo.cancelled_by = eo.customer_id
        )                                                               as customer_cancelled_orders,
        -- Everything else: no actor recorded (QA-era rows), or an actor who is
        -- neither the customer nor a known store owner — an admin, a rider, a
        -- cleanup job, or the owner of a store whose merchant row has no owner.
        count(*) filter (
            where eo.status = 'cancelled'
              and (
                  eo.cancelled_by is null
                  or (
                      eo.cancelled_by <> eo.customer_id
                      and (eo.store_owner_user_id is null or eo.cancelled_by <> eo.store_owner_user_id)
                  )
              )
        )                                                               as unattributed_cancellations
      from ended_orders eo
     group by eo.store_id
),
rating_stats as (
    select
        r.store_id,
        count(*) filter (where r.thumbs_up)     as up_ratings,
        count(*) filter (where not r.thumbs_up) as down_ratings
      from public.store_ratings r
     group by r.store_id
),
dispute_stats as (
    -- `open` and `in_review` are both unadjudicated; `resolved` and `rejected`
    -- are settled and stop counting.
    select
        o.store_id,
        count(*) as open_disputes
      from public.disputes d
      join public.orders o on o.id = d.order_id
     where d.status in ('open', 'in_review')
     group by o.store_id
),
measured as (
    select
        s.id as store_id,
        coalesce(os.orders_considered, 0)          as orders_considered,
        coalesce(os.delivered_orders, 0)           as delivered_orders,
        coalesce(os.seller_cancelled_orders, 0)    as seller_cancelled_orders,
        coalesce(os.customer_cancelled_orders, 0)  as customer_cancelled_orders,
        coalesce(os.unattributed_cancellations, 0) as unattributed_cancellations,
        coalesce(rs.up_ratings, 0)                 as up_ratings,
        coalesce(rs.down_ratings, 0)               as down_ratings,
        coalesce(ds.open_disputes, 0)              as open_disputes,
        -- Laplace smoothing (+1 / +2): one bad delivery out of one should not
        -- read as a 0.0 shop, and one good delivery out of one should not read as
        -- a perfect one. With no ended orders at all the rate is null, not 0.5.
        case
            when coalesce(os.delivered_orders, 0) + coalesce(os.seller_cancelled_orders, 0) = 0
                then null
            else round(
                (coalesce(os.delivered_orders, 0) + 1)::numeric
                / (coalesce(os.delivered_orders, 0) + coalesce(os.seller_cancelled_orders, 0) + 2)::numeric,
                4
            )
        end                                     as fulfilment_rate,
        -- Null when the shop has never been rated and has no open dispute: an
        -- unrated shop is not a bad one.
        case
            when coalesce(rs.up_ratings, 0) + coalesce(rs.down_ratings, 0) + coalesce(ds.open_disputes, 0) = 0
                then null
            else round(
                (coalesce(rs.up_ratings, 0) + 1)::numeric
                / (coalesce(rs.up_ratings, 0) + coalesce(rs.down_ratings, 0) + coalesce(ds.open_disputes, 0) + 2)::numeric,
                4
            )
        end                                     as rating_rate
      from public.stores s
      left join order_stats   os on os.store_id = s.id
      left join rating_stats  rs on rs.store_id = s.id
      left join dispute_stats ds on ds.store_id = s.id
)
select
    store_id,
    orders_considered,
    delivered_orders,
    seller_cancelled_orders,
    customer_cancelled_orders,
    unattributed_cancellations,
    up_ratings,
    down_ratings,
    open_disputes,
    fulfilment_rate,
    rating_rate,
    -- 75 / 25: what the shop did, then what its customers said. When there are no
    -- ratings at all, the second term is the first, so the score is exactly the
    -- fulfilment rate rather than a hidden promotion or penalty.
    case
        when fulfilment_rate is null then null
        else round(0.75 * fulfilment_rate + 0.25 * coalesce(rating_rate, fulfilment_rate), 4)
    end                                          as score,
    -- Five ended orders is an arbitrary line, but it is *one* line, stated here
    -- and not re-invented per caller. Below it, a caller that needs a defensible
    -- ranking should treat the shop as unmeasured rather than as good or bad.
    -- History means evidence *about the shop*: a customer who cancelled four
    -- times has told us nothing about whether this shop delivers.
    delivered_orders + seller_cancelled_orders >= 5 as has_enough_history,
    now()                                        as computed_at
  from measured;

comment on view public.store_reliability is
    'Derived per-store reliability for offer scoring: delivered vs seller-cancelled '
    'leaf orders plus ratings, with open disputes counted against the shop until '
    'resolved. score is NULL when the shop has no ended orders — consumers clamp to '
    'their own neutral. security_invoker = false so the aggregate is not limited to '
    'the caller''s own orders; aggregates only, never add row-level columns.';

-- ---------------------------------------------------------------------------
-- 2. Grants
-- ---------------------------------------------------------------------------
-- Read-only and authenticated-only: a customer-facing ranking signal is a
-- business figure, not a public one, and anon has no reason to enumerate how many
-- orders every shop in Makrana has delivered.
revoke all on public.store_reliability from public, anon, authenticated;
grant select on public.store_reliability to authenticated;

-- ---------------------------------------------------------------------------
-- 3. Verify (run by hand after applying; prints, changes nothing)
-- ---------------------------------------------------------------------------
-- The view is only worth its comment if it produces something. On production this
-- returns one row per store, with real counts:
--
--   select store_id, orders_considered, delivered_orders, seller_cancelled_orders,
--          customer_cancelled_orders, unattributed_cancellations, up_ratings,
--          down_ratings, open_disputes, fulfilment_rate, rating_rate, score,
--          has_enough_history
--     from public.store_reliability
--    order by orders_considered desc, store_id
--    limit 10;
--
-- Attributes every ended leaf order to exactly one bucket (the buckets must add
-- up, or the denominator is wrong):
--
--   select count(*) as rows_that_do_not_add_up
--     from public.store_reliability
--    where delivered_orders + seller_cancelled_orders + customer_cancelled_orders
--          + unattributed_cancellations <> orders_considered;
--
-- A shop with no ended orders must have a null score rather than a number:
--
--   select count(*) as unmeasured_shops_with_a_score
--     from public.store_reliability
--    where orders_considered = 0 and score is not null;
