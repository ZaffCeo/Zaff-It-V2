-- ============================================================================
-- 182 — the review insert policy trusted the client
-- ============================================================================
--
-- public.reviews has had an INSERT policy since 009 and zero rows since
-- creation. The policy is the first reason:
--
--   create policy "reviews_insert_own" on public.reviews for insert
--     to authenticated with check (auth.uid() = user_id);
--
-- That checks who is writing, never what they are writing about. Any signed-in
-- user could post a five-star review against any store_product, quoting any
-- order_id — including someone else's — and the row would satisfy the policy.
-- A rating system whose ratings can be minted is worse than no rating system:
-- the number still looks like evidence.
--
-- A review now has to be earned: the order must belong to the writer, must be
-- delivered, and must actually contain that store_product.
--
-- Read side: both functions take a products.id, not a store_products.id, because
-- the PDP is a product and a product can sit on several shelves — a rating that
-- only counted one store's reviewers would be a different number on every shelf.
--
-- Two narrow functions so the PDP and the orders screen never need
-- SELECT on reviews with a join to profiles. The author is a first name and
-- nothing else — a review list is not a reason to publish a customer's full
-- name, phone or address.
-- ============================================================================

drop policy if exists "reviews_insert_own" on public.reviews;

drop policy if exists "reviews_insert_verified_purchase" on public.reviews;
create policy "reviews_insert_verified_purchase"
  on public.reviews for insert
  to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.id = reviews.order_id
        and o.customer_id = auth.uid()
        and o.status = 'delivered'
        and oi.store_product_id = reviews.store_product_id
    )
  );

-- The same rule for edits: a review written for a delivered line can be
-- corrected, but not moved onto another product or another order.
drop policy if exists "reviews_update_own" on public.reviews;
create policy "reviews_update_verified_purchase"
  on public.reviews for update
  to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (
      select 1
      from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.id = reviews.order_id
        and o.customer_id = auth.uid()
        and o.status = 'delivered'
        and oi.store_product_id = reviews.store_product_id
    )
  );

-- ----------------------------------------------------------------------------
-- What the PDP reads.
-- ----------------------------------------------------------------------------
create or replace function public.get_product_rating_summary(p_product_id uuid)
returns table (
  review_count bigint,
  average_rating numeric,
  five_star bigint,
  four_star bigint,
  three_star bigint,
  two_star bigint,
  one_star bigint
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    count(*)::bigint,
    round(avg(r.rating)::numeric, 2),
    count(*) filter (where r.rating = 5)::bigint,
    count(*) filter (where r.rating = 4)::bigint,
    count(*) filter (where r.rating = 3)::bigint,
    count(*) filter (where r.rating = 2)::bigint,
    count(*) filter (where r.rating = 1)::bigint
  from public.reviews r
  join public.store_products sp on sp.id = r.store_product_id
  where sp.product_id = p_product_id
$$;

create or replace function public.get_product_reviews(p_product_id uuid, p_limit integer default 20)
returns table (
  rating integer,
  comment text,
  author_label text,
  created_at timestamptz
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select
    r.rating,
    nullif(btrim(coalesce(r.comment, '')), ''),
    -- First name only. An empty profile says "Customer" rather than leaking an
    -- empty string the UI would have to special-case.
    coalesce(
      nullif(split_part(btrim(coalesce(p.full_name, '')), ' ', 1), ''),
      'Customer'
    ),
    r.created_at
  from public.reviews r
  join public.store_products sp on sp.id = r.store_product_id
  left join public.profiles p on p.id = r.user_id
  where sp.product_id = p_product_id
  order by r.created_at desc
  limit greatest(1, least(coalesce(p_limit, 20), 50))
$$;

-- ----------------------------------------------------------------------------
-- Grants: reads open to everyone who can see the product, writes closed to
-- everyone (the policy above is the only path in, and it needs a delivered
-- order).
-- ----------------------------------------------------------------------------
revoke all on function public.get_product_rating_summary(uuid) from public;
revoke all on function public.get_product_reviews(uuid, integer) from public;

grant execute on function public.get_product_rating_summary(uuid) to anon, authenticated, service_role;
grant execute on function public.get_product_reviews(uuid, integer) to anon, authenticated, service_role;
