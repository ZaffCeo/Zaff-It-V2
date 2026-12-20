-- ============================================================================
-- address_handover_preference.sql — where the parcel goes, and where the note went
-- ============================================================================
--
-- HOW TO RUN
--   infrastructure/tests/disposable/run.sh test     (CI: the sql-tamper job)
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f infrastructure/tests/address_handover_preference.sql
--
--   Wrapped in BEGIN … ROLLBACK; it builds its own customer, address and order.
--
-- WHAT THIS FILE IS PROTECTING
--   The delivery note used to live in React state and nowhere else. 200 gives it a
--   column and freezes it into the order. Four things follow, and each can break
--   silently:
--
--     1. the default is "hand it to me", because that is what every existing
--        address already means and it is the only value whose failure is "the
--        customer gets asked";
--     2. the column accepts three values and refuses the fourth — a rider cannot
--        act on prose;
--     3. the order's snapshot carries both the choice and the note, because the
--        rider reads the snapshot;
--     4. an order placed without an address (a pickup, a fixture) is untouched.
-- ============================================================================

begin;

-- ---------------------------------------------------------------------------
-- The window, opened for the length of this transaction.
--
-- 024's guard reads the wall clock in IST and refuses an order outside the zone's
-- 06:00-21:00 window — correctly, in production. Here it made the suite's result
-- depend on the hour CI happened to run: a push after 21:00 IST failed with
-- "Store is outside service hours", which says nothing about the thing this file
-- tests. A test that fails for the wrong reason is worse than no test.
--
-- So the window is widened inside the transaction only. ROLLBACK at the end of
-- the file puts the real hours back; nothing is left behind.
-- ---------------------------------------------------------------------------
update public.service_zones
   set service_open_time = '00:00:00',
       service_close_time = '23:59:59.999999';

-- ---------------------------------------------------------------------------
-- Fixture: own customer, own address, own shop.
-- ---------------------------------------------------------------------------
do $$
declare
  v_zone uuid;
  v_merch uuid := '00000000-0000-4000-8000-00000000b1e3';
  v_merchant_row uuid;
  v_store uuid;
begin
  select id into v_zone from public.service_zones order by id limit 1;
  if v_zone is null then
    raise exception 'H0 FAILED: no service zone in this database — the seed did not run';
  end if;

  insert into auth.users (id, email, phone, created_at, updated_at)
  values ('00000000-0000-4000-8000-00000000b1c1', 'ztest-handover-c@invalid.test', '9122000001', now(), now()),
         (v_merch, 'ztest-handover-m@invalid.test', '9122000002', now(), now())
  on conflict (id) do nothing;

  insert into public.merchants (owner_user_id, business_name, phone, kyc_status)
  values (v_merch, 'Ztest Handover Merchant', '9122000003', 'verified')
  returning id into v_merchant_row;

  insert into public.stores (
    merchant_id, service_zone_id, name, slug, address_line1, pincode, lat, lng, phone)
  values (v_merchant_row, v_zone, 'Ztest Handover Store',
    'ztest-handover-store-' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 6),
    'ztest lane', '341505', 27.1, 74.7, '9122000004')
  returning id into v_store;

  perform set_config('test.store', v_store::text, true);
  perform set_config('test.zone', v_zone::text, true);
  raise notice 'H0 ok: fixture shop ready';
end $$;

-- ---------------------------------------------------------------------------
-- H1 · an address that says nothing means "hand it to me"
-- ---------------------------------------------------------------------------
do $$
declare
  v_cust uuid := '00000000-0000-4000-8000-00000000b1c1';
  v_pref text;
begin
  insert into public.addresses (user_id, label, recipient_name, phone, line1, pincode, lat, lng)
  values (v_cust, 'Home', 'Ztest Customer', '9122000005', 'house 1', '341505', 27.1, 74.7);

  select handover_preference into v_pref
  from public.addresses where user_id = v_cust and line1 = 'house 1';

  if v_pref is distinct from 'hand_to_me' then
    raise exception 'H1 FAILED: default preference is % (every existing address means hand_to_me)', v_pref;
  end if;

  raise notice 'H1 ok: silence means hand it to me';
end $$;

-- ---------------------------------------------------------------------------
-- H2 · three values, and a fourth one refused
-- ---------------------------------------------------------------------------
do $$
declare
  v_cust uuid := '00000000-0000-4000-8000-00000000b1c1';
  v_id uuid;
begin
  update public.addresses set handover_preference = 'leave_at_gate'
  where user_id = v_cust and line1 = 'house 1';
  update public.addresses set handover_preference = 'call_on_arrival'
  where user_id = v_cust and line1 = 'house 1';

  select id into v_id from public.addresses where user_id = v_cust and line1 = 'house 1';

  begin
    update public.addresses set handover_preference = 'hand it to me please, no bell'
    where id = v_id;
    raise exception 'H2 FAILED: a preference was accepted as free text';
  exception
    when check_violation then null; -- expected
  end;

  raise notice 'H2 ok: three values in, prose refused';
end $$;

-- ---------------------------------------------------------------------------
-- H3 · a 400-character note is refused; 300 is the cap the schema claimed
-- ---------------------------------------------------------------------------
do $$
declare
  v_cust uuid := '00000000-0000-4000-8000-00000000b1c1';
  v_id uuid;
begin
  select id into v_id from public.addresses where user_id = v_cust and line1 = 'house 1';

  begin
    update public.addresses set delivery_instructions = repeat('x', 400) where id = v_id;
    raise exception 'H3 FAILED: a 400-character note was stored';
  exception
    when check_violation then null; -- expected
  end;

  begin
    -- an empty string is not a note; null is the absence of one
    update public.addresses set delivery_instructions = '' where id = v_id;
    raise exception 'H3 FAILED: an empty note was stored as a note';
  exception
    when check_violation then null; -- expected
  end;

  raise notice 'H3 ok: 300 is the cap, empty is not a note';
end $$;

-- ---------------------------------------------------------------------------
-- H4 · the order freezes both fields, because the rider reads the order
-- ---------------------------------------------------------------------------
do $$
declare
  v_cust uuid := '00000000-0000-4000-8000-00000000b1c1';
  v_addr uuid;
  v_store uuid := current_setting('test.store', true)::uuid;
  v_zone uuid := current_setting('test.zone', true)::uuid;
  v_order uuid;
  v_snap jsonb;
begin
  select id into v_addr from public.addresses where user_id = v_cust and line1 = 'house 1';
  update public.addresses
     set handover_preference = 'call_on_arrival',
         delivery_instructions = 'gate ke paas cycle hai, bell na bajayein'
   where id = v_addr;

  insert into public.orders (
    order_number, customer_id, store_id, service_zone_id, delivery_address_id,
    delivery_address_snapshot, fulfillment_type, status, payment_method,
    subtotal_paise, delivery_fee_paise, total_paise, idempotency_key, placed_at)
  values (
    '__handover_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
    v_cust, v_store, v_zone, v_addr,
    jsonb_build_object('line1', 'house 1', 'city', 'Makrana'),
    'merchant', 'placed', 'cod', 19900, 0, 19900,
    '__handover_k_' || gen_random_uuid()::text, now())
  returning id into v_order;

  select delivery_address_snapshot into v_snap from public.orders where id = v_order;

  if v_snap ->> 'handover_preference' is distinct from 'call_on_arrival' then
    raise exception 'H4 FAILED: snapshot preference is % (rider would not know)', v_snap ->> 'handover_preference';
  end if;
  if v_snap ->> 'delivery_instructions' is distinct from 'gate ke paas cycle hai, bell na bajayein' then
    raise exception 'H4 FAILED: snapshot lost the note (%)', v_snap ->> 'delivery_instructions';
  end if;
  -- the caller's own keys survive: this appends, it does not replace
  if v_snap ->> 'line1' is distinct from 'house 1' then
    raise exception 'H4 FAILED: the trigger replaced the snapshot instead of enriching it (%)', v_snap;
  end if;

  raise notice 'H4 ok: the order carries the choice and the note, and keeps the address it was given';
end $$;

-- ---------------------------------------------------------------------------
-- H5 · editing the address afterwards does not rewrite history
-- ---------------------------------------------------------------------------
do $$
declare
  v_cust uuid := '00000000-0000-4000-8000-00000000b1c1';
  v_addr uuid;
  v_snap jsonb;
begin
  select id into v_addr from public.addresses where user_id = v_cust and line1 = 'house 1';
  update public.addresses set handover_preference = 'hand_to_me', delivery_instructions = null
  where id = v_addr;

  select delivery_address_snapshot into v_snap
  from public.orders where delivery_address_id = v_addr
  order by placed_at desc limit 1;

  if v_snap ->> 'handover_preference' is distinct from 'call_on_arrival' then
    raise exception 'H5 FAILED: a later edit rewrote an earlier promise (%)', v_snap ->> 'handover_preference';
  end if;

  raise notice 'H5 ok: the promise is frozen at placement';
end $$;

-- ---------------------------------------------------------------------------
-- H6 · an order with no address is left alone
-- ---------------------------------------------------------------------------
do $$
declare
  v_store uuid := current_setting('test.store', true)::uuid;
  v_zone uuid := current_setting('test.zone', true)::uuid;
  v_cust uuid := '00000000-0000-4000-8000-00000000b1c1';
  v_order uuid;
  v_snap jsonb;
begin
  insert into public.orders (
    order_number, customer_id, store_id, service_zone_id,
    delivery_address_snapshot, fulfillment_type, status, payment_method,
    subtotal_paise, delivery_fee_paise, total_paise, idempotency_key, placed_at)
  values (
    '__handover_none_' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8),
    v_cust, v_store, v_zone, jsonb_build_object('line1', 'pickup'),
    'merchant', 'placed', 'cod', 9900, 0, 9900,
    '__handover_k2_' || gen_random_uuid()::text, now())
  returning id into v_order;

  select delivery_address_snapshot into v_snap from public.orders where id = v_order;

  if v_snap ? 'handover_preference' then
    raise exception 'H6 FAILED: an addressless order grew a preference (%)', v_snap;
  end if;

  raise notice 'H6 ok: no address, no preference';
end $$;

-- ---------------------------------------------------------------------------
-- H7 · the trigger is not an app-facing surface
-- ---------------------------------------------------------------------------
do $$
begin
  if has_function_privilege('authenticated', 'public.trg_order_handover_snapshot()', 'execute') then
    raise exception 'H7 FAILED: authenticated can execute the snapshot trigger';
  end if;
  if has_function_privilege('anon', 'public.trg_order_handover_snapshot()', 'execute') then
    raise exception 'H7 FAILED: anon can execute the snapshot trigger';
  end if;
  raise notice 'H7 ok: trigger-only';
end $$;

do $$
begin
  raise notice 'address_handover_preference: all checks completed';
end $$;

rollback;
