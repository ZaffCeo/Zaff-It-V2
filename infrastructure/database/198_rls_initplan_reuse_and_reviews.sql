-- 198 — the other eighteen policies that still called auth.uid() once per row.
--
-- ## What this is
--
-- 197 hoisted `auth.uid()` into `(select auth.uid())` in the four ReUse *thread*
-- policies and gave `app_events` its index. This is the rest of the list
-- `scripts/check-rls-initplan.mjs` printed in the same run — every policy that was
-- created after 159 and therefore never got the treatment 159 gave the older ones:
--
--     reuse_listings        read · insert · update · delete
--     reuse_offers          read · insert · update
--     reuse_deals           read · insert
--     reuse_rentals         read · write
--     reuse_saved_listings  own
--     reuse_chat_messages   read · insert      (the *deal*-anchored pair)
--     app_events            insert_own · admin_read
--     reviews               insert_verified_purchase · update_verified_purchase
--
-- The ReUse tables are the busiest policies in the product and the worst case for a
-- correlated call: `reuse_listings_read` runs on every Explore page for every
-- anonymous visitor, and `reuse_offers_read` / `reuse_deals_read` are joined to
-- `reuse_listings` in the same query — a bare `auth.uid()` there is one call per
-- candidate row *per table*, which is exactly the shape the published measurement
-- covers (11,000 ms → 10 ms on a compound policy; `docs/INFRA_SCALE_OPTIONS.md` §1).
--
-- ## What changed
--
-- Nothing but the call site. Every predicate, role list and `for` clause below is the
-- one created by 178, 179, 185 and the reviews migration — copied from
-- `pg_policies` on a replay of this tree, which is also how the checker reads them.
-- `auth.uid()` → `(select auth.uid())`, `is_admin()` → `(select is_admin())`.
--
-- `reuse_offers.reuse_offers_update` deliberately keeps its `with check (true)`: the
-- guard there is the `using` clause (the seller of the listing), and adding a check
-- would be a behaviour change, not a performance one.
--
-- ## The trade-off nobody should be surprised by
--
-- An InitPlan is cached for the *statement*, not the session. That is the whole point
-- here, and it is safe because `auth.uid()` reads the request's JWT claim, which cannot
-- change mid-statement. `is_admin()` is `stable` and reads `profiles` for that uid; one
-- lookup per statement instead of one per row.
--
-- Additive: no column dropped, no row touched, no grant changed. Re-running is a no-op
-- beyond recreating the policies.

begin;

-- ── reuse_listings ─────────────────────────────────────────────────────────

drop policy if exists reuse_listings_read on public.reuse_listings;
create policy reuse_listings_read on public.reuse_listings
  for select to anon, authenticated
  using (status = 'active' or seller_id = (select auth.uid()));

drop policy if exists reuse_listings_insert on public.reuse_listings;
create policy reuse_listings_insert on public.reuse_listings
  for insert to authenticated
  with check (seller_id = (select auth.uid()));

drop policy if exists reuse_listings_update on public.reuse_listings;
create policy reuse_listings_update on public.reuse_listings
  for update to authenticated
  using (seller_id = (select auth.uid()))
  with check (seller_id = (select auth.uid()));

drop policy if exists reuse_listings_delete on public.reuse_listings;
create policy reuse_listings_delete on public.reuse_listings
  for delete to authenticated
  using (seller_id = (select auth.uid()));

-- ── reuse_offers ───────────────────────────────────────────────────────────

drop policy if exists reuse_offers_read on public.reuse_offers;
create policy reuse_offers_read on public.reuse_offers
  for select to authenticated
  using (
    buyer_id = (select auth.uid())
    or exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_offers.listing_id
        and l.seller_id = (select auth.uid())
    )
  );

drop policy if exists reuse_offers_insert on public.reuse_offers;
create policy reuse_offers_insert on public.reuse_offers
  for insert to authenticated
  with check (
    buyer_id = (select auth.uid())
    and exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_offers.listing_id
        and l.status = 'active'
        and l.seller_id <> (select auth.uid())
        and (l.min_offer_paise is null or reuse_offers.amount_paise >= l.min_offer_paise)
        and (l.price_paise is null or l.deal = 'rent' or reuse_offers.amount_paise <= l.price_paise)
    )
  );

/* The seller accepts, counter-offers or declines. The `using` clause is the whole
 * guard; `with check (true)` is what 179 created and is kept verbatim. */
drop policy if exists reuse_offers_update on public.reuse_offers;
create policy reuse_offers_update on public.reuse_offers
  for update to authenticated
  using (
    exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_offers.listing_id
        and l.seller_id = (select auth.uid())
    )
  )
  with check (true);

-- ── reuse_deals ────────────────────────────────────────────────────────────

drop policy if exists reuse_deals_read on public.reuse_deals;
create policy reuse_deals_read on public.reuse_deals
  for select to authenticated
  using (buyer_id = (select auth.uid()) or seller_id = (select auth.uid()));

drop policy if exists reuse_deals_insert on public.reuse_deals;
create policy reuse_deals_insert on public.reuse_deals
  for insert to authenticated
  with check (
    buyer_id = (select auth.uid())
    and seller_id <> (select auth.uid())
    and exists (
      select 1 from public.reuse_listings l
      where l.id = reuse_deals.listing_id
        and l.status = 'active'
        and l.seller_id = reuse_deals.seller_id
    )
  );

-- ── reuse_rentals ──────────────────────────────────────────────────────────

drop policy if exists reuse_rentals_read on public.reuse_rentals;
create policy reuse_rentals_read on public.reuse_rentals
  for select to authenticated
  using (
    exists (
      select 1 from public.reuse_deals d
      where d.id = reuse_rentals.deal_id
        and (d.buyer_id = (select auth.uid()) or d.seller_id = (select auth.uid()))
    )
  );

drop policy if exists reuse_rentals_write on public.reuse_rentals;
create policy reuse_rentals_write on public.reuse_rentals
  for all to authenticated
  using (
    exists (
      select 1 from public.reuse_deals d
      where d.id = reuse_rentals.deal_id
        and (d.buyer_id = (select auth.uid()) or d.seller_id = (select auth.uid()))
    )
  )
  with check (
    exists (
      select 1 from public.reuse_deals d
      where d.id = reuse_rentals.deal_id
        and (d.buyer_id = (select auth.uid()) or d.seller_id = (select auth.uid()))
    )
  );

-- ── reuse_saved_listings ───────────────────────────────────────────────────

drop policy if exists reuse_saved_own on public.reuse_saved_listings;
create policy reuse_saved_own on public.reuse_saved_listings
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ── reuse_chat_messages: the deal-anchored pair (197 did the thread pair) ───

drop policy if exists reuse_chat_read on public.reuse_chat_messages;
create policy reuse_chat_read on public.reuse_chat_messages
  for select to authenticated
  using (
    exists (
      select 1 from public.reuse_deals d
      where d.id = reuse_chat_messages.deal_id
        and (d.buyer_id = (select auth.uid()) or d.seller_id = (select auth.uid()))
    )
  );

drop policy if exists reuse_chat_insert on public.reuse_chat_messages;
create policy reuse_chat_insert on public.reuse_chat_messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and exists (
      select 1 from public.reuse_deals d
      where d.id = reuse_chat_messages.deal_id
        and (d.buyer_id = (select auth.uid()) or d.seller_id = (select auth.uid()))
    )
  );

-- ── app_events ─────────────────────────────────────────────────────────────

drop policy if exists app_events_insert_own on public.app_events;
create policy app_events_insert_own on public.app_events
  for insert to authenticated
  with check (user_id is null or user_id = (select auth.uid()));

/* `is_admin()` is stable and does a `profiles` lookup; bare, that lookup ran per row
 * on every admin read of the events feed. */
drop policy if exists app_events_admin_read on public.app_events;
create policy app_events_admin_read on public.app_events
  for select to authenticated
  using ((select is_admin()));

-- ── reviews ────────────────────────────────────────────────────────────────

drop policy if exists reviews_insert_verified_purchase on public.reviews;
create policy reviews_insert_verified_purchase on public.reviews
  for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.id = reviews.order_id
        and o.customer_id = (select auth.uid())
        and o.status = 'delivered'
        and oi.store_product_id = reviews.store_product_id
    )
  );

drop policy if exists reviews_update_verified_purchase on public.reviews;
create policy reviews_update_verified_purchase on public.reviews
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (
    user_id = (select auth.uid())
    and exists (
      select 1 from public.orders o
      join public.order_items oi on oi.order_id = o.id
      where o.id = reviews.order_id
        and o.customer_id = (select auth.uid())
        and o.status = 'delivered'
        and oi.store_product_id = reviews.store_product_id
    )
  );

commit;
